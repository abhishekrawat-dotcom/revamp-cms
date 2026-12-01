// node functions/lib/books-idml.test.js — Books batch 2, C: the InDesign package (books-app/src/engines/idml/,
// IdmlExportPanel.tsx; docs/bookstudio/BATCH2-PLAN.md "C: IDML export").
// The editor's source is bundled in memory with esbuild (books-app's own) and run here, with:
//   - a measure where every width is known and fixed font metrics (ascent 0.9, descent 0.25), so each first baseline
//     is known;
//   - photos made with sharp, and the browser's picture work (EXIF turn, crop, filter, encode) done by sharp behind the
//     engine's image pipeline;
//   - the font-file route stubbed with the small Playfair Display 700 fixture (fixtures/logo-unit), everything else 404;
//   - charts drawn by the PDF engine itself (review mode: Helvetica, the fonts being 404 there).
// A test book uses every case (left, right and lone pages, a lone left page last, turned frames, frames cut at the
// spine, master copies left to the master and overridden, groups, shapes, lines, opacity, hidden and locked frames,
// photos turned by EXIF, PNG, filtered and missing photos, an empty frame, a chart, page numbers, paragraphs and line
// breaks), and a real template book is exported too. Each package is read back:
//   1 the zip: the package's entries; the .idml's first entry is mimetype, stored;
//   2 every XML part well-formed (fast-xml-parser);
//   3 references: unique Self ids; every src, story, style, swatch, stroke style, font, layer, master, override and
//     link exists; the Section's length and first page;
//   4 ItemTransforms inverted back to mm (0.01 mm) on left, right and lone pages, turned frames, frames cut at the
//     spine, master spreads and the cover wrap;
//   5 the text comes back the same, with its styles; 6 photos placed as imagePlacement places them, at 72 ppi;
//   7 masters; 8 README.txt; 9 read back by our own IDML reader (api-books parseIdml, after slimIdml);
//   10 the export screen; 11 optional RelaxNG with Adobe's schema (IDML_SCHEMA=<folder of InDesign's generated .rnc
//      files>, with jing on the PATH).
// No browser, no network.
'use strict';
var fs = require('fs'), path = require('path'), Module = require('module'), childProcess = require('child_process'), os = require('os');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var sharp = require('sharp');
var JSZip = require(path.join(APP, 'node_modules', 'jszip'));
var PL = require(path.join(APP, 'node_modules', 'pdf-lib'));
var FXP = require('fast-xml-parser');
var parseIdml = require('./api-books')._test.parseIdml;

/* ---------- the editor's code, bundled and loaded ---------- */
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var built = esbuild.buildSync({
  stdin: {
    contents: [
      "export * from './src/engines/idml/index';",
      "export { createProjectFromBookTemplate } from './src/data/sampleProject';",
      "export { BUILTIN_INFOGRAPHIC_TEMPLATES } from './src/data/infographicTemplates';",
      "export { setMeasure } from './src/engines/textMeasure';",
      "export { setFontMetrics } from './src/engines/textEngine';",
      "export { setPdfEnvironment } from './src/engines/pdfEngine';",
      "export { imagePlacement, jpegInfo } from './src/engines/pdf/images';",
      "export { exportGate, idmlPackageFileName, idmlFileName, idmlCoverFileName } from './src/engines/exportGate';",
      "export { slimIdml } from './src/engines/referencePages';",
      "export { migrateBook, spineOf, coverGeometryOf } from './src/services/bookCover';",
      "export { drawnPage } from './src/engines/pageFaces';"
    ].join('\n'),
    resolveDir: APP, sourcefile: 'books-idml-entry.ts', loader: 'ts'
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node18', logLevel: 'silent',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react']
});
var bundleFile = path.join(APP, 'books-idml.bundle.js');
var mod = new Module(bundleFile, module);
mod.filename = bundleFile;
mod.paths = Module._nodeModulePaths(APP);
mod._compile(built.outputFiles[0].text, bundleFile);
var E = mod.exports;
check('0.1 the IDML engine bundles and loads, with the names the export screen uses',
  ['exportIdmlPackage', 'estimateIdmlPackageBytes', 'setIdmlEnvironment', 'buildBookIdml', 'buildCoverIdml', 'coverInputOf', 'framesOfSpread', 'planIdmlSpreads'].every(function (n) { return typeof E[n] === 'function'; }) &&
  E.DOM_VERSION === '19.0', Object.keys(E));

var K = 72 / 25.4, MM = 25.4 / 72;
function pt(mm) { return mm * K; }
function close(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol); }

/* ---------- measure and metrics ---------- */
E.setMeasure(function (text, font) { return Array.from(text).length * 0.5 * font.sizePt * MM + (font.letterSpacingEm || 0) * font.sizePt * MM * Array.from(text).length; });
E.setFontMetrics(function () { return { ascent: 0.9, descent: 0.25 }; });
/* where the editor draws a line's baseline below its line box's top: half the leading's slack, then the ascent */
function baselineInLineMm(st) { var s = st.fontSizePt * MM, lh = s * st.lineHeight; return (lh - 1.15 * s) / 2 + 0.9 * s; }

/* ---------- photos and the picture pipeline ---------- */
var PHOTOS = {};
function pattern(w, h, ch) {
  var b = Buffer.alloc(w * h * ch);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var o = (y * w + x) * ch;
    b[o] = (x * 7) & 255; b[o + 1] = (y * 5) & 255; b[o + 2] = ((x + y) * 3) & 255;
    if (ch === 4) b[o + 3] = x < w / 2 ? 255 : 128;
  }
  return b;
}
var PIPE = { opened: 0, closed: 0, renders: [] };
var pipeline = {
  open: function (url) {
    var ph = PHOTOS[url];
    if (!ph) return Promise.reject(new Error('HTTP 404'));
    PIPE.opened++;
    var info = ph.mime === 'image/jpeg' ? E.jpegInfo(new Uint8Array(ph.buf)) : null;
    var plain = !!info && (info.components === 3 || info.components === 1) && info.orientation <= 1;
    var turned = info && info.orientation >= 5;
    return Promise.resolve({ width: turned ? ph.height : ph.width, height: turned ? ph.width : ph.height, mime: ph.mime, passThrough: plain ? new Uint8Array(ph.buf) : null, handle: { url: url } });
  },
  render: function (img, crop, outW, outH, filter) {
    PIPE.renders.push({ url: img.handle.url, crop: crop, outW: outW, outH: outH, filter: filter });
    var ph = PHOTOS[img.handle.url];
    var s = sharp(ph.buf).rotate().extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h }).resize(outW, outH, { fit: 'fill' });
    if (/grayscale/.test(filter)) s = s.grayscale();
    var png = ph.mime === 'image/png';
    return (png ? s.png() : s.jpeg({ quality: 92 })).toBuffer().then(function (b) { return { bytes: new Uint8Array(b), format: png ? 'png' : 'jpg' }; });
  },
  close: function () { PIPE.closed++; },
  rasterizeSvg: function (svg, w, h) {
    return sharp({ create: { width: w, height: h, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer().then(function (b) { return new Uint8Array(b); });
  }
};
var FIX = path.join(__dirname, 'fixtures', 'logo-unit');
var PLAYFAIR = fs.readFileSync(path.join(FIX, 'playfair-display-700-subset.ttf'));
var FONT_ASKS = [];
/* the weights each family has, as the server's Google Fonts list says them (asked with weight 1, which no family has) */
var FAMILY_WEIGHTS = {
  'Lexend': { weights: [100, 200, 300, 400, 500, 600, 700, 800, 900], italic: false },
  'Playfair Display': { weights: [400, 500, 600, 700, 800, 900], italic: true },
  'DM Serif Display': { weights: [400], italic: true },
  'DM Sans': { weights: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000], italic: true }
};
function fontGet(url) {
  FONT_ASKS.push(url);
  var q = new URLSearchParams(url.split('?')[1] || '');
  if (q.get('weight') === '1') {
    var fw = FAMILY_WEIGHTS[q.get('family')];
    return Promise.resolve(fw ? { status: 404, json: { error: 'No such face.', code: 'font-weight', weights: fw.weights, italic: fw.italic } }
      : { status: 404, json: { error: 'Not a Google font.', code: 'font-family' } });
  }
  if (q.get('family') === 'Playfair Display' && q.get('weight') === '700' && q.get('italic') === '0') return Promise.resolve({ status: 200, bytes: new Uint8Array(PLAYFAIR) });
  return Promise.resolve({ status: 404, json: { error: 'No such face.', code: 'font-weight', weights: [700], italic: false } });
}
var NOW = new Date('2026-12-01T10:00:00Z');
E.setPdfEnvironment({ fonts: { browserFaces: function () { return []; }, get: function () { return Promise.resolve({ status: 404, json: { error: 'x', code: 'font-family' } }); } }, images: pipeline, prepareFonts: function () { return Promise.resolve(); }, now: function () { return NOW; } });
E.setIdmlEnvironment({ images: pipeline, get: fontGet, prepareFonts: function () { return Promise.resolve(); }, now: function () { return NOW; } });

/* ---------- the test book ---------- */
function style(o) {
  return Object.assign({ fontFamily: 'Lexend', fontSizePt: 10, fontWeight: 400, fontStyle: 'normal', color: '#1C1917', lineHeight: 1.4, letterSpacingEm: 0,
    textAlign: 'left', verticalAlign: 'top', paragraphSpacingMm: 0, columns: 1, columnGapMm: 5, insetMm: 0, textTransform: 'none' }, o || {});
}
var Z = 0;
function el(type, name, box, extra) {
  return Object.assign({ id: 'e_' + name.replace(/\W+/g, '_'), name: name, type: type, xMm: box[0], yMm: box[1], widthMm: box[2], heightMm: box[3], rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: ++Z }, extra || {});
}
function text(name, box, words, st, extra) { return el('text', name, box, Object.assign({ text: words, textStyle: style(st), textRole: 'body' }, extra || {})); }
function photo(name, box, src, im, extra) { return el('image', name, box, Object.assign({ image: Object.assign({ src: src, alt: name, fit: 'cover', zoom: 1, focalX: 50, focalY: 50 }, im || {}) }, extra || {})); }
function shape(name, box, sh, extra) { return el('shape', name, box, Object.assign({ shape: Object.assign({ shapeKind: 'rectangle', fill: '#C6A26B', stroke: '#112233', strokeWidthMm: 0, cornerRadiusMm: 0 }, sh) }, extra || {})); }
function copyOf(m, id, patch) { return Object.assign(JSON.parse(JSON.stringify(m)), { id: id, masterElementId: m.id, overriddenFromMaster: false }, patch || {}); }
function dims() { return { widthMm: 200, heightMm: 250, orientation: 'portrait', rotation: 0, margins: { top: 15, bottom: 18, inner: 20, outer: 14 }, gutterMm: 8, bleedMm: 3, safeAreaMm: 6, columns: 2, columnGapMm: 5, baselineGridMm: 4, spreadMode: 'facing' }; }

var M1 = { id: 'm_text', name: 'A — Text page', role: 'editorial_text', description: '', backgroundColor: '#F4F1EA', elements: [
  el('header', 'M1 head', [20, 8, 160, 6], { text: 'Running head', textStyle: style({ fontSizePt: 7.5, letterSpacingEm: 0.2, textTransform: 'uppercase', textAlign: 'center' }), textRole: 'running_head' }),
  el('line', 'M1 rule', [20, 30, 160, 2], { shape: { shapeKind: 'rule', fill: 'transparent', stroke: '#A88A4E', strokeWidthMm: 0.35, cornerRadiusMm: 0 } }),
  text('M1 body', [20, 40, 160, 100], 'Master body words.'),
  el('pageNumber', 'M1 folio', [90, 235, 20, 6], { text: '{{page}}', textStyle: style({ fontSizePt: 8, textAlign: 'center' }), textRole: 'folio' })
] };
var M2 = { id: 'm_pic', name: 'B — Picture page', role: 'image_led', description: '', backgroundColor: '#FFFFFF', elements: [
  shape('M2 tint a', [10, 10, 80, 40], { fill: '#E2E5F1' }, { groupId: 'g_m2' }),
  shape('M2 tint b', [95, 10, 80, 40], { fill: '#D2D5E1' }, { groupId: 'g_m2' }),
  photo('M2 photo', [10, 60, 180, 120], '/qa/p1.jpg')
] };
var CHART = JSON.parse(JSON.stringify(E.BUILTIN_INFOGRAPHIC_TEMPLATES[0].defaultData));

var P = [];
/* page 1: alone on the right */
P[0] = { id: 'pg1', orderIndex: 0, label: '1', role: 'front_cover', backgroundColor: '#1F2E82', elements: [
  photo('P1 cover photo', [-3, -3, 206, 256], '/qa/p1.jpg'),
  text('P1 title', [30, 60, 140, 30], 'THE COAST HOUSE', { fontFamily: 'Playfair Display', fontWeight: 700, fontSizePt: 28, color: '#FFFFFF' }, { rotation: 30, textRole: 'display' }),
  photo('P1 png', [60, 180, 80, 50], '/qa/p3.png')
] };
/* page 2: left, master A, every copy unchanged; its own words, a photo turned by EXIF and by the frame, a chart */
P[1] = { id: 'pg2', orderIndex: 1, label: '2', role: 'editorial_text', masterPageId: 'm_text', backgroundColor: '#F4F1EA', elements: M1.elements.map(function (m, i) { return copyOf(m, 'pg2_c' + i); }).concat([
  text('P2 story', [20, 150, 80, 80], 'First line\nsecond line\n\n\nNew paragraph after three returns\n\nFish & chips <cheap> "fresh"   ', { paragraphSpacingMm: 9 }),
  photo('P2 photo turned', [110, 150, 70, 50], '/qa/p2.jpg', { zoom: 1.3, focalX: 30, focalY: 70 }, { rotation: 15 }),
  el('infographic', 'P2 chart', [110, 205, 70, 28], { infographic: CHART }),
  /* a band across pages 2–3 at the back: clear of page 2's master copies, under page 3's body copy */
  shape('P2 spread band', [185, 100, 75, 6], { fill: '#1F2E82' }, { spread: true, zIndex: -10 })
]) };
/* page 3: right, master A: the running head changed; a page frame under the folio keeps the folio on the page */
P[2] = { id: 'pg3', orderIndex: 2, label: '3', role: 'editorial_text', masterPageId: 'm_text', backgroundColor: '#F4F1EA', elements: [
  shape('P3 under folio', [85, 233, 30, 10], { fill: '#DDDDDD' }, { zIndex: 0 })
].concat(M1.elements.map(function (m, i) { return copyOf(m, 'pg3_c' + i, i === 0 ? { text: 'Chapter one' } : {}); })).concat([
  photo('P3 spine photo', [-5, 150, 60, 40], '/qa/p1.jpg'),
  shape('P3 turned box', [120, 160, 40, 30], { fill: '#336699' }, { rotation: -20 })
]) };
/* page 4: left, master B: the group unchanged, the photo replaced */
P[3] = { id: 'pg4', orderIndex: 3, label: '4', role: 'image_led', masterPageId: 'm_pic', backgroundColor: '#FFFFFF', elements: [
  copyOf(M2.elements[0], 'pg4_c0'), copyOf(M2.elements[1], 'pg4_c1'),
  copyOf(M2.elements[2], 'pg4_c2', { image: Object.assign({}, M2.elements[2].image, { src: '/qa/p3.png' }) })
] };
/* page 5: right, detached from its master: shapes, lines, opacity, colour alpha, hidden and locked frames, type */
P[4] = { id: 'pg5', orderIndex: 4, label: '5', role: 'custom', masterPageId: 'm_text', detachedFromMaster: true, backgroundColor: '#F4F1EA', elements: [
  shape('P5 ellipse', [20, 20, 60, 40], { shapeKind: 'ellipse', strokeWidthMm: 0.5 }),
  shape('P5 triangle', [100, 20, 60, 40], { shapeKind: 'triangle', fill: '#336699' }),
  shape('P5 dashed box', [20, 70, 70, 40], { fill: 'rgba(17,34,51,0.4)', strokeWidthMm: 1, dashStyle: 'dashed', cornerRadiusMm: 4 }, { opacity: 0.5 }),
  el('line', 'P5 dotted line', [100, 80, 80, 3], { shape: { shapeKind: 'rule', fill: 'transparent', stroke: '#112233', strokeWidthMm: 0.6, cornerRadiusMm: 0, dashStyle: 'dotted' } }),
  text('P5 columns', [20, 120, 160, 60], 'aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj kkkk', { columns: 2, columnGapMm: 6, insetMm: 2, verticalAlign: 'middle', textAlign: 'justify', textTransform: 'uppercase', letterSpacingEm: 0.1, color: '#336699', fontFamily: 'Playfair Display', fontWeight: 700, fontStyle: 'italic' }),
  text('P5 hidden', [20, 190, 60, 10], 'Hidden words', {}, { hidden: true }),
  shape('P5 locked', [100, 190, 60, 10], { fill: '#AA0000' }, { locked: true })
] };
/* page 6: left, master A on white paper (the master's is cream); lower-case type, text that doesn't fit, text over the spine */
P[5] = { id: 'pg6', orderIndex: 5, label: '6', role: 'editorial_text', masterPageId: 'm_text', backgroundColor: '#FFFFFF', elements: M1.elements.map(function (m, i) { return copyOf(m, 'pg6_c' + i); }).concat([
  text('P6 lowercase', [20, 150, 60, 10], 'Quiet Words', { textTransform: 'lowercase' }),
  text('P6 overflow', [20, 165, 30, 6], 'one two three four five six seven eight nine ten eleven twelve'),
  text('P6 turned over spine', [150, 200, 60, 10], 'over the spine', {}, { rotation: 10 }),
  /* one photo across pages 6–7 at the back of page 6's stack, and a band across them at the front (B: spread frames) */
  photo('P6 spread back', [-3, 205, 406, 28], '/qa/p1.jpg', { focalX: 40, zoom: 1.2 }, { spread: true, zIndex: -10 }),
  shape('P6 spread front', [150, 216, 100, 6], { fill: '#C6A26B' }, { spread: true, zIndex: 999 })
]) };
/* page 7: right, its own paper colour: a group stacked together, a group split by another frame, a filtered photo, a
   photo that can't be loaded and a template's empty frame */
P[6] = { id: 'pg7', orderIndex: 6, label: '7', role: 'image_gallery', backgroundColor: '#EEEEEE', elements: [
  shape('P7 group a', [10, 10, 40, 20], { fill: '#111111' }, { groupId: 'g7' }),
  shape('P7 group b', [55, 10, 40, 20], { fill: '#222222' }, { groupId: 'g7' }),
  shape('P7 split a', [10, 40, 40, 20], { fill: '#333333' }, { groupId: 'g8' }),
  shape('P7 between', [55, 40, 40, 20], { fill: '#444444' }),
  shape('P7 split b', [100, 40, 40, 20], { fill: '#555555' }, { groupId: 'g8' }),
  photo('P7 filtered', [10, 70, 90, 60], '/qa/p1.jpg', { grayscale: 100 }),
  photo('P7 missing', [110, 70, 80, 60], '/qa/missing.jpg'),
  photo('Portrait — drop a photo here', [10, 140, 80, 60], ''),
  text('P7 caption over spread', [10, 210, 80, 10], 'Over the photo', {}, { zIndex: 500 })
] };
/* page 8: a left page alone at the end: page numbers, rounded corners, zoom and focus, contain, a quarter turn */
P[7] = { id: 'pg8', orderIndex: 7, label: '8', role: 'closing_page', backgroundColor: '#F4F1EA', elements: [
  el('pageNumber', 'P8 folio', [20, 235, 80, 6], { text: 'Page {{page}} of {{page}}', textStyle: style({ fontSizePt: 8 }), textRole: 'folio' }),
  photo('P8 rounded', [20, 20, 100, 80], '/qa/p1.jpg', { borderRadiusMm: 6, zoom: 1.5, focalX: 20, focalY: 80 }),
  photo('P8 contain', [20, 110, 100, 80], '/qa/p2.jpg', { fit: 'contain' }, { rotation: 90 }),
  /* set to span the spread on a last page alone: no facing page */
  photo('P8 spread alone', [-3, 195, 406, 30], '/qa/p1.jpg', {}, { spread: true })
] };

function book(pages, extra) {
  return Object.assign({ id: 'qa_idml', name: 'QA Coast House', subtitle: '', category: 'Test', status: 'draft', unit: 'mm', coverThumbnail: '', dimensions: dims(),
    designSystem: { name: 'QA', approved: true, colors: { paper: '#FAF7F0', surface: '#F4F1EA', ink: '#1C1917', mutedInk: '#686775', primaryAccent: '#C6A26B', secondaryAccent: '#336699', palette: ['#1F2E82'] },
      typography: { primaryFont: 'Lexend', secondaryFont: 'Lexend', displayFont: 'Playfair Display', headingFont: 'Playfair Display', bodyFont: 'Lexend', captionFont: 'Lexend', quoteFont: 'Playfair Display', numericalFont: 'Lexend',
        scale: { displayPt: 40, headingPt: 24, subheadingPt: 14, bodyPt: 10, captionPt: 8, quotePt: 18, folioPt: 8 }, minApprovedBodyPt: 8 },
      spacing: { baselineMm: 4, paragraphGapMm: 4, sectionGapMm: 10, imageCaptionGapMm: 3 }, grid: { columns: 2, gutterMm: 5, margins: { top: 15, bottom: 18, inner: 20, outer: 14 } } },
    masterPages: [M1, M2], chapters: [], contentSections: [], imageAssets: [{ id: 'a1', name: 'Coast house (front).jpg', url: '/qa/p1.jpg', widthPx: 1200, heightPx: 800, sizeBytes: 300000, mimeType: 'image/jpeg', category: 'x', tags: [], uploadedAt: '' }], customDimensionPresets: [], createdAt: '', updatedAt: '',
    printSettings: { bindingType: 'perfect', paperStockName: '', paperCaliperMm: 0.1, coverBoardCaliperMm: 0, printerToleranceMm: 0, includeBleed: true, includeCropMarks: true, includeRegistrationMarks: true, colorSpace: 'RGB', targetDpi: 300, exportSpreads: false },
    pages: pages }, extra || {});
}
var ALL_ELS = {};
[M1, M2].forEach(function (m) { m.elements.forEach(function (e) { ALL_ELS[e.name] = { el: e, master: m }; }); });
P.forEach(function (pg, i) { pg.elements.forEach(function (e) { if (!e.masterElementId) ALL_ELS[e.name] = { el: e, pageIndex: i }; }); });

/* ---------- reading a package back ---------- */
function attrsOf(tag) {
  var out = {}, re = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g, m;
  while ((m = re.exec(tag))) out[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#xA;/g, '\n').replace(/&#x9;/g, '\t').replace(/&amp;/g, '&');
  return out;
}
function tags(xml, name) {
  var out = [], re = new RegExp('<' + name + '(?=[\\s/>])[^>]*>', 'g'), m;
  while ((m = re.exec(xml))) out.push(attrsOf(m[0]));
  return out;
}
function nums(s) { return String(s || '').trim().split(/\s+/).filter(Boolean).map(Number); }
async function readZip(bytes) { return JSZip.loadAsync(bytes, { checkCRC32: true }); }
async function readIdml(bytes) {
  var zip = await readZip(bytes), parts = {};
  var names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
  for (var i = 0; i < names.length; i++) parts[names[i]] = await zip.file(names[i]).async('string');
  return { zip: zip, names: names, parts: parts, bytes: bytes };
}
/* the page items of a spread file, in order, nested in groups: { tag, attrs, xml, children } */
function itemsOf(spreadXml) {
  var parser = new FXP.XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', preserveOrder: true, processEntities: false });
  var tree = parser.parse(spreadXml);
  function nameOf(n) { return Object.keys(n).filter(function (k) { return k !== ':@'; })[0]; }
  function walk(list) {
    var out = [];
    (list || []).forEach(function (n) {
      var t = nameOf(n);
      if (['Rectangle', 'Oval', 'Polygon', 'GraphicLine', 'TextFrame', 'Group'].indexOf(t) === -1) return;
      out.push({ tag: t, attrs: n[':@'] || {}, node: n[t], children: t === 'Group' ? walk(n[t]) : [] });
    });
    return out;
  }
  var root = tree.filter(function (n) { return nameOf(n) === 'idPkg:Spread' || nameOf(n) === 'idPkg:MasterSpread'; })[0];
  var spread = root[nameOf(root)].filter(function (n) { var t = nameOf(n); return t === 'Spread' || t === 'MasterSpread'; })[0];
  return walk(spread[nameOf(spread)]);
}
function anchorsOf(itemNode) {
  var out = [];
  JSON.stringify(itemNode).replace(/"Anchor":"([^"]+)"/g, function (_, a) { out.push(nums(a)); return _; });
  return out;
}
/* problems in a package: every check of 1–3 that needs no book (also run on a real template book) */
function packageProblems(pk, links) {
  var probs = [];
  var raw = Buffer.from(pk.bytes);
  /* 1 mimetype first, stored, no data descriptor, no extra field */
  var nameLen = raw.readUInt16LE(26), extra = raw.readUInt16LE(28);
  if (raw.readUInt32LE(0) !== 0x04034b50) probs.push('not a zip');
  if (raw.slice(30, 30 + nameLen).toString('latin1') !== 'mimetype') probs.push('first entry is ' + raw.slice(30, 30 + nameLen).toString('latin1'));
  if (raw.readUInt16LE(8) !== 0) probs.push('mimetype is compressed');
  if (raw.readUInt16LE(6) & 8) probs.push('mimetype has a data descriptor');
  if (extra !== 0) probs.push('mimetype has an extra field');
  var size = raw.readUInt32LE(18);
  if (raw.slice(30 + nameLen + extra, 30 + nameLen + extra + size).toString('latin1') !== 'application/vnd.adobe.indesign-idml-package') probs.push('mimetype says something else');
  /* 2 well-formed */
  pk.names.filter(function (n) { return /\.xml$/.test(n); }).forEach(function (n) {
    var v = FXP.XMLValidator.validate(pk.parts[n]);
    if (v !== true) probs.push('not well-formed: ' + n + ' ' + JSON.stringify(v.err));
  });
  /* 3 references */
  var P_ = pk.parts, all = pk.names.filter(function (n) { return /\.xml$/.test(n) && !/^META-INF\//.test(n); });
  var selves = {};
  all.forEach(function (n) {
    (P_[n].match(/\sSelf="[^"]*"/g) || []).forEach(function (s) { var v = s.slice(7, -1); selves[v] = (selves[v] || 0) + 1; });
  });
  var dup = Object.keys(selves).filter(function (k) { return selves[k] > 1; });
  if (dup.length) probs.push('Self ids used twice: ' + dup.slice(0, 5).join(', '));
  var dm = P_['designmap.xml'];
  if (!/^<\?xml version="1\.0" encoding="UTF-8" standalone="yes"\?>\n<\?aid style="50" type="document" readerVersion="6\.0" featureSet="257" product="19\.0\(\d+\)" \?>\n<Document /.test(dm)) probs.push('designmap does not start with the XML declaration, the aid instruction and Document');
  var srcs = (dm.match(/src="[^"]+"/g) || []).map(function (s) { return s.slice(5, -1); });
  srcs.forEach(function (s) { if (!P_[s]) probs.push('designmap names a missing part: ' + s); });
  pk.names.filter(function (n) { return /\.xml$/.test(n) && !/^META-INF\/|^designmap\.xml$/.test(n); }).forEach(function (n) { if (srcs.indexOf(n) === -1) probs.push('a part designmap never names: ' + n); });
  /* the order the schema gives */
  var order = ['idPkg:Graphic', 'idPkg:Fonts', 'idPkg:Styles', 'idPkg:Preferences', 'idPkg:Tags', 'Layer', 'idPkg:MasterSpread', 'idPkg:Spread', 'Section', 'idPkg:BackingStory', 'idPkg:Story'];
  var seen = (dm.match(/<(idPkg:\w+|Layer|Section)\b/g) || []).map(function (t) { return t.slice(1); });
  var ranks = seen.map(function (t) { return order.indexOf(t); });
  if (ranks.some(function (r, i) { return r < 0 || (i && r < ranks[i - 1]); })) probs.push('designmap children out of order: ' + seen.join(' '));
  ['Resources/Graphic.xml', 'Resources/Fonts.xml', 'Resources/Styles.xml', 'Resources/Preferences.xml', 'XML/BackingStory.xml', 'XML/Tags.xml'].concat(pk.names.filter(function (n) { return /^(Spreads|MasterSpreads|Stories)\//.test(n); })).forEach(function (n) {
    if (P_[n] && !/^<\?xml version="1\.0" encoding="UTF-8" standalone="yes"\?>\n<idPkg:\w+ xmlns:idPkg="http:\/\/ns\.adobe\.com\/AdobeInDesign\/idml\/1\.0\/packaging" DOMVersion="19\.0">/.test(P_[n])) probs.push('part root: ' + n);
  });
  if (!/full-path="designmap\.xml"/.test(P_['META-INF/container.xml'] || '')) probs.push('container.xml does not name designmap.xml');
  var stories = {}, frames = {};
  pk.names.filter(function (n) { return /^Stories\//.test(n); }).forEach(function (n) {
    var s = tags(P_[n], 'Story')[0];
    if (!s) return probs.push('a story file without a Story: ' + n);
    if (n !== 'Stories/Story_' + s.Self + '.xml') probs.push('story file name ' + n + ' for ' + s.Self);
    stories[s.Self] = P_[n];
  });
  var spreadFiles = pk.names.filter(function (n) { return /^(Spreads|MasterSpreads)\//.test(n); });
  var layers = tags(dm, 'Layer').map(function (l) { return l.Self; });
  var masters = {};
  pk.names.filter(function (n) { return /^MasterSpreads\//.test(n); }).forEach(function (n) {
    var ms = tags(P_[n], 'MasterSpread')[0];
    masters[ms.Self] = n;
  });
  var styles = P_['Resources/Styles.xml'], graphic = P_['Resources/Graphic.xml'], fontsXml = P_['Resources/Fonts.xml'];
  var paraStyles = tags(styles, 'ParagraphStyle').map(function (s) { return s.Self; });
  var charStyles = tags(styles, 'CharacterStyle').map(function (s) { return s.Self; });
  var objStyles = tags(styles, 'ObjectStyle').map(function (s) { return s.Self; });
  var swatches = tags(graphic, 'Color').concat(tags(graphic, 'Swatch')).map(function (s) { return s.Self; });
  var strokeStyles = tags(graphic, 'StrokeStyle').map(function (s) { return s.Self; });
  var fontPairs = tags(fontsXml, 'Font').map(function (f) { return f.FontFamily + '|' + f.FontStyleName; });
  var pageSelves = [], firstSpreadPage = null;
  spreadFiles.forEach(function (n) {
    var x = P_[n];
    tags(x, 'TextFrame').forEach(function (t) {
      if (!stories[t.ParentStory]) probs.push('text frame ' + t.Self + ' has no story ' + t.ParentStory);
      frames[t.ParentStory] = (frames[t.ParentStory] || 0) + 1;
    });
    ['TextFrame', 'Rectangle', 'Oval', 'Polygon', 'GraphicLine', 'Group'].forEach(function (k) {
      tags(x, k).forEach(function (t) {
        if (layers.indexOf(t.ItemLayer) === -1) probs.push(k + ' ' + t.Self + ' on no layer');
        if (t.AppliedObjectStyle && objStyles.indexOf(t.AppliedObjectStyle) === -1) probs.push('object style ' + t.AppliedObjectStyle);
        if (t.FillColor && swatches.indexOf(t.FillColor) === -1) probs.push('swatch ' + t.FillColor);
        if (t.StrokeColor && swatches.indexOf(t.StrokeColor) === -1) probs.push('swatch ' + t.StrokeColor);
        if (t.StrokeType && strokeStyles.indexOf(t.StrokeType) === -1) probs.push('stroke style ' + t.StrokeType);
      });
    });
    tags(x, 'Link').forEach(function (l) {
      var f = decodeURIComponent(l.LinkResourceURI.replace(/^file:/, ''));
      if (links && links.indexOf(f) === -1) probs.push('link to a file the package lacks: ' + f);
    });
    if (/^Spreads\//.test(n)) {
      var pages = tags(x, 'Page');
      pages.forEach(function (pg) {
        pageSelves.push(pg.Self);
        if (pg.AppliedMaster !== 'n') {
          if (!masters[pg.AppliedMaster]) probs.push('page ' + pg.Name + ' applies a missing master ' + pg.AppliedMaster);
          else nums.call(null, '');
          var mxml = masters[pg.AppliedMaster] ? P_[masters[pg.AppliedMaster]] : '';
          (pg.OverrideList || '').split(/\s+/).filter(Boolean).forEach(function (id) { if (mxml.indexOf('Self="' + id + '"') === -1) probs.push('page ' + pg.Name + ' overrides ' + id + ', not on its master'); });
        } else if ((pg.OverrideList || '').trim()) probs.push('page ' + pg.Name + ' overrides with no master');
      });
      if (!firstSpreadPage && n === srcs.filter(function (s) { return /^Spreads\//.test(s); })[0]) firstSpreadPage = pages[0] && pages[0].Self;
      var sp = tags(x, 'Spread')[0];
      if (+sp.PageCount !== pages.length) probs.push('spread ' + sp.Self + ' PageCount ' + sp.PageCount + ' for ' + pages.length + ' pages');
    }
  });
  Object.keys(stories).forEach(function (s) { if (frames[s] !== 1) probs.push('story ' + s + ' in ' + (frames[s] || 0) + ' frames'); });
  var appliedPara = [], appliedChar = [];
  Object.keys(stories).forEach(function (s) {
    var x = stories[s];
    tags(x, 'ParagraphStyleRange').forEach(function (r) { appliedPara.push(r.AppliedParagraphStyle); });
    tags(x, 'CharacterStyleRange').forEach(function (r) { appliedChar.push(r.AppliedCharacterStyle); if (r.FillColor && swatches.indexOf(r.FillColor) === -1) probs.push('text swatch ' + r.FillColor); });
    /* each range's font and style exist in Fonts.xml */
    var ranges = x.split('<ParagraphStyleRange').slice(1);
    ranges.forEach(function (rg) {
      var ps = attrsOf(rg.slice(0, rg.indexOf('>') + 1)).AppliedParagraphStyle;
      var def = styles.split('<ParagraphStyle ').filter(function (d) { return d.indexOf('Self="' + ps + '"') === 0; })[0] || '';
      var cs = attrsOf((rg.match(/<CharacterStyleRange[^>]*>/) || [''])[0]);
      var fam = ((/<AppliedFont type="string">([^<]*)</.exec(rg) || /<AppliedFont type="string">([^<]*)</.exec(def) || [])[1] || '').replace(/&amp;/g, '&');
      var st = cs.FontStyle || attrsOf(def.slice(0, def.indexOf('>'))).FontStyle;
      if (fam && st && fontPairs.indexOf(fam + '|' + st) === -1) probs.push('font not in Fonts.xml: ' + fam + ' ' + st);
    });
  });
  appliedPara.forEach(function (s) { if (paraStyles.indexOf(s) === -1) probs.push('paragraph style ' + s); });
  appliedChar.forEach(function (s) { if (charStyles.indexOf(s) === -1) probs.push('character style ' + s); });
  tags(styles, 'ParagraphStyle').forEach(function (s) { if (s.FillColor && swatches.indexOf(s.FillColor) === -1) probs.push('style swatch ' + s.FillColor); });
  var sec = tags(dm, 'Section');
  if (sec.length !== 1) probs.push(sec.length + ' sections');
  else {
    if (+sec[0].Length !== pageSelves.length) probs.push('Section length ' + sec[0].Length + ' for ' + pageSelves.length + ' pages');
    if (sec[0].PageStart !== firstSpreadPage) probs.push('Section starts at ' + sec[0].PageStart + ', not the first page ' + firstSpreadPage);
  }
  var dp = tags(P_['Resources/Preferences.xml'], 'DocumentPreference')[0];
  if (+dp.PagesPerDocument !== pageSelves.length) probs.push('PagesPerDocument ' + dp.PagesPerDocument);
  var bs = P_['XML/BackingStory.xml'] || '';
  if (!/MarkupTag="XMLTag\/Root"/.test(bs) || !/Self="XMLTag\/Root"/.test(P_['XML/Tags.xml'] || '')) probs.push('backing story or tags');
  return probs;
}

/* ---------- 11: RelaxNG with Adobe's schema, when asked ---------- */
function relaxNg(pk) {
  var dir = process.env.IDML_SCHEMA;
  if (!dir) return null;
  try { childProcess.execSync('jing', { stdio: 'ignore' }); } catch (e) { if (e.status === undefined || e.status === 127) return 'jing is not on the PATH'; }
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'idml-rng-')), bad = [];
  pk.names.filter(function (n) { return /\.xml$/.test(n) && !/^META-INF\//.test(n); }).forEach(function (n) {
    var rnc = n === 'designmap.xml' ? 'designmap.rnc' : n.replace(/(_[^/]*)?\.xml$/, '.rnc');
    var schema = path.join(dir, rnc);
    if (!fs.existsSync(schema)) schema = path.join(dir, 'IDMarkupLanguage.rnc');
    var f = path.join(tmp, n.replace(/\//g, '__'));
    fs.writeFileSync(f, pk.parts[n]);
    try { childProcess.execFileSync('jing', ['-c', schema, f], { stdio: 'pipe' }); } catch (e) { bad.push(n + ': ' + String(e.stdout || e.message).slice(0, 300)); }
  });
  return bad;
}

(async function () {
  /* photos */
  var p1raw = pattern(1200, 800, 3);
  PHOTOS['/qa/p1.jpg'] = { mime: 'image/jpeg', width: 1200, height: 800, buf: await sharp(p1raw, { raw: { width: 1200, height: 800, channels: 3 } }).withMetadata({ density: 300 }).jpeg({ quality: 90 }).toBuffer() };
  PHOTOS['/qa/p2.jpg'] = { mime: 'image/jpeg', width: 800, height: 600, buf: await sharp(pattern(800, 600, 3), { raw: { width: 800, height: 600, channels: 3 } }).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer() };
  PHOTOS['/qa/p3.png'] = { mime: 'image/png', width: 400, height: 300, buf: await sharp(pattern(400, 300, 4), { raw: { width: 400, height: 300, channels: 4 } }).withMetadata({ density: 150 }).png().toBuffer() };

  /* =================================================================================================================
     0 small pieces
     ================================================================================================================= */
  check('0.2 spreads: page 1 alone, then pairs, a last left page alone', JSON.stringify(E.planIdmlSpreads(8).map(function (s) { return s.indexes; })) === '[[0],[1,2],[3,4],[5,6],[7]]' &&
    JSON.stringify(E.planIdmlSpreads(7).map(function (s) { return s.indexes; })) === '[[0],[1,2],[3,4],[5,6]]' && E.planIdmlSpreads(0).length === 0 &&
    E.bindingLocationOf({ indexes: [0] }) === 0 && E.bindingLocationOf({ indexes: [1, 2] }) === 1 && E.bindingLocationOf({ indexes: [7] }) === 1);
  check('0.3 InDesign style names from Google weights', E.inDesignFontStyle(400, false) === 'Regular' && E.inDesignFontStyle(400, true) === 'Italic' && E.inDesignFontStyle(700, true) === 'Bold Italic' &&
    E.inDesignFontStyle(600, false) === 'SemiBold' && E.inDesignFontStyle(200, true) === 'ExtraLight Italic' && E.inDesignFontStyle(450, false) === 'Medium' &&
    JSON.stringify(E.weightOfStyle('SemiBold Italic')) === '{"weight":600,"italic":true}' && E.postScriptGuess('Playfair Display', 'Bold Italic') === 'PlayfairDisplay-BoldItalic');
  var paras = E.storyParagraphs('\n\nLead\nline\n\n\nNext\n \n Third  \n\n');
  check('0.4 paragraphs as the editor draws them: leading empty lines kept as lines, returns counted, trailing space dropped',
    JSON.stringify(paras) === JSON.stringify([{ text: '\n\nLead\nline', returnsBefore: 0 }, { text: 'Next', returnsBefore: 3 }, { text: ' Third', returnsBefore: 2 }]), paras);
  check('0.5 numbers are written plainly', E.num(1e-9) === '0' && E.num(-0) === '0' && E.num(12.5) === '12.5' && E.num(1 / 3) === '0.333333' && E.num(-651.9685039) === '-651.968504');
  var j72 = E.jpegAt72ppi(new Uint8Array(PHOTOS['/qa/p1.jpg'].buf));
  var m72 = await sharp(Buffer.from(j72)).metadata();
  var r0 = await sharp(PHOTOS['/qa/p1.jpg'].buf).raw().toBuffer(), r1 = await sharp(Buffer.from(j72)).raw().toBuffer();
  check('0.6 a JPEG set to 72 ppi: the resolution changed, not one pixel', m72.density === 72 && (await sharp(PHOTOS['/qa/p1.jpg'].buf).metadata()).density === 300 && r0.equals(r1), m72.density);
  var noJfif = Buffer.concat([Buffer.from([0xff, 0xd8]), PHOTOS['/qa/p1.jpg'].buf.slice(20)]);
  var added = E.jpegAt72ppi(new Uint8Array(noJfif));
  check('0.7 …a JPEG with no JFIF gets one at 72 ppi', noJfif.indexOf('JFIF') === -1 && added.length === noJfif.length + 18 && added[2] === 0xff && added[3] === 0xe0 && added[13] === 1 && added[15] === 72 && added[17] === 72 &&
    (await sharp(Buffer.from(added)).metadata()).density === 72);
  var pngNo = E.pngAt72ppi(new Uint8Array(PHOTOS['/qa/p3.png'].buf));
  check('0.8 a PNG without its pHYs is 72 ppi to InDesign, its pixels the same', Buffer.from(PHOTOS['/qa/p3.png'].buf).indexOf('pHYs') > 0 && Buffer.from(pngNo).indexOf('pHYs') === -1 &&
    (await sharp(Buffer.from(pngNo)).raw().toBuffer()).equals(await sharp(PHOTOS['/qa/p3.png'].buf).raw().toBuffer()));
  check('0.9 file names: "<Book>-InDesign.zip", "<Book>.idml", "<Book>-cover.idml"', E.idmlPackageFileName('Coast: House') === 'Coast House-InDesign.zip' &&
    E.idmlFileName('Coast House') === 'Coast House.idml' && E.idmlCoverFileName('Coast House') === 'Coast House-cover.idml');

  /* =================================================================================================================
     1 the package
     ================================================================================================================= */
  var B = book(P);
  var progress = [];
  var res = await E.exportIdmlPackage(B, { includeFonts: true }, function (d, t, w) { progress.push([d, t, w]); });
  var outer = await readZip(Buffer.from(await res.blob.arrayBuffer()));
  var entries = Object.keys(outer.files).filter(function (n) { return !outer.files[n].dir; });
  var links = entries.filter(function (n) { return /^Links\//.test(n); });
  check('1.1 Name-InDesign.zip: Name.idml first, Links, Document fonts and README.txt; no cover for a book without one',
    res.fileName === 'QA Coast House-InDesign.zip' && entries[0] === 'QA Coast House.idml' && entries[entries.length - 1] === 'README.txt' &&
    entries.every(function (n) { return n === 'QA Coast House.idml' || n === 'README.txt' || /^Links\//.test(n) || /^Document fonts\//.test(n); }) &&
    E.coverInputOf(B) === null, entries);
  check('1.2 Links: each photo once per look (print copy, the filtered one apart), each chart as a PDF; the missing photo isn\'t there',
    links.length === 5 && links.filter(function (n) { return /\.pdf$/.test(n); }).length === 1 && links.filter(function (n) { return /-filtered-/.test(n); }).length === 1 &&
    links.some(function (n) { return /^Links\/coast-house-front-[0-9a-f]{6}\.jpg$/.test(n); }) && links.some(function (n) { return /\.png$/.test(n); }), links);
  check('1.3 Document fonts: the faces it could fetch; the rest named in README.txt',
    entries.indexOf('Document fonts/PlayfairDisplay-Bold.ttf') !== -1 && Buffer.from(await outer.file('Document fonts/PlayfairDisplay-Bold.ttf').async('uint8array')).equals(PLAYFAIR) &&
    /These couldn't be included, so install them from Google Fonts: .*Lexend Regular/.test(res.readme) && /Playfair Display Bold Italic/.test(res.readme), entries.filter(function (n) { return /fonts/.test(n); }));
  var rawOuter = Buffer.from(await res.blob.arrayBuffer());
  var storedAll = true, off = 0;
  while (rawOuter.readUInt32LE(off) === 0x04034b50) { if (rawOuter.readUInt16LE(off + 8) !== 0) storedAll = false; off += 30 + rawOuter.readUInt16LE(off + 26) + rawOuter.readUInt16LE(off + 28) + rawOuter.readUInt32LE(off + 18); }
  check('1.4 the outer zip: every entry stored, CRCs right (JSZip checks them), the sizes add up', storedAll && rawOuter.readUInt32LE(off) === 0x02014b50 && res.sizeBytes === rawOuter.length);
  check('1.5 progress: photos (the missing one counted), charts, the InDesign file, fonts, the zip, in order, to the end', progress.length >= 6 && /^Photos \(1 of 5\)/.test(progress[0][2]) &&
    progress.some(function (p) { return /^Charts/.test(p[2]); }) && progress.some(function (p) { return p[2] === 'Writing the InDesign file'; }) && progress[progress.length - 1][0] === progress[progress.length - 1][1], progress);
  check('1.6 every photo opened was let go', PIPE.opened === PIPE.closed && PIPE.opened >= 3, PIPE);
  var pk = await readIdml(await outer.file('QA Coast House.idml').async('uint8array'));
  var probs = packageProblems(pk, links);
  check('1.7 the .idml: mimetype first and stored; every part well-formed; every reference resolves (Selfs, srcs, stories, styles, swatches, stroke styles, fonts, layer, masters, overrides, links, the section)', probs.length === 0, probs);
  check('1.8 the parts InDesign expects', ['designmap.xml', 'META-INF/container.xml', 'META-INF/metadata.xml', 'Resources/Graphic.xml', 'Resources/Fonts.xml', 'Resources/Styles.xml', 'Resources/Preferences.xml', 'XML/BackingStory.xml', 'XML/Tags.xml']
    .every(function (n) { return pk.names.indexOf(n) !== -1; }) && pk.names.filter(function (n) { return /^MasterSpreads\//.test(n); }).length === 2 && pk.names.filter(function (n) { return /^Spreads\//.test(n); }).length === 5 &&
    pk.names[0] === 'mimetype' && pk.names[1] === 'designmap.xml', pk.names);

  /* =================================================================================================================
     4 geometry: every item back to mm
     ================================================================================================================= */
  var spreadNames = (pk.parts['designmap.xml'].match(/<idPkg:Spread src="[^"]+"/g) || []).map(function (s) { return s.slice(19, -1); });
  var pagesBySpread = spreadNames.map(function (n) { return tags(pk.parts[n], 'Page'); });
  var sp = spreadNames.map(function (n) { return tags(pk.parts[n], 'Spread')[0]; });
  var W = pt(200), H = pt(250);
  check('4.1 pages on their spreads: 01 alone on the right (binding 0), pairs left at −W and right at 0, 08 a left page alone (binding 1)',
    pagesBySpread.map(function (ps) { return ps.map(function (p) { return p.Name; }).join('+'); }).join(' ') === '01 02+03 04+05 06+07 08' &&
    sp.map(function (s) { return s.BindingLocation; }).join('') === '01111' &&
    close(nums(pagesBySpread[0][0].ItemTransform)[4], 0) && close(nums(pagesBySpread[1][0].ItemTransform)[4], -W) && close(nums(pagesBySpread[1][1].ItemTransform)[4], 0) &&
    close(nums(pagesBySpread[4][0].ItemTransform)[4], -W) && pagesBySpread.every(function (ps) { return ps.every(function (p) { return close(nums(p.ItemTransform)[5], -H / 2) && close(nums(p.GeometricBounds)[2], H) && close(nums(p.GeometricBounds)[3], W); }); }),
    pagesBySpread);
  function originOf(pageIndex) { return { x: pageIndex % 2 === 1 ? -W : 0, y: -H / 2 }; }
  var placed = {}, worst = 0, checked = 0, cut = {};
  spreadNames.forEach(function (n, si) {
    var pagesHere = E.planIdmlSpreads(8)[si].indexes;
    (function walk(list) {
      list.forEach(function (it) {
        if (it.tag === 'Group') return walk(it.children);
        var name = it.attrs.Name, rec = ALL_ELS[name];
        if (!rec || rec.pageIndex === undefined) return;
        placed[name] = it;
        var e = rec.el, o = originOf(rec.pageIndex);
        if (pagesHere.indexOf(rec.pageIndex) === -1) throw new Error(name + ' on the wrong spread');
        var m = nums(it.attrs.ItemTransform), w = pt(e.widthMm), h = pt(e.heightMm);
        var cx = m[0] * w / 2 + m[2] * h / 2 + m[4], cy = m[1] * w / 2 + m[3] * h / 2 + m[5];
        var back = { x: (cx - o.x) * MM - e.widthMm / 2, y: (cy - o.y) * MM - e.heightMm / 2, r: Math.atan2(m[1], m[0]) * 180 / Math.PI };
        var a = anchorsOf(it.node), xs = a.map(function (p) { return p[0]; }), ys = a.map(function (p) { return p[1]; });
        var x0 = Math.min.apply(null, xs) * MM, x1 = Math.max.apply(null, xs) * MM, y0 = Math.min.apply(null, ys) * MM, y1 = Math.max.apply(null, ys) * MM;
        if (x0 > 1e-6 || x1 < e.widthMm - 1e-6) cut[name] = [x0, x1];
        var d = Math.max(Math.abs(back.x - e.xMm), Math.abs(back.y - e.yMm), Math.abs(((back.r - (e.rotation || 0)) + 540) % 360 - 180) * 0 + Math.abs(Math.sin((back.r - (e.rotation || 0)) * Math.PI / 180)) * 1000,
          it.tag === 'GraphicLine' ? Math.abs(y0 - e.heightMm / 2) : Math.max(Math.abs(y0), Math.abs(y1 - e.heightMm)), cut[name] ? 0 : Math.max(Math.abs(x0), Math.abs(x1 - e.widthMm)));
        worst = Math.max(worst, d);
        checked++;
      });
    })(itemsOf(pk.parts[n]));
  });
  check('4.2 every frame back to the editor\'s place, size and turn within 0.01 mm (left, right and lone pages, turned frames)', worst < 0.01 && checked >= 25, { worst: worst, checked: checked });
  check('4.3 turned frames: 30° on a lone page, 15° on a left page, −20° on a right page, 90° on the lone left page',
    [['P1 title', 30], ['P2 photo turned', 15], ['P3 turned box', -20], ['P8 contain', 90]].every(function (p) { var m = nums(placed[p[0]].attrs.ItemTransform); return close(Math.atan2(m[1], m[0]) * 180 / Math.PI, p[1], 1e-6) && close(m[2], -m[1]) && close(m[3], m[0]); }) &&
    nums(placed['P8 contain'].attrs.ItemTransform).slice(0, 4).join(' ') === '0 1 -1 0');
  check('4.4 cut at the spine: a photo past it on a right page ends at the spine (its frame placed as before), a page alone keeps its bleed',
    cut['P3 spine photo'] && close(cut['P3 spine photo'][0], 5, 1e-5) && close(cut['P3 spine photo'][1], 60, 1e-5) && !cut['P1 cover photo'] && Object.keys(cut).length === 2, cut);
  check('4.5 a frame that can\'t be cut (turned words over the spine) is named in README.txt', /A frame runs past the spine \(page 6\)/.test(res.readme), res.readme);
  /* B: one photo across a spread */
  var allSpreads = spreadNames.map(function (n) { return pk.parts[n]; }).join('\n');
  function countAll(name) { return allSpreads.split('Name="' + name + '"').length - 1; }
  var sb6 = placed['P6 spread back'], sm6 = sb6 && nums(sb6.attrs.ItemTransform), sa6 = sb6 && anchorsOf(sb6.node);
  check('4.6 a photo across a spread is ONE Rectangle, from the left page, uncut: back to the editor\'s mm within 0.01 mm, running from the left page\'s bleed to the right page\'s',
    sb6 && sb6.tag === 'Rectangle' && countAll('P6 spread back') === 1 && countAll('P6 spread front') === 1 && !cut['P6 spread back'] && !cut['P6 spread front'] &&
    close(sm6[4], -W - pt(3), 1e-5) && close(sm6[4] + Math.max.apply(null, sa6.map(function (a) { return a[0]; })), W + pt(3), 1e-5) && ALL_ELS['P6 spread back'].pageIndex === 5, sb6 && sb6.attrs);
  var sp3 = itemsOf(pk.parts[spreadNames[3]]).map(function (i) { return i.tag === 'Group' ? 'group' : i.attrs.Name; });
  check('4.7 …stacked as the editor draws each half: the photo at the back of page 6 under page 7\'s caption, the band at the front of page 6 over it (the right page\'s items slotted around them)',
    sp3.indexOf('P6 spread back') < sp3.indexOf('P6 lowercase') && sp3.indexOf('P6 spread back') < sp3.indexOf('group') && sp3.indexOf('P6 spread back') < sp3.indexOf('P7 caption over spread') &&
    sp3.indexOf('P7 caption over spread') < sp3.indexOf('P6 spread front') && sp3.indexOf('P6 turned over spine') < sp3.indexOf('P6 spread front') && sp3[sp3.length - 1] === 'P6 spread front', sp3);
  check('4.8 a frame set to span on a page with no facing page: drawn on its own page only, cut to its page and bleed, and named in README.txt',
    cut['P8 spread alone'] && close(cut['P8 spread alone'][0], 0, 1e-5) && close(cut['P8 spread alone'][1], 206, 1e-5) && countAll('P8 spread alone') === 1 &&
    /A frame set to span the spread has no facing page \(page 8\), so it is cut to its own page and bleed/.test(res.readme) && !/no facing page \(page[^)]*6/.test(res.readme), cut['P8 spread alone']);
  /* the right page draws the left page's spread frames as ghosts (pageFaces.drawnPage): none of them is written twice */
  var ghosts = E.framesOfSpread(B, E.planIdmlSpreads(8)[3]);
  check('4.9 framesOfSpread: the left page\'s spread frames span; the right page\'s ghosts of them are left out (known by id), though its drawn stack has them at their layer',
    ghosts[0].frames.filter(function (f) { return f.spans; }).map(function (f) { return f.el.name; }).join('|') === 'P6 spread back|P6 spread front' &&
    ghosts[1].frames.every(function (f) { return !/spread/.test(f.el.name) || /caption/.test(f.el.name); }) &&
    ghosts[1].drawn.filter(function (d) { return d.ghost; }).map(function (d) { return d.id; }).join('|') === 'e_P6_spread_back|e_P6_spread_front' &&
    ghosts[1].drawn[0].ghost === true && ghosts[1].drawn[ghosts[1].drawn.length - 1].ghost === true, ghosts[1].drawn.map(function (d) { return d.id + (d.ghost ? '*' : ''); }));

  /* =================================================================================================================
     5 text: the same words, with their styles
     ================================================================================================================= */
  var storyOf = {};
  pk.names.filter(function (n) { return /^Stories\//.test(n); }).forEach(function (n) { storyOf[tags(pk.parts[n], 'Story')[0].Self] = pk.parts[n]; });
  function expectedText(e) {
    var t = String(e.text || '').replace(/\r\n?/g, '\n');
    if (e.type === 'pageNumber') t = t || '{{page}}';
    var lead = /^(?:[ \t\f]*\n)*/.exec(t)[0];
    return (lead + t.slice(lead.length).replace(/[ \t\f]*\n(?:[ \t\f]*\n)+/g, '\n\n')).replace(/[ \t\n\f]+$/, '');
  }
  var textNames = Object.keys(placed).filter(function (n) { return placed[n].tag === 'TextFrame'; });
  var wrong = textNames.filter(function (n) { return E.plainOfStoryXml(storyOf[placed[n].attrs.ParentStory]) !== expectedText(ALL_ELS[n].el); });
  check('5.1 every frame\'s words come back the same (paragraphs as <Br/>, line breaks as U+2028, & < > " escaped)', wrong.length === 0 && textNames.length >= 7,
    wrong.map(function (n) { return [n, E.plainOfStoryXml(storyOf[placed[n].attrs.ParentStory]), expectedText(ALL_ELS[n].el)]; }));
  var s2 = storyOf[placed['P2 story'].attrs.ParentStory];
  var sb = tags(s2, 'ParagraphStyleRange').map(function (r) { return r.SpaceBefore; });
  var lh = 10 * 1.4, gap = Math.max(lh, pt(9));
  check('5.2 paragraphs: Space Before is the larger of the leading and the paragraph gap (an override: Body has none), a line more per return past two; never on the first; a line break is U+2028',
    /<Content>First line&#x2028;second line<\/Content><Br\/>/.test(s2) && sb[0] === undefined && close(+sb[1], gap + lh, 1e-5) && close(+sb[2], gap, 1e-5) &&
    /SpaceBefore="25\.511811"/.test(pk.parts['Resources/Styles.xml']) === false && /Fish &amp; chips &lt;cheap&gt; "fresh"<\/Content><\/CharacterStyleRange>/.test(s2), { sb: sb, s2: s2 });
  var s8 = storyOf[placed['P8 folio'].attrs.ParentStory];
  check('5.3 page numbers: the first {{page}} is InDesign\'s auto page number (<?ACE 18?>), as the editor replaces only the first; numbered 01, 02…',
    /<Content>Page <\?ACE 18\?> of \{\{page\}\}<\/Content>/.test(s8) && /<PageNumberStyle type="enumeration">SingleLeadingZeros<\/PageNumberStyle>/.test(pk.parts['designmap.xml']) &&
    /<Section [^>]*PageNumberStart="1"/.test(pk.parts['designmap.xml']), s8);
  var stylesXml = pk.parts['Resources/Styles.xml'];
  var roleStyles = tags(stylesXml, 'ParagraphStyle').filter(function (s) { return !/\$ID\//.test(s.Self); });
  check('5.4 one paragraph style per type role, each with the single-line composer and no hyphenation',
    ['Display', 'Heading', 'Subheading', 'Body', 'Caption', 'Quote', 'Folio', 'Running head'].every(function (n) { return roleStyles.some(function (s) { return s.Name === n && s.Self === 'ParagraphStyle/' + n; }); }) &&
    roleStyles.every(function (s) { return s.Composer === 'HL Single' && s.Hyphenation === 'false' && s.KerningMethod === '$ID/Metrics'; }) &&
    /<RootCharacterStyleGroup /.test(stylesXml) && /<RootParagraphStyleGroup /.test(stylesXml) && /<RootObjectStyleGroup /.test(stylesXml), roleStyles.map(function (s) { return s.Name; }));
  var body = roleStyles.filter(function (s) { return s.Name === 'Body'; })[0];
  check('5.5 the Body style is the look most body frames have: Lexend Regular 10 pt, leading 14 pt, no tracking',
    body.FontStyle === 'Regular' && +body.PointSize === 10 && /<ParagraphStyle Self="ParagraphStyle\/Body"[^>]*><Properties><BasedOn type="string">\$ID\/\[No paragraph style\]<\/BasedOn><Leading type="unit">14<\/Leading><AppliedFont type="string">Lexend<\/AppliedFont>/.test(stylesXml) && +body.Tracking === 0, body);
  var s5 = storyOf[placed['P5 columns'].attrs.ParentStory], c5 = attrsOf((s5.match(/<CharacterStyleRange[^>]*>/) || [''])[0]), p5 = attrsOf((s5.match(/<ParagraphStyleRange[^>]*>/) || [''])[0]);
  check('5.6 a frame unlike its style: local overrides — Bold Italic, capitals, tracking = em × 1000, colour, justified, no ligatures; font and leading as Properties',
    c5.FontStyle === 'Bold Italic' && c5.Capitalization === 'AllCaps' && +c5.Tracking === 100 && /^Color\/c336699$/.test(c5.FillColor) && c5.Ligatures === 'false' && p5.Justification === 'LeftJustified' &&
    /<Properties><AppliedFont type="string">Playfair Display<\/AppliedFont><\/Properties>/.test(s5) && !/<Leading/.test(s5), [c5, p5]);
  var tf5 = (pk.parts[spreadNames[2]].match(/<TextFrame [^>]*Name="P5 columns"[\s\S]*?<\/TextFrame>/) || [''])[0];
  var pref5 = tags(tf5, 'TextFramePreference')[0] || {};
  check('5.7 text frame options: 2 columns, the gutter, the inset, centred, balanced columns, the first baseline where the editor draws it',
    +pref5.TextColumnCount === 2 && close(+pref5.TextColumnGutter, pt(6), 1e-5) && pref5.VerticalJustification === 'CenterAlign' && pref5.VerticalBalanceColumns === 'true' &&
    pref5.FirstBaselineOffset === 'FixedHeight' && close(+pref5.MinimumFirstBaselineOffset, pt(baselineInLineMm(ALL_ELS['P5 columns'].el.textStyle)), 1e-5) &&
    (tf5.match(/<ListItem type="unit">5\.669291<\/ListItem>/g) || []).length === 4 && close(+pref5.TextColumnFixedWidth, pt((160 - 4 - 6) / 2), 1e-5), pref5);
  var fontsXml = pk.parts['Resources/Fonts.xml'];
  var heading = roleStyles.filter(function (s) { return s.Name === 'Heading'; })[0];
  check('5.8 a role no frame uses: the design system\'s size, in a style the text already uses (no font InDesign would miss for nothing)',
    +heading.PointSize === 24 && heading.FontStyle === 'Bold' && !/Name="Playfair Display Regular"/.test(pk.parts['Resources/Fonts.xml']), heading);
  check('5.9 Fonts.xml: each family and the styles the text uses, with Google\'s PostScript names',
    /<FontFamily Self="[^"]+" Name="Playfair Display">/.test(fontsXml) && /FontFamily="Playfair Display" Name="Playfair Display Bold Italic" PostScriptName="\$ID\/PlayfairDisplay-BoldItalic"/.test(fontsXml) &&
    /Name="Lexend Regular"/.test(fontsXml) && tags(fontsXml, 'Font').every(function (f) { return f.FontType === 'OpenTypeTT' && f.Status === 'Installed'; }), fontsXml.slice(0, 600));

  /* =================================================================================================================
     6 photos and charts
     ================================================================================================================= */
  function imageOf(name) { return tags(JSON.stringify(placed[name].node).replace(/\\"/g, '"'), 'Image'); }
  async function linkPx(file) { return sharp(Buffer.from(await outer.file(file).async('uint8array'))).metadata(); }
  function imageCheck(name, pxW, pxH) {
    var it = placed[name], e = ALL_ELS[name].el, xml = pk.parts[spreadNames.filter(function (n) { return pk.parts[n].indexOf('Name="' + name + '"') !== -1; })[0]];
    var block = (xml.match(new RegExp('<Rectangle [^>]*Name="' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[\\s\\S]*?</Rectangle>')) || [''])[0];
    var img = tags(block, 'Image')[0], gb = tags(block, 'GraphicBounds')[0];
    if (!img || !gb) return 'no image in ' + name;
    var m = nums(img.ItemTransform), want = E.imagePlacement(e.widthMm, e.heightMm, pxW, pxH, e.image.fit, e.image.zoom, e.image.focalX, e.image.focalY);
    if (+gb.Right !== pxW || +gb.Bottom !== pxH || +gb.Left !== 0 || +gb.Top !== 0) return 'bounds ' + JSON.stringify(gb);
    if (!close(m[0] * pxW * MM, want.w, 1e-4) || !close(m[3] * pxH * MM, want.h, 1e-4) || !close(m[4] * MM, want.x, 1e-4) || !close(m[5] * MM, want.y, 1e-4) || m[1] !== 0 || m[2] !== 0) return 'placement ' + JSON.stringify([m, want]);
    if (img.ActualPpi !== '72 72') return 'ppi ' + img.ActualPpi;
    void it;
    return '';
  }
  var imgProbs = [['P6 spread back', 1200, 800], ['P8 spread alone', 1200, 800], ['P1 cover photo', 1200, 800], ['P2 photo turned', 600, 800], ['P3 spine photo', 1200, 800], ['P7 filtered', 1200, 800], ['P8 rounded', 1200, 800], ['P8 contain', 600, 800], ['P1 png', 400, 300]]
    .map(function (x) { return imageCheck(x[0], x[1], x[2]); }).filter(Boolean);
  check('6.1 every photo placed exactly as imagePlacement places it (cover, contain, zoom, focus, a photo across a spread, one cut to its page), its GraphicBounds its pixels at 72 ppi', imgProbs.length === 0, imgProbs);
  var p1file = links.filter(function (n) { return /coast-house-front-[0-9a-f]{6}\.jpg$/.test(n); })[0];
  var p1meta = await linkPx(p1file);
  check('6.2 a plain JPEG goes in as it is, only set to 72 ppi (the print copy, not re-encoded)', p1meta.density === 72 && p1meta.width === 1200 &&
    (await sharp(Buffer.from(await outer.file(p1file).async('uint8array'))).raw().toBuffer()).equals(r0));
  var p2file = links.filter(function (n) { return /p2-[0-9a-f]{6}\.jpg$/.test(n); })[0];
  var p2meta = p2file && await linkPx(p2file);
  check('6.3 a photo turned by EXIF: its pixels turned, upright, 600 × 800 at 72 ppi', p2meta && p2meta.width === 600 && p2meta.height === 800 && (p2meta.orientation || 1) === 1 && p2meta.density === 72, p2meta);
  var gfile = links.filter(function (n) { return /-filtered-/.test(n); })[0];
  var graw = await sharp(Buffer.from(await outer.file(gfile).async('uint8array'))).raw().toBuffer({ resolveWithObject: true });
  var grey = true;
  for (var gi = 0; gi < graw.data.length; gi += graw.info.channels * 97) if (graw.info.channels >= 3 && (graw.data[gi] !== graw.data[gi + 1] || graw.data[gi + 1] !== graw.data[gi + 2])) grey = false;
  check('6.4 a filtered photo: its own copy with the filter drawn in; README.txt says so', grey && /1 photo has its brightness, contrast, black-and-white or sepia filter drawn into its copy in Links/.test(res.readme), gfile);
  var pngFile = links.filter(function (n) { return /\.png$/.test(n); })[0];
  var pngBuf = Buffer.from(await outer.file(pngFile).async('uint8array'));
  check('6.5 a PNG keeps its transparency, with no pHYs (72 ppi to InDesign)', pngBuf.indexOf('pHYs') === -1 && (await sharp(pngBuf).metadata()).hasAlpha === true);
  var missingBlock = (pk.parts[spreadNames[3]].match(/<Rectangle [^>]*Name="P7 missing"[\s\S]*?<\/Rectangle>/) || [''])[0];
  var emptyBlock = (pk.parts[spreadNames[3]].match(/<Rectangle [^>]*Name="Portrait — drop a photo here"[\s\S]*?<\/Rectangle>/) || [''])[0];
  check('6.6 a photo that can\'t be loaded and an empty frame: empty graphic frames, named in README.txt',
    /ContentType="GraphicType"/.test(missingBlock) && !/<Image/.test(missingBlock) && /ContentType="GraphicType"/.test(emptyBlock) && !/<Image/.test(emptyBlock) &&
    /These photos couldn't be loaded, so their frames are empty: page 7 \(P7 missing: HTTP 404\)/.test(res.readme) && /Empty photo frames \(page 7\) are empty graphic frames/.test(res.readme), res.readme);
  var roundBlock = (pk.parts[spreadNames[4]].match(/<Rectangle [^>]*Name="P8 rounded"[^>]*>/) || [''])[0];
  check('6.7 rounded photo corners as live corners', /TopLeftCornerOption="RoundedCorner"/.test(roundBlock) && /BottomRightCornerRadius="17\.007874"/.test(roundBlock), roundBlock);
  var chartFile = links.filter(function (n) { return /\.pdf$/.test(n); })[0];
  var chartDoc = await PL.PDFDocument.load(await outer.file(chartFile).async('uint8array'));
  var cpage = chartDoc.getPage(0);
  var chartBlock = (pk.parts[spreadNames[1]].match(/<Rectangle [^>]*Name="P2 chart"[\s\S]*?<\/Rectangle>/) || [''])[0];
  check('6.8 a chart: a one-page PDF exactly its frame\'s size, placed at its frame\'s top-left at 100%, cropped to its trim',
    chartDoc.getPageCount() === 1 && close(cpage.getWidth(), pt(70), 0.01) && close(cpage.getHeight(), pt(28), 0.01) && /^Links\/chart-p02-/.test(chartFile) &&
    /<PDF [^>]*ItemTransform="1 0 0 1 0 0"/.test(chartBlock) && /<GraphicBounds Left="0" Top="0" Right="198\.425197" Bottom="79\.370079"\/>/.test(chartBlock) &&
    /<PDFAttribute PageNumber="1" PDFCrop="CropTrim" TransparentBackground="true"\/>/.test(chartBlock) && /Charts are placed as PDF files/.test(res.readme), chartBlock.slice(0, 500));

  /* =================================================================================================================
     7 shapes, groups, opacity, master pages
     ================================================================================================================= */
  var s5x = pk.parts[spreadNames[2]];
  check('7.1 shapes: an oval, a triangle (polygon), a rounded dashed box with its border inside, a dotted line across the middle',
    /<Oval [^>]*Name="P5 ellipse"[^>]*StrokeAlignment="InsideAlignment"/.test(s5x) && /<Polygon [^>]*Name="P5 triangle"/.test(s5x) &&
    /<Rectangle [^>]*Name="P5 dashed box"[^>]*StrokeWeight="2\.834646" StrokeAlignment="InsideAlignment" StrokeType="StrokeStyle\/\$ID\/Dashed" StrokeDashAndGap="8\.503937 8\.503937"/.test(s5x) &&
    /<GraphicLine [^>]*Name="P5 dotted line"[^>]*StrokeWeight="1\.700787"[^>]*StrokeType="StrokeStyle\/\$ID\/Canned Dotted"/.test(s5x));
  var boxBlock = (s5x.match(/<Rectangle [^>]*Name="P5 dashed box"[\s\S]*?<\/Rectangle>/) || [''])[0];
  check('7.2 opacity and a colour\'s own alpha: the frame 50%, its fill 40%', /<TransparencySetting><BlendingSetting Opacity="50"\/><\/TransparencySetting>/.test(boxBlock) &&
    /<FillTransparencySetting><BlendingSetting Opacity="40"\/><\/FillTransparencySetting>/.test(boxBlock), boxBlock);
  check('7.3 a hidden frame is kept hidden; a locked one locked', /<TextFrame [^>]*Locked="false" Visible="false" Name="P5 hidden"/.test(s5x) && /<Rectangle [^>]*Locked="true" Visible="true" Name="P5 locked"/.test(s5x));
  var groups7 = itemsOf(pk.parts[spreadNames[3]]).filter(function (i) { return i.tag === 'Group'; });
  check('7.4 groups: frames stacked together are one Group; a group split by another frame stays as separate frames',
    groups7.length === 1 && groups7[0].children.map(function (c) { return c.attrs.Name; }).join('|') === 'P7 group a|P7 group b' && placed['P7 split a'] && placed['P7 split b'], groups7.map(function (g) { return g.children.length; }));
  var order7 = itemsOf(pk.parts[spreadNames[3]]).map(function (i) { return i.tag === 'Group' ? 'group' : i.attrs.Name; });
  check('7.5 stacking order is item order, the page colour behind everything', order7.indexOf('Page colour') === 0 && order7.indexOf('P7 split a') < order7.indexOf('P7 between') && order7.indexOf('P7 between') < order7.indexOf('P7 split b') &&
    order7.indexOf('group') < order7.indexOf('P7 split a'), order7);
  var mNames = (pk.parts['designmap.xml'].match(/<idPkg:MasterSpread src="[^"]+"/g) || []).map(function (s) { return s.slice(25, -1); });
  var msA = tags(pk.parts[mNames[0]], 'MasterSpread')[0], msB = tags(pk.parts[mNames[1]], 'MasterSpread')[0];
  var mItems = itemsOf(pk.parts[mNames[0]]);
  check('7.6 master spreads: one per master, two pages, prefix and name ("A-Text page"), its frames on both pages, its paper colour behind them',
    msA.NamePrefix === 'A' && msA.BaseName === 'Text page' && msA.Name === 'A-Text page' && +msA.PageCount === 2 && msB.NamePrefix === 'B' && msB.BaseName === 'Picture page' &&
    mItems.filter(function (i) { return i.attrs.Name === 'M1 folio'; }).length === 2 && mItems.filter(function (i) { return i.attrs.Name === 'Page colour'; }).length === 2 &&
    itemsOf(pk.parts[mNames[1]]).filter(function (i) { return i.tag === 'Group'; }).length === 2, [msA, msB]);
  /* master items on each master page, back to mm from that page */
  var mWorst = 0;
  mItems.forEach(function (it, i) {
    var rec = ALL_ELS[it.attrs.Name];
    if (!rec || !rec.master) return;
    var e = rec.el, left = mItems.slice(0, i).filter(function (x) { return x.attrs.Name === it.attrs.Name; }).length === 0;
    var o = { x: left ? -W : 0, y: -H / 2 }, m = nums(it.attrs.ItemTransform), w = pt(e.widthMm), h = pt(e.heightMm);
    mWorst = Math.max(mWorst, Math.abs((m[0] * w / 2 + m[2] * h / 2 + m[4] - o.x) * MM - e.widthMm / 2 - e.xMm), Math.abs((m[1] * w / 2 + m[3] * h / 2 + m[5] - o.y) * MM - e.heightMm / 2 - e.yMm));
  });
  check('7.7 master items back to mm on the master\'s left and right pages within 0.01 mm', mWorst < 0.01, mWorst);
  function pageAttrs(name) { var out = null; pagesBySpread.forEach(function (ps) { ps.forEach(function (p) { if (p.Name === name) out = p; }); }); return out; }
  function onPage(spreadIdx, name) { return pk.parts[spreadNames[spreadIdx]].indexOf('Name="' + name + '"') !== -1; }
  var pg2 = pageAttrs('02'), pg3 = pageAttrs('03'), pg4 = pageAttrs('04'), pg5 = pageAttrs('05'), pg6 = pageAttrs('06');
  var aSelf = msA.Self, bSelf = msB.Self;
  var leftFolio = mItems.filter(function (i) { return i.attrs.Name === 'M1 folio'; })[0].attrs.Self, rightFolio = mItems.filter(function (i) { return i.attrs.Name === 'M1 folio'; })[1].attrs.Self;
  var rightHead = mItems.filter(function (i) { return i.attrs.Name === 'M1 head'; })[1].attrs.Self, rightBody = mItems.filter(function (i) { return i.attrs.Name === 'M1 body'; })[1].attrs.Self;
  function countOn(spreadIdx, name) { return pk.parts[spreadNames[spreadIdx]].split('Name="' + name + '"').length - 1; }
  /* spread 2: page 2 (all copies unchanged) and page 3 (its running head and folio on the page) */
  check('7.8 a page whose master copies are unchanged: master applied, nothing overridden, none of the copies on the page',
    pg2.AppliedMaster === aSelf && pg2.OverrideList === '' && countOn(1, 'M1 folio') === 1 && countOn(1, 'M1 head') === 1 && countOn(1, 'M1 body') === 1 && countOn(1, 'M1 rule') === 0 &&
    placed['M1 folio'] === undefined, pg2);
  check('7.9 a changed copy (the running head) is on the page and its master item overridden; a copy over a page frame of its own (the folio), or over a photo across the spread (the body, over the band from page 2), stays on the page: InDesign draws master items under them',
    pg3.AppliedMaster === aSelf && pg3.OverrideList.split(' ').sort().join(' ') === [rightHead, rightFolio, rightBody].sort().join(' ') && countOn(1, 'M1 head') === 1 &&
    countOn(1, 'P2 spread band') === 1, [pg3.OverrideList, rightHead, rightFolio, rightBody]);
  var bItems = itemsOf(pk.parts[mNames[1]]), leftPhoto = bItems.filter(function (i) { return i.attrs.Name === 'M2 photo'; })[0].attrs.Self;
  check('7.10 a master group unchanged comes from the master whole; the master photo replaced is overridden', pg4.AppliedMaster === bSelf && pg4.OverrideList === leftPhoto &&
    !onPage(2, 'M2 tint a') && onPage(2, 'M2 photo'), pg4);
  check('7.11 a page detached from its master has none', pg5.AppliedMaster === 'n' && pg5.OverrideList === '');
  var leftBg = mItems.filter(function (i) { return i.attrs.Name === 'Page colour'; })[0].attrs.Self;
  check('7.12 a page on white paper while its master is cream: the master\'s paper overridden, nothing drawn in its place, the copies still from the master',
    pg6.AppliedMaster === aSelf && pg6.OverrideList === leftBg && !/Name="Page colour"/.test(pk.parts[spreadNames[3]].split('<Page ')[1] || '') && !onPage(3, 'M1 folio'), pg6);
  var bg7 = (pk.parts[spreadNames[3]].match(/<Rectangle [^>]*Name="Page colour"[^>]*>/g) || []);
  check('7.13 a page\'s own paper colour: a locked rectangle over the page and its outer bleed, at the back', bg7.length === 1 && /Locked="true"/.test(bg7[0]) && /FillColor="Color\/cEEEEEE"/.test(bg7[0]) &&
    nums(attrsOf(bg7[0]).ItemTransform).join(' ') === '1 0 0 1 0 ' + E.num(-H / 2 - pt(3)).replace(/^/, ''), bg7);

  /* =================================================================================================================
     8 README.txt and the swatches
     ================================================================================================================= */
  var readme = res.readme;
  var seven = ["Fonts that aren't installed:", 'Type may reflow:', 'Photo filters:', 'Charts are placed as PDF files', 'The document is RGB', 'Relink to Folder'];
  check('8.1 README.txt: what is inside, how to open it, the fonts, and the warnings (fonts, reflow, filters, charts, RGB, relink)',
    /^QA Coast House: InDesign package\r\nMade with ETB2B EventSphere Books on 1 December 2026, for Adobe InDesign 2024 or newer\./.test(readme) && seven.every(function (s) { return readme.indexOf(s) !== -1; }) &&
    /single-line composer|Single-line Composer and hyphenation off/.test(readme) && /- Playfair Display: Bold, Bold Italic\r\n/.test(readme) && /- Lexend: Regular/.test(readme), readme);
  check('8.2 …and when they apply: text that doesn\'t fit, lower-case type, a chart set in Helvetica', /Text that doesn't fit its frame in the editor \(page 6\) is overset in InDesign too/.test(readme) &&
    /Lower-case and first-capital type styles aren't kept \(page 6\)/.test(readme) && /is set in Helvetica in its PDF, because its font couldn't be embedded/.test(readme), readme);
  var big = E.readmeWarnings({ bookName: 'x', idmlName: 'x.idml', coverName: null, madeOn: NOW, pages: 1, spreads: 1, masters: 0, photos: 0, photoFiles: 0, charts: 0, fonts: [], fontFiles: null, filteredPhotos: 0, droppedFilters: [],
    overflowPages: [], spinePages: [], spreadAlonePages: [], caseStylePages: [], emptyPhotoPages: [], failedPhotos: [], failedCharts: [], chartNotes: [], sizeBytes: 1.6 * 1024 * 1024 * 1024 });
  check('8.3 a very large package (above about 1.5 GB) is said', big.some(function (w) { return /^This package is very large \(1\.60 GB\)\. .*about 1\.5 GB/.test(w); }) && !/very large/.test(readme), big);
  var words = readme + big.join(' ') + res.warnings.join(' ');
  check('8.4 never a bare "ET"; the warnings start in sentence case', !/\bET\b/.test(words) && res.warnings.every(function (w) { return /^[A-Z][a-z'-]+( [a-z0-9'-]+| \(| InDesign| ETB2B| [A-Z][a-z]+ panel)/.test(w) || /^[A-Z]/.test(w) && !/^[A-Z][a-z]+ [A-Z][a-z]+ [A-Z]/.test(w); }), res.warnings);
  var graphic = pk.parts['Resources/Graphic.xml'];
  check('8.5 swatches: Black, Paper, Registration and None, the design system\'s colours by role, every colour used; RGB process', /Self="Color\/Black"/.test(graphic) && /Self="Color\/Paper"/.test(graphic) &&
    /Self="Color\/Registration"/.test(graphic) && /Self="Swatch\/None"/.test(graphic) && /Self="Color\/cC6A26B" Model="Process" Space="RGB" ColorValue="198 162 107"[^>]*Name="Accent"/.test(graphic) &&
    /Name="Page"/.test(graphic) && /Name="Palette 1"/.test(graphic) && /Self="Color\/cEEEEEE"[^>]*Name="R=238 G=238 B=238"/.test(graphic));
  var prefs = pk.parts['Resources/Preferences.xml'], dpref = tags(prefs, 'DocumentPreference')[0], mpref = tags(prefs, 'MarginPreference')[0], vpref = tags(prefs, 'ViewPreference')[0];
  check('8.6 preferences: the page size in points, facing pages, the bleed; margins inside/outside; mm in the rulers',
    close(+dpref.PageWidth, W, 1e-5) && close(+dpref.PageHeight, H, 1e-5) && dpref.FacingPages === 'true' && close(+dpref.DocumentBleedTopOffset, pt(3), 1e-5) && dpref.PageBinding === 'LeftToRight' &&
    close(+mpref.Left, pt(20), 1e-5) && close(+mpref.Right, pt(14), 1e-5) && +mpref.ColumnCount === 2 && vpref.HorizontalMeasurementUnits === 'Millimeters' && vpref.VerticalMeasurementUnits === 'Millimeters', [dpref, mpref]);

  /* =================================================================================================================
     9 read back by our own IDML reader
     ================================================================================================================= */
  var back = await parseIdml(Buffer.from(pk.bytes), 'QA Coast House.idml');
  check('9.1 api-books parseIdml reads it: size, facing pages, columns, margins, pages, spreads, fonts and colours',
    back.widthMm === 200 && back.heightMm === 250 && back.facingPages === true && back.columns === 2 && back.columnGapMm === 5 && back.pageCount === 8 && back.spreadCount === 5 &&
    JSON.stringify(back.margins) === JSON.stringify({ top: 15, bottom: 18, inner: 20, outer: 14 }) && back.detectedFonts.indexOf('Playfair Display') !== -1 && back.detectedFonts.indexOf('Lexend') !== -1 &&
    back.detectedColors.indexOf('#C6A26B') !== -1, back);
  var f = new Blob([pk.bytes]); f.name = 'QA Coast House.idml';
  var slim = await E.slimIdml(f);
  var back2 = await parseIdml(Buffer.from(await slim.arrayBuffer()), 'QA Coast House.idml');
  var slimZip = await readZip(Buffer.from(await slim.arrayBuffer()));
  check('9.2 …and after slimIdml (what parseIdmlFile sends for a large file), the same', JSON.stringify(Object.assign({}, back2, { archiveEntries: 0 })) === JSON.stringify(Object.assign({}, back, { archiveEntries: 0 })) &&
    Object.keys(slimZip.files).length === Object.keys(pk.zip.files).length, back2);

  /* =================================================================================================================
     the cover (A): Name-cover.idml
     ================================================================================================================= */
  /* the writer on its own: a made-up wrap */
  var S = 14.2, wrapW = 2 * 200 + S;
  var coverIn = { widthMm: wrapW, heightMm: 250, bleedMm: 3, spineMm: S, notes: { binding: null, glue: [] },
    outside: { backgroundColor: '#1F2E82', guidesMm: [200, 200 + S, 194, 200 + S + 6], elements: [text('Cover title', [200 + S + 20, 40, 160, 30], 'THE COAST HOUSE', { fontFamily: 'Playfair Display', fontWeight: 700, fontSizePt: 28 }), text('Spine title', [200 + 2, 20, 210, 10], 'The Coast House', {}, { rotation: 90 }), photo('Wrap photo', [-3, -3, wrapW + 6, 256], '/qa/p1.jpg')] },
    inside: { backgroundColor: null, guidesMm: [200, 200 + S], elements: [text('Inside note', [20, 20, 100, 20], 'Inside the front cover')] } };
  var linkOf = { photo: function () { return { file: 'Links/wrap.jpg', widthPx: 1200, heightPx: 800 }; }, chart: function () { return null; } };
  var cv = E.buildCoverIdml(B, coverIn, linkOf, { now: NOW, title: 'QA Coast House-cover.idml' });
  var cpk = await readIdml(await E.idmlZip(cv.parts, NOW));
  var cprobs = packageProblems(cpk, ['Links/wrap.jpg']);
  check('C.1 the cover writer: a whole, valid package', cprobs.length === 0, cprobs);

  /* a real cover: a book with a front cover, an inside front cover and a back cover, moved onto the cover format */
  function coverBook(extraPrint) {
    var pages = [
      { id: 'cv_front', orderIndex: 0, label: 'Front', role: 'front_cover', backgroundColor: '#1F2E82', elements: [
        text('C front title', [20, 40, 160, 30], 'THE COAST HOUSE', { fontFamily: 'Playfair Display', fontWeight: 700, fontSizePt: 28, color: '#FFFFFF' }),
        photo('C front photo', [20, 90, 160, 120], '/qa/p1.jpg'),
        shape('C front turned', [60, 220, 80, 12], { fill: '#C6A26B' }, { rotation: 12 }),
        el('pageNumber', 'C front folio', [90, 238, 20, 6], { text: '{{page}}', textStyle: style({ fontSizePt: 8 }), textRole: 'folio' })
      ] },
      { id: 'cv_inside_front', orderIndex: 1, label: 'Inside front', role: 'inside_front_cover', backgroundColor: '#F4F1EA', elements: [
        text('C inside note', [20, 20, 120, 20], 'Printed in India on FSC paper.'),
        shape('C inside glue band', [190, 100, 9, 40], { fill: '#336699' })
      ] }
    ];
    for (var i = 2; i < 10; i++) pages.push({ id: 'cv_p' + i, orderIndex: i, label: String(i), role: 'editorial_text', backgroundColor: '#FAF7F0', elements: [text('C inner ' + i, [20, 20, 160, 20], 'Inner page ' + i)] });
    pages.push({ id: 'cv_back', orderIndex: 10, label: 'Back', role: 'back_cover', backgroundColor: '#1F2E82', elements: [text('C back blurb', [20, 60, 160, 40], 'A house on the coast, and the people who built it.', { color: '#FFFFFF' })] });
    var bk = book(pages, { id: 'qa_idml_cover', name: 'QA Cover Book' });
    bk.printSettings = Object.assign({}, bk.printSettings, extraPrint || {});
    return E.migrateBook(bk);
  }
  var CB = coverBook();
  var cin = E.coverInputOf(CB);
  var g = E.coverGeometryOf(CB), spine = E.spineOf(CB);
  check('C.2 a book with a cover: its wrap as it prints, (2W + S) × H, the spine as it is now, the inside cover as page 2',
    !!CB.cover && !!cin && close(cin.widthMm, 400 + spine, 1e-9) && close(cin.spineMm, spine, 1e-9) && cin.heightMm === 250 && !!cin.inside && CB.pages.every(function (pg) { return !/cover/.test(pg.role); }), cin && [cin.widthMm, spine]);
  var cres = await E.exportIdmlPackage(CB, { includeFonts: false });
  var couter = await readZip(Buffer.from(await cres.blob.arrayBuffer()));
  var centries = Object.keys(couter.files);
  check('C.3 the package holds Name.idml (the inner pages only) and Name-cover.idml', centries[0] === 'QA Cover Book.idml' && centries[1] === 'QA Cover Book-cover.idml', centries);
  var ipk = await readIdml(await couter.file('QA Cover Book.idml').async('uint8array'));
  var iback = await parseIdml(Buffer.from(ipk.bytes), 'QA Cover Book.idml');
  check('C.4 …the inner file has the book\'s pages and nothing of the cover', iback.pageCount === CB.pages.length && !/C front title|C back blurb|C inside note/.test(Object.keys(ipk.parts).map(function (n) { return ipk.parts[n]; }).join('')) &&
    packageProblems(ipk, centries.filter(function (n) { return /^Links\//.test(n); })).length === 0, [iback.pageCount, CB.pages.length]);
  var kpk = await readIdml(await couter.file('QA Cover Book-cover.idml').async('uint8array'));
  var kprobs = packageProblems(kpk, centries.filter(function (n) { return /^Links\//.test(n); }));
  check('C.5 the cover file: a whole, valid package', kprobs.length === 0, kprobs);
  var kSpreads = (kpk.parts['designmap.xml'].match(/<idPkg:Spread src="[^"]+"/g) || []).map(function (x) { return x.slice(19, -1); });
  var kPages = kSpreads.map(function (n) { return tags(kpk.parts[n], 'Page')[0]; });
  var kdp = tags(kpk.parts['Resources/Preferences.xml'], 'DocumentPreference')[0];
  check('C.6 page sizes: both pages (2W + S) × H, the document\'s size too, the bleed all round',
    kPages.length === 2 && kPages.every(function (pg) { return close(nums(pg.GeometricBounds)[3], pt(400 + spine), 1e-5) && close(nums(pg.GeometricBounds)[2], H, 1e-5); }) &&
    close(+kdp.PageWidth, pt(400 + spine), 1e-5) && close(+kdp.DocumentBleedTopOffset, pt(3), 1e-5) && +kdp.PagesPerDocument === 2 &&
    close(nums(kPages[0].ItemTransform)[4], 0) && close(nums(kPages[1].ItemTransform)[4], -pt(400 + spine), 1e-5), kPages);
  var g1 = tags(kpk.parts[kSpreads[0]], 'Guide').map(function (x) { return +x.Location; }), g2 = tags(kpk.parts[kSpreads[1]], 'Guide').map(function (x) { return +x.Location; });
  check('C.7 guides: the outside wrap at both folds and both hinge scores; the inside at the folds and the glue area\'s edges',
    g1.length === 4 && [g.folds[0], g.folds[1], g.hinges[0], g.hinges[1]].every(function (x, i) { return close(g1[i], pt(x), 1e-5); }) &&
    g2.length === 4 && [g.folds[0], g.folds[1], g.glue.x, g.glue.x + g.glue.w].every(function (x, i) { return close(g2[i], pt(x), 1e-5); }) &&
    tags(kpk.parts[kSpreads[0]], 'Guide').every(function (x) { return x.Orientation === 'Vertical'; }), [g1, g2]);
  /* every frame back to where it prints (drawnPage), within 0.01 mm */
  function coverWorst(bookObj, pk2) {
    var sps = (pk2.parts['designmap.xml'].match(/<idPkg:Spread src="[^"]+"/g) || []).map(function (x) { return x.slice(19, -1); });
    var wrapW2 = E.coverGeometryOf(bookObj).widthMm, gi = E.coverGeometryOf(bookObj).inside;
    var want = {};
    E.drawnPage(bookObj, { pageId: bookObj.cover.outside.id }).frames.forEach(function (f) { want[f.el.name] = { el: f.el, dx: f.dxMm, page: 0 }; });
    if (bookObj.cover.insideFront) E.drawnPage(bookObj, { pageId: bookObj.cover.insideFront.id }).frames.forEach(function (f) { want[f.el.name] = { el: f.el, dx: f.dxMm + gi.insideFront.x, page: 1 }; });
    var worst = 0, n = 0, missing = [];
    sps.forEach(function (sn, pi) {
      var o = { x: pi === 0 ? 0 : -pt(wrapW2), y: -H / 2 };
      itemsOf(pk2.parts[sn]).forEach(function (it) {
        var w0 = want[it.attrs.Name];
        if (!w0) return;
        var e = w0.el, m = nums(it.attrs.ItemTransform), w = pt(e.widthMm), h = pt(e.heightMm);
        worst = Math.max(worst, Math.abs((m[0] * w / 2 + m[2] * h / 2 + m[4] - o.x) * MM - e.widthMm / 2 - (e.xMm + w0.dx)), Math.abs((m[1] * w / 2 + m[3] * h / 2 + m[5] - o.y) * MM - e.heightMm / 2 - e.yMm),
          Math.abs(Math.atan2(m[1], m[0]) * 180 / Math.PI - (e.rotation || 0)), pi !== w0.page ? 99 : 0);
        n++;
      });
    });
    Object.keys(want).forEach(function (k) { if (want[k].el.type !== 'pageNumber' && pk2.names.every(function (nm) { return (pk2.parts[nm] || '').indexOf('Name="' + k + '"') === -1; })) missing.push(k); });
    return { worst: worst, n: n, missing: missing };
  }
  var cw1 = coverWorst(CB, kpk);
  check('C.8 every cover frame back to where it prints (drawnPage) within 0.01 mm: the front panel, a turned frame, the back panel, the inside front cover at its place on the inside wrap',
    cw1.worst < 0.01 && cw1.n >= 6 && cw1.missing.length === 0, cw1);
  var front = CB.cover.outside.elements.filter(function (e) { return e.name === 'C front title'; })[0];
  var CB2 = Object.assign({}, CB, { printSettings: Object.assign({}, CB.printSettings, { paperCaliperMm: CB.printSettings.paperCaliperMm * 4 }) });
  var drawn2 = E.drawnPage(CB2, { pageId: CB2.cover.outside.id }).frames.filter(function (f) { return f.el.name === 'C front title'; })[0].el;
  var cres2 = await E.exportIdmlPackage(CB2, { includeFonts: false });
  var kpk2 = await readIdml(await (await readZip(Buffer.from(await cres2.blob.arrayBuffer()))).file('QA Cover Book-cover.idml').async('uint8array'));
  var cw2 = coverWorst(CB2, kpk2);
  check('C.9 …after the spine changes (more paper): the front panel moves with it, read as it prints and never from the stored positions',
    E.spineOf(CB2) > spine + 1 && Math.abs(drawn2.xMm - front.xMm) > 1 && cw2.worst < 0.01 && cw2.n >= 6 && packageProblems(kpk2, null).length === 0 &&
    close(+tags(kpk2.parts['Resources/Preferences.xml'], 'DocumentPreference')[0].PageWidth, pt(400 + E.spineOf(CB2)), 1e-5), { cw2: cw2, spine2: E.spineOf(CB2), drawn: drawn2.xMm, stored: front.xMm });
  var kAll = kpk.names.map(function (n) { return kpk.parts[n]; }).join('');
  var kInside = itemsOf(kpk.parts[kSpreads[1]]).map(function (i) { return i.attrs.Name; });
  check('C.10 no page numbers on the cover (a page number frame there draws nothing); the inside front cover\'s colour to its fold, the inside back left empty',
    !/<\?ACE 18\?>/.test(kAll) && !/C front folio/.test(kAll) && kInside[0] === 'Inside front cover colour' && kInside.indexOf('Inside back cover colour') === -1 &&
    (function () { var it = itemsOf(kpk.parts[kSpreads[1]])[0], m = nums(it.attrs.ItemTransform), a = anchorsOf(it.node); return close((m[4] + pt(400 + spine)) * MM, -3, 1e-6) && close(Math.max.apply(null, a.map(function (q) { return q[0]; })) * MM, 203, 1e-6); })(), kInside);
  check('C.11 README.txt: a line on the cover file, and what sits in the glue area', /- QA Cover Book-cover\.idml: the cover\. Page 1 is the outside wrap \(back, spine \d+\.\d mm and front\) with guides at the folds and the hinge scores; page 2 is the inside of the cover\./.test(cres.readme) &&
    /In the cover's glue area: the inside front cover's background colour runs into the glue area/.test(cres.readme) && /In the cover's glue area: "C inside glue band" on the inside front cover reaches into the glue area/.test(cres.readme) && !/binding is set to/.test(cres.readme), cres.readme);
  var CB3 = coverBook({ bindingType: 'wire_o' });
  var cres3 = await E.exportIdmlPackage(CB3, { includeFonts: false });
  check('C.12 …and a warning when the binding is not perfect binding (the cover is a softcover wrap)', /The cover is a softcover wrap, made for perfect binding, but this book's binding is set to Concealed Wire-O \/ Swiss Bound: check with your printer before you use QA Cover Book-cover\.idml\./.test(cres3.readme), cres3.readme);
  var CBnull = Object.assign({}, CB, { cover: null });
  var cresN = await E.exportIdmlPackage(CBnull, { includeFonts: false });
  var nEntries = Object.keys((await readZip(Buffer.from(await cresN.blob.arrayBuffer()))).files);
  check('C.13 no cover file when the book has no cover (cover null), nor for a book from before the cover (cover undefined)',
    E.coverInputOf(CBnull) === null && nEntries.every(function (n) { return !/-cover\.idml$/.test(n); }) && !/cover\.idml/.test(cresN.readme) && E.coverInputOf(B) === null, nEntries);

  /* =================================================================================================================
     a real template book
     ================================================================================================================= */
  var T = E.createProjectFromBookTemplate('tpl_premium_luxury_lifestyle');
  var samples = path.join(ROOT, 'books', 'samples');
  fs.readdirSync(samples).forEach(function (n) { var b = fs.readFileSync(path.join(samples, n)); PHOTOS['/books/samples/' + n] = { mime: 'image/jpeg', width: 0, height: 0, buf: b }; });
  for (var k in PHOTOS) if (/^\/books\//.test(k)) { var md = await sharp(PHOTOS[k].buf).metadata(); PHOTOS[k].width = md.width; PHOTOS[k].height = md.height; }
  var tres = await E.exportIdmlPackage(T, { includeFonts: false });
  var touter = await readZip(Buffer.from(await tres.blob.arrayBuffer()));
  var tentries = Object.keys(touter.files);
  var tpk = await readIdml(await touter.file(E.idmlFileName(T.name)).async('uint8array'));
  var tprobs = packageProblems(tpk, tentries.filter(function (n) { return /^Links\//.test(n); }));
  var tback = await parseIdml(Buffer.from(tpk.bytes), E.idmlFileName(T.name));
  check('T.1 a real template book (Luxury Lifestyle): a valid package every reference of which resolves, read back by parseIdml',
    tprobs.length === 0 && tback.pageCount === T.pages.length && tback.widthMm === T.dimensions.widthMm && tback.heightMm === T.dimensions.heightMm, { tprobs: tprobs.slice(0, 10), tback: tback });
  var tTexts = 0, tWrong = [];
  T.pages.forEach(function (pg) { pg.elements.forEach(function (e) { if (['text', 'header', 'footer', 'pageNumber'].indexOf(e.type) !== -1 && e.textStyle) tTexts++; }); });
  var tStories = tpk.names.filter(function (n) { return /^Stories\//.test(n); }).map(function (n) { return E.plainOfStoryXml(tpk.parts[n]); });
  T.pages.forEach(function (pg) { pg.elements.forEach(function (e) { if (['text', 'header', 'footer'].indexOf(e.type) !== -1 && e.textStyle && String(e.text || '').trim() && tStories.indexOf(expectedText(e)) === -1) tWrong.push(e.name); }); });
  check('T.2 …every page frame\'s words are in a story, the same', tTexts > 20 && tWrong.length === 0, tWrong);
  /* a weight a family doesn't have is written as the face the browser draws (QA, 1 Dec 2026: the luxury headings ask
     DM Serif Display, which has Regular only, for 500 and 600; InDesign showed them as missing fonts) */
  var tFonts = tpk.parts['Resources/Fonts.xml'] || '';
  var dmStyles = (tFonts.match(/FontFamily="DM Serif Display" Name="[^"]*"[^>]*FontStyleName="([^"]+)"/g) || []).map(function (m) { return /FontStyleName="([^"]+)"/.exec(m)[1]; });
  var askedHeavy = T.pages.some(function (pg) { return pg.elements.some(function (e) { return e.textStyle && e.textStyle.fontFamily === 'DM Serif Display' && Number(e.textStyle.fontWeight) > 400; }); });
  check('T.3 …a weight the family lacks is the face it has: DM Serif Display only as Regular (or Italic), never Medium or SemiBold',
    askedHeavy && dmStyles.length > 0 && dmStyles.every(function (st) { return st === 'Regular' || st === 'Italic'; }) && !/DMSerifDisplay-(Medium|SemiBold)/.test(tFonts), { askedHeavy: askedHeavy, dmStyles: dmStyles });
  var probes = FONT_ASKS.filter(function (u) { return /[?&]weight=1&/.test(u); });
  check('T.4 …each family\'s weights are asked once per export (weight 1, which no family has)', probes.length > 0 && probes.every(function (u) { return /italic=0$/.test(u); }), probes.slice(0, 6));
  check('T.5 the face a browser picks (CSS font matching): 500 from [400] is 400; 600 from [400, 700] is 700; 300 from [400, 700] is 400; 450 from [400, 500, 700] is 500; 500 from [300, 700] is 300',
    E.nearestWeight(500, [400]) === 400 && E.nearestWeight(600, [400, 700]) === 700 && E.nearestWeight(300, [400, 700]) === 400 &&
    E.nearestWeight(450, [400, 500, 700]) === 500 && E.nearestWeight(500, [300, 700]) === 300 && E.nearestWeight(700, [700]) === 700 && E.nearestWeight(800, [100, 400]) === 400);
  if (process.env.IDML_SAMPLE_DIR) {
    fs.mkdirSync(process.env.IDML_SAMPLE_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.IDML_SAMPLE_DIR, tres.fileName), Buffer.from(await tres.blob.arrayBuffer()));
  }

  /* =================================================================================================================
     10 the export screen
     ================================================================================================================= */
  var issue = function (sev, id) { return { id: id, severity: sev, category: 'missing_image', title: 't', detail: 'd', suggestion: 's' }; };
  var g = E.exportGate([issue('error', 'e1'), issue('error', 'e2'), issue('warning', 'w1')], 'idml', false);
  check('10.1 the IDML rule: never stopped (no tick either); the problems a print PDF would stop on are a note that points to README.txt',
    g.canExport && !g.blocked && !g.needsTick && g.buttonLabel === 'Export InDesign package (.zip)' &&
    g.note === '2 problems would stop a print-ready PDF. The InDesign package keeps the pages as they are now, and its README.txt lists what to check.' &&
    E.exportGate([], 'idml', false).note === '', g);
  var MODAL = fs.readFileSync(path.join(APP, 'src', 'components', 'ExportPreflightModal.tsx'), 'utf8');
  var PANEL = fs.readFileSync(path.join(APP, 'src', 'components', 'IdmlExportPanel.tsx'), 'utf8');
  check('10.2 the export dialog: one choice "InDesign package (IDML)" before Backup; its panel; the dialog can\'t close while it runs',
    /\{ id: 'idml', title: 'InDesign package \(IDML\)', detail: '[^']+' \},\n\s*\{ id: 'backup'/.test(MODAL) && /\{kind === 'idml' && <IdmlExportPanel project=\{project\} gate=\{gate\} onBusyChange=\{setPackageBusy\} \/>\}/.test(MODAL) &&
    /const busy = run\.phase === 'running' \|\| run\.phase === 'working' \|\| packageBusy;/.test(MODAL));
  check('10.3 the panel: the gate\'s button, fonts on by default, the size and the large-package note, progress with Cancel, the summary and README warnings, Download again',
    /<span>\{gate\.buttonLabel\}<\/span>/.test(PANEL) && /useState\(true\)/.test(PANEL) && /estimateIdmlPackageBytes\(project, includeFonts\)/.test(PANEL) && /estimate > LARGE_PACKAGE_BYTES/.test(PANEL) &&
    /role="progressbar"/.test(PANEL) && />\s*Cancel\s*</.test(PANEL) && /Your InDesign package is ready/.test(PANEL) && /run\.result\.warnings\.map/.test(PANEL) && /Download again/.test(PANEL) &&
    /Export cancelled\. Nothing was downloaded\./.test(PANEL) && /abortRef\.current\?\.abort\(\)/.test(PANEL));
  var small = PANEL.match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/g) || [];
  check('10.4 the panel\'s words are 11 px or more and never a bare "ET"', small.length === 0 && !/\bET\b/.test(PANEL.replace(/\/\*[\s\S]*?\*\//g, '')), small);

  /* =================================================================================================================
     11 RelaxNG (optional)
     ================================================================================================================= */
  var rng = relaxNg(pk);
  if (rng === null) process.stdout.write('books-idml: RelaxNG skipped (set IDML_SCHEMA to InDesign\'s generated schema folder, with jing on the PATH)\n');
  else if (typeof rng === 'string') process.stdout.write('books-idml: RelaxNG skipped: ' + rng + '\n');
  else check('11.1 every part valid against Adobe\'s schema', rng.length === 0, rng);

  process.stdout.write('books-idml: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (err) { process.stderr.write('FAIL crashed — ' + (err && err.stack || err) + '\n'); process.exit(1); });
