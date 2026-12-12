// A document a button or a link of an event's site opens: a brochure, an agenda, a nomination form.
//
//   POST /api/event/site/file   handleSiteFile   { eventId, fileName, dataBase64 } -> { url, path, name, contentType, size }
//
// The site editor's Link pop-up sends it ("A file (PDF brochure, agenda…)", editor-template-ui.js; RevampCore.uploadFile
// in edit-event-core.js) and writes the address it gets back as the link. A sibling of the picture upload
// (POST /api/event/upload, lib/api-events.js): the same sign-in, the same role and portal checks (lib/http.js
// requireAdmin, which reads the event from the body), the same way of storing.
//
// WHAT IS KEPT: a PDF, a Word document (.docx), a PowerPoint presentation (.pptx) or an Excel workbook (.xlsx), at
// most 20 MB. What a file is, is read from its bytes, never from its name or the type the browser announced: a PDF
// starts with "%PDF-"; the three Office formats are ZIP files whose list of parts names the document's main part
// ([Content_Types].xml and word/document.xml, ppt/presentation.xml or xl/workbook.xml). A program renamed
// "brochure.pdf" is neither and is refused. An Office file that carries macros (a vbaProject.bin part) is refused
// too: it can run code on the computer of the visitor who opens it.
//
// WHERE: events/<eventId>/files/<time>-<random>-<name>.<ext>, public, with the type its bytes are and a
// Content-Disposition (inline for a PDF, so it opens in the browser's tab; attachment for the Office formats, which
// a browser cannot show). The name is unique for ever, so the object never changes and may be cached for a year;
// replacing a file is a new file and a new address. A copy of the event (clone) copies the folder and moves the
// links with it (lib/api-events.js referenceRewriter), as it does for pictures.
//
// Every handler answers the request on every path, and nothing may throw inside a promise callback (see
// lib/api-events.js for why).
'use strict';
const crypto = require('crypto');
const { sendJson, parseJsonBody, requireAdmin, isEventId, str } = require('./http');
const { logActivity, actorOf } = require('./activity');

const MAX_FILE_BYTES = 20 * 1024 * 1024;
/* base64 is 4/3 of the bytes; the rest is the JSON around it. Under the platform's own ceiling (lib/http.js, 32 MB). */
const MAX_FILE_BODY = Math.ceil(MAX_FILE_BYTES * 4 / 3) + 64 * 1024;
const FOLDER = 'files';
const TOO_LARGE = 'This file is larger than 20 MB. Choose a smaller one.';
const NOT_A_DOCUMENT = 'Only PDF, Word, PowerPoint and Excel files can be added.';
const HAS_MACROS = 'This file carries macros, which cannot be added. Save it without macros (as .docx, .pptx or .xlsx) and try again.';

/* the four kinds: the type a browser is told, the extension the stored name gets, how it is handed over */
const TYPES = {
  pdf: { contentType: 'application/pdf', ext: 'pdf', inline: true },
  docx: { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
  pptx: { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' },
  xlsx: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' }
};
const MAIN_PARTS = { 'word/document.xml': 'docx', 'ppt/presentation.xml': 'pptx', 'xl/workbook.xml': 'xlsx' };

function fail(res, where, err, message) {
  if (err && err.status) return sendJson(res, err.status, { error: err.message });
  console.error('api-site-file: ' + where + ' failed — ' + ((err && err.stack) || err));
  sendJson(res, 500, { error: message || 'Something went wrong on the server. Please try again.' });
}
function reject(status, message) { return Object.assign(new Error(message), { status: status }); }

/* The names of a ZIP file's parts, read from its central directory (the list at its end), or null when the bytes
   are not a ZIP this can read. Nothing is unpacked. */
function zipNames(buf) {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return null;
  var end = -1;
  for (var i = buf.length - 22, stop = Math.max(0, buf.length - 22 - 65535); i >= stop; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end === -1) return null;
  var count = buf.readUInt16LE(end + 10), at = buf.readUInt32LE(end + 16);
  var names = [];
  for (var n = 0; n < count && n < 20000; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return null;
    var nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), commentLen = buf.readUInt16LE(at + 32);
    if (at + 46 + nameLen > buf.length) return null;
    names.push(buf.toString('utf8', at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

/* What these bytes are: { kind: 'pdf' | 'docx' | 'pptx' | 'xlsx' } or { error, status } */
function sniffDocument(buf) {
  if (!buf || !buf.length) return { status: 400, error: 'This file is empty. Choose another one.' };
  if (buf.length > MAX_FILE_BYTES) return { status: 413, error: TOO_LARGE };
  if (buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-') return { kind: 'pdf' };
  var names = zipNames(buf);
  if (!names || names.indexOf('[Content_Types].xml') === -1) return { status: 415, error: NOT_A_DOCUMENT };
  var kind = '';
  names.forEach(function (name) { if (!kind && MAIN_PARTS[name]) kind = MAIN_PARTS[name]; });
  if (!kind) return { status: 415, error: NOT_A_DOCUMENT };
  if (names.some(function (name) { return /(^|\/)vbaProject\.bin$/i.test(name); })) return { status: 415, error: HAS_MACROS };
  return { kind: kind };
}

/* What is kept of the person's own file name: letters, digits and hyphens (never a path, never its extension) */
function safeBase(fileName) {
  return String(fileName == null ? '' : fileName).split(/[\\/]/).pop().replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'file';
}

function publicUrl(fb, storagePath) {
  return 'https://storage.googleapis.com/' + fb.bucket.name + '/' + storagePath.split('/').map(encodeURIComponent).join('/');
}

function handleSiteFile(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      try {
        var eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
        if (!isEventId(eventId) || eventId.indexOf('import-') === 0) return sendJson(res, 400, { error: 'A valid eventId is required.' });
        var fileName = str(body.fileName, 200) || 'file';
        if (typeof body.dataBase64 !== 'string' || !body.dataBase64) return sendJson(res, 400, { error: 'This file is empty. Choose another one.' });
        var b64 = body.dataBase64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+\/]*={0,2}$/.test(b64)) return sendJson(res, 400, { error: 'The file did not arrive intact. Please try again.' });
        var buffer = Buffer.from(b64, 'base64');
        var what = sniffDocument(buffer);
        if (what.error) return sendJson(res, what.status, { error: what.error });
        var type = TYPES[what.kind];
        var shownName = safeBase(fileName) + '.' + type.ext;
        var storagePath = 'events/' + eventId + '/' + FOLDER + '/' + Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex') + '-' + shownName;

        fb.db.collection('events').doc(eventId).get().then(function (snap) {
          var d = snap.exists ? snap.data() || {} : null;
          if (!d || !d.createdAt) throw reject(404, 'No event found for "' + eventId + '".');
          if (d.deletedAt) throw reject(404, 'This event has been deleted. Restore it before adding files.');
          var file = fb.bucket.file(storagePath);
          return file.save(buffer, {
            resumable: false,
            metadata: {
              contentType: type.contentType,
              contentDisposition: (type.inline ? 'inline' : 'attachment') + '; filename="' + shownName + '"',
              cacheControl: 'public, max-age=31536000, immutable',
              metadata: { uploadedBy: String(actorOf(decoded) || ''), originalName: fileName.replace(/[^\x20-\x7E]/g, '_').slice(0, 120) }
            }
          }).then(function () {
            return file.makePublic().catch(function (err) {
              // a file nobody can open must not be left behind looking like a successful upload
              return file.delete().catch(function () { /* best effort */ }).then(function () { throw err; });
            });
          });
        }).then(function () {
          sendJson(res, 200, { url: publicUrl(fb, storagePath), path: storagePath, name: shownName, contentType: type.contentType, size: buffer.length });
          logActivity(fb, eventId, decoded, 'file-uploaded', 'File added for a link: ' + fileName.slice(0, 120), { area: 'design' });
        }).catch(function (err) { fail(res, 'file', err, 'The file could not be stored. Please try again.'); });
      } catch (err) { fail(res, 'file', err); }
    }, MAX_FILE_BODY, TOO_LARGE);
  });
}

module.exports = { handleSiteFile, _shared: { sniffDocument, zipNames, safeBase, TYPES, MAX_FILE_BYTES, FOLDER } };
