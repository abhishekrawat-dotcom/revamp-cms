/* node functions/lib/link-popup-choices.test.js — the site editor's Link pop-up, three more places a link can go
   (5 Dec 2026): "A page of this site", "Add to calendar" and "A file (PDF brochure, agenda…)".

     1. lib/api-site-file.js on its own: what a file is, read from its bytes
     2. POST /api/event/site/file through the real router (lib/api.js handleApi) against an in-memory Firestore and
        Storage: each kind kept, what is refused and in which words, who may send it
     3. GET /api/public/calendar: a visitor needs no sign-in and no registration; what the file says
     4. the pop-up itself (editor-template-ui.js, its link part run here on a stand-in page): the choices offered, the
        link each one writes, and what the pop-up says of a link it finds
     5. a link of each kind is kept by the sanitizer and by the publish step
     6. RevampCore.uploadFile (edit-event-core.js) and the route's place in Settings › Access

   No network, no real project. Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(JSON.stringify(detail)).slice(0, 700) : '')); }
var realError = console.error;
console.error = function () {};       // the routes' own logging of expected refusals

/* ---------- an in-memory Firestore + Storage, just enough for these routes ---------- */
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function fakeFb() {
  var docs = {}, files = {}, meta = {}, madePublic = {}, seq = 0;
  function snap(p) { var d = docs[p]; return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return d ? clone(d) : undefined; }, get: function (k) { return d ? d[k] : undefined; } }; }
  function docRef(p) {
    return { id: p.split('/').pop(), path: p,
      collection: function (n) { return colRef(p + '/' + n); },
      get: function () { return Promise.resolve(snap(p)); },
      set: function (data, o) { docs[p] = Object.assign(o && o.merge && docs[p] ? docs[p] : {}, clone(data)); return Promise.resolve(); },
      update: function (data) { docs[p] = Object.assign(docs[p] || {}, clone(data)); return Promise.resolve(); },
      delete: function () { delete docs[p]; return Promise.resolve(); } };
  }
  function colRef(p) {
    var q = { path: p,
      doc: function (id) { return docRef(p + '/' + (id || ('auto' + (++seq)))); },
      add: function (data) { var r = docRef(p + '/auto' + (++seq)); docs[r.path] = clone(data); return Promise.resolve(r); },
      orderBy: function () { return q; }, limit: function () { return q; }, where: function () { return q; }, select: function () { return q; },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).map(snap);
        return Promise.resolve({ docs: list, size: list.length, empty: !list.length, forEach: function (f) { list.forEach(f); } });
      } };
    return q;
  }
  var bucket = { name: 'test-bucket',
    file: function (p) {
      return { name: p,
        save: function (buf, o) { files[p] = buf; meta[p] = (o && o.metadata) || {}; return Promise.resolve(); },
        makePublic: function () { madePublic[p] = true; return Promise.resolve(); },
        delete: function () { delete files[p]; return Promise.resolve(); },
        download: function () { return files[p] ? Promise.resolve([files[p]]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); } };
    } };
  var auth = { verifyIdToken: function (t) { return Promise.resolve({ email: t + '@timesinternet.in', uid: 'u-' + t, email_verified: true, firebase: { sign_in_provider: 'google.com' } }); } };
  return { db: { collection: function (n) { return colRef(n); } }, bucket: bucket, auth: auth, docs: docs, files: files, meta: meta, madePublic: madePublic };
}
var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
process.env.ACCESS_CONFIG_DOC = 'config/test-link-popup-access';

var api = require('./api');
var hooks = api._testHooks;
var sanitize = require('./sanitize');
var SF = require('./api-site-file');
var AC = require('./access-control');

/* one request through the real router; who: the person signed in ('asha' unless said), null for nobody */
function call(method, url, body, who) {
  return new Promise(function (resolve) {
    var headers = { host: 'localhost', 'content-type': 'application/json' };
    if (who !== null) headers.authorization = 'Bearer ' + (who || 'asha');
    var req = { method: method, url: url, headers: headers, socket: {}, rawBody: Buffer.from(body === undefined ? '' : JSON.stringify(body)) };
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, h) { res.statusCode = s; Object.keys(h || {}).forEach(function (k) { res.headers[k.toLowerCase()] = h[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) { var t = b === undefined ? '' : String(b), j = null; try { j = JSON.parse(t); } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: t, headers: res.headers }); } };
    api.handleApi(req, res);
  });
}

/* ---------- files, built here byte by byte ---------- */
/* a ZIP with these part names, nothing in them (stored, no compression): what an Office file is, as far as its list of parts goes */
function zipOf(names) {
  var locals = [], central = [], offset = 0;
  names.forEach(function (name) {
    var n = Buffer.from(name, 'utf8');
    var local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(n.length, 26);
    var cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(offset, 42);
    locals.push(local, n); central.push(cd, n);
    offset += 30 + n.length;
  });
  var cdBuf = Buffer.concat(central);
  var end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat([cdBuf, end]));
}
var PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
var DOCX = zipOf(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
var PPTX = zipOf(['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slides/slide1.xml']);
var XLSX = zipOf(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml']);
var DOCM = zipOf(['[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin']);
var PLAIN_ZIP = zipOf(['readme.txt', 'setup.exe']);
var EXE = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xFF\xFF', 'latin1'), Buffer.alloc(200)]);
var HTML = Buffer.from('<!doctype html><script>alert(1)</script>');
var b64 = function (buf) { return buf.toString('base64'); };
var STORE = 'https://storage.googleapis.com/test-bucket/';
var EV = 'qa-link-popup', OTHER = 'qa-link-popup-hr';
var NOW = '2026-12-05T06:00:00.000Z';

(async function () {
  /* ---------- 1. what a file is ---------- */
  var S = SF._shared;
  check('1 a PDF is known by its first bytes', S.sniffDocument(PDF).kind === 'pdf');
  check('1 a Word, a PowerPoint and an Excel file are known by the parts they hold', S.sniffDocument(DOCX).kind === 'docx' && S.sniffDocument(PPTX).kind === 'pptx' && S.sniffDocument(XLSX).kind === 'xlsx');
  check('1 a program is not a document', S.sniffDocument(EXE).status === 415 && S.sniffDocument(EXE).error === 'Only PDF, Word, PowerPoint and Excel files can be added.', S.sniffDocument(EXE));
  check('1 a web page, a ZIP of other things, and "%PDF-" that is not at the start: refused', S.sniffDocument(HTML).status === 415 && S.sniffDocument(PLAIN_ZIP).status === 415 &&
    S.sniffDocument(Buffer.concat([Buffer.from('<script>x</script>'), PDF])).status === 415);
  check('1 an Office file with macros is refused, and told what to do', S.sniffDocument(DOCM).status === 415 && /macros/.test(S.sniffDocument(DOCM).error) && /without macros/.test(S.sniffDocument(DOCM).error));
  check('1 a ZIP cut short is not read as a document', S.sniffDocument(DOCX.slice(0, DOCX.length - 30)).status === 415);
  check('1 an empty file, and one over 20 MB', S.sniffDocument(Buffer.alloc(0)).status === 400 && S.sniffDocument(Buffer.concat([PDF, Buffer.alloc(S.MAX_FILE_BYTES)])).status === 413 &&
    S.sniffDocument(Buffer.concat([PDF, Buffer.alloc(S.MAX_FILE_BYTES)])).error === 'This file is larger than 20 MB. Choose a smaller one.');
  check('1 the kept name: letters, digits and hyphens, never a path or the sender\'s extension', S.safeBase('../../etc/Brochure 2027 (final).PDF.exe') === 'brochure-2027-final-pdf' && S.safeBase('') === 'file' && S.safeBase('agenda.pdf') === 'agenda');
  check('1 no type that a browser runs', Object.keys(S.TYPES).every(function (k) { return /^application\/(pdf|vnd\.openxmlformats-officedocument\.)/.test(S.TYPES[k].contentType); }));

  /* ---------- 2. the route ---------- */
  FB.docs['config/test-link-popup-access'] = { defaultRole: 'editor', members: {
    'vic@timesinternet.in': { role: 'viewer', portals: ['all'] },
    'pat@timesinternet.in': { role: 'editor', portals: ['hr'] } } };
  FB.docs['events/' + EV] = { name: 'QA Summit; 2027', createdAt: NOW, portal: 'cio', published: true, start: '2027-02-10T09:30', end: '2027-02-11T18:00', venue: 'Taj Lands End, Mumbai', city: 'Mumbai' };
  FB.docs['events/' + OTHER] = { name: 'HR Summit', createdAt: NOW, portal: 'hr', published: true };
  FB.docs['events/qa-link-popup-gone'] = { name: 'Gone', createdAt: NOW, deletedAt: NOW, portal: 'cio' };

  var r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'Brochure 2027.pdf', dataBase64: b64(PDF) });
  var p = r.body && r.body.path;
  check('2 a PDF is kept under the event\'s folder, with a safe name', r.status === 200 && /^events\/qa-link-popup\/files\/[a-z0-9]+-[0-9a-f]{12}-brochure-2027\.pdf$/.test(p) && r.body.url === STORE + p && r.body.name === 'brochure-2027.pdf' && r.body.size === PDF.length, r.body);
  check('2 …stored as a PDF that opens in the browser, public, cached', p && FB.files[p] && FB.files[p].equals(PDF) && FB.meta[p].contentType === 'application/pdf' &&
    FB.meta[p].contentDisposition === 'inline; filename="brochure-2027.pdf"' && /immutable/.test(FB.meta[p].cacheControl) && FB.madePublic[p] === true, p && FB.meta[p]);
  var log = Object.keys(FB.docs).filter(function (k) { return k.indexOf('events/' + EV + '/activity/') === 0; }).map(function (k) { return FB.docs[k]; });
  check('2 …and written in the event\'s history', log.some(function (e) { return e.action === 'file-uploaded' && /Brochure 2027\.pdf/.test(e.detail); }), log);

  var kinds = [['agenda.docx', DOCX, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
    ['deck.pptx', PPTX, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'],
    ['rates.xlsx', XLSX, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx']];
  for (var i = 0; i < kinds.length; i++) {
    r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: kinds[i][0], dataBase64: b64(kinds[i][1]) });
    var kp = r.body && r.body.path, km = kp && FB.meta[kp];
    check('2 a .' + kinds[i][3] + ' is kept as what it is, and downloads', r.status === 200 && new RegExp('\\.' + kinds[i][3] + '$').test(kp) && r.body.contentType === kinds[i][2] && km.contentType === kinds[i][2] &&
      /^attachment; filename="[a-z0-9-]+\.[a-z]+"$/.test(km.contentDisposition), [r.status, r.body, km]);
  }
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'agenda.docx', dataBase64: 'data:application/msword;base64,' + b64(PDF) });
  check('2 the type and the extension come from the bytes, never from the name', r.status === 200 && /-agenda\.pdf$/.test(r.body.path) && FB.meta[r.body.path].contentType === 'application/pdf', r.body);

  var before = Object.keys(FB.files).length;
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'brochure.pdf', dataBase64: b64(EXE) });
  check('2 a program renamed "brochure.pdf" is refused in plain words', r.status === 415 && r.body.error === 'Only PDF, Word, PowerPoint and Excel files can be added.', r.body);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'page.pdf', dataBase64: b64(HTML) });
  check('2 a web page renamed .pdf is refused', r.status === 415, r.body);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'macro.docx', dataBase64: b64(DOCM) });
  check('2 a Word file with macros is refused', r.status === 415 && /macros/.test(r.body.error), r.body);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'big.pdf', dataBase64: b64(Buffer.concat([PDF, Buffer.alloc(S.MAX_FILE_BYTES)])) });
  check('2 over 20 MB is refused: "This file is larger than 20 MB"', r.status === 413 && /^This file is larger than 20 MB/.test(r.body.error), [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'none.pdf', dataBase64: '' });
  check('2 an empty file is refused', r.status === 400 && /empty/.test(r.body.error), r.body);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'x.pdf', dataBase64: '@@not base64@@' });
  check('2 a file that did not arrive whole is refused', r.status === 400, r.body);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'x.pdf', dataBase64: b64(PDF) }, null);
  check('2 someone signed out is refused (401)', r.status === 401, [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'x.pdf', dataBase64: b64(PDF) }, 'vic');
  check('2 a Viewer is refused (403)', r.status === 403 && r.body.code === 'view-only', [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: EV, fileName: 'x.pdf', dataBase64: b64(PDF) }, 'pat');
  check('2 an event of a portal that is not theirs is refused (403), as a picture is', r.status === 403 && r.body.code === 'not-your-portal', [r.status, r.body]);
  var picture = await call('POST', '/api/event/upload', { eventId: EV, kind: 'media', fileName: 'x.png', mimeType: 'image/png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }, 'pat');
  check('2 …the picture route answers the same person the same way', picture.status === r.status && picture.body.code === r.body.code, [picture.status, picture.body]);
  r = await call('POST', '/api/event/site/file', { eventId: OTHER, fileName: 'x.pdf', dataBase64: b64(PDF) }, 'pat');
  check('2 …and their own portal\'s event takes it', r.status === 200 && r.body.path.indexOf('events/' + OTHER + '/files/') === 0, [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: 'qa-link-popup-none', fileName: 'x.pdf', dataBase64: b64(PDF) });
  check('2 an event that does not exist: 404', r.status === 404, [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: 'qa-link-popup-gone', fileName: 'x.pdf', dataBase64: b64(PDF) });
  check('2 a deleted event: 404', r.status === 404 && /deleted/.test(r.body.error), [r.status, r.body]);
  r = await call('POST', '/api/event/site/file', { eventId: '../' + EV, fileName: 'x.pdf', dataBase64: b64(PDF) });
  var r2 = await call('POST', '/api/event/site/file', { eventId: 'import-abc', fileName: 'x.pdf', dataBase64: b64(PDF) });
  check('2 an id that is no event\'s: 400', r.status === 400 && r2.status === 400, [r.status, r2.status]);
  check('2 nothing refused was stored', Object.keys(FB.files).length === before + 1 && Object.keys(FB.files).every(function (k) { return /^events\/qa-link-popup(-hr)?\/files\/[a-z0-9-]+\.(pdf|docx|pptx|xlsx)$/.test(k); }), Object.keys(FB.files));

  /* ---------- 3. the calendar file ---------- */
  r = await call('GET', '/api/public/calendar?eventId=' + EV, undefined, null);
  var ics = r.text;
  check('3 a visitor with no sign-in and no registration gets the event as a calendar file', r.status === 200 && /^text\/calendar/.test(r.headers['content-type']) &&
    r.headers['content-disposition'] === 'attachment; filename="' + EV + '.ics"' && /^public, max-age=\d+/.test(r.headers['cache-control']), [r.status, r.headers]);
  check('3 a valid VCALENDAR with one VEVENT, CRLF lines', /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/.test(ics) && /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/.test(ics) && ics.split('BEGIN:VEVENT').length === 2 && !/[^\r]\n/.test(ics), ics);
  check('3 the right times: India time written in UTC', /\r\nDTSTART:20270210T040000Z\r\nDTEND:20270211T123000Z\r\n/.test(ics), ics);
  check('3 the name and the place, escaped, the city not said twice', /\r\nSUMMARY:QA Summit\\; 2027\r\n/.test(ics) && /\r\nLOCATION:Taj Lands End\\, Mumbai\r\n/.test(ics), ics);
  check('3 the site\'s address', /\r\nURL:http:\/\/localhost\/e\/qa-link-popup\r\n/.test(ics) || /\r\nURL:https?:\/\/[^\r]*qa-link-popup\r\n/.test(ics), ics);
  r = await call('GET', '/api/public/calendar?eventId=' + OTHER, undefined, null);
  check('3 an event with no date: a plain 404 that says so', r.status === 404 && /no date yet/.test(r.text) && r.headers['cache-control'] === 'no-store', [r.status, r.text]);
  FB.docs['events/qa-link-popup-draft'] = { name: 'Draft', createdAt: NOW, portal: 'cio', published: false, start: '2027-03-01' };
  r = await call('GET', '/api/public/calendar?eventId=qa-link-popup-draft', undefined, null);
  check('3 an event that is not published: 404', r.status === 404, [r.status, r.text]);

  /* ---------- 4. the pop-up ---------- */
  var SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'editor-template-ui.js'), 'utf8');
  var from = SRC.indexOf('  var linkPop = null, linkCtx = null;'), to = SRC.indexOf('  // dirty-check for exitEdit below');
  check('4 the link part of the editor is where it was', from !== -1 && to > from);
  function el(attrs) {
    var a = Object.assign({}, attrs || {});
    return { attrs: a, isConnected: true,
      getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(a, k) ? a[k] : null; },
      hasAttribute: function (k) { return Object.prototype.hasOwnProperty.call(a, k); },
      setAttribute: function (k, v) { a[k] = String(v); }, removeAttribute: function (k) { delete a[k]; } };
  }
  var fields = {}, toasts = [];
  function field(name) { return fields[name] || (fields[name] = { value: '', checked: false, hidden: false, disabled: false, textContent: '', clicks: 0, files: [], focus: function () {}, select: function () {}, click: function () { this.clicks++; } }); }
  var uploads = [];
  var world = {
    console: console, window: null, Promise: Promise, String: String, Array: Array, encodeURIComponent: encodeURIComponent, decodeURIComponent: decodeURIComponent, URL: URL,
    eventId: EV, currentEvent: { start: '2027-02-10T09:30', dateMode: 'exact' }, pagesNow: [{ slug: 'award-categories', title: 'Award Categories' }, { slug: 'faqs', title: 'FAQs' }],
    selectedEl: null, anchorOf: function (e) { return e; }, formsApi: function () { return null; }, formName: function () { return ''; },
    escHtml: function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); },
    positionToolbars: function () {}, showToast: function (t) { toasts.push(t); }, clearAiGenerated: function () {}, commits: 0, buildToolbar: function () {}, selectElement: function () {},
    canvas: { doc: { getElementById: function () { return null; } }, win: { getSelection: function () { return { rangeCount: 0 }; } }, sections: function () { return []; }, anchorFor: function () { return 'x'; } },
    RevampCore: { uploadFile: function (id, file) { return new Promise(function (resolve, reject) { uploads.push({ id: id, file: file, resolve: resolve, reject: reject }); }); } }
  };
  world.window = world;
  world.sitePages = function () { return world.pagesNow; };
  world.commitNow = function () { world.commits++; };
  world.linkPopEl = { hidden: true, style: {}, html: '', set innerHTML(v) { this.html = v; fields = {}; }, get innerHTML() { return this.html; },
    querySelector: function (sel) { var m = /data-link="([^"]+)"/.exec(sel); return m ? field(m[1]) : null; }, querySelectorAll: function () { return []; } };
  vm.createContext(world);
  vm.runInContext(SRC.slice(from, to) + '\nlinkPop = linkPopEl;\nthis.T = { describeLink: describeLink, linkKindOf: linkKindOf, openLinkPop: openLinkPop, readLinkForm: readLinkForm, writeLink: writeLink, applyLink: applyLink, ' +
    'removeLink: removeLink, uploadLinkFile: uploadLinkFile, pickLinkFile: pickLinkFile, closeLinkPop: closeLinkPop, linkFileName: linkFileName, ctx: function () { return linkCtx; } };', world);
  var T = world.T;
  function open(anchor) { world.selectedEl = anchor; T.openLinkPop(); return world.linkPopEl.html; }
  function options(html) { return (/<select data-link="kind">([\s\S]*?)<\/select>/.exec(html) || ['', ''])[1]; }

  var btn = el({ href: '#', class: 'btn' });
  var html = open(btn), opts = options(html);
  check('4 the three new choices are offered, in plain words', /<option value="page">A page of this site<\/option>/.test(opts) && /<option value="calendar">Add to calendar<\/option>/.test(opts) &&
    /<option value="file">A file \(PDF brochure, agenda…\)<\/option>/.test(opts), opts);
  check('4 the choices there before are all still there', ['web', 'section', 'email', 'form'].every(function (k) { return opts.indexOf('<option value="' + k + '">') !== -1; }), opts);
  check('4 the pages are listed by their names, the home page first', /<select data-link="page"><option value="home">Home<\/option><option value="award-categories">Award Categories<\/option><option value="faqs">FAQs<\/option><\/select>/.test(html), html);
  check('4 "Add to calendar" has no field of its own, only what it does', /<span class="tpl-pop-now" data-link-row="calendar">[^<]+<\/span>/.test(html) && !/data-link-row="calendar"[^>]*>\s*<(input|select)/.test(html));
  check('4 the file row: the name, one action, the four kinds only', /data-link="file-name"/.test(html) && /data-link="file-pick"/.test(html) && /<input type="file" data-link="file-input" accept="\.pdf,\.docx,\.pptx,\.xlsx,[^"]*" hidden>/.test(html));
  check('4 with no file yet the action is "Choose a file"', field('file-pick').textContent === 'Choose a file' && /PDF, Word, PowerPoint or Excel, up to 20 MB/.test(field('file-name').textContent));

  /* a page of this site */
  field('kind').value = 'page'; field('page').value = 'award-categories';
  var dest = T.readLinkForm();
  check('4 a page: the link the top bar\'s own tabs are (data-rv-page-link, the slug as its address)', dest.href === 'award-categories' && dest.page === 'award-categories' && !dest.error, dest);
  T.applyLink();
  check('4 …written on the button in one step', btn.attrs['data-rv-page-link'] === 'award-categories' && btn.attrs.href === 'award-categories' && world.commits === 1 && /Linked to the page “Award Categories”/.test(toasts.pop()), [btn.attrs, world.commits]);
  check('4 …and read back by the pop-up', T.linkKindOf(btn) === 'page' && T.describeLink(btn) === 'Goes to the page “Award Categories”.');
  html = open(btn);
  check('4 …which opens on that page', field('kind').value === 'page' && field('page').value === 'award-categories');
  field('page').value = 'home';
  check('4 the home page', T.readLinkForm().page === 'home' && T.readLinkForm().href === '#');
  field('kind').value = 'web'; field('web').value = 'https://example.org/tickets';
  T.applyLink();
  check('4 a page link given a web address stops being a page link', !('data-rv-page-link' in btn.attrs) && btn.attrs.href === 'https://example.org/tickets', btn.attrs);
  world.pagesNow = [];
  opts = options(open(el({ href: '#' })));
  check('4 a one-page site is not offered "A page of this site"', opts.indexOf('value="page"') === -1 && opts.indexOf('value="calendar"') !== -1, opts);
  check('4 …and a page link left from before is shown as it is, not as a page', T.linkKindOf(el({ href: 'faqs', 'data-rv-page-link': 'faqs' })) === 'web');
  world.pagesNow = [{ slug: 'faqs', title: 'FAQs' }];

  /* add to calendar */
  var cal = el({ href: '#', target: '_blank', rel: 'noopener' });
  open(cal);
  field('kind').value = 'calendar';
  dest = T.readLinkForm();
  check('4 Add to calendar: the event\'s public calendar file, nothing to fill in', dest.href === '/api/public/calendar?eventId=' + EV && !dest.newTab && !dest.error, dest);
  world.commits = 0;
  T.applyLink();
  check('4 …written in one step, in the same tab', cal.attrs.href === '/api/public/calendar?eventId=' + EV && !('target' in cal.attrs) && world.commits === 1, cal.attrs);
  check('4 …and read back', T.linkKindOf(cal) === 'calendar' && T.describeLink(cal) === 'Gives the visitor the event as a calendar file.');
  world.currentEvent = { start: '', dateLabel: 'March 2027', dateMode: 'month' };
  opts = options(open(el({ href: '#' })));
  check('4 no date: the choice is shown switched off, saying why', /<option value="calendar" disabled>Add to calendar \(add the event date in Basics first\)<\/option>/.test(opts), opts);
  field('kind').value = 'calendar';
  check('4 …and cannot be applied', T.readLinkForm().error === 'Add the event date in Basics first.');
  world.currentEvent = { start: '2027-02-10', dateMode: 'tbd' };
  check('4 a date "to be announced" is no date', /value="calendar" disabled/.test(options(open(el({ href: '#' })))));
  world.currentEvent = { start: '2027-02-10' };
  check('4 a day with no time is a date', /<option value="calendar">/.test(options(open(el({ href: '#' })))));

  /* a file */
  var fileBtn = el({ href: '#' });
  open(fileBtn);
  field('kind').value = 'file';
  check('4 a file: nothing can be applied before one is chosen', T.readLinkForm().error === 'Choose a file first.');
  T.pickLinkFile();
  check('4 "Choose a file" opens the computer\'s file window', field('file-input').clicks === 1);
  world.commits = 0;
  T.uploadLinkFile({ name: 'Brochure 2027.pdf', size: 1000 });
  check('4 the file picked is sent with the event\'s id', uploads.length === 1 && uploads[0].id === EV && uploads[0].file.name === 'Brochure 2027.pdf');
  check('4 while it is on its way the pop-up says so and Apply waits', /Adding “Brochure 2027\.pdf”…/.test(field('file-name').textContent) && field('apply').disabled === true && field('file-pick').hidden === true &&
    /still being added/.test(T.readLinkForm().error));
  var FILE_URL = STORE + 'events/' + EV + '/files/mb1x2y3z-0123456789ab-brochure-2027.pdf';
  uploads[0].resolve({ url: FILE_URL, name: 'brochure-2027.pdf' });
  await new Promise(function (done) { setTimeout(done, 0); });
  check('4 once stored, the link is set to it at once: one step, a new tab', fileBtn.attrs.href === FILE_URL && fileBtn.attrs.target === '_blank' && fileBtn.attrs.rel === 'noopener' && world.commits === 1 &&
    /Linked to the file “brochure-2027\.pdf”/.test(toasts[toasts.length - 1]), [fileBtn.attrs, world.commits, toasts]);
  check('4 …and read back by its name', T.linkKindOf(fileBtn) === 'file' && T.describeLink(fileBtn) === 'Opens the file “brochure-2027.pdf”.' && T.linkFileName(FILE_URL) === 'brochure-2027.pdf');
  open(fileBtn);
  check('4 opened again, the pop-up shows the file\'s name and "Replace", nothing else', field('kind').value === 'file' && field('file-name').textContent === 'brochure-2027.pdf' && field('file-pick').textContent === 'Replace' && field('file-pick').hidden === false);
  T.uploadLinkFile({ name: 'virus.exe', size: 10 });
  uploads[1].reject(new Error('Only PDF, Word, PowerPoint and Excel files can be added.'));
  await new Promise(function (done) { setTimeout(done, 0); });
  check('4 a file that is refused: the reason is shown, the link stays as it was', field('error').textContent === 'Only PDF, Word, PowerPoint and Excel files can be added.' && field('error').hidden === false &&
    fileBtn.attrs.href === FILE_URL && field('file-name').textContent === 'brochure-2027.pdf' && field('apply').disabled === false);
  var late = el({ href: '#' });
  open(late); field('kind').value = 'file';
  T.uploadLinkFile({ name: 'late.pdf', size: 10 });
  T.closeLinkPop();
  uploads[2].resolve({ url: STORE + 'events/' + EV + '/files/x-0123456789ab-late.pdf', name: 'late.pdf' });
  await new Promise(function (done) { setTimeout(done, 0); });
  check('4 a pop-up closed while the file was on its way changes nothing', late.attrs.href === '#');
  check('4 an address that only looks like a file of ours is a web address', T.linkKindOf(el({ href: 'https://evil.example/events/x/files/a.pdf' })) === 'web' && T.linkFileName(STORE + 'events/x/media/a.png') === '');
  open(fileBtn);
  T.removeLink();
  check('4 Remove link takes the address and the new tab away', !('href' in fileBtn.attrs) && !('target' in fileBtn.attrs));
  world.eventId = '';
  opts = options(open(el({ href: '#' })));
  check('4 a design opened with no event offers neither the calendar nor a file', opts.indexOf('calendar') === -1 && opts.indexOf('value="file"') === -1, opts);
  check('4 choosing "A file" opens the file window straight away (one click less)', /if \(e\.target\.value === 'file' && linkCtx && !linkCtx\.file\) pickLinkFile\(\);/.test(SRC));
  check('4 UI words: no bare "ET", no "Revamp"', !/\bET\b|Revamp/.test(html.replace(/<[^>]+>/g, ' ')));

  /* ---------- 5. the sanitizer and the publish step ---------- */
  var links = '<a class="btn" href="/api/public/calendar?eventId=' + EV + '">Add to calendar</a>' +
    '<a class="btn" href="' + FILE_URL + '" target="_blank" rel="noopener">Download the brochure</a>' +
    '<a class="btn" data-rv-page-link="award-categories" href="award-categories">Categories</a>';
  var clean = sanitize.sanitizeHtml('<section data-rv-section="about" id="about"><h2>About</h2>' + links + '</section>');
  clean = typeof clean === 'string' ? clean : (clean && clean.html) || '';
  check('5 the sanitizer keeps all three links as written', clean.indexOf('href="/api/public/calendar?eventId=' + EV + '"') !== -1 && /href="[^"]*brochure-2027\.pdf" target="_blank" rel="noopener[^"]*"/.test(clean) && clean.indexOf('href="' + FILE_URL + '"') !== -1 &&
    clean.indexOf('data-rv-page-link="award-categories"') !== -1, clean);
  var PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>QA</title><meta name="rv-pages" content=\'[{"slug":"award-categories","title":"Award Categories"}]\'></head><body>' +
    '<section data-rv-section="hero" id="hero"><h1>QA Summit</h1>' + links + '</section>' +
    '<section data-rv-section="cats" id="cats" data-rv-page="award-categories"><h2>Categories</h2></section></body></html>';
  var live = hooks.publishTransform(PAGE, { eventId: EV, event: FB.docs['events/' + EV], mode: 'live', templateId: 'gen-' + EV, publicBase: 'https://sites.example' });
  check('5 the published page links to the calendar file on its own address', /<a class="btn" href="\/api\/public\/calendar\?eventId=qa-link-popup"/.test(live), live.slice(live.indexOf('<section'), live.indexOf('<section') + 600));
  check('5 …and to the file where the public can open it, in a new tab', live.indexOf('href="' + FILE_URL + '" target="_blank" rel="noopener"') !== -1);
  check('5 …and the page link is still a page link', /<a class="btn" data-rv-page-link="award-categories" href="[^"]*award-categories"/.test(live));
  var siteChecks = require('./site-checks');
  check('5 the calendar\'s address is one of the site\'s own (never reported as a link that leads nowhere)', /api\\\/public/.test(fs.readFileSync(require.resolve('./site-checks'), 'utf8')) && !!siteChecks);

  /* ---------- 6. the browser's side, and Settings › Access ---------- */
  var CORE = fs.readFileSync(path.join(__dirname, '..', '..', 'edit-event-core.js'), 'utf8');
  check('6 RevampCore.uploadFile sends the file to the route', /function uploadFile\(eventId, file\)\{[\s\S]{0,900}api\('POST', '\/api\/event\/site\/file'/.test(CORE) && /uploadFile: uploadFile/.test(CORE));
  check('6 …and says "larger than 20 MB" before sending one', /file\.size > MAX_FILE_BYTES\) return Promise\.reject\(apiError\('This file is larger than 20 MB/.test(CORE) && /var MAX_FILE_BYTES = 20 \* 1024 \* 1024;/.test(CORE));
  check('6 the route is an Editor\'s, in the Design part, an Events route', AC.needFor('POST', '/api/event/site/file') === 'editor' && JSON.stringify(AC.sectionsFor('POST', '/api/event/site/file')) === '["design"]' &&
    AC.productFor('POST', '/api/event/site/file') === 'events');

  console.error = realError;
  if (failures.length) { process.stdout.write('link-popup-choices: ' + (checks - failures.length) + ' passed, ' + failures.length + ' failed\n  ' + failures.join('\n  ') + '\n'); process.exit(1); }
  process.stdout.write('link-popup-choices: ' + checks + ' passed, 0 failed\n');
  process.exit(0);
})().catch(function (e) { console.error = realError; console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
