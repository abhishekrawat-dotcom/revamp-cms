// node functions/lib/books-designcheck.test.js — Books Phase 6, the design check (books-app/src/engines/designCheck.ts;
// no AI). The editor's own source is bundled in memory with its esbuild (nothing is written to books/) and run here. On a
// book made for the test it checks that each kind is found (fonts outside the design system, sizes just off the type
// scale and body text sized differently across pages, colours outside the palette and a shade off it, frames just off a
// margin or column line and just off their place on other pages, running heads and page numbers that differ from their
// master, uneven gaps in a stack), that what looks meant is left alone (covers, full-bleed photos, large differences,
// frames moved far from their master, rotated, locked and hidden frames, pages of their own size, rhythms of gaps, colours
// written another way), that each fix changes only that frame's design (the shared rules' designChanges see a design
// change and nothing else; words, photos and every other frame untouched), that "Fix all of this kind" works, that a
// 300-page book is checked in under 100 ms, that the built-in templates stay nearly quiet, and that the panel shows
// fixes to Designers only. No network, no database, no AI. Exits 1 on any failure.
'use strict';
var path = require('path'), vm = require('vm'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var rules = require('./book-rules');
/* the editor's own packages (react, lucide-react) resolve from books-app/ */
var appRequire = Module.createRequire(path.join(APP, 'package.json'));

function bundle(contents, name, external) {
  var out = esbuild.buildSync({ stdin: { contents: contents, resolveDir: APP, sourcefile: name, loader: 'tsx' }, bundle: true, write: false, format: 'cjs',
    platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: external || [] });
  var mod = { exports: {} };
  vm.runInNewContext(out.outputFiles[0].text, { module: mod, exports: mod.exports, require: appRequire, console: console, structuredClone: structuredClone,
    Date: Date, Math: Math, JSON: JSON, WeakMap: WeakMap, Map: Map, Set: Set }, { filename: name + '.js' });
  return mod.exports;
}
var D = bundle("export * from './src/engines/designCheck';", 'designcheck-entry.ts');

/* ---------- a book made for the test ---------- */
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function style(o) {
  return Object.assign({ fontFamily: 'Lora', fontSizePt: 10, fontWeight: 400, fontStyle: 'normal', color: '#1C1917', lineHeight: 1.4, letterSpacingEm: 0, textAlign: 'left',
    verticalAlign: 'top', paragraphSpacingMm: 2, columns: 1, columnGapMm: 5, insetMm: 0, textTransform: 'none' }, o || {});
}
function el(id, type, box, extra) {
  return Object.assign({ id: id, name: id, type: type, xMm: box[0], yMm: box[1], widthMm: box[2], heightMm: box[3], rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1 }, extra || {});
}
function text(id, role, box, s, extra) { return el(id, 'text', box, Object.assign({ textRole: role, text: 'Words of ' + id, textStyle: style(s) }, extra || {})); }
function photo(id, box, extra) {
  return el(id, 'image', box, Object.assign({ image: { src: '/p/' + id + '.jpg', assetId: 'a_' + id, alt: id, fit: 'cover', zoom: 1, focalX: 50, focalY: 50, naturalWidth: 4000, naturalHeight: 3000 } }, extra || {}));
}
var DS = {
  name: 'Test system', approved: true,
  colors: { paper: '#F7F5F0', surface: '#EFEBE3', ink: '#1C1917', mutedInk: '#78716C', primaryAccent: '#9A3412', secondaryAccent: '#1E3A8A', palette: ['#C6A26B', '#ABC'] },
  typography: { primaryFont: 'Lora', secondaryFont: 'Inter', displayFont: 'Playfair Display', headingFont: 'Playfair Display', bodyFont: 'Lora', captionFont: 'Inter',
    quoteFont: 'Lora', numericalFont: 'Inter', scale: { displayPt: 48, headingPt: 24, subheadingPt: 14, bodyPt: 10, captionPt: 8, quotePt: 18, folioPt: 8 }, minApprovedBodyPt: 8 },
  spacing: { baselineMm: 4, paragraphGapMm: 4, sectionGapMm: 12, imageCaptionGapMm: 3 },
  grid: { columns: 2, gutterMm: 6, margins: { top: 20, bottom: 25, inner: 22, outer: 18 } },
};
var DIM = { widthMm: 210, heightMm: 270, orientation: 'portrait', rotation: 0, margins: { top: 20, bottom: 25, inner: 22, outer: 18 }, gutterMm: 6, bleedMm: 3, safeAreaMm: 6,
  columns: 2, columnGapMm: 6, baselineGridMm: 4, spreadMode: 'facing' };
/* the guides: x 18, 22, 100, 104, 106, 110, 188, 192 (both sides of a spread); y 20 and 245 */
var RH_STYLE = { fontFamily: 'Inter', fontSizePt: 8, color: '#78716C', letterSpacingEm: 0.1, textTransform: 'uppercase' };
var MASTER = { id: 'mt', name: 'A — Text page', role: 'editorial_text', description: '', backgroundColor: '#F7F5F0', elements: [
  el('m_rh', 'header', [18, 10, 170, 5], { textRole: 'running_head', text: 'THE BOOK', textStyle: style(RH_STYLE) }),
  el('m_folio', 'pageNumber', [95, 255, 20, 5], { textRole: 'folio', text: '{{page}}', textStyle: style({ fontFamily: 'Inter', fontSizePt: 8, color: '#78716C', textAlign: 'center' }) }),
  text('m_head', 'heading', [18, 20, 170, 15], { fontFamily: 'Playfair Display', fontSizePt: 24 }),
  text('m_body', 'body', [18, 40, 82, 150], {}),
] };
/* a page made from the master: each frame linked to the master's, with `edit` to change one */
function textPage(id, edit, extra) {
  var els = MASTER.elements.map(function (m) {
    var e = clone(m); e.id = id + '_' + m.id.slice(2); e.masterElementId = m.id; e.overriddenFromMaster = false; e.text = 'Words on ' + id; return e;
  });
  if (edit) edit(els);
  return Object.assign({ id: id, orderIndex: 0, label: id, role: 'editorial_text', masterPageId: 'mt', backgroundColor: '#F7F5F0', elements: els }, extra || {});
}
function byName(els, short) { return els.filter(function (e) { return e.id.slice(e.id.indexOf('_') + 1) === short; })[0]; }
function makeBook() {
  var pages = [
    /* 1 the cover: a display font, colours and places of its own — only a colour a shade off the palette is listed */
    { id: 'cover', orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: '#5A2D82', elements: [
      text('cv_title', 'display', [19, 60, 170, 40], { fontFamily: 'Bodoni Moda', fontSizePt: 47.7, color: '#1D1A18' }),
      text('cv_sub', 'subheading', [23.3, 110, 100, 10], { fontFamily: 'Bodoni Moda', fontSizePt: 13.8, color: '#FF00AA' }),
    ] },
    textPage('p2'),                                                                                   // as the master: nothing
    textPage('p3', function (e) { byName(e, 'body').textStyle.fontFamily = 'Merriweather'; }),       // fonts
    textPage('p4', function (e) { byName(e, 'head').textStyle.fontSizePt = 23.8; }),                // sizes: near the scale
    textPage('p5', function (e) { byName(e, 'body').textStyle.fontSizePt = 11; }),                  // sizes: body differs
    textPage('p6', function (e) {                                                                     // colours
      byName(e, 'body').textStyle.color = '#1D1A18';
      e.push(el('p6_panel', 'shape', [106, 40, 82, 60], { shape: { shapeKind: 'rectangle', fill: '#123456', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } }));
      e.push(text('p6_ok1', 'caption', [106, 110, 82, 10], { fontFamily: 'Inter', fontSizePt: 8, color: 'rgb(28, 25, 23)' }));   // the ink, written another way
      e.push(text('p6_ok2', 'caption', [106, 125, 82, 10], { fontFamily: 'Inter', fontSizePt: 8, color: '#aabbcc' }));          // the palette's #ABC
      e.push(text('p6_ok3', 'caption', [106, 140, 82, 10], { fontFamily: 'Inter', fontSizePt: 8, color: '#c6a26bcc' }));        // a palette colour, see-through
    }),
    textPage('p7', function (e) { var b = byName(e, 'body'); b.xMm = 18.8; b.overriddenFromMaster = true; }),   // alignment: off its master place
    textPage('p8', function (e) { e.push(text('p8_quote', 'quote', [19.2, 200, 81, 20], { fontSize: 18, fontSizePt: 18 })); }),  // alignment: off the grid
    textPage('p9', function (e) { var r = byName(e, 'rh'); r.yMm = 11.5; r.text = 'CHAPTER TWO'; r.overriddenFromMaster = true; }),  // furniture: place
    textPage('p10', function (e) { byName(e, 'folio').textStyle.fontSizePt = 8.6; }),               // furniture: style
    textPage('p11', function (e) {                                                                    // spacing: 5, 6, 5
      e.splice(2, 2);
      e.push(photo('p11_a', [106, 20, 82, 60]), photo('p11_b', [106, 85, 82, 60]), photo('p11_c', [106, 151, 82, 60]), photo('p11_d', [106, 216, 82, 25]));
    }),
    /* meant: a body frame moved far from its master; a full-bleed photo */
    textPage('p12', function (e) { var b = byName(e, 'body'); b.xMm = 106; b.overriddenFromMaster = true; e.push(photo('p12_bleed', [-3, -3, 216, 276], { zIndex: 0 })); }),
    /* meant: a running head moved far on purpose; a light page number on a dark page */
    textPage('p13', function (e) {
      var r = byName(e, 'rh'); r.yMm = 250; r.overriddenFromMaster = true;
      var f = byName(e, 'folio'); f.textStyle.color = '#F7F5F0'; f.overriddenFromMaster = true;
    }, { backgroundColor: '#1C1917' }),
    /* meant: a lead paragraph much larger; frames well off the grid; rotated, locked and hidden frames near it; rhythms of gaps */
    textPage('p14', function (e) {
      e.splice(2, 2);
      e.push(text('p14_lead', 'body', [30, 20, 60, 30], { fontSizePt: 13 }));
      e.push(text('p14_rot', 'caption', [18.7, 60, 40, 8], { fontFamily: 'Inter', fontSizePt: 8 }, { rotation: 90 }));
      e.push(text('p14_lock', 'caption', [18.7, 75, 40, 8], { fontFamily: 'Inter', fontSizePt: 8 }, { locked: true }));
      e.push(text('p14_hid', 'caption', [18.7, 90, 40, 8], { fontFamily: 'Comic Neue', fontSizePt: 8.2, color: '#1D1A18' }, { hidden: true }));
      /* a question-and-answer column: question to answer 1 mm, answer to the next question 2 mm, after the heading 8 mm */
      e.push(text('p14_h', 'heading', [110, 20, 78, 12], { fontFamily: 'Playfair Display', fontSizePt: 24 }));
      [0, 1, 2].forEach(function (i) {
        var y = 40 + i * 33;
        e.push(text('p14_q' + i, 'subheading', [110, y, 78, 10], { fontFamily: 'Playfair Display', fontSizePt: 14 }));
        e.push(text('p14_a' + i, 'body', [110, y + 11, 78, 20], {}));
      });
    }),
    /* meant: a fold-out of its own size, its frames placed for it */
    textPage('p15', function (e) { byName(e, 'body').xMm = 19; e.push(text('p15_x', 'body', [101.3, 40, 60, 40], {})); },
      { dimensionsOverride: Object.assign(clone(DIM), { widthMm: 420 }) }),
  ];
  /* three gallery pages with no master: a page number and a caption meant to sit in one place */
  ['g1', 'g2', 'g3'].forEach(function (id, i) {
    pages.push({ id: id, orderIndex: 0, label: id, role: 'image_gallery', backgroundColor: '#F7F5F0', elements: [
      photo(id + '_ph', [-3, -3, 216, 200]),
      text(id + '_cap', 'caption', [18 + (i === 2 ? 1.4 : 0), 205, 82, 10], { fontFamily: 'Inter', fontSizePt: 8 }, { name: 'Gallery caption' }),
      el(id + '_fo', 'pageNumber', [95 + (i === 2 ? 0.8 : 0), 255, 20, 5], { name: 'Page number', textRole: 'folio', text: '{{page}}', textStyle: style({ fontFamily: 'Inter', fontSizePt: 8, color: '#78716C', textAlign: 'center' }) }),
    ] });
  });
  pages.forEach(function (p, i) { p.orderIndex = i; });
  return { id: 'qa-designcheck', name: 'Design check test book', subtitle: '', category: '', status: 'draft', unit: 'mm', coverThumbnail: '',
    dimensions: DIM, designSystem: DS, masterPages: [MASTER], chapters: [], contentSections: [{ id: 's1', title: 'One', kind: 'body', body: 'Words', orderIndex: 0 }],
    imageAssets: [], pages: pages, printSettings: { bindingType: 'perfect' }, customDimensionPresets: [], createdAt: '1', updatedAt: '1' };
}

function find(fs, kind, pageId, elementId) {
  return fs.filter(function (f) { return f.kind === kind && f.pageId === pageId && (elementId === undefined || f.elementId === elementId); });
}
function elOf(book, id) { for (var i = 0; i < book.pages.length; i++) for (var j = 0; j < book.pages[i].elements.length; j++) if (book.pages[i].elements[j].id === id) return book.pages[i].elements[j]; return null; }
function pageOf(book, id) { return book.pages.filter(function (p) { return p.id === id; })[0]; }
/* the book's content: words, photos, manuscript, chapters, page order and labels (book-rules' content keys) */
function contentOf(book) {
  return JSON.stringify({ name: book.name, chapters: book.chapters, sections: book.contentSections, assets: book.imageAssets, pages: book.pages.map(function (p) {
    return { id: p.id, label: p.label, chapterId: p.chapterId, elements: p.elements.map(function (e) {
      var img = null;
      if (e.image) { img = {}; rules.CONTENT_IMAGE_KEYS.forEach(function (k) { img[k] = e.image[k]; }); }
      return { id: e.id, text: e.text, contentSectionId: e.contentSectionId, image: img };
    }) };
  }) });
}
/* every frame and page but the ones named, exactly as they were */
function othersSame(a, b, pageIds, elementIds) {
  for (var i = 0; i < a.pages.length; i++) {
    var p = a.pages[i], q = b.pages[i];
    if (pageIds.indexOf(p.id) === -1 && !rules.same(p, q)) return 'page ' + p.id;
    for (var j = 0; j < p.elements.length; j++) if (elementIds.indexOf(p.elements[j].id) === -1 && !rules.same(p.elements[j], q.elements[j])) return 'frame ' + p.elements[j].id;
  }
  return rules.same(Object.assign({}, a, { pages: null }), Object.assign({}, b, { pages: null })) ? '' : 'the book outside its pages';
}

/* ---------- 1 each kind is found ---------- */
var book = makeBook(), before = JSON.stringify(book);
var F = D.checkDesign(book);
check('1.0 the book handed in is not changed', JSON.stringify(book) === before);
check('1.0b every finding has an id, a kind, a severity, a page, a title and words that say what to do', F.length > 0 && F.every(function (f) {
  return f.id && f.kind && (f.severity === 'look' || f.severity === 'note') && f.pageId && f.pageNumber > 0 && f.title && f.detail && !/\bET\b/.test(f.title + f.detail + (f.fix ? f.fix.label : ''));
}), F.filter(function (f) { return !f.detail; }));
check('1.0c finding ids are unique', new Set(F.map(function (f) { return f.id; })).size === F.length);
var fFont = find(F, 'fonts', 'p3', 'p3_body');
check('1.1 a font outside the design system is a note, with the fix "Use Lora" (the design system\'s body font)', fFont.length === 1 && fFont[0].severity === 'note' && fFont[0].fix && fFont[0].fix.label === 'Use Lora' && /Merriweather/.test(fFont[0].detail), fFont);
var fNear = find(F, 'sizes', 'p4', 'p4_head');
check('1.2 a size 0.2 pt off the scale (23.8 for 24) is a slip, fix "Use 24 pt"', fNear.length === 1 && fNear[0].severity === 'look' && fNear[0].fix.label === 'Use 24 pt', fNear);
var fBody = find(F, 'sizes', 'p5', 'p5_body');
check('1.3 the same body frame sized 11 pt on one page and 10 pt on the others is a note, fix "Use 10 pt"', fBody.length === 1 && fBody[0].severity === 'note' && fBody[0].fix.label === 'Use 10 pt', fBody);
var fNearC = find(F, 'colours', 'p6', 'p6_body');
check('1.4 a colour a shade off the ink (#1D1A18) is a slip, fix "Use #1C1917"', fNearC.length === 1 && fNearC[0].severity === 'look' && fNearC[0].fix.label === 'Use #1C1917', fNearC);
var fFar = find(F, 'colours', 'p6', 'p6_panel');
check('1.5 a colour far from the palette (#123456) is a note with no fix (only a Designer knows what it should be)', fFar.length === 1 && fFar[0].severity === 'note' && !fFar[0].fix, fFar);
check('1.6 colours written another way are the palette\'s: rgb(28, 25, 23), #aabbcc for #ABC, #c6a26bcc (see-through)', find(F, 'colours', 'p6').length === 2, find(F, 'colours', 'p6'));
var fMaster = find(F, 'alignment', 'p7', 'p7_body');
check('1.7 a body frame 0.8 mm off its master place (moved, so marked overridden) is a slip, fix "Match the master"', fMaster.length === 1 && fMaster[0].fix.label === 'Match the master', fMaster);
var fGrid = find(F, 'alignment', 'p8', 'p8_quote');
check('1.8 a frame whose edges are 1.2 mm and 0.2 mm off margin and column lines is a slip, fix "Snap to the guides"', fGrid.length === 1 && fGrid[0].fix.label === 'Snap to the guides' && /left and right/.test(fGrid[0].detail), fGrid);
var fRh = find(F, 'furniture', 'p9', 'p9_rh');
check('1.9 a running head 1.5 mm off the master (its words changed, so marked overridden) is a slip, fix "Match the master"', fRh.length === 1 && fRh[0].fix.label === 'Match the master' && /place/.test(fRh[0].detail), fRh);
var fFolio = find(F, 'furniture', 'p10', 'p10_folio');
check('1.10 a page number in 8.6 pt where the master has 8 pt is listed, fix "Match the master"', fFolio.length === 1 && /size/.test(fFolio[0].detail), fFolio);
var fSp = find(F, 'spacing', 'p11');
check('1.11 photos stacked with gaps of 5, 6 and 5 mm are a slip, fix "Even the gaps"', fSp.length === 1 && fSp[0].fix.label === 'Even the gaps' && fSp[0].elementId === 'p11_c', fSp);
check('1.12 a page number off the other gallery pages by 0.8 mm (no master) is listed, fix "Match the other pages"', find(F, 'furniture', 'g3', 'g3_fo').length === 1 && find(F, 'furniture', 'g3', 'g3_fo')[0].fix.label === 'Match the other pages');
check('1.13 a caption 1.4 mm off where the other gallery pages have it is listed, fix "Match the other pages"', find(F, 'alignment', 'g3', 'g3_cap').length === 1 && find(F, 'alignment', 'g3', 'g3_cap')[0].fix.label === 'Match the other pages', find(F, 'alignment', 'g3'));
var kinds = new Set(F.map(function (f) { return f.kind; }));
check('1.14 all six kinds are found', ['fonts', 'sizes', 'colours', 'alignment', 'furniture', 'spacing'].every(function (k) { return kinds.has(k); }), Array.from(kinds));
var grouped = D.groupFindings(F);
check('1.15 the findings group by kind, in a fixed order, with labels (the six, then the cover\'s and spread frames\' own: books-cover, books-spread)', grouped.length === 8 && grouped[0].kind === 'fonts' && grouped[6].kind === 'cover' && grouped[7].kind === 'spread' &&
  grouped.length === 6 + D.extraDesignChecks().reduce(function (n, m) { return n + m.kinds.length; }, 0) && grouped.every(function (g) { return g.label && g.about; }) &&
  grouped.reduce(function (n, g) { return n + g.findings.length; }, 0) === F.length);

/* ---------- 2 what looks meant is not flagged ---------- */
check('2.1 nothing on a page that is as its master', find(F, 'fonts', 'p2').concat(find(F, 'sizes', 'p2'), find(F, 'colours', 'p2'), find(F, 'alignment', 'p2'), find(F, 'furniture', 'p2'), find(F, 'spacing', 'p2')).length === 0,
  F.filter(function (f) { return f.pageId === 'p2'; }));
var cover = F.filter(function (f) { return f.pageId === 'cover'; });
check('2.2 the cover: only the title\'s colour a shade off the ink — not its own font, its size, its far colour, its background or its place', cover.length === 1 && cover[0].kind === 'colours' && cover[0].elementId === 'cv_title', cover);
check('2.3 a body frame moved far from its master (overridden) and a full-bleed photo are left alone', F.filter(function (f) { return f.pageId === 'p12'; }).length === 0, F.filter(function (f) { return f.pageId === 'p12'; }));
check('2.4 a running head moved far on purpose, and a light page number on a dark page, are left alone', F.filter(function (f) { return f.pageId === 'p13'; }).length === 0, F.filter(function (f) { return f.pageId === 'p13'; }));
var p14 = F.filter(function (f) { return f.pageId === 'p14'; });
check('2.5 a lead paragraph 3 pt larger, a frame 8 mm off the margin, rotated, locked and hidden frames, and a question-and-answer rhythm of gaps are left alone', p14.length === 0, p14);
check('2.6 a page of its own size is left out of the place checks', F.filter(function (f) { return f.pageId === 'p15' && f.kind !== 'fonts' && f.kind !== 'colours'; }).length === 0, F.filter(function (f) { return f.pageId === 'p15'; }));
check('2.7 the two gallery pages that agree are not listed', F.filter(function (f) { return f.pageId === 'g1' || f.pageId === 'g2'; }).length === 0, F.filter(function (f) { return f.pageId === 'g1' || f.pageId === 'g2'; }));
(function () {
  var b = makeBook(); var e = elOf(b, 'p7_body'); e.xMm = 22; // 4 mm: more than 3 mm is a place of its own
  var fs = D.checkDesign(b);
  check('2.8 a frame 4 mm from its master place (over 3 mm) is taken as meant', find(fs, 'alignment', 'p7').length === 0, find(fs, 'alignment', 'p7'));
  b = makeBook(); elOf(b, 'p4_head').textStyle.fontSizePt = 23.5; // exactly half a point: a deliberate half-point step
  check('2.9 a size exactly half a point off the scale (23.5) is not a slip', find(D.checkDesign(b), 'sizes', 'p4').length === 0);
  b = makeBook(); elOf(b, 'p8_quote').xMm = 20; elOf(b, 'p8_quote').widthMm = 80; // 2 mm off: a round offset, meant
  check('2.10 an edge exactly 2 mm off a margin is taken as meant', find(D.checkDesign(b), 'alignment', 'p8').length === 0, find(D.checkDesign(b), 'alignment', 'p8'));
})();

/* ---------- 3 each fix changes only what it should ---------- */
function tryFix(label, f, wantPage, wantEls, extraCheck) {
  if (!f || !f.fix) { check(label + ': there is a finding with a fix', false); return null; }
  var b = makeBook(), was = JSON.stringify(b);
  var next = f.fix.apply(b);
  check(label + ': the book handed in is not changed', JSON.stringify(b) === was);
  var why = rules.designChanges(b, next);
  check(label + ': the shared rules see a design change, on that page only', why.length > 0 && why.every(function (w) { return w.indexOf('"' + wantPage + '"') === 0; }), why);
  check(label + ': words, photos, manuscript and page order untouched', contentOf(b) === contentOf(next));
  var other = othersSame(b, next, f.elementId ? [wantPage] : [], wantEls);
  check(label + ': every other frame and page is exactly as it was', other === '', other);
  check(label + ': the finding is gone after the fix', !D.checkDesign(next).some(function (g) { return g.id === f.id; }));
  if (extraCheck) extraCheck(next, b);
  return next;
}
tryFix('3.1 font', fFont[0], 'p3', ['p3_body'], function (n) { check('3.1 font: the frame is set in Lora, its size kept', elOf(n, 'p3_body').textStyle.fontFamily === 'Lora' && elOf(n, 'p3_body').textStyle.fontSizePt === 10); });
tryFix('3.2 size', fNear[0], 'p4', ['p4_head'], function (n) { check('3.2 size: 24 pt', elOf(n, 'p4_head').textStyle.fontSizePt === 24); });
tryFix('3.3 body size', fBody[0], 'p5', ['p5_body'], function (n) { check('3.3 body size: 10 pt', elOf(n, 'p5_body').textStyle.fontSizePt === 10); });
tryFix('3.4 colour', fNearC[0], 'p6', ['p6_body'], function (n) { check('3.4 colour: #1C1917', elOf(n, 'p6_body').textStyle.color === '#1C1917'); });
tryFix('3.5 master place', fMaster[0], 'p7', ['p7_body'], function (n) { var e = elOf(n, 'p7_body'); check('3.5 master place: back at 18 mm, its size kept', e.xMm === 18 && e.yMm === 40 && e.widthMm === 82 && e.heightMm === 150, e); });
tryFix('3.6 snap', fGrid[0], 'p8', ['p8_quote'], function (n) { var e = elOf(n, 'p8_quote'); check('3.6 snap: between the margin and the column line (18 to 100 mm), top and height kept', e.xMm === 18 && e.widthMm === 82 && e.yMm === 200 && e.heightMm === 20, e); });
tryFix('3.7 running head', fRh[0], 'p9', ['p9_rh'], function (n) { var e = elOf(n, 'p9_rh'); check('3.7 running head: at the master\'s place, its words kept', e.yMm === 10 && e.text === 'CHAPTER TWO', e); });
tryFix('3.8 page number', fFolio[0], 'p10', ['p10_folio'], function (n) { check('3.8 page number: 8 pt', elOf(n, 'p10_folio').textStyle.fontSizePt === 8); });
tryFix('3.9 spacing', fSp[0], 'p11', ['p11_c', 'p11_d'], function (n, b) {
  check('3.9 spacing: the third and fourth photos move up 1 mm, so every gap is 5 mm; the first two stay', elOf(n, 'p11_a').yMm === 20 && elOf(n, 'p11_b').yMm === 85 && elOf(n, 'p11_c').yMm === 150 && elOf(n, 'p11_d').yMm === 215 &&
    elOf(n, 'p11_c').heightMm === elOf(b, 'p11_c').heightMm);
});
(function () {
  var b = makeBook(); var c = find(D.checkDesign(b), 'colours', 'cover', 'cv_title')[0];
  var n = c && c.fix ? c.fix.apply(b) : b;
  check('3.10 a cover colour fix changes only the title\'s colour', elOf(n, 'cv_title').textStyle.color === '#1C1917' && contentOf(b) === contentOf(n) && othersSame(b, n, ['cover'], ['cv_title']) === '');
  /* a see-through near miss keeps its see-through */
  b = makeBook(); elOf(b, 'p6_body').textStyle.color = '#1D1A1880';
  var f = find(D.checkDesign(b), 'colours', 'p6', 'p6_body')[0];
  check('3.11 a see-through colour a shade off is fixed to the palette colour, see-through kept', !!(f && f.fix) && elOf(f.fix.apply(b), 'p6_body').textStyle.color === '#1C191780', f && f.fix && elOf(f.fix.apply(b), 'p6_body').textStyle.color);
  /* a fix applied to a book where the frame has since gone does nothing */
  b = makeBook(); var g = find(D.checkDesign(b), 'alignment', 'p7')[0];
  var gone = makeBook(); pageOf(gone, 'p7').elements = pageOf(gone, 'p7').elements.filter(function (e) { return e.id !== 'p7_body'; });
  check('3.12 a fix for a frame no longer there returns the book as it is', !!(g && g.fix) && g.fix.apply(gone) === gone);
})();

/* ---------- 4 fix all ---------- */
(function () {
  var b = makeBook(), fs = D.checkDesign(b);
  D.DESIGN_CHECK_KINDS.forEach(function (k) {
    var mine = fs.filter(function (f) { return f.kind === k.kind && f.fix; });
    if (!mine.length) return;
    var n = D.applyFixes(b, fs.filter(function (f) { return f.kind === k.kind; }));
    var after = D.checkDesign(n);
    check('4.' + k.kind + ' fix all: none of this kind\'s fixable findings is left', !after.some(function (f) { return f.kind === k.kind && f.fix; }), after.filter(function (f) { return f.kind === k.kind; }));
    check('4.' + k.kind + ' fix all: design only, words and photos untouched', contentOf(b) === contentOf(n) && rules.designChanges(b, n).length > 0);
    check('4.' + k.kind + ' fix all: notes without a fix are kept as they were', after.filter(function (f) { return f.kind === k.kind && !f.fix; }).length === fs.filter(function (f) { return f.kind === k.kind && !f.fix; }).length);
  });
  var all = D.applyFixes(b, fs), again = D.checkDesign(all);
  check('4.9 every fix at once: no fixable finding is left (the fixes do not undo each other)', !again.some(function (f) { return f.fix; }), again.filter(function (f) { return f.fix; }));
  check('4.10 every fix at once: the book handed in is not changed, and the content is the same', JSON.stringify(b) === JSON.stringify(makeBook()) && contentOf(all) === contentOf(b));
  check('4.11 nothing to fix gives back the same book', D.applyFixes(b, []) === b);
})();

/* ---------- 5 small parts ---------- */
check('5.1 colours written any of the usual ways', D.normaliseColour('#ABC').hex === '#aabbcc' && D.normaliseColour('rgb(255, 0, 0)').hex === '#ff0000' &&
  D.normaliseColour('rgba(0,0,0,0.5)').alpha === 0.5 && D.normaliseColour('transparent') === null && D.normaliseColour('#00000000') === null && D.normaliseColour('red') === null && D.normaliseColour('') === null);
check('5.2 colour distance: the same colour is 0, a shade apart is small, black and white far apart', D.colourDistance('#1c1917', '#1c1917') === 0 && D.colourDistance('#1c1917', '#1d1a18') < 2 && D.colourDistance('#000000', '#ffffff') > 90);
check('5.3 a book with no pages or no design system gives no findings (and does not fail)', D.checkDesign({ pages: [] }).length === 0 && D.checkDesign({ pages: [{ id: 'x', elements: [] }] }).length === 0);
check('5.4 thresholds are the agreed ones', D.THRESHOLDS.sizeNearPt === 0.5 && D.THRESHOLDS.guideNearMm === 2 && D.THRESHOLDS.crossPageMm === 3 && D.THRESHOLDS.spacingMm === 2);

/* ---------- 6 speed: a 300-page book under 100 ms ---------- */
(function () {
  var b = makeBook(), pages = [b.pages[0]];
  for (var i = 1; i < 300; i++) {
    var src = b.pages[1 + ((i - 1) % (b.pages.length - 1))];
    var p = clone(src); p.id = src.id + '_' + i; p.label = 'Page ' + (i + 1); p.orderIndex = i;
    p.elements.forEach(function (e) { e.id = e.id + '_' + i; });
    for (var k = 0; k < 6; k++) p.elements.push(text(p.id + '_x' + k, k % 2 ? 'caption' : 'body', [110, 20 + k * 30, 78, 25 + (k === 3 ? 0.7 : 0)], k % 2 ? { fontFamily: 'Inter', fontSizePt: 8 } : {}));
    pages.push(p);
  }
  b.pages = pages;
  D.checkDesign(b); // warm up
  var best = Infinity, count = 0;
  for (var r = 0; r < 3; r++) { var t0 = process.hrtime.bigint(); count = D.checkDesign(b).length; var ms = Number(process.hrtime.bigint() - t0) / 1e6; if (ms < best) best = ms; }
  check('6.1 a 300-page book (' + b.pages.reduce(function (n, p) { return n + p.elements.length; }, 0) + ' frames) is checked in under 100 ms (took ' + best.toFixed(1) + ' ms, ' + count + ' findings)', best < 100, best);
  var t1 = process.hrtime.bigint(); var fixed = D.applyFixes(b, D.checkDesign(b)); var fixMs = Number(process.hrtime.bigint() - t1) / 1e6;
  check('6.2 fixing everything in it takes under a second (took ' + fixMs.toFixed(0) + ' ms)', fixMs < 1000 && fixed !== b, fixMs);
})();

/* ---------- 7 the built-in templates stay nearly quiet (they are designed on purpose) ---------- */
(function () {
  var T = bundle([
    "export { createProjectFromBookTemplate } from './src/data/sampleProject';",
    "export { applyPremiumTemplate, PREMIUM_BOOK_TEMPLATES } from './src/data/premiumTemplates';",
    "export { BUILTIN_BOOK_TEMPLATES } from './src/data/bookTemplates';",
  ].join('\n'), 'designcheck-templates-entry.ts');
  var premium = new Set(T.PREMIUM_BOOK_TEMPLATES.map(function (t) { return t.id; }));
  var worst = { n: 0 }, total = 0, looksByKind = {};
  T.BUILTIN_BOOK_TEMPLATES.forEach(function (t) {
    var p = T.createProjectFromBookTemplate(t.id);
    if (premium.has(t.id)) p = T.applyPremiumTemplate(p, t.id);
    var fs = D.checkDesign(p);
    total += fs.length;
    fs.forEach(function (f) { looksByKind[f.kind] = (looksByKind[f.kind] || 0) + 1; });
    if (fs.length > worst.n) worst = { n: fs.length, name: t.name };
  });
  var n = T.BUILTIN_BOOK_TEMPLATES.length;
  check('7.1 across the ' + n + ' built-in templates the check lists at most 5 things in any one (worst: ' + worst.n + ', ' + (worst.name || '-') + ')', worst.n <= 5, worst);
  check('7.2 …and on average under 2 a template (' + (total / n).toFixed(2) + ': ' + JSON.stringify(looksByKind) + ')', total / n < 2, looksByKind);
})();

/* ---------- 8 the panel: fixes for Designers only ---------- */
(function () {
  var React = appRequire('react');
  var server = appRequire('react-dom/server');
  var P = bundle("export { DesignCheckPanel } from './src/components/DesignCheckPanel';", 'designcheck-panel-entry.tsx', ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react']);
  var b = makeBook(), noop = function () {};
  var designer = server.renderToStaticMarkup(React.createElement(P.DesignCheckPanel, { project: b, canDesign: true, onGoTo: noop, onApply: noop, onClose: noop }));
  var editor = server.renderToStaticMarkup(React.createElement(P.DesignCheckPanel, { project: b, canDesign: false, onGoTo: noop, onApply: noop, onClose: noop }));
  check('8.1 the panel lists the findings by kind with counts, each with "Go to", for both roles', [designer, editor].every(function (h) {
    return /Design check/.test(h) && /Fonts outside the design system \(\d+\)/.test(h) && /Spacing \(1\)/.test(h) && (h.match(/>Go to</g) || []).length >= 6;
  }));
  check('8.2 a Designer sees each fix and "Fix all of this kind"', /Fix all of this kind/.test(designer) && /Use Lora/.test(designer) && /Even the gaps/.test(designer));
  check('8.3 a Content editor sees the list read-only, with a line saying a Designer can fix these', !/Fix all of this kind/.test(editor) && !/Use Lora/.test(editor) && !/Even the gaps/.test(editor) && /A Designer can fix them/.test(editor));
  check('8.4 no bare "ET" in the panel', !/\bET\b/.test(designer.replace(/<[^>]+>/g, ' ')));
})();

/* ---------- the result ---------- */
process.stdout.write('books-designcheck: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
