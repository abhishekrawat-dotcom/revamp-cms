// node functions/lib/books-backup.test.js — the whole backup (the owner, 4 Dec 2026: "yes, build the full backup"):
// books-app/src/engines/backup.ts, bundled in memory with the editor's esbuild, with the browser's parts (fetching a
// photo, uploading one, asking whether EventSphere still holds one) given by the test. It checks:
//   1 the photos a book uses: uploaded photos anywhere in the book (pages, master pages, the cover, the photo library,
//     the dashboard picture, absolute links), named from the photo library; sample photos and pasted pictures are not;
//   2 making a backup: each photo fetched full size once (a server hiccup tried again, a photo EventSphere no longer
//     has left out and named), the zip read back by JSZip and by `unzip -t`: every file, stored, byte for byte, with
//     project.json the book, backup.json saying what is in it, README.txt in words; a photo is never read whole;
//   3 a backup that can't fetch a photo stops and says so; the 4 GB and 65,535-file limits;
//   4 reading one back: our own file read in slices (never whole), a backup packed again with compression (with and
//     without the browser's DecompressionStream), a backup made before 4 Dec 2026 (no photos), and every bad file
//     (not a zip, no project.json, a damaged or changed book, a newer version, password-protected, a damaged photo);
//   5 opening one as a new book: a photo still on EventSphere keeps its link, the others are uploaded again and every
//     link and id points at the new copy, a photo that can't come back leaves an empty frame and leaves the photo
//     library; a Draft, a new id, the name kept unless taken ("(from backup)", "(from backup 2)"); the backup's book is
//     not changed; what is said afterwards;
//   6 a real template book round trip, accepted by the server's own save (api-books splitBook);
//   7 the screens: "Open a backup" on the dashboard (Designers), the card's progress, the export dialog's line.
// No browser, no network, no database. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), Module = require('module'), childProcess = require('child_process');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var JSZip = require(path.join(APP, 'node_modules', 'jszip'));
var sharp = require('sharp');
var API = require('./api-books')._test;
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var clone = function (v) { return JSON.parse(JSON.stringify(v)); };

var ENTRY = [
  "export * from './engines/backup';",
  "export { createProjectFromBookTemplate } from './data/sampleProject';",
  "export { migrateBook } from './services/bookCover';"
].join('\n');
var built = esbuild.buildSync({ stdin: { contents: ENTRY, resolveDir: path.join(APP, 'src'), loader: 'ts', sourcefile: 'backup-entry.ts' }, bundle: true, write: false,
  format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
var B = (function () {
  var file = path.join(APP, 'src', 'backup-entry.js');
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(APP);
  m._compile(built.outputFiles[0].text, file);
  return m.exports;
})();

function hex(n, seed) { var s = ''; for (var i = 0; i < n; i++) s += ((seed * 7 + i * 13) % 16).toString(16); return s; }
var A = 'as_' + hex(20, 1), Bid = 'as_' + hex(20, 2), C = 'as_' + hex(20, 3), D = 'as_' + hex(20, 4), E = 'as_' + hex(20, 5), F = 'as_' + hex(20, 6);
function link(id, v) { return '/api/books/asset/' + id + '/' + (v || 'display'); }
function frame(id, srcText, assetId) { return { id: id, type: 'image', name: 'Photo ' + id, xMm: 0, yMm: 0, widthMm: 10, heightMm: 10, image: { src: srcText, assetId: assetId, alt: '', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } }; }
var DATA_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
function testBook() {
  return {
    id: 'proj_test_1', ownerId: 'someone@example.com', name: 'Test Book', subtitle: 'Sub', category: 'Architecture', status: 'print_ready', unit: 'mm',
    coverThumbnail: link(A, 'thumb'),
    dimensions: { widthMm: 240, heightMm: 300, bleedMm: 3 },
    designSystem: { colors: { paper: '#ffffff' }, fonts: {} },
    masterPages: [{ id: 'm1', name: 'A-Master', elements: [frame('mf', link(D), D)] }],
    chapters: [], contentSections: [{ id: 's1', title: 'Intro', body: 'Hello' }],
    imageAssets: [
      { id: A, name: 'Courtyard.jpg', url: link(A), printUrl: link(A, 'print'), thumbUrl: link(A, 'thumb'), widthPx: 64, heightPx: 48, mimeType: 'image/jpeg', category: 'Uploaded', tags: [], uploadedAt: '2026-12-01T00:00:00Z', source: 'uploaded' },
      { id: Bid, name: 'Logo.png', url: link(Bid), printUrl: link(Bid, 'print'), thumbUrl: link(Bid, 'thumb'), widthPx: 32, heightPx: 32, mimeType: 'image/png', category: 'Uploaded', tags: [], uploadedAt: '2026-12-01T00:00:00Z', source: 'uploaded' },
      { id: C, name: 'Gone.jpg', url: link(C), printUrl: link(C, 'print'), thumbUrl: link(C, 'thumb'), widthPx: 10, heightPx: 10, mimeType: 'image/jpeg', category: 'Uploaded', tags: [], uploadedAt: '2026-12-01T00:00:00Z', source: 'uploaded' },
      { id: 'asset_courtyard', name: 'Sample.jpg', url: '/books/samples/editorial_arch_courtyard_1795191081985.jpg', widthPx: 1200, heightPx: 896, mimeType: 'image/jpeg', category: 'Architecture', tags: [], uploadedAt: '2026-11-18T09:00:00Z', source: 'curated' }
    ],
    pages: [
      { id: 'p1', orderIndex: 0, label: 'Page 1', role: 'editorial_text', backgroundColor: '#fff', elements: [
        frame('f1', link(A), A),
        frame('f2', 'https://revamp-cms--revamp-cms.us-east4.hosted.app' + link(Bid, 'print'), Bid),
        frame('f3', '/books/samples/editorial_arch_courtyard_1795191081985.jpg'),
        frame('f4', DATA_PNG),
        frame('f5', link(C), C)
      ] }
    ],
    cover: { outside: { elements: [frame('cv1', link(E), E)] } },
    printSettings: { binding: 'perfect' }, customDimensionPresets: [],
    createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z'
  };
}

function u8(b) { return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); }
function sameBytes(a, b) { return Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0; }
async function blobBytes(b) { return new Uint8Array(await b.arrayBuffer()); }
async function rejects(p) { try { await p; return null; } catch (e) { return e; } }

async function main() {
  var jpgA = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 30, b: 40 } } }).jpeg().toBuffer();
  var pngB = await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 0.5 } } }).png().toBuffer();
  var jpgD = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 20, g: 120, b: 40 } } }).jpeg().toBuffer();
  /* a big photo: 6 MB, a JPEG's first bytes then noise */
  var bigE = Buffer.alloc(6 * 1024 * 1024);
  for (var i = 0; i < bigE.length; i++) bigE[i] = (i * 2654435761) >>> 24;
  jpgA.copy(bigE, 0, 0, 4);
  var FILES = {}; FILES[A] = jpgA; FILES[Bid] = pngB; FILES[D] = jpgD; FILES[E] = bigE;

  /* ---------- 1 the photos a book uses ---------- */
  var book = testBook();
  var ph = B.photosOfBook(book);
  var ids = ph.map(function (p) { return p.id; }).sort();
  check('1.1 every uploaded photo the book points at, anywhere (page frames, an absolute link, the master page, the cover, the photo library, the dashboard picture)',
    JSON.stringify(ids) === JSON.stringify([A, Bid, C, D, E].sort()), ids);
  var byId = {}; ph.forEach(function (p) { byId[p.id] = p.name; });
  check('1.2 …named from the photo library, else "Photo <id>"', byId[A] === 'Courtyard.jpg' && byId[Bid] === 'Logo.png' && byId[C] === 'Gone.jpg' && /^Photo [a-f0-9]{6}$/.test(byId[D]), byId);
  check('1.3 the built-in sample photos and pasted pictures are not uploaded photos', ph.every(function (p) { return /^as_[a-f0-9]{20}$/.test(p.id); }) && ph.length === 5);

  /* ---------- 2 making a backup ---------- */
  var calls = {}, progress = [];
  var eBlob = new Blob([bigE]);
  var wholeReads = 0;
  eBlob.arrayBuffer = function () { wholeReads++; return Promise.reject(new Error('read whole')); };
  eBlob.text = function () { wholeReads++; return Promise.reject(new Error('read whole')); };
  var env = {
    getPhoto: function (id) {
      calls[id] = (calls[id] || 0) + 1;
      if (id === C) return Promise.resolve({ status: 404 });
      if (id === D && calls[id] === 1) return Promise.resolve({ status: 500 });
      if (id === E) return Promise.resolve({ status: 200, blob: eBlob });
      return Promise.resolve({ status: 200, blob: new Blob([FILES[id]]) });
    },
    now: function () { return new Date('2026-12-04T10:20:30Z'); }
  };
  var before = JSON.stringify(book);
  var r = await B.makeBackup(book, env, function (d, t) { progress.push(d + '/' + t); });
  check('2.1 the backup: 4 photos in, the one EventSphere no longer has named, the file named after the book', r.photos === 4 && JSON.stringify(r.missing) === '["Gone.jpg"]' &&
    r.fileName === 'Test Book.bookstudio.zip' && r.photoBytes === jpgA.length + pngB.length + jpgD.length + bigE.length, { photos: r.photos, missing: r.missing, fileName: r.fileName });
  check('2.2 each photo fetched once; a server hiccup (500) tried again; a 404 not', calls[A] === 1 && calls[Bid] === 1 && calls[C] === 1 && calls[D] === 2 && calls[E] === 1, calls);
  check('2.3 progress from 0 to 5 of 5', progress[0] === '0/5' && progress[progress.length - 1] === '5/5' && progress.length === 6, progress);
  check('2.4 a photo is never read whole (it is read in pieces for its checksum and put in the zip as it is)', wholeReads === 0, wholeReads);
  check('2.5 the book itself is not changed', JSON.stringify(book) === before);

  var zipBytes = await blobBytes(r.blob);
  var zip = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
  var names = Object.keys(zip.files).sort();
  var want = ['README.txt', 'backup.json', 'design-system.json', 'manuscript.txt', 'master-pages.json', 'photos/' + A + '.jpg', 'photos/' + Bid + '.png', 'photos/' + D + '.jpg', 'photos/' + E + '.jpg', 'project.json'].sort();
  check('2.6 the zip, read back by JSZip with its checksums: README, backup.json, project.json, the design, master pages, manuscript and the photos', JSON.stringify(names) === JSON.stringify(want), names);
  var same = await Promise.all([[A, 'jpg'], [Bid, 'png'], [D, 'jpg'], [E, 'jpg']].map(async function (x) {
    return sameBytes(await zip.file('photos/' + x[0] + '.' + x[1]).async('uint8array'), FILES[x[0]]);
  }));
  check('2.7 every photo byte for byte', same.every(Boolean), same);
  var pj = JSON.parse(await zip.file('project.json').async('string'));
  check('2.8 project.json is the whole book', JSON.stringify(pj) === JSON.stringify(book));
  var man = JSON.parse(await zip.file('backup.json').async('string'));
  check('2.9 backup.json: the format, version 2, when, the book, each photo (file, name, kind, size) and the one left out',
    man.format === 'eventsphere-books-backup' && man.version === 2 && man.madeAt === '2026-12-04T10:20:30.000Z' && man.book.name === 'Test Book' && man.book.pages === 1 &&
    man.photos.length === 4 && man.photos.some(function (p) { return p.id === Bid && p.file === 'photos/' + Bid + '.png' && p.name === 'Logo.png' && p.type === 'image/png' && p.bytes === pngB.length; }) &&
    JSON.stringify(man.missing) === '["Gone.jpg"]', man);
  var readme = await zip.file('README.txt').async('string');
  check('2.10 README.txt says what the file is, how to open it, what is not in it, and the photo left out',
    /^Books backup: Test Book\n/.test(readme) && /"Open a backup"/.test(readme) && /4 photos uploaded to this book, full size/.test(readme) &&
    /Not in it: the book's saved versions/.test(readme) && /1 photo was not added, because EventSphere no longer has it:\n  Gone\.jpg/.test(readme) && !/\bET\b/.test(readme), readme);
  check('2.11 manuscript.txt has the text by section', (await zip.file('manuscript.txt').async('string')) === '## Intro\nHello');
  /* stored: the file is exactly the files plus their headers */
  var enc = new TextEncoder(), total = 22;
  for (var n of names) total += 30 + 46 + 2 * enc.encode(n).length + (await zip.file(n).async('uint8array')).length;
  check('2.12 every file stored, not compressed (the size is the files plus their headers, to the byte)', zipBytes.length === total, { size: zipBytes.length, expected: total });
  var dv = new DataView(zipBytes.buffer);
  check('2.13 headers: version 2.0, UTF-8 names, stored, the date and time of the backup (DOS, local time)', dv.getUint32(0, true) === 0x04034b50 && dv.getUint16(4, true) === 20 &&
    dv.getUint16(6, true) === 0x0800 && dv.getUint16(8, true) === 0 && ((dv.getUint16(12, true) >> 9) + 1980) === new Date('2026-12-04T10:20:30Z').getFullYear());
  var unzip = childProcess.spawnSync('unzip', ['-v'], { encoding: 'utf8' });
  if (unzip.status === 0) {
    var tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bk-backup-')), 'b.zip');
    fs.writeFileSync(tmp, zipBytes);
    var t = childProcess.spawnSync('unzip', ['-t', tmp], { encoding: 'utf8' });
    check('2.14 `unzip -t` finds no errors', t.status === 0 && /No errors detected/.test(t.stdout), t.stdout + t.stderr);
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  } else check('2.14 `unzip -t` (unzip not installed: skipped)', true);

  /* ---------- 3 a photo that can't be fetched stops the backup; the limits ---------- */
  var e3 = await rejects(B.makeBackup(book, { getPhoto: function (id) { return id === D ? Promise.resolve({ status: 503 }) : env.getPhoto(id); }, now: env.now }));
  check('3.1 a photo the server won\'t give twice stops the backup, which says so in words', e3 && /^1 photo could not be downloaded for the backup \(Photo [a-f0-9]{6}\)\. Check the connection and try again\.$/.test(e3.message), e3 && e3.message);
  var e3b = await rejects(B.makeBackup(book, { getPhoto: function (id) { return id === A || id === Bid ? Promise.reject(new TypeError('Failed to fetch')) : env.getPhoto(id); }, now: env.now }));
  check('3.2 …so does a dropped connection; several are named', e3b && /^2 photos could not be downloaded for the backup \(Courtyard\.jpg, Logo\.png\)/.test(e3b.message), e3b && e3b.message);
  var huge = { size: 0xffffffff, stream: function () { throw new Error('should not be read'); } };
  var e3c = await rejects(B.storedZip([{ name: 'photos/x.jpg', data: huge }], new Date()));
  check('3.3 more than 4 GB together: refused before anything is read, in words', e3c instanceof B.BackupError && e3c.message === B.TOO_LARGE, e3c && e3c.message);
  var many = []; for (var k = 0; k < 65535; k++) many.push({ name: 'f' + k, data: '' });
  var e3d = await rejects(B.storedZip(many, new Date()));
  check('3.4 65,535 files or more: refused', e3d instanceof B.BackupError && e3d.message === B.TOO_LARGE);

  /* ---------- 4 reading one back ---------- */
  var file = new Blob([zipBytes]);
  file.arrayBuffer = function () { return Promise.reject(new Error('read whole')); };
  var rb = await B.readBackup(file);
  check('4.1 our own backup read in slices (the whole file is never read): the book, version 2, when, and its 4 photos by id',
    JSON.stringify(rb.project) === JSON.stringify(Object.assign({}, book)) && rb.version === 2 && rb.madeAt === '2026-12-04T10:20:30.000Z' &&
    JSON.stringify(Array.from(rb.photos.keys()).sort()) === JSON.stringify([A, Bid, D, E].sort()) && rb.photos.get(A).name === 'Courtyard.jpg', { version: rb.version, keys: Array.from(rb.photos.keys()) });
  check('4.2 …a photo comes out byte for byte', sameBytes(await blobBytes(await rb.photos.get(E).blob()), bigE) && sameBytes(await blobBytes(await rb.photos.get(Bid).blob()), pngB));

  var repacked = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  var rp = await B.readBackup(new Blob([repacked]));
  check('4.3 a backup packed again with compression (as a computer\'s "Compress" does) opens, its photos byte for byte',
    JSON.stringify(rp.project) === JSON.stringify(book) && rp.photos.size === 4 && sameBytes(await blobBytes(await rp.photos.get(D).blob()), jpgD));
  var DS = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  var rj;
  try { rj = await B.readBackup(new Blob([repacked])); } finally { globalThis.DecompressionStream = DS; }
  check('4.4 …and in a browser that can\'t unpack it, JSZip opens it', rj && rj.photos.size === 4 && sameBytes(await blobBytes(await rj.photos.get(A).blob()), jpgA));

  /* a backup made before 4 Dec 2026: exportProjectBackupPackage as it was (JSZip, the book only) */
  var old = new JSZip();
  old.file('project.json', JSON.stringify(book, null, 2));
  old.file('design-system.json', JSON.stringify(book.designSystem, null, 2));
  old.file('master-pages.json', JSON.stringify(book.masterPages, null, 2));
  old.file('manuscript.txt', '## Intro\nHello');
  old.file('README.txt', 'BOOKSTUDIO Project Backup\nProject: Test Book\nPages: 1\nExported: 2026-12-03T00:00:00.000Z\n');
  var oldBytes = await old.generateAsync({ type: 'uint8array' });
  var ro = await B.readBackup(new Blob([oldBytes]));
  check('4.5 a backup made before 4 Dec 2026 opens: version 1, the book, no photos inside', ro.version === 1 && ro.photos.size === 0 && ro.project.name === 'Test Book');

  async function bad(bytes) { var e = await rejects(B.readBackup(new Blob([bytes]))); return e ? (e instanceof B.BackupError ? 'BE:' : 'E:') + e.message : 'opened'; }
  check('4.6 not a zip (a photo, a text file, nothing): "not a Books backup"', (await bad(jpgA)) === 'BE:' + B.NOT_A_BACKUP && (await bad(enc.encode('hello there, not a zip'))) === 'BE:' + B.NOT_A_BACKUP &&
    (await bad(new Uint8Array(0))) === 'BE:' + B.NOT_A_BACKUP);
  var noBook = new JSZip(); noBook.file('README.txt', 'x'); noBook.file('photos/a.jpg', jpgA);
  check('4.7 a zip without project.json: "not a Books backup"', (await bad(await noBook.generateAsync({ type: 'uint8array' }))) === 'BE:' + B.NOT_A_BACKUP);
  async function withBook(text, extra) { var z = new JSZip(); z.file('project.json', text); if (extra) z.file('backup.json', extra); return bad(await z.generateAsync({ type: 'uint8array' })); }
  var nb = clone(book); delete nb.pages[0].elements;
  var nd = clone(book); nd.dimensions = { widthMm: 0, heightMm: 300 };
  check('4.8 a damaged or changed book (not JSON, not a book, a page without frames, no page size, no design): said so',
    (await withBook('{"pages": [')) === 'BE:' + B.DAMAGED_BOOK && (await withBook('{}')) === 'BE:' + B.DAMAGED_BOOK && (await withBook('[1,2]')) === 'BE:' + B.DAMAGED_BOOK &&
    (await withBook(JSON.stringify(nb))) === 'BE:' + B.DAMAGED_BOOK && (await withBook(JSON.stringify(nd))) === 'BE:' + B.DAMAGED_BOOK &&
    (await withBook(JSON.stringify(Object.assign(clone(book), { designSystem: null })))) === 'BE:' + B.DAMAGED_BOOK);
  check('4.9 a backup from a newer Books: "reload this page"', (await withBook(JSON.stringify(book), JSON.stringify({ format: 'eventsphere-books-backup', version: 3 }))) === 'BE:' + B.NEWER);
  check('4.10 a backup.json that is not ours, or damaged, is ignored (version 1)', (await B.readBackup(new Blob([await (function () { var z = new JSZip(); z.file('project.json', JSON.stringify(book)); z.file('backup.json', '{nope'); return z.generateAsync({ type: 'uint8array' }); })()]))).version === 1);
  /* password-protected: the "encrypted" flag set on every file */
  var enc1 = new Uint8Array(zipBytes);
  var edv = new DataView(enc1.buffer);
  for (var p = 0; p < enc1.length - 4; p++) {
    var sig = edv.getUint32(p, true);
    if (sig === 0x04034b50) edv.setUint16(p + 6, edv.getUint16(p + 6, true) | 1, true);
    else if (sig === 0x02014b50) edv.setUint16(p + 8, edv.getUint16(p + 8, true) | 1, true);
  }
  check('4.11 password-protected: said so', (await bad(enc1)) === 'BE:' + B.PROTECTED);
  /* a damaged photo: one byte of Logo.png changed in the file */
  var dmg = new Uint8Array(zipBytes);
  var at = Buffer.from(dmg).indexOf(pngB.subarray(0, 64));
  dmg[at + 40] ^= 0xff;
  var rd = await B.readBackup(new Blob([dmg]));
  var ed = await rejects(rd.photos.get(Bid).blob());
  check('4.12 a damaged photo opens the backup but that photo is refused by its checksum, named', ed instanceof B.BackupError && ed.message === 'photos/' + Bid + '.png in this backup is damaged.', ed && ed.message);

  /* ---------- 5 opening one as a new book ---------- */
  var uploads = [], nextNew = 0, NEW = {};
  var renv = {
    hasPhoto: function (id) { return Promise.resolve(id === A); },
    upload: function (blob, name) {
      uploads.push(name);
      if (name === 'Logo.png') return Promise.reject(new Error('This photo is larger than 30 MB.'));
      var nid = 'as_' + hex(20, 10 + (nextNew++));
      return blob.arrayBuffer().then(function (ab) { NEW[nid] = new Uint8Array(ab); return { id: nid, name: name, url: link(nid), printUrl: link(nid, 'print'), thumbUrl: link(nid, 'thumb') }; });
    },
    newBookId: function () { return 'proj_new_1'; },
    now: function () { return new Date('2026-12-04T11:00:00Z'); }
  };
  var rprog = [];
  var readCopy = JSON.stringify(rb.project);
  var res = await B.restoreBackup(rb, renv, { takenNames: ['TEST BOOK', 'Other'], onProgress: function (d, t2) { rprog.push(d + '/' + t2); } });
  var nb5 = res.project;
  var newD = nb5.masterPages[0].elements[0].image.assetId, newE = nb5.cover.outside.elements[0].image.assetId;
  check('5.1 a photo still on EventSphere keeps its link; the others are uploaded again from the backup; one too large is named; one in neither place is named',
    res.kept === 1 && res.added === 2 && res.failed.length === 1 && res.failed[0].name === 'Logo.png' && res.failed[0].error === 'This photo is larger than 30 MB.' &&
    JSON.stringify(res.missing) === '["Gone.jpg"]' && uploads.indexOf('Courtyard.jpg') === -1, { kept: res.kept, added: res.added, failed: res.failed, missing: res.missing, uploads: uploads });
  check('5.2 …the uploaded copies are the backup\'s photos, byte for byte', sameBytes(NEW[newD], jpgD) && sameBytes(NEW[newE], bigE));
  check('5.3 every link and id points at the new copy (master page, cover), the size of the copy kept', /^as_/.test(newD) && newD !== D && newE !== E &&
    nb5.masterPages[0].elements[0].image.src === link(newD) && nb5.cover.outside.elements[0].image.src === link(newE) && JSON.stringify(nb5).indexOf(D) === -1 && JSON.stringify(nb5).indexOf(E) === -1);
  var f = {}; nb5.pages[0].elements.forEach(function (el) { f[el.id] = el.image; });
  check('5.4 a photo still on EventSphere, a sample photo and a pasted picture are left as they were', f.f1.src === link(A) && f.f1.assetId === A && nb5.coverThumbnail === link(A, 'thumb') &&
    f.f3.src === '/books/samples/editorial_arch_courtyard_1795191081985.jpg' && f.f4.src === DATA_PNG);
  check('5.5 a photo that can\'t come back leaves an empty frame (the pre-export check names it) and leaves the photo library',
    f.f2.src === '' && f.f2.assetId === '' && f.f5.src === '' && f.f5.assetId === '' &&
    JSON.stringify(nb5.imageAssets.map(function (a) { return a.name; })) === JSON.stringify(['Courtyard.jpg', 'Sample.jpg']), nb5.imageAssets.map(function (a) { return a.name; }));
  check('5.6 a new Draft: a new id, the dates of today, no owner; the name "(from backup)" as the team has a "Test Book" (any case)',
    nb5.id === 'proj_new_1' && nb5.status === 'draft' && nb5.createdAt === '2026-12-04T11:00:00.000Z' && nb5.updatedAt === nb5.createdAt && !('ownerId' in nb5) &&
    nb5.name === 'Test Book (from backup)' && nb5.subtitle === 'Sub' && nb5.pages.length === 1, { id: nb5.id, name: nb5.name, status: nb5.status });
  check('5.7 the backup\'s book is not changed; progress from 0 to 5 of 5', JSON.stringify(rb.project) === readCopy && rprog[0] === '0/5' && rprog[rprog.length - 1] === '5/5');
  check('5.8 names: kept when free; "(from backup)", then "(from backup 2)"; an empty name is "Untitled book"',
    B.restoredName('Test Book', ['Other']) === 'Test Book' && B.restoredName('Test Book', ['test book', 'Test Book (from backup)']) === 'Test Book (from backup 2)' &&
    B.restoredName('  ', []) === 'Untitled book');
  var r2 = await B.restoreBackup(rb, Object.assign({}, renv, { hasPhoto: function () { return Promise.reject(new Error('offline')); }, upload: function (blob, name) { return Promise.resolve({ id: 'x', name: name }); } }), { takenNames: [] });
  check('5.9 not known whether EventSphere has it: uploaded again; an upload answered without a photo id: refused, named',
    r2.kept === 0 && r2.added === 0 && r2.failed.length === 4 && r2.failed.every(function (x) { return x.error === 'The photo could not be uploaded.'; }) && r2.project.name === 'Test Book');
  var said = B.restoreDoneText(res);
  check('5.10 what is said afterwards: the name, the photos, that it is a Draft, the ones not back by name, and what to do',
    said.problem && said.text === 'Opened the backup as "Test Book (from backup)", with its 3 photos. It is a Draft. 1 photo could not be uploaded again (Logo.png: This photo is larger than 30 MB.). ' +
    '1 photo was not in the backup and EventSphere no longer has it (Gone.jpg). Their frames are empty: add the photos again, or open the backup again later.', said.text);
  var ok5 = B.restoreDoneText({ project: { name: 'X' }, kept: 1, added: 0, failed: [], missing: [] });
  check('5.11 …and when all came back, in one line, not a problem', !ok5.problem && ok5.text === 'Opened the backup as "X", with its 1 photo. It is a Draft.', ok5.text);
  check('5.12 after a backup: the size, the photos, and the one left out',
    B.backupDoneText(r) === 'Downloaded the backup (.bookstudio.zip, ' + (zipBytes.length / 1048576).toFixed(1) + " MB) with the book's 4 photos. 1 photo is not in it, because EventSphere no longer has it: Gone.jpg." &&
    /^Downloaded the backup \(\.bookstudio\.zip, \d+ KB\)\. The book has no uploaded photos\.$/.test(B.backupDoneText({ blob: { size: 9000 }, photos: 0, missing: [] })), B.backupDoneText(r));

  /* ---------- 6 a real template book, round trip ---------- */
  var tpl = B.migrateBook(B.createProjectFromBookTemplate('tpl_01_luxury_monograph', 'Round Trip'));
  var r6 = await B.makeBackup(tpl, { getPhoto: function () { throw new Error('no uploaded photos to fetch'); }, now: env.now });
  var rb6 = await B.readBackup(r6.blob);
  var res6 = await B.restoreBackup(rb6, { hasPhoto: function () { throw new Error('none'); }, upload: function () { throw new Error('none'); }, newBookId: function () { return 'proj_rt'; }, now: env.now }, { takenNames: [] });
  var a6 = clone(res6.project), b6 = clone(tpl);
  ['id', 'status', 'createdAt', 'updatedAt', 'ownerId'].forEach(function (k) { delete a6[k]; delete b6[k]; });
  check('6.1 a template book (sample photos only) comes back the same, but for its id, status and dates', r6.photos === 0 && JSON.stringify(a6) === JSON.stringify(b6) &&
    tpl.pages.length > 4 && res6.project.id === 'proj_rt', { pages: tpl.pages.length, photos: r6.photos });
  /* the same book with an uploaded photo in its first photo frame and its photo library, moved to another EventSphere */
  var tplD = clone(tpl), firstImg = null;
  tplD.pages.some(function (pg) { return pg.elements.some(function (el) { if (el.type === 'image' && el.image) { firstImg = el; return true; } return false; }); });
  firstImg.image.src = link(D); firstImg.image.assetId = D;
  tplD.imageAssets = [{ id: D, name: 'Field.jpg', url: link(D), printUrl: link(D, 'print'), thumbUrl: link(D, 'thumb'), widthPx: 40, heightPx: 40, mimeType: 'image/jpeg', category: 'Uploaded', tags: [], uploadedAt: '2026-12-01T00:00:00Z', source: 'uploaded' }].concat(tplD.imageAssets || []);
  var r6b = await B.makeBackup(tplD, { getPhoto: function () { return Promise.resolve({ status: 200, blob: new Blob([jpgD]) }); }, now: env.now });
  var NEWD = 'as_' + hex(20, 99);
  var res6b = await B.restoreBackup(await B.readBackup(r6b.blob), { hasPhoto: function () { return Promise.resolve(false); },
    upload: function (blob, name) { return Promise.resolve({ id: NEWD, name: name }); }, newBookId: function () { return 'proj_rt2'; }, now: env.now }, { takenNames: ['Round Trip'] });
  var got6 = null; res6b.project.pages.some(function (pg) { return pg.elements.some(function (el) { if (el.id === firstImg.id) { got6 = el; return true; } return false; }); });
  check('6.2 …with an uploaded photo, moved to another EventSphere: the photo uploaded, the frame and the photo library pointing at it',
    r6b.photos === 1 && res6b.added === 1 && got6 && got6.image.src === link(NEWD) && got6.image.assetId === NEWD && res6b.project.imageAssets[0].id === NEWD &&
    res6b.project.imageAssets[0].printUrl === link(NEWD, 'print') && res6b.project.name === 'Round Trip (from backup)', got6 && got6.image);
  var split6 = null, err6 = null;
  try { split6 = API.splitBook(B.migrateBook(clone(res6b.project))); } catch (e) { err6 = e; }
  check('6.3 the server takes the restored book as it is (api-books splitBook): its name, a Draft', !err6 && split6 && split6.name === 'Round Trip (from backup)' && split6.status === 'draft',
    err6 && err6.message);

  /* ---------- 7 the screens ---------- */
  var DASH = src('components/DashboardView.tsx'), APPX = src('App.tsx'), EXPM = src('components/ExportPreflightModal.tsx'), EXPE = src('engines/exportEngine.ts');
  check('7.1 the dashboard: "Open a backup" beside the filter, a Designer\'s, taking a .zip; its progress said while it runs',
    /\{canDesign && \(\n\s*<>\n\s*<input\n\s*ref=\{backupInputRef\}\n\s*type="file"\n\s*accept="\.zip,application\/zip"/.test(DASH) && /<span>Open a backup<\/span>/.test(DASH) &&
    /id="bk-restore-status" role="status" aria-live="polite"/.test(DASH) && /Opening the backup: \{restoring\}/.test(DASH));
  check('7.2 …a book card says how far its backup is; its Open button says "Opening…" only while it opens',
    /\{busy && busyText && \(/.test(DASH) && /\{busy && !busyText \? 'Opening…' : 'Open Studio'\}/.test(DASH) && /Making the backup: photo \$\{done\} of \$\{total\}…/.test(APPX));
  check('7.3 the app: opening a backup is a Designer\'s, reads, restores, moves the book on (migrateBook), creates it, opens it, and says what came back (a notice that opening its own book keeps)',
    /if \(!requireDesigner\('Only Designers can start a new book, so only a Designer can open a backup\.'\)\) return;/.test(APPX) &&
    /const read = await readBackup\(file\);/.test(APPX) && /hasPhoto: async \(id\) => \(await fetchPhotoFile\(id, 'thumb'\)\)\.status === 200/.test(APPX) &&
    /const book = migrateBook\(r\.project\);\n\s*await createBook\(book\);/.test(APPX) && /setView\('studio'\);\n\s*const said = restoreDoneText\(r\);/.test(APPX) &&
    /err instanceof BackupError \? err\.message/.test(APPX) &&
    /text: said\.text, openedBook: book\.id \}\);/.test(APPX) && /n\.kind === 'info' && n\.openedBook !== activeProject\.id \? null : n/.test(APPX));
  check('7.4 the export dialog: the backup with its photos, its progress and what went in',
    /exportProjectBackupPackage\(project, \(done, total\) => \{/.test(EXPM) && /backupDoneText\(/.test(EXPM) && /making it…\{run\.detail \? ` \$\{run\.detail\}` : ''\}/.test(EXPM) &&
    /The whole book with its photos, as a \.bookstudio\.zip/.test(EXPM));
  check('7.5 the export engine makes it with backup.ts, the full-size copies, no longer with JSZip', /makeBackup\(project, \{ getPhoto: \(id\) => fetchPhotoFile\(id, 'print'\)/.test(EXPE) && !/JSZip/.test(EXPE));
}

main().then(function () {
  console.log('books-backup: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}, function (err) {
  console.error('books-backup: crashed — ' + (err && err.stack || err));
  process.exit(1);
});
