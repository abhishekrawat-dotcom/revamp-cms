// node functions/lib/books-spread.test.js — Books batch 2, B: one photo across a spread (docs/bookstudio/BATCH2-PLAN.md;
// the design team's "image overlap in spread", which the owner confirmed means one photo running across both pages).
// The editor's own engines are bundled in memory with its esbuild (nothing is written to books/) and run here:
//   1 the model: a spread frame on the left page, its copy on the right page (drawnPage: a ghost W to the left, held by
//     the left page), what is a spread and what is not, and the copy's layer on the right page;
//   2 the edits: "Span the spread" on and off (a right page's frame moves to the left page, where it is drawn now), a
//     frame dragged across the spine, layout suggestions never moving a spread frame;
//   3 the PDF: each page's half and its bleed at the gutter, read back from the PDF's own pixels; the plain split at 0,
//     the crossover pulling each half away from the spine, the overlap past the bleed, a two-page sheet, review mode;
//   4 the luxury templates: one spread frame (kit.ts SPREAD_IMG) shows every point of both pages with the same photo
//     pixel the two halves showed (to a tenth of a pixel), the whole spread covered;
//   5 rights (book-rules.js): spanning and the geometry are the design; the photo and its crop stay content;
//   6 snapping: the spine, the spread's far edge, and the spread frame's edges on the right page;
//   7 Design Check: an ordinary frame crossing the spine, a spread frame with no facing page (page 1, the last page
//     alone) or on a right page, and "Make one spread photo", which joins two halves keeping exactly the visible pixels;
//     the pre-export check's spread warnings;
//   8 the editor's wiring: the bleed shown and veiled (never at the spine; Preview to the trim), one selection layer
//     for the spread, the cross-spine drag and draw, View › Show bleed, the frame menu and Properties toggles, the
//     crossover row, whole-pixel spread images; plain words, no bare "ET".
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var sharp = require('sharp');
var RULES = require('./book-rules');
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var json = function (v) { return JSON.stringify(v); };
var clone = function (v) { return JSON.parse(JSON.stringify(v)); };

/* ---------- the editor's engines, bundled in memory ---------- */
var X = (function () {
  var entry = [
    "export * from './engines/pageFaces';",
    "export * from './engines/spreadFrames';",
    "export { buildSnapContext, snapMove } from './engines/snap';",
    "export { checkDesign, groupFindings } from './engines/designCheck';",
    "export { runPreflightCheck } from './engines/preflightEngine';",
    "export { applySuggestion } from './engines/layoutSuggest';",
    "export { exportBookPdf, setPdfEnvironment, defaultPdfOptions } from './engines/pdfEngine';",
    "export { imagePlacement, fitPlacement } from './engines/pdf/images';",
    "export { PREMIUM_PHOTOS } from './data/templates/kit';",
    "export { PREMIUM_BOOK_TEMPLATES } from './data/premiumTemplates';",
    "export { createProjectFromBookTemplate } from './data/sampleProject';",
    "export { BUILTIN_BOOK_TEMPLATES } from './data/bookTemplates';",
    "export { PDFDocument, PDFName, PDFRef, PDFArray, decodePDFRawStream } from 'pdf-lib';",
    "export { setMeasure, estimateMeasure } from './engines/textMeasure';"
  ].join('\n');
  var out = esbuild.buildSync({ stdin: { contents: entry, resolveDir: path.join(APP, 'src'), loader: 'ts', sourcefile: 'spread-entry.ts' }, bundle: true, write: false,
    format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
  var file = path.join(APP, 'src', 'spread-entry.js');
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(APP);
  m._compile(out.outputFiles[0].text, file);
  m.exports.setMeasure(m.exports.estimateMeasure);
  return m.exports;
})();

/* ---------- a test book: 150 × 200 mm pages, 3 mm bleed ---------- */
var W = 150, H = 200, B = 3;
var BASE = X.createProjectFromBookTemplate(X.BUILTIN_BOOK_TEMPLATES[0].id);
function dims(w, h) {
  return { widthMm: w || W, heightMm: h || H, bleedMm: B, orientation: 'portrait', rotation: 0, margins: { top: 15, bottom: 15, inner: 15, outer: 12 }, gutterMm: 5,
    safeAreaMm: 6, columns: 2, columnGapMm: 5, baselineGridMm: 4, spreadMode: 'facing', presetName: 'Test' };
}
function pg(id, els, extra) { return Object.assign({ id: id, orderIndex: 0, label: id, role: 'editorial_text', backgroundColor: '#FFFFFF', elements: els || [] }, extra || {}); }
var PHOTO = { url: '/test/stripe.png', w: 1200, h: 600 };
function photo(id, box, extra, img) {
  return Object.assign({ id: id, name: 'Photo ' + id, type: 'image', xMm: box[0], yMm: box[1], widthMm: box[2], heightMm: box[3], rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    image: Object.assign({ src: PHOTO.url, alt: 'A test photo', fit: 'cover', zoom: 1, focalX: 50, focalY: 50, naturalWidth: PHOTO.w, naturalHeight: PHOTO.h }, img || {}) }, extra || {});
}
function shape(id, box, extra) {
  return Object.assign({ id: id, name: 'Shape ' + id, type: 'shape', xMm: box[0], yMm: box[1], widthMm: box[2], heightMm: box[3], rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    shape: { shapeKind: 'rectangle', fill: '#336699', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } }, extra || {});
}
function text(id, box, extra) {
  return Object.assign({ id: id, name: 'Text ' + id, type: 'text', xMm: box[0], yMm: box[1], widthMm: box[2], heightMm: box[3], rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    text: 'Words', textStyle: clone(BASE.pages.map(function (p) { return p.elements.filter(function (e) { return e.type === 'text' && e.textStyle; })[0]; }).filter(Boolean)[0].textStyle) }, extra || {});
}
function book(pages, print) {
  return Object.assign({}, BASE, { id: 'spread_test', pages: pages.map(function (p, i) { return Object.assign({}, p, { orderIndex: i }); }), dimensions: dims(), masterPages: [],
    printSettings: Object.assign({}, BASE.printSettings, print || {}) });
}
/* a photo across the spread of pages 2–3 (index 1 left, 2 right), full bleed */
var SPREAD = photo('sp', [-B, -B, 2 * W + 2 * B, H + 2 * B], { spread: true, name: 'Spread photo' });
function spreadBook(extraLeft, extraRight, print) {
  return book([pg('p1'), pg('p2', [SPREAD].concat(extraLeft || [])), pg('p3', extraRight || []), pg('p4'), pg('p5')], print);
}
/* where a frame's whole photo lies on the page it is drawn on (mm), and the photo pixel at a point of that page */
function placed(el, dx) {
  var im = el.image, r = X.imagePlacement(el.widthMm, el.heightMm, im.naturalWidth, im.naturalHeight, im.fit, im.zoom, im.focalX, im.focalY);
  return { x: el.xMm + (dx || 0) + r.x, y: el.yMm + r.y, w: r.w, h: r.h, iw: im.naturalWidth, ih: im.naturalHeight };
}
function pixelAt(p, x, y) { return { u: ((x - p.x) / p.w) * p.iw, v: ((y - p.y) / p.h) * p.ih }; }

/* ---------- 1 the model: the copy on the right page ---------- */
(function () {
  var b = spreadBook([shape('l1', [20, 20, 30, 30], { zIndex: 2 })], [text('r1', [20, 150, 100, 20], { zIndex: 1 }), shape('r2', [20, 20, 30, 30], { zIndex: 2 })]);
  var d2 = X.drawnPage(b, X.pageRef('p2')), d3 = X.drawnPage(b, X.pageRef('p3'));
  var own2 = d2.frames.filter(function (f) { return f.el.id === 'sp'; })[0];
  var ghost = d3.frames.filter(function (f) { return f.el.id === 'sp'; })[0];
  check('1.1 a spread frame is held by its left page and drawn there as its own (not moved)', !!own2 && own2.el === b.pages[1].elements[0] && own2.ownerPageId === 'p2' && own2.dxMm === 0 && own2.ghost === false && d2.side === 'left');
  check('1.2 the right page draws it too: a ghost held by the left page, W to the left (x − W), after its own frames',
    !!ghost && ghost.ownerPageId === 'p2' && ghost.dxMm === -W && ghost.ghost === true && d3.frames.indexOf(ghost) === d3.frames.length - 1 && d3.frames.length === 3 && d3.side === 'right',
    ghost && [ghost.ownerPageId, ghost.dxMm, ghost.ghost]);
  check('1.3 …the same frame (or a copy that differs only in its layer), so its place on the spread is one: x on the left page = x − W + W on the right',
    !!ghost && json(Object.assign({}, ghost.el, { zIndex: 0 })) === json(Object.assign({}, SPREAD, { zIndex: 0 })) && ghost.el.xMm + ghost.dxMm + W === own2.el.xMm);
  check('1.4 drawn again: the same list (a memoised drawer is not drawn again for nothing)', X.drawnPage(b, X.pageRef('p3')).frames === d3.frames && X.drawnPage(b, X.pageRef('p2')).frames === d2.frames);
  check('1.5 only the facing page gets it: page 1 (alone), page 4 (the next spread\'s left) and page 5 draw their own frames only',
    ['p1', 'p4', 'p5'].every(function (id) { var d = X.drawnPage(b, X.pageRef(id)); return d.frames.every(function (f) { return !f.ghost; }); }));
  check('1.6 the spread a page is on: pages 2–3 (left, right), page 1 and a last page alone have none', (function () {
    var s2 = X.spreadOf(b, 'p2'), s3 = X.spreadOf(b, 'p3'), s5 = X.spreadOf(Object.assign({}, b, { pages: b.pages.slice(0, 4) }), 'p4');
    return s2 && s3 && s2.left.id === 'p2' && s2.right.id === 'p3' && s3.left.id === 'p2' && s2.leftW === W && s2.bleedMm === B && X.spreadOf(b, 'p1') === null && s5 === null &&
      X.spreadSideOf(b, 'p2') === 'left' && X.spreadSideOf(b, 'p3') === 'right' && X.spreadSideOf(b, 'p1') === null;
  })());
  /* what does not span: a text frame marked spread, a cover facing it, a page of another height */
  var tb = book([pg('p1'), pg('p2', [text('t', [10, 10, 2 * W - 20, 20], { spread: true })]), pg('p3')]);
  var cov = book([pg('p1'), pg('p2', [SPREAD]), pg('p3', [], { role: 'back_cover' })]);
  var tall = book([pg('p1'), pg('p2', [SPREAD]), pg('p3', [], { dimensionsOverride: dims(W, H + 20) })]);
  check('1.7 only photos, shapes and lines span: a text frame marked so is not copied; a cover is printed alone; a facing page of another height is no spread',
    X.drawnPage(tb, X.pageRef('p3')).frames.length === 0 && X.spreadOf(cov, 'p2') === null && X.drawnPage(cov, X.pageRef('p3')).frames.length === 0 &&
    X.spreadOf(tall, 'p2') === null && X.drawnPage(tall, X.pageRef('p3')).frames.length === 0 && json(X.SPREAD_FRAME_TYPES) === '["image","shape","line"]' &&
    X.canSpan({ type: 'line' }) && !X.canSpan({ type: 'text' }) && !X.canSpan({ type: 'infographic' }));
  /* its layer on the right page: counted from the nearer end of its own page's stack */
  var zOn = function (bk) { var f = X.drawnPage(bk, X.pageRef('p3')).frames; var order = f.slice().sort(function (a, c) { return a.el.zIndex - c.el.zIndex; }).map(function (x) { return x.el.id; }); return order; };
  var right = [text('cap', [20, 150, 100, 20], { zIndex: 1 }), shape('box', [20, 20, 30, 30], { zIndex: 2 }), shape('dot', [60, 20, 10, 10], { zIndex: 3 })];
  var atBack = book([pg('p1'), pg('p2', [Object.assign({}, SPREAD, { zIndex: 1 }), shape('a', [5, 5, 5, 5], { zIndex: 2 }), shape('b2', [5, 15, 5, 5], { zIndex: 3 })]), pg('p3', right)]);
  var atFront = book([pg('p1'), pg('p2', [shape('a', [5, 5, 5, 5], { zIndex: 1 }), shape('b2', [5, 15, 5, 5], { zIndex: 2 }), Object.assign({}, SPREAD, { zIndex: 3 })]), pg('p3', right)]);
  var oneUp = book([pg('p1'), pg('p2', [shape('a', [5, 5, 5, 5], { zIndex: 1 }), Object.assign({}, SPREAD, { zIndex: 2 }), shape('b2', [5, 15, 5, 5], { zIndex: 3 }), shape('c', [5, 25, 5, 5], { zIndex: 4 })]), pg('p3', right)]);
  var alone = book([pg('p1'), pg('p2', [SPREAD]), pg('p3', right)]);
  check('1.8 its layer on the right page: at the back of its own page → at the back (under the right page\'s words); at the front → at the front; one up from the back → one up; alone → at the back',
    json(zOn(atBack)) === '["sp","cap","box","dot"]' && json(zOn(atFront)) === '["cap","box","dot","sp"]' && json(zOn(oneUp)) === '["cap","sp","box","dot"]' && json(zOn(alone)) === '["sp","cap","box","dot"]',
    [zOn(atBack), zOn(atFront), zOn(oneUp), zOn(alone)]);
  check('1.9 …the copy differs from its frame only in its layer, and is the frame itself where the layer is the same', (function () {
    var g = X.drawnPage(atBack, X.pageRef('p3')).frames.filter(function (f) { return f.ghost; })[0];
    var gEmpty = X.drawnPage(book([pg('p1'), pg('p2', [SPREAD]), pg('p3')]), X.pageRef('p3')).frames[0];
    return g.el !== atBack.pages[1].elements[0] && g.el.zIndex === 0 && json(Object.assign({}, g.el, { zIndex: 1 })) === json(atBack.pages[1].elements[0]) && gEmpty.el === SPREAD;
  })());
  /* the reading order counts the cover's faces (coverWrap.ts): an inner page keeps its side */
  check('1.10 a book with no cover: page 2 is left, page 3 right (the PDF\'s own pairing)', X.drawnPage(b, X.pageRef('p2')).side === 'left' && X.drawnPage(b, X.pageRef('p3')).side === 'right');
})();

/* ---------- 2 the edits ---------- */
(function () {
  var onLeft = book([pg('p1'), pg('p2', [photo('a', [20, 20, 100, 60]), shape('s', [10, 10, 5, 5], { zIndex: 2 })]), pg('p3', [shape('r', [5, 5, 5, 5], { zIndex: 1 })])]);
  var on = X.setSpread(onLeft, 'p2', 'a', true);
  check('2.1 "Span the spread" on a left page: the frame spans, where it is (the same page, the same place)', on && on.pageId === 'p2' && on.book.pages[1].elements[0].spread === true &&
    on.book.pages[1].elements[0].xMm === 20 && X.drawnPage(on.book, X.pageRef('p3')).frames.some(function (f) { return f.el.id === 'a' && f.ghost; }) && onLeft.pages[1].elements[0].spread === undefined);
  var off = X.setSpread(on.book, 'p2', 'a', false);
  check('2.2 …off: it no longer spans and stays where it is (no `spread` key left); already so: the same book', off && !('spread' in off.book.pages[1].elements[0]) && off.book.pages[1].elements[0].xMm === 20 &&
    X.setSpread(on.book, 'p2', 'a', true).book === on.book && X.setSpread(onLeft, 'p2', 'a', false).book === onLeft);
  var grouped = book([pg('p1'), pg('p2', [shape('l', [5, 5, 5, 5], { zIndex: 1 })]), pg('p3', [photo('a', [-40, 30, 100, 60], { zIndex: 1, groupId: 'g1', masterElementId: 'm1', overriddenFromMaster: false }), shape('r', [5, 5, 5, 5], { zIndex: 2, groupId: 'g1' }), shape('q', [5, 25, 5, 5], { zIndex: 3 })])]);
  var moved = X.setSpread(grouped, 'p3', 'a', true);
  var ma = moved && moved.book.pages[1].elements.filter(function (e) { return e.id === 'a'; })[0];
  var ghostA = moved && X.drawnPage(moved.book, X.pageRef('p3')).frames.filter(function (f) { return f.el.id === 'a'; })[0];
  check('2.3 on a right page: it moves to the left page where it is drawn now (x + W), spans, and the right page draws it in the same place; the selection follows it (its page)',
    !!ma && moved.pageId === 'p2' && ma.xMm === -40 + W && ma.spread === true && !moved.book.pages[2].elements.some(function (e) { return e.id === 'a'; }) &&
    !!ghostA && ghostA.el.xMm + ghostA.dxMm === -40, ma && [ma.xMm, moved.pageId]);
  check('2.4 …at the back of the left page (it was at the back of its own), its master link let go, its group of one dropped on both pages',
    ma.zIndex < 1 && !('masterElementId' in ma) && !('groupId' in ma) && !('groupId' in moved.book.pages[2].elements.filter(function (e) { return e.id === 'r'; })[0]));
  check('2.5 nothing to do: page 1 (no facing page), a text frame, a frame the page does not have',
    X.setSpread(book([pg('p1', [photo('a', [0, 0, 50, 50])]), pg('p2'), pg('p3')]), 'p1', 'a', true) === null &&
    X.setSpread(book([pg('p1'), pg('p2', [text('t', [0, 0, 50, 50])]), pg('p3')]), 'p2', 't', true) === null && X.setSpread(onLeft, 'p2', 'nope', true) === null);
  /* a frame dragged across the spine */
  var dragged = book([pg('p1'), pg('p2', [shape('a', [130, 20, 40, 20], { zIndex: 1, groupId: 'g', masterElementId: 'm' }), shape('b', [130, 50, 40, 20], { zIndex: 2, groupId: 'g' }), shape('c', [5, 5, 5, 5], { zIndex: 3 })]), pg('p3', [shape('r', [5, 5, 5, 5], { zIndex: 7 })])]);
  var across = X.moveFramesToPage(dragged, 'p2', 'p3', ['a', 'b'], -W);
  var a3 = across.pages[2].elements.filter(function (e) { return e.id === 'a'; })[0], b3 = across.pages[2].elements.filter(function (e) { return e.id === 'b'; })[0];
  check('2.6 frames dragged across the spine go to the facing page in the same place on the spread (x − W), in front of its frames, in their order; a whole group stays a group',
    !!a3 && !!b3 && a3.xMm === -20 && b3.xMm === -20 && a3.zIndex === 8 && b3.zIndex === 9 && a3.groupId === 'g' && b3.groupId === 'g' && !('masterElementId' in a3) &&
    across.pages[1].elements.length === 1 && X.moveFramesToPage(dragged, 'p2', 'p2', ['a'], 0) === dragged, [a3, b3]);
  var back = X.moveFramesToPage(across, 'p3', 'p2', ['a', 'b'], W);
  check('2.7 …and back again: the same places on the left page', back.pages[1].elements.filter(function (e) { return e.id === 'a'; })[0].xMm === 130);
  /* layout suggestions never move a frame across the spread */
  var lay = X.applySuggestion(on.book, 'p2', { frames: [{ id: 'a', xMm: 30, yMm: 30, widthMm: 100, heightMm: 60 }] });
  check('2.8 a layout suggestion never moves a frame across the spread (it belongs to the spread, not the page\'s layout)',
    lay.problems.some(function (p) { return /runs across the spread, and this layout moves it/.test(p); }) && lay.project.pages[1].elements[0].xMm === 20, lay.problems);
})();

/* ---------- 3 the PDF: each page's half, read back from the PDF ---------- */
var PIPE = { renders: [] };
var STRIPE = null; // the test photo: every column's number in its red and green, so a pixel says where it came from
function pdfEnv() {
  return {
    fonts: { browserFaces: function () { return []; }, get: function () { return Promise.resolve({ status: 404, json: { code: 'font-family', error: 'none' } }); } },
    images: {
      open: function (url) {
        if (url !== PHOTO.url) return Promise.reject(new Error('no photo ' + url));
        return Promise.resolve({ width: PHOTO.w, height: PHOTO.h, mime: 'image/png', passThrough: null, handle: { url: url } });
      },
      render: function (img, crop, outW, outH, filter) {
        PIPE.renders.push({ crop: crop, outW: outW, outH: outH, filter: filter });
        var s = sharp(STRIPE, { raw: { width: PHOTO.w, height: PHOTO.h, channels: 3 } }).extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h });
        if (outW !== crop.w || outH !== crop.h) s = s.resize(outW, outH, { fit: 'fill' });
        return s.png().toBuffer().then(function (b) { return { bytes: new Uint8Array(b), format: 'png' }; });
      },
      close: function () {},
      rasterizeSvg: function () { return Promise.reject(new Error('no')); },
    },
    prepareFonts: function () { return Promise.resolve(); },
    now: function () { return new Date('2026-12-01T10:00:00Z'); },
  };
}
/* every photo a PDF page draws: where (sheet mm, from the CTM) and which photo columns (decoded from its pixels) */
function imagesOf(doc, pageIndex) {
  var page = doc.getPages()[pageIndex];
  var k = null, Hpt = page.getHeight();
  var c = page.node.get(X.PDFName.of('Contents'));
  var look = function (v) { return v instanceof X.PDFRef ? doc.context.lookup(v) : v; };
  var streams = look(c) instanceof X.PDFArray ? look(c).asArray() : [c];
  var ops = streams.map(function (s) { return Buffer.from(X.decodePDFRawStream(look(s)).decode()).toString('latin1'); }).join('\n');
  var xobj = page.node.Resources().lookup(X.PDFName.of('XObject'));
  var tokens = ops.replace(/\(([^()\\]|\\.)*\)/g, ' ').split(/\s+/).filter(Boolean);
  var ctm = [1, 0, 0, 1, 0, 0], stack = [], nums = [], out = [], clips = [], lastRe = null;
  var mul = function (m, n) { return [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]]; };
  /* points to sheet mm with the sheet's own scale (its first cm, as the PDF writes it, to 4 decimals) */
  var toMm = function (x, y) { return { x: x / k, y: (Hpt - y) / k }; };
  tokens.forEach(function (t) {
    if (/^-?[\d.]+$/.test(t)) { nums.push(Number(t)); return; }
    if (t === 'q') stack.push(ctm.slice());
    else if (t === 'Q') ctm = stack.pop();
    else if (t === 'cm') { if (k === null) k = nums[nums.length - 6]; ctm = mul(nums.slice(-6), ctm); }
    else if (t === 're') { var r = nums.slice(-4); var p0 = [r[0], r[1]], p1 = [r[0] + r[2], r[1] + r[3]];
      var a = toMm(p0[0] * ctm[0] + p0[1] * ctm[2] + ctm[4], p0[0] * ctm[1] + p0[1] * ctm[3] + ctm[5]), b = toMm(p1[0] * ctm[0] + p1[1] * ctm[2] + ctm[4], p1[0] * ctm[1] + p1[1] * ctm[3] + ctm[5]);
      lastRe = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }; }
    else if (t === 'W' && lastRe) clips.push(lastRe);
    else if (/^\/Im/.test(t)) nums.push(t);
    else if (t === 'Do') {
      var name = nums[nums.length - 1];
      var ref = xobj.get(X.PDFName.of(String(name).slice(1)));
      var st = doc.context.lookup(ref);
      var w = st.dict.get(X.PDFName.of('Width')).asNumber(), h = st.dict.get(X.PDFName.of('Height')).asNumber();
      var px = X.decodePDFRawStream(st).decode();
      var col = function (i) { return px[i * 3] + 256 * px[i * 3 + 1]; };
      var l = toMm(ctm[4], ctm[5]), r2 = toMm(ctm[0] + ctm[4], ctm[1] + ctm[5]);
      out.push({ x0: l.x, x1: r2.x, w: w, h: h, first: col(0), last: col(w - 1), cols: function (i) { return col(i); } });
    }
    if (!/^-?[\d.]+$/.test(t) && !/^\/Im/.test(t)) nums = [];
  });
  return { images: out, clips: clips, ops: ops };
}
/* the photo column (a fraction: where in that pixel) a drawn image shows at sheet x */
function columnAt(im, x) { return im.first + ((x - im.x0) / (im.x1 - im.x0)) * im.w; }

var PDFCHECKS = (async function () {
  var raw = Buffer.alloc(PHOTO.w * PHOTO.h * 3);
  for (var yy = 0; yy < PHOTO.h; yy++) for (var xx = 0; xx < PHOTO.w; xx++) { var o = (yy * PHOTO.w + xx) * 3; raw[o] = xx & 255; raw[o + 1] = xx >> 8; raw[o + 2] = yy & 255; }
  STRIPE = raw;
  X.setPdfEnvironment(pdfEnv());
  var mmPerPx = placed(SPREAD).w / PHOTO.w;
  async function pdf(bk, opts) {
    PIPE.renders = [];
    var o = Object.assign(X.defaultPdfOptions(bk, 'print'), { marks: { crop: false, bleed: false, registration: false, slug: false }, pages: { from: 2, to: 3 } }, opts || {});
    var r = await X.exportBookPdf(bk, o);
    return X.PDFDocument.load(new Uint8Array(await r.blob.arrayBuffer()));
  }
  /* single pages: the trim starts B mm into the sheet (print mode, no marks) */
  var plain = await pdf(spreadBook());
  var L = imagesOf(plain, 0).images[0], R = imagesOf(plain, 1).images[0];
  check('3.1 a print PDF of single pages: page 2 and page 3 each draw the photo once (its own half)', !!L && !!R && imagesOf(plain, 0).images.length === 1 && imagesOf(plain, 1).images.length === 1);
  check('3.2 each half carries its bleed at the gutter: page 2\'s half runs from its outer bleed to 3 mm past the spine, page 3\'s from 3 mm before the spine to its outer bleed',
    L.x0 <= 0.01 && L.x1 >= B + W + B - 0.01 && R.x0 <= 0.01 && R.x1 >= B + W + B - 0.01, [L.x0, L.x1, R.x0, R.x1]);
  var spineL = columnAt(L, B + W), spineR = columnAt(R, B);
  check('3.3 crossover 0, the plain split: the photo column at the spine is the same on both pages (one picture, no gap, nothing twice)', Math.abs(spineL - spineR) < 1e-3, [spineL, spineR]);
  check('3.4 …and each half shows the photo where the editor places it (the spread frame\'s own placement, mm → pixel)',
    Math.abs(spineL - pixelAt(placed(SPREAD), W, 0).u) < 0.02 && Math.abs(columnAt(L, B) - pixelAt(placed(SPREAD), 0, 0).u) < 0.02 && Math.abs(columnAt(R, B + W) - pixelAt(placed(SPREAD), 2 * W, 0).u) < 0.02,
    [spineL, pixelAt(placed(SPREAD), W, 0).u]);
  var colOf = function (x) { return pixelAt(placed(SPREAD), x, 0).u; };
  check('3.5 each page embeds only the photo that shows on it (whole pixels): page 2 from its outer bleed to its spine bleed, page 3 from its spine bleed to its outer bleed',
    L.first === Math.floor(colOf(-B)) && L.last === Math.ceil(colOf(W + B)) - 1 && R.first === Math.floor(colOf(W - B)) && R.last === Math.ceil(colOf(2 * W + B)) - 1,
    [L.first, L.last, R.first, R.last, colOf(-B), colOf(W + B), colOf(W - B), colOf(2 * W + B)]);

  var creep = await pdf(spreadBook(null, null, { crossoverMm: 3 }));
  var L3 = imagesOf(creep, 0).images[0], R3 = imagesOf(creep, 1).images[0];
  var c3L = columnAt(L3, B + W), c3R = columnAt(R3, B);
  check('3.6 crossover 3 mm: each half pulled 3 mm away from the spine: page 2 shows at its spine what lay 3 mm past it, page 3 what lay 3 mm before it',
    Math.abs(c3L - pixelAt(placed(SPREAD), W + 3, 0).u) < 0.02 && Math.abs(c3R - pixelAt(placed(SPREAD), W - 3, 0).u) < 0.02 && Math.abs((c3L - c3R) * mmPerPx - 6) < 0.01, [c3L, c3R, (c3L - c3R) * mmPerPx]);
  check('3.7 …the whole half moves, not just the spine (the outer edge too), and the frame and its bleed stay where they are',
    Math.abs(columnAt(L3, B + 40) - pixelAt(placed(SPREAD), 43, 0).u) < 0.02 && Math.abs(columnAt(R3, B + 100) - pixelAt(placed(SPREAD), W + 97, 0).u) < 0.02 &&
    L3.x0 <= 0.01 && L3.x1 >= B + W + B - 0.01 && R3.x0 <= 0.01);
  var opts0 = X.defaultPdfOptions(spreadBook(null, null, { crossoverMm: 3, spreadOverlapMm: 2 }), 'print'), rev = X.defaultPdfOptions(spreadBook(null, null, { crossoverMm: 3 }), 'review');
  check('3.8 the crossover and overlap come from the print settings (0 when not set), for a print PDF only', opts0.crossoverMm === 3 && opts0.spreadOverlapMm === 2 && rev.crossoverMm === 0 &&
    X.defaultPdfOptions(spreadBook(), 'print').crossoverMm === 0 && X.defaultPdfOptions(spreadBook(), 'print').spreadOverlapMm === 0);
  var review = await pdf(spreadBook(null, null, { crossoverMm: 3 }), { mode: 'review' });
  var LR = imagesOf(review, 0).images[0], RR = imagesOf(review, 1).images[0];
  check('3.9 a review PDF (the trim only) is the plain split whatever the crossover: the halves meet at the spine, the same column', Math.abs(columnAt(LR, W) - columnAt(RR, 0)) < 1e-3 &&
    LR.x1 >= W - 0.01 && LR.x1 <= W + 1 && RR.x0 >= -1 && RR.x0 <= 0.01, [columnAt(LR, W), columnAt(RR, 0), LR.x1, RR.x0]);

  /* the overlap past the bleed, an ordinary frame kept to the bleed */
  var lap = await pdf(spreadBook([shape('box', [W - 20, 50, 40, 20], { zIndex: 5 })], null, { spreadOverlapMm: 6 }), { marks: { crop: true, bleed: false, registration: false, slug: false } });
  var lapPage = imagesOf(lap, 0), LO = lapPage.images[0], m = B + 12;
  var clipXs = lapPage.clips.map(function (c) { return [Math.round((c.x0 - m) * 100) / 100, Math.round((c.x1 - m) * 100) / 100]; });
  check('3.10 overlap 6 mm (more than the 3 mm bleed), a page printed on its own: the spread photo runs 6 mm past the spine; the page\'s other frames still stop at its bleed',
    LO.x1 - m >= W + 6 - 0.01 && clipXs.some(function (c) { return c[0] === -B && c[1] === W + 6; }) && clipXs.some(function (c) { return c[0] === -B && c[1] === W + B; }), { x1: LO.x1 - m, clips: clipXs.slice(0, 8) });

  /* a two-page sheet (spreads) */
  var sheet = await pdf(spreadBook(), { spreads: true });
  var both = imagesOf(sheet, 0).images;
  check('3.11 a two-page sheet: one sheet for pages 2–3, the photo drawn by each page up to the spine (no bleed between them), meeting there on the same column',
    sheet.getPages().length === 1 && both.length === 2 && Math.abs(both[0].x1 - (B + W)) < 0.6 && Math.abs(both[1].x0 - (B + W)) < 0.6 && Math.abs(columnAt(both[0], B + W) - columnAt(both[1], B + W)) < 1e-3,
    both.map(function (i) { return [i.x0, i.x1]; }));
  var sheet3 = await pdf(spreadBook(null, null, { crossoverMm: 3 }), { spreads: true });
  var both3 = imagesOf(sheet3, 0).images;
  check('3.12 …with a crossover the two halves still each pull away from the spine on the sheet (6 mm of the photo shown twice there, for the glue)',
    both3.length === 2 && Math.abs((columnAt(both3[0], B + W) - columnAt(both3[1], B + W)) * mmPerPx - 6) < 0.01);
  /* the right page's own frames over the photo (its layer there) */
  var capOver = await pdf(spreadBook(null, [shape('cap', [20, 150, 100, 20], { zIndex: 1 })]));
  var ops3 = imagesOf(capOver, 1).ops;
  check('3.13 on the right page the photo (at the back of its own page) is drawn under the right page\'s own frames', ops3.indexOf('Do') < ops3.lastIndexOf(' re') && ops3.indexOf('Do') > 0);
  /* a spread frame on page 1 prints on page 1 only, cut at its bleed */
  var lone = await pdf(book([pg('p1', [SPREAD]), pg('p2'), pg('p3')]), { pages: { from: 1, to: 2 } });
  check('3.14 a spread frame with no facing page prints on its own page only, cut at its edge and bleed', imagesOf(lone, 0).images.length === 1 && imagesOf(lone, 1).images.length === 0 &&
    imagesOf(lone, 0).images[0].x1 <= B + W + B + 0.6);
})();

/* ---------- 4 the luxury templates: the same pixels as the two halves they replace ---------- */
/* The halves as luxury.ts made them before batch 2 (spreadHalves, eee7e19), pinned here: each page's frame covered its page
   and bleed, the right half's crop one page width (in the photo's scale) right of the left half's. */
function oldHalves(W0, H0, B0, p, o) {
  var fw = W0 + 2 * B0, fh = H0 + 2 * B0, s = Math.max(fw / p.widthPx, fh / p.heightPx), dw = p.widthPx * s, slack = dw - fw;
  var zoom = Math.max(o.zoom, Math.ceil((W0 / slack) * 100) / 100), shift = W0 / zoom;
  var ox = Math.min(slack - shift, Math.max(0, (dw * o.centre) / 100 - fw / 2 - shift / 2));
  var fx = function (v) { return Math.min(100, Math.max(0, Math.round((v / slack) * 10000) / 100)); };
  var half = function (f) { return { xMm: -B0, yMm: -B0, widthMm: fw, heightMm: fh, image: { fit: 'cover', zoom: zoom, focalX: f, focalY: o.fy, naturalWidth: p.widthPx, naturalHeight: p.heightPx } }; };
  return [half(fx(ox)), half(fx(ox + shift))];
}
var LUXURY = [
  ['tpl_premium_luxury_lifestyle', 'alpine', { zoom: 1, centre: 50, fy: 50 }],
  ['tpl_premium_corporate_coffee_table', 'alpine', { zoom: 1, centre: 50, fy: 52 }],
  ['tpl_premium_brand_anniversary', 'alpine', { zoom: 1, centre: 50, fy: 52 }],
  ['tpl_premium_fashion_photography', 'pavilion', { zoom: 1.3, centre: 56, fy: 50 }],
];
var luxuryHalves = {};
LUXURY.forEach(function (row) {
  var tpl = X.PREMIUM_BOOK_TEMPLATES.filter(function (t) { return t.id === row[0]; })[0];
  var pages = tpl.buildPages(), d = tpl.dimensions, W0 = d.widthMm, H0 = d.heightMm, B0 = d.bleedMm, p = X.PREMIUM_PHOTOS[row[1]];
  var li = pages.findIndex(function (pp) { return pp.elements.some(function (e) { return e.spread === true; }); });
  var sp = li >= 0 ? pages[li].elements.filter(function (e) { return e.spread === true; })[0] : null;
  var bk = { pages: pages, dimensions: d };
  var ghost = sp ? X.drawnPage(bk, X.pageRef(pages[li + 1].id)).frames.filter(function (f) { return f.ghost && f.el.id === sp.id; })[0] : null;
  var olds = oldHalves(W0, H0, B0, p, row[2]);
  luxuryHalves[row[0]] = olds;
  var worst = [0, 0], outside = 0, n = 0, identical = 0;
  if (sp && ghost) {
    var nowL = placed(sp), nowR = placed(ghost.el, ghost.dxMm), wasL = placed(olds[0]), wasR = placed(olds[1]);
    for (var x = -B0; x <= W0 + B0 + 1e-9; x += 0.5) for (var y = -B0; y <= H0 + B0 + 1e-9; y += 0.5) {
      [[nowL, wasL, 0], [nowR, wasR, 1]].forEach(function (q) {
        var a = pixelAt(q[0], x, y), b = pixelAt(q[1], x, y);
        worst[q[2]] = Math.max(worst[q[2]], Math.abs(a.u - b.u), Math.abs(a.v - b.v));
        if (Math.floor(a.u) === Math.floor(b.u) && Math.floor(a.v) === Math.floor(b.v)) identical++;
        if (a.u < -1e-6 || a.v < -1e-6 || a.u > p.widthPx + 1e-6 || a.v > p.heightPx + 1e-6) outside++;
        n++;
      });
    }
  }
  check('4.' + (LUXURY.indexOf(row) + 1) + ' ' + tpl.name + ': one spread frame on page ' + (li + 1) + ' (' + (sp && sp.image.fit) + '); every point of both pages and their bleed shows the photo pixel the two halves showed, to a tenth of a pixel (' +
    Math.round((identical / Math.max(1, n)) * 1000) / 10 + '% of ' + n + ' points the very same pixel), the photo covering it all',
    !!sp && !!ghost && li % 2 === 1 && ghost.dxMm === -W0 && worst[0] < 0.1 && worst[1] < 0.1 && outside === 0 && n > 1000, { worst: worst, outside: outside, fit: sp && sp.image.fit });
});
check('4.5 the luxury templates use the kit\'s SPREAD_IMG (luxury.ts keeps no halves helper of its own)', /export function SPREAD_IMG\(/.test(src('data/templates/kit.ts')) &&
  (src('data/templates/luxury.ts').match(/SPREAD_IMG\('photo', 'Spread photograph', W, H, B, /g) || []).length === 4 && !/spreadHalves|spreadL|spreadR/.test(src('data/templates/luxury.ts')));
check('4.6 …and their books have no spread finding in Design Check or the pre-export check', LUXURY.every(function (row) {
  var b = X.createProjectFromBookTemplate(row[0]);
  return X.checkDesign(b).filter(function (f) { return f.kind === 'spread'; }).length === 0 && X.runPreflightCheck(b).filter(function (i) { return /pf_spread_/.test(i.id); }).length === 0;
}));

/* ---------- 5 rights ---------- */
(function () {
  var b = spreadBook();
  var content = clone(b);
  Object.assign(content.pages[1].elements[0].image, { src: '/other.jpg', assetId: 'as_x', alt: 'Another', naturalWidth: 2000, naturalHeight: 1000, zoom: 1.4, focalX: 30, focalY: 60, fit: 'contain' });
  check('5.1 a Content editor may replace a spread photo and its crop (on either page: the change goes to the left page that holds it)', RULES.designChanges(b, content).length === 0, RULES.designChanges(b, content));
  var off = X.setSpread(b, 'p2', 'sp', false).book;
  var why = RULES.designChanges(b, off);
  check('5.2 spanning is the design: turning it off (or on) is refused for a Content editor, named plainly', why.length === 1 && /span across the spread changed/.test(why[0]), why);
  var movedRight = X.setSpread(book([pg('p1'), pg('p2'), pg('p3', [photo('a', [-30, 10, 100, 50])])]), 'p3', 'a', true);
  check('5.3 …so is moving a frame to the left page to span, and the spread frame\'s position and size',
    RULES.designChanges(book([pg('p1'), pg('p2'), pg('p3', [photo('a', [-30, 10, 100, 50])])]), movedRight.book).length === 2 &&
    /position, size/.test(RULES.designChanges(b, X.mapPage(b, 'p2', function (p) { return Object.assign({}, p, { elements: [Object.assign({}, p.elements[0], { xMm: 0, widthMm: 100 })] }); }))[0]));
  var APPX = src('App.tsx'), MENU = src('components/FrameContextMenu.tsx'), RIGHT = src('components/RightPropertiesPanel.tsx');
  var geo = RIGHT.slice(RIGHT.indexOf('{canDesign && (\n      <div className="space-y-2 pt-2 border-t border-white/[0.08]">'), RIGHT.indexOf('{/* TEXT PROPERTIES */}'));
  check('5.4 the editor never offers it to a Content editor: told plainly (requireDesigner), the menu item switched off, the Properties toggle only in the Designer\'s geometry',
    /const handleSetSpread = \(pageId: string, elementId: string, on: boolean\) => \{\n\s*if \(!requireDesigner\('Spanning the spread is part of the design: a Designer sets it\.'\)\) return;/.test(APPX) &&
    /disabled: !canDesign \|\| \(!spread\.on && !spread\.available\)/.test(MENU) && /Span the spread/.test(geo) && /onToggleSpread\?\.\(e\.target\.checked\)/.test(geo));
})();

/* ---------- 6 snapping ---------- */
(function () {
  var b = spreadBook([shape('l', [20, 20, 30, 30], { zIndex: 2 })], [shape('r', [60, 60, 30, 30])]);
  var Ls = X.spreadSnapLines(b, 'p2'), Rs = X.spreadSnapLines(b, 'p3');
  var has = function (ls, axis, pos, kind) { return ls.some(function (l) { return l.axis === axis && Math.abs(l.pos - pos) < 1e-9 && (!kind || l.kind === kind); }); };
  check('6.1 the left page snaps to the spine (W), the spread\'s far trim (2W) and its bleed (2W + bleed)', has(Ls, 'x', W, 'spine') && has(Ls, 'x', 2 * W, 'trim') && has(Ls, 'x', 2 * W + B, 'bleed'), Ls);
  check('6.2 the right page snaps to the spine (0), the spread\'s far trim and bleed on the left, and the spread frame\'s edges and middle where it draws it (x − W)',
    has(Rs, 'x', 0, 'spine') && has(Rs, 'x', -W, 'trim') && has(Rs, 'x', -W - B, 'bleed') && has(Rs, 'x', -B - W, 'frame') && has(Rs, 'x', W + B, 'frame') && has(Rs, 'x', 0, 'frame-centre') &&
    has(Rs, 'y', -B, 'frame') && has(Rs, 'y', H + B, 'frame'), Rs.map(function (l) { return [l.axis, l.pos, l.kind]; }));
  check('6.3 a page with no facing page has none', X.spreadSnapLines(b, 'p1').length === 0 && X.spreadSnapLines(book([pg('p1'), pg('p2')]), 'p2').length === 0);
  var ctxL = X.buildSnapContext(b, 1, { exclude: ['sp'], smart: true, grid: false, pxPerMm: 2, extraLines: Ls });
  var box = { x: W - 51.5, y: 40, w: 100, h: 60 };
  var snapL = X.snapMove(box, ctxL, {});
  check('6.4 a frame dragged across the spine centres on it (its middle snaps to the spine)', snapL.snappedX && Math.abs(box.x + snapL.dx + 50 - W) < 1e-9, snapL);
  var ctxR = X.buildSnapContext(b, 2, { exclude: ['r'], smart: true, grid: false, pxPerMm: 2, extraLines: Rs });
  var near = X.snapMove({ x: W + B + 1.2, y: 100, w: 20, h: 20 }, ctxR, {});
  check('6.5 on the right page alone (single-page view: no facing page given), a frame snaps to the spread photo\'s edge drawn there', near.snappedX && Math.abs(W + B + 1.2 + near.dx - (W + B)) < 1e-9, near);
  var CANVAS = src('components/BookCanvas.tsx');
  check('6.6 the canvas hands the spread\'s lines to Smart Snap for every frame it moves, sizes or draws', /extraLines: \[\.\.\.coverSnapLines\(project, pageId\), \.\.\.spreadSnapLines\(project, pageId\)\],/.test(CANVAS) &&
    /\| 'spine'/.test(src('engines/snap.ts')));
})();

/* ---------- 7 Design Check and the pre-export check ---------- */
(function () {
  var groups = X.groupFindings([]);
  var g = groups.filter(function (x) { return x.kind === 'spread'; })[0];
  check('7.1 Design Check lists them under "Photos across a spread", after its own six and the cover\'s (books-cover)', !!g && groups.indexOf(g) === 7 && groups[6].kind === 'cover' && g.label === 'Photos across a spread' && g.about.length > 40);
  var find = function (bk, id) { return X.checkDesign(bk).filter(function (f) { return f.kind === 'spread' && f.elementId === id; }); };

  /* an ordinary frame crossing the spine */
  var cross = book([pg('p1'), pg('p2', [photo('a', [20, 20, W, 60])]), pg('p3', [photo('b', [-25, 100, 60, 40]), text('t', [-30, 160, 80, 10])])]);
  var fa = find(cross, 'a')[0], fb = find(cross, 'b')[0], ft = find(cross, 't')[0];
  check('7.2 an ordinary frame crossing the spine is listed (by how far it runs onto the facing page), with "Span the spread" for a photo, shape or line',
    !!fa && fa.title === 'Crosses the spine' && /runs 20 mm past the spine onto page 3, but only the part on page 2 prints/.test(fa.detail) && fa.fix && fa.fix.label === 'Span the spread' &&
    !!fb && /onto page 2/.test(fb.detail) && !!ft && !ft.fix && /Only photos, shapes and lines can span a spread/.test(ft.detail), [fa, fb, ft].map(function (f) { return f && f.detail; }));
  var fixedA = fa.fix.apply(cross), fixedB = fb.fix.apply(cross);
  check('7.3 …the fix spans it (a right page\'s frame moves to the left page, in the same place on the spread), and it is no longer listed',
    fixedA.pages[1].elements[0].spread === true && find(fixedA, 'a').length === 0 && fixedB.pages[1].elements.some(function (e) { return e.id === 'b' && e.spread === true && e.xMm === W - 25; }) && find(fixedB, 'b').length === 0);
  check('7.4 a full-bleed photo that stops in the gutter bleed is not crossing the spine', find(book([pg('p1'), pg('p2', [photo('a', [-B, -B, W + 2 * B, H + 2 * B])]), pg('p3')]), 'a').length === 0);

  /* a spread frame with no facing page */
  var onP1 = book([pg('p1', [SPREAD]), pg('p2'), pg('p3')]);
  var f1 = find(onP1, 'sp')[0];
  check('7.5 a spread frame on page 1 (no facing page) is listed, with "Fit it to this page"', !!f1 && f1.title === 'Spans a spread with no facing page' && /page 1 has no page facing it/.test(f1.detail) && f1.fix && f1.fix.label === 'Fit it to this page', f1);
  var fitted = f1.fix.apply(onP1).pages[0].elements[0];
  var worst = 0;
  for (var x = -B; x <= W + B; x += 1) for (var y = -B; y <= H + B; y += 2) { var a = pixelAt(placed(SPREAD), x, y), c = pixelAt(placed(fitted), x, y); worst = Math.max(worst, Math.abs(a.u - c.u), Math.abs(a.v - c.v)); }
  check('7.6 …which cuts it back to the page and its bleed, no longer spanning, every pixel of the page as it was (to a tenth of a pixel)',
    !('spread' in fitted) && fitted.xMm === -B && fitted.widthMm === W + 2 * B && worst < 0.1 && find(f1.fix.apply(onP1), 'sp').length === 0, { worst: worst, box: [fitted.xMm, fitted.widthMm], fit: fitted.image.fit });
  var lastAlone = book([pg('p1'), pg('p2', [SPREAD])]);
  check('7.7 …on the last page alone, too', /page 2 is the last page, alone on the left/.test((find(lastAlone, 'sp')[0] || {}).detail || ''));
  var onRight = book([pg('p1'), pg('p2'), pg('p3', [Object.assign({}, SPREAD, { xMm: -W - B })])]);
  var fr = find(onRight, 'sp')[0];
  var onRightAhead = book([pg('p1'), pg('p2'), pg('p3', [SPREAD])]);
  var fr2 = find(onRightAhead, 'sp')[0];
  check('7.8 a spread frame on a right page (pages added before it) is listed: reaching back across the spine, "Move it to the left-hand page" (the same place on the spread); else "Fit it to this page"',
    !!fr && fr.fix && fr.fix.label === 'Move it to the left-hand page' && fr.fix.apply(onRight).pages[1].elements[0].xMm === -B && fr.fix.apply(onRight).pages[2].elements.length === 0 &&
    !!fr2 && fr2.fix && fr2.fix.label === 'Fit it to this page' && fr2.fix.apply(onRightAhead).pages[2].elements[0].widthMm === W + 2 * B && !('spread' in fr2.fix.apply(onRightAhead).pages[2].elements[0]), [fr, fr2]);

  /* Make one spread photo: the luxury halves, as they were */
  var tpl = X.PREMIUM_BOOK_TEMPLATES.filter(function (t) { return t.id === LUXURY[0][0]; })[0];
  var made = X.createProjectFromBookTemplate(tpl.id), d = made.dimensions, Wl = d.widthMm;
  var li = made.pages.findIndex(function (p) { return p.elements.some(function (e) { return e.spread === true; }); });
  var sp = made.pages[li].elements.filter(function (e) { return e.spread === true; })[0];
  var olds = luxuryHalves[tpl.id];
  var halfL = Object.assign({}, clone(sp), olds[0], { id: 'half_l', name: 'Spread photograph, left half', image: Object.assign({}, clone(sp.image), olds[0].image) });
  delete halfL.spread;
  var halfR = Object.assign({}, clone(sp), olds[1], { id: 'half_r', name: 'Spread photograph, right half', zIndex: 0, image: Object.assign({}, clone(sp.image), olds[1].image) });
  delete halfR.spread;
  var split = X.mapPage(X.mapPage(made, made.pages[li].id, function (p) { return Object.assign({}, p, { elements: [halfL] }); }), made.pages[li + 1].id, function (p) { return Object.assign({}, p, { elements: [halfR].concat(p.elements) }); });
  var fj = find(split, 'half_l')[0];
  check('7.9 two halves of one photo meeting at the spine are listed, with "Make one spread photo"', !!fj && fj.title === 'Two halves of one photo' && fj.severity === 'note' && fj.fix && fj.fix.label === 'Make one spread photo' &&
    /show one photo split at the spine/.test(fj.detail), fj);
  var joined = fj.fix.apply(split);
  var one = joined.pages[li].elements[0], ghost = X.drawnPage(joined, X.pageRef(joined.pages[li + 1].id)).frames.filter(function (f) { return f.ghost; })[0];
  var w2 = [0, 0];
  for (var jx = -d.bleedMm; jx <= Wl + d.bleedMm; jx += 0.5) for (var jy = -d.bleedMm; jy <= d.heightMm + d.bleedMm; jy += 1) {
    var p1 = pixelAt(placed(halfL), jx, jy), q1 = pixelAt(placed(one), jx, jy), p2 = pixelAt(placed(halfR), jx, jy), q2 = pixelAt(placed(ghost.el, ghost.dxMm), jx, jy);
    w2[0] = Math.max(w2[0], Math.abs(p1.u - q1.u), Math.abs(p1.v - q1.v));
    w2[1] = Math.max(w2[1], Math.abs(p2.u - q2.u), Math.abs(p2.v - q2.v));
  }
  check('7.10 …which makes them one spread frame on the left page (its outer edge to the right half\'s), the right half gone, every visible pixel of both pages kept (to a tenth of a pixel)',
    one.id === 'half_l' && one.spread === true && one.name === 'Spread photograph' && one.xMm === -d.bleedMm && Math.abs(one.widthMm - (2 * Wl + 2 * d.bleedMm)) < 0.01 &&
    !joined.pages[li + 1].elements.some(function (e) { return e.id === 'half_r'; }) && !!ghost && w2[0] < 0.1 && w2[1] < 0.1 && find(joined, 'half_l').length === 0, { worst: w2, w: one.widthMm });
  var otherPhoto = X.mapPage(split, made.pages[li + 1].id, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return e.id === 'half_r' ? Object.assign({}, e, { image: Object.assign({}, e.image, { src: '/x.jpg' }) }) : e; }) }); });
  var notLined = X.mapPage(split, made.pages[li + 1].id, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return e.id === 'half_r' ? Object.assign({}, e, { image: Object.assign({}, e.image, { focalX: e.image.focalX - 3 }) }) : e; }) }); });
  var gap = X.mapPage(split, made.pages[li].id, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return Object.assign({}, e, { widthMm: Wl - 10 }); }) }); });
  check('7.11 …never for two different photos, halves that don\'t line up, or a gap at the spine', find(otherPhoto, 'half_l').length === 0 && find(notLined, 'half_l').length === 0 && find(gap, 'half_l').length === 0);

  /* the pre-export check */
  /* (the cover's own issues, "Words across a spine fold" and the like, are the cover's: books-cover) */
  var pf = function (bk) { return X.runPreflightCheck(bk).filter(function (i) { return /spread|spine|off the page/i.test(i.title) && !/^pf_cover_/.test(i.id); }); };
  var onRightHalf = book([pg('p1'), pg('p2', [photo('q', [W + 20, 30, 60, 40], { spread: true })]), pg('p3')]);
  var atTrim = book([pg('p1'), pg('p2', [photo('q', [-B, -B, 2 * W + B, H + 2 * B], { spread: true })]), pg('p3')]);
  check('7.12 the pre-export check: a spread frame on the right half of its spread is not "off the page"; one stopping at the spread\'s far trim is warned of (bleed)',
    pf(onRightHalf).length === 0 && pf(atTrim).some(function (i) { return i.id === 'pf_spread_bleed_p2_q' && /right edge of the spread/.test(i.detail); }), [pf(onRightHalf), pf(atTrim)].map(function (l) { return l.map(function (i) { return i.title; }); }));
  check('7.13 …a spread frame with no facing page, and an ordinary frame crossing the spine, are warnings with the page and frame to go to',
    pf(onP1).some(function (i) { return i.id === 'pf_spread_alone_p1_sp' && i.severity === 'warning' && i.pageNumber === 1 && i.elementId === 'sp'; }) &&
    pf(cross).some(function (i) { return i.id === 'pf_spread_cross_p2_a' && /onto page 3/.test(i.detail); }));
})();

/* ---------- 8 the editor's wiring ---------- */
(function () {
  var CANVAS = src('components/BookCanvas.tsx'), APPX = src('App.tsx'), BAR = src('components/InDesignControlBar.tsx'), MENU = src('components/FrameContextMenu.tsx'),
    RIGHT = src('components/RightPropertiesPanel.tsx'), DIM = src('components/PageDimensionsModal.tsx'), EXP = src('engines/exportEngine.ts'), PDF = src('engines/pdfEngine.ts'), PREVIEW = src('components/PagePreview.tsx');
  check('8.1 the bleed is shown in the editor: the frames clip to the bleed box on the outer edges, one pixel past the trim on the spine side when the facing page is shown, the trim in Preview (and while a page turns)',
    /const spineEdge: 'left' \| 'right' \| null = visiblePages\.length === 2 \? \(shownAt === 0 \? 'right' : 'left'\) : null;/.test(CANVAS) &&
    /const shownBleedPx = showBleed && !previewMode && !turn && dim\.bleedMm > 0 \? bleedPx : 0;/.test(CANVAS) &&
    /const clipLeftPx = spineEdge === 'left' \? SPINE_SEAM_PX : shownBleedPx;/.test(CANVAS) && /const clipRightPx = spineEdge === 'right' \? SPINE_SEAM_PX : shownBleedPx;/.test(CANVAS) &&
    /style=\{\{ left: -clipLeftPx, top: -shownBleedPx, right: -clipRightPx, bottom: -shownBleedPx \}\}/.test(CANVAS) && /style=\{\{ left: clipLeftPx, top: shownBleedPx, width: pageW, height: pageH \}\}/.test(CANVAS));
  check('8.2 …a veil over the bleed strip (outer edges only), above the frames and under the guides; only frames take the pointer there',
    /data-bleed-veil="" className="absolute inset-0 pointer-events-none z-\[15\]"/.test(CANVAS) && /\{veilLeftPx > 0 && <div className="absolute bg-\[#121214\]\/55"/.test(CANVAS) &&
    /className="absolute overflow-clip isolate pointer-events-none"/.test(CANVAS) && /className=\{`absolute group pointer-events-auto \$\{/.test(CANVAS));
  check('8.3 View › Show bleed (on by default), plain words', /\{ label: 'Show bleed', checked: showBleed, action: \(\) => onToggleBleed\?\.\(\) \}/.test(BAR) && /const \[showBleed, setShowBleed\] = useState\(true\);/.test(APPX) &&
    /showBleed=\{showBleed\}/.test(APPX) && /onToggleBleed=\{\(\) => setShowBleed\(\(b\) => !b\)\}/.test(APPX));
  var sel = CANVAS.slice(CANVAS.indexOf('const selectionShown'), CANVAS.indexOf('const spreadSummary'));
  check('8.4 one set of selection handles across the spread: the selected frames once each (the owner\'s place when its page is shown), drawn in one layer over both pages',
    /const k = at\.get\(f\.el\.id\);/.test(sel) && /else if \(selectionShown\[k\]\.f\.ghost && !f\.ghost\) selectionShown\[k\] = item;/.test(sel) &&
    (CANVAS.match(/data-selection-overlay=""/g) || []).length === 1 && /\{selectionShown\.map\(\(\{ f: \{ el, ownerPageId, dxMm \}, page, leftMm, topMm \}\) => \{/.test(CANVAS) &&
    CANVAS.indexOf('data-selection-overlay') > CANVAS.indexOf('{visiblePages.map(({ page, pageNumber }, shownAt) => {'));
  var drag = CANVAS.slice(CANVAS.indexOf('const startElementDrag = ('), CANVAS.indexOf('const startResize = ('));
  check('8.5 a drag across the spine: an ordinary frame goes to the facing page once its middle is over it (a spread frame stays with its left page), then moves on there',
    /const canCross = !!onMoveFrames && !movers\.some\(isSpreadFrame\) && !alongside\.length;/.test(drag) && /facing\.offsetXMm > 0 \? mid > facing\.ownWidthMm : mid < 0/.test(drag) &&
    /onMoveFrames!\(curOwner, facing\.pageId, ids, sx\);/.test(drag) && /ctx = snapContextFor\(curOwner, moving\);/.test(drag) && /onSelectElements\(curOwner, ids\);/.test(drag) &&
    /commitProjectUpdate\(\(proj\) => moveFramesToPage\(proj, fromPageId, toPageId, ids, dxMm\), false, true\)/.test(APPX) && /onMoveFrames=\{handleMoveFrames\}/.test(APPX));
  check('8.6 drawing: across the spine onto the facing page (to its far bleed), made on the page its middle is over; the draft drawn over the spread',
    /const maxX = facing && facing\.offsetXMm > 0 \? facing\.offsetXMm \+ facing\.widthMm \+ bleed : dim\.widthMm \+ bleed;/.test(CANVAS) &&
    /if \(facing && \(facing\.offsetXMm > 0 \? mid > dim\.widthMm : mid < 0\)\) \{\n\s*onCreateDrawnElement\(\n\s*facing\.pageId,/.test(CANVAS) &&
    /const g = spreadGeom\.pages\.find\(\(p\) => p\.pageId === drawDraft\.pageId\);/.test(CANVAS));
  check('8.7 "Span the spread" in the frame menu (a checked item, off with the reason where the page has no facing page) and in Properties',
    /label: 'Span the spread',\n\s*checked: spread\.on,/.test(MENU) && /role=\{row\.checked === undefined \? 'menuitem' : 'menuitemcheckbox'\}/.test(MENU) && /'This page has no page facing it to span\.'/.test(MENU) &&
    /if \(action === 'span' \|\| action === 'unspan'\) \{\n\s*handleSetSpread\(pageId, ids\[0\], action === 'span'\);/.test(APPX) &&
    /spread=\{frames\.length === 1 \? spreadToggleOf\(page\.id, frame\) : null\}/.test(APPX) && /spreadToggle=\{spreadToggleOf\(activePage\.id, selectedElement\)\}/.test(APPX) &&
    /<span className="text-\[11px\] text-\[#D7D4CC\]">Span the spread<\/span>/.test(RIGHT));
  check('8.8 …turned on for a right page\'s frame, the selection follows it to the left page', /if \(r\.pageId !== pageId\) \{\n\s*setActivePageId\(r\.pageId\);\n\s*setSelectedElementIds\(\[elementId\]\);/.test(APPX));
  check('8.9 the crossover row in the page setup (one row: crossover and overlap, 0 by default, 0–10 mm), nothing else of the modal changed for it',
    /data-spread-crossover=""/.test(DIM) && /Spread photo crossover \(mm\)/.test(DIM) && /Spread photo overlap \(mm\)/.test(DIM) && /value=\{draftPrint\.crossoverMm \?\? 0\}/.test(DIM) &&
    /crossoverMm: Math\.min\(10, Math\.max\(0, parseFloat\(e\.target\.value\) \|\| 0\)\)/.test(DIM) && (DIM.match(/data-spread-crossover/g) || []).length === 1);
  check('8.10 spread images: a ghost moved by whole pixels, as the page canvases are whole pixels wide, so the halves meet exactly in one image',
    /ctx\.translate\(Math\.sign\(dxMm\) \* Math\.round\(Math\.abs\(dxMm\) \* pxPerMm\), 0\);/.test(EXP) &&
    [120, 150, 196, 240, 245.5, 264, 324].every(function (w) { return [150, 200, 220, 300].every(function (dpi) { var px = dpi / 25.4; return Math.round(w * px) + Math.sign(-w) * Math.round(Math.abs(-w) * px) === 0; }); }));
  check('8.11 the PDF: the half a page prints (owner: left, ghost: right), its crossover shift (not for a turned photo), its own clip when the overlap reaches past the bleed',
    /const half = spineAt && isSpreadFrame\(el\) \? \(ghost \? \(spineAt === 'left' \? 'right' : null\) : spineAt === 'right' \? 'left' : null\) : null;/.test(PDF) &&
    /const shift = half && creep && !\(Number\(el\.rotation\) \|\| 0\) \? \(half === 'left' \? -creep : creep\) : 0;/.test(PDF) && /await drawPhoto\(d, el, n, clip, job, opened, shift\);/.test(PDF) &&
    /spread\?: 'left' \| 'right';/.test(PDF));
  check('8.12 template previews draw the right page\'s half (the page size handed in; two pages alone are a spread)', /const own = pages\.length === 2 && !\(all && \(firstNumber - 1\) % 2 === 1\) \? \[SPREAD_PAD, \.\.\.pages\] : null;/.test(PREVIEW) &&
    /frames=\{framesIn\(pages, i, template\.dimensions\)\}/.test(PREVIEW));
  var resize = CANVAS.slice(CANVAS.indexOf('const startResize = ('), CANVAS.indexOf('const startRotate = ('));
  check('8.14 a spread frame dragged or resized where only the right page is shown (single-page view) still snaps, to its own page\'s guides and the page shown, its guides drawn on the page shown',
    /const snapAt = snapFor\(ownerPageId, page\.id, dxMm, moving\);/.test(drag) && /const snapAt = snapFor\(ownerPageId, page\.id, dxMm, \[el\.id\]\);/.test(resize) &&
    /facing: \{ pageIndex: shown\.pageIndex, offsetXMm: -dxMm, offsetYMm: 0 \},/.test(CANVAS) && /const X = \(mm: number\) => Math\.round\(\(g\.leftMm \+ gx \+ mm\) \* pxPerMm\) \+ 0\.5;/.test(CANVAS));
  var words = [MENU.slice(MENU.indexOf('const rows')), RIGHT.slice(RIGHT.indexOf('{spreadToggle &&')), DIM.slice(DIM.indexOf('data-spread-crossover')), src('engines/spreadFrames.ts')].join('\n');
  var shown = (words.match(/'[^'\n]{12,}'|`[^`\n]{12,}`|>[^<>{}\n]{8,}</g) || []).join('\n');
  check('8.13 plain sentence-case words, no bare "ET" (say ETB2B), nothing under 11 px', !/[^A-Za-z]ET[^A-Za-z0-9]/.test(shown.replace(/ETB2B/g, '')) && !/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/.test(words) &&
    !/Span The Spread|Show Bleed/.test(words + BAR) && /'Photos across a spread'/.test(words), shown.slice(0, 400));

  /* 9 the browser QA's findings (1 Dec 2026) */
  var C9 = src('components/BookCanvas.tsx'), NAV9 = src('components/BottomPageNavigator.tsx'), EXP9 = src('engines/exportEngine.ts');
  check('9.1 a drag moves the facing page\'s chosen frames too (a spread photo picked on the right page beside its own frames): by the same distance, on their own page, never changing page',
    /const alongside = facingPage \? pick\(facingPage\.elements\)/.test(C9) && /onUpdateElements\(facingPage\.id, along, false\)/.test(C9) &&
    /!movers\.some\(isSpreadFrame\) && !alongside\.length/.test(C9) && /return \{ \.\.\.b, x: b\.x \+ facingDx \}/.test(C9));
  check('9.2 the two pages\' content reaches one pixel over the spine (no hairline down a spread photo at fractional zooms); the bleed veil stays off the spine',
    /const SPINE_SEAM_PX = 1;/.test(C9) && /const clipLeftPx = spineEdge === 'left' \? SPINE_SEAM_PX : shownBleedPx;/.test(C9) &&
    /const clipRightPx = spineEdge === 'right' \? SPINE_SEAM_PX : shownBleedPx;/.test(C9) && /const veilLeftPx = spineEdge === 'left' \? 0 : shownBleedPx;/.test(C9) &&
    !/left: -clipLeftPx, right: -clipRightPx, top: -shownBleedPx/.test(C9));
  check('9.3 the page bar\'s thumbnails draw the page\'s drawn frames (the right page shows its half of a spread photo)',
    /drawnPage\(project, pageRef\(page\.id\), page\)\?\.frames/.test(NAV9) && /\(\(el\.xMm \+ \(dxMm \|\| 0\)\) \/ dim\.widthMm\) \* 100/.test(NAV9));
  check('9.4 a page image narrows a word the face sets wider than the layout measured it, as the print PDF does (no words run together)',
    /drawRun\(ctx, word\.text, x \+ word\.xMm \* pxPerMm, baseline, spacingPx, native, word\.widthMm \* pxPerMm\)/.test(EXP9) && /if \(k < 1\) ctx\.fillText\(text, x, baseline, widthPx\);/.test(EXP9));

  /* minor gaps (1 Dec 2026) */
  var LEFT9 = src('components/LeftSidebar.tsx'), APP9 = src('App.tsx');
  check('9.5 the Layers panel of the right-hand page lists the spread photo the left page keeps (from drawnPage\'s ghosts), marked with its page; clicking it selects it on that page',
    /drawnPage\(project, pageRef\(activePage\.id\), activePage\)/.test(LEFT9) && /\.filter\(\(f\) => f\.ghost && f\.ownerPageId !== activePage\.id\)/.test(LEFT9) &&
    /onSelectPage\(ownerPageId\);\n\s*onSelectElements\(\[el\.id\]\);/.test(LEFT9) && /Across the spread, kept on the facing page:/.test(LEFT9) &&
    X.drawnPage(spreadBook(), X.pageRef('p3')).frames.some(function (f) { return f.ghost && f.el.id === 'sp' && f.ownerPageId === 'p2'; }));
  var copied = SPREAD, cp = function (id) { return Object.assign(clone(copied), { id: id, xMm: copied.xMm + 6, yMm: copied.yMm + 6, zIndex: 9 }); };
  var two = book([pg('p1'), pg('p2', [SPREAD]), pg('p3'), pg('p4'), pg('p5'), pg('p6')]);
  var onLeftP = X.pasteFrames(two, 'p4', [{ copy: cp('n1'), original: copied }]);
  var nl = onLeftP.pages[3].elements.filter(function (e) { return e.id === 'n1'; })[0];
  var onRightP = X.pasteFrames(two, 'p5', [{ copy: cp('n2'), original: copied }, { copy: shape('q', [20, 26, 10, 10], { zIndex: 9 }), original: shape('q0', [14, 20, 10, 10]) }]);
  var nr = onRightP.pages[3].elements.filter(function (e) { return e.id === 'n2'; })[0];
  var onFirst = X.pasteFrames(two, 'p1', [{ copy: cp('n3'), original: copied }]);
  var nf = onFirst.pages[0].elements.filter(function (e) { return e.id === 'n3'; })[0];
  check('9.6 a pasted spread photo goes where it sat on its spread (never 6 mm off): on a left page as a spread photo; on a right page to the left page facing it (other frames stay); on page 1 cut back to the page and its bleed, no longer spanning',
    nl && nl.spread === true && nl.xMm === -B && nl.yMm === -B && nr && nr.spread === true && nr.xMm === -B && !onRightP.pages[4].elements.some(function (e) { return e.id === 'n2'; }) &&
    onRightP.pages[4].elements.some(function (e) { return e.id === 'q' && e.xMm === 20; }) && X.pastedFramesPage(two, 'p5', [SPREAD]) === 'p4' && X.pastedFramesPage(two, 'p5', [shape('z', [0, 0, 5, 5])]) === 'p5' &&
    nf && !('spread' in nf) && nf.xMm === -B && Math.abs(nf.widthMm - (W + 2 * B)) < 0.01 && X.checkDesign(onLeftP).every(function (f) { return f.kind !== 'spread'; }) &&
    /pasteFrames\(proj, activePage\.id, clones\.map\(\(copy, i\) => \(\{ copy, original: clipboardElements\[i\] \}\)\), mapPage\)/.test(APP9) &&
    /if \(landed !== activePage\.id\) setActivePageId\(landed\);/.test(APP9), { nl: nl && [nl.xMm, nl.spread], nr: nr && nr.xMm, nf: nf && [nf.xMm, nf.widthMm, nf.spread] });
  var withCover = Object.assign({}, two, { cover: { kind: 'softcover', layoutSpineMm: 5, outside: pg('cover_outside', [], { role: 'front_cover', label: 'Cover' }) } });
  var onCover = X.pasteFrames(withCover, 'cover_outside', [{ copy: cp('n4'), original: copied }], X.mapPage);
  var nc = onCover.cover.outside.elements.filter(function (e) { return e.id === 'n4'; })[0];
  check('9.7 pasted on a cover page (not one of the book\'s pages): through the editor\'s own page change, as an ordinary frame; without it, nothing changes',
    nc && !('spread' in nc) && nc.xMm === copied.xMm + 6 && X.pasteFrames(withCover, 'cover_outside', [{ copy: cp('n5'), original: copied }]) === withCover, nc);
})();

PDFCHECKS.then(function () {
  process.stdout.write('books-spread: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}, function (err) {
  process.stderr.write('FAIL the PDF checks threw — ' + (err && err.stack || err) + '\n');
  process.stdout.write('books-spread: ' + passed + ' passed, ' + (failed + 1) + ' failed\n');
  process.exit(1);
});
