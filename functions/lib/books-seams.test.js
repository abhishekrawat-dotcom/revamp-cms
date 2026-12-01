// node functions/lib/books-seams.test.js — Books batch 2, phase 0: the shared seams (docs/bookstudio/BATCH2-PLAN.md) that
// the cover (A), one photo across a spread (B) and the IDML export (C) build on, with NO change to what any book does.
//   1 engines/pageFaces.ts on every real template book: drawnPage, readingSequence, findPage, mapPage and readingIndexOf
//     give today's pages and frames (each page's own frames, in their order, held by the page, not moved); the cover
//     and spread stubs (coverWrap.ts, spreadFrames.ts) add nothing;
//   2 the extension points: snap.ts extraLines; the design check's and the pre-export check's extra modules (none yet);
//   3 functions/lib/book-cover.js: spineWidthMm is the old dimensionEngine function on a grid of page counts and paper
//     settings (and the editor's calculateSpineWidthMm wraps it); coverGeometry's folds, panels, hinge, glue and safe
//     zones; the editor takes the shared file in (bundled, hashed for the build);
//   4 migrateBook changes nothing (the same object, twice), and runs where the plan says: the server's assemble() and
//     saveBook(), the template functions and the version restore;
//   5 book-rules.js: pageChanges, mergePage and pagesOf, pulled out, give what designChanges, mergeBooks and
//     resolveConflicts gave before (a merge fixture whose outcome under the old file is pinned), and compose to them;
//   6 pdfEngine's createJob / drawSheet / drawChart, a PlacedPage's frames moved by dxMm, and a sheet's folds marked;
//   7 the drawers' wiring: every page drawer goes through drawnPage; none draws straight from page.elements; App changes
//     and finds pages by id through mapPage and findPage; the canvas's handlers get (ownerPageId, dxMm).
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), crypto = require('crypto'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var COVER = require('./book-cover');
var RULES = require('./book-rules');
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var near = function (a, b, e) { return Math.abs(a - b) <= (e === undefined ? 1e-9 : e); };
var json = function (v) { return JSON.stringify(v); };

/* ---------- the editor's engines, bundled in memory with its own esbuild ---------- */
var X = (function () {
  var entry = [
    "export * from './engines/pageFaces';",
    "export { coverFacesBefore, coverFacesAfter, findCoverPage, mapCoverPage, drawnCoverPage, coverSnapLines, coverDesignChecks, coverPreflightChecks } from './engines/coverWrap';",
    "export { spreadFrames, spreadSnapLines, spreadDesignChecks, spreadPreflightChecks } from './engines/spreadFrames';",
    "export { createProjectFromBookTemplate } from './data/sampleProject';",
    "export { BUILTIN_BOOK_TEMPLATES } from './data/bookTemplates';",
    "export { calculateSpineWidthMm, getEffectivePageDimensions } from './engines/dimensionEngine';",
    "export { checkDesign, groupFindings, extraDesignChecks, DESIGN_CHECK_KINDS } from './engines/designCheck';",
    "export { runPreflightCheck, extraPreflightChecks } from './engines/preflightEngine';",
    "export { buildSnapContext } from './engines/snap';",
    "export { spineWidthMm as bundledSpine, coverGeometry as bundledGeometry, migrateBook as bundledMigrate, FORMAT_VERSION } from './services/bookCover';",
    "export { bookFromTemplate, bookPayload } from './engines/templateLibrary';",
    "export { createJob, drawSheet, drawChart, exportBookPdf, setPdfEnvironment, defaultPdfOptions } from './engines/pdfEngine';",
    "export { PDFDocument, PDFName, PDFArray, PDFRef, decodePDFRawStream } from 'pdf-lib';",
    "export { setMeasure, estimateMeasure } from './engines/textMeasure';"
  ].join('\n');
  var out = esbuild.buildSync({ stdin: { contents: entry, resolveDir: path.join(APP, 'src'), loader: 'ts', sourcefile: 'seams-entry.ts' }, bundle: true, write: false,
    format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
  var file = path.join(APP, 'src', 'seams-entry.js');
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(APP);
  m._compile(out.outputFiles[0].text, file);
  m.exports.setMeasure(m.exports.estimateMeasure);
  return m.exports;
})();
check('0.1 the seams bundle and load: pageFaces, the cover and spread stubs, the shared cover rules, the PDF job and sheet',
  ['drawnPage', 'readingSequence', 'findPage', 'mapPage', 'readingIndexOf', 'ownFrames', 'pageRef', 'spreadFrames', 'drawnCoverPage', 'createJob', 'drawSheet', 'drawChart', 'bundledGeometry', 'bundledMigrate']
    .every(function (n) { return typeof X[n] === 'function'; }), Object.keys(X));

/* the real template books: every built-in and premium template, made the way the editor makes them */
var BOOKS = X.BUILTIN_BOOK_TEMPLATES.map(function (t) { return X.createProjectFromBookTemplate(t.id); });
var PAGES = BOOKS.reduce(function (n, b) { return n + b.pages.length; }, 0);
check('0.2 the template books are real: ' + BOOKS.length + ' books, ' + PAGES + ' pages', BOOKS.length >= 40 && PAGES >= 400, [BOOKS.length, PAGES]);

/* ---------- 1 the pages as they are drawn: today's pages and frames ---------- */
(function () {
  var bad = [];
  BOOKS.forEach(function (b, bi) {
    var seq = X.readingSequence(b);
    /* (A: the cover's faces before page 1 and after the last page; the inner pages in order between them) */
    var before0 = X.coverFacesBefore(b).length;
    if (json(seq.slice(before0, before0 + b.pages.length).map(function (r) { return r.pageId; })) !== json(b.pages.map(function (p) { return p.id; })) || before0 % 2 !== 0 ||
      seq.slice(before0, before0 + b.pages.length).some(function (r) { return r.panel; })) bad.push(['sequence', bi]);
    b.pages.forEach(function (p, i) {
      var d = X.drawnPage(b, X.pageRef(p.id));
      /* B (books-spread.test.js): a right-hand page also draws its left page's spread frames, after its own, as ghosts */
      var left = i % 2 === 0 && i > 0 ? b.pages[i - 1] : null;
      var spanning = left ? left.elements.filter(function (el) { return el.spread === true; }) : [];
      var own = d && d.frames.length === p.elements.length + spanning.length && d.frames.slice(0, p.elements.length).every(function (f, k) { return f.el === p.elements[k] && f.ownerPageId === p.id && f.dxMm === 0 && f.ghost === false; }) &&
        d.frames.slice(p.elements.length).every(function (f) { return f.ghost === true && f.ownerPageId === left.id && f.dxMm === -b.dimensions.widthMm && spanning.some(function (el) { return el.id === f.el.id; }); });
      if (!d || d.page !== p || d.number !== i + 1 || d.readingIndex !== before0 + i || d.side !== (i % 2 === 0 ? 'right' : 'left') ||
        d.dim !== X.getEffectivePageDimensions(p, b.dimensions) || !own || d.ref.pageId !== p.id) bad.push(['drawn', bi, i]);
      /* drawn again: the same frames (a memoised drawer is not drawn again for nothing) */
      if (X.drawnPage(b, X.pageRef(p.id)).frames !== d.frames || (!spanning.length && X.ownFrames(p) !== d.frames)) bad.push(['stable', bi, i]);
      if (X.findPage(b, p.id) !== p || X.readingIndexOf(b, p.id) !== before0 + i) bad.push(['find', bi, i]);
    });
  });
  check('1.1 drawnPage on every page of every template book: the page itself, its number, reading index (= page index), side (index 0 and even on the right), its size, and its own frames in order (held by it, not moved; a right-hand page then its left page\'s spread frames as ghosts, B); the same list when drawn again',
    bad.length === 0, bad.slice(0, 10));
  check('1.2 readingSequence is the book\'s pages in order (after the cover\'s two faces, so every page keeps its side); findPage and readingIndexOf find each page', !bad.some(function (x) { return x[0] === 'sequence' || x[0] === 'find'; }));

  var b = BOOKS[5], p2 = b.pages[2];
  var change = function (p) { return Object.assign({}, p, { label: 'Changed', elements: p.elements.slice(1) }); };
  var oldWay = Object.assign({}, b, { pages: b.pages.map(function (p) { return p.id === p2.id ? change(p) : p; }) });
  var newWay = X.mapPage(b, p2.id, change);
  check('1.3 mapPage changes the one page by its id exactly as the old `{ ...proj, pages: proj.pages.map(...) }` did: a new book, the other pages the same objects',
    newWay !== b && json(newWay) === json(oldWay) && newWay.pages.every(function (p, i) { return i === 2 ? p !== b.pages[2] && p.label === 'Changed' : p === b.pages[i]; }) &&
    json(b.pages[2]) === json(p2) && b.pages[2].label !== 'Changed');
  var none = X.mapPage(b, 'no-such-page', change);
  check('1.4 …a page the book does not have: a new book object and nothing else changes (as before)', none !== b && none.pages !== b.pages && none.pages.every(function (p, i) { return p === b.pages[i]; }) &&
    X.findPage(b, 'no-such-page') === undefined && X.readingIndexOf(b, 'no-such-page') === -1);
  var lone = { id: 'loose', orderIndex: 0, label: 'Loose', role: 'blank', backgroundColor: '#FFF', elements: [b.pages[1].elements[0]] };
  var ld = X.drawnPage(b, X.pageRef('loose'), lone);
  check('1.5 a page the book does not have: null, or drawn alone as held (its own frames, no number); a page held in another copy is drawn as held',
    X.drawnPage(b, X.pageRef('loose')) === null && ld && ld.page === lone && ld.number === null && ld.readingIndex === -1 && ld.frames.length === 1 && ld.frames[0].el === lone.elements[0] &&
    X.drawnPage(b, X.pageRef(p2.id), change(p2)).frames.length === p2.elements.length - 1 && X.drawnPage(b, X.pageRef(p2.id), change(p2)).number === 3);
  check('1.6 a panel of the cover asked of a book with no cover: none (the cover is not built yet)', X.drawnPage(b, { pageId: b.pages[0].id, panel: 'front' }) === null);
  var tpl = { pages: X.BUILTIN_BOOK_TEMPLATES[0].buildPages() };
  check('1.7 a template\'s pages alone (no size, no cover) are drawn the same way (the template previews)', tpl.pages.every(function (p, i) {
    var d = X.drawnPage(tpl, X.pageRef(p.id)); return d && d.readingIndex === i && d.frames.length === p.elements.length;
  }));

  /* the stubs: nothing of the cover or of spread photos yet */
  var anyCover = false, anySpread = false;
  BOOKS.forEach(function (bk) {
    if (X.coverFacesBefore(bk).length !== 2 || X.coverFacesAfter(bk).length < 2 || bk.pages.some(function (p) { return X.findCoverPage(bk, p.id) || X.drawnCoverPage(bk, X.pageRef(p.id)) || X.mapCoverPage(bk, p.id, function (q) { return q; }) || X.coverSnapLines(bk, p.id).length; })) anyCover = true;
    /* B: only a right-hand page facing spread frames draws more; a page with no facing page has no spread snap lines */
    bk.pages.forEach(function (p, i) {
      var own = X.ownFrames(p), faces = i % 2 === 0 && i > 0 && bk.pages[i - 1].elements.some(function (el) { return el.spread === true; });
      if ((!faces && X.spreadFrames(bk, i, p, own) !== own) || (i === 0 && X.spreadSnapLines(bk, p.id).length)) anySpread = true;
    });
  });
  check('1.8 coverWrap.ts: two cover faces before page 1 and the cover\'s after the last page for every template book; no cover page, panel, change or snap line for any inner page', !anyCover);
  check('1.9 spreadFrames.ts: each page\'s own frames, the very list it was given, but a right-hand page facing spread frames (B); no snap lines on page 1', !anySpread);
})();

/* ---------- 2 the extension points ---------- */
(function () {
  var b = BOOKS[3];
  var opts = { exclude: [], smart: true, grid: true, pxPerMm: 2, facing: { pageIndex: 2, offsetXMm: b.dimensions.widthMm, offsetYMm: 0 } };
  var plain = X.buildSnapContext(b, 1, opts);
  var none = X.buildSnapContext(b, 1, Object.assign({ extraLines: [] }, opts));
  var extra = X.buildSnapContext(b, 1, Object.assign({ extraLines: [{ axis: 'x', pos: 123.4, kind: 'trim' }, { axis: 'y', pos: 77.7, kind: 'margin', span: [1, 2] }] }, opts));
  var off = X.buildSnapContext(b, 1, Object.assign({ extraLines: [{ axis: 'x', pos: 123.4, kind: 'trim' }] }, opts, { smart: false }));
  check('2.1 snap.ts extraLines: none (or []) changes nothing; lines handed in are snapped to with Smart Guides on, and not with them off',
    json(plain) === json(none) && extra.x.some(function (l) { return l.pos === 123.4 && l.kind === 'trim'; }) && extra.y.some(function (l) { return l.pos === 77.7 && json(l.span) === '[1,2]'; }) &&
    extra.x.length === plain.x.length + 1 && extra.y.length === plain.y.length + 1 && !off.x.some(function (l) { return l.pos === 123.4; }));
  var dm = X.extraDesignChecks(), pm = X.extraPreflightChecks();
  check('2.2 the design check\'s extra modules: the cover\'s (A: one kind, "The cover") and spread frames\' (one kind, B); on this book, only the cover\'s own kind of finding, none of spread frames\'',
    dm.length === 2 && dm[0] === X.coverDesignChecks && dm[1] === X.spreadDesignChecks && json(X.coverDesignChecks.kinds.map(function (k) { return k.kind; })) === '["cover"]' &&
    json(X.spreadDesignChecks.kinds.map(function (k) { return k.kind; })) === '["spread"]' && dm[0].check(b).every(function (f) { return f.kind === 'cover'; }) && json(dm[1].check(b)) === '[]');
  check('2.3 …so the panel\'s headings are the six built-in kinds, then the cover\'s, then spread frames\'', json(X.groupFindings(X.checkDesign(b)).map(function (g) { return g.kind; })) === json(X.DESIGN_CHECK_KINDS.map(function (k) { return k.kind; }).concat(['cover', 'spread'])) &&
    X.DESIGN_CHECK_KINDS.length === 6);
  check('2.4 the pre-export check\'s extra modules: the cover\'s (A: its own issues only) and spread frames\' (no issues yet)',
    pm.length === 2 && pm[0] === X.coverPreflightChecks && pm[1] === X.spreadPreflightChecks &&
    BOOKS.every(function (bk) { return pm[0].check(bk, {}).every(function (i) { return /^pf_cover_/.test(i.id); }) && pm[1].check(bk, {}).length === 0; }));
  var DC = src('engines/designCheck.ts'), PF = src('engines/preflightEngine.ts');
  check('2.5 …and both checks run them after their own', /for \(const m of extraDesignChecks\(\)\) out\.push\(\.\.\.m\.check\(project\)\);\n\n  return out;\n\}/.test(DC) &&
    /\[\.\.\.DESIGN_CHECK_KINDS, \.\.\.extraDesignChecks\(\)\.flatMap\(\(m\) => m\.kinds\)\]/.test(DC) &&
    /for \(const m of extraPreflightChecks\(\)\) issues\.push\(\.\.\.m\.check\(project, options\)\);\n\n  return issues;\n\}/.test(PF));
})();

/* ---------- 3 the shared cover rules: the spine and the wrap ---------- */
/* dimensionEngine.ts calculateSpineWidthMm as it was before it moved (66e0085), kept here to hold the new one to it */
function oldSpine(pageCount, print) {
  var leafCount = Math.ceil(Math.max(2, pageCount) / 2);
  var textBlockMm = leafCount * Math.max(0.05, print.paperCaliperMm);
  var boardsMm = print.bindingType === 'smyth_hardcover' || print.bindingType === 'layflat' ? Math.max(0, print.coverBoardCaliperMm) * 2 : 0;
  var spineMm = print.bindingType === 'saddle_stitch' ? 0 : Number((textBlockMm + boardsMm + Math.max(0, print.printerToleranceMm)).toFixed(2));
  var warning;
  if (print.bindingType === 'saddle_stitch' && pageCount > 64) warning = 'Saddle stitching typically requires ≤ 64 pages and multiples of 4.';
  else if (print.bindingType === 'saddle_stitch' && pageCount % 4 !== 0) warning = 'Saddle stitching requires total page count to be a multiple of 4.';
  else if (print.bindingType === 'smyth_hardcover' && pageCount % 8 !== 0) warning = 'Smyth-sewn signatures print most economically in multiples of 8 or 16 pages.';
  return { spineMm: spineMm, textBlockMm: Number(textBlockMm.toFixed(2)), boardsMm: Number(boardsMm.toFixed(2)), warning: warning };
}
(function () {
  var counts = [0, 1, 2, 3, 4, 7, 8, 15, 16, 24, 63, 64, 65, 66, 100, 128, 160, 333, 1000];
  var bindings = ['perfect', 'smyth_hardcover', 'layflat', 'saddle_stitch', 'wire_o'];
  var calipers = [0, 0.04, 0.05, 0.1, 0.108, 0.125, 0.145, 0.215, 0.34, 1];
  var boards = [0, 2, 2.5, 3.2, -1], tolerances = [-1, 0, 0.5, 1.5];
  var n = 0, bad = [];
  counts.forEach(function (c) { bindings.forEach(function (bt) { calipers.forEach(function (cal) { boards.forEach(function (bd) { tolerances.forEach(function (tol) {
    var ps = { bindingType: bt, paperCaliperMm: cal, coverBoardCaliperMm: bd, printerToleranceMm: tol };
    var o = oldSpine(c, ps), s = COVER.spineWidthMm(c, ps), e = X.calculateSpineWidthMm(c, ps), u = X.bundledSpine(c, ps);
    n++;
    [s, e, u].forEach(function (r) { if (json(r) !== json(o) || r.warning !== o.warning || Object.keys(r).join() !== Object.keys(o).join()) bad.push([c, ps, o, r]); });
  }); }); }); }); });
  check('3.1 spineWidthMm (book-cover.js), the editor\'s calculateSpineWidthMm and the bundled copy match the old function on ' + n + ' page counts and paper settings',
    bad.length === 0 && n > 4000, bad.slice(0, 3));
  check('3.2 …with the print settings books really have (every template)', BOOKS.every(function (b) { return json(COVER.spineWidthMm(b.pages.length, b.printSettings)) === json(oldSpine(b.pages.length, b.printSettings)); }));

  var g = COVER.coverGeometry({ widthMm: 200, heightMm: 250, spineMm: 14.2, bleedMm: 3 });
  check('3.3 coverGeometry, 200 × 250 with a 14.2 mm spine and 3 mm bleed: the wrap is 414.2 × 250, folds at 200 and 214.2, the bleed 3 all round',
    near(g.widthMm, 414.2) && g.heightMm === 250 && g.spineMm === 14.2 && g.bleedMm === 3 && near(g.folds[0], 200) && near(g.folds[1], 214.2) &&
    json(g.trim) === json({ x: 0, y: 0, w: g.widthMm, h: 250 }) && g.bleed.x === -3 && g.bleed.y === -3 && near(g.bleed.w, 420.2) && g.bleed.h === 256, g);
  check('3.4 …panels back | spine | front, left to right: 200, 14.2 and 200 wide, edge to edge, the whole height',
    g.panels.back.x === 0 && g.panels.back.w === 200 && g.panels.spine.x === 200 && near(g.panels.spine.w, 14.2) && near(g.panels.front.x, 214.2) && g.panels.front.w === 200 &&
    near(g.panels.back.w + g.panels.spine.w + g.panels.front.w, g.widthMm) && near(g.panels.back.x + g.panels.back.w, g.panels.spine.x) && near(g.panels.spine.x + g.panels.spine.w, g.panels.front.x) &&
    [g.panels.back, g.panels.spine, g.panels.front].every(function (p) { return p.y === 0 && p.h === 250; }));
  check('3.5 …the inside wrap, seen from inside: inside front cover on the left, inside back on the right, the spine between them',
    json(g.inside.insideFront) === json(g.panels.back) && json(g.inside.spine) === json(g.panels.spine) && json(g.inside.insideBack) === json(g.panels.front));
  check('3.6 …the hinge scores 6 mm from each fold (194 and 220.2), the glue area 6 mm past each fold on the inside (194 to 220.2)',
    g.hingeMm === 6 && near(g.hinges[0], 194) && near(g.hinges[1], 220.2) && near(g.hinge.back.x, 194) && near(g.hinge.back.w, 6) && near(g.hinge.front.x, 214.2) && near(g.hinge.front.w, 6) &&
    g.glueMm === 6 && near(g.glue.x, 194) && near(g.glue.w, 26.2) && g.glue.y === 0 && g.glue.h === 250, [g.hinges, g.hinge, g.glue]);
  check('3.7 …safe zones: 6 mm inside the trim, clear of the hinge on the spine side, and on the spine 1.6 mm clear of each fold',
    g.safeMm === 6 && g.spineSafeMm === 1.6 && json(g.safe.back) === json({ x: 6, y: 6, w: 188, h: 238 }) && near(g.safe.front.x, 220.2) && near(g.safe.front.w, 188) &&
    near(g.safe.spine.x, 201.6) && near(g.safe.spine.w, 11) && g.safe.spine.y === 6 && g.safe.spine.h === 238, g.safe);
  var g2 = COVER.coverGeometry({ widthMm: 148, heightMm: 210, spineMm: 9.5, bleedMm: 5, hingeMm: 8, glueMm: 4, safeMm: 10, spineSafeMm: 2 });
  check('3.8 a cover\'s own hinge, glue and safe distances are used', near(g2.widthMm, 305.5) && near(g2.folds[1], 157.5) && near(g2.hinges[0], 140) && near(g2.hinges[1], 165.5) &&
    near(g2.glue.x, 144) && near(g2.glue.w, 17.5) && near(g2.safe.back.w, 148 - 10 - 10) && near(g2.safe.front.x, 167.5) && near(g2.safe.spine.x, 150) && near(g2.safe.spine.w, 5.5) && near(g2.bleed.w, 315.5), g2);
  var g0 = COVER.coverGeometry({ widthMm: 210, heightMm: 297, spineMm: 0, bleedMm: 3 }), gn = COVER.coverGeometry({ widthMm: 210, heightMm: 297, spineMm: 2, bleedMm: 3 });
  var bad2 = COVER.coverGeometry({ widthMm: 'x', heightMm: -5, spineMm: NaN, bleedMm: null });
  check('3.9 no spine (saddle stitch): both folds at W, the spine panel 0 wide; a spine narrower than its safe margins: a 0-wide safe zone at its middle; sizes that are not numbers count as 0',
    g0.folds[0] === 210 && g0.folds[1] === 210 && g0.panels.spine.w === 0 && g0.widthMm === 420 && g0.safe.spine.w === 0 && g0.safe.spine.x === 210 &&
    gn.safe.spine.w === 0 && near(gn.safe.spine.x, 211) && bad2.widthMm === 0 && bad2.heightMm === 0 && bad2.spineMm === 0 && bad2.bleedMm === 0 &&
    Object.keys(bad2.safe).every(function (k) { return bad2.safe[k].w >= 0 && bad2.safe[k].h >= 0; }));
  var b = BOOKS[0], gb = COVER.coverGeometryOf(b), sp = COVER.spineWidthMm(b.pages.length, b.printSettings).spineMm;
  var gov = COVER.coverGeometryOf(Object.assign({}, b, { cover: { kind: 'softcover', outside: b.pages[0], layoutSpineMm: 1, spineOverrideMm: 17.25, hingeMm: 7 } }));
  check('3.10 coverGeometryOf(book): the book\'s page size and bleed, the spine from its pages and print settings (a cover\'s override and hinge when it has them)',
    near(gb.spineMm, sp) && gb.panels.back.w === b.dimensions.widthMm && gb.heightMm === b.dimensions.heightMm && gb.bleedMm === b.dimensions.bleedMm && gb.safeMm === b.dimensions.safeAreaMm &&
    gov.spineMm === 17.25 && gov.hingeMm === 7 && near(gov.folds[1] - gov.folds[0], 17.25), [gb.spineMm, sp]);
  check('3.11 the editor\'s copy is the shared file itself (bundled): the same geometry', json(X.bundledGeometry({ widthMm: 200, heightMm: 250, spineMm: 14.2, bleedMm: 3 })) === json(g));

  var HASH = fs.readFileSync(path.join(APP, 'source-hash.cjs'), 'utf8'), WRAP = src('services/bookCover.ts'), DIM = src('engines/dimensionEngine.ts');
  var all = [];
  (function walk(dir) { fs.readdirSync(dir).forEach(function (nme) { var p = path.join(dir, nme); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(nme)) all.push({ f: p, s: fs.readFileSync(p, 'utf8') }); }); })(path.join(APP, 'src'));
  check('3.12 the editor takes in functions/lib/book-cover.js itself (as book-rules.js), a change to it makes the build stale, and no second copy of the spine sum is left',
    /import cover from '\.\.\/\.\.\/\.\.\/functions\/lib\/book-cover\.js';/.test(WRAP) && /join\(root, '\.\.', 'functions', 'lib', 'book-cover\.js'\)/.test(HASH) &&
    /return spineWidthMm\(pageCount, print\);/.test(DIM) && /import \{ spineWidthMm \} from '\.\.\/services\/bookCover';/.test(DIM) &&
    !all.some(function (x) { return /Math\.ceil\(Math\.max\(2, pageCount\) \/ 2\)/.test(x.s); }));
})();

/* ---------- 4 migrateBook: a no-op, wired where the plan says ---------- */
(function () {
  var bad = [];
  BOOKS.forEach(function (b, i) {
    var before = json(b), once = COVER.migrateBook(b), twice = COVER.migrateBook(once), bundled = X.bundledMigrate(b);
    if (once !== b || twice !== b || bundled !== b || json(b) !== before || !b.cover || b.formatVersion !== COVER.FORMAT_VERSION) bad.push(i);
  });
  var odd = [null, undefined, 'x', 7, [], {}];
  check('4.1 migrateBook returns every template book itself, unchanged, once and twice (the bundled copy too): made in the current format (A: a cover, the format version)', bad.length === 0, bad);
  check('4.2 …and anything that is not a book as it is', odd.every(function (v) { return COVER.migrateBook(v) === v; }) && typeof COVER.FORMAT_VERSION === 'number' && X.FORMAT_VERSION === COVER.FORMAT_VERSION);

  /* the server: assemble() and saveBook() */
  var API = fs.readFileSync(path.join(__dirname, 'api-books.js'), 'utf8');
  var T = require('./api-books')._test;
  var seen = [], real = COVER.migrateBook;
  COVER.migrateBook = function (bk) { seen.push(bk); return real(bk); };
  var stored, sp;
  try {
    sp = T.splitBook(BOOKS[2]);
    var byId = {}; sp.parts.forEach(function (p) { byId[p.id] = p.data; });
    stored = T.assemble(BOOKS[2].id, { name: sp.name, status: sp.status, core: sp.core, parts: sp.parts.map(function (p) { return { k: p.key, id: p.id }; }) }, byId);
  } finally { COVER.migrateBook = real; }
  check('4.3 the server runs it on every book it puts together (assemble) and on each book before it is saved (saveBook)',
    seen.length === 1 && seen[0] === stored && stored.pages.length === BOOKS[2].pages.length &&
    /var COVER = require\('\.\/book-cover'\);/.test(API) && /return COVER\.migrateBook\(book\);\n\}/.test(API) &&
    /function saveBook\(fb, who, book, baseRev, opts\) \{\n\s*opts = opts \|\| \{\};\n[\s\S]{0,240}book = COVER\.migrateBook\(book\);\n\s*var split;\n\s*try \{ split = splitBook\(book\); \}/.test(API));
  var SAMPLE = src('data/sampleProject.ts'), UNL = src('engines/unlimitedTemplateEngine.ts'), LIB = src('engines/templateLibrary.ts'), APPX = src('App.tsx'), HIST = src('components/VersionHistoryModal.tsx');
  check('4.4 the editor runs it on each book made from a template (built-in, generated, saved) and on a version restored; a version keeps the cover when the book has one',
    /return dressTemplateCover\(migrateBook\(softcoverBinding\(applyPremiumTemplate\(\{/.test(SAMPLE) && /\}, tpl\.id\)\)\)\);\n\}\n\nexport function createInitialSampleProject/.test(SAMPLE) &&
    /return dressTemplateCover\(migrateBook\(softcoverBinding\(applyPremiumTemplate\(\{/.test(UNL) && /export function bookFromTemplate\([^)]*\): BookProject \{\n\s*const b = clone\(saved\);\n\s*return dressTemplateCover\(migrateBook\(softcoverBinding\(\{/.test(LIB) &&
    /if \(ver\.snapshot\.cover !== undefined\) restored\.cover = structuredClone\(ver\.snapshot\.cover\);\n\s*else delete restored\.cover;\n\s*return migrateBook\(restored\);/.test(APPX) &&
    /\.\.\.\(project\.cover !== undefined \? \{ cover: project\.cover \} : \{\}\),/.test(HIST));
  var saved = X.bookPayload(BOOKS[4]);
  var made = X.bookFromTemplate(saved.book, { id: 'proj_qa', now: '2026-12-01T00:00:00.000Z', name: 'QA' });
  check('4.5 a book made from a saved template is as before, its cover and format version kept (A: SavedBook carries the cover)', made.id === 'proj_qa' && made.pages.length === BOOKS[4].pages.length &&
    json(made.cover) === json(BOOKS[4].cover) && made.formatVersion === COVER.FORMAT_VERSION);
})();

/* ---------- 5 book-rules.js: pageChanges, mergePage, pagesOf ---------- */
/* the merge fixture: base, mine and theirs of a three-page book, each side changing content and design, both changing
   some of the same things */
function fr(id, extra) {
  return Object.assign({ id: id, name: 'Frame ' + id, type: 'text', xMm: 10, yMm: 10, widthMm: 50, heightMm: 20, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    text: 'Words of ' + id, textStyle: { fontFamily: 'Lora', fontSizePt: 10 } }, extra || {});
}
function pg(id, els, extra) { return Object.assign({ id: id, orderIndex: 0, label: 'Page ' + id, role: 'editorial_text', backgroundColor: '#FFFFFF', elements: els }, extra || {}); }
function bk(pages, extra) {
  return Object.assign({ id: 'qa_seams', name: 'Seams', subtitle: '', pages: pages, masterPages: [{ id: 'm1', name: 'M', role: 'editorial_text', backgroundColor: '#FFFFFF', elements: [fr('ma')] }],
    contentSections: [{ id: 's1', title: 'One', kind: 'body', body: 'x', orderIndex: 0 }], imageAssets: [], chapters: [], dimensions: { widthMm: 200, heightMm: 250 },
    designSystem: { name: 'D' }, printSettings: { bindingType: 'perfect' }, customDimensionPresets: [], createdAt: '0', updatedAt: '1' }, extra || {});
}
function fixture() {
  var base = bk([pg('p1', [fr('a'), fr('b', { xMm: 20 }), fr('c', { type: 'image', image: { src: '/x.jpg', zoom: 1, focalX: 50, focalY: 50, fit: 'cover', alt: 'x', brightness: 100 } })]),
    pg('p2', [fr('d')]), pg('p3', [fr('e')])]);
  var mine = JSON.parse(JSON.stringify(base));
  mine.pages[0].elements[0].text = 'Mine changed the words';
  mine.pages[0].elements[1].xMm = 30;
  mine.pages[0].elements[2].image.focalX = 20;
  mine.pages[0].elements.push(fr('f', { zIndex: 4 }));
  mine.pages[1].backgroundColor = '#EEEEEE';
  mine.pages.splice(2, 0, pg('p4', [fr('g')]));
  mine.name = 'Seams (mine)';
  mine.updatedAt = '2';
  var theirs = JSON.parse(JSON.stringify(base));
  theirs.pages[0].elements[0].xMm = 12;
  theirs.pages[0].elements[1].xMm = 40;
  theirs.pages[0].elements[2].image.brightness = 90;
  theirs.pages[0].elements = [theirs.pages[0].elements[1], theirs.pages[0].elements[0], theirs.pages[0].elements[2]];
  theirs.pages[1].elements[0].text = 'Theirs changed d';
  theirs.pages[1].backgroundColor = '#DDDDDD';
  theirs.pages.splice(2, 1);
  theirs.contentSections[0].body = 'theirs';
  theirs.updatedAt = '3';
  return { base: base, mine: mine, theirs: theirs };
}
function outcome(R, f) {
  var m = R.mergeBooks(f.base, f.mine, f.theirs);
  var choices = {}; m.conflicts.forEach(function (c, i) { choices[c.id] = i % 2 === 0 ? 'mine' : 'theirs'; });
  return {
    mineChanges: R.designChanges(f.base, f.mine),
    theirChanges: R.designChanges(f.base, f.theirs),
    merged: m.merged,
    conflicts: m.conflicts,
    resolved: R.resolveConflicts(m.merged, m.conflicts, choices),
    allMine: R.resolveConflicts(m.merged, m.conflicts, m.conflicts.reduce(function (o, c) { o[c.id] = 'mine'; return o; }, {}))
  };
}
(function () {
  var F = fixture(), o = outcome(RULES, F);
  /* the outcome under book-rules.js as it was before phase 0 (66e0085): its JSON's sha-256 */
  var OLD_OUTCOME = 'a762f014fe3cb271f9a0bf60cdb70a4f22d6076eb7370ceb7e8194a5640ad821';
  check('5.1 the merge fixture comes out exactly as under the old book-rules.js: the design changes, the merged book, the conflicts and both resolutions',
    crypto.createHash('sha256').update(json(o)).digest('hex') === OLD_OUTCOME);
  check('5.2 …which says: mine moved b, added f, changed p2\'s background and added p4 with a frame of its own; theirs moved b and a, changed c\'s photo effects and p2\'s background',
    json(o.mineChanges) === json(['"Page p1": frame "Frame b" — its position changed', '"Page p1": a frame "Frame f" was added', '"Page p2": its background changed',
      'new "Page p4" has a frame "Frame g" that is not one of the book\'s layouts']) &&
    json(o.theirChanges) === json(['"Page p1": frame "Frame b" — its position changed', '"Page p1": frame "Frame a" — its position changed', '"Page p1": frame "Frame c" — its photo effects changed',
      '"Page p2": its background changed']), [o.mineChanges, o.theirChanges]);
  check('5.3 …three conflicts (b\'s position, c\'s photo, p2\'s background), theirs held until chosen; each side\'s own changes kept; p3 gone, p4 in',
    json(o.conflicts.map(function (c) { return [c.id, c.kind, c.pageId, c.elementId || null, c.field]; })) === json([['c1', 'frame', 'p1', 'b', 'xMm'], ['c2', 'frame', 'p1', 'c', 'image'], ['c3', 'page', 'p2', null, 'backgroundColor']]) &&
    json(o.merged.pages.map(function (p) { return [p.id, p.backgroundColor, p.elements.map(function (e) { return e.id + ':' + e.xMm + ':' + (e.text || ''); })]; })) ===
      json([['p1', '#FFFFFF', ['b:40:Words of b', 'a:12:Mine changed the words', 'c:10:Words of c', 'f:10:Words of f']], ['p2', '#DDDDDD', ['d:10:Theirs changed d']], ['p4', '#FFFFFF', ['g:10:Words of g']]]) &&
    json(o.resolved.pages.map(function (p) { return [p.id, p.backgroundColor, p.elements.map(function (e) { return e.id + ':' + e.xMm; })]; })) ===
      json([['p1', '#FFFFFF', ['b:30', 'a:12', 'c:10', 'f:10']], ['p2', '#EEEEEE', ['d:10']], ['p4', '#FFFFFF', ['g:10']]]));

  /* pageChanges composes designChanges: for pages on both sides, the sentences are exactly that page's */
  var composed = function (before, after) {
    var old = {}; before.pages.forEach(function (p) { old[p.id] = p; });
    var out = [];
    after.pages.forEach(function (p, i) { if (old[p.id]) Array.prototype.push.apply(out, RULES.pageChanges(old[p.id], p, p.label ? '"' + p.label + '"' : 'page ' + (i + 1))); });
    return out;
  };
  var onlyKept = function (list) { return list.filter(function (w) { return !/^new /.test(w); }); };
  var books = BOOKS.slice(0, 12).map(function (b, i) {
    var after = JSON.parse(JSON.stringify(b));
    after.pages.forEach(function (p, k) {
      p.elements.forEach(function (e, j) { if ((j + k + i) % 3 === 0) e.xMm += 1.5; if ((j + k) % 4 === 1 && typeof e.text === 'string') e.text += ' more'; });
      if (k % 5 === 2) p.backgroundColor = '#123456';
      if (k % 7 === 3 && p.elements.length) p.elements.pop();
    });
    return [b, after];
  });
  check('5.4 pageChanges(before, after, name) gives each page\'s own sentences: on the fixture and on 12 template books edited, designChanges is exactly them (and the new pages\')',
    json(onlyKept(o.mineChanges)) === json(composed(F.base, F.mine)) && json(o.theirChanges) === json(composed(F.base, F.theirs)) &&
    books.every(function (x) { var d = RULES.designChanges(x[0], x[1]); return d.length > 0 && json(d) === json(composed(x[0], x[1])); }) &&
    json(RULES.pageChanges(F.base.pages[0], F.base.pages[0], 'x')) === '[]');
  /* mergePage is mergeBooks's page: on the fixture and on template books */
  var viaPage = function (base, mine, theirs, merged) {
    var B = {}, M = {}, T = {}, found = [], out = [];
    base.pages.forEach(function (p) { B[p.id] = p; }); mine.pages.forEach(function (p) { M[p.id] = p; }); theirs.pages.forEach(function (p) { T[p.id] = p; });
    merged.pages.forEach(function (p, idx) {
      if (!(B[p.id] && M[p.id] && T[p.id])) return;
      var mine1 = M[p.id];
      var page = RULES.mergePage(B[p.id], mine1, T[p.id], mine1.label ? '"' + mine1.label + '"' : 'page ' + (idx + 1), function (c) { c.id = 'c' + (found.length + 1); found.push(c); });
      page.orderIndex = idx;
      out.push(json(page) === json(p));
    });
    return { same: out.every(Boolean) && out.length > 0, conflicts: found };
  };
  var vp = viaPage(F.base, F.mine, F.theirs, o.merged);
  var bookMerges = BOOKS.slice(0, 8).map(function (b) {
    var mine = JSON.parse(JSON.stringify(b)), theirs = JSON.parse(JSON.stringify(b));
    mine.pages.forEach(function (p, k) { if (k % 2 === 0 && p.elements[0]) p.elements[0].xMm += 2; if (p.elements[1] && typeof p.elements[1].text === 'string') p.elements[1].text = 'mine'; });
    theirs.pages.forEach(function (p, k) { if (k % 3 === 0 && p.elements[0]) p.elements[0].xMm += 4; if (k % 2 === 1) p.backgroundColor = '#ABCDEF'; });
    var mg = RULES.mergeBooks(b, mine, theirs);
    var v = viaPage(b, mine, theirs, mg.merged);
    return v.same && json(v.conflicts.map(function (c) { return [c.kind, c.pageId, c.elementId, c.field, c.label]; })) === json(mg.conflicts.map(function (c) { return [c.kind, c.pageId, c.elementId, c.field, c.label]; }));
  });
  check('5.5 mergePage(base, mine, theirs, name, conflict) is mergeBooks\'s own page merge: the same pages and the same conflicts, on the fixture and on 8 template books merged',
    vp.same && json(vp.conflicts.map(function (c) { return c.field; })) === json(['xMm', 'image', 'backgroundColor']) && bookMerges.every(Boolean), bookMerges);
  var RS = fs.readFileSync(path.join(__dirname, 'book-rules.js'), 'utf8');
  check('5.6 pagesOf(book) is the book\'s pages ([] for none), and resolveConflicts finds a conflict\'s page through it',
    RULES.pagesOf(F.base) === F.base.pages && json(RULES.pagesOf({})) === '[]' && json(RULES.pagesOf(null)) === '[]' &&
    /var page = pagesOf\(book\)\.filter\(function \(p\) \{ return p && p\.id === c\.pageId; \}\)\[0\];/.test(RS) &&
    /Array\.prototype\.push\.apply\(out, pageChanges\(was, p, pageName\(p, i\)\)\);/.test(RS) && /return mergePage\(b, m, t, pageName\(m, idx\), conflict\);/.test(RS));
})();

/* ---------- 6 the PDF: createJob, drawSheet, drawChart; frames moved by dxMm; folds ---------- */
var PDFCHECKS = (async function () {
  X.setPdfEnvironment({ fonts: { browserFaces: function () { return []; }, get: function () { return Promise.resolve({ status: 404, json: { code: 'font-family', error: 'none' } }); } },
    images: { open: function () { return Promise.reject(new Error('no photos here')); }, render: function () { return Promise.reject(new Error('no')); }, close: function () {}, rasterizeSvg: function () { return Promise.reject(new Error('no')); } },
    prepareFonts: function () { return Promise.resolve(); }, now: function () { return new Date('2026-12-01T10:00:00Z'); } });
  var box = { id: 'sq', name: 'Box', type: 'shape', xMm: 30, yMm: 40, widthMm: 20, heightMm: 10, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    shape: { shapeKind: 'rectangle', fill: '#123456', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } };
  var dim = { widthMm: 100, heightMm: 80, bleedMm: 3, orientation: 'landscape', rotation: 0, margins: { top: 5, bottom: 5, inner: 5, outer: 5 }, gutterMm: 0, safeAreaMm: 5, columns: 1, columnGapMm: 0, baselineGridMm: 4, spreadMode: 'single' };
  var page = { id: 'pp', orderIndex: 0, label: 'P', role: 'blank', backgroundColor: '#FFFFFF', elements: [box] };
  var opts = { mode: 'print', pages: 'all', spreads: false, marks: { crop: true, bleed: false, registration: false, slug: false }, targetPpi: 300 };
  async function sheetPdf(sheet) {
    var doc = await X.PDFDocument.create({ updateMetadata: false });
    var job = await X.createJob(doc, opts, [sheet]);
    await X.drawSheet(job, sheet, { paper: '#FFFFFF', bookName: 'QA', date: '1 Dec 2026', pageLabel: function () { return 'Page 1'; } });
    var d2 = await X.PDFDocument.load(await doc.save());
    var pg0 = d2.getPages()[0], c = pg0.node.get(X.PDFName.of('Contents'));
    var lookup = function (v) { return v instanceof X.PDFRef ? d2.context.lookup(v) : v; };
    var streams = lookup(c) instanceof X.PDFArray ? lookup(c).asArray() : [c];
    return streams.map(function (s) { return Buffer.from(X.decodePDFRawStream(lookup(s)).decode()).toString('latin1'); }).join('\n');
  }
  var placed = function (dx) { return { index: 0, number: 1, page: page, dim: dim, side: 'single', ox: 0, frames: [{ el: box, ownerPageId: 'pp', dxMm: dx, ghost: dx !== 0 }] }; };
  var plain = await sheetPdf({ pages: [placed(0)], trimW: 100, trimH: 80 });
  var moved = await sheetPdf({ pages: [placed(-12.5)], trimW: 100, trimH: 80 });
  var folded = await sheetPdf({ pages: [placed(0)], trimW: 100, trimH: 80, folds: [45, 55] });
  check('6.1 createJob and drawSheet make a sheet on their own (what the cover\'s PDF and a chart\'s PDF will use): the box is drawn, no dashes, no move',
    /30 40 20 10 re/.test(plain) && !/\[[^\]]*\d[^\]]*\] 0 d/.test(plain) && !/1 0 0 1 -12\.5 0 cm/.test(plain), plain.slice(0, 400));
  check('6.2 a frame drawn dxMm from its owner\'s place is moved by exactly that (and only it)', /1 0 0 1 -12\.5 0 cm/.test(moved) && /30 40 20 10 re/.test(moved));
  var foldLines = (folded.match(/\[ 1 0\.75 \] 0 d([\s\S]*?)\[ \] 0 d/) || [])[1] || '';
  var margin = 3 + 12; /* the bleed and the slug room (print mode, a mark on) */
  var at = function (x) { return (foldLines.match(new RegExp('(^|\\n)' + x + ' (10 m\\n' + x + ' 5|100 m\\n' + x + ' 105) l', 'g')) || []).length; };
  check('6.3 a sheet\'s folds are marked as the crop marks are (outside the bleed, 5 mm long), dashed, top and bottom: two at each fold, none on a sheet without folds',
    /\[ 1 0\.75 \] 0 d/.test(folded) && !/\[ 1 0\.75 \] 0 d/.test(plain) && at(margin + 45) === 2 && at(margin + 55) === 2 && (foldLines.match(/ m\n/g) || []).length === 4, foldLines.slice(0, 300));
  check('6.4 drawChart is exported for a chart\'s own PDF (IDML links)', typeof X.drawChart === 'function' && X.drawChart.length === 4);
})();

/* ---------- 7 the drawers' wiring ---------- */
(function () {
  var CANVAS = src('components/BookCanvas.tsx'), PREVIEW = src('components/PagePreview.tsx'), EXP = src('engines/exportEngine.ts'), PDF = src('engines/pdfEngine.ts'), TURN = src('components/PageTurn.tsx'),
    APPX = src('App.tsx'), LSM = src('components/LayoutSuggestionsModal.tsx'), TPV = src('components/TemplatePreview.tsx'), MINE = src('components/MyTemplatesSection.tsx'), TYPES = src('types/bookstudio.ts');
  var clean = CANVAS.slice(CANVAS.indexOf('export const CleanPage = React.memo('), CANVAS.indexOf('interface BookCanvasProps'));
  check('7.1 every page drawer calls drawnPage: the canvas (its pages and the turning leaf), CleanPage alone, the previews, the page images, the PDF\'s sheets',
    /drawnPage\(project, vp\.ref \|\| pageRef\(vp\.page\.id\), vp\.page\)/.test(CANVAS) && /const drawn = shownPages\[shownAt\];/.test(CANVAS) && /frames=\{d\.frames\}\n\s*dim=\{d\.dim\}/.test(CANVAS) &&
    /drawnPage\(\{ pages: \[page\], dimensions: bookDimensions \}, pageRef\(page\.id\), page\)/.test(clean) &&
    /drawnPage\(\{ pages, dimensions \}, pageRef\(page\.id\), page\)/.test(PREVIEW) && /frames=\{framesIn\(pages, i, template\.dimensions\)\}/.test(PREVIEW) &&
    /frames=\{own \? framesIn\(own, i \+ 1, size\) : all \? framesIn\(all, firstNumber - 1 \+ i, size\) : framesIn\(pages, i, size\)\}/.test(PREVIEW) &&
    /const drawn = drawnPage\(project, pageRef\(page\.id\), page\)!;/.test(EXP) && /drawnPage\(project, pageRef\(project\.pages\[i\]\.id\), project\.pages\[i\]\)/.test(PDF) &&
    /frames=\{drawnPage\(project, pageRef\(page\.id\), page\)\?\.frames\}/.test(LSM) && (TPV.match(/book=\{pages\}/g) || []).length === 2 && /book=\{view\.pages\}/.test(MINE));
  check('7.2 no drawer draws straight from page.elements any more (the canvas, CleanPage, the previews, the page images, the PDF)',
    !/\[\.\.\.page\.elements\]/.test(CANVAS + PREVIEW + EXP + PDF) && !/page\.elements\s*\n?\s*\.filter\(\(el\) => !el\.hidden/.test(CANVAS) && !/page\.elements/.test(clean) &&
    !/page\.elements/.test(PREVIEW) && !/page\.elements/.test(PDF) && (EXP.match(/page\.elements/g) || []).length === 1 && /for \(const el of page\.elements\) \{\n\s*if \(el\.hidden \|\| !TEXT_TYPES/.test(EXP) &&
    /drawn\.frames\n\s*\.filter\(\(f\) => !f\.el\.hidden\)\n\s*\.sort\(\(a, b\) => a\.el\.zIndex - b\.el\.zIndex\)\n\s*\.map\(\(\{ el, ownerPageId, dxMm \}\) => \{/.test(CANVAS) &&
    /shownPages\.forEach\(\(d, i\) => \{[\s\S]{0,200}for \(const f of d\.frames\) \{\n\s*if \(f\.el\.hidden \|\| !\(selectedElementIds\.includes\(f\.el\.id\) \|\| croppingImageId === f\.el\.id\)\) continue;/.test(CANVAS) &&
    /const frames = placed\.frames\.filter\(\(f\) => !f\.el\.hidden\)/.test(PDF) && /for \(const \{ el \} of placed\.frames\)/.test(PDF));
  check('7.3 each frame is drawn dxMm from its owner\'s place: the canvas, its selection, CleanPage, the previews, the images, the PDF',
    (CANVAS.match(/left: `\$\{\(el\.xMm \+ dxMm\) \* pxPerMm\}px`,/g) || []).length === 2 && /left: `\$\{\(leftMm \+ el\.xMm \+ dxMm\) \* pxPerMm\}px`,/.test(CANVAS) && /left: \(el\.xMm \+ dxMm\) \* pxPerMm,/.test(PREVIEW) &&
    /ctx\.translate\(Math\.sign\(dxMm\) \* Math\.round\(Math\.abs\(dxMm\) \* pxPerMm\), 0\);/.test(EXP) && /d\.translate\(dxMm, 0\);/.test(PDF));
  check('7.4 the canvas\'s frame handlers get (ownerPageId, dxMm): changes, selection, guides and the frame menu go to the page that holds the frame',
    /onMouseDown=\{\(e\) => pressFrame\(e, page, dim, el, ownerPageId, dxMm\)\}/.test(CANVAS) && /onMouseDown=\{\(e\) => startResize\(e, page, el, h, ownerPageId, dxMm\)\}/.test(CANVAS) &&
    /onMouseDown=\{\(e\) => startRotate\(e, page, el, ownerPageId, dxMm\)\}/.test(CANVAS) && (CANVAS.match(/openFrameMenu\(e, page, el, ownerPageId\)/g) || []).length === 3 &&
    /startElementDrag\(e, page, dim, el, ownerPageId, dxMm\);/.test(CANVAS) && /let curOwner = ownerPageId;/.test(CANVAS) && /onUpdateElements\(curOwner, patches, false\)/.test(CANVAS) &&
    /onUpdateElement\(ownerPageId, el\.id, patch, false\);/.test(CANVAS) && /onUpdateElement\(ownerPageId, el\.id, \{ rotation:/.test(CANVAS) &&
    /onDropImageOnPage\(ownerPageId, asset, el\.xMm, el\.yMm, el\.id\)/.test(CANVAS) && /onFrameContextMenu\(\{ pageId: ownerPageId,/.test(CANVAS) &&
    /const owner = ownerPageId === page\.id \? page : findPage\(project, ownerPageId\) \|\| page;/.test(CANVAS) &&
    /extraLines: \[\.\.\.coverSnapLines\(project, pageId\), \.\.\.spreadSnapLines\(project, pageId\)\],/.test(CANVAS));
  check('7.5 the turning leaf and the view use each page\'s reading index (PageTurn\'s VisiblePage.readingIndex); App gives it',
    /readingIndex: number;/.test(TURN) && /ref\?: PageRef;/.test(TURN) && /return \{ index: vp\.readingIndex, w: d\.widthMm \* pxPerMm, h: d\.heightMm \* pxPerMm \};/.test(CANVAS) &&
    /const firstShownIndex = visiblePages\.length \? visiblePages\[0\]\.readingIndex : -1;/.test(CANVAS) && /viewModeOf\(visiblePages\.length, firstShownIndex, readingCount,/.test(CANVAS) &&
    (APPX.match(/readingIndex: at\((activePage|left|right)\)/g) || []).length === 3);
  var mapped = (APPX.match(/mapPage\(proj, /g) || []).length;
  check('7.6 App changes a page by its id through mapPage and finds one through findPage, never by mapping or searching the pages list itself',
    mapped >= 18 && !/pages: proj\.pages\.map\(/.test(APPX) && !/activeProject\.pages\.find\(\(p\) => p\.id ===/.test(APPX) && !/activeProject\.pages\.some\(\(p\) => p\.id === activePageId\)/.test(APPX) &&
    (APPX.match(/findPage\(activeProject, /g) || []).length >= 5, mapped);
  check('7.7 the new fields are all optional: the cover, the format version, a version\'s cover, a spread frame, the crossover and overlap; the inside back cover role',
    /cover\?: BookCover \| null;\n\s*\/\*\*[^]*?formatVersion\?: number;/.test(TYPES) && /export interface BookCover \{\n\s*kind: 'softcover';\n[\s\S]*?outside: BookPage;\n\s*insideFront\?: BookPage;\n\s*insideBack\?: BookPage;/.test(TYPES) &&
    /layoutSpineMm: number;[\s\S]*?spineOverrideMm\?: number;[\s\S]*?hingeMm\?: number;[\s\S]*?glueMm\?: number;/.test(TYPES) && /spread\?: true;/.test(TYPES) &&
    /crossoverMm\?: number;/.test(TYPES) && /spreadOverlapMm\?: number;/.test(TYPES) && /\| 'inside_back_cover'/.test(TYPES) && (TYPES.match(/cover\?: BookCover \| null;/g) || []).length === 2);
})();

PDFCHECKS.then(function () {
  process.stdout.write('books-seams: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}, function (err) {
  process.stderr.write('FAIL the PDF checks threw — ' + (err && err.stack || err) + '\n');
  process.stdout.write('books-seams: ' + passed + ' passed, ' + (failed + 1) + ' failed\n');
  process.exit(1);
});
