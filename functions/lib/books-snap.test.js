// node functions/lib/books-snap.test.js — Books: Smart Snap and one undo step per canvas gesture (design team
// feedback, 30 Nov 2026: "Smart Snap"). The editor's own logic (books-app/src/engines/snap.ts and
// engines/gestureHistory.ts), bundled in memory with the editor's esbuild and run here: the targets as they fall on a
// left- or right-hand page (layoutSuggest's pageGrid), every column edge, the trim and the bleed, the page centre, other
// frames on this page and the facing page, a turned frame's turned box, the baseline grid only with Snap to Grid; the
// nearest target wins, all edges and centres are tried, the tolerance is 6 screen pixels through the zoom; a selection
// snaps as one box; Cmd/Ctrl turns snapping off; the guides span only the aligned things; equal gaps are marked. Then
// the undo: a gesture's many unrecorded changes are ONE step, a gesture that changed nothing is none. Then source
// checks: BookCanvas ends every gesture (drag, resize, turn, crop, draw, typing), App records it, arrow nudges are one
// step per burst, a Content editor's canvas stays locked. No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));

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
var S = load('engines/snap.ts');
var G = load('engines/gestureHistory.ts');
var near = function (a, b, e) { return Math.abs(a - b) <= (e === undefined ? 1e-6 : e); };
var PX100 = 96 / 25.4;

function el(id, x, y, w, h, extra) {
  return Object.assign({ id: id, name: id, type: 'shape', xMm: x, yMm: y, widthMm: w, heightMm: h, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1 }, extra || {});
}
function makeBook(p1, p2) {
  var dims = { widthMm: 240, heightMm: 300, orientation: 'portrait', rotation: 0, margins: { top: 20, bottom: 24, inner: 22, outer: 18 }, gutterMm: 12, bleedMm: 3,
    safeAreaMm: 5, columns: 2, columnGapMm: 6, baselineGridMm: 4, spreadMode: 'facing' };
  return { id: 'b1', name: 'Snap', unit: 'mm', dimensions: dims, designSystem: {}, masterPages: [], imageAssets: [], chapters: [], contentSections: [], createdAt: '1', updatedAt: '1',
    pages: [
      { id: 'p0', orderIndex: 0, label: 'Cover', elements: [] },
      { id: 'p1', orderIndex: 1, label: 'Left', elements: p1 || [] },
      { id: 'p2', orderIndex: 2, label: 'Right', elements: p2 || [] }] };
}
function ctxOf(book, pageIndex, o) {
  o = o || {};
  return S.buildSnapContext(book, pageIndex, { exclude: o.exclude || [], facing: o.facing || null, smart: o.smart !== false, grid: !!o.grid, pxPerMm: o.px || PX100 });
}
function xs(ctx, kind) { return ctx.x.filter(function (l) { return !kind || l.kind === kind; }).map(function (l) { return l.pos; }); }
function ys(ctx, kind) { return ctx.y.filter(function (l) { return !kind || l.kind === kind; }).map(function (l) { return l.pos; }); }
function has(list, v) { return list.some(function (x) { return near(x, v, 1e-6); }); }

/* ---------- 1 the targets ---------- */
var book = makeBook();
var L = ctxOf(book, 1), R = ctxOf(book, 2);
check('1.1 the margins as they fall on the page: a left-hand page has its inside margin on the right (18 | 218), a right-hand page on the left (22 | 222)',
  has(xs(L, 'margin'), 18) && has(xs(L, 'margin'), 218) && !has(xs(L, 'margin'), 22) && has(xs(R, 'margin'), 22) && has(xs(R, 'margin'), 222) && !has(xs(R, 'margin'), 18) &&
  has(ys(R, 'margin'), 20) && has(ys(R, 'margin'), 276), { L: L.x, R: R.x });
check('1.2 every column edge, so every gutter\'s edges (two columns of 97 mm with a 6 mm gap on a right-hand page: 119 and 125)',
  has(xs(R, 'column'), 119) && has(xs(R, 'column'), 125) && has(xs(L, 'column'), 115) && has(xs(L, 'column'), 121), { R: xs(R, 'column'), L: xs(L, 'column') });
check('1.3 the trim and the bleed edges, and the page centre lines',
  has(xs(R, 'trim'), 0) && has(xs(R, 'trim'), 240) && has(ys(R, 'trim'), 0) && has(ys(R, 'trim'), 300) && has(xs(R, 'bleed'), -3) && has(xs(R, 'bleed'), 243) &&
  has(ys(R, 'bleed'), -3) && has(ys(R, 'bleed'), 303) && has(xs(R, 'page-centre'), 120) && has(ys(R, 'page-centre'), 150));
check('1.4 the margin and column maths are layoutSuggest\'s pageGrid (exported, not copied), and BookCanvas draws its margin guides from the same',
  /import \{ pageGrid \} from '\.\/layoutSuggest';/.test(fs.readFileSync(path.join(APP, 'src', 'engines', 'snap.ts'), 'utf8')) &&
  /const grid = asCover \? pageGrid\(asCover\.book, asCover\.index\) : pageGrid\(project, pageNumber - 1\);/.test(fs.readFileSync(path.join(APP, 'src', 'components', 'BookCanvas.tsx'), 'utf8')));
var book2 = makeBook([el('a', 30, 40, 50, 20), el('hid', 100, 100, 10, 10, { hidden: true }), el('me', 60, 200, 40, 30)], [el('f', 30, 77, 60, 20)]);
var C2 = ctxOf(book2, 1, { exclude: ['me'], facing: { pageIndex: 2, offsetXMm: 240, offsetYMm: 0 } });
check('1.5 other visible frames: their edges and centres (a hidden frame, and the frames being moved, are no targets)',
  has(xs(C2, 'frame'), 30) && has(xs(C2, 'frame'), 80) && has(xs(C2, 'frame-centre'), 55) && has(ys(C2, 'frame'), 40) && has(ys(C2, 'frame'), 60) && has(ys(C2, 'frame-centre'), 50) &&
  !has(xs(C2), 100) && !has(xs(C2), 110) && !has(xs(C2), 60) && !has(ys(C2), 200));
check('1.6 the facing page\'s frames, moved into this page\'s mm (spread view)', has(xs(C2, 'frame'), 270) && has(ys(C2, 'frame'), 77) && has(ys(C2, 'frame'), 97));
var C2b = ctxOf(book2, 1, { exclude: ['me'] });
check('1.7 …and none of them without a facing page (single view)', !has(xs(C2b), 270) && !has(ys(C2b), 77));
var G1 = ctxOf(book, 2, { grid: true }), G0 = ctxOf(book, 2, { grid: false }), Gonly = ctxOf(book, 2, { grid: true, smart: false });
check('1.8 the baseline grid only with Snap to Grid, counted from the top margin (20, 24, 28 … to the foot of the page)',
  has(ys(G1, 'baseline'), 20) && has(ys(G1, 'baseline'), 24) && has(ys(G1, 'baseline'), 296) && !has(ys(G1, 'baseline'), 16) && ys(G0, 'baseline').length === 0 &&
  ys(Gonly).every(function (v, i) { return Gonly.y[i].kind === 'baseline'; }) && Gonly.x.length === 0, { g1: ys(G1, 'baseline').slice(0, 4) });

/* ---------- 2 snapping ---------- */
check('2.1 the tolerance is 6 screen pixels through the zoom (1.59 mm at 100%, 3.18 mm at 50%, 0.4 mm at 400%)',
  near(S.snapToleranceMm(PX100), 6 / PX100) && near(S.snapToleranceMm(PX100 / 2), 12 / PX100) && near(S.snapToleranceMm(PX100 * 4), 1.5 / PX100) && S.snapToleranceMm(0) === 0);
var E = ctxOf(makeBook(), 2);
var r1 = S.snapMove({ x: 23.2, y: 100, w: 40, h: 30 }, E);
var r2 = S.snapMove({ x: 23.8, y: 100, w: 40, h: 30 }, E);
check('2.2 near a target, the box snaps to it (the right-hand page\'s inside margin, 22 mm, 1.2 mm away); beyond the tolerance it doesn\'t',
  r1.snappedX && near(r1.dx, -1.2) && !r2.snappedX && r2.dx === 0, { r1: r1, r2: r2 });
var E50 = ctxOf(makeBook(), 2, { px: PX100 / 2 });
check('2.3 …and the same 1.8 mm snaps at 50% (the tolerance is wider when zoomed out)', S.snapMove({ x: 23.8, y: 100, w: 40, h: 30 }, E50).snappedX);
// left edge 0.9 from 22, right edge 0.4 from 119 (column): the nearest wins
var r3 = S.snapMove({ x: 21.1, y: 100, w: 97.6, h: 30 }, E);
check('2.4 the nearest target wins (the right edge 0.4 mm from a column edge beats the left edge 0.9 mm from the margin)', r3.snappedX && near(r3.dx, 0.3) && near(21.1 + r3.dx + 97.6, 119), r3);
var r4 = S.snapMove({ x: 100.5, y: 128.9, w: 40, h: 40 }, E);
check('2.5 the centres are tried too: the box\'s middle lands on the page centre (x 120) and its middle on the page\'s middle (y 150)',
  r4.snappedX && r4.snappedY && near(100.5 + r4.dx + 20, 120) && near(128.9 + r4.dy + 20, 150), r4);
var r5 = S.snapMove({ x: 150, y: 245.5, w: 71.3, h: 30 }, E);
check('2.6 …and the right and bottom edges (the outside margin at 222, the bottom margin at 276)', near(150 + r5.dx + 71.3, 222) && near(245.5 + r5.dy + 30, 276), r5);
var r6 = S.snapMove({ x: 23.2, y: 100, w: 40, h: 30 }, E, { bypass: true });
check('2.7 Cmd/Ctrl held (bypass): no snapping and no guides', r6.dx === 0 && r6.dy === 0 && !r6.snappedX && r6.guides.length === 0 && r6.spacing.length === 0);
var off = S.buildSnapContext(makeBook(), 2, { exclude: [], smart: false, grid: false, pxPerMm: PX100 });
check('2.8 Smart Guides and Snap to Grid both off: nothing snaps', S.snapMove({ x: 22.3, y: 20.2, w: 40, h: 30 }, off).dx === 0 && !S.snapMove({ x: 22.3, y: 20.2, w: 40, h: 30 }, off).snappedY);
var gr = S.snapMove({ x: 50.3, y: 31.3, w: 40, h: 30 }, G1);
check('2.9 Snap to Grid: the top edge snaps to a baseline (32 = 20 + 3 × 4)', gr.snappedY && near(31.3 + gr.dy, 32), gr);

/* a selection (two frames) moves and snaps as one box */
var sel = [el('s1', 40, 60, 30, 20), el('s2', 80, 90, 20, 20)];
var ub = S.unionBox(sel.map(S.rotatedBounds));
var multi = S.snapMove({ x: ub.x - 17.4, y: ub.y, w: ub.w, h: ub.h }, ctxOf(makeBook(null, sel), 2, { exclude: ['s1', 's2'] }));
check('2.10 a selection snaps as one box: its union (40–100) moved to 22.6 snaps its left edge to the 22 mm margin; every frame shifts by the same',
  near(ub.x, 40) && near(ub.w, 60) && multi.snappedX && near(22.6 + multi.dx, 22), { ub: ub, multi: multi });

/* a turned frame: by its turned bounding box, as a target and when moving */
var rb = S.rotatedBounds({ xMm: 100, yMm: 100, widthMm: 40, heightMm: 20, rotation: 90 });
var rb45 = S.rotatedBounds({ xMm: 0, yMm: 0, widthMm: 20, heightMm: 20, rotation: 45 });
check('2.11 a turned frame\'s box: 40 × 20 turned 90° about its centre is 20 × 40 at (110, 90); a 20 mm square at 45° is 28.28 mm across',
  near(rb.x, 110) && near(rb.y, 90) && near(rb.w, 20) && near(rb.h, 40) && near(rb45.w, Math.SQRT2 * 20, 1e-9) && near(rb45.x, 10 - Math.SQRT2 * 10, 1e-9));
var turnedBook = makeBook([el('t', 100, 100, 40, 20, { rotation: 90 })]);
var CT = ctxOf(turnedBook, 1);
check('2.12 …a turned frame is a target by its turned box (110 and 130, not 100 and 140)', has(xs(CT, 'frame'), 110) && has(xs(CT, 'frame'), 130) && !has(xs(CT, 'frame'), 100) && !has(xs(CT, 'frame'), 140));
var movingTurned = S.rotatedBounds({ xMm: 8.7, yMm: 150, widthMm: 40, heightMm: 20, rotation: 90 });
var mt = S.snapMove(movingTurned, ctxOf(makeBook(), 1));
check('2.13 …and a turned frame being moved snaps by its turned box: drawn from 18.7 mm (its own x is 8.7), it snaps to the left-hand page\'s outside margin (18)',
  near(movingTurned.x, 18.7) && mt.snappedX && near(movingTurned.x + mt.dx, 18), { movingTurned: movingTurned, mt: mt });

/* the facing page */
var fp = S.snapMove({ x: 60, y: 77.9, w: 40, h: 30 }, C2);
check('2.14 a frame snaps to a frame on the facing page (its top to the right page\'s frame top at 77 mm), and the guide crosses the spine to it',
  fp.snappedY && near(77.9 + fp.dy, 77) && fp.guides.some(function (g) { return g.axis === 'y' && near(g.pos, 77) && g.from <= 60 && g.to >= 330; }), fp);

/* ---------- 3 the guides and the equal-spacing marks ---------- */
var gb = makeBook(null, [el('A', 22, 50, 60, 20)]);
var GC = ctxOf(gb, 2);
var gm = S.snapMove({ x: 22.5, y: 150, w: 60, h: 20 }, GC);
var gx = gm.guides.filter(function (g) { return g.axis === 'x' && near(g.pos, 22); })[0];
check('3.1 the guide spans only the aligned things: from the top of the frame it lines up with (50) to the bottom of the moving one (170), not the page (0–300)',
  !!gx && near(gx.from, 50) && near(gx.to, 174) && gx.to - gx.from < 300, gm.guides);
var pageOnly = S.snapMove({ x: 120.6, y: 200, w: 30, h: 20 }, ctxOf(makeBook(), 2));
var pc = pageOnly.guides.filter(function (g) { return g.axis === 'x' && near(g.pos, 120); })[0] || pageOnly.guides.filter(function (g) { return g.axis === 'x'; })[0];
check('3.2 a page guide (the centre, a margin) is drawn a few mm past the frame, not across the page', !!pc && pc.to - pc.from <= 20 + 8 + 1e-6, pageOnly.guides);
var sp = makeBook(null, [el('A', 20, 100, 40, 40), el('B', 80, 100, 40, 40)]);
var SPC = ctxOf(sp, 2);
var eq = S.snapMove({ x: 139.4, y: 100, w: 40, h: 40 }, SPC);
check('3.3 equal spacing: a third frame snaps to the same gap as the two beside it (20 mm), and both gaps are marked',
  eq.snappedX && near(139.4 + eq.dx, 140) && eq.spacing.length === 2 && eq.spacing.every(function (m) { return m.axis === 'x' && near(m.to - m.from, 20) && near(m.at, 120); }), eq);
var mid = S.snapMove({ x: 69.3, y: 100, w: 30, h: 40 }, ctxOf(makeBook(null, [el('A', 20, 100, 40, 40), el('C', 109, 100, 40, 40)]), 2));
check('3.4 …and halfway between two frames (equal gaps either side, marked)', near(69.3 + mid.dx, 69.5) && mid.spacing.length === 2 && mid.spacing.every(function (m) { return near(m.to - m.from, 9.5); }), mid);
var noEq = S.snapMove({ x: 150, y: 100, w: 40, h: 40 }, SPC);
check('3.5 no marks when the gaps differ', noEq.spacing.length === 0);

/* ---------- 4 resizing and drawing ---------- */
var rz = S.snapResize({ x: 30, y: 60, w: 191.4, h: 40 }, { right: true }, E);
check('4.1 resizing: the edge being dragged snaps (the right edge 221.4 → 222), the other edges stay',
  rz.snappedX && near(rz.box.x, 30) && near(rz.box.x + rz.box.w, 222) && near(rz.box.y, 60) && near(rz.box.h, 40) && rz.guides.length >= 1, rz);
var rzl = S.snapResize({ x: 22.8, y: 60, w: 100, h: 40 }, { left: true }, E);
check('4.2 …a left edge: x moves to the target and the width takes the difference (the right edge stays)', near(rzl.box.x, 22) && near(rzl.box.x + rzl.box.w, 122.8), rzl.box);
var rzn = S.snapResize({ x: 40, y: 60, w: 100, h: 40 }, { right: true }, E);
check('4.3 …an edge near nothing stays where the pointer put it', !rzn.snappedX && near(rzn.box.w, 100));
var rzBy = S.snapResize({ x: 30, y: 60, w: 191.4, h: 40 }, { right: true }, E, { bypass: true });
check('4.4 …and Cmd/Ctrl held: no snapping', !rzBy.snappedX && near(rzBy.box.w, 191.4));
var pt = S.snapPoint(22.7, 276.9, E);
check('4.5 drawing a new frame: its corner snaps as a point (22.7, 276.9 → the margins 22, 276)', pt.snappedX && pt.snappedY && near(pt.x, 22) && near(pt.y, 276), pt);

/* ---------- 5 one undo step per gesture ---------- */
function proj(x, extra) { return Object.assign({ id: 'b1', name: 'B', updatedAt: 't' + Math.random(), pages: [{ id: 'p1', elements: [{ id: 'e', xMm: x, yMm: 10 }] }] }, extra || {}); }
var start = proj(10);
var base = null, cur = start, undo = [];
/* App.tsx commitProjectUpdate: each unrecorded change of a gesture keeps the first base */
for (var i = 1; i <= 25; i++) {
  var next = Object.assign({}, cur, { updatedAt: 'u' + i, pages: [{ id: 'p1', elements: [{ id: 'e', xMm: 10 + i, yMm: 10 }] }] });
  base = G.gestureBaseAfter(base, cur);
  cur = next;
}
var st = G.finishGesture(base, cur, undo);
check('5.1 a drag of 25 moves is ONE undo step, and that step is the book as it was before the drag', !!st && st.length === 1 && st[0] === start && st[0].pages[0].elements[0].xMm === 10);
check('5.2 a gesture that changed nothing records nothing (only updatedAt differs)', G.finishGesture(start, Object.assign({}, start, { updatedAt: 'later', pages: JSON.parse(JSON.stringify(start.pages)) }), []) === null);
check('5.3 a drag that went away and came back to where it started records nothing', G.finishGesture(start, Object.assign({}, start, { pages: [{ id: 'p1', elements: [{ id: 'e', xMm: 10, yMm: 10 }] }] }), []) === null);
check('5.4 no gesture (no base), or a base of another book: nothing', G.finishGesture(null, cur, []) === null && G.finishGesture(proj(1, { id: 'other' }), cur, []) === null);
var big = []; for (var k = 0; k < 40; k++) big.push(proj(k));
var capped = G.finishGesture(start, cur, big);
check('5.5 the stack keeps its last 40 steps', capped.length === 40 && capped[39] === start && capped[0] === big[1]);
check('5.6 a base of another book is replaced by this one\'s', G.gestureBaseAfter(proj(1, { id: 'other' }), start) === start && G.gestureBaseAfter(start, cur) === start);
var typed = Object.assign({}, start, { pages: [{ id: 'p1', elements: [{ id: 'e', xMm: 10, yMm: 10, text: 'Hello' }] }] });
check('5.7 a typing session (many keystrokes) is one step too: its base is the words before the first key', G.finishGesture(start, typed, []).length === 1);
check('5.8 the comparison skips pages a change didn\'t touch (the same objects) and compares the changed ones in full',
  G.sameBookContent(start, Object.assign({}, start, { updatedAt: 'x' })) && !G.sameBookContent(start, cur) && G.sameBookContent(null, null) === true && G.sameBookContent(start, null) === false);

/* ---------- 6 source checks: the wiring ---------- */
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var CANVAS = src('components/BookCanvas.tsx'), APPX = src('App.tsx'), BAR = src('components/InDesignControlBar.tsx');
var EDITOR = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'books-app', 'src', 'components', 'TextFrameEditor.tsx'), 'utf8');
var dragFn = CANVAS.slice(CANVAS.indexOf('  const startElementDrag = ('), CANVAS.indexOf('  const startResize = ('));
var resizeFn = CANVAS.slice(CANVAS.indexOf('  const startResize = ('), CANVAS.indexOf('  const startRotate = ('));
var rotateFn = CANVAS.slice(CANVAS.indexOf('  const startRotate = ('), CANVAS.indexOf('  const spreadSummary = useMemo('));
var drawFn = CANVAS.slice(CANVAS.indexOf('  const handlePageMouseDown = ('), CANVAS.indexOf('  const startElementDrag = ('));
check('6.1 BookCanvas has the optional onGestureEnd prop, and ends every gesture with it: a drag, a crop pan, a resize, a turn, a drawn frame, a typing session (blur or Esc)',
  /onGestureEnd\?: \(\) => void;/.test(CANVAS) && (dragFn.match(/onGestureEnd\?\.\(\)/g) || []).length === 2 && /\(\) => onGestureEnd\?\.\(\)/.test(dragFn) &&
  /onGestureEnd\?\.\(\);/.test(resizeFn) && /\(\) => onGestureEnd\?\.\(\)/.test(rotateFn) && /onGestureEnd\?\.\(\);/.test(drawFn) &&
  /* the typing session: the on-page editor (TextFrameEditor, design team feedback 30 Nov) ends it once, on blur or Esc */
  /onGestureEnd=\{onGestureEnd\}/.test(CANVAS) && /cb\.current\.onGestureEnd\?\.\(\);/.test(EDITOR) && /if \(!dirtyRef\.current\) return;/.test(EDITOR));
check('6.2 every on-canvas change during a gesture is unrecorded (false), so the gesture is one step', (dragFn.match(/, false\)/g) || []).length >= 2 && /onUpdateElement\(ownerPageId, el\.id, patch, false\);/.test(resizeFn) &&
  /\{ rotation: \(snapped \+ 360\) % 360 \}, false\)/.test(rotateFn));
check('6.3 App keeps the gesture\'s base on the first unrecorded change and records one step at its end (nothing for no change); the canvas\'s updates are gestures',
  /\} else if \(gesture\) \{\s*gestureBaseRef\.current = gestureBaseAfter\(gestureBaseRef\.current, current\);/.test(APPX) &&
  /const stack = finishGesture\(base, list\.find\(\(p\) => p\.id === base\.id\), \[\], UNDO_LIMIT\);/.test(APPX) && /onGestureEnd=\{handleGestureEnd\}/.test(APPX) &&
  /recordHistory,\s*\/\/ an unrecorded change is the canvas's, part of a gesture: one undo step when it ends \(handleGestureEnd\)\s*!recordHistory/.test(APPX));
check('6.4 an arrow-key nudge burst is one step: unrecorded gesture changes, ended after the keys are let go (or a pause)',
  /nudgeGestureRef\.current\(\);\s*commitProjectUpdate\(\(proj\) => mapPage\(proj, activePage\.id, \(p\) => \(\{/.test(APPX) && /\}\)\), false, true\);/.test(APPX) &&
  /if \(e\.key\.startsWith\('Arrow'\) && nudgeTimerRef\.current !== null\) endNudgeBurstInRef\.current\(NUDGE_PAUSE_MS\);/.test(APPX) && /const NUDGE_PAUSE_MS = 450;/.test(APPX));
check('6.5 Undo during an open gesture takes it back as one step; Redo records it first; a merge rebases (or drops) the base',
  /const pending = gestureBaseRef\.current;\s*if \(pending\) \{/.test(APPX) && /if \(gestureBaseRef\.current\) \{\s*handleGestureEnd\(\);\s*return;\s*\}/.test(APPX) &&
  (APPX.match(/gestureBaseRef\.current = rebaseOnto\(/g) || []).length === 2 && (APPX.match(/setRedoStack\(\[\]\);\s*gestureBaseRef\.current = null;/g) || []).length === 5); // 5th: a backup opened as a book (4 Dec 2026)
check('6.6 a selection or group moves together (one change for all of them), locked frames stay, a click never moves (3 px), Cmd/Ctrl turns snapping off',
  /o\.groupId && groups\.has\(o\.groupId\)/.test(dragFn) && /!isFrozen\(o\)/.test(dragFn) && /onUpdateElements\(curOwner, patches, false\)/.test(dragFn) &&
  /const DRAG_THRESHOLD_PX = 3;/.test(CANVAS) && /const bypass = me\.metaKey \|\| me\.ctrlKey;/.test(dragFn) && /\{ bypass, held \}/.test(dragFn) && /bypass: me\.metaKey \|\| me\.ctrlKey/.test(resizeFn) && /bypass: me\.metaKey \|\| me\.ctrlKey/.test(drawFn));
check('6.7 a Content editor\'s canvas stays locked: a frame is selected, never dragged; no resize, turn or drawing',
  /if \(!canDesign\) \{\n\s*onSelectElements\(ownerPageId, \[el\.id\]\);\n\s*return;/.test(dragFn) && /if \(el\.locked \|\| !canDesign \|\| isPanActive \|\| e\.button !== 0\) return;/.test(resizeFn) &&
  /if \(el\.locked \|\| !canDesign \|\| isPanActive \|\| e\.button !== 0\) return;/.test(rotateFn) && /const isDrawTool = canDesign && DRAW_TOOLS\.has\(activeTool\);/.test(CANVAS) &&
  /isSelected && canDesign && !el\.locked/.test(CANVAS));
check('6.8 the View menu has Smart Guides and Snap to Grid (checked), the same switches as the canvas strip\'s',
  /\{ label: 'Smart Guides', checked: snapToObjects, design: true, action: onToggleSnapObjects \}/.test(BAR) && /\{ label: 'Snap to Grid', checked: snapToGrid, design: true, action: onToggleSnapGrid \}/.test(BAR) &&
  /onToggleSnapGrid=\{\(\) => setSnapToGrid\(\(v\) => !v\)\}/.test(APPX) && /onToggleSnapGrid=\{\(\) => setSnapToGrid\(\(s\) => !s\)\}/.test(APPX) &&
  />\s*Smart Guides\s*<\/button>/.test(CANVAS) && />\s*Snap to Grid\s*<\/button>/.test(CANVAS) && /role=\{item\.checked !== undefined \? 'menuitemcheckbox' : undefined\}/.test(BAR));
check('6.9 the smart guides are drawn once, above the pages (no full-page lines), and cleared when the gesture ends',
  /\{guideView && !previewMode && \(\(\) => \{/.test(CANVAS) && !/top-0 bottom-0 w-px bg-\[#C6A26B\]/.test(CANVAS) && (CANVAS.match(/setGuideView\(null\);/g) || []).length >= 3);
var small = [CANVAS, BAR, src('components/CanvasRulers.tsx')].join('\n').match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]|fontSize=\{(?:[0-9]|10)\}/g) || [];
check('6.10 words on the canvas, the rulers and the bar are 11 px or more, and never a bare "ET"', small.length === 0 && !/\bET\b/.test(CANVAS + BAR), small);

/* ---------- 7 a drag along one axis keeps the other (minor gaps, 1 Dec 2026) ---------- */
(function () {
  /* QA: Luxury Lifestyle, the chapter number (y 247) and title (y 255) of page 12 dragged straight across onto page 13
     moved up 3 mm: their bottom (271) snapped to the bottom of page 13's photos (268) */
  var X = load('data/sampleProject.ts');
  var b = X.createProjectFromBookTemplate('tpl_premium_luxury_lifestyle');
  var p12 = b.pages[11], p13 = b.pages[12];
  var movers = p12.elements.filter(function (e) { return e.yMm === 247 || e.yMm === 255; });
  var box = S.unionBox(movers.map(S.rotatedBounds));
  var ctx = S.buildSnapContext(b, 12, { exclude: movers.map(function (e) { return e.id; }), facing: { pageIndex: 11, offsetXMm: -b.dimensions.widthMm, offsetYMm: 0 }, smart: true, grid: false, pxPerMm: 2 });
  var across = { x: box.x + 230 - b.dimensions.widthMm, y: box.y, w: box.w, h: box.h };
  var free = S.snapMove(across, ctx), held = S.dragAxisHeld(230, 0, ctx.tolMm), kept = S.snapMove(across, ctx, { held: held });
  check('7.1 QA\'s case: dragged straight across, the frames would snap 3 mm up to the facing page\'s photos; held, they keep their height (x still snaps)',
    movers.length === 2 && near(ctx.tolMm, 3) && free.snappedY && near(free.dy, -3) && held === 'y' && !kept.snappedY && kept.dy === 0, { free: [free.snappedY, free.dy], held: held, kept: [kept.snappedY, kept.dy] });
  check('7.2 the axis is held only for a drag along one axis: 3 tolerances along it, at most one across; short or slanting drags move and snap freely; up-and-down holds x',
    S.AXIS_INTENT === 3 && S.dragAxisHeld(9, 3, 3) === 'y' && S.dragAxisHeld(8.9, 0, 3) === null && S.dragAxisHeld(20, 3.1, 3) === null && S.dragAxisHeld(-40, 1, 3) === 'y' &&
    S.dragAxisHeld(0.5, 12, 3) === 'x' && S.dragAxisHeld(2, 2, 3) === null && S.dragAxisHeld(30, 0, 0) === null);
  check('7.3 the canvas holds the axis while dragging (never with Cmd/Ctrl), moves the held axis by nothing, and tells snapMove',
    /const held = bypass \? null : dragAxisHeld\(rawDx, rawDy, ctx \? ctx\.tolMm : snapToleranceMm\(pxPerMm\)\);/.test(dragFn) &&
    /const moveY = held === 'y' \? 0 : rawDy;/.test(dragFn) && /const dy = snap\?\.snappedY \? moveY \+ snap\.dy : r1\(moveY\);/.test(dragFn));
  /* a double-click on a photo recrops it, for a Content editor too (QA: the A tool did, a double-click never reached crop mode) */
  var P0 = { id: 'ph', x: 100, y: 100, at: 1000 };
  check('7.4 a double press: the same frame, within 500 ms and 6 px; a press on another frame, later, or further is not',
    G.DOUBLE_PRESS_MS === 500 && G.DOUBLE_PRESS_PX === 6 && G.isDoublePress(P0, { id: 'ph', x: 103, y: 104, at: 1400 }) && !G.isDoublePress(null, P0) &&
    !G.isDoublePress(P0, { id: 'other', x: 100, y: 100, at: 1100 }) && !G.isDoublePress(P0, { id: 'ph', x: 100, y: 100, at: 1501 }) &&
    !G.isDoublePress(P0, { id: 'ph', x: 108, y: 100, at: 1100 }) && !G.isDoublePress(P0, { id: 'ph', x: 100, y: 100, at: 900 }));
  var pressFn = CANVAS.slice(CANVAS.indexOf('  const pressFrame = ('), CANVAS.indexOf('  const openFrameMenu = ('));
  var cropAt = dragFn.indexOf('if ((cropNow || croppingImageId === el.id'), contentAt = dragFn.indexOf('if (!canDesign) {');
  check('7.5 the second press of a double-click on a photo starts recropping in that press, for either role (no canDesign test), and the pan comes before a Content editor\'s select-only return',
    /const prevPress = lastPressRef\.current;/.test(pressFn) && /isDoublePress\(prevPress, lastPressRef\.current\)/.test(pressFn) &&
    /setCroppingImageId\(el\.id\);\n\s*startElementDrag\(e, page, dim, el, ownerPageId, dxMm, true\);/.test(pressFn) &&
    !/canDesign/.test(pressFn.slice(pressFn.indexOf('const prevPress'), pressFn.indexOf('startElementDrag(e, page, dim, el, ownerPageId, dxMm, true)'))) &&
    cropAt > 0 && contentAt > cropAt && /cropNow = false/.test(dragFn) && /\/\/ the pointer pans the photo: no text is selected on the way\n\s*e\.preventDefault\(\);/.test(dragFn));
})();

process.stdout.write('books-snap: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
