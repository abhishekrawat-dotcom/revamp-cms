// node functions/lib/books-zoom.test.js — Books: the canvas's zoom and scroll (design team feedback, 30 Nov 2026:
// "Canvas zoom and scroll"). The pure logic (books-app/src/engines/zoom.ts) bundled in memory with the editor's esbuild:
// 100% is real size (96 px to the inch), InDesign's steps, 10–800%, the typed zoom, Fit, the stage (a pasteboard,
// centred while smaller than the window, never clipped), the zoom kept about the pointer, the pinch, the shortcut map
// and the rulers. Then source checks: BookCanvas scrolls a stage (no flex-centring that clips the top and left, no
// transform pan), pans by scrolling, takes Cmd/Ctrl + wheel and the pinch from the browser, keeps the strip, the HUD
// and the rulers pinned; App wires the shortcuts the View menu shows; the zoom box takes a typed value.
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
function load(rel) {
  var out = esbuild.buildSync({ entryPoints: [path.join(APP, 'src', rel)], bundle: true, write: false, format: 'cjs', platform: 'neutral', target: 'es2020', logLevel: 'silent' });
  var mod = { exports: {} };
  new Function('module', 'exports', out.outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
}
var Z = load('engines/zoom.ts');
var near = function (a, b, e) { return Math.abs(a - b) <= (e === undefined ? 1e-6 : e); };

/* ---------- 1 the scale and the steps ---------- */
check('1.1 100% is real size on screen: 96 px to the inch, 3.7795 px per mm', near(Z.PX_PER_MM_AT_100, 3.779527559, 1e-8) && near(25.4 * Z.PX_PER_MM_AT_100, 96));
check('1.2 InDesign\'s steps: 25, 33, 50, 66, 75, 100, 125, 150, 200, 300, 400, 600, 800%', JSON.stringify(Z.ZOOM_STEPS) === JSON.stringify([0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8]));
check('1.3 Zoom In / Out go to the next step from wherever the zoom is (a fitted 62% → 66% in, 50% out)',
  Z.stepZoom(1, 1) === 1.25 && Z.stepZoom(1, -1) === 0.75 && Z.stepZoom(0.62, 1) === 0.66 && Z.stepZoom(0.62, -1) === 0.5 && Z.stepZoom(0.33, 1) === 0.5 && Z.stepZoom(0.66, -1) === 0.5);
check('1.4 the range is 10–800%: out from 25% goes to 10%, in from 10% to 25%, never past 800%',
  Z.stepZoom(0.25, -1) === 0.1 && Z.stepZoom(0.1, -1) === 0.1 && Z.stepZoom(0.1, 1) === 0.25 && Z.stepZoom(8, 1) === 8 && Z.stepZoom(6, 1) === 8 &&
  Z.clampZoom(20) === 8 && Z.clampZoom(0.01) === 0.1 && Z.clampZoom(NaN) === 1 && Z.ZOOM_MIN === 0.1 && Z.ZOOM_MAX === 8);
check('1.5 a typed zoom: "150", "66.5 %", "150,5" are taken; below 10% or above 800% are held to the range; words are not',
  Z.parseZoomPercent('150') === 1.5 && Z.parseZoomPercent(' 66.5 % ') === 0.665 && Z.parseZoomPercent('150,5') === 1.505 && Z.parseZoomPercent('5') === 0.1 &&
  Z.parseZoomPercent('900%') === 8 && Z.parseZoomPercent('abc') === null && Z.parseZoomPercent('') === null && Z.parseZoomPercent('0') === null && Z.parseZoomPercent('-20') === null);
check('1.6 the zoom shown: whole percent', Z.zoomPercentLabel(0.62) === '62%' && Z.zoomPercentLabel(1) === '100%' && Z.zoomPercentLabel(0.1) === '10%' && Z.zoomPercentLabel(2.4867) === '249%');

/* ---------- 2 fit ---------- */
var f = Z.fitZoomFor(1400, 820, 446, 286), fr = Z.fitZoomFor(1400, 820, 446, 286, { rulers: true });
check('2.1 Fit: the largest whole percent at which the spread and its bleed fit inside the pasteboard (and the rulers when shown)',
  f === 0.64 && fr === 0.62 && 446 * Z.PX_PER_MM_AT_100 * fr + Z.STAGE_PAD_X * 2 + Z.RULER_PX <= 1400 && 286 * Z.PX_PER_MM_AT_100 * fr + Z.STAGE_PAD_Y * 2 + Z.RULER_PX <= 820, [f, fr]);
check('2.2 …held to 10–800%, and null before the canvas has a size', Z.fitZoomFor(9000, 9000, 50, 50) === 8 && Z.fitZoomFor(200, 200, 600, 300) === 0.1 && Z.fitZoomFor(0, 800, 400, 300) === null);

/* ---------- 3 the stage: scroll to every part, centred while smaller, never clipped ---------- */
var small = Z.stageLayout(800, 500, 1380, 800);
check('3.1 a spread smaller than the window: the stage is the window, the spread centred, nothing to scroll', small.stageW === 1380 && small.stageH === 800 && small.offX === 290 && small.offY === 150);
var bigL = Z.stageLayout(6000, 4000, 1380, 800);
check('3.2 a zoomed spread larger than the window: the stage is the spread plus a pasteboard either side (most of a window), so its edges scroll well into view',
  near(bigL.offX, 1380 * Z.PASTEBOARD_SHARE) && near(bigL.stageW, 6000 + 2 * 1380 * Z.PASTEBOARD_SHARE) && near(bigL.offY, 800 * Z.PASTEBOARD_SHARE) && bigL.stageH > 4000 + 800, bigL);
var clipped = 0;
for (var i = 0; i < 400; i++) {
  var cw = 50 + (i * 97) % 9000, ch = 40 + (i * 61) % 7000, vw = 300 + (i * 13) % 1800, vh = 200 + (i * 29) % 1100;
  var L = Z.stageLayout(cw, ch, vw, vh);
  if (!(L.offX >= 0 && L.offY >= 0 && L.offX + cw <= L.stageW + 1e-6 && L.offY + ch <= L.stageH + 1e-6 && L.stageW >= vw && L.stageH >= vh)) clipped++;
}
check('3.3 never clipped: for 400 spreads and windows, the whole spread is on the stage, and the stage at least fills the window', clipped === 0, clipped);

/* ---------- 4 the zoom keeps the point under the pointer ---------- */
var bad = [];
for (var k = 0; k < 300; k++) {
  var vw2 = 1380, vh2 = 800;
  var c0w = 900 + (k * 173) % 8000, c0h = 700 + (k * 131) % 6000, ratio = [1.26, 0.79, 2, 0.5, 1.1, 3][k % 6];
  var before = Z.stageLayout(c0w, c0h, vw2, vh2), after = Z.stageLayout(c0w * ratio, c0h * ratio, vw2, vh2);
  var sl = Math.max(0, Math.min(before.stageW - vw2, before.offX + c0w * ((k % 7) / 7) - vw2 / 2)), stp = Math.max(0, Math.min(before.stageH - vh2, before.offY + c0h * ((k % 5) / 5) - vh2 / 2));
  var px = (k * 37) % vw2, py = (k * 53) % vh2;
  var spot = { x: (sl + px - before.offX) / c0w, y: (stp + py - before.offY) / c0h }; // the spot under the pointer, as a share of the spread
  var s = Z.anchorScroll({ scrollLeft: sl, scrollTop: stp, offX: before.offX, offY: before.offY }, after, ratio, px, py, vw2, vh2);
  var under = { x: (s.scrollLeft + px - after.offX) / (c0w * ratio), y: (s.scrollTop + py - after.offY) / (c0h * ratio) };
  var bothOverflow = c0w * Math.min(1, ratio) + 2 * Z.STAGE_PAD_X > vw2 && c0h * Math.min(1, ratio) + 2 * Z.STAGE_PAD_Y > vh2;
  var onSpread = spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1;
  if (bothOverflow && onSpread && !(near(under.x, spot.x, 1e-9) && near(under.y, spot.y, 1e-9))) bad.push({ k: k, spot: spot, under: under });
  if (s.scrollLeft < 0 || s.scrollTop < 0 || s.scrollLeft > Math.max(0, after.stageW - vw2) + 1e-9 || s.scrollTop > Math.max(0, after.stageH - vh2) + 1e-9) bad.push({ k: k, out: s });
}
check('4.1 a zoom (in or out) keeps the spot of the book under the pointer exactly there, and the scroll stays within the stage', bad.length === 0, bad.slice(0, 3));
var c = Z.anchorScroll({ scrollLeft: 0, scrollTop: 0, offX: 290, offY: 150 }, Z.stageLayout(1600, 1000, 1380, 800), 2, 690, 400, 1380, 800);
check('4.2 zooming in from the fit about the window\'s centre keeps the spread\'s centre in the middle', near(c.scrollLeft + 690 - Z.stageLayout(1600, 1000, 1380, 800).offX, 800) && near(c.scrollTop + 400 - Z.stageLayout(1600, 1000, 1380, 800).offY, 500), c);
check('4.3 the pinch / Cmd+wheel: in for a negative delta, out for a positive, a wheel notch about a quarter, lines counted as 33 px, held to the range',
  Z.wheelZoom(1, -100) > 1.25 && Z.wheelZoom(1, -100) < 1.27 && Z.wheelZoom(1, 100) < 0.8 && near(Z.wheelZoom(1, -3, 1), Z.wheelZoom(1, -99)) && Z.wheelZoom(8, -500) === 8 &&
  Z.wheelZoom(0.1, 500) === 0.1 && Z.wheelZoom(1, -2) > 1 && Z.wheelZoom(1, -2) < 1.01);

/* ---------- 5 the shortcuts ---------- */
function key(k, code, mods) { return Object.assign({ key: k, code: code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }, mods || {}); }
var cmd = { metaKey: true }, ctrl = { ctrlKey: true };
check('5.1 the shortcut map: Cmd/Ctrl + = in, + − out, + 0 Fit Page, + Alt + 0 Fit Spread, + 1 Actual Size',
  Z.zoomCommandOf(key('=', 'Equal', cmd)) === 'in' && Z.zoomCommandOf(key('=', 'Equal', ctrl)) === 'in' && Z.zoomCommandOf(key('+', 'Equal', { metaKey: true, shiftKey: true })) === 'in' &&
  Z.zoomCommandOf(key('+', 'NumpadAdd', ctrl)) === 'in' && Z.zoomCommandOf(key('-', 'Minus', cmd)) === 'out' && Z.zoomCommandOf(key('-', 'NumpadSubtract', ctrl)) === 'out' &&
  Z.zoomCommandOf(key('0', 'Digit0', cmd)) === 'fit-page' && Z.zoomCommandOf(key('º', 'Digit0', { metaKey: true, altKey: true })) === 'fit-spread' &&
  Z.zoomCommandOf(key('0', 'Digit0', { ctrlKey: true, altKey: true })) === 'fit-spread' && Z.zoomCommandOf(key('1', 'Digit1', cmd)) === 'actual');
check('5.2 …only with Cmd or Ctrl: plain keys type (and page in Preview); other combinations are not taken',
  Z.zoomCommandOf(key('=', 'Equal')) === null && Z.zoomCommandOf(key('0', 'Digit0')) === null && Z.zoomCommandOf(key('1', 'Digit1', { altKey: true })) === null &&
  Z.zoomCommandOf(key('z', 'KeyZ', cmd)) === null && Z.zoomCommandOf(key('!', 'Digit1', { metaKey: true, shiftKey: true })) === null && Z.zoomCommandOf(key('¡', 'Digit1', { metaKey: true, altKey: true })) === null &&
  Z.zoomCommandOf(key(' ', 'Space')) === null && Z.zoomCommandOf(key('PageDown', 'PageDown')) === null);
check('5.3 the labels the View menu shows', Z.ZOOM_SHORTCUTS.in === 'Ctrl+=' && Z.ZOOM_SHORTCUTS.out === 'Ctrl+−' && Z.ZOOM_SHORTCUTS['fit-page'] === 'Ctrl+0' &&
  Z.ZOOM_SHORTCUTS['fit-spread'] === 'Ctrl+Alt+0' && Z.ZOOM_SHORTCUTS.actual === 'Ctrl+1');

/* ---------- 6 the rulers ---------- */
var st100 = Z.rulerStepFor(Z.PX_PER_MM_AT_100, 'mm'), st400 = Z.rulerStepFor(Z.PX_PER_MM_AT_100 * 4, 'mm'), stIn = Z.rulerStepFor(Z.PX_PER_MM_AT_100, 'in');
check('6.1 the ruler\'s numbers stay readable at every zoom (≥ 50 px apart): every 20 mm at 100%, 5 mm at 400%; quarter-inch ticks in inches',
  st100.majorMm === 20 && st400.majorMm === 5 && near(stIn.majorMm, 25.4) && stIn.minorCount === 4 && Z.rulerStepFor(Z.PX_PER_MM_AT_100 * 0.1, 'mm').majorMm === 200, [st100, st400, stIn]);
var px = Z.PX_PER_MM_AT_100;
var ticks = Z.rulerTicks([{ from: 0, to: 800, origin: 100, dir: 1 }], px, 'mm');
var zero = ticks.filter(function (t) { return t.label === '0'; })[0], forty = ticks.filter(function (t) { return t.label === '40'; })[0];
check('6.2 a page counts from its own trim: 0 at its edge, 40 mm at 40 × the scale, negative on the pasteboard before it',
  zero && near(zero.at, 100) && forty && near(forty.at, 100 + 40 * px) && ticks.some(function (t) { return t.label === '-20'; }) && ticks.every(function (t) { return t.at >= -0.5 && t.at <= 800.5; }));
var seg = Z.rulerSegments('x', [
  { id: 'L', originX: 1000, originY: 500, ux: [1, 0], uy: [0, 1], x0: 1000, x1: 1831, y0: 500, y1: 1558 },
  { id: 'R', originX: 1831, originY: 500, ux: [1, 0], uy: [0, 1], x0: 1831, x1: 2662, y0: 500, y1: 1558 }], 'L', 900, 1380);
check('6.3 facing pages side by side: each counts from its own edge, split at the spine, scrolled with the canvas',
  seg.length === 2 && near(seg[0].origin, 100) && near(seg[1].origin, 931) && near(seg[0].to, 931) && near(seg[1].from, 931) && seg[1].to === 1380, seg);
var spine = Z.rulerTicks(seg, px, 'mm').filter(function (t) { return Math.abs(t.at - 931) < 0.6 && t.label !== undefined; });
check('6.4 …the spine is numbered once (the right-hand page\'s 0, not the left page\'s 220 over it)', spine.length === 1 && spine[0].label === '0', spine);
var stacked = Z.rulerSegments('x', [
  { id: 'L', originX: 1500, originY: 100, ux: [0, 1], uy: [-1, 0], x0: 700, x1: 1500, y0: 100, y1: 900 },
  { id: 'R', originX: 1500, originY: 900, ux: [0, 1], uy: [-1, 0], x0: 700, x1: 1500, y0: 900, y1: 1700 }], 'R', 0, 1380);
check('6.5 a turned view (pages one over the other across the ruler): the page being worked on counts, backwards where its axis runs backwards',
  stacked.length === 1 && stacked[0].dir === -1 && stacked[0].origin === 1500, stacked);

/* ---------- 7 source checks ---------- */
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var CANVAS = src('components/BookCanvas.tsx'), APPX = src('App.tsx'), BAR = src('components/InDesignControlBar.tsx'), RUL = src('components/CanvasRulers.tsx');
var mainTag = (CANVAS.match(/<main\n\s+className[\s\S]*?>/) || [''])[0];
var vpTag = (CANVAS.match(/<div\s+ref=\{viewportRef\}[\s\S]*?>/) || [''])[0];
check('7.1 no flex-centring that clips: <main> is a fixed frame, the viewport scrolls a stage sized to the spread plus its pasteboard (stageLayout), the spread placed on it',
  /className="flex-1 relative overflow-hidden bg-\[#121214\]"/.test(mainTag) && !/justify-center|items-center|overflow-auto/.test(mainTag) &&
  /className=\{`absolute overflow-auto overscroll-contain/.test(vpTag) && !/justify-center|items-center/.test(vpTag) &&
  /const stage = useMemo\(\(\) => stageLayout\(rotW, rotH, viewSize\.w, viewSize\.h\)/.test(CANVAS) && /width: `\$\{stage\.stageW\}px`,\s*height: `\$\{stage\.stageH\}px`,/.test(CANVAS) &&
  /left: `\$\{stage\.offX\}px`, top: `\$\{stage\.offY\}px`/.test(CANVAS));
check('7.2 no transform pan and no lag: pan scrolls the viewport (Space + drag, the Hand tool, the middle button), no transition',
  !/panOffset|translate\(\$\{pan/.test(CANVAS) && !/transition-transform duration-150/.test(CANVAS) && /vp\.scrollLeft = l0 - \(me\.clientX - sx\);/.test(CANVAS) &&
  /vp\.scrollTop = t0 - \(me\.clientY - sy\);/.test(CANVAS) && /const isPanActive = panMode \|\| activeTool === 'hand' \|\| spaceHeld;/.test(CANVAS) && /if \(isPanActive \|\| e\.button === 1\) \{\s*startPan\(e\);/.test(CANVAS));
check('7.3 Space pans only while held, not while typing or on a button, not in Preview (Space turns the page there), and a repeat is ignored',
  /if \(previewMode\) \{\s*setSpaceHeld\(false\);\s*return;\s*\}/.test(CANVAS) && /if \(!e\.repeat\) setSpaceHeld\(true\);/.test(CANVAS) &&
  /el\.isContentEditable \|\| \/\^\(INPUT\|TEXTAREA\|SELECT\|BUTTON\|A\)\$\/\.test\(el\.tagName\)/.test(CANVAS) && /if \(!isSpace\(e\) \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey \|\| !onCanvas\(e\.target\)\) return;/.test(CANVAS));
check('7.4 Cmd/Ctrl + wheel and the trackpad pinch zoom the canvas about the pointer (the browser\'s own zoom stopped); a plain wheel scrolls; Safari\'s pinch too',
  /if \(!\(e\.ctrlKey \|\| e\.metaKey\)\) return;\s*e\.preventDefault\(\);\s*zoomTo\(wheelZoom\(zoomReqRef\.current, e\.deltaY, e\.deltaMode\), e\.clientX, e\.clientY\);/.test(CANVAS) &&
  /vp\.addEventListener\('wheel', onWheel, \{ passive: false \}\);/.test(CANVAS) && /vp\.removeEventListener\('wheel', onWheel\);/.test(CANVAS) &&
  /vp\.addEventListener\('gesturechange', onGestureChange\);/.test(CANVAS) && /const next = anchorScroll\(/.test(CANVAS));
check('7.5 the canvas strip, the HUD and the rulers are pinned in the frame (outside the scrolling viewport); the rulers follow the scroll and zoom',
  CANVAS.indexOf('<CanvasRulers') > CANVAS.indexOf('ref={viewportRef}') && CANVAS.indexOf('Floating Canvas Utility Strip') > CANVAS.indexOf('ref={viewportRef}') &&
  CANVAS.indexOf('Drag Measurement HUD') > CANVAS.indexOf('<CanvasRulers') && /style=\{\{ top: rulerPx, left: rulerPx, right: 0, bottom: 0 \}\}/.test(CANVAS) &&
  /vp\.addEventListener\('scroll', onScroll, \{ passive: true \}\);/.test(RUL) && /rulerSegments\('x', pages, activePageId, view\.left, view\.w\)/.test(RUL) && /window\.cancelAnimationFrame\(frame\)/.test(RUL));
check('7.6 everything that depends on the zoom follows it: the scale, the snap tolerance, the page turn (ends on a zoom), the turn measured in the scrolling viewport',
  /const pxPerMm = BASE_PX_PER_MM \* zoom;/.test(CANVAS) && /pxPerMm,\s*\}\);\s*\};/.test(CANVAS) && /turnPxRef\.current = pxPerMm;\s*setTurn\(null\);/.test(CANVAS) &&
  /const vp = viewportRef\.current;\s*const box = containerRef\.current;/.test(CANVAS));
var keys = APPX.slice(APPX.indexOf('/* ---------- Canvas keys:'), APPX.indexOf('/* ---------- end of canvas keys ---------- */'));
check('7.7 App wires the shortcuts the View menu shows, in its own block (only with Cmd/Ctrl; the browser zoom stopped)',
  /const cmd = zoomCommandOf\(e\);\s*if \(!cmd\) return;\s*e\.preventDefault\(\);/.test(keys) && /if \(cmd === 'in'\) k\.zoomStepBy\(1\);/.test(keys) && /else if \(cmd === 'out'\) k\.zoomStepBy\(-1\);/.test(keys) &&
  /else if \(cmd === 'fit-page'\) k\.fitToPage\(\);/.test(keys) && /else if \(cmd === 'fit-spread'\) k\.fitToScreen\(\);/.test(keys) && /else k\.zoomActualSize\(\);/.test(keys) &&
  /window\.removeEventListener\('keydown', onKeyDown\);/.test(keys) && /window\.removeEventListener\('keyup', onKeyUp\);/.test(keys));
check('7.8 the View menu: Zoom In, Zoom Out, Fit Page, Fit Spread, Actual Size with their shortcuts; the bar: −, a zoom box you can type in, +, Fit Page, Fit Spread',
  /\{ label: 'Zoom In', shortcut: ZOOM_SHORTCUTS\.in, action: \(\) => onZoomStep\(1\) \}/.test(BAR) && /\{ label: 'Zoom Out', shortcut: ZOOM_SHORTCUTS\.out, action: \(\) => onZoomStep\(-1\) \}/.test(BAR) &&
  /\{ label: 'Fit Page in Window', shortcut: ZOOM_SHORTCUTS\['fit-page'\], action: onFitPage \}/.test(BAR) && /\{ label: 'Fit Spread in Window', shortcut: ZOOM_SHORTCUTS\['fit-spread'\], action: onFitToScreen \}/.test(BAR) &&
  /\{ label: 'Actual Size \(100%\)', shortcut: ZOOM_SHORTCUTS\.actual, action: onActualSize \}/.test(BAR) && /aria-label="Zoom percentage"/.test(BAR) &&
  /const typed = zoomCancelRef\.current \|\| zoomDraft === null \? null : parseZoomPercent\(zoomDraft\);/.test(BAR) && /aria-label="Fit page in window"/.test(BAR) && /aria-label="Fit spread in window"/.test(BAR) &&
  !/Math\.min\(2\.2,|Math\.max\(0\.3,/.test(BAR + APPX));
check('7.9 opening a book still fits; Fit Page and Fit Spread fit and bring the page or the spread to the middle; Actual Size is 100%',
  /if \(!zoomChosenRef\.current && fitZoom !== null\) setZoom\(fitZoom\);/.test(APPX) && /setCanvasFocus\(\(f\) => \(\{ seq: \(f\?\.seq \|\| 0\) \+ 1, target: mode, zoom: z \}\)\);/.test(APPX) &&
  /focusRequest=\{canvasFocus\}/.test(APPX) && /const zoomActualSize = \(\) => setZoomByPerson\(1\);/.test(APPX) && /if \(f && f\.seq !== focusDoneRef\.current && Math\.abs\(f\.zoom - zoom\) < 1e-6\) \{/.test(CANVAS));
check('7.10 no leaked listeners: every gesture follows the pointer through one helper whose listeners go when the canvas closes',
  /const followPointer = useCallback\(/.test(CANVAS) && /for \(const c of Array\.from\(cleanups\)\) c\(\);/.test(CANVAS) &&
  (CANVAS.match(/window\.addEventListener\('mousemove'/g) || []).length === 1 && (CANVAS.match(/window\.addEventListener\('keydown', onDown\)/g) || []).length === 1 &&
  /window\.removeEventListener\('keydown', onDown\);/.test(CANVAS) && /ro\.disconnect\(\)/.test(CANVAS));

process.stdout.write('books-zoom: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
