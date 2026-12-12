// The files visitors attach to a form (a form's "File upload" fields, lib/forms.js Field.accept): how one is
// checked, where it is kept, how it becomes part of a response, and how the team gets it back.
//
//   POST /api/public/form-file?eventId=&formId=&fieldId=&name=&website=[&preview=1]   handleUpload   PUBLIC
//        the body is the file itself (application/octet-stream), at most 10 MB. A visitor's page sends it as soon as
//        the file is chosen, before the form is submitted, so a submit that fails does not lose it.
//        -> 200 { ok, file: { token, name, size, kind } }; the page then answers the field with { file: token }.
//   GET  /api/event/registrations/file?eventId=&id=<response id>&field=<field id>     handleDownload SIGNED IN
//        the file of one response, as a download. The same checks as reading the responses (lib/http.js checkCaller:
//        the access list, Viewer or above, the Events product, the Registrations section, the event's portal), with the
//        Bearer token or the app's sign-in cookie, so a plain link in the list or in the exported CSV works for
//        someone who is signed in — and for nobody else. There is no public address for a file, ever.
//
// WHAT IS ACCEPTED. Decided by the file's first bytes (sniff), never by its name or by what the browser says it is:
//   documents   PDF; Word, PowerPoint and Excel, both the current files (.docx .pptx .xlsx: a ZIP container whose
//               list of parts says which it is) and the older ones (.doc .ppt .xls: an OLE container whose streams say)
//   pictures    JPG, PNG
// and the field says which of the two groups it takes (documents by default). Everything else is refused, whatever
// it is called: programs (.exe and the like), scripts, HTML, SVG, archives (a ZIP that is not an Office file, RAR,
// 7z, gzip …), and an Office file that carries macros (a script inside a document).
//
// WHERE THEY LIVE (the bucket is private: storage.rules denies every client, and nothing here calls makePublic)
//   events/<eventId>/form-uploads-tmp/<formId>/<fieldId>/<token>    as uploaded: TEMPORARY
//   events/<eventId>/form-files/<formId>/<fieldId>/<token>          kept: the file of a stored response
// <token> is 32 random hex characters (crypto.randomBytes), the only name the file has on the server; what the
// visitor called it is kept as metadata, cleaned, and only ever shown as text or used as the download's name with
// the extension of what the file really is.
//
// HOW A TEMPORARY FILE IS REMOVED. An upload is only a temporary file. When its form is submitted, POST /api/register
// copies it to the kept folder (claim) and the response stores { file, name, size, kind }. A file that was uploaded
// and never submitted (the visitor removed it, chose another, or left) stays in the temporary folder and is
// deleted once it is 24 hours old (TEMP_MAX_AGE_MS) by sweep(), which runs after an upload and after a submitted
// response of the same event, at most once every ten minutes per event and server instance. There is no
// scheduler in this app; an event nobody uploads to or registers for again keeps its last temporaries until the
// next visitor does either. Deleting a response deletes its kept files (removeFor).
//
// Nothing here may throw into a stream or promise callback (lib/http.js says why): every handler body runs inside
// guard(), every chain ends in a catch that answers the request.
'use strict';
const crypto = require('crypto');
const forms = require('./forms');
const H = require('./http');

var MAX_BYTES = forms.FILE_MAX_BYTES;
var TMP_FOLDER = 'form-uploads-tmp', KEPT_FOLDER = 'form-files';
var TEMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
var SWEEP_EVERY_MS = 10 * 60 * 1000, SWEEP_PAGE = 200, SWEEP_PAGES = 20;
/* the same window POST /api/register counts in (lib/api-audience.js): per address, and per address and event */
var UPLOAD_WINDOW_MS = 5 * 60 * 1000, UPLOAD_LIMIT = 30, UPLOAD_EVENT_LIMIT = 10;

var KINDS = {
  pdf: { ext: 'pdf', type: 'application/pdf', group: 'documents' },
  doc: { ext: 'doc', type: 'application/msword', group: 'documents' },
  docx: { ext: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', group: 'documents' },
  ppt: { ext: 'ppt', type: 'application/vnd.ms-powerpoint', group: 'documents' },
  pptx: { ext: 'pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', group: 'documents' },
  xls: { ext: 'xls', type: 'application/vnd.ms-excel', group: 'documents' },
  xlsx: { ext: 'xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', group: 'documents' },
  jpg: { ext: 'jpg', type: 'image/jpeg', group: 'pictures' },
  png: { ext: 'png', type: 'image/png', group: 'pictures' }
};
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/* ---------- what a file is, by its bytes ---------- */

function startsWith(buf, bytes) {
  if (buf.length < bytes.length) return false;
  for (var i = 0; i < bytes.length; i++) if (buf[i] !== bytes[i]) return false;
  return true;
}
/* The names of a ZIP's entries, read from its central directory (the list at its end) -> [name] | null when the
   bytes are not a whole, ordinary ZIP. Nothing is unpacked. */
function zipNames(buf) {
  var from = Math.max(0, buf.length - 65557), eocd = -1;
  for (var i = buf.length - 22; i >= from; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4B && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd === -1) return null;
  var count = buf.readUInt16LE(eocd + 10), at = buf.readUInt32LE(eocd + 16), names = [];
  for (var n = 0; n < count && n < 20000; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014B50) return null;
    var nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), commentLen = buf.readUInt16LE(at + 32);
    if (at + 46 + nameLen > buf.length) return null;
    names.push(buf.toString('utf8', at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}
/* A ZIP is one of ours only when it is a current Office file: it lists its parts ([Content_Types].xml) and has the
   main part of a Word, PowerPoint or Excel file — and no macro project. Any other ZIP is an archive: refused. */
function officeZipKind(buf) {
  var names = zipNames(buf);
  if (!names || names.indexOf('[Content_Types].xml') === -1) return null;
  if (names.some(function (x) { return /(^|\/)vbaProject\.bin$/i.test(x); })) return null;
  if (names.indexOf('word/document.xml') !== -1) return 'docx';
  if (names.indexOf('ppt/presentation.xml') !== -1) return 'pptx';
  if (names.indexOf('xl/workbook.xml') !== -1) return 'xlsx';
  return null;
}
/* An OLE container (the older Office files, but also installers and saved mails) is one of ours only when it has
   the stream a Word, PowerPoint or Excel file has (their names are in the file as UTF-16) — and no macro project. */
function utf16(s) { return Buffer.from(s, 'utf16le'); }
var OLE_STREAMS = [['doc', utf16('WordDocument')], ['ppt', utf16('PowerPoint Document')], ['xls', utf16('Workbook')]];
var OLE_MACROS = utf16('_VBA_PROJECT');
function officeOleKind(buf) {
  if (buf.indexOf(OLE_MACROS) !== -1) return null;
  for (var i = 0; i < OLE_STREAMS.length; i++) if (buf.indexOf(OLE_STREAMS[i][1]) !== -1) return OLE_STREAMS[i][0];
  return null;
}
/* The kind of file these bytes are -> a key of KINDS, or null for anything else (refused). An allow-list: a
   program (MZ, ELF, Mach-O, "#!"), HTML, SVG or any other text, an archive, a file with no bytes — none of them
   starts as one of these does, so none gets a kind, whatever its name or declared type says. */
function sniff(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null;
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2D])) return 'pdf';                                  // %PDF-
  if (startsWith(buf, [0xFF, 0xD8, 0xFF])) return 'jpg';
  if (startsWith(buf, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'png';
  if (startsWith(buf, [0x50, 0x4B, 0x03, 0x04])) return officeZipKind(buf);                           // PK..
  if (startsWith(buf, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])) return officeOleKind(buf);   // OLE
  return null;
}
/* whether a field (its accept: documents | pictures | both) takes a file of this kind */
function accepts(field, kind) {
  if (!kind || !has(KINDS, kind)) return false;
  var a = forms.fileAccept(field);
  return a === 'both' || KINDS[kind].group === a;
}

/* What the visitor called the file, as it may be shown and downloaded: one line, nothing a file system or a
   header reads as more than a name (no folders, no control or direction-changing characters), and ending in the
   extension of what the file really is — "report.exe" that is a PDF is "report.pdf". */
function cleanName(name, kind) {
  var s = String(name == null ? '' : name).replace(/[\u0000-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]+/g, ' ');
  s = s.split(/[\\\/]/).pop().replace(/[:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  s = s.replace(/\.[A-Za-z0-9]{1,5}$/, '').slice(0, 100).trim() || 'file';
  return has(KINDS, kind) ? s + '.' + KINDS[kind].ext : s;
}

/* ---------- where a file is ---------- */

function tmpPath(eventId, formId, fieldId, token) { return 'events/' + eventId + '/' + TMP_FOLDER + '/' + formId + '/' + fieldId + '/' + token; }
function keptPath(eventId, formId, fieldId, token) { return 'events/' + eventId + '/' + KEPT_FOLDER + '/' + formId + '/' + fieldId + '/' + token; }
function isGone(err) { return !!err && (err.code === 404 || err.code === '404' || /no such object|not found/i.test(String(err.message || ''))); }

/* ---------- reading the upload: never more than the limit is held ---------- */

/* cb(null, Buffer) with the whole body, cb('too-large') as soon as it is over `max` (what arrived is dropped and
   the rest is let go by unread), or cb('failed') when the connection broke. Called once. */
function readCapped(req, max, cb) {
  var done = false;
  function finish(err, buf) { if (done) return; done = true; chunks = []; cb(err, buf); }
  if (req.rawBody) return finish(req.rawBody.length > max ? 'too-large' : null, req.rawBody.length > max ? null : req.rawBody);
  var chunks = [], size = 0;
  req.on('data', function (c) {
    if (done) return;
    size += c.length;
    if (size > max) { finish('too-large'); try { req.resume(); } catch (e) { /* gone */ } return; }
    chunks.push(c);
  });
  req.on('end', function () { if (!done) { var all = Buffer.concat(chunks, size); finish(null, all); } });
  req.on('error', function () { finish('failed'); });
  req.on('aborted', function () { finish('failed'); });
}

/* ---------- temporaries: removed when a day old ---------- */

var swept = new Map();
/* Deletes the event's temporary uploads older than a day. Resolves the number deleted; never rejects. opts.force:
   also when this event was swept in the last ten minutes (the tests). */
function sweep(fb, eventId, opts) {
  var now = (opts && opts.now) || Date.now();
  if (!(opts && opts.force) && now - (swept.get(eventId) || 0) < SWEEP_EVERY_MS) return Promise.resolve(0);
  if (swept.size > 5000) swept.clear();
  swept.set(eventId, now);
  var prefix = 'events/' + eventId + '/' + TMP_FOLDER + '/', removed = 0;
  function page(token, left) {
    var q = { prefix: prefix, autoPaginate: false, maxResults: SWEEP_PAGE };
    if (token) q.pageToken = token;
    return fb.bucket.getFiles(q).then(function (r) {
      var old = (r[0] || []).filter(function (f) {
        var m = f.metadata || {}, at = Date.parse(m.timeCreated || (m.metadata && m.metadata.uploadedAt) || '');
        return f.name.indexOf(prefix) === 0 && !isNaN(at) && now - at > TEMP_MAX_AGE_MS;
      });
      return Promise.all(old.map(function (f) {
        return f.delete().then(function () { removed++; }, function (err) { if (!isGone(err)) console.warn('form-files: ' + f.name + ' could not be removed — ' + (err && err.message)); });
      })).then(function () {
        var next = r[1] && r[1].pageToken;
        return next && left > 1 ? page(next, left - 1) : removed;
      });
    });
  }
  return page('', SWEEP_PAGES).then(null, function (err) {
    console.warn('form-files: the temporary uploads of ' + eventId + ' could not be looked through — ' + (err && err.message));
    return removed;
  });
}

/* ---------- a submitted response's files ---------- */

/* The File upload answers of a response being stored (forms.validateAnswers `files`: [{ field, token }]) are found
   among the event's temporary uploads and copied to the kept folder.
   -> { answers: { fieldId: { file, name, size, kind } }, missing: [fieldId] } — missing: no such upload for that
   form and field (never uploaded there, or removed for being a day old): the visitor attaches it again. */
function claim(fb, eventId, formId, files) {
  var out = { answers: {}, missing: [] };
  return Promise.all((files || []).map(function (f) {
    if (!forms.FILE_TOKEN_RE.test(String(f.token || '')) || !forms.FIELD_ID_RE.test(String(f.field || ''))) { out.missing.push(f.field); return null; }
    var src = fb.bucket.file(tmpPath(eventId, formId, f.field, f.token));
    return src.getMetadata().then(function (r) {
      var meta = (r && r[0]) || {}, own = meta.metadata || {};
      return src.copy(fb.bucket.file(keptPath(eventId, formId, f.field, f.token))).then(function () {
        var kind = has(KINDS, own.kind) ? own.kind : '';
        out.answers[f.field] = { file: f.token, name: cleanName(own.name, kind), size: Number(meta.size) || Number(own.size) || 0, kind: kind };
      });
    }).then(null, function (err) {
      if (!isGone(err)) throw err;
      out.missing.push(f.field);
    });
  })).then(function () { return out; });
}
/* the kept copies of a response that was not stored after all (a duplicate, a form closed meanwhile): removed.
   The temporary upload is still there, so the visitor's next try finds it. Never rejects. */
function unclaim(fb, eventId, formId, answers) {
  return removeKept(fb, eventId, formId, answers);
}
/* the files of a response the team deleted. Never rejects. */
function removeFor(fb, eventId, reg) {
  reg = reg || {};
  return removeKept(fb, eventId, (typeof reg.formId === 'string' && reg.formId) || forms.DEFAULT_FORM_ID, reg.answers);
}
function removeKept(fb, eventId, formId, answers) {
  var list = Object.keys(isObj(answers) ? answers : {}).filter(function (k) { return isFileAnswer(answers[k]) && forms.FIELD_ID_RE.test(k); });
  if (!forms.FORM_ID_RE.test(String(formId || ''))) return Promise.resolve();
  return Promise.all(list.map(function (k) {
    return fb.bucket.file(keptPath(eventId, formId, k, answers[k].file)).delete().then(null, function (err) {
      if (!isGone(err)) console.warn('form-files: a file of ' + eventId + ' could not be removed — ' + (err && err.message));
    });
  })).then(function () { }, function () { });
}
/* an answer that is a file: { file: '<token>', name, size, kind } */
function isFileAnswer(v) { return isObj(v) && typeof v.file === 'string' && forms.FILE_TOKEN_RE.test(v.file); }
/* "1.2 MB", "340 KB" */
function sizeLabel(n) {
  n = Number(n) || 0;
  if (n >= 1048576) return (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' bytes';
}
/* the address the team downloads a response's file from (a path: the page it is on is signed in) */
function downloadPath(eventId, regId, fieldId) {
  return '/api/event/registrations/file?eventId=' + encodeURIComponent(eventId) + '&id=' + encodeURIComponent(regId) + '&field=' + encodeURIComponent(fieldId);
}
/* the address this request reached the server at ("https://cms.example.com"), for the link the CSV carries: where
   its reader is signed in. '' when the request does not say. */
function requestOrigin(req) {
  var h = (req && req.headers) || {};
  var host = String(h['x-forwarded-host'] || h.host || '').split(',')[0].trim();
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) return '';
  var proto = String(h['x-forwarded-proto'] || '').split(',')[0].trim();
  if (proto !== 'http' && proto !== 'https') proto = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https';
  return proto + '://' + host;
}

/* ---------- the routes ---------- */

function shared() { return require('./api-audience')._shared; }
function query(req) { return new URLSearchParams(String(req.url || '').split('?')[1] || ''); }

/* POST /api/public/form-file — cheapest check first, and the body is not read until every other check has passed:
     per-address limit -> the ids are ids -> the honeypot -> per-event-and-address limit -> the declared size ->
     the event exists and is published (or this is a signed-in test from the preview) and takes registrations ->
     the form exists, takes responses and has that File upload field -> the body, at most 10 MB -> what it is, by
     its bytes -> stored privately under a random name. */
function handleUpload(req, res) {
  var S = shared(), answered = false;
  /* every answer lets the unread body go by, so the connection closes cleanly */
  function send(status, body, headers) {
    if (answered) return;
    answered = true;
    try { req.resume(); } catch (e) { /* already read */ }
    H.sendPublicJson(res, status, body, headers);
  }
  function fault(err) {
    if (err && err.expose) return send(err.status, Object.assign({ error: err.message }, err.extra || {}));
    console.error('form-files: an upload failed — ' + ((err && err.stack) || err));
    send(500, { error: forms.FILE_UPLOAD_FAILED, code: 'upload-failed' });
  }
  function guard(fn) { try { return fn(); } catch (err) { fault(err); } }
  function refuse(status, message, code) { var e = new Error(message); e.status = status; e.expose = true; e.extra = { code: code }; return e; }
  var TOO_MANY = { error: 'Too many uploads from this network. Please try again in a few minutes.', code: 'rate-limited' };

  guard(function () {
    var ip = H.clientIp(req);
    if (!H.rateLimit('form-file:' + ip, UPLOAD_LIMIT, UPLOAD_WINDOW_MS)) return send(429, TOO_MANY, { 'Retry-After': String(UPLOAD_WINDOW_MS / 1000) });
    var qs = query(req), eventId = H.str(qs.get('eventId'), 100), formId = H.str(qs.get('formId'), 60), fieldId = H.str(qs.get('fieldId'), 60);
    var given = H.str(qs.get('name'), 300), preview = qs.get('preview') === '1';
    if (!S.validEventId(eventId) || !forms.FORM_ID_RE.test(formId) || !forms.FIELD_ID_RE.test(fieldId)) {
      return send(400, { error: 'This form is not linked correctly. Please reload the page and try again.', code: 'invalid' });
    }
    var declared = Number((req.headers && req.headers['content-length']) || 0) || 0;
    /* A person never sees, so never fills, the "website" field; a form-filling script does. As POST /api/register
       does, it is told what a person would be told, and nothing is read, looked up or stored. */
    if (H.str(qs.get('website'), 500)) {
      return send(200, { ok: true, file: { token: crypto.randomBytes(16).toString('hex'), name: cleanName(given, 'pdf'), size: Math.min(declared, MAX_BYTES), kind: 'pdf' } });
    }
    if (!H.rateLimit('form-file-ev:' + eventId + ':' + ip, UPLOAD_EVENT_LIMIT, UPLOAD_WINDOW_MS)) return send(429, TOO_MANY, { 'Retry-After': String(UPLOAD_WINDOW_MS / 1000) });
    if (declared > MAX_BYTES || (req.rawBody && req.rawBody.length > MAX_BYTES)) return send(413, { error: forms.FILE_TOO_LARGE, code: 'too-large' });

    var fb = require('./firebase').getFirebase();
    if (fb.error) return send(503, { error: S.UNAVAILABLE, code: 'unavailable' });

    S.eventDoc(fb, eventId).get().then(function (snap) {
      var ev = S.liveEvent(snap);
      if (!ev) throw refuse(404, S.NOT_AVAILABLE, 'unavailable');
      /* a test from the preview is a signed-in team member's, as a test registration is; a draft takes no file from anyone else */
      var allowed = preview ? H.adminFromRequest(req, { eventId: eventId }) : Promise.resolve(null);
      return allowed.then(function (who) {
        if (preview && !who) throw refuse(401, 'Sign in to test this form from the preview.', 'sign-in');
        if (!preview && ev.published !== true) throw refuse(404, S.NOT_AVAILABLE, 'unavailable');
        if (!forms.legacyRegistration(ev).open) throw refuse(403, S.CLOSED_MESSAGE, 'closed');
        return require('./api-forms').loadForm(fb, eventId, ev, formId);
      }).then(function (form) {
        if (!form) throw refuse(404, S.FORM_MISSING_MESSAGE, 'form-missing');
        if (form.open === false) throw refuse(403, S.FORM_CLOSED_MESSAGE, 'form-closed');
        var field = (form.fields || []).filter(function (f) { return f.id === fieldId && f.type === 'file'; })[0];
        if (!field) throw refuse(404, 'This form does not take a file here. Please reload the page and try again.', 'field-missing');
        return new Promise(function (resolve, reject) {
          readCapped(req, MAX_BYTES, function (err, buffer) {
            if (err === 'too-large') return reject(refuse(413, forms.FILE_TOO_LARGE, 'too-large'));
            if (err) return reject(refuse(400, forms.FILE_UPLOAD_FAILED, 'upload-failed'));
            resolve({ field: field, buffer: buffer });
          });
        });
      }).then(function (got) {
        var buffer = got.buffer, field = got.field;
        if (!buffer || !buffer.length) throw refuse(400, forms.FILE_EMPTY, 'empty');
        var kind = sniff(buffer);
        if (!accepts(field, kind)) throw refuse(415, forms.FILE_WRONG_KIND[forms.fileAccept(field)], 'wrong-kind');
        var token = crypto.randomBytes(16).toString('hex'), name = cleanName(given, kind);
        /* private: no makePublic, and nothing a browser could run even if it were ever served as stored */
        return fb.bucket.file(tmpPath(eventId, formId, fieldId, token)).save(buffer, {
          resumable: false,
          metadata: {
            contentType: KINDS[kind].type, cacheControl: 'private, no-store', contentDisposition: 'attachment',
            metadata: { temporary: '1', uploadedAt: new Date().toISOString(), name: name, kind: kind, size: String(buffer.length) }
          }
        }).then(function () {
          send(200, { ok: true, file: { token: token, name: name, size: buffer.length, kind: kind } });
          sweep(fb, eventId);
        });
      });
    }).catch(fault);
  });
}

/* GET /api/event/registrations/file — the caller is checked exactly as for GET /api/event/registrations (lib/http.js
   checkCaller; lib/access-control.js READ_SECTIONS lists this path under Registrations). */
function handleDownload(req, res) {
  H.requireMember(req, res, function (fb) {
    var S = shared();
    S.guard(res, H.sendJson, 'open this file', function () {
      var qs = query(req), eventId = H.str(qs.get('eventId'), 100), id = H.str(qs.get('id'), 200), fieldId = H.str(qs.get('field'), 60);
      if (!S.validEventId(eventId)) return H.sendJson(res, 400, { error: 'A valid eventId is required.' });
      if (!/^[A-Za-z0-9_-]{1,120}$/.test(id) || /^__.*__$/.test(id) || !forms.FIELD_ID_RE.test(fieldId)) return H.sendJson(res, 400, { error: 'That file could not be found.' });
      var ev = S.eventDoc(fb, eventId);
      Promise.all([ev.get(), ev.collection('registrations').doc(id).get()]).then(function (r) {
        if (!S.liveEvent(r[0])) throw S.httpError(404, 'No event found for "' + eventId + '".');
        if (!r[1].exists) throw S.httpError(404, 'That registration no longer exists.');
        var reg = r[1].data() || {}, a = isObj(reg.answers) ? reg.answers[fieldId] : null;
        if (!has(isObj(reg.answers) ? reg.answers : {}, fieldId) || !isFileAnswer(a)) throw S.httpError(404, 'That response has no file here.');
        var formId = (typeof reg.formId === 'string' && reg.formId) || forms.DEFAULT_FORM_ID;
        if (!forms.FORM_ID_RE.test(formId)) throw S.httpError(404, 'That response has no file here.');
        return fb.bucket.file(keptPath(eventId, formId, fieldId, a.file)).download().then(function (d) {
          var buffer = d && d[0];
          if (!Buffer.isBuffer(buffer)) throw S.httpError(404, 'This file is no longer available.');
          /* what it is, by its bytes again: never a type a browser would open in the page */
          var kind = sniff(buffer), type = kind ? KINDS[kind].type : 'application/octet-stream';
          var name = cleanName(a.name, kind || '').replace(/[^\x20-\x7E]+/g, '_').replace(/["\\]/g, '_');
          if (res.headersSent) return;
          res.writeHead(200, {
            'Content-Type': type, 'Content-Length': String(buffer.length),
            'Content-Disposition': 'attachment; filename="' + name + '"; filename*=UTF-8\'\'' + encodeURIComponent(cleanName(a.name, kind || '')),
            'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox'
          });
          res.end(req.method === 'HEAD' ? undefined : buffer);
        }, function (err) {
          if (isGone(err)) throw S.httpError(404, 'This file is no longer available.');
          throw err;
        });
      }).catch(function (err) { S.answerError(res, H.sendJson, err, 'open this file'); });
    });
  });
}

module.exports = {
  handleUpload, handleDownload,
  KINDS, MAX_BYTES, TMP_FOLDER, KEPT_FOLDER, TEMP_MAX_AGE_MS, UPLOAD_LIMIT, UPLOAD_EVENT_LIMIT,
  sniff, accepts, cleanName, zipNames, readCapped, tmpPath, keptPath,
  claim, unclaim, removeFor, sweep, isFileAnswer, sizeLabel, downloadPath, requestOrigin
};
