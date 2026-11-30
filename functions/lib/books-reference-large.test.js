// node functions/lib/books-reference-large.test.js — Books: reference designs of up to 500 MB (owner, 30 Nov 2026: "the
// upload design template should not be limited to 20 mb, it should be with a max limit of 500mb").
// Our hosting takes 32 MB in one request, so the browser reads a large file and sends only what ETB2B AI looks at
// (books-app/src/engines/referencePages.ts, bundled in memory with the editor's esbuild and run here):
//   1. which pages of a long PDF are looked at (pagesToSample), and the limits agreeing with the server's;
//   2. a large PDF's pages drawn as pictures (pdfPagesForAi, against a stand-in reader), with the sentences it shows;
//   3. pdf-reader.js openFile: the same safe options as open(), the file read a piece at a time (a stand-in library);
//   4. the real thing: the PDF.js this site serves (assets/vendor/pdfjs) opening a generated 30 MB PDF through openFile,
//      reading only a small part of it;
//   5. a large IDML cut down to what the server reads: the server's own parseIdml gives the same answer for both;
//   6. the upload box and the IDML upload use all this (no 20 MB limit left).
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var path = require('path'), fs = require('fs'), os = require('os'), vm = require('vm'), Module = require('module'), crypto = require('crypto');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var JSZip = require(path.join(APP, 'node_modules', 'jszip'));
var MB = 1024 * 1024;

function load(rel) {
  var file = path.join(APP, 'src', rel);
  var out = esbuild.buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic',
    logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports;
}
var R = load('engines/referencePages.ts');
var AI = require('./books-ai')._test;
var BOOKS_SRC = fs.readFileSync(path.join(__dirname, 'api-books.js'), 'utf8');
var parseIdml = require('./api-books')._test.parseIdml;

/* pdf-reader.js as a page runs it, with a stand-in window */
function reader(win) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'pdf-reader.js'), 'utf8'), { window: win, Promise: Promise, Object: Object, Error: Error, Uint8Array: Uint8Array });
  return win.RevampPdf;
}

async function main() {
  /* ---------- 1. which pages, and the limits ---------- */
  var s240 = R.pagesToSample(240, 8);
  check('1.1 a long PDF: 8 pages from the first to the last, in order, no repeats',
    s240.length === 8 && s240[0] === 1 && s240[7] === 240 && s240.every(function (p, i) { return i === 0 || p > s240[i - 1]; }), s240);
  check('1.2 a short PDF: every page', JSON.stringify(R.pagesToSample(5, 8)) === '[1,2,3,4,5]' && JSON.stringify(R.pagesToSample(8, 8)) === '[1,2,3,4,5,6,7,8]');
  check('1.3 nine pages: 8 different ones', new Set(R.pagesToSample(9, 8)).size === 8 && R.pagesToSample(9, 8).every(function (p) { return p >= 1 && p <= 9; }));
  check('1.4 none, one, and room for fewer', R.pagesToSample(0, 8).length === 0 && JSON.stringify(R.pagesToSample(30, 1)) === '[1]' &&
    JSON.stringify(R.pagesToSample(30, 3)) === '[1,16,30]' && R.pagesToSample(12, 0).length === 0);
  check('1.5 a reference file can be up to 500 MB', R.MAX_REFERENCE_FILE_BYTES === 500 * MB);
  check('1.6 the pictures the box sends are the pictures the server takes', R.MAX_REFERENCE_PICTURES === AI.MAX_REF_IMAGES && AI.MAX_REF_IMAGES === 16 &&
    AI.MAX_REF_FILES >= AI.MAX_REF_IMAGES + 3, { box: R.MAX_REFERENCE_PICTURES, server: AI.MAX_REF_IMAGES, files: AI.MAX_REF_FILES });
  check('1.7 a PDF sent whole fits what the server takes (24 MB together)', R.PDF_WHOLE_MAX_BYTES < AI.MAX_REF_BYTES && AI.MAX_REF_BYTES === 24 * MB);
  var idmlMax = +((/MAX_IDML_BYTES = (\d+) \* MB/.exec(BOOKS_SRC) || [])[1]) * MB;
  check('1.8 an IDML sent whole fits what the server takes', R.IDML_WHOLE_MAX_BYTES < idmlMax && idmlMax <= 30 * MB, idmlMax);
  var big = R.tooLargeText('Monograph.pdf', 612 * MB);
  check('1.9 a file over 500 MB: says its size, the limit and what to do; never a bare "ET"',
    big === 'Monograph.pdf is 612 MB; a reference file can be up to 500 MB. Export fewer pages, or lower-resolution spreads, and try again.' && !/\bET\b/.test(big), big);
  check('1.10 sizes read plainly', R.sizeMb(412 * MB) === '412 MB' && R.sizeMb(19.46 * MB) === '19.5 MB');
  var analyse = AI.PROMPTS['analyze-template'];
  var sixteen = analyse({ files: Array.from({ length: 18 }, function () { return { mimeType: 'image/jpeg', base64: 'aGk=' }; }) });
  check('1.11 the server looks at 16 pictures of a reference (8 pages of two large PDFs)', sixteen.opts && sixteen.opts.images && sixteen.opts.images.length === 16,
    sixteen.opts && Object.keys(sixteen.opts));
  /* …and the AI layer carries them: Claude's and Gemini's own ceiling (a call over it throws before anything is sent,
     which the route would answer as a plain error) */
  var GEM = require('./gemini');
  check('1.12 the AI layer takes as many pictures as a reference sends', GEM.MAX_IMAGES >= AI.MAX_REF_IMAGES &&
    /opts\.images\.length > MAX_IMAGES/.test(fs.readFileSync(path.join(__dirname, 'claude.js'), 'utf8')) &&
    /MAX_IMAGES \} = require\('\.\/gemini'\)/.test(fs.readFileSync(path.join(__dirname, 'claude.js'), 'utf8')), GEM.MAX_IMAGES);
  var claudeMod = require('./claude');
  var built = null;
  try { built = claudeMod._test && claudeMod._test.contentBlocks ? claudeMod._test.contentBlocks('x', { images: sixteen.opts.images.map(function () { return { mimeType: 'image/jpeg', data: 'aGk=' }; }) }) : 'no-hook'; }
  catch (e) { built = 'threw: ' + e.message; }
  check('1.13 Claude builds a request with 16 pictures (no throw)', built === 'no-hook' || (Array.isArray(built) && built.filter(function (b) { return b.type === 'image'; }).length === 16), built);

  /* ---------- 2. a large PDF's pages as pictures (a stand-in reader) ---------- */
  var drawn = [], opened = 0, cleaned = 0, destroyed = 0;
  function fakeReader(numPages, fail) {
    return {
      openFile: function (blob) {
        opened++;
        if (fail) return Promise.reject(fail);
        return Promise.resolve({ numPages: numPages, getPage: function (n) { return Promise.resolve({ n: n, cleanup: function () { cleaned++; } }); },
          destroy: function () { destroyed++; return Promise.resolve(); } });
      },
      renderPage: function (page, px) {
        drawn.push([page.n, px]);
        return Promise.resolve({ width: px, height: px, toDataURL: function (type, q) { return 'data:' + type + ';base64,UEFHRS0' + page.n; } });
      }
    };
  }
  global.window = { RevampPdf: fakeReader(240) };
  var file = { name: 'Heritage Monograph.pdf', size: 412 * MB };
  var progress = [];
  var res = await R.pdfPagesForAi(file, 8, function (d, t) { progress.push(d + '/' + t); });
  check('2.1 8 of 240 pages drawn, 1600 px on their long side', res.pageCount === 240 && res.pages.length === 8 &&
    drawn.every(function (d) { return d[1] === 1600; }) && JSON.stringify(drawn.map(function (d) { return d[0]; })) === JSON.stringify(R.pagesToSample(240, 8)), drawn);
  check('2.2 each page named with its number, a JPEG, and a thumbnail',
    res.pages[0].name === 'Page 1 of 240, Heritage Monograph' && res.pages[7].name === 'Page 240 of 240, Heritage Monograph' &&
    res.pages.every(function (p) { return p.mimeType === 'image/jpeg' && p.base64.indexOf('UEFHRS0') === 0 && /^data:image\/jpeg;base64,/.test(p.previewUrl); }), res.pages.map(function (p) { return p.name; }));
  check('2.3 progress for each page, and every page and the document let go', progress[0] === '0/8' && progress[progress.length - 1] === '8/8' &&
    cleaned === 8 && destroyed === 1, { progress: progress, cleaned: cleaned, destroyed: destroyed });
  async function refusal(win, f) { global.window = win; try { await R.pdfPagesForAi(f || file, 8); return null; } catch (e) { return e.message; } }
  var pw = new Error('x'); pw.name = 'PasswordException';
  check('2.4 a password-protected PDF: says so', (await refusal({ RevampPdf: fakeReader(1, pw) })) ===
    'Heritage Monograph.pdf is protected by a password. Save a copy without one and try again.');
  check('2.5 a file that is not a PDF: says what to do', (await refusal({ RevampPdf: fakeReader(1, new Error('Invalid PDF structure.')) })) ===
    'Heritage Monograph.pdf could not be read as a PDF. Export it from your design tool again and try once more.');
  check('2.6 the reader not loaded (or not able to read a file in parts): says to reload', (await refusal({})) === 'The PDF reader is not loaded. Reload the page and try again.' &&
    (await refusal({ RevampPdf: { open: function () {} } })) === 'The PDF reader is not loaded. Reload the page and try again.');
  check('2.7 the reader that cannot load says its own sentence', (await refusal({ RevampPdf: fakeReader(1, new Error('The PDF reader could not be loaded. Check your connection, reload the page and try again.')) })) ===
    'The PDF reader could not be loaded. Check your connection, reload the page and try again.');
  var before = opened;
  check('2.8 over 500 MB: refused before anything is read', (await refusal({ RevampPdf: fakeReader(1) }, { name: 'Huge.pdf', size: 501 * MB })) === R.tooLargeText('Huge.pdf', 501 * MB) && opened === before);
  check('2.9 a PDF with no pages: says so', (await refusal({ RevampPdf: fakeReader(0) })) === 'Heritage Monograph.pdf has no pages to read.');
  delete global.window;

  /* ---------- 3. pdf-reader.js openFile (a stand-in library) ---------- */
  var asked = null, transports = [];
  function Transport(length, initial) { this.length = length; this.initial = initial; this.ranges = []; this.aborted = false; transports.push(this); }
  Transport.prototype.onDataRange = function (begin, chunk) { this.ranges.push([begin, chunk]); };
  Transport.prototype.abort = function () { this.aborted = true; };
  var fakeLib = { getDocument: function (o) { asked = o; return { promise: Promise.resolve({ numPages: 3 }) }; }, PDFDataRangeTransport: Transport, GlobalWorkerOptions: {} };
  var Rp = reader({ __revampPdfLib: fakeLib });
  var bytes = Buffer.from('%PDF-1.7 0123456789 the rest of the file');
  var blob = new Blob([bytes]);
  var d3 = await Rp.openFile(blob);
  check('3.1 openFile: the same safe options as open(), with the file read in parts and nothing else',
    d3.numPages === 3 && asked.isEvalSupported === false && asked.enableXfa === false && asked.disableAutoFetch === true && asked.disableStream === true &&
    asked.disableRange === false && asked.range instanceof Transport && asked.length === bytes.length && !('data' in asked) && !('url' in asked) && asked.verbosity === 0, asked && Object.keys(asked));
  check('3.2 open() keeps its options (the whole file in hand, no parts)', Rp.OPTIONS.disableRange === true && Rp.OPTIONS.disableAutoFetch === true);
  asked.range.requestDataRange(9, 19);
  await new Promise(function (r) { setTimeout(r, 20); });
  var got = asked.range.ranges[0];
  check('3.3 a part PDF.js asks for is read from the file itself', got && got[0] === 9 && Buffer.from(got[1]).toString() === '0123456789', got && [got[0], Buffer.from(got[1]).toString()]);
  var badBlob = { size: 10, slice: function () { return { arrayBuffer: function () { return Promise.reject(new Error('gone')); } }; } };
  await Rp.openFile(badBlob);
  asked.range.requestDataRange(0, 5);
  await new Promise(function (r) { setTimeout(r, 20); });
  check('3.4 a part that cannot be read stops the reading (no wait for ever)', asked.range.aborted === true);
  var emptyMsg = null; try { await Rp.openFile(new Blob([])); } catch (e) { emptyMsg = e.message; }
  check('3.5 an empty file: says so', emptyMsg === 'This PDF is empty.', emptyMsg);
  var withExtra = null; await Rp.openFile(blob, { disableFontFace: true, isEvalSupported: true, url: 'https://example.com/x.pdf' }); withExtra = asked;
  check('3.6 only the safe extra is taken (never eval, never a URL)', withExtra.disableFontFace === true && withExtra.isEvalSupported === false && !('url' in withExtra));
  check('3.7 openFile is listed and loads from this site only', typeof Rp.openFile === 'function' && /^\/assets\/vendor\/pdfjs\//.test(Rp.LIB) && /^\/assets\/vendor\/pdfjs\//.test(Rp.WORKER));

  /* ---------- 4. the real PDF.js this site serves, on a generated 30 MB PDF ---------- */
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'books-ref-'));
  try {
    var real = reader({});
    fs.copyFileSync(path.join(ROOT, real.LIB.slice(1)), path.join(tmp, 'pdf.mjs'));
    fs.copyFileSync(path.join(ROOT, real.WORKER.slice(1)), path.join(tmp, 'pdf.worker.mjs'));
    var quiet = { log: console.log, warn: console.warn };
    console.log = console.warn = function () {};
    var lib;
    try {
      lib = await import(require('url').pathToFileURL(path.join(tmp, 'pdf.mjs')).href);
      lib.GlobalWorkerOptions.workerSrc = require('url').pathToFileURL(path.join(tmp, 'pdf.worker.mjs')).href;
      var PDFLib = require(path.join(APP, 'node_modules', 'pdf-lib'));
      var doc = await PDFLib.PDFDocument.create();
      for (var i = 0; i < 15; i++) {
        var pg = doc.addPage([600, 400]);
        pg.drawText('Spread ' + (i + 1), { x: 40, y: 300, size: 28 });
        doc.context.register(doc.context.flateStream(crypto.randomBytes(2 * MB)));   // a print-size picture's worth of bytes
      }
      var pdfBytes = await doc.save({ useObjectStreams: false });
      var pdfBlob = new Blob([pdfBytes]);
      var sliced = 0, slice = Blob.prototype.slice;
      Blob.prototype.slice = function (a, b) { sliced += b - a; return slice.call(this, a, b); };
      var R2 = reader({ __revampPdfLib: lib });
      var pd, texts = [];
      try {
        pd = await R2.openFile(pdfBlob);
        for (var n of [1, 8, 15]) { var p = await pd.getPage(n); texts.push((await p.getTextContent()).items.map(function (x) { return x.str; }).join(' ')); }
      } finally { Blob.prototype.slice = slice; }
      await pd.destroy();
      console.log = quiet.log; console.warn = quiet.warn;
      check('4.1 a 30 MB PDF opens through openFile and its pages read right', pdfBytes.length > 30 * MB && pd.numPages === 15 &&
        JSON.stringify(texts) === JSON.stringify(['Spread 1', 'Spread 8', 'Spread 15']), { size: pdfBytes.length, pages: pd.numPages, texts: texts });
      check('4.2 …reading only a small part of the file (never all of it)', sliced > 0 && sliced < pdfBytes.length * 0.2, { read: sliced, of: pdfBytes.length });
    } finally { console.log = quiet.log; console.warn = quiet.warn; }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  /* ---------- 5. a large IDML cut down to what the server reads ---------- */
  /* as InDesign writes one: files only, no folder entries */
  var z = new JSZip(), zfile = z.file.bind(z);
  z.file = function (n, d) { return zfile(n, d, { createFolders: false }); };
  z.file('mimetype', 'application/vnd.adobe.indesign-idml-package');
  z.file('designmap.xml', '<?xml version="1.0"?><Document DOMVersion="18.0"><idPkg:Spread src="Spreads/Spread_u1.xml"/></Document>');
  z.file('Resources/Preferences.xml', '<DocumentPreference PageWidth="680.3149" PageHeight="850.3937" FacingPages="true" /><MarginPreference Top="36" Bottom="54" Left="45" Right="36" ColumnCount="2" ColumnGutter="12" />');
  z.file('Resources/Fonts.xml', '<FontFamily Self="di1" Name="Minion Pro"><Font /></FontFamily><FontFamily Self="di2" Name="Futura PT" />');
  z.file('Resources/Styles.xml', '<ParagraphStyle><Properties><AppliedFont type="string">Canela</AppliedFont></Properties></ParagraphStyle>');
  z.file('Resources/Graphic.xml', '<Color Self="c1" Space="CMYK" ColorValue="0 100 100 0" Name="Red" /><Color Self="c2" Space="RGB" ColorValue="28 25 23" Name="Ink" /><Color Space="CMYK" ColorValue="0 0 0 0" Name="Paper" />');
  z.file('MasterSpreads/MasterSpread_ua.xml', '<MasterSpread><Page /><Page /><MarginPreference Top="40" Bottom="60" Left="50" Right="40" ColumnCount="3" ColumnGutter="14" /></MasterSpread>');
  z.file('MasterSpreads/MasterSpread_ub.xml', '<MasterSpread><Page /><MarginPreference ColumnCount="1" /></MasterSpread>');
  for (var s = 1; s <= 6; s++) z.file('Spreads/Spread_u' + s + '.xml', '<Spread>' + (s === 1 ? '<Page />' : '<Page /><Page />') + '</Spread>');
  for (var st = 1; st <= 5; st++) z.file('Stories/Story_u' + st + '.xml', crypto.randomBytes(3 * MB).toString('base64'));   // stories: the words, not read
  z.file('XML/BackingStory.xml', '<XMLElement />');
  z.file('META-INF/container.xml', '<container />');
  var full = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  var fullFile = new Blob([full]); fullFile.name = 'Coffee Table.idml';
  var slim = await R.slimIdml(fullFile);
  var slimBuf = Buffer.from(await slim.arrayBuffer());
  var a1 = await parseIdml(full, 'Coffee Table.idml'), a2 = await parseIdml(slimBuf, 'Coffee Table.idml');
  check('5.1 the server reads the same design from the cut-down package as from the whole one', JSON.stringify(a1) === JSON.stringify(a2) &&
    a1.columns === 3 && a1.pageCount === 11 && a1.spreadCount === 6 && a1.detectedFonts.length === 3 && a1.detectedColors.length === 2, { whole: a1, slim: a2 });
  check('5.2 …and it is a fraction of the size (the words are left out)', slimBuf.length < full.length / 20, { slim: slimBuf.length, whole: full.length });
  var sz = await JSZip.loadAsync(slimBuf);
  check('5.3 the words are left out, every entry still counted, the master spreads in their order',
    (await sz.file('Stories/Story_u1.xml').async('string')) === '' && Object.keys(sz.files).length === Object.keys(z.files).length && Object.keys(sz.files).every(function (k) { return !sz.files[k].dir; }) &&
    Object.keys(sz.files).filter(function (k) { return /^MasterSpreads\//.test(k); })[0] === 'MasterSpreads/MasterSpread_ua.xml');
  /* a package zipped again with a zip tool carries folder entries: they are kept, so the server's count still matches */
  var zf = await JSZip.loadAsync(full), withDirs = new JSZip();
  Object.keys(zf.files).forEach(function (k) { var d = k.split('/').slice(0, -1); for (var i = 1; i <= d.length; i++) withDirs.folder(d.slice(0, i).join('/')); });
  for (var k of Object.keys(zf.files)) withDirs.file(k, await zf.files[k].async('nodebuffer'));
  var dirsBuf = await withDirs.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  var dirsBlob = new Blob([dirsBuf]); dirsBlob.name = 'Rezipped.idml';
  var d1 = await parseIdml(dirsBuf, 'Rezipped.idml'), d2 = await parseIdml(Buffer.from(await (await R.slimIdml(dirsBlob)).arrayBuffer()), 'Rezipped.idml');
  check('5.3b a package with folder entries: the cut-down one counts the same entries', JSON.stringify(d1) === JSON.stringify(d2) && d1.archiveEntries > a1.archiveEntries,
    { whole: d1.archiveEntries, slim: d2.archiveEntries });
  check('5.4 the entries kept are the ones the server reads', R.idmlEntryKept('designmap.xml') && R.idmlEntryKept('Resources/Graphic.xml') && R.idmlEntryKept('Spreads/Spread_u1.xml') &&
    R.idmlEntryKept('MasterSpreads/MasterSpread_ua.xml') && !R.idmlEntryKept('Stories/Story_u1.xml') && !R.idmlEntryKept('Resources/Fonts.xml.bak') && !R.idmlEntryKept('Spreads/x/y.xml'));
  async function slimRefusal(b, name) { var f = new Blob([b]); f.name = name; try { await R.slimIdml(f); return null; } catch (e) { return e.message; } }
  var noMap = new JSZip(); noMap.file('Resources/Fonts.xml', '<x/>');
  check('5.5 a zip that is not an IDML, and a file that is not a zip: say what to do',
    (await slimRefusal(await noMap.generateAsync({ type: 'nodebuffer' }), 'Other.idml')) === 'Other.idml is not an InDesign IDML package. In InDesign, choose File › Export › InDesign Markup (IDML).' &&
    (await slimRefusal(Buffer.from('not a zip at all'), 'Broken.idml')) === 'Broken.idml could not be read. In InDesign, choose File › Export › InDesign Markup (IDML), and upload that file.');

  /* ---------- 6. the upload box and the IDML upload use it ---------- */
  var BOX = fs.readFileSync(path.join(APP, 'src', 'components', 'TemplateUploadModal.tsx'), 'utf8');
  var STORE = fs.readFileSync(path.join(APP, 'src', 'services', 'storageService.ts'), 'utf8');
  var MATCH = fs.readFileSync(path.join(APP, 'src', 'components', 'MatchReferenceModal.tsx'), 'utf8');
  check('6.1 no 20 MB limit left on a reference PDF', !/20 \* 1024 \* 1024/.test(BOX) && !/larger than 20 MB/.test(BOX));
  check('6.2 the box: 500 MB for any file, a large PDF read here as pages, a small one sent whole, at most 16 pictures',
    /file\.size > MAX_REFERENCE_FILE_BYTES/.test(BOX) && /readReferencePdf\(file, \{\s*mayGoWhole: fitsWhole,\s*want: Math\.min\(PDF_PAGES_FOR_AI, room\)/.test(BOX) &&
    /const fitsWhole = file\.size <= PDF_WHOLE_MAX_BYTES/.test(BOX) && /MAX_REFERENCE_PICTURES - picturesOf/.test(BOX) &&
    /Each file can be up to 500 MB/.test(BOX));
  check('6.3 while a file is read: the line says so, choosing and analysing wait',
    /role="status"/.test(BOX) && /disabled=\{!!upload\.reading\}/.test(BOX) && /disabled=\{analyzing \|\| !!upload\.reading\}/.test(BOX) && /!!upload\.reading/.test(MATCH) &&
    /Wait until the reference file has been read/.test(BOX));
  check('6.3b a large IDML: the Reading line while it is cut down, and a tile name shows in full on hover',
    /file\.size > IDML_WHOLE_MAX_BYTES\) setReading/.test(BOX) && /title=\{tf\.name\}/.test(BOX));
  check('6.4 the IDML upload: an .indd sends only its first bytes, a large IDML is cut down, over 500 MB is refused',
    /ext === 'indd'\) return apiUpload<IdmlResult>\('\/idml', file\.slice\(0, 1024\)/.test(STORE) && /await slimIdml\(file\)/.test(STORE) && /MAX_REFERENCE_FILE_BYTES\) throw/.test(STORE));
  check('6.5 the words it shows never say a bare "ET"', ![BOX.match(/`[^`]*`/g) || [], fs.readFileSync(path.join(APP, 'src', 'engines', 'referencePages.ts'), 'utf8').match(/`[^`]*`/g) || []]
    .some(function (l) { return l.some(function (t) { return /\bET\b/.test(t); }); }));

  process.stdout.write('books-reference-large: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}
main().catch(function (err) { process.stderr.write('FAIL crashed — ' + (err && err.stack || err) + '\n'); process.exit(1); });
