// node functions/lib/import-design.test.js — a design brought as a file (lib/import-design.js): what is kept, where, and what is said
'use strict';
const d = require('./import-design');

var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail ? ' — ' + JSON.stringify(detail) : '')); }
function b64(s) { return Buffer.from(s).toString('base64'); }
function byPath(up) { var o = {}; (up.files || []).forEach(function (f) { o[f.path] = f; }); return o; }

/* the CPL kind: one page, pictures chosen beside it without their folder, one picture left out */
var PAGE = '<!doctype html><html><head><link rel="stylesheet" href="css/site.css"><style>.hero{background:url("img/pitch.jpg")}</style></head>' +
  '<body><img src="img/batsman.jpg" srcset="img/batsman.jpg 1x, img/batsman@2x.jpg 2x"><img src="https://cdn.example.com/x.png">' +
  '<img src="data:image/png;base64,AAAA"><a href="#register">Go</a><img src="img/diving-save.jpg"><script src="https://cdn.tailwindcss.com"></script></body></html>';
var CSS = '@font-face{src:url(../fonts/Display.woff2)} .x{background:url(\'../img/stripes.png\')}';

(async function () {
  var up = await d.readUpload([
    { name: 'cpl.html', data: b64(PAGE) }, { name: 'site.css', data: b64(CSS) }, { name: 'pitch.jpg', data: b64('P') },
    { name: 'batsman.jpg', data: b64('B') }, { name: 'Display.woff2', data: b64('F') }, { name: 'stripes.png', data: b64('S') },
    { name: 'notes.docx', data: b64('no') }
  ]);
  var at = byPath(up);
  check('the page is the one .html file', up.html === 'cpl.html', up.html);
  check('a loose picture goes where the page asks for it', at['img/pitch.jpg'] && at['img/batsman.jpg'] && at['css/site.css'], Object.keys(at));
  check('a stylesheet\'s own pictures and fonts too, read from where it sits', at['fonts/Display.woff2'] && at['img/stripes.png'], Object.keys(at));
  check('the pictures the page names but were not given are listed', up.missing.indexOf('diving-save.jpg') !== -1 && up.missing.indexOf('batsman@2x.jpg') !== -1, up.missing);
  check('another site, data: and anchors are never asked for', !up.missing.some(function (m) { return /x\.png|tailwind|AAAA|register/.test(m); }), up.missing);
  check('a file of a kind a page cannot use is left out', !Object.keys(at).some(function (k) { return /docx/.test(k); }), Object.keys(at));
  check('each file carries its type', at['cpl.html'].type.indexOf('text/html') === 0 && at['img/pitch.jpg'].type === 'image/jpeg' && at['fonts/Display.woff2'].type === 'font/woff2');

  /* a .zip of the folder: its paths kept, the page found under its folder */
  var JSZip = require('jszip'), zip = new JSZip();
  zip.file('site/index.html', '<img src="pics/a.png"><img src="pics/b.png">');
  zip.file('site/pics/a.png', 'A');
  zip.file('site/other.html', '<p>x</p>');
  zip.file('__MACOSX/site/._a.png', 'junk');
  var zb = await zip.generateAsync({ type: 'nodebuffer' });
  var zu = await d.readUpload([{ name: 'design.zip', data: zb.toString('base64') }]);
  var za = byPath(zu);
  check('zip: index.html is the page, its folder kept', zu.html === 'site/index.html' && za['site/pics/a.png'], zu);
  check('zip: a missing picture is listed', zu.missing.length === 1 && zu.missing[0] === 'b.png', zu.missing);
  check('zip: system files are left out', !Object.keys(za).some(function (k) { return /MACOSX/.test(k); }), Object.keys(za));

  /* what is refused, in plain words */
  var r;
  r = await d.readUpload([]); check('nothing chosen', r.code === 'no-files');
  r = await d.readUpload([{ name: 'a.png', data: b64('A') }]); check('no page', r.code === 'no-page' && /\.html/.test(r.error), r);
  r = await d.readUpload([{ name: 'a.html', data: b64('A') }, { name: 'b.html', data: b64('B') }]); check('two pages and no index.html', r.code === 'many-pages', r);
  r = await d.readUpload([{ name: 'a.html', data: b64('A') }, { name: 'index.html', data: b64('B') }]); check('two pages, one index.html: that one', r.html === 'index.html', r);
  r = await d.readUpload([{ name: 'x.zip', data: b64('not a zip') }]); check('a .zip that cannot be opened', r.code === 'zip-unreadable', r);
  var big = Buffer.alloc(d.LIMITS.fileBytes + 1).toString('base64');
  r = await d.readUpload([{ name: 'index.html', data: b64('<p>') }, { name: 'huge.jpg', data: big }]); check('too large', r.code === 'too-large', r.code);
  check('cleanPath refuses climbing out', d.cleanPath('../a.png') === '' && d.cleanPath('a/../../b') === '' && d.cleanPath('/img/a.png') === 'img/a.png');

  /* stored where anyone with the address can open it, under the import's own id */
  var saved = {};
  var fb = { bucket: { name: 'bkt', file: function (p) { return { save: async function (data, o) { saved[p] = o; } }; } } };
  var url = await d.store(fb, 'imp-abc', up);
  check('store: the page\'s address', url === 'https://storage.googleapis.com/bkt/imports-src/imp-abc/cpl.html', url);
  check('store: every file public with its type', Object.keys(saved).length === up.files.length && saved['imports-src/imp-abc/img/pitch.jpg'].predefinedAcl === 'publicRead' && saved['imports-src/imp-abc/img/pitch.jpg'].metadata.contentType === 'image/jpeg');

  if (failed) { console.error('import-design: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
  console.log('import-design: all ' + passed + ' checks passed');
})().catch(function (e) { console.error(e.stack); process.exit(1); });
