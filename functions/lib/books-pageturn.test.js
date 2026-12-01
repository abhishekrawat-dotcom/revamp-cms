// node functions/lib/books-pageturn.test.js — Books: turning the pages. The pure logic (books-app/src/engines/
// pageTurn.ts) is bundled in memory with the editor's esbuild and run in a vm: when a change of the pages shown is a
// turn (one spread forward or back, one page in single view), a jump (several at once: one quick turn, never a chain),
// or nothing (the same spread drawn again, another view mode, another book, a changed page order); how it is shown
// (a leaf in spread view, a slide in single view, a 120 ms cross-fade with reduced motion); where the leaf, the page it
// lands on and the page it uncovers are, the cover alone on the right included; the keyframes (the leaf starts and lands
// as the page itself); the perspective that keeps the lifted leaf inside the canvas.
// Then source checks on BookCanvas.tsx, PageTurn.tsx and index.css: the reduced-motion guard, pointer-events none on the
// overlay, the backface, the timings, no turn on the same spread, the leaf's pages drawn clean, the real page kept
// clickable, every animation cancelled when a turn ends, and the exports never drawing the screen.
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));

/* ---------- the pure logic, bundled in memory and run in a vm ---------- */
function load(rel) {
  var file = path.join(APP, 'src', rel);
  var out = esbuild.buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'neutral', target: 'es2020', logLevel: 'silent' });
  var mod = { exports: {} };
  vm.runInNewContext(out.outputFiles[0].text, { module: mod, exports: mod.exports, Math: Math, Number: Number, String: String, Array: Array, Object: Object });
  return mod.exports;
}
var T = load('engines/pageTurn.ts');
function V(first, count, mode, extra) { return Object.assign({ firstPageIndex: first, count: count, mode: mode, bookId: 'b1', orderKey: 'k' }, extra || {}); }
function kind(a, b) { return T.turnOf(a, b).kind; }

/* 1 spread view */
check('1.1 the cover to the first spread is one turn forward', T.turnOf(V(0, 1, 'spread'), V(1, 2, 'spread')).kind === 'forward' && T.turnOf(V(0, 1, 'spread'), V(1, 2, 'spread')).distance === 1);
check('1.2 the first spread back to the cover is one turn back', T.turnOf(V(1, 2, 'spread'), V(0, 1, 'spread')).kind === 'back' && T.turnOf(V(1, 2, 'spread'), V(0, 1, 'spread')).distance === -1);
check('1.3 spread to the next spread: forward; and back again', kind(V(3, 2, 'spread'), V(5, 2, 'spread')) === 'forward' && kind(V(5, 2, 'spread'), V(3, 2, 'spread')) === 'back');
check('1.4 two or more spreads at once is a jump, with its direction and size', T.turnOf(V(1, 2, 'spread'), V(5, 2, 'spread')).kind === 'jump' &&
  T.turnOf(V(1, 2, 'spread'), V(5, 2, 'spread')).distance === 2 && T.turnOf(V(9, 2, 'spread'), V(0, 1, 'spread')).distance === -5);
check('1.5 the last page alone after the last spread is one turn forward', kind(V(13, 2, 'spread'), V(15, 1, 'spread')) === 'forward');
check('1.6 the same spread again (an edit, an autosave, a zoom) is no turn', kind(V(3, 2, 'spread'), V(3, 2, 'spread')) === 'none' && kind(V(0, 1, 'spread'), V(0, 1, 'spread')) === 'none');
check('1.7 the spread a page is in: the cover alone, then pairs', [0, 1, 2, 3, 4, 5].map(T.spreadIndexOf).join() === '0,1,1,2,2,3');
check('1.8 the cover and every even page sit on the right of the spine', T.handOf(0) === 'right' && T.handOf(1) === 'left' && T.handOf(2) === 'right' && T.handOf(15) === 'left');

/* 2 single view */
check('2.1 single view: the next page is forward, the one before is back', kind(V(3, 1, 'single'), V(4, 1, 'single')) === 'forward' && kind(V(4, 1, 'single'), V(3, 1, 'single')) === 'back');
check('2.2 single view: several pages at once is a jump', T.turnOf(V(3, 1, 'single'), V(7, 1, 'single')).kind === 'jump' && T.turnOf(V(3, 1, 'single'), V(7, 1, 'single')).distance === 4);
check('2.3 single view: page 1 to 2 is one page, though in spread view they would be the cover and the first spread', kind(V(0, 1, 'single'), V(1, 1, 'single')) === 'forward');
check('2.4 single view: the same page again is no turn', kind(V(5, 1, 'single'), V(5, 1, 'single')) === 'none');

/* 3 never a turn */
check('3.1 another view mode is no turn', kind(V(3, 2, 'spread'), V(4, 1, 'single')) === 'none' && kind(V(4, 1, 'single'), V(5, 2, 'spread')) === 'none');
check('3.2 another book is no turn', kind(V(1, 2, 'spread'), V(3, 2, 'spread', { bookId: 'b2' })) === 'none');
check('3.3 a changed page order (a page added, deleted or moved) is no turn', kind(V(1, 2, 'spread'), V(3, 2, 'spread', { orderKey: 'other' })) === 'none');
check('3.4 nothing before (the canvas just opened) is no turn', kind(null, V(3, 2, 'spread')) === 'none' && kind(undefined, V(3, 2, 'spread')) === 'none');
check('3.5 a malformed view is no turn', kind(V(-1, 2, 'spread'), V(3, 2, 'spread')) === 'none' && kind(V(1, 3, 'spread'), V(3, 2, 'spread')) === 'none');
var k1 = T.orderKeyOf(['a', 'b', 'c']);
check('3.6 the page order fingerprint: the same ids give the same key; moved, added or removed ids another',
  k1 === T.orderKeyOf(['a', 'b', 'c']) && k1 !== T.orderKeyOf(['b', 'a', 'c']) && k1 !== T.orderKeyOf(['a', 'b', 'c', 'd']) && k1 !== T.orderKeyOf(['a', 'b']) &&
  T.orderKeyOf(['ab', 'c']) !== T.orderKeyOf(['a', 'bc']));

/* 4 the view mode when the editor does not say */
check('4.1 two pages shown are spread view', T.viewModeOf(2, 3, 16) === 'spread');
check('4.2 one page that could not be alone in a spread is single view', T.viewModeOf(1, 4, 16, 'spread') === 'single' && T.viewModeOf(1, 3, 16) === 'single');
check('4.3 the cover, or a last page alone, keeps the mode seen before (spread view by default)',
  T.viewModeOf(1, 0, 16, 'single') === 'single' && T.viewModeOf(1, 0, 16, 'spread') === 'spread' && T.viewModeOf(1, 0, 16) === 'spread' &&
  T.viewModeOf(1, 15, 16, 'single') === 'single' && T.viewModeOf(1, 15, 16) === 'spread');

/* 5 how a turn is shown, and its timings */
var fwd = { kind: 'forward', distance: 1 }, jmp = { kind: 'jump', distance: 3 }, none = { kind: 'none', distance: 0 };
check('5.1 a spread turn is a leaf of about 600–700 ms', T.turnStyleOf(fwd, 'spread', false, true).style === 'leaf' && T.TURN_MS >= 600 && T.TURN_MS <= 700 &&
  T.turnStyleOf(fwd, 'spread', false, true).durationMs === T.TURN_MS);
check('5.2 a jump is one quick turn (about 350 ms)', T.turnStyleOf(jmp, 'spread', false, true).style === 'leaf' && T.turnStyleOf(jmp, 'spread', false, true).durationMs === T.JUMP_MS &&
  T.JUMP_MS >= 300 && T.JUMP_MS <= 400);
check('5.3 single view slides (about 250 ms), a jump too', T.turnStyleOf(fwd, 'single', false, true).style === 'slide' && T.turnStyleOf(jmp, 'single', false, true).durationMs === T.SLIDE_MS &&
  T.SLIDE_MS >= 200 && T.SLIDE_MS <= 300);
check('5.4 reduced motion: never a leaf or a slide, a 120 ms cross-fade', T.turnStyleOf(fwd, 'spread', true, true).style === 'fade' && T.turnStyleOf(jmp, 'single', true, true).style === 'fade' &&
  T.turnStyleOf(fwd, 'spread', true, true).durationMs === 120 && T.FADE_MS === 120);
check('5.5 no turn shows nothing', T.turnStyleOf(none, 'spread', false, true).style === 'none');
check('5.6 a spread with no page to turn cross-fades', T.turnStyleOf(fwd, 'spread', false, false).style === 'fade');
check('5.7 the perspective is about 2000–2500 px, the easing ease-in-out with no overshoot (no bounce)',
  T.PERSPECTIVE_PX >= 2000 && T.PERSPECTIVE_PX <= 2500 && /^cubic-bezier\(/.test(T.TURN_EASING) &&
  T.TURN_EASING.replace(/[^\d.,-]/g, '').split(',').map(Number).every(function (n, i) { return i % 2 === 1 ? n >= 0 && n <= 1 : true; }));

/* 6 where everything is during a leaf turn (pages 400 × 600 px) */
function P(i, w, h) { return { index: i, w: w || 400, h: h || 600 }; }
var f = T.planLeaf([P(3), P(4)], [P(5), P(6)], 1, 100);
check('6.1 forward: the old right page turns, its back is the new left page, landing left of the spine',
  f && f.front.at === 1 && f.back.at === 0 && f.spineX === 400 && f.back.box.x === 0 && f.back.box.w === 400 && f.leafBox.x === 400);
check('6.2 forward: the old left page stays under where the leaf lands; the new right page is uncovered',
  f.under && f.under.at === 0 && f.under.box.x === 0 && f.revealed && f.revealed.x === 400 && f.hiddenTo === 0 && f.spineHalf === 'right');
check('6.3 a spread to the next spread of the same size: the book does not move, its shadow stays', f.shiftPx === 0 && T.bookShadowFrames(f) === null);
check('6.4 each face has its half of the spine\'s shadow on its spine edge', f.front.spineEdge === 'left' && f.back.spineEdge === 'right' && f.under.spineEdge === 'right');
var b = T.planLeaf([P(5), P(6)], [P(3), P(4)], -1, 100);
check('6.5 back: the mirror — the old left page turns over to the right, its back the new right page',
  b && b.front.at === 0 && b.back.at === 1 && b.back.box.x === 400 && b.leafBox.x === 0 && b.under.at === 1 && b.revealed.x === 0 && b.hiddenTo === 1 && b.spineHalf === 'left');
var co = T.planLeaf([P(0)], [P(1), P(2)], 1, 100);
check('6.6 the cover opening: the one page that exists turns (the cover, alone on the right), nothing is under its landing',
  co && co.front.at === 0 && co.back.at === 0 && co.under === null && co.revealed && co.revealed.x === 400 && co.front.spineEdge === null && co.back.spineEdge === 'right');
check('6.7 …and the book slides from the cover\'s place (centred) to the spread\'s, half a page', co.shiftPx === -200 && co.oldBox.x === 400 && co.oldBox.w === 400);
var cc = T.planLeaf([P(1), P(2)], [P(0)], -1, 100);
check('6.8 closing on the cover: the first left page turns over onto the cover; nothing is uncovered on the left',
  cc && cc.front.at === 0 && cc.back.at === 0 && cc.revealed === null && cc.under && cc.under.at === 1 && cc.shiftPx === 200 && cc.spineX === 0 && cc.back.spineEdge === null);
var la = T.planLeaf([P(13), P(14)], [P(15)], 1, 100);
check('6.9 the last page alone (on the left): the right page turns onto it, nothing behind it, the book slides to centre it',
  la && la.revealed === null && la.under && la.spineX === 400 && la.shiftPx === -200);
check('6.10 no page on the side that would turn: no leaf (a cross-fade instead)', T.planLeaf([P(15)], [P(16), P(17)], 1, 100) === null && T.planLeaf([P(0)], [P(1), P(2)], -1, 100) === null);
check('6.11 the drawing area holds both spreads and the stage\'s margins at least', f.clip.x <= -48 && f.clip.y <= -56 && f.clip.x + f.clip.w >= 848 && f.clip.y + f.clip.h >= 656);

/* 7 the perspective keeps the lifted leaf inside the canvas */
check('7.1 room enough: about 2200 px', T.perspectiveFor(400, 600, 200) === T.PERSPECTIVE_PX);
var big = T.perspectiveFor(537, 684, 66);
check('7.2 a large page with little room takes a longer perspective, just enough for the leaf standing on its edge',
  big > T.PERSPECTIVE_PX && 684 * big / (big - 537) <= 684 + 2 * 66 + 1, big);
check('7.3 …never beyond its maximum', T.perspectiveFor(2000, 3000, 1) === T.PERSPECTIVE_MAX_PX);
check('7.4 the plan carries its perspective and room', T.planLeaf([P(3), P(4)], [P(5), P(6)], 1, 60).clip.y === -60 && T.planLeaf([P(3), P(4)], [P(5), P(6)], 1, 10).clip.y === -56);

/* 8 the keyframes */
var lf = T.leafFrames(1), lb = T.leafFrames(-1);
check('8.1 the leaf turns 0 → −180° forward and 0 → +180° back, as one motion', lf.length === 2 && lf[0].transform === 'rotateY(0deg)' && lf[1].transform === 'rotateY(-180deg)' && lb[1].transform === 'rotateY(180deg)');
var sf = T.leafShadeFrames('front'), sb = T.leafShadeFrames('back');
check('8.2 the leaf\'s shade: none at the start and none as it lands (it is the page itself), darkest edge-on',
  sf[0].opacity === 0 && sb[sb.length - 1].opacity === 0 && Math.abs(sf[8].opacity - T.LEAF_SHADE_MAX) < 0.01 && sf.every(function (k) { return k.opacity <= T.LEAF_SHADE_MAX + 1e-9; }));
check('8.3 the projected leaf edge: full width flat, nothing edge-on', Math.abs(T.projectedEdgePx(0, 400) - 400) < 0.01 && Math.abs(T.projectedEdgePx(1, 400) - 400) < 0.01 && T.projectedEdgePx(0.5, 400) < 1);
var lift = T.castShadowFrames('lift', 1, 400, 80), land = T.castShadowFrames('land', -1, 400, 80);
check('8.4 the cast shadow: none at the start, it follows the leaf\'s edge, gone from the uncovered page once the leaf has passed',
  lift[0].opacity === 0 && lift[lift.length - 1].opacity === 0 && /translateX\(400px\)/.test(lift[0].transform) && land[0].opacity === 0 && land[land.length - 1].opacity === 1);
check('8.5 offsets run 0 → 1 in order', [sf, sb, lift, land, T.gutterShadeFrames()].every(function (fr) {
  return fr[0].offset === 0 && fr[fr.length - 1].offset === 1 && fr.every(function (k, i) { return !i || k.offset > fr[i - 1].offset; });
}));
var desk = T.bookShadowFrames(co);
check('8.6 the cover opening: the book\'s shadow starts as the cover\'s and ends as the spread\'s (no empty page outlined)',
  desk && /^translate\(400px, 0px\) scale\(0\.5, 1\)$/.test(desk[0].transform) && /^translate\(0px, 0px\) scale\(1, 1\)$/.test(desk[desk.length - 1].transform), desk && [desk[0], desk[desk.length - 1]]);
var desk2 = T.bookShadowFrames(cc);
check('8.7 closing on the cover: the left half\'s shadow goes with the leaf, the cover\'s stays', desk2 && /scale\(2, 1\)/.test(desk2[0].transform) &&
  /^translate\(0px, 0px\) scale\(1, 1\)$/.test(desk2[desk2.length - 1].transform) && /^translate\(0px/.test(desk2[10].transform));
var fb = T.fadeBoxes([P(1), P(2)], 400, 600);
check('8.8 the cross-fade draws the old pages where they were (both spreads centred)', fb.length === 2 && fb[0].x === -200 && fb[1].x === 200);

/* ---------- 9 source checks ---------- */
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var CANVAS = src('components/BookCanvas.tsx'), FT = src('engines/frameText.ts'), TURN = src('components/PageTurn.tsx'), CSS = src('index.css'), ENG = src('engines/pageTurn.ts');
check('9.1 reduced motion: the system setting is read as a turn starts, and the stylesheet hides a turning leaf under it',
  /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(TURN) && /prefersReducedMotion\(\)/.test(CANVAS) &&
  /@media \(prefers-reduced-motion: reduce\) \{\s*\.book-turn-3d \{\s*display: none !important;/.test(CSS) && /className="book-turn book-turn-3d"/.test(TURN));
check('9.2 the overlay never takes a click: pointer-events none, hidden from assistive technology, above the pages only while a turn runs',
  (TURN.match(/pointerEvents: 'none'/g) || []).length >= 2 && (TURN.match(/aria-hidden="true"/g) || []).length >= 2 && /\{turn && \(\s*<PageTurn/.test(CANVAS));
check('9.3 the leaf: two faces with their backs hidden, the back turned 180°, preserve-3d, hinged on the spine, a perspective',
  /backfaceVisibility: 'hidden'/.test(TURN) && /WebkitBackfaceVisibility: 'hidden'/.test(TURN) && /transform: 'rotateY\(180deg\)'/.test(TURN) &&
  /transformStyle: 'preserve-3d'/.test(TURN) && /transformOrigin: P\.dir > 0 \? '0px 50%' : '100% 50%'/.test(TURN) && /perspective: `\$\{P\.perspective\}px`/.test(TURN));
check('9.4 the timings are the engine\'s constants (650 / 350 / 250 / 120 ms)',
  /export const TURN_MS = 650;/.test(ENG) && /export const JUMP_MS = 350;/.test(ENG) && /export const SLIDE_MS = 250;/.test(ENG) && /export const FADE_MS = 120;/.test(ENG) &&
  /turnStyleOf\(t, mode, prefersReducedMotion\(\), leafPossible\)/.test(CANVAS) && /duration: turn\.durationMs|const duration = turn\.durationMs;/.test(TURN));
check('9.5 no turn on the same spread: the turn is decided only when what is shown changes (its key), never on an edit, an autosave or a zoom',
  /const viewKey = `\$\{project\.id\}\|\$\{viewMode \?\? ''\}\|\$\{firstShownIndex\}\|\$\{visiblePages\.map\(\(v\) => v\.page\.id\)\.join\(','\)\}\|\$\{orderKey\}`;/.test(CANVAS) &&
  /\}, \[viewKey\]\);/.test(CANVAS) && /const t = turnOf\(prev\?\.view, view\);/.test(CANVAS) && /if \(!prev \|\| t\.kind === 'none'\) \{\s*setTurn\(null\);/.test(CANVAS));
check('9.6 a new turn replaces the running one (keyed by its id) and every animation is cancelled when a turn ends: never a queue, the leaf detached',
  /key=\{turn\.id\}/.test(CANVAS) && /a\.cancel\(\);/.test(TURN) && /window\.clearTimeout\(safety\);/.test(TURN) && /setTurn\(\(t\) => \(t && t\.id === id \? null : t\)\)/.test(CANVAS));
check('9.7 a zoom ends a running turn at once (its sizes were planned at the old zoom)', /turnPxRef\.current = pxPerMm;\s*setTurn\(null\);/.test(CANVAS));
check('9.8 the leaf\'s pages are drawn clean (CleanPage: no guides, outlines, handles or caption), with the editor\'s own frame drawing (FrameArt)',
  /const CleanPage = React\.memo\(function CleanPage\(/.test(CANVAS) && /<FrameArt el=\{el\} pageNumber=\{pageNumber\} pxPerMm=\{pxPerMm\} preview \/>/.test(CANVAS) &&
  (function () { var m = CANVAS.match(/const CleanPage = React\.memo\(function CleanPage\([\s\S]*?\n\}\);/); return !!m && !/showGuides|selectedElementIds|isOverflowing|previewMode|Page \{pageNumber\}/.test(m[0]); })() &&
  /<FrameArt\s+el=\{el\}\s+pageNumber=\{pageNumber\}\s+pxPerMm=\{pxPerMm\}\s+textEditor=\{/.test(CANVAS));
check('9.9 the page the leaf lands on is hidden with opacity (still the page a click reaches), never visibility or display',
  /opacity: turnHiddenPageId === page\.id \? 0 : undefined,/.test(CANVAS) && !/visibility: turnHiddenPageId/.test(CANVAS));
check('9.10 motion is transforms and opacity only (the Web Animations API), will-change while it runs',
  /el\.animate\(frames, opts\)/.test(TURN) && /willChange: 'transform'/.test(TURN) && /el\.style\.willChange = what;/.test(TURN) &&
  !/\b(left|top|width|height|margin):\s*[^,}]*\$\{p\b/.test(ENG) && !/transition: /.test(TURN));
check('9.11 the lifted leaf never makes the canvas scroll: drawn inside a clipped area, the room measured once as the turn begins',
  /style=\{\{ \.\.\.abs\(P\.clip\), overflow: 'hidden', pointerEvents: 'none', zIndex: TURN_Z \}\}/.test(TURN) && /roomY = Math\.max\(0, Math\.min\(b\.top - top, top \+ vp\.clientHeight - b\.bottom\) - 2\);/.test(CANVAS));
var EXP = src('engines/exportEngine.ts') + src('engines/pdfEngine.ts');
check('9.12 exports draw the book, not the screen: they import no component and read no element of the page, so nothing of the turn reaches them',
  !/PageTurn|book-turn|pageTurn/.test(EXP) && !/from '\.\.\/components\//.test(EXP) && !/querySelector|getElementById|getElementsBy/.test(EXP) &&
  /export async function renderPageToCanvas\(\s*page: BookPage,/.test(EXP));
check('9.13 the canvas\'s shared drawing kept its rules (text measured as drawn, the overflow outline editor-only)',
  /paragraphsForDrawing\(shown\)/.test(FT) && /textRendering: 'geometricPrecision'/.test(FT) && /textBlocksOf\(shownTextOf\(el, pageNumber\)\)/.test(CANVAS) &&
  /!previewMode && ov\?\.isOverflowing \? 'outline-2 outline-dashed outline-offset-1 outline-\[#D94F3D\]' : ''/.test(CANVAS) && /: \{ text: next \},/.test(CANVAS));

/* Preview moves between spreads (combined QA, 30 Nov 2026: it had no way to, so Preview could never turn a page) */
var APPSRC = fs.readFileSync(path.join(APP, 'src', 'App.tsx'), 'utf8');
check('9.1 Preview: the arrows, Page Up/Down, Space and Shift+Space, Home and End move between spreads; editing: Page Up/Down',
  /if \(e\.key === 'PageDown'\) step = 1;/.test(APPSRC) && /else if \(e\.key === 'PageUp'\) step = -1;/.test(APPSRC) &&
  /else if \(previewMode\) \{[\s\S]{0,400}'ArrowRight'[\s\S]{0,200}'ArrowLeft'[\s\S]{0,200}'Home'[\s\S]{0,80}'End'/.test(APPSRC));
check('9.2 never while typing, never with a modifier (Cmd/Ctrl/Alt shortcuts stay theirs)',
  /if \(e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey\) return;\s*const t = e\.target as HTMLElement \| null;\s*if \(t && \(t\.isContentEditable \|\| t\.tagName === 'INPUT'/.test(APPSRC));
check('9.3 one spread at a time from what is shown (single view: one page), stopping at the first and last page',
  /const shown = visiblePages\.map\(\(v\) => v\.pageNumber - 1\);/.test(APPSRC) && /step === 1 \? last \+ 1 : first - 1/.test(APPSRC) &&
  /if \(target < 0 \|\| target >= pages\.length \|\| shown\.includes\(target\)\) return;/.test(APPSRC));
check('9.4 Preview shows Previous / the pages shown / Next below the book, disabled at the ends; entering Preview drops the selection (no nudge or delete there)',
  /\{previewMode && realBookOpen && \(\s*<PreviewSpreadNav/.test(APPSRC) && /disabled=\{faces \? faces\.first <= 0 : first <= 1\}/.test(APPSRC) && /const atEnd = faces \? faces\.last >= faces\.count - 1 : last >= total;/.test(APPSRC) && /disabled=\{atEnd\}/.test(APPSRC) &&
  /if \(previewMode\) setSelectedElementIds\(\[\]\);/.test(APPSRC) && /`Pages \$\{first\}–\$\{last\} of \$\{total\}`/.test(APPSRC));

process.stdout.write('books-pageturn: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
