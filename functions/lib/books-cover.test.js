// node functions/lib/books-cover.test.js — Books batch 2, A: the softcover cover section (docs/bookstudio/BATCH2-PLAN.md).
//   1 migration (functions/lib/book-cover.js migrateBook) on every real template book, as a book saved before the cover
//     existed (the editor bundled with migrateBook switched off makes it): every inner page keeps its index, side, folio
//     and object; the count stays even; the front and back covers become the outside wrap (front x + W + S); the
//     manuscript's links follow; twice is once, ids are fixed; the old book and its migrated copy have no design change;
//     a book with no front cover gets cover: null and a Designer's "Add a cover";
//   2 the server: a stored old book is put together migrated, a book with a cover is stored and put together as it is
//     (its own part), cover: null is kept, the page count is the inner pages', the activity log names the cover;
//   3 rights: words, photos and chart data on the cover are content; the cover's settings, inside pages and frames'
//     places are design and named; a Content editor adding pages makes no design change and the spine grows;
//   4 the spine moves the frames (back 0, spine half, front whole, across the wrap stretches, turned frames by their
//     centre), the stored layout kept for a content change and written back for a Designer's;
//   5 reading order: front cover, inside front, page 1 …, inside back, back cover; reading indexes agree with
//     pageTurn.handOf; panels drawn alone; a page-number frame on the cover draws nothing;
//   6 checks: pre-export (no cover, binding, spine words, folds, hinge, glue; inner pages counted) and the design check;
//   7 merges and conflicts on cover frames;
//   8 Pour and Auto-Flow never write into the cover; Auto-Flow's opt-in fills only the cover's words;
//   9 templates: dressed spine and half-title; saved books carry the cover;
//  10 the cover PDF (outside wrap and inside wrap: boxes, bleed, crop and fold marks, glue warning) and the inner PDF
//     (page 1 first, on a right-hand page; no cover sheet). COVER_SAMPLE_DIR=… writes both PDFs of a real template book.
// No browser, no network. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var COVER = require('./book-cover');
var RULES = require('./book-rules');
var API = require('./api-books')._test;
var near = function (a, b, e) { return Math.abs(a - b) <= (e === undefined ? 1e-6 : e); };
var json = function (v) { return JSON.stringify(v); };
var clone = function (v) { return JSON.parse(JSON.stringify(v)); };
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }

/* ---------- the editor's engines, bundled in memory with its own esbuild; OLD: as an editor before the cover made books
   (migrateBook switched off, so a template's book keeps its front and back cover pages) ---------- */
var ENTRY = [
  "export * from './engines/pageFaces';",
  "export * from './engines/coverWrap';",
  "export * from './engines/coverKit';",
  "export { coverSheets, exportCoverPdf, coverPdfFileName } from './engines/coverPdf';",
  "export { createProjectFromBookTemplate } from './data/sampleProject';",
  "export { BUILTIN_BOOK_TEMPLATES } from './data/bookTemplates';",
  "export { handOf } from './engines/pageTurn';",
  "export { spreadOf } from './engines/spreadFrames';",
  "export { exportBookPdf, setPdfEnvironment } from './engines/pdfEngine';",
  "export { PDFDocument, PDFName, PDFArray, PDFRef, PDFNumber, decodePDFRawStream } from 'pdf-lib';",
  "export { setMeasure, estimateMeasure } from './engines/textMeasure';",
  "export { drawnTextOf } from './engines/textEngine';",
  "export { runPreflightCheck } from './engines/preflightEngine';",
  "export { checkDesign, groupFindings } from './engines/designCheck';",
  "export { planPour, pageFromLayout, insertPagesAfter, collectPlaceholderTexts } from './engines/pourEngine';",
  "export { planAutoFlow, extractLayoutSchemaForAutoFlow } from './engines/autoFlowEngine';",
  "export { bookPayload, bookFromTemplate } from './engines/templateLibrary';",
  "export { migrateBook as bundledMigrate, spineOf } from './services/bookCover';"
].join('\n');
var SOFTCOVER_HEAD = /(function softcoverBinding\d*\(book\) \{\n\s*)/;
var MIGRATE_HEAD = /(function migrateBook\d*\(book\) \{\n\s*)(if \(!isObj\(book\) \|\| !Array\.isArray\(book\.pages\)\) return book;)/;
function load(old) {
  var out = esbuild.buildSync({ stdin: { contents: ENTRY, resolveDir: path.join(APP, 'src'), loader: 'ts', sourcefile: 'cover-entry.ts' }, bundle: true, write: false,
    format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
  var text = out.outputFiles[0].text;
  /* the old editor: the shared migrateBook switched off (a template's book keeps its cover pages, as books were saved) */
  if (old) {
    if (!MIGRATE_HEAD.test(text)) throw new Error('migrateBook not found in the bundle');
    text = text.replace(MIGRATE_HEAD, '$1return book;\n$2');
    /* and a template's book keeps the template's binding, as books were made before the cover section (sewn hardcover) */
    if (!SOFTCOVER_HEAD.test(text)) throw new Error('softcoverBinding not found in the bundle');
    text = text.replace(SOFTCOVER_HEAD, '$1return book;\n');
  }
  var file = path.join(APP, 'src', old ? 'cover-old-entry.js' : 'cover-entry.js');
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(APP);
  m._compile(text, file);
  m.exports.setMeasure(m.exports.estimateMeasure);
  return m.exports;
}
var X = load(false), O = load(true);
check('0.1 the cover engines bundle and load: coverWrap, coverKit, coverPdf, and the editor as it was before the cover (for old books)',
  ['drawnCoverPage', 'mapCoverPage', 'coverSnapLines', 'dressTemplateCover', 'withCover', 'exportCoverPdf', 'coverSheets', 'readingGroupAt'].every(function (n) { return typeof X[n] === 'function'; }) &&
  typeof O.createProjectFromBookTemplate === 'function');

/* the template books: as an old editor saved them (B0), migrated (M), and as the editor makes them now (N) */
var TPL = X.BUILTIN_BOOK_TEMPLATES;
var OLD = TPL.map(function (t) { return O.createProjectFromBookTemplate(t.id); });
var MIG = OLD.map(function (b) { return COVER.migrateBook(b); });
var NOW = TPL.map(function (t) { return X.createProjectFromBookTemplate(t.id); });
check('0.2 every template (' + TPL.length + ') makes an old-format book with a front cover first and a back cover last', TPL.length >= 50 &&
  OLD.every(function (b) { return b.cover === undefined && b.pages[0].role === 'front_cover' && b.pages[b.pages.length - 1].role === 'back_cover'; }));

/* ---------- 1 migration ---------- */
(function () {
  var bad = { kept: [], side: [], count: [], wrap: [], links: [], twice: [], design: [], untouched: [], now: [] };
  OLD.forEach(function (b0, bi) {
    var before = json(b0), m = MIG[bi], N = b0.pages.length, W = b0.dimensions.widthMm, S = m.cover.layoutSpineMm, B = b0.dimensions.bleedMm;
    if (json(b0) !== before) bad.untouched.push(bi);
    /* every inner page: the very same page object at the same index, on the same side, with the same folio */
    for (var i = 1; i < N - 1; i++) {
      var p = b0.pages[i];
      if (m.pages[i] !== p) { bad.kept.push([bi, i]); continue; }
      var dOld = O.drawnPage(b0, O.pageRef(p.id)), dNew = X.drawnPage(m, X.pageRef(p.id));
      if (!dNew || dNew.side !== dOld.side || dNew.side !== (i % 2 === 0 ? 'right' : 'left') || dNew.number !== i + 1 || dNew.number !== dOld.number ||
        dNew.readingIndex % 2 !== i % 2 || dNew.readingIndex !== 2 + i) bad.side.push([bi, i]);
    }
    /* page 1 is blank in the front cover's place; the count is even (a blank in the back cover's place when needed) */
    var expect = N % 2 === 0 ? N : N - 1;
    if (m.pages.length !== expect || m.pages.length % 2 !== 0 || m.pages[0].id !== COVER.BLANK_PAGE_IDS.frontCover || m.pages[0].role !== 'blank' ||
      m.pages[0].elements.length !== 0 || (N % 2 === 0 && m.pages[N - 1].id !== COVER.BLANK_PAGE_IDS.backCover) || m.pages.some(function (q, k) { return q.role === 'front_cover' || q.role === 'back_cover'; }))
      bad.count.push([bi, N, m.pages.length]);
    /* the outside wrap: the front cover's id; the back cover's frames where they were, the front cover's moved W + S */
    var fc = b0.pages[0], bc = b0.pages[N - 1], els = m.cover.outside.elements, byId = {};
    els.forEach(function (e) { byId[e.id] = e; });
    var ok = m.cover.kind === 'softcover' && m.cover.outside.id === fc.id && m.cover.outside.backgroundColor === fc.backgroundColor &&
      near(S, COVER.spineWidthMm(m.pages.length, m.printSettings).spineMm) &&
      /* a photo or shape that ran into the page's bleed on the spine side is clipped at the fold (minor gaps, 1 Dec 2026) */
      fc.elements.every(function (e) {
        var w = byId[e.id], x = COVER.clipAtFold(Object.assign({}, e, { xMm: e.xMm + W + S }), W + S, 'front', B);
        return w && near(w.xMm, x.xMm, 1e-4) && near(w.widthMm, x.widthMm, 1e-4) && w.yMm === e.yMm && w.text === e.text;
      }) &&
      bc.elements.every(function (e) { var w = byId[e.id], x = COVER.clipAtFold(e, W, 'back', B); return w && w.xMm === e.xMm && w.yMm === e.yMm && near(w.widthMm, x.widthMm, 1e-4); }) &&
      els.length === fc.elements.length + bc.elements.length + (String(bc.backgroundColor).toLowerCase() !== String(fc.backgroundColor).toLowerCase() ? 1 : 0) &&
      json(els.map(function (e) { return e.zIndex; })) === json(els.map(function (e, k) { return k + 1; }));
    if (!ok) bad.wrap.push(bi);
    /* the manuscript's page links: every link names a page the book has (an inner page or the cover's) */
    var ids = {};
    m.pages.forEach(function (q) { ids[q.id] = 1; });
    ids[m.cover.outside.id] = 1;
    if ((m.contentSections || []).some(function (s) { return s.assignedPageId && !ids[s.assignedPageId]; })) bad.links.push(bi);
    /* twice is once; a second copy of the old book migrates to the very same book (fixed ids) */
    if (COVER.migrateBook(m) !== m || json(COVER.migrateBook(clone(b0))) !== json(m) || X.bundledMigrate(m) !== m) bad.twice.push(bi);
    /* the old book and its migrated copy: no design change, either way */
    if (RULES.designChanges(b0, m).length || RULES.designChanges(m, b0).length) bad.design.push([bi, RULES.designChanges(b0, m).slice(0, 2)]);
    /* the editor's own book: the same pages and cover, dressed (page 1 a half-title, the spine's background and title) */
    /* (it starts perfect-bound: the old book set to perfect binding, then migrated) */
    var n = NOW[bi], mp = COVER.migrateBook(X.softcoverBinding(clone(b0)));
    var dressed = n.cover && n.formatVersion === COVER.FORMAT_VERSION && n.pages.length === mp.pages.length &&
      n.pages.every(function (q, k) { return k === 0 ? q.id === mp.pages[0].id && q.role === 'title_page' && q.elements.length === 1 : json(q) === json(mp.pages[k]); }) &&
      mp.cover.outside.elements.every(function (e) { return n.cover.outside.elements.some(function (f) { return f.id === e.id && f.xMm === e.xMm && f.text === e.text; }); }) &&
      n.cover.outside.elements.some(function (f) { return f.id === 'cover_spine_background'; }) && n.cover.outside.elements.some(function (f) { return f.id === 'cover_spine_title' && f.rotation === 90; });
    if (!dressed) bad.now.push(bi);
  });
  check('1.1 every template book saved before the cover: the book handed in is never changed', bad.untouched.length === 0, bad.untouched);
  check('1.2 parity, side and folio kept for every template: every inner page is the same object at the same index, on the same side of the spine, with the same page number, its reading index 2 + its index',
    bad.kept.length === 0 && bad.side.length === 0, [bad.kept.slice(0, 5), bad.side.slice(0, 5)]);
  check('1.3 a blank page 1 in the front cover\'s place; a blank in the back cover\'s place when the count would be odd; the count always even; no cover pages among the pages',
    bad.count.length === 0, bad.count.slice(0, 5));
  check('1.4 the outside wrap keeps the front cover\'s id and colour; the back cover\'s frames where they were, the front cover\'s moved W + S (S = the spine of the inner pages); a different back colour becomes a frame under them; layers in order',
    bad.wrap.length === 0, bad.wrap);
  check('1.5 the manuscript\'s page links follow: every link names a page the book has', bad.links.length === 0, bad.links);
  check('1.6 migration gives the same result when run twice; the old book migrated again gives the very same book (fixed, predictable ids); the editor\'s bundled copy agrees',
    bad.twice.length === 0, bad.twice);
  check('1.7 an old stored book compared with its migrated copy: designChanges = [] (both ways)', bad.design.length === 0, bad.design.slice(0, 3));
  check('1.8 a book the editor makes from a template now: the migrated book, page 1 a half-title, the spine dressed (its background and a turned title)', bad.now.length === 0, bad.now);

  /* hand-made old books: the inside front cover and an inside back cover, and a back cover id clash */
  var fr = function (id, x, extra) { return Object.assign({ id: id, name: 'F ' + id, type: 'text', xMm: x, yMm: 10, widthMm: 40, heightMm: 10, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1, text: 'Words ' + id, textStyle: { fontFamily: 'Lora', fontSizePt: 10 } }, extra || {}); };
  var pg = function (id, role, els, extra) { return Object.assign({ id: id, orderIndex: 0, label: id, role: role, backgroundColor: '#FFFFFF', elements: els }, extra || {}); };
  var dims = { widthMm: 200, heightMm: 250, bleedMm: 3, safeAreaMm: 6, margins: { top: 10, bottom: 10, inner: 12, outer: 10 } };
  var ps = { bindingType: 'perfect', paperCaliperMm: 0.1, coverBoardCaliperMm: 0, printerToleranceMm: 1 };
  var hand = { id: 'qa_hand', name: 'Hand', pages: [pg('fc', 'front_cover', [fr('t', 20, { groupId: 'g1' })], { backgroundColor: '#112233' }), pg('ifc', 'inside_front_cover', [fr('i1', 10)]),
    pg('p3', 'editorial_text', [fr('a', 20)]), pg('p4', 'editorial_text', [fr('b', 20)]), pg('p5', 'editorial_text', []), pg('ibc', 'inside_back_cover', [fr('ib', 5)]),
    pg('bc', 'back_cover', [fr('t', 30, { groupId: 'g1' }), fr('u', 50)], { backgroundColor: '#445566' })],
    dimensions: dims, printSettings: ps, designSystem: { colors: { paper: '#FAF7F0' } },
    contentSections: [{ id: 's1', assignedPageId: 'bc', assignedElementId: 't', title: 'Blurb', kind: 'body', body: 'x', orderIndex: 0 }, { id: 's2', assignedPageId: 'p3', title: 'A', kind: 'body', body: 'y', orderIndex: 1 },
      { id: 's3', assignedPageId: 'ifc', title: 'In', kind: 'body', body: 'z', orderIndex: 2 }] };
  var hm = COVER.migrateBook(hand), S = hm.cover.layoutSpineMm;
  var back = hm.cover.outside.elements.filter(function (e) { return e.id === 't_back'; })[0];
  check('1.9 an inside front cover at index 1 becomes the cover\'s inside front page and an inside back cover before the back cover its inside back page, blank pages keeping every page\'s index; a back frame whose id the front uses gets "_back", its group too, and its manuscript link follows',
    json(hm.pages.map(function (p) { return p.id; })) === json(['page_blank_front_cover', 'page_blank_inside_front_cover', 'p3', 'p4', 'p5', 'page_blank_back_cover']) &&
    hm.cover.insideFront === hand.pages[1] && hm.cover.insideBack === hand.pages[5] && back && back.xMm === 30 && back.groupId === 'g1_back' &&
    hm.cover.outside.elements.filter(function (e) { return e.id === 't'; })[0].xMm === 20 + 200 + S &&
    hm.cover.outside.elements[0].name === 'Back cover background' && hm.cover.outside.elements[0].shape.fill === '#445566' && hm.cover.outside.elements[0].xMm === -3 && hm.cover.outside.elements[0].widthMm === 203 &&
    json(hm.contentSections.map(function (s) { return [s.assignedPageId, s.assignedElementId || null]; })) === json([['fc', 't_back'], ['p3', null], ['ifc', null]]) &&
    hm.pages[1].backgroundColor === '#FAF7F0', hm);
  var none = { id: 'qa_none', name: 'None', pages: [pg('a', 'editorial_text', [fr('x', 10)]), pg('b', 'back_cover', [])], dimensions: dims, printSettings: ps };
  var nm = COVER.migrateBook(none);
  check('1.10 a book with no front cover at index 0 gets cover: null, its pages untouched (the same objects), and the format version', nm.cover === null && nm.pages === none.pages && nm.formatVersion === COVER.FORMAT_VERSION &&
    COVER.migrateBook(nm) === nm && [null, undefined, 'x', 7, [], {}].every(function (v) { return COVER.migrateBook(v) === v; }));
  var plain = Object.assign({}, nm, { designSystem: { colors: { paper: '#FFFFFF' }, typography: {} } });
  var added = X.withCover(plain);
  check('1.11 …a Designer\'s "Add a cover": an empty softcover with its spine dressed, laid out for the spine as it is; adding it is a design change; a book with a cover keeps its own',
    added.cover && added.cover.kind === 'softcover' && added.cover.outside.id === 'cover_outside' && added.cover.outside.elements.some(function (e) { return e.id === 'cover_spine_background'; }) &&
    near(added.cover.layoutSpineMm, COVER.spineWidthMm(2, ps).spineMm) && json(RULES.designChanges(plain, added)) === json(['a cover was added']) && X.withCover(added) === added &&
    added.pages === plain.pages, [RULES.designChanges(plain, added)]);
})();

/* ---------- 2 the server ---------- */
function stored(book) {
  var sp = API.splitBook(book), byId = {};
  sp.parts.forEach(function (p) { byId[p.id] = p.data; });
  return { sp: sp, book: API.assemble(book.id, { name: sp.name, status: sp.status, core: sp.core, parts: sp.parts.map(function (p) { return { k: p.key, id: p.id }; }) }, byId) };
}
(function () {
  var b0 = OLD[3], m = MIG[3];
  var oldStored = stored(b0).book, newStored = stored(m);
  var same = function (a, b) { return json(a.pages) === json(b.pages) && json(a.cover) === json(b.cover) && json(a.contentSections) === json(b.contentSections) && a.formatVersion === b.formatVersion; };
  check('2.1 a book stored before the cover is put together migrated, exactly as the editor migrates it; the migrated book is stored with its cover (one part of its own) and put together as it was',
    same(oldStored, m) && same(newStored.book, m) && newStored.sp.parts.filter(function (p) { return p.key === 'cover'; }).length === 1 &&
    JSON.parse(newStored.sp.core).formatVersion === COVER.FORMAT_VERSION && !('cover' in JSON.parse(newStored.sp.core)));
  check('2.2 …so a save of the migrated copy over the old stored book is no design change (saveBook compares the two as put together)',
    RULES.designChanges(oldStored, newStored.book).length === 0 && API.saveCounts(oldStored, newStored.book, []).cover === false);
  check('2.3 the page count is the inner pages\'; the cover\'s words are not counted as pages', newStored.sp.summary.pageCount === m.pages.length);
  var nul = Object.assign({}, MIG[5], { cover: null, pages: [Object.assign({}, MIG[5].pages[0], { role: 'front_cover' })].concat(MIG[5].pages.slice(1)) });
  var ns = stored(nul);
  check('2.4 a book with no cover keeps cover: null in its core, and is never moved onto the cover again (even with a front cover page first)',
    JSON.parse(ns.sp.core).cover === null && ns.book.cover === null && ns.book.pages[0].role === 'front_cover' && ns.book.pages.length === nul.pages.length);
  var clash = clone(m);
  clash.cover.outside.id = clash.pages[3].id;
  var refused = '';
  try { API.splitBook(clash); } catch (e) { refused = e.message; }
  check('2.5 a cover page sharing its id with a page is refused', /shares its id/.test(refused), refused);
  var edited = clone(m);
  edited.cover.outside.elements.filter(function (e) { return e.type === 'text'; })[0].text = 'A new title';
  var c = API.saveCounts(m, edited, RULES.designChanges(m, edited));
  check('2.6 the activity log names cover edits: "changed the cover" (a cover edit is never counted as a page\'s)', c.cover === true && c.text.length === 0 &&
    /^Changed the cover$/.test(API.saveSentence(c)) && API.foldCounts(c, API.saveCounts(m, m, [])).cover === true, API.saveSentence(c));
  var API_SRC = fs.readFileSync(path.join(__dirname, 'api-books.js'), 'utf8');
  check('2.7 CORE_KEYS keeps the format version; the cover is its own part', /'customDimensionPresets',\n\s*'formatVersion'\];/.test(API_SRC) && /else if \(kind === 'cover'\) book\.cover = value;/.test(API_SRC));
})();

/* ---------- 3 rights ---------- */
function coverText(b) { return b.cover.outside.elements.filter(function (e) { return e.type === 'text' && !/spine/.test(e.id); })[0]; }
(function () {
  var m = NOW[7], out = m.cover.outside.id, t = coverText(m);
  var words = X.mapPage(m, out, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return e.id === t.id ? Object.assign({}, e, { text: 'New words' }) : e; }) }); });
  var photo = m.cover.outside.elements.filter(function (e) { return e.type === 'image'; })[0];
  var withPhoto = photo ? X.mapPage(m, out, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return e.id === photo.id ? Object.assign({}, e, { image: Object.assign({}, e.image, { src: '/new.jpg', zoom: 1.4, focalX: 30 }) }) : e; }) }); }) : m;
  check('3.1 a cover frame\'s words and photo (with its crop) are content: no design change', RULES.designChanges(m, words).length === 0 && RULES.designChanges(m, withPhoto).length === 0 &&
    words.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0].text === 'New words');
  var moved = X.mapPage(m, out, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (e) { return e.id === t.id ? Object.assign({}, e, { xMm: e.xMm + 2 }) : e; }) }); });
  var dc = RULES.designChanges(m, moved);
  check('3.2 a cover frame\'s place is design, named on the cover ("the cover: frame … position changed")', dc.length === 1 && /^the cover: frame ".*" — its position changed$/.test(dc[0]), dc);
  var set = function (patch) { return RULES.designChanges(m, Object.assign({}, m, { cover: Object.assign({}, m.cover, patch) })); };
  var bgc = X.mapPage(m, out, function (p) { return Object.assign({}, p, { backgroundColor: '#010203' }); });
  check('3.3 the cover\'s settings are design and named: the spine it is laid out for, the printer\'s spine width, the hinge, the glue area, the kind, the background, an inside page turned on or off',
    json(set({ layoutSpineMm: 99 })) === json(['the cover\'s layout (the spine it is laid out for) changed']) && json(set({ spineOverrideMm: 12 })) === json(['the cover\'s printer\'s spine width changed']) &&
    json(set({ hingeMm: 8 })) === json(['the cover\'s hinge width changed']) && json(set({ glueMm: 4 })) === json(['the cover\'s glue area changed']) &&
    json(set({ insideFront: { id: 'cover_inside_front', orderIndex: 0, label: 'Inside', role: 'inside_front_cover', backgroundColor: '#FFFFFF', elements: [] } })) === json(['the inside front cover was turned on']) &&
    json(RULES.designChanges(bgc, m)) === json(['the cover: its background changed']) && json(RULES.designChanges(m, Object.assign({}, m, { cover: null }))) === json(['the cover was taken away']));
  check('3.4 neither the cover nor the format version is ever an unnamed change ("the book\'s cover changed")', !RULES.designChanges(m, Object.assign({}, m, { formatVersion: 3, cover: null })).some(function (w) { return /the book's (cover|formatVersion)/.test(w); }));

  /* a Content editor adds pages: copies of the book's own layouts */
  var choice = 'page:' + m.pages[4].id;
  var made = [0, 1].map(function (k) { return X.pageFromLayout(m, choice, { label: 'Added ' + k, newId: function (p) { return p + '_added_' + k; } }); });
  var more = X.insertPagesAfter(m, m.pages[5].id, made);
  var S0 = COVER.spineOf(m), S1 = COVER.spineOf(more), dS = S1 - S0;
  var w0 = X.drawnPage(m, { pageId: out }), w1 = X.drawnPage(more, { pageId: out });
  var f0 = {}, f1 = {};
  w0.frames.forEach(function (f) { f0[f.el.id] = f.el; });
  w1.frames.forEach(function (f) { f1[f.el.id] = f.el; });
  var W = m.dimensions.widthMm;
  var front = m.cover.outside.elements.filter(function (e) { return e.xMm > W + S0 + 1; });
  var back = m.cover.outside.elements.filter(function (e) { return e.xMm + e.widthMm < W - 1 && e.xMm > -1; });
  check('3.5 a Content editor adding pages makes no design change; the spine grows; the cover\'s stored layout is untouched (layoutSpineMm the same)',
    more.pages.length === m.pages.length + 2 && RULES.designChanges(m, more).length === 0 && dS > 0.05 && more.cover === m.cover, [RULES.designChanges(m, more), S0, S1]);
  check('3.6 …and the wrap is drawn for the new spine: wider by the change, the front panel\'s frames moved by it, the back\'s not, the spine\'s background stretched and its title moved by half',
    near(w1.dim.widthMm - w0.dim.widthMm, dS, 1e-6) && front.length > 0 && front.every(function (e) { return near(f1[e.id].xMm - f0[e.id].xMm, dS, 2e-4); }) &&
    back.every(function (e) { return f1[e.id].xMm === f0[e.id].xMm; }) && near(f1.cover_spine_background.widthMm - f0.cover_spine_background.widthMm, dS, 2e-4) &&
    near(f1.cover_spine_title.xMm - f0.cover_spine_title.xMm, dS / 2, 2e-4) && f1.cover_spine_title.widthMm === f0.cover_spine_title.widthMm);
})();

/* ---------- 4 the spine moves the frames ---------- */
(function () {
  var W = 200, S0 = 10;
  var e = function (id, x, w, extra) { return Object.assign({ id: id, xMm: x, yMm: 10, widthMm: w, heightMm: 20, rotation: 0 }, extra || {}); };
  var list = [e('back', 10, 50), e('backBleed', -3, 203), e('spineIn', W + 1, S0 - 2), e('spineBg', W, S0), e('front', W + S0 + 10, 50), e('wrap', -3, 2 * W + S0 + 6),
    e('turned', W + S0 / 2 - 60, 120, { heightMm: 6, yMm: 100, rotation: 90 }), e('frontEdge', W + S0, 100)];
  var at = function (l, id) { return l.filter(function (x) { return x.id === id; })[0]; };
  var up = COVER.placeCoverFrames(list, W, S0, 14), down = COVER.placeCoverFrames(list, W, S0, 7);
  check('4.1 moving frames to a new spine (+4 mm): back 0; spine half (+2); front whole (+4); a frame from fold to fold, or across the whole wrap, stretches (+4); a turned spine title moves its centre (+2), never its size',
    at(up, 'back') === list[0] && at(up, 'backBleed') === list[1] && near(at(up, 'spineIn').xMm, W + 3) && at(up, 'spineIn').widthMm === S0 - 2 &&
    at(up, 'spineBg').xMm === W && near(at(up, 'spineBg').widthMm, 14) && near(at(up, 'front').xMm, W + S0 + 14) && at(up, 'front').widthMm === 50 &&
    at(up, 'wrap').xMm === -3 && near(at(up, 'wrap').widthMm, 2 * W + 14 + 6) && near(at(up, 'turned').xMm, W + S0 / 2 - 60 + 2) && at(up, 'turned').widthMm === 120 &&
    near(at(up, 'frontEdge').xMm, W + 14), up);
  check('4.2 …a narrower spine (−3 mm) the other way; the same spine gives the very same list', near(at(down, 'spineBg').widthMm, 7) && near(at(down, 'front').xMm, W + S0 + 10 - 3) &&
    near(at(down, 'spineIn').xMm, W + 1 - 1.5) && COVER.placeCoverFrames(list, W, S0, S0) === list && COVER.placeCoverFrames(list, W, S0, S0 + 1e-12) === list);

  /* the wrap found and changed by its id: positions as drawn; a content change keeps the stored layout, a Designer's
     writes it back for the spine as it is */
  var m = NOW[11], out = m.cover.outside.id, W2 = m.dimensions.widthMm;
  var grown = Object.assign({}, m, { cover: Object.assign({}, m.cover, { spineOverrideMm: m.cover.layoutSpineMm + 6 }) });
  var found = X.findPage(grown, out), stored = grown.cover.outside;
  var t = coverText(grown);
  var drawnT = found.elements.filter(function (x) { return x.id === t.id; })[0];
  var words = X.mapPage(grown, out, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (x) { return x.id === t.id ? Object.assign({}, x, { text: 'Changed' }) : x; }) }); });
  var moved = X.mapPage(grown, out, function (p) { return Object.assign({}, p, { elements: p.elements.map(function (x) { return x.id === t.id ? Object.assign({}, x, { yMm: x.yMm + 1 }) : x; }) }); });
  check('4.3 the wrap found by its id is drawn as it is now: 2W + S wide (its size, never stored), its frames moved to the spine as it is; found twice, the same object',
    found.dimensionsOverride && near(found.dimensionsOverride.widthMm, 2 * W2 + m.cover.layoutSpineMm + 6) && near(drawnT.xMm, t.xMm + (t.xMm > W2 ? 6 : 0), 2e-4) &&
    X.findPage(grown, out) === found && !('dimensionsOverride' in stored));
  check('4.4 a change of words on the wrap keeps every stored position and the layout\'s spine (each untouched frame the stored one itself), so it is no design change',
    words.cover.layoutSpineMm === grown.cover.layoutSpineMm && words.cover.outside.elements.every(function (x, k) { return x.id === t.id ? x.text === 'Changed' && x.xMm === t.xMm : x === stored.elements[k]; }) &&
    !('dimensionsOverride' in words.cover.outside) && RULES.designChanges(grown, words).length === 0);
  check('4.5 a Designer\'s move writes the positions as they are now back, and the layout is for the spine as it is now (drawn: nothing else moves)',
    near(moved.cover.layoutSpineMm, COVER.spineOf(grown)) && json(X.findPage(moved, out).elements.map(function (x) { return [x.id, x.xMm, x.widthMm]; })) === json(found.elements.map(function (x) { return [x.id, x.xMm, x.widthMm]; })) &&
    RULES.designChanges(grown, moved).some(function (w) { return /the cover's layout/.test(w); }));
  var fixed = X.layoutCoverForSpine(grown);
  check('4.6 "Lay it out for the spine" (the design check\'s fix): the stored frames are the drawn ones, layoutSpineMm the spine now; a cover already laid out is left as it is',
    near(fixed.cover.layoutSpineMm, COVER.spineOf(grown)) && json(fixed.cover.outside.elements) === json(found.elements) && X.layoutCoverForSpine(m) === m);
  var inside = X.applyCoverSettings(m, Object.assign(X.coverSettingsOf(m), { insideFront: true }));
  var inId = inside.cover.insideFront.id;
  var inside2 = X.mapPage(inside, inId, function (p) { return Object.assign({}, p, { backgroundColor: '#EEEEEE' }); });
  check('4.7 an inside page is found and changed by its id like a page', X.findPage(inside, inId) === inside.cover.insideFront && inside2.cover.insideFront.backgroundColor === '#EEEEEE' &&
    inside2.pages === inside.pages && inId === 'cover_inside_front');
})();

/* ---------- 5 reading order and drawing ---------- */
(function () {
  var bad = [];
  NOW.forEach(function (b, bi) {
    var seq = X.readingSequence(b), n = b.pages.length, c = b.cover;
    var want = [c.outside.id + ':front', X.COVER_FACE_IDS.insideFront].concat(b.pages.map(function (p) { return p.id; }), n % 2 ? [X.COVER_FACE_IDS.blankVerso] : [], [X.COVER_FACE_IDS.insideBack, c.outside.id + ':back']);
    if (json(seq.map(function (r) { return r.pageId + (r.panel ? ':' + r.panel : ''); })) !== json(want)) bad.push(['seq', bi]);
    seq.forEach(function (r, i) {
      var d = X.drawnPage(b, r);
      if (!d || d.readingIndex !== i || d.side !== X.handOf(i)) bad.push(['face', bi, i, r]);
    });
    b.pages.forEach(function (p, i) { if (X.readingIndexOf(b, p.id) !== 2 + i) bad.push(['index', bi, i]); });
  });
  check('5.1 preview reading order for every template book: front cover, inside front cover, page 1 …, (a blank verso after an odd last page), inside back cover, back cover', !bad.some(function (x) { return x[0] === 'seq'; }), bad.slice(0, 4));
  check('5.2 reading indexes agree with pageTurn.handOf for every face (the front cover and page 1 on the right, the back cover on the left); every inner page at 2 + its index',
    !bad.some(function (x) { return x[0] !== 'seq'; }), bad.slice(0, 4));
  var b = NOW[2], out = b.cover.outside.id, g = X.coverGeometryNow(b), W = b.dimensions.widthMm;
  var front = X.drawnPage(b, { pageId: out, panel: 'front' }), back = X.drawnPage(b, { pageId: out, panel: 'back' }), wrap = X.drawnPage(b, { pageId: out }), spine = X.drawnPage(b, { pageId: out, panel: 'spine' });
  check('5.3 the wrap drawn whole is 2W + S × H; each panel drawn alone is W × H (the spine S wide), its frames the wrap\'s own (not ghosts), moved by the panel\'s place (front −(W + S), back 0, spine −W)',
    near(wrap.dim.widthMm, 2 * W + g.spineMm) && wrap.number === null && front.dim.widthMm === W && back.dim.widthMm === W && near(spine.dim.widthMm, g.spineMm) &&
    front.frames.length > 0 && front.frames.every(function (f) { return near(f.dxMm, -(W + g.spineMm)) && f.ownerPageId === out && !f.ghost; }) &&
    back.frames.every(function (f) { return f.dxMm === 0; }) && spine.frames.every(function (f) { return near(f.dxMm, -W); }) &&
    spine.frames.some(function (f) { return f.el.id === 'cover_spine_title'; }) &&
    OLD[2].pages[0].elements.every(function (e) { return front.frames.some(function (f) { return f.el.id === e.id; }) && !back.frames.some(function (f) { return f.el.id === e.id; }); }) &&
    X.drawnPage(b, { pageId: out, panel: 'front' }).frames === front.frames);
  var folio = { id: 'f', type: 'pageNumber', text: '{{page}}' };
  check('5.4 a page-number frame on the cover draws nothing (page number 0 or none); on page 3 it draws 03; unknown (a preview) 00',
    X.drawnTextOf(folio, 0) === '' && X.drawnTextOf(folio, null) === '' && X.drawnTextOf(folio, 3) === '03' && X.drawnTextOf(folio) === '00' && X.drawnTextOf({ type: 'text', text: 'Hi' }, 0) === 'Hi');
  check('5.5 the preview\'s groups: the front cover alone, then pairs (inside front | page 1 …), the back cover alone; one face at a time in single view',
    json(X.readingGroupAt(20, 0, true)) === '[0]' && json(X.readingGroupAt(20, 1, true)) === '[1,2]' && json(X.readingGroupAt(20, 2, true)) === '[1,2]' && json(X.readingGroupAt(20, 19, true)) === '[19]' &&
    json(X.readingGroupAt(20, 7, false)) === '[7]');
  var lines = X.coverSnapLines(b, out), ins = X.coverSnapLines(X.applyCoverSettings(b, Object.assign(X.coverSettingsOf(b), { insideFront: true })), 'cover_inside_front');
  check('5.6 snapping on the wrap: both folds, both hinges, each panel\'s safe edges and centres; on the inside front cover the glue line; none on an inner page',
    lines.some(function (l) { return l.axis === 'x' && near(l.pos, g.folds[0]) && l.kind === 'trim'; }) && lines.some(function (l) { return near(l.pos, g.folds[1]); }) &&
    lines.some(function (l) { return near(l.pos, g.hinges[0]); }) && lines.some(function (l) { return near(l.pos, W + g.spineMm + W / 2) && l.kind === 'page-centre'; }) &&
    ins.length === 1 && near(ins[0].pos, W - g.glueMm) && X.coverSnapLines(b, b.pages[3].id).length === 0);
  var grid = X.coverGridBook(b, out);
  check('5.7 a cover page\'s stand-in for the canvas\'s page grid and snapping: the wrap found, at an index it has; none for an inner page', grid && grid.book.pages[grid.index].id === out &&
    grid.slot === 'outside' && near(grid.book.pages[grid.index].dimensionsOverride.widthMm, 2 * W + g.spineMm) && X.coverGridBook(b, b.pages[2].id) === null &&
    X.coverGridBook(b, X.COVER_FACE_IDS.insideFront).index === 1);
  /* the cover's pages never make a spread with the book's pages (spreadFrames.ts, B): page 1 stands alone on the right
     (the inside front cover faces it only in the preview), the last page alone on the left; nothing is drawn across */
  var lone = [];
  NOW.forEach(function (bk, bi) {
    var c = bk.cover, ids = [c.outside.id, X.COVER_FACE_IDS.insideFront, X.COVER_FACE_IDS.insideBack];
    var withSpan = X.mapPage(bk, bk.pages[0].id, function (p) { return Object.assign({}, p, { elements: p.elements.concat([{ id: 'qa_span', name: 'Span', type: 'image', xMm: -3, yMm: -3, widthMm: 2 * bk.dimensions.widthMm + 6, heightMm: 40, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 99, spread: true, image: { src: '/x.jpg', alt: '', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } }]) }); });
    if (ids.some(function (id) { return X.spreadOf(bk, id); }) || X.spreadOf(bk, bk.pages[0].id) || X.spreadOf(bk, bk.pages[bk.pages.length - 1].id) && bk.pages.length % 2 === 0) lone.push(['pair', bi]);
    var faces = [X.drawnPage(withSpan, { pageId: c.outside.id, panel: 'front' }), X.drawnPage(withSpan, { pageId: X.COVER_FACE_IDS.insideFront }), X.drawnPage(withSpan, { pageId: X.COVER_FACE_IDS.insideBack }), X.drawnPage(withSpan, { pageId: c.outside.id })];
    if (faces.some(function (d) { return !d || d.frames.some(function (f) { return f.ghost || f.el.id === 'qa_span'; }); })) lone.push(['ghost', bi]);
  });
  check('5.9 the cover\'s pages never form a spread with the book\'s pages: no spread for a cover page, page 1 or an even book\'s last page; a spread frame on page 1 is never drawn on the cover\'s faces', lone.length === 0, lone.slice(0, 4));
  check('5.8 "Spine 7.8 mm · 18 pages": the spine label', /^Spine \d+\.\d mm · \d+ pages$/.test(X.coverSpineLabel(b)) && X.coverSpineLabel(b) === 'Spine ' + (Math.round(COVER.spineOf(b) * 10) / 10).toFixed(1) + ' mm · ' + b.pages.length + ' pages');
})();

/* ---------- 6 checks ---------- */
(function () {
  var b = NOW[0];
  var issues = X.runPreflightCheck(b, {});
  var cover = issues.filter(function (i) { return /^pf_cover/.test(i.id); });
  check('6.1 the pre-export check lists the cover\'s issues: a softcover on a binding that is not perfect (a warning that goes to the cover)', cover.some(function (i) { return i.id === 'pf_cover_binding' && i.severity === 'warning' && i.pageId === b.cover.outside.id; }) ||
    b.printSettings.bindingType === 'perfect', cover);
  var perfect = Object.assign({}, b, { printSettings: Object.assign({}, b.printSettings, { bindingType: 'perfect' }) });
  check('6.2 …none of it with perfect binding and a clean cover', !X.runPreflightCheck(perfect, {}).some(function (i) { return i.id === 'pf_cover_binding'; }));
  var odd = Object.assign({}, perfect, { pages: perfect.pages.slice(0, perfect.pages.length - 1) });
  var oddIssue = X.runPreflightCheck(odd, {}).filter(function (i) { return i.id === 'pf_binding_odd'; })[0];
  check('6.3 the pre-export check counts the inner pages (never the cover\'s)', oddIssue && oddIssue.title === 'Odd number of pages (' + odd.pages.length + ')' &&
    !X.runPreflightCheck(perfect, {}).some(function (i) { return i.id === 'pf_binding_odd'; }), oddIssue);
  check('6.4 a book with no cover: "This book has no cover" (a warning)', X.runPreflightCheck(Object.assign({}, perfect, { cover: null }), {}).some(function (i) { return i.id === 'pf_cover_none' && i.severity === 'warning'; }));
  /* words where they must not be: across a fold, in the hinge, wider than the spine; anything in the glue area inside */
  var g = X.coverGeometryNow(perfect), W = perfect.dimensions.widthMm, out = perfect.cover.outside.id;
  var tx = function (id, x, w, extra) { return Object.assign({ id: id, name: id, type: 'text', xMm: x, yMm: 40, widthMm: w, heightMm: 10, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 50, text: 'Words', textStyle: { fontFamily: 'Lora', fontSizePt: 9, fontWeight: 400, color: '#000', lineHeight: 1.2, letterSpacingEm: 0, textAlign: 'left', verticalAlign: 'top', paragraphSpacingMm: 0, columns: 1, columnGapMm: 0, insetMm: 0 } }, extra || {}); };
  var bad = X.mapPage(perfect, out, function (p) {
    return Object.assign({}, p, { elements: p.elements.concat([tx('qa_fold', W - 10, 20), tx('qa_hinge', g.folds[1] + 1, 30), tx('qa_spine', g.folds[0] + g.spineMm / 2 - 40, 80, { heightMm: g.spineMm + 4, rotation: 90 })]) });
  });
  bad = X.applyCoverSettings(bad, Object.assign(X.coverSettingsOf(bad), { insideFront: true }));
  bad = X.mapPage(bad, 'cover_inside_front', function (p) { return Object.assign({}, p, { elements: [tx('qa_glue', W - 4, 20)] }); });
  var ids = X.runPreflightCheck(bad, {}).filter(function (i) { return /^pf_cover/.test(i.id); }).map(function (i) { return i.id; });
  check('6.5 pre-export cover checks: words across a fold, words in the hinge, spine words wider than the spine, a frame in the glue area of the inside front cover (each a warning that goes to its frame)',
    ['pf_cover_fold_qa_fold', 'pf_cover_hinge_qa_hinge', 'pf_cover_spine-wide_qa_spine', 'pf_cover_glue_qa_glue'].every(function (id) { return ids.indexOf(id) !== -1; }), ids);
  var photoGone = X.mapPage(perfect, out, function (p) { return Object.assign({}, p, { elements: p.elements.concat([{ id: 'qa_empty', name: 'Empty', type: 'image', xMm: W + g.spineMm + 10, yMm: 10, widthMm: 40, heightMm: 40, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 60, image: { src: '', alt: '', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } }]) }); });
  check('6.6 …an empty photo frame on the cover is an error, as on a page', X.runPreflightCheck(photoGone, {}).some(function (i) { return i.id === 'pf_cover_photo_' + out + '_qa_empty' && i.severity === 'error'; }));
  var dc = X.checkDesign(bad).filter(function (f) { return f.kind === 'cover'; });
  var grown = Object.assign({}, perfect, { cover: Object.assign({}, perfect.cover, { spineOverrideMm: perfect.cover.layoutSpineMm + 3 }) });
  var note = X.checkDesign(grown).filter(function (f) { return f.id === 'dc_cover_layout_spine'; })[0];
  check('6.7 the design check\'s cover module: its own heading ("The cover"), the fold and spine words as slips, and a cover laid out for another spine with the fix "Lay it out for …"',
    dc.some(function (f) { return f.elementId === 'qa_fold' && f.severity === 'look'; }) && dc.some(function (f) { return f.elementId === 'qa_spine' && f.severity === 'look'; }) &&
    X.groupFindings(X.checkDesign(bad)).some(function (gp) { return gp.kind === 'cover' && gp.label === 'The cover' && gp.findings.length >= 3; }) &&
    note && /^Lay it out for /.test(note.fix.label) && near(note.fix.apply(grown).cover.layoutSpineMm, COVER.spineOf(grown)), dc.map(function (f) { return f.id; }));
  var hiddenOk = NOW.every(function (n) { var t = n.cover.outside.elements.filter(function (e) { return e.id === 'cover_spine_title'; })[0]; return t && t.hidden === (COVER.spineOf(n) < 5); });
  check('6.8 a template\'s spine title is hidden when the book\'s spine is under 5 mm (no warning for a hidden frame)', hiddenOk && NOW.some(function (n) { return COVER.spineOf(n) < 5; }) &&
    !X.runPreflightCheck(Object.assign({}, perfect, { cover: Object.assign({}, perfect.cover, { outside: Object.assign({}, perfect.cover.outside, { elements: perfect.cover.outside.elements.map(function (e) { return e.id === 'cover_spine_title' ? Object.assign({}, e, { hidden: true }) : e; }) }) }) }), {}).some(function (i) { return /spine/.test(i.id); }));
})();

/* ---------- 7 merges and conflicts on cover frames ---------- */
(function () {
  var base = clone(NOW[9]), out = base.cover.outside.id, t = coverText(base);
  var mine = clone(base), theirs = clone(base);
  var mt = mine.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0], tt = theirs.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0];
  mt.text = 'Mine'; mt.xMm += 1;
  tt.text = 'Theirs';
  theirs.pages.push(Object.assign(clone(theirs.pages[4]), { id: 'pg_theirs_new' }));
  theirs.cover.hingeMm = 7;
  var r = RULES.mergeBooks(base, mine, theirs);
  var conf = r.conflicts.filter(function (c) { return c.pageId === out; });
  check('7.1 a cover frame changed on both sides is a conflict on the cover (its page, frame and field), theirs held; what only one side changed is taken (mine\'s move, theirs\' hinge and page)',
    conf.length === 1 && conf[0].kind === 'frame' && conf[0].elementId === t.id && conf[0].field === 'text' && /^The cover, frame /.test(conf[0].label) &&
    r.merged.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0].text === 'Theirs' && r.merged.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0].xMm === mt.xMm &&
    r.merged.cover.hingeMm === 7 && r.merged.pages.some(function (p) { return p.id === 'pg_theirs_new'; }), r.conflicts);
  var res = RULES.resolveConflicts(r.merged, r.conflicts, { c1: 'mine' });
  check('7.2 …resolved "mine": the cover\'s frame gets mine (resolveConflicts finds the cover\'s page through pagesOf)',
    res.cover.outside.elements.filter(function (e) { return e.id === t.id; })[0].text === 'Mine' && RULES.pagesOf(res).slice(-1)[0].id === out);
  var mine2 = clone(base), theirs2 = clone(base);
  mine2.cover.glueMm = 5; theirs2.cover.glueMm = 8;
  var r2 = RULES.mergeBooks(base, mine2, theirs2);
  var res2 = RULES.resolveConflicts(r2.merged, r2.conflicts, { c1: 'mine' });
  check('7.3 a cover setting changed on both sides is a conflict of its own ("The cover — its glue area"), resolved either way', r2.conflicts.length === 1 && r2.conflicts[0].kind === 'cover' &&
    r2.conflicts[0].label === 'The cover — its glue area' && r2.merged.cover.glueMm === 8 && res2.cover.glueMm === 5);
  var gone = clone(base); gone.cover = null;
  var r3 = RULES.mergeBooks(base, gone, base);
  check('7.4 the cover taken away on one side and untouched on the other: taken away; no cover key on books that never had one', r3.merged.cover === null && r3.conflicts.length === 0 &&
    !('cover' in RULES.mergeBooks({ pages: [] }, { pages: [] }, { pages: [] }).merged));
})();

/* ---------- 8 Pour and Auto-Flow ---------- */
(function () {
  var b = clone(NOW[13]), out = b.cover.outside.id;
  var before = json(b.cover);
  var sid = 'qa_pour_sec';
  b.contentSections = b.contentSections.concat([{ id: sid, title: 'Poured', kind: 'body', body: Array.from({ length: 400 }, function (_, i) { return 'word' + i; }).join(' '), orderIndex: 99 }]);
  var fit = function (el, text) { return { fits: String(text).split(/\s+/).length <= 40, overflowWords: 0, fitsWords: 40 }; };
  var pour = X.planPour(b, { sectionIds: [sid], startPageId: b.pages[0].id, fit: fit, placeholders: X.collectPlaceholderTexts(b), addPagesFrom: 'page:' + b.pages[4].id });
  check('8.1 Pour never writes into the cover (from page 1 on, pages added included)', json(pour.project.cover) === before && pour.placements.every(function (p) { return p.pageId !== out; }), pour.placements.length);
  var title = coverText(b);
  var plan = { summary: '', textUpdates: [{ pageId: out, elementId: title.id, text: 'Flowed title' }, { pageId: b.pages[2].id, elementId: (b.pages[2].elements.filter(function (e) { return e.type === 'text'; })[0] || {}).id, text: 'Flowed body' }],
    imageUpdates: [], infographicUpdates: [], additionalPages: [] };
  var off = X.planAutoFlow(b, plan, { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: 'Flowed title Flowed body' });
  var on = X.planAutoFlow(b, plan, { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: 'Flowed title Flowed body', includeCover: true });
  var schemaOff = X.extractLayoutSchemaForAutoFlow(b, {}), schemaOn = X.extractLayoutSchemaForAutoFlow(b, { includeCover: true });
  check('8.2 Auto-Flow: the cover is not sent and never written by default (an update naming it is skipped)', !schemaOff.some(function (p) { return p.pageId === out; }) && json(off.project.cover) === before);
  check('8.3 …"Also fill the cover text": the cover\'s text frames are sent first (no photos or charts), only their words are written, its frames keep their places (no design change)',
    schemaOn[0].pageId === out && schemaOn[0].pageNumber === 0 && schemaOn[0].imageFrames.length === 0 && schemaOn[0].textFrames.some(function (f) { return f.elementId === title.id; }) &&
    on.project.cover.outside.elements.filter(function (e) { return e.id === title.id; })[0].text === 'Flowed title' &&
    on.project.cover.outside.elements.every(function (e, k) { var o = b.cover.outside.elements[k]; return e.id === o.id && e.xMm === o.xMm && e.yMm === o.yMm && (e.id === title.id || json(e) === json(o)); }) &&
    RULES.designChanges(b, on.project).length === 0, RULES.designChanges(b, on.project));
  var AF = src('components/AiAutoFlowModal.tsx');
  check('8.4 the dialog offers it, off by default, only for a book with a cover', /const \[fillCover, setFillCover\] = useState\(false\);/.test(AF) && /Also fill the cover text/.test(AF) &&
    /\{project\.cover && \(/.test(AF) && /includeCover: fillCover/.test(AF));
})();

/* ---------- 9 templates and saved books ---------- */
(function () {
  var b = NOW[20];
  var ht = b.pages[0], title = b.cover.outside.elements.filter(function (e) { return e.id === 'cover_spine_title'; })[0], bg = b.cover.outside.elements.filter(function (e) { return e.id === 'cover_spine_background'; })[0];
  var g = X.coverGeometryNow(b), W = b.dimensions.widthMm;
  check('9.1 a template\'s book: page 1 is a half-title (the book\'s name); the spine\'s background runs fold to fold under everything, its title turned and centred on the spine, in the display font',
    ht.label === 'Half-title' && ht.elements[0].text === b.name && bg.xMm === W && near(bg.widthMm, b.cover.layoutSpineMm) && bg.zIndex === 1 && title.rotation === 90 &&
    near(title.xMm + title.widthMm / 2, W + b.cover.layoutSpineMm / 2, 0.01) && near(title.yMm + title.heightMm / 2, g.heightMm / 2, 0.01) && title.text === b.name &&
    title.textStyle.fontFamily === (b.designSystem.typography.displayFont || b.designSystem.typography.headingFont));
  check('9.2 dressing only what is bare: a dressed book dressed again is the same book', X.dressTemplateCover(b) === b);
  var saved = X.bookPayload(b);
  var made = X.bookFromTemplate(saved.book, { id: 'proj_qa_cover', now: '2026-12-01T00:00:00.000Z', name: 'QA' });
  check('9.3 "Save book as template" keeps the cover, and a book made from it has it (not dressed twice)', json(saved.book.cover) === json(b.cover) && json(made.cover) === json(b.cover) &&
    made.formatVersion === COVER.FORMAT_VERSION && json(made.pages.map(function (p) { return p.id; })) === json(b.pages.map(function (p) { return p.id; })));
  var oldSaved = O.bookPayload(OLD[20]);
  var fromOld = X.bookFromTemplate(oldSaved.book, { id: 'proj_qa_old', now: '2026-12-01T00:00:00.000Z', name: 'QA' });
  check('9.4 a book saved as a template before the cover: the book made from it is migrated and dressed', fromOld.cover && fromOld.pages[0].label === 'Half-title' &&
    fromOld.cover.outside.id === OLD[20].pages[0].id && !('cover' in oldSaved.book));
  var SAMPLE = src('data/sampleProject.ts'), UNL = src('engines/unlimitedTemplateEngine.ts'), LIB = src('engines/templateLibrary.ts'), APPX = src('App.tsx');
  check('9.5 every function that makes a book from a template runs migrateBook, then dressTemplateCover (built-in, generated, saved, uploaded); the blank book migrates once its pages are set',
    /return dressTemplateCover\(migrateBook\(softcoverBinding\(applyPremiumTemplate\(\{/.test(SAMPLE) && /return dressTemplateCover\(migrateBook\(softcoverBinding\(applyPremiumTemplate\(\{/.test(UNL) &&
    /return dressTemplateCover\(migrateBook\(softcoverBinding\(\{/.test(LIB) && /const newProj = dressTemplateCover\(migrateBook\(softcoverBinding\(made\)\)\);/.test(APPX) &&
    /draft\.pages = \[[\s\S]*?\];\n\s*const base = migrateBook\(draft\);/.test(APPX));
  /* minor gaps, 1 Dec 2026: a book from a template is named after it until renamed; its half-title and spine title follow */
  var t0 = NOW[3], half = function (b) { return b.pages[0].elements[0].text; }, spineT = function (b) { return b.cover.outside.elements.filter(function (e) { return e.id === 'cover_spine_title'; })[0].text; };
  var rn = X.renameBook(t0, 'The Harbour Years'), rn2 = X.renameBook(rn, 'The Harbour Years, 1990–2025');
  var handT = Object.assign({}, rn, { pages: [Object.assign({}, rn.pages[0], { elements: [Object.assign({}, rn.pages[0].elements[0], { text: 'A private edition' })] })].concat(rn.pages.slice(1)) });
  var rn3 = X.renameBook(handT, 'Another name');
  check('9.6 renaming a book from a template: its half-title and spine title follow the name, keystroke by keystroke; once someone writes their own words there they stay; the other pages are the same objects',
    half(t0) === t0.name && spineT(t0) === t0.name && half(rn) === 'The Harbour Years' && spineT(rn) === 'The Harbour Years' && half(rn2) === 'The Harbour Years, 1990–2025' &&
    rn.pages[1] === t0.pages[1] && half(rn3) === 'A private edition' && spineT(rn3) === 'Another name' && X.renameBook(rn, rn.name) === rn &&
    RULES.designChanges(t0, rn).length === 0 && /commitProjectUpdate\(\(proj\) => renameBook\(proj, name\), false\)/.test(APPX), [half(rn), spineT(rn), half(rn3)]);
})();

/* ---------- 11 Document Setup › Cover, resizing, and the editor's wiring ---------- */
(function () {
  var m = NOW[17], W = m.dimensions.widthMm, L = m.cover.layoutSpineMm;
  var d = X.coverSettingsOf(m);
  var set = X.applyCoverSettings(m, Object.assign({}, d, { spineOverride: '12.5', hinge: '7', glue: '', insideBack: true }));
  check('11.1 Document Setup › Cover: the printer\'s spine width, the hinge and the glue area as typed (empty: the default), an inside page turned on blank; nothing typed: the same book',
    set.cover.spineOverrideMm === 12.5 && set.cover.hingeMm === 7 && !('glueMm' in set.cover) && set.cover.insideBack && set.cover.insideBack.elements.length === 0 &&
    set.cover.insideBack.id === 'cover_inside_back' && X.applyCoverSettings(m, d) === m && X.coverSpineLabel(set) === 'Spine 12.5 mm · ' + m.pages.length + " pages (the printer's width)" &&
    X.applyCoverSettings(set, Object.assign(X.coverSettingsOf(set), { insideBack: false })).cover.insideBack === undefined &&
    X.applyCoverSettings(set, Object.assign(X.coverSettingsOf(set), { spineOverride: 'abc' })).cover.spineOverrideMm === undefined);
  var nul = Object.assign({}, m, { cover: null });
  check('11.2 …and "Add a cover" on a book with none', X.applyCoverSettings(nul, Object.assign(X.coverSettingsOf(nul), { add: true })).cover.kind === 'softcover' &&
    X.applyCoverSettings(nul, X.coverSettingsOf(nul)) === nul);
  var to = Object.assign({}, m.dimensions, { widthMm: W + 20, heightMm: m.dimensions.heightMm + 30 });
  var rs = X.resizeCover(m, m.dimensions, to, 'preserve');
  var byId = function (b) { var o = {}; b.cover.outside.elements.forEach(function (e) { o[e.id] = e; }); return o; };
  var a0 = byId(m), a1 = byId(rs);
  var fronts = m.cover.outside.elements.filter(function (e) { var c = X.frameBox(e); return c.x + c.w / 2 > W + L; });
  check('11.3 the book resized: the front panel\'s frames move with the new width, the back\'s stay (kept as they were), the spine\'s stay on the spine; the same size: the same book',
    fronts.length > 0 && fronts.every(function (e) { return near(a1[e.id].xMm - e.xMm, 20, 1e-3); }) && near(a1.cover_spine_background.xMm, W + 20) &&
    m.cover.outside.elements.filter(function (e) { var c = X.frameBox(e); return c.x + c.w / 2 < W; }).every(function (e) { return a1[e.id].xMm === e.xMm; }) &&
    X.resizeCover(m, m.dimensions, Object.assign({}, m.dimensions), 'reflow') === m);
  var APPX = src('App.tsx'), NAV = src('components/BottomPageNavigator.tsx'), CANVAS = src('components/BookCanvas.tsx'), DIMS = src('components/PageDimensionsModal.tsx'),
    EXPM = src('components/ExportPreflightModal.tsx'), GUIDES = src('components/CoverGuides.tsx'), SETUP = src('components/CoverSetupSection.tsx'), TYPES = src('types/bookstudio.ts');
  check('11.4 App: a cover page is worked on as found by its id (no page number, never a spread); pages are not added, duplicated or deleted from the cover; a Designer adds a cover; the preview reads in reading order',
    /const activePage = \(activeCoverSlot \? findPage\(activeProject, activePageId\) : undefined\) \|\| activeProject\.pages\[activePageIndex\]/.test(APPX) &&
    /if \(activeCoverSlot\) \{\n\s*return \[\{ page: activePage, pageNumber: 0, side: 'single' as const/.test(APPX) && /COVER_HOLDS_NO_PAGES/.test(APPX) &&
    /requireDesigner\('Only a Designer can add a cover\.'\)/.test(APPX) && /readingGroupAt\(readingFaces\.length, readingAt, viewMode !== 'single'\)/.test(APPX) &&
    /onAddCover=\{handleAddCover\}/.test(APPX) && /activePage=\{activeInnerPage\}/.test(APPX));
  check('11.5 the page bar: a Cover group (the wrap, its folds marked, and the inside pages) before page 1, "Add a cover" for a Designer when the book has none; the spine label',
    /spreadGroups\.push\(\{ label: 'Cover', items: coverPages\.map/.test(NAV) && /project\.cover === null && canDesign && onAddCover/.test(NAV) && /<span>Add a cover<\/span>/.test(NAV) &&
    /coverSpineLabel\(project\)/.test(NAV) && /label: '1',\n\s*items: \[\{ page: project\.pages\[0\], index: 0 \}\]/.test(NAV));
  check('11.6 the canvas (B\'s file, only the seams): CoverGuides on a cover page, the page grid and Smart Snap through coverGridBook, the cover\'s caption',
    /\{showGuides && !previewMode && asCover && <CoverGuides project=\{project\} pageId=\{page\.id\} pxPerMm=\{pxPerMm\} \/>\}/.test(CANVAS) &&
    /const asCover = coverGridBook\(project, pageId\);\n\s*return buildSnapContext\(asCover \? asCover\.book : project, asCover \? asCover\.index : me\.pageIndex, \{/.test(CANVAS) &&
    /Glue area: keep it clear/.test(GUIDES) && /coverSpineLabel\(project\)/.test(GUIDES) && /'Back cover'/.test(GUIDES) && /'Front cover'/.test(GUIDES));
  check('11.7 Document Setup (B\'s file, only the Cover section): the section, applied with the rest; the cover resized with the book',
    /<CoverSetupSection project=\{project\} print=\{draftPrint\} unit=\{unit\} draft=\{coverDraft\} onChange=\{setCoverDraft\} \/>/.test(DIMS) &&
    /const applyWithCover = \(updated: BookProject\) => onUpdateProject\(applyCoverSettings\(updated, coverDraft\)\);/.test(DIMS) && /applyWithCover\(resizeCover\(\{/.test(DIMS) &&
    /Print the inside front cover/.test(SETUP) && /Printer's spine width \(mm\)/.test(SETUP));
  check('11.8 Export: "Inner pages / Cover / Both" for a book with a cover; the cover\'s PDF made by coverPdf.ts; both downloaded as two files',
    /\['inner', 'Inner pages', /.test(EXPM) && /\['cover', 'Cover', /.test(EXPM) && /\['both', 'Both', /.test(EXPM) && /await exportCoverPdf\(project, \{ \.\.\.opts\[m\], mode: m \}/.test(EXPM) &&
    /downloadBlob\(run\.cover\.blob, run\.cover\.summary\.fileName\)/.test(EXPM) && /const which: PdfPart = project\.cover \? part : 'inner';/.test(EXPM));
  /* a new book from a template starts perfect-bound (the cover is softcover only); stored books never change */
  var bindings = NOW.map(function (n) { return n.printSettings && n.printSettings.bindingType; });
  var oldBindings = OLD.map(function (o) { return o.printSettings && o.printSettings.bindingType; });
  check('11.10 every template\'s new book is perfect-bound, its cover laid out for that spine', NOW.every(function (n, k) {
    return n.cover && bindings[k] === 'perfect' && near(n.cover.layoutSpineMm, COVER.spineWidthMm(n.pages.length, n.printSettings).spineMm);
  }), bindings.filter(function (b) { return b !== 'perfect'; }).slice(0, 3));
  check('11.11 old stored books keep their binding: the migration and the save never change it', oldBindings.some(function (b) { return b !== 'perfect'; }) &&
    OLD.every(function (o) { var m = COVER.migrateBook(clone(o)); return m.printSettings.bindingType === o.printSettings.bindingType; }));
  var stored = clone(OLD[0]);
  var hard = Object.assign({}, stored, { printSettings: Object.assign({}, stored.printSettings, { bindingType: 'smyth_hardcover' }) });
  var noFront = Object.assign({}, hard, { pages: hard.pages.slice(1) });
  var inFormat = COVER.migrateBook(clone(hard));
  check('11.12 softcoverBinding: only a book about to get its softcover; the same object otherwise', X.softcoverBinding(hard).printSettings.bindingType === 'perfect' &&
    hard.printSettings.bindingType === 'smyth_hardcover' && X.softcoverBinding(noFront) === noFront && X.softcoverBinding(inFormat) === inFormat &&
    X.softcoverBinding(X.softcoverBinding(hard)).printSettings.bindingType === 'perfect');
  check('11.13 every way a template becomes a book sets the binding before the migration', [src('data/sampleProject.ts'), src('engines/unlimitedTemplateEngine.ts'),
    src('engines/templateLibrary.ts'), APPX].every(function (t) { return /dressTemplateCover\(migrateBook\(softcoverBinding\(/.test(t); }));
  var PROPS14 = src('components/RightPropertiesPanel.tsx'), DIMS14 = src('components/PageDimensionsModal.tsx');
  check('11.14 the export dialog names the file it makes: the cover\'s for Cover, both for Both (QA, 1 Dec 2026)',
    /which === 'cover'\s*\? `Downloads as "\$\{coverPdfFileName\(project\.name, pdfMode\)\}"\.`/.test(EXPM) && /and "\$\{coverPdfFileName\(project\.name, pdfMode\)\}"/.test(EXPM));
  check('11.15 the cover selected: Properties says "Cover size" (no Mixed-Format badge) and Document Setup offers no page-only size for it',
    /onCoverPage \? 'Cover size' : 'Physical Dimensions'/.test(PROPS14) && /activePage\.dimensionsOverride && !onCoverPage/.test(PROPS14) &&
    /const onCover = isCoverPageId\(project, activePage\.id\);/.test(DIMS14) && /\{!onCover && \(/.test(DIMS14));
  /* minor gaps, 1 Dec 2026 */
  var gone = X.applyCoverSettings(m, Object.assign(X.coverSettingsOf(m), { remove: true }));
  check('11.16 "Remove the cover": the book has no cover once applied (cover null, as a book never given one), its pages the same; asked once more in place first; nothing to remove: the same book',
    gone.cover === null && gone.pages === m.pages && X.coverSettingsOf(m).remove === false && X.applyCoverSettings(nul, Object.assign(X.coverSettingsOf(nul), { remove: true })) === nul &&
    RULES.designChanges(m, gone).indexOf('the cover was taken away') !== -1 && /<span>Remove the cover<\/span>/.test(SETUP) && /Remove the cover\? The back, the spine and the front/.test(SETUP) &&
    /Keep the cover/.test(SETUP) && /const has = \(!!project\.cover && !draft\.remove\) \|\| draft\.add;/.test(SETUP) && /if \(draft\.remove\) return next\.cover \? \{ \.\.\.next, cover: null \} : next;/.test(src('engines/coverKit.ts')));
  var withIb = X.applyCoverSettings(m, Object.assign(X.coverSettingsOf(m), { insideBack: true }));
  var photo = { id: 'ib_photo', name: 'Colophon photo', type: 'image', xMm: 20, yMm: 20, widthMm: 60, heightMm: 40, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    image: { src: '', alt: '', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } };
  withIb = Object.assign({}, withIb, { cover: Object.assign({}, withIb.cover, { insideBack: Object.assign({}, withIb.cover.insideBack, { elements: [photo] }) }) });
  var off = X.applyCoverSettings(withIb, Object.assign(X.coverSettingsOf(withIb), { insideBack: false }));
  var on = X.applyCoverSettings(off, Object.assign(X.coverSettingsOf(off), { insideBack: true }));
  var offIds = X.coverPagesOf(off).map(function (x) { return x.page.id; });
  check('11.17 an inside page turned off keeps what is on it (cover.turnedOff) and is never printed, exported or checked; turned back on, it comes back as it was; a blank one is simply taken away',
    off.cover.insideBack === undefined && off.cover.turnedOff && off.cover.turnedOff.insideBack === withIb.cover.insideBack && offIds.indexOf(withIb.cover.insideBack.id) === -1 &&
    !X.runPreflightCheck(off, {}).some(function (i) { return i.elementId === 'ib_photo'; }) && X.runPreflightCheck(withIb, {}).some(function (i) { return i.elementId === 'ib_photo'; }) &&
    on.cover.insideBack === withIb.cover.insideBack && on.cover.turnedOff === undefined &&
    X.applyCoverSettings(set, Object.assign(X.coverSettingsOf(set), { insideBack: false })).cover.turnedOff === undefined &&
    json(RULES.designChanges(withIb, off)) === json(['the inside back cover was turned off']) && /What is on it is kept: turn the page back on/.test(SETUP) && !/takes away what is on it/.test(SETUP),
    { off: off.cover.turnedOff && Object.keys(off.cover.turnedOff), changes: RULES.designChanges(withIb, off) });
  /* a book moved onto the cover format before the clip (1 Dec 2026): a front photo running a bleed onto the spine */
  var pk = NOW.findIndex(function (n) { return n.cover.outside.elements.some(function (e) { return e.type === 'image' && !e.rotation && e.xMm > n.dimensions.widthMm + n.cover.layoutSpineMm; }); });
  var nb = NOW[pk], NW = nb.dimensions.widthMm, NL = nb.cover.layoutSpineMm, NB = nb.dimensions.bleedMm;
  var tgt = nb.cover.outside.elements.filter(function (e) { return e.type === 'image' && !e.rotation && e.xMm > NW + NL; })[0];
  var poke = function (e, x, w) { return Object.assign({}, nb, { cover: Object.assign({}, nb.cover, { outside: Object.assign({}, nb.cover.outside, { elements: nb.cover.outside.elements.map(function (f) {
    return f.id === tgt.id ? Object.assign({}, f, { xMm: x, widthMm: w }) : f; }) }) }) }); };
  var pb = poke(tgt, NW + NL - NB, tgt.xMm + tgt.widthMm - (NW + NL - NB));
  var dfind = X.checkDesign(pb).filter(function (f) { return f.id === 'dc_cover_spine-edge_' + tgt.id; })[0];
  var fixed = dfind && dfind.fix ? dfind.fix.apply(pb) : null;
  var fx = fixed && fixed.cover.outside.elements.filter(function (e) { return e.id === tgt.id; })[0];
  var across = poke(tgt, NW - 20, tgt.xMm + tgt.widthMm - (NW - 20));
  check('11.18 a photo or shape of the front or back panel running a bleed onto the spine: a "look" in Design Check with "Clip it at the fold", a warning before export; clipped, it starts at the fold, its right edge kept; words, and a photo meant to run across the wrap, are not',
    pk !== -1 && dfind && dfind.severity === 'look' && dfind.fix.label === 'Clip it at the fold' && near(fx.xMm, NW + NL) && near(fx.xMm + fx.widthMm, tgt.xMm + tgt.widthMm) &&
    X.runPreflightCheck(pb, {}).some(function (i) { return i.id === 'pf_cover_spine-edge_' + tgt.id && i.severity === 'warning' && i.category === 'bleed'; }) &&
    !X.checkDesign(fixed).some(function (f) { return f.id === 'dc_cover_spine-edge_' + tgt.id; }) && !X.checkDesign(nb).some(function (f) { return /spine-edge/.test(f.id); }) &&
    !X.checkDesign(across).some(function (f) { return f.id === 'dc_cover_spine-edge_' + tgt.id; }) &&
    COVER.clipAtFold({ type: 'text', text: 'x', xMm: NW + NL - 2, widthMm: 40 }, NW + NL, 'front', NB).xMm === NW + NL - 2,
    { pk: pk, dfind: dfind && dfind.title, fx: fx && [fx.xMm, fx.widthMm], want: [NW + NL, tgt.xMm + tgt.widthMm], c: [X.runPreflightCheck(pb, {}).filter(function (i) { return /spine-edge/.test(i.id); }).map(function (i) { return i.id + i.severity + i.category; }), X.checkDesign(fixed).filter(function (f) { return /spine-edge/.test(f.id); }).length, X.checkDesign(nb).filter(function (f) { return /spine-edge/.test(f.id); }).map(function (f) { return f.id; }), X.checkDesign(across).filter(function (f) { return /spine-edge/.test(f.id); }).length] });
  var words = [APPX, NAV, GUIDES, SETUP, EXPM, src('engines/coverWrap.ts'), src('engines/coverPdf.ts'), src('engines/coverKit.ts')].join('\n');
  check('11.9 the words: no bare "ET"; nothing under 11 px in the new parts, the guides\' labels on the page included', !/[^A-Za-z]ET[^A-Za-z0-9]/.test(words.replace(/ETB2B/g, '')) && !/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/.test(GUIDES) &&
    !/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/.test(SETUP) && /cover\?: BookCover \| null;/.test(TYPES));
})();

/* ---------- 10 the cover PDF and the inner PDF ---------- */
var PDFCHECKS = (async function () {
  var sharp = require('sharp');
  var FIX = path.join(__dirname, 'fixtures', 'logo-unit');
  var FONT = Buffer.concat([fs.readFileSync(path.join(FIX, 'playfair-display-700-subset.ttf')), Buffer.alloc(16)]);
  /* every family is served the fixture font (a stand-in: no network here), every photo a picture made with sharp */
  X.setPdfEnvironment({
    fonts: { browserFaces: function () { return []; }, get: function () { return Promise.resolve({ status: 200, bytes: new Uint8Array(FONT) }); } },
    images: {
      open: function (url) { return Promise.resolve({ width: 1600, height: 1100, mime: 'image/png', passThrough: null, handle: { url: url } }); },
      render: function (img, crop, outW, outH) {
        var h = 0; for (var i = 0; i < img.handle.url.length; i++) h = (h * 31 + img.handle.url.charCodeAt(i)) >>> 0;
        return sharp({ create: { width: Math.max(1, outW), height: Math.max(1, outH), channels: 3, background: { r: 60 + (h % 140), g: 70 + ((h >> 8) % 120), b: 80 + ((h >> 16) % 110) } } })
          .png().toBuffer().then(function (b) { return { bytes: new Uint8Array(b), format: 'png' }; });
      },
      close: function () {},
      rasterizeSvg: function (svg, w, h) { return sharp({ create: { width: w, height: h, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer().then(function (b) { return new Uint8Array(b); }); }
    },
    prepareFonts: function () { return Promise.resolve(); },
    now: function () { return new Date('2026-12-01T10:00:00Z'); }
  });
  var lookup = function (doc, v) { return v instanceof X.PDFRef ? doc.context.lookup(v) : v; };
  var box = function (doc, pg, name) { var a = lookup(doc, pg.node.get(X.PDFName.of(name))); return a.asArray().map(function (n) { return lookup(doc, n).asNumber(); }); };
  var content = function (doc, pg) {
    var c = pg.node.get(X.PDFName.of('Contents')), v = lookup(doc, c);
    var list = v instanceof X.PDFArray ? v.asArray() : [c];
    return list.map(function (s) { return Buffer.from(X.decodePDFRawStream(lookup(doc, s)).decode()).toString('latin1'); }).join('\n');
  };
  var PT = 72 / 25.4;
  var b = X.applyCoverSettings(Object.assign({}, NOW[32], { printSettings: Object.assign({}, NOW[32].printSettings, { bindingType: 'perfect' }) }), Object.assign(X.coverSettingsOf(NOW[32]), { insideFront: true }));
  b = X.mapPage(b, 'cover_inside_front', function (p) {
    return Object.assign({}, p, { elements: [{ id: 'qa_inside_note', name: 'Inside note', type: 'shape', xMm: 20, yMm: 30, widthMm: b.dimensions.widthMm - 22, heightMm: 40, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
      shape: { shapeKind: 'rectangle', fill: '#C6A26B', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } }] });
  });
  var g = X.coverGeometryNow(b), W = b.dimensions.widthMm, H = b.dimensions.heightMm, bleed = b.dimensions.bleedMm;
  var opts = { mode: 'print', marks: { crop: true, bleed: false, registration: false, slug: true }, targetPpi: 150 };
  var res = await X.exportCoverPdf(b, opts);
  var bytes = new Uint8Array(await res.blob.arrayBuffer());
  var doc = await X.PDFDocument.load(bytes);
  var pages = doc.getPages();
  var margin = bleed + 12;
  /* a box as [left, bottom, right, top] in pt */
  var trim0 = box(doc, pages[0], 'TrimBox'), bleed0 = box(doc, pages[0], 'BleedBox'), media0 = box(doc, pages[0], 'MediaBox');
  check('10.1 the cover PDF: sheet 1 the outside wrap, sheet 2 the inside wrap; each (2W + S) × H at the trim, the bleed all round, room for the marks (the boxes)',
    pages.length === 2 && res.pageCount === 2 && near((trim0[2] - trim0[0]) / PT, g.widthMm, 0.01) && near((trim0[3] - trim0[1]) / PT, H, 0.01) && near(trim0[0] / PT, margin, 0.01) &&
    near((bleed0[2] - bleed0[0]) / PT, g.widthMm + 2 * bleed, 0.01) && near(bleed0[0] / PT, 12, 0.01) && near((media0[2] - media0[0]) / PT, g.widthMm + 2 * margin, 0.01) &&
    json(box(doc, pages[1], 'TrimBox')) === json(trim0), [trim0, bleed0, media0, g.widthMm]);
  var c0 = content(doc, pages[0]), c1 = content(doc, pages[1]);
  var dashed = function (c) { return ((c.match(/\[ 1 0\.75 \] 0 d([\s\S]*?)\[ \] 0 d/) || [])[1] || ''); };
  var foldAt = function (c, x) { var f = dashed(c), xs = String(Math.round((margin + x) * 1e4) / 1e4); return (f.match(new RegExp('(^|\\n)' + xs.replace('.', '\\.') + '\\d* ', 'g')) || []).length; };
  var fx = function (x) { return Math.round((margin + x) * 1000) / 1000; };
  var foldLines = dashed(c0).split('\n').filter(function (l) { return / m$/.test(l); }).map(function (l) { return Number(l.split(' ')[0]); });
  check('10.2 …the fold marks: dashed, top and bottom, at both spine folds (W and W + S from the trim\'s left), outside the bleed, on both sheets',
    foldLines.length === 4 && foldLines.filter(function (v) { return near(v, fx(g.folds[0]), 0.01); }).length === 2 && foldLines.filter(function (v) { return near(v, fx(g.folds[1]), 0.01); }).length === 2 &&
    dashed(c1).split('\n').filter(function (l) { return / m$/.test(l); }).length === 4, foldLines.concat([fx(g.folds[0]), fx(g.folds[1])]));
  var crop = function (c) { return c.split('[ 1 0.75 ] 0 d')[0]; };
  check('10.3 …the crop marks at the wrap\'s four corners only (no spine mark of a spread at the folds)', ['' + fx(0), '' + fx(g.widthMm)].every(function (x) { return crop(c0).indexOf('\n' + x + ' ') !== -1 || crop(c0).indexOf(x + ' ') !== -1; }) &&
    !new RegExp('(^|\\n)' + String(fx(g.folds[1])).replace('.', '\\.') + ' ').test(crop(c1)), crop(c0).slice(-600));
  /* the registration targets: at each panel's middle and at the sides, never on the spine between the folds, where
     they hid the fold marks (QA, 1 Dec 2026) */
  var rres = await X.exportCoverPdf(b, Object.assign({}, opts, { marks: { crop: true, bleed: false, registration: true, slug: false } }));
  var rdoc = await X.PDFDocument.load(new Uint8Array(await rres.blob.arrayBuffer()));
  var rc = content(rdoc, rdoc.getPages()[0]).split('\n');
  var crossX = [];
  for (var ri = 0; ri + 1 < rc.length; ri++) {
    var mm = /^(-?[\d.]+) (-?[\d.]+) m$/.exec(rc[ri]), ll = /^(-?[\d.]+) (-?[\d.]+) l$/.exec(rc[ri + 1]);
    if (mm && ll && near(Number(mm[1]), Number(ll[1]), 0.001) && near(Math.abs(Number(ll[2]) - Number(mm[2])), 6.4, 0.01)) crossX.push(Number(mm[1]));
  }
  var spineLo = margin + g.folds[0], spineHi = margin + g.folds[1];
  check('10.4 …registration targets at the back and front panels\' middles (top and bottom) and the sides, none on the spine',
    crossX.length === 6 && crossX.every(function (x) { return x < spineLo - 3 || x > spineHi + 3; }) &&
    crossX.filter(function (x) { return near(x, margin + W / 2, 0.01); }).length === 2 && crossX.filter(function (x) { return near(x, margin + g.folds[1] + W / 2, 0.01); }).length === 2,
    { crossX: crossX, spine: [spineLo, spineHi], sample: rc.filter(function (l) { return / [ml]$/.test(l); }).slice(0, 60) });
  check('10.4 …a warning for anything in the glue area inside (here a box running into the inside front cover\'s glue strip)', res.warnings.some(function (w) { return /^In the glue area: "Inside note"/.test(w); }), res.warnings);
  check('10.5 the cover PDF\'s name', X.coverPdfFileName('Awards Annual', 'print') === 'Awards Annual – cover, print-ready.pdf' && X.coverPdfFileName('A', 'review') === 'A – cover, review.pdf');
  var one = await X.exportCoverPdf(NOW[32], { mode: 'review' });
  var d1 = await X.PDFDocument.load(new Uint8Array(await one.blob.arrayBuffer()));
  check('10.6 a cover that prints no inside page: one sheet (review: the trim only), and the PDF says why', d1.getPages().length === 1 && near(box(d1, d1.getPages()[0], 'MediaBox')[2] / PT, X.coverGeometryNow(NOW[32]).widthMm, 0.01) &&
    one.warnings.some(function (w) { return /inside of the cover is left unprinted/.test(w); }));
  var inner = await X.exportBookPdf(b, { mode: 'review', pages: 'all', spreads: true, marks: { crop: false, bleed: false, registration: false, slug: false }, targetPpi: 72 });
  var di = await X.PDFDocument.load(new Uint8Array(await inner.blob.arrayBuffer()));
  var widths = di.getPages().map(function (p) { return Math.round(box(di, p, 'MediaBox')[2] / PT); });
  var singles = await X.exportBookPdf(b, { mode: 'review', pages: { from: 1, to: 2 }, spreads: false, marks: { crop: false, bleed: false, registration: false, slug: false }, targetPpi: 72 });
  var ds = await X.PDFDocument.load(new Uint8Array(await singles.blob.arrayBuffer()));
  check('10.7 the inner PDF starts at page 1 on a right-hand page: alone, then spreads 2–3, 4–5 …; no sheet is the cover (never 2W + S wide); every page of the book and only them',
    widths[0] === W && widths.slice(1).every(function (w, i) { return w === 2 * W || (i === widths.length - 2 && w === W); }) && widths.every(function (w) { return Math.abs(w - g.widthMm) > 1; }) &&
    1 + (widths.length - 1) * 2 - (widths[widths.length - 1] === W && widths.length > 1 ? 1 : 0) === b.pages.length && ds.getPages().length === 2, widths);

  /* the sample: the same book grown to 160 pages by a Content editor (copies of its own body page), so its spine is a
     real one; the stored cover is untouched and drawn for that spine */
  if (process.env.COVER_SAMPLE_DIR) {
    var dir = process.env.COVER_SAMPLE_DIR;
    fs.mkdirSync(dir, { recursive: true });
    var big = b, k = 0;
    while (big.pages.length < 160) {
      var copy = X.pageFromLayout(big, 'page:' + big.pages[4].id, { label: 'Plate ' + (++k), newId: function (p) { return p + '_sample_' + k; } });
      big = X.insertPagesAfter(big, big.pages[big.pages.length - 2].id, [copy]);
    }
    var sres = await X.exportCoverPdf(big, Object.assign({}, opts, { marks: { crop: true, bleed: true, registration: true, slug: true }, targetPpi: 150 }));
    var sbytes = new Uint8Array(await sres.blob.arrayBuffer());
    var sdoc = await X.PDFDocument.load(sbytes);
    var sg = X.coverGeometryNow(big);
    var outsideOnly = await X.PDFDocument.create(), insideOnly = await X.PDFDocument.create();
    var cp = await outsideOnly.copyPages(sdoc, [0]); outsideOnly.addPage(cp[0]);
    var ip = await insideOnly.copyPages(sdoc, [1]); insideOnly.addPage(ip[0]);
    var name = (big.name || 'Book').replace(/[^\w\- ]+/g, '').trim();
    fs.writeFileSync(path.join(dir, name + ' – cover, print-ready.pdf'), sbytes);
    fs.writeFileSync(path.join(dir, name + ' – cover outside wrap.pdf'), await outsideOnly.save());
    fs.writeFileSync(path.join(dir, name + ' – cover inside wrap.pdf'), await insideOnly.save());
    var sp = sdoc.getPages();
    var sfold = dashed(content(sdoc, sp[0])).split('\n').filter(function (l) { return / m$/.test(l); }).map(function (l) { return Number(l.split(' ')[0]); });
    fs.writeFileSync(path.join(dir, 'geometry.json'), JSON.stringify({ book: big.name, template: TPL[32].id, pages: big.pages.length, spineLabel: X.coverSpineLabel(big),
      widthMm: W, heightMm: H, bleedMm: bleed, spineMm: sg.spineMm, wrapMm: sg.widthMm, folds: sg.folds, hinges: sg.hinges, glue: sg.glue,
      sheets: sp.map(function (p) { return { mediaBoxPt: box(sdoc, p, 'MediaBox'), bleedBoxPt: box(sdoc, p, 'BleedBox'), trimBoxPt: box(sdoc, p, 'TrimBox') }; }),
      foldMarksXmm: sfold, foldMarksExpectedMm: [margin + sg.folds[0], margin + sg.folds[1]], warnings: sres.warnings,
      note: 'Every font is the test fixture (Playfair Display 700, a few glyphs) and every photo a flat colour: no network in the test. Positions, boxes and marks are the real ones.' }, null, 2));
  }
  X.setPdfEnvironment(null);
})();

PDFCHECKS.then(function () {
  process.stdout.write('books-cover: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}, function (err) {
  process.stderr.write('FAIL the PDF checks threw — ' + (err && err.stack || err) + '\n');
  process.stdout.write('books-cover: ' + passed + ' passed, ' + (failed + 1) + ' failed\n');
  process.exit(1);
});
