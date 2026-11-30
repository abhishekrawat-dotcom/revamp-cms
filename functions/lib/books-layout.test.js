// node functions/lib/books-layout.test.js — Books Phase 6, AI layout suggestions: the editor's own logic
// (books-app/src/engines/layoutSuggest.ts), bundled in memory with the editor's esbuild and run here. It checks what is
// asked of ETB2B AI (the page's size, margins as they fall on a left- or right-hand page, columns and frames, word
// counts but never the words, photos or charts) and what is done with an answer: applying a layout moves and resizes
// frames only (the shared rules, lib/book-rules.js, see only position and size changes; text, photos and charts are
// untouched), and a layout that puts a frame in the margins, off the column grid, makes text overflow, makes frames
// overlap, runs past the bleed or moves a locked or turned frame is refused with the reason. Ids the page doesn't
// have are ignored. Text fit is textEngine's real fitTextToFrame (Node's plain measure), or a stand-in where a test
// needs exact numbers. No network, no database, no AI. Exits 1 on any failure.
'use strict';
var path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var rules = require('./book-rules');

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
var L = load('engines/layoutSuggest.ts');
function clone(v) { return JSON.parse(JSON.stringify(v)); }

/* a stand-in for fitTextToFrame where a test needs exact numbers: a frame holds heightMm words */
function fakeFit(el, text) {
  var n = String(text || '').trim() ? String(text).trim().split(/\s+/).length : 0, cap = Math.floor(el.heightMm);
  return n <= cap ? { fits: true, overflowWords: 0 } : { fits: false, overflowWords: n - cap };
}

var style = { fontFamily: 'Lora', fontSizePt: 10, fontWeight: 400, color: '#1C1917', lineHeight: 1.4, letterSpacingEm: 0, textAlign: 'left', verticalAlign: 'top',
  paragraphSpacingMm: 2, columns: 1, columnGapMm: 5, insetMm: 0 };
var BODY = Array.from({ length: 120 }, function (_, i) { return 'word' + i; }).join(' ');
function el(id, type, x, y, w, h, extra) {
  return Object.assign({ id: id, name: id, type: type, xMm: x, yMm: y, widthMm: w, heightMm: h, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1 }, extra || {});
}
function text(id, role, x, y, w, h, words, extra) { return el(id, 'text', x, y, w, h, Object.assign({ textRole: role, text: words, textStyle: style }, extra || {})); }
function makeBook() {
  var dims = { widthMm: 240, heightMm: 300, orientation: 'portrait', rotation: 0, margins: { top: 20, bottom: 24, inner: 22, outer: 18 }, gutterMm: 12, bleedMm: 3,
    safeAreaMm: 5, columns: 2, columnGapMm: 6, baselineGridMm: 4, spreadMode: 'facing' };
  var page3 = { id: 'p3', orderIndex: 2, label: 'Essay', role: 'editorial_text', backgroundColor: '#F7F5F0', masterPageId: 'mp1', elements: [
    text('f_head', 'heading', 22, 20, 200, 20, 'Forms of Light', { zIndex: 3 }),
    text('f_body', 'body', 22, 50, 97, 200, BODY, { zIndex: 2 }),
    el('f_photo', 'image', 125, 50, 97, 120, { zIndex: 1, image: { src: '/books/samples/courtyard.jpg', assetId: 'as_1', alt: 'Courtyard', fit: 'cover', zoom: 1, focalX: 50, focalY: 50,
      naturalWidth: 3000, naturalHeight: 2000, captionText: 'At dusk' } }),
    text('f_cap', 'caption', 125, 175, 97, 15, 'Plate one, the courtyard', { zIndex: 4, masterElementId: 'm_cap', overriddenFromMaster: false }),
    el('f_logo', 'logo', 200, 270, 20, 10, { locked: true, zIndex: 5 }),
    el('f_turn', 'shape', 30, 258, 20, 5, { rotation: 15, zIndex: 6, shape: { shapeKind: 'rule', fill: '#000', stroke: '#000', strokeWidthMm: 0.3, cornerRadiusMm: 0 } }),
    el('f_folio', 'pageNumber', 22, 282, 20, 6, { text: '{{page}}', textStyle: style, zIndex: 7 }),
    text('f_hidden', 'body', 22, 50, 50, 50, 'Hidden words', { hidden: true, zIndex: 8 })] };
  return {
    id: 'b1', name: 'Forms of Light', subtitle: '', category: '', status: 'draft', unit: 'mm', coverThumbnail: '', dimensions: dims,
    designSystem: { name: 'DS' }, printSettings: {}, customDimensionPresets: [], imageAssets: [], chapters: [], contentSections: [], createdAt: '1', updatedAt: '1',
    masterPages: [{ id: 'mp1', name: 'A — Text page', role: 'editorial_text', description: '', backgroundColor: '#F7F5F0', elements: [
      text('m_head', 'heading', 22, 20, 200, 20, 'Master heading'), text('m_cap', 'caption', 125, 175, 97, 15, 'Master caption'),
      el('m_folio', 'pageNumber', 22, 282, 20, 6, { text: '{{page}}', textStyle: style })] }],
    pages: [
      { id: 'p1', orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: '#111111', elements: [text('c_title', 'display', 18, 60, 97, 30, 'Forms of Light')] },
      { id: 'p2', orderIndex: 1, label: 'Left page', role: 'editorial_text', backgroundColor: '#F7F5F0', elements: [text('l_body', 'body', 18, 20, 97, 200, 'Some words here')] },
      page3]
  };
}
function mv(id, x, y, w, h) { return { id: id, xMm: x, yMm: y, widthMm: w, heightMm: h }; }
function S(frames) { return { title: 't', rationale: 'r', frames: frames }; }
function elOf(book, pageId, id) { var p = book.pages.filter(function (x) { return x.id === pageId; })[0]; return p && p.elements.filter(function (e) { return e.id === id; })[0]; }
function has(problems, re) { return problems.some(function (p) { return re.test(p); }); }

/* ---------- 1 what is asked ---------- */
var book = makeBook();
var req = L.pageForAi(book, 'p3', { note: '  more space for the photo  ' });
var pg = req && req.page;
check('1.1 the request: the page\'s size, bleed, binding side, margins as they fall on it, columns, column gap and column edges',
  !!pg && pg.widthMm === 240 && pg.heightMm === 300 && pg.bleedMm === 3 && pg.bindingSide === 'left' && JSON.stringify(pg.margins) === JSON.stringify({ top: 20, bottom: 24, left: 22, right: 18 }) &&
  pg.columns === 2 && pg.gutterMm === 6 && JSON.stringify(pg.columnEdges) === JSON.stringify([{ leftMm: 22, rightMm: 119 }, { leftMm: 125, rightMm: 222 }]) &&
  Object.keys(req).sort().join() === 'designNotes,masters,page', req);
var left = L.pageForAi(book, 'p2').page, cover = L.pageForAi(book, 'p1').page;
check('1.2 a left-hand page and the cover have the inside margin on the right; a right-hand page on the left',
  left.bindingSide === 'right' && left.margins.left === 18 && left.margins.right === 22 && left.columnEdges[0].leftMm === 18 && left.columnEdges[1].rightMm === 218 &&
  cover.bindingSide === 'right' && pg.bindingSide === 'left', [left, cover.bindingSide]);
var ids = pg.frames.map(function (f) { return f.id; });
function F(id) { return pg.frames.filter(function (f) { return f.id === id; })[0] || {}; }
check('1.3 every visible frame, bottom layer first; a hidden frame is not sent', ids.join() === 'f_photo,f_body,f_head,f_cap,f_logo,f_turn,f_folio', ids);
check('1.4 each frame: id, kind, name, role, position and size; word counts and the area the words need for text; a photo\'s shape; locked or turned frames marked',
  F('f_body').type === 'text' && F('f_body').role === 'body' && F('f_body').words === 120 && F('f_body').needsAreaMm2 > 0 && F('f_body').needsAreaMm2 <= 97 * 200 &&
  F('f_body').xMm === 22 && F('f_body').widthMm === 97 && F('f_head').role === 'heading' && F('f_head').words === 3 &&
  F('f_photo').imageAspect === 1.5 && F('f_photo').words === undefined && !F('f_photo').fullBleed && F('f_logo').locked === true && F('f_turn').locked === true &&
  F('f_folio').role === 'furniture' && !F('f_body').locked, pg.frames);
var asJson = JSON.stringify(req);
check('1.5 no words, photos or charts are sent: only counts', asJson.indexOf('word7') === -1 && asJson.indexOf('Forms of Light') === -1 && asJson.indexOf('At dusk') === -1 &&
  asJson.indexOf('courtyard.jpg') === -1 && asJson.indexOf('Plate one') === -1, asJson.slice(0, 400));
check('1.6 the master pages as a summary (name, frames\' kinds, roles, positions and sizes); the note trimmed, and only when there is one',
  req.masters.length === 1 && req.masters[0].name === 'A — Text page' && req.masters[0].frames.length === 3 && req.masters[0].frames[1].role === 'caption' &&
  req.masters[0].frames[2].role === 'furniture' && asJson.indexOf('Master caption') === -1 && req.designNotes === 'more space for the photo' &&
  !('designNotes' in L.pageForAi(book, 'p3', { note: '   ' })) && L.pageForAi(book, 'p3', { note: new Array(800).join('a') }).designNotes.length === 500, req.masters);
var bleedBook = makeBook(); elOf(bleedBook, 'p3', 'f_photo').xMm = -3; elOf(bleedBook, 'p3', 'f_photo').yMm = -3; elOf(bleedBook, 'p3', 'f_photo').widthMm = 246;
check('1.7 a photo that runs into the bleed is marked full-bleed; an unknown page gives no request', L.pageForAi(bleedBook, 'p3').page.frames[0].fullBleed === true &&
  L.pageForAi(book, 'nope') === null);

/* ---------- 2 applying a layout: positions and sizes only ---------- */
book = makeBook();
var frozen = JSON.stringify(book);
var swap = L.applySuggestion(book, 'p3', S([mv('f_body', 125, 50, 97, 200), mv('f_photo', 22, 50, 97, 120), mv('f_cap', 22, 175, 97, 15)]));
check('2.1 a good layout (the columns swapped) has no problems and moves 3 frames', swap.problems.length === 0 && swap.moved === 3, swap.problems);
var changes = rules.designChanges(book, swap.project);
check('2.2 the shared rules see only design changes, and only positions and sizes (a master page\'s frame moved on its page no longer follows it, as dragging does)',
  changes.length === 3 && changes.every(function (c) { return /: frame "f_(body|photo|cap)" — its (position|size|master link)(, (position|size|master link))* changed$/.test(c) && !/text|photo effects|colours|style/.test(c); }) &&
  /f_cap" — its position, master link changed/.test(changes.join('|')) && elOf(swap.project, 'p3', 'f_cap').overriddenFromMaster === true, changes);
var before = book.pages[2].elements, after = swap.project.pages[2].elements;
check('2.3 the text, the photos, the styles and every other field are untouched; the frames stay in their order', after.length === before.length && after.every(function (a, i) {
  var b = before[i]; var x = clone(a), y = clone(b);
  ['xMm', 'yMm', 'widthMm', 'heightMm', 'overriddenFromMaster'].forEach(function (k) { delete x[k]; delete y[k]; });
  return a.id === b.id && JSON.stringify(x) === JSON.stringify(y) && a.text === b.text && JSON.stringify(a.image) === JSON.stringify(b.image) && JSON.stringify(a.textStyle) === JSON.stringify(b.textStyle);
}) && elOf(swap.project, 'p3', 'f_body').xMm === 125 && elOf(swap.project, 'p3', 'f_photo').xMm === 22);
check('2.4 the other pages are the same objects, and the book it was given is not changed', swap.project.pages[0] === book.pages[0] && swap.project.pages[1] === book.pages[1] &&
  JSON.stringify(book) === frozen && swap.project !== book);
var fullBleed = L.applySuggestion(book, 'p3', S([mv('f_photo', -3, -3, 246, 160), mv('f_body', 22, 165, 97, 105), mv('f_cap', 125, 165, 97, 15)]));
check('2.5 a full-bleed photo (to the bleed line on three sides) with text below it: no problems; text on it is allowed', fullBleed.problems.length === 0 && fullBleed.moved === 3, fullBleed.problems);
var unknown = L.applySuggestion(book, 'p3', S([mv('nope', 1, 1, 9, 9), mv('f_hidden', 125, 60, 97, 50), mv('f_body', 125, 50, 97, 200), mv('f_photo', 22, 50, 97, 120),
  mv('f_cap', 22, 175, 97, 15), mv('f_body', 1, 1, 1, 1), { id: 'f_head', xMm: 'x', yMm: 1, widthMm: 1, heightMm: 1 }, null]));
check('2.6 ids the page doesn\'t have, hidden frames, a second entry for a frame and entries without four numbers are ignored', unknown.problems.length === 0 && unknown.moved === 3 &&
  elOf(unknown.project, 'p3', 'f_hidden').xMm === 22 && elOf(unknown.project, 'p3', 'f_head').xMm === 22 && elOf(unknown.project, 'p3', 'f_body').xMm === 125, unknown.problems);
var nothing = L.applySuggestion(book, 'p3', S([mv('f_head', 22, 20, 200, 20), mv('nope', 1, 1, 1, 1)]));
check('2.7 a layout that moves nothing can\'t be applied, and says so; a page no longer in the book says so', nothing.moved === 0 && nothing.project === book &&
  has(nothing.problems, /leaves every frame where it is/) && has(L.applySuggestion(book, 'gone', S([])).problems, /no longer in the book/) &&
  has(L.applySuggestion(book, 'p3', null).problems, /leaves every frame/), nothing.problems);

/* ---------- 3 each problem is caught, with the reason ---------- */
function problemsOf(frames, fit, b) { return L.applySuggestion(b || book, 'p3', S(frames), fit).problems; }
var pMargin = problemsOf([mv('f_head', 10, 20, 212, 20)]);
check('3.1 text in the margins: refused, naming the margin', has(pMargin, /^"f_head" would run into the left margin\.$/), pMargin);
var pMargin2 = problemsOf([mv('f_body', 22, 10, 97, 270)]);
check('3.2 …top and bottom named together', has(pMargin2, /^"f_body" would run into the top and bottom margins\.$/), pMargin2);
var pPhoto = problemsOf([mv('f_photo', 5, 50, 114, 120)]);
check('3.3 a photo that stops in the margin (not at the bleed line): refused, saying to keep it inside or run it into the bleed',
  has(pPhoto, /^"f_photo" would end in the left margin: a photo stays inside the margins, or runs 3 mm past the page edge as a full-bleed photo\.$/), pPhoto);
var pTrim = problemsOf([mv('f_photo', 0, 50, 119, 120)]);
check('3.4 …and one that stops at the page edge, short of the bleed', has(pTrim, /"f_photo" would end in the left margin/), pTrim);
var pGrid = problemsOf([mv('f_body', 22, 50, 90, 200)]);
check('3.5 off the column grid: refused, with how far off', has(pGrid, /^"f_body" would not line up with the column grid \(its right edge is 7 mm off a column edge\)\.$/) && pGrid.length === 1, pGrid);
check('3.6 …within 1 mm is on the grid', problemsOf([mv('f_body', 22.8, 50, 96.9, 200)]).length === 0 && problemsOf([mv('f_body', 21.2, 50, 98.5, 200)]).length === 0);
var pFit = problemsOf([mv('f_body', 22, 50, 97, 12)]);
check('3.7 text that would no longer fit (the real font measure): refused, with how many words', has(pFit, /^"f_body" would be too small for its words: \d+ words would not fit\.$/), pFit);
check('3.8 …a frame made bigger never is', problemsOf([mv('f_body', 22, 50, 97, 226)]).length === 0, problemsOf([mv('f_body', 22, 50, 97, 226)]));
var pFake = problemsOf([mv('f_body', 22, 50, 97, 100)], fakeFit);
var shortBook = makeBook(); elOf(shortBook, 'p3', 'f_body').heightMm = 50;
var pWorse = problemsOf([mv('f_body', 22, 50, 97, 40)], fakeFit, shortBook), pBetter = problemsOf([mv('f_body', 22, 50, 97, 60)], fakeFit, shortBook);
check('3.9 exact counts: 20 words would not fit; text that already did not fit may not lose more (80 against 70), but may lose fewer',
  has(pFake, /^"f_body" would be too small for its words: 20 words would not fit\.$/) && has(pWorse, /^"f_body" would hold fewer of its words: 80 would not fit, against 70 now\.$/) &&
  pBetter.length === 0, [pFake, pWorse, pBetter]);
var locked = L.applySuggestion(book, 'p3', S([mv('f_logo', 22, 270, 20, 10), mv('f_body', 125, 50, 97, 200), mv('f_photo', 22, 50, 97, 120), mv('f_cap', 22, 175, 97, 15)]));
check('3.10 a locked frame moved: refused, and it stays where it is', has(locked.problems, /^"f_logo" is locked, and this layout moves it\. Unlock it first if it may move\.$/) &&
  elOf(locked.project, 'p3', 'f_logo').xMm === 200 && locked.problems.length === 1, locked.problems);
var turned = problemsOf([mv('f_turn', 40, 258, 20, 5)]);
check('3.11 a turned frame moved: refused', has(turned, /^"f_turn" is turned, and this layout moves it\./), turned);
var pOver = problemsOf([mv('f_photo', 22, 60, 97, 100)]);
check('3.12 two frames that would overlap (and did not before): refused', has(pOver, /^"f_photo" and "f_body" would overlap\.$|^"f_body" and "f_photo" would overlap\.$/) && pOver.length === 1, pOver);
var overBook = makeBook(); elOf(overBook, 'p3', 'f_cap').yMm = 150;
check('3.13 …frames that overlapped already (a caption set on its photo) may stay overlapping', problemsOf([mv('f_photo', 125, 50, 97, 110)], undefined, overBook).length === 0,
  problemsOf([mv('f_photo', 125, 50, 97, 110)], undefined, overBook));
var pPast = problemsOf([mv('f_photo', -10, 50, 129, 120)]);
check('3.14 past the page and its bleed: refused', has(pPast, /^"f_photo" would run past the edge of the page and its bleed\.$/), pPast);
check('3.15 page furniture, shapes and rules are not held to the margins or the grid (only to the page and its bleed)',
  problemsOf([mv('f_folio', 5, 290, 20, 6)]).length === 0 && problemsOf([mv('f_folio', 5, 299, 20, 6)]).length === 1);
var leftBook = makeBook();
check('3.16 the margins follow the page: on a left-hand page the outside margin is on the left',
  L.applySuggestion(leftBook, 'p2', S([mv('l_body', 18, 20, 200, 200)])).problems.length === 0 && L.applySuggestion(leftBook, 'p3', S([mv('f_body', 18, 50, 97, 200)])).problems.length > 0);
var many = L.applySuggestion(book, 'p3', S([mv('f_head', 10, 20, 212, 20), mv('f_photo', 22, 60, 97, 100), mv('f_logo', 1, 1, 1, 1), mv('f_body', 22, 50, 97, 12)]));
check('3.17 every problem of a layout is listed', many.problems.length >= 4 && has(many.problems, /left margin/) && has(many.problems, /locked/) && has(many.problems, /overlap/) &&
  has(many.problems, /too small for its words/), many.problems);
check('3.18 no reason says a bare "ET"', ![pMargin, pPhoto, pGrid, pFit, locked.problems, turned, pOver, pPast, nothing.problems].some(function (l) { return l.some(function (p) { return /\bET\b/.test(p); }); }));

process.stdout.write('books-layout: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
