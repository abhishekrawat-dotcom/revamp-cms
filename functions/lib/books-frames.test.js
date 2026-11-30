// node functions/lib/books-frames.test.js — Books, the design team's feedback of 30 Nov 2026 (InDesign users):
//   "no text in image placeholder", "each element can be overlap and reorder of the layers",
//   "text editor should appear same as preview while editing".
// The editor's own code (books-app/src), bundled in memory with the editor's esbuild and run here; the frames are drawn
// with react-dom/server. It checks:
//   1 an empty photo frame: a thin edge and a cross on the page, no words, no fill; nothing at all in Preview, on the
//     turning leaf (CleanPage) and in the template previews (PagePreview); its name in the tooltip;
//   2 layer order (engines/layerOrder.ts): Bring to Front / Forward / Send Backward / to Back for one frame, several and
//     groups (a group's frames stay together), layers 1..N after a change, no change when nothing moves, the Layers
//     panel's drag; a Content editor's reorder is refused by the shared rules (lib/book-rules.js);
//   3 Cmd/Ctrl+click: the frames under a point (turned frames by their outline) and the cycle through them;
//   4 the selection never changes the stacking (the frame keeps its layer; outline and handles drawn above all);
//   5 the on-page text editor: the frame's words ↔ the editor's blocks exactly (paragraphs, empty lines, line breaks,
//     unicode, {{page}}, whitespace the page does not show), typing, Enter, Shift+Enter, the browser's placeholders,
//     paste; ONE style builder for the drawn words and the editor;
//   6 the wiring: "Edit myself" opens the words on the page; the Type tool types into a text frame; Arrange in the
//     Object menu, the right-click menu and the keys; the Layers drag; a Content editor sees them off with the reason.
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var rules = require('./book-rules');

function load(rel) {
  var file = path.join(APP, 'src', rel);
  var out = esbuild.buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic',
    logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/server', 'lucide-react'] });
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports;
}
function src(rel) { return fs.readFileSync(path.join(APP, 'src', rel), 'utf8'); }
var appRequire = Module.createRequire(path.join(APP, 'package.json'));
var React = appRequire('react'), server = appRequire('react-dom/server');
var h = React.createElement;
function html(el) { return server.renderToStaticMarkup(el); }

var L = load('engines/layerOrder.ts');
var FT = load('engines/frameText.ts');
var CANVAS_M = load('components/BookCanvas.tsx');
var PREVIEW_M = load('components/PagePreview.tsx');
var EDITOR_M = load('components/TextFrameEditor.tsx');

var CANVAS = src('components/BookCanvas.tsx'), EDITOR = src('components/TextFrameEditor.tsx'), FTS = src('engines/frameText.ts'), CSS = src('index.css'),
  APPX = src('App.tsx'), RIGHT = src('components/RightPropertiesPanel.tsx'), BAR = src('components/InDesignControlBar.tsx'), LEFT = src('components/LeftSidebar.tsx'),
  MENU = src('components/FrameContextMenu.tsx'), PREVIEW = src('components/PagePreview.tsx');

function el(id, type, x, y, w, hh, z, extra) {
  return Object.assign({ id: id, name: id, type: type, xMm: x, yMm: y, widthMm: w, heightMm: hh, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: z }, extra || {});
}
var style = { fontFamily: 'Lora', fontSizePt: 10, fontWeight: 400, color: '#1C1917', lineHeight: 1.4, letterSpacingEm: 0, textAlign: 'justify', verticalAlign: 'middle',
  paragraphSpacingMm: 9, columns: 2, columnGapMm: 6, insetMm: 2 };

/* ---------- 1 an empty photo frame ---------- */
var empty = el('ph', 'image', 10, 10, 90, 60, 2, { name: 'Hero photo', image: { src: '', alt: 'Portrait of the founder', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } });
var onPage = html(h(CANVAS_M.FrameArt, { el: empty, pageNumber: 3, pxPerMm: 2 }));
var words = onPage.replace(/<[^>]*>/g, '');
check('1.1 on the page: an empty photo frame has no words in it and no label box (a thin edge and a cross)',
  words === '' && (onPage.match(/<line /g) || []).length === 2 && /data-empty-photo-frame/.test(onPage) && !/uppercase|Drop photograph|truncate/.test(onPage), onPage);
check('1.2 …it has no fill: what is under it shows (no background on the frame or its edge)',
  !/bg-\[|background/i.test(onPage) && !/bg-\[#E5E1D8\]|bg-\[#EAE6DD\]/.test(CANVAS), onPage);
check('1.3 …its name (and the photo it is meant for) only in the tooltip',
  /title="Hero photo · Portrait of the founder: drag a photograph here, or choose one in Properties"/.test(onPage), onPage);
var inPreview = html(h(CANVAS_M.FrameArt, { el: empty, pageNumber: 3, pxPerMm: 2, preview: true }));
check('1.4 Preview (W): nothing at all inside the frame', !/<line|<svg|title=/.test(inPreview) && inPreview.replace(/<[^>]*>/g, '') === '', inPreview);
var pageWith = { id: 'p', orderIndex: 0, label: 'P', role: 'editorial_text', backgroundColor: '#F7F5F0', elements: [
  el('tint', 'shape', 10, 10, 90, 60, 1, { shape: { shapeKind: 'rect', fill: '#D8C7A8', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } }), empty] };
var leaf = html(h(CANVAS_M.CleanPage, { page: pageWith, pageNumber: 3, pxPerMm: 2, paper: '#F7F5F0', bookDimensions: { widthMm: 200, heightMm: 260, bleedMm: 3, margins: {} } }));
check('1.5 the turning leaf (CleanPage): the tint shows, the empty frame draws nothing', /#D8C7A8|rgb\(216, ?199, ?168\)/i.test(leaf) && !/<line|<svg|Hero photo/.test(leaf), leaf.slice(0, 600));
var thumb = html(h(PREVIEW_M.PagePreview, { page: pageWith, widthMm: 200, heightMm: 260, pxPerMm: 1.5, pageNumber: 3 }));
check('1.6 the template previews (PagePreview): the tint shows, the empty frame draws nothing (no name, no dashed outline)',
  /#D8C7A8|rgb\(216, ?199, ?168\)/i.test(thumb) && !/Hero photo|dashed|<line/.test(thumb), thumb);
var withPhoto = html(h(CANVAS_M.FrameArt, { el: Object.assign({}, empty, { image: Object.assign({}, empty.image, { src: '/books/samples/x.jpg' }) }), pageNumber: 3, pxPerMm: 2 }));
check('1.7 a frame with its photo draws the photo (and still no fill behind it)', /<img[^>]*src="\/books\/samples\/x\.jpg"/.test(withPhoto) && !/background/i.test(withPhoto), withPhoto);
check('1.8 a photo still drops onto an empty frame (the frame takes the drag)',
  /onDragOver=\{\(e\) => \{\n\s*if \(el\.type === 'image'\) \{\n\s*e\.preventDefault\(\);/.test(CANVAS) && /onDropImageOnPage\(page\.id, asset, el\.xMm, el\.yMm, el\.id\)/.test(CANVAS));

/* ---------- 2 layer order ---------- */
function page() {
  return [el('a', 'shape', 0, 0, 10, 10, 1), el('b', 'shape', 0, 0, 10, 10, 2), el('c', 'shape', 0, 0, 10, 10, 3, { groupId: 'g' }), el('d', 'shape', 0, 0, 10, 10, 4, { groupId: 'g' }),
    el('e', 'shape', 0, 0, 10, 10, 5), el('f', 'shape', 0, 0, 10, 10, 6)];
}
function order(els) { return els ? L.stackOf(els).map(function (x) { return x.id; }).join('') : null; }
function tidy(els) { return !!els && L.stackOf(els).every(function (x, i) { return x.zIndex === i + 1; }); }
check('2.1 Bring Forward (one frame): past the next frame above it', order(L.arrangeFrames(page(), ['a'], 'forward')) === 'bacdef');
check('2.2 Send Backward (one frame): behind the next one below it', order(L.arrangeFrames(page(), ['f'], 'backward')) === 'abcdfe');
check('2.3 Bring to Front / Send to Back (one frame)', order(L.arrangeFrames(page(), ['b'], 'front')) === 'acdefb' && order(L.arrangeFrames(page(), ['e'], 'back')) === 'eabcdf');
check('2.4 a group moves as one: forward past it, and the group itself steps past a frame', order(L.arrangeFrames(page(), ['b'], 'forward')) === 'acdbef' &&
  order(L.arrangeFrames(page(), ['c'], 'forward')) === 'abecdf' && order(L.arrangeFrames(page(), ['d'], 'backward')) === 'acdbef' && order(L.arrangeFrames(page(), ['c'], 'front')) === 'abefcd');
check('2.5 several frames at once keep their own order: forward, backward, front, back',
  order(L.arrangeFrames(page(), ['a', 'e'], 'forward')) === 'bacdfe' && order(L.arrangeFrames(page(), ['b', 'f'], 'backward')) === 'bacdfe' &&
  order(L.arrangeFrames(page(), ['a', 'e'], 'front')) === 'bcdfae' && order(L.arrangeFrames(page(), ['b', 'f'], 'back')) === 'bfacde');
var spread = [el('x', 'shape', 0, 0, 1, 1, 40), el('y', 'shape', 0, 0, 1, 1, 7), el('z', 'shape', 0, 0, 1, 1, 7), el('w', 'shape', 0, 0, 1, 1, 100)];
var re = L.arrangeFrames(spread, ['w'], 'back');
check('2.6 after a change the layers are 1..N (back to front), the page\'s own list order kept', tidy(re) && order(re) === 'wyzx' && re.map(function (x) { return x.id; }).join('') === 'xyzw', re);
check('2.7 nothing moves, nothing changes (no undo step): front of the front-most, back of the back-most, an unknown id',
  L.arrangeFrames(page(), ['f'], 'front') === null && L.arrangeFrames(page(), ['f'], 'forward') === null && L.arrangeFrames(page(), ['a'], 'back') === null &&
  L.arrangeFrames(page(), ['nope'], 'front') === null && L.arrangeFrames(page(), ['c', 'd', 'e', 'f'], 'front') === null);
var interleaved = [el('p', 'shape', 0, 0, 1, 1, 1, { groupId: 'h' }), el('q', 'shape', 0, 0, 1, 1, 2), el('r', 'shape', 0, 0, 1, 1, 3, { groupId: 'h' }), el('s', 'shape', 0, 0, 1, 1, 4)];
check('2.8 a group whose frames were apart comes together where its front-most frame was (and then steps forward as one)',
  order(L.arrangeFrames(interleaved, ['p'], 'forward')) === 'qspr' && order(L.arrangeFrames(interleaved, ['q'], 'back')) === 'qprs' &&
  order(L.arrangeFrames(interleaved, ['s'], 'backward')) === 'qspr', [order(L.arrangeFrames(interleaved, ['p'], 'forward')), order(L.arrangeFrames(interleaved, ['s'], 'backward'))]);
check('2.9 the Layers drag: in front of (above) or behind (below) another; a group moves whole; onto itself or its own group nothing',
  order(L.moveFrameTo(page(), 'a', 'e', 'above')) === 'bcdeaf' && order(L.moveFrameTo(page(), 'f', 'b', 'below')) === 'afbcde' &&
  order(L.moveFrameTo(page(), 'c', 'a', 'below')) === 'cdabef' && L.moveFrameTo(page(), 'c', 'd', 'above') === null && L.moveFrameTo(page(), 'a', 'a', 'above') === null &&
  tidy(L.moveFrameTo(page(), 'a', 'e', 'above')));
check('2.10 the keys: Cmd/Ctrl+] forward, +Shift front; Cmd/Ctrl+[ backward, +Shift back (bracket keys by place); nothing without Cmd/Ctrl or with Alt',
  L.arrangeShortcutOf({ key: ']', code: 'BracketRight', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }) === 'forward' &&
  L.arrangeShortcutOf({ key: '}', code: 'BracketRight', metaKey: false, ctrlKey: true, shiftKey: true, altKey: false }) === 'front' &&
  L.arrangeShortcutOf({ key: '[', code: 'BracketLeft', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }) === 'backward' &&
  L.arrangeShortcutOf({ key: '{', code: 'BracketLeft', metaKey: true, ctrlKey: false, shiftKey: true, altKey: false }) === 'back' &&
  L.arrangeShortcutOf({ key: ']', code: 'BracketRight', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }) === null &&
  L.arrangeShortcutOf({ key: ']', code: 'BracketRight', metaKey: true, ctrlKey: false, shiftKey: false, altKey: true }) === null);
(function () {
  var book = { id: 'b', name: 'B', dimensions: {}, designSystem: {}, masterPages: [], printSettings: {}, customDimensionPresets: [], chapters: [], contentSections: [], imageAssets: [],
    pages: [{ id: 'p1', orderIndex: 0, label: 'One', role: 'editorial_text', backgroundColor: '#FFF', elements: page() }] };
  var moved = Object.assign({}, book, { pages: [Object.assign({}, book.pages[0], { elements: L.arrangeFrames(book.pages[0].elements, ['a'], 'front') })] });
  var why = rules.designChanges(book, moved);
  check('2.11 a reorder is the design: the shared rules refuse it from a Content editor (layer order)', why.length > 0 && why.every(function (w) { return /layer order/.test(w); }), why);
  check('2.12 …and the editor says so instead of trying (requireDesigner with the reason; the keys, the menu and the drag all go there)',
    /const commitLayerOrder = \(pageId: string, reorder: \(elements: BookElement\[\]\) => BookElement\[\] \| null\) => \{\n\s*if \(!requireDesigner\(LAYER_ORDER_REASON\)\) return;/.test(APPX) &&
    /if \(!page \|\| !reorder\(page\.elements\)\) return;/.test(APPX) &&
    /const handleReorderLayer = \(pageId: string, elementId: string, direction: 'up' \| 'down'\) =>\n\s*commitLayerOrder\(/.test(APPX) &&
    /const handleMoveLayer = [^\n]*\n\s*commitLayerOrder\(pageId, \(els\) => moveFrameTo\(els, elementId, targetId, place\)\)/.test(APPX));
})();

/* ---------- 3 Cmd/Ctrl+click: the frame underneath ---------- */
var stack = [el('bg', 'image', 0, 0, 200, 260, 1), el('mid', 'shape', 20, 20, 60, 40, 2), el('top', 'shape', 30, 30, 60, 40, 3), el('off', 'shape', 150, 150, 10, 10, 4),
  el('turned', 'shape', 100, 100, 40, 4, 5, { rotation: 90 }), el('gone', 'shape', 0, 0, 200, 260, 6, { hidden: true })];
var at = L.framesAtPoint(stack, 40, 40);
check('3.1 the frames under a point, front-most first (hidden frames are not there)', at.join() === 'top,mid,bg', at);
check('3.2 a turned frame by its own outline', L.framesAtPoint(stack, 120, 115).indexOf('turned') === 0 && L.framesAtPoint(stack, 135, 102).indexOf('turned') === -1,
  [L.framesAtPoint(stack, 120, 115), L.framesAtPoint(stack, 135, 102)]);
var cyc = [], sel = [];
for (var i = 0; i < 4; i++) { var n = L.nextFrameBehind(at, sel); cyc.push(n); sel = [n]; }
check('3.3 Cmd/Ctrl+click cycles behind: nothing selected there → the one behind the front-most; then deeper; then round to the front', cyc.join() === 'mid,bg,top,mid', cyc);
check('3.4 one frame under the point: it; none: nothing', L.nextFrameBehind(['only'], []) === 'only' && L.nextFrameBehind([], ['x']) === null);
check('3.5 the canvas: Cmd/Ctrl+click with the selection tools selects behind (locked frames left out for a Designer), the point turned back with the canvas view',
  /\(e\.metaKey \|\| e\.ctrlKey\) && !e\.altKey && \(activeTool === 'select' \|\| activeTool === 'direct_select'\)/.test(CANVAS) &&
  /const hits = framesAtPoint\(page\.elements\.filter\(\(f\) => !isFrozen\(f\)\), xMm, yMm\);/.test(CANVAS) && /const next = nextFrameBehind\(hits, selectedElementIds\);/.test(CANVAS) &&
  /const a = \(-canvasViewRotation \* Math\.PI\) \/ 180;/.test(CANVAS));

/* ---------- 4 the selection never changes the stacking ---------- */
check('4.1 a frame is always drawn at its own layer (selecting never lifts it)', /zIndex: el\.zIndex,\n/.test(CANVAS) && !/isSelected \? 30/.test(CANVAS) && !/zIndex: isSelected/.test(CANVAS));
check('4.2 the page\'s frames are their own stacking, clipped, never scrolled (the caret of words past the page moves nothing)',
  /<div className="absolute inset-0 overflow-clip isolate">/.test(CANVAS));
var ov = CANVAS.slice(CANVAS.indexOf('data-selection-overlay'), CANVAS.indexOf('data-selection-overlay') + 4000);
check('4.3 outline and handles are drawn in an overlay above every frame; only the handles take the pointer; they resize and rotate',
  /<div className="absolute inset-0 pointer-events-none z-30" data-selection-overlay="">/.test(CANVAS) && /ring-\[#C6A26B\]/.test(ov) &&
  /isSelected && canDesign && !el\.locked && !isEditingText && !isCropping/.test(ov) && /onMouseDown=\{\(e\) => startResize\(e, page, el, h\)\}/.test(ov) &&
  /pointer-events-auto/.test(ov) && /onMouseDown=\{\(e\) => startRotate\(e, page, el\)\}/.test(ov));
check('4.4 frames may overlap freely (nothing refuses or nudges an overlap)', !/overlap/i.test(CANVAS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')));

/* ---------- 5 the text editor ---------- */
/* a stand-in of the page's DOM: what the editor draws for some words (fill), and what the browser makes of it */
function T(s) { return { nodeType: 3, nodeName: '#text', data: s, childNodes: [] }; }
function E(tag, kids) { return { nodeType: 1, nodeName: tag, childNodes: kids || [] }; }
function drawn(model) { return E('DIV', FT.textBlocksOf(model).map(function (b) { return E('DIV', b ? [T(b)] : [E('BR')]); })); }
function roundTrip(model) { var st = FT.editStateOf(model); var back = FT.applyEditorText(st, FT.textFromEditor(drawn(model))); return back === st && back.model === model; }
var CASES = ['', 'One line', 'First paragraph.\n\nSecond paragraph.', 'A line\nbreak inside\n\nand a paragraph', 'A\n\n\n\nB after three empty lines',
  '\n\nLeading empty lines', 'Trailing whitespace  \n\n \n', 'Spaces before a break   \n\n  indented paragraph', 'Tabs\tand\r\nwindows\r\n\r\nreturns',
  'हिन्दी के शब्द\n\nএবং বাংলা — and emoji 🌅📚 together', 'Page {{page}} of the book\n\n{{page}}', '   ', 'Ends with one return\n'];
check('5.1 unchanged words give the identical string (paragraphs, empty lines, line breaks, odd whitespace, unicode, {{page}})',
  CASES.every(roundTrip), CASES.filter(function (c) { return !roundTrip(c); }));
check('5.2 the editor\'s blocks are the drawn paragraphs: each after the first without its empty line (the stylesheet draws it), whitespace after the last word not drawn',
  JSON.stringify(FT.textBlocksOf('A\n\nB\n\n\nC  \n')) === JSON.stringify(['A', 'B', '\nC']) && JSON.stringify(FT.textBlocksOf('')) === JSON.stringify(['']) &&
  JSON.stringify(FT.textBlocksOf('\n\nX')) === JSON.stringify(['\n\nX']));
function edit(model, dom) { return FT.applyEditorText(FT.editStateOf(model), FT.textFromEditor(dom)).model; }
var M = 'Stone keeps the cool.  \n\nThe well gives back the sky.\n\n';
check('5.3 typing changes only what was typed; whitespace the page does not show stays where it was',
  edit(M, E('DIV', [E('DIV', [T('Stone keeps the cool of night.')]), E('DIV', [T('The well gives back the sky.')])])) === 'Stone keeps the cool of night.  \n\nThe well gives back the sky.\n\n');
check('5.4 Enter (the browser splits the block) is a new paragraph in the words\' own encoding: an empty line',
  edit('Stone keeps the cool.', E('DIV', [E('DIV', [T('Stone keeps')]), E('DIV', [T(' the cool.')])])) === 'Stone keeps\n\n the cool.' &&
  edit('One', E('DIV', [E('DIV', [T('One')]), E('DIV', [E('BR')])])) === 'One\n\n');
check('5.5 Shift+Enter is one return (a line break), with the browser\'s placeholder return at a block\'s end not counted',
  edit('Stone keeps the cool.', E('DIV', [E('DIV', [T('Stone keeps\n the cool.')])])) === 'Stone keeps\n the cool.' &&
  edit('Stone', E('DIV', [E('DIV', [T('Stone\n\n')])])) === 'Stone\n' && edit('Stone', E('DIV', [E('DIV', [T('Stone'), E('BR'), E('BR')])])) === 'Stone\n');
check('5.6 everything deleted then typed (words straight in the editor, a <br> left behind) maps back',
  edit('A\n\nB', E('DIV', [E('BR')])) === '' && edit('A\n\nB', E('DIV', [T('N'), E('DIV', [T('M')])])) === 'N\n\nM');
(function () {
  var st = FT.editStateOf('Hello\n\nworld  \n\n');
  st = FT.applyEditorText(st, 'Hello\n\nworld!');
  st = FT.applyEditorText(st, 'Hello there\n\nworld!');
  st = FT.applyEditorText(st, 'Hello there\n\nworld!\n\nNew');
  check('5.7 several edits in a row (the editor\'s own state carried along)', st.model === 'Hello there\n\nworld!\n\nNew  \n\n' && st.canon === 'Hello there\n\nworld!\n\nNew', st);
  var u = FT.applyEditorText(FT.editStateOf('a😀b'), 'a😁b');
  check('5.8 unicode beyond one code unit edits cleanly', u.model === 'a😁b', u.model);
})();
check('5.9 paste: plain words, as steps (text, line break, new paragraph; extra returns are empty lines)',
  JSON.stringify(FT.pasteStepsOf('One\r\ntwo\n\n\nthree ')) === JSON.stringify([{ kind: 'text', text: 'One' }, { kind: 'lineBreak' }, { kind: 'text', text: 'two' }, { kind: 'paragraph' }, { kind: 'lineBreak' }, { kind: 'text', text: 'three ' }]) &&
  JSON.stringify(FT.pasteStepsOf('end  \nnext')) === JSON.stringify([{ kind: 'text', text: 'end  ' }, { kind: 'lineBreak' }, { kind: 'text', text: 'next' }]));
/* the drawn words and the editor: one style */
var frame = el('body', 'text', 10, 10, 170, 95, 3, { text: 'The courtyard.\n\nIn the afternoon.', textStyle: style });
function styleOfWords(markup) { var tag = /<div[^>]*class="bs-frame-text[^>]*>/.exec(markup); var m = tag && /style="([^"]*)"/.exec(tag[0]); return m && m[1]; }
var drawnHtml = html(h(CANVAS_M.FrameArt, { el: frame, pageNumber: 1, pxPerMm: 2.3 }));
var editorHtml = html(h(CANVAS_M.FrameArt, { el: frame, pageNumber: 1, pxPerMm: 2.3, textEditor: h(EDITOR_M.TextFrameEditor, { el: frame, pxPerMm: 2.3, text: frame.text, onChange: function () {}, onExit: function () {} }) }));
var sd = styleOfWords(drawnHtml), se = styleOfWords(editorHtml);
check('5.10 the editor\'s words have exactly the drawn words\' style (font, size, weight, leading, tracking, colour, alignment, columns and gap, paragraph gap, text rendering, wrapping)',
  !!sd && sd === se && /column-count:2/.test(sd) && /column-gap:13\.(8|79+)\d*px/.test(sd) && /text-rendering:geometricPrecision/.test(sd) && /overflow-wrap:normal/.test(sd) &&
  /line-break:auto/.test(sd) && /--bs-para-gap:9\.\d+px/.test(sd) && /white-space:pre-wrap/.test(sd), { sd: sd, se: se });
check('5.11 …in the same box (inset, middle or bottom, clipped, never scrolled), editable, with no scrollbar',
  (drawnHtml.match(/^<div style="([^"]*)"/) || [])[1] === (editorHtml.match(/^<div style="([^"]*)"/) || [])[1] && /overflow:clip/.test(drawnHtml) && /justify-content:center/.test(drawnHtml) &&
  /contentEditable="true"|contenteditable="true"/.test(editorHtml) && !/<textarea/.test(editorHtml) && !/overflow:auto|overflow-y:auto/.test(editorHtml));
check('5.12 one style builder: the page (FrameArt), the editor and the template previews all draw words with frameTextStyle / frameTextBoxStyle / textBlocksOf',
  /style=\{frameTextBoxStyle\(el\.textStyle, pxPerMm\)\}/.test(CANVAS) && /className=\{`\$\{FRAME_TEXT_CLASS\} select-none pointer-events-none`\} style=\{frameTextStyle\(el, pxPerMm\)\}/.test(CANVAS) &&
  /style=\{frameTextStyle\(el, pxPerMm\)\}/.test(EDITOR) && /className=\{`\$\{FRAME_TEXT_CLASS\} /.test(EDITOR) && /frameTextStyle\(el, pxPerMm\)/.test(PREVIEW) &&
  /textBlocksOf\(shownTextOf\(el, pageNumber\)\)/.test(PREVIEW) && !/<textarea/.test(CANVAS));
check('5.13 the stylesheet draws each later paragraph\'s empty line and its gap (and while typing after everything was deleted)',
  /\.bs-frame-text > div \+ div,\n\.bs-frame-text\[data-lead-inline\] > div \{\n\s*margin-top: var\(--bs-para-gap, 0px\);/.test(CSS) && /\.bs-frame-text > div \+ div::before,\n\.bs-frame-text\[data-lead-inline\] > div::before \{\n\s*content: "\\A";/.test(CSS));
check('5.14 the editor: typing goes back to the frame without an undo step each time, one undo step when the typing ends (onGestureEnd), Escape/away ends it',
  /onUpdateElement\(\n\s*page\.id,\n\s*el\.id,[\s\S]{0,500}: \{ text: next \},\n\s*false\n\s*\)/.test(CANVAS) && /onGestureEnd\?: \(\) => void;/.test(CANVAS) && /onGestureEnd=\{onGestureEnd\}/.test(CANVAS) &&
  /cb\.current\.onGestureEnd\?\.\(\);/.test(EDITOR) && /if \(e\.key === 'Escape'\) \{[\s\S]{0,120}ref\.current\?\.blur\(\);/.test(EDITOR) && /commit\(\);\n\s*cb\.current\.onExit\(\);/.test(EDITOR));
check('5.15 the editor: paste is plain words; bold, italic and drags refused; its keys never reach the editor\'s shortcuts but Save and Export; the browser\'s own undo',
  /e\.clipboardData\.getData\('text\/plain'\)/.test(EDITOR) && /REFUSED_INPUT = \/\^\(format\|/.test(EDITOR) && /addEventListener\('beforeinput', onBeforeInput\)/.test(EDITOR) &&
  /removeEventListener\('beforeinput', onBeforeInput\)/.test(EDITOR) && /e\.stopPropagation\(\);\n\s*\}\}\n\s*onPaste/.test(EDITOR) && !/'undo'|"undo"|execCommand\('redo'/.test(EDITOR));
check('5.16 a Content editor types words exactly as before (the words only: never the master link, never a style)',
  /canDesign\n\s*\? \{ text: next, overriddenFromMaster: el\.masterElementId \? true : el\.overriddenFromMaster \}\n\s*: \{ text: next \},/.test(CANVAS) &&
  rules.designChanges({ pages: [{ id: 'p', elements: [frame] }] }, { pages: [{ id: 'p', elements: [Object.assign({}, frame, { text: 'New\n\nwords' })] }] }).length === 0);

/* ---------- 6 the wiring ---------- */
check('6.1 "Edit myself" opens the frame\'s words on the page (the Properties box stays as a second way)',
  /const editMyself = \(\) => \{\n\s*setEditMode\('manual'\);\n\s*if \(onEditTextOnCanvas\?\.\(el\.id\)\) return;/.test(RIGHT) && /onEditTextOnCanvas=\{editTextOnCanvas\}/.test(APPX) &&
  /setCanvasTextRequest\(\(r\) => \(\{ elementId, seq: \(r\?\.seq \|\| 0\) \+ 1 \}\)\);/.test(APPX) && /editTextRequest=\{canvasTextRequest\}/.test(APPX) &&
  /if \(!editTextRequest\) return;[\s\S]{0,500}setEditingTextId\(el\.id\);[\s\S]{0,200}\}, \[editTextRequest\?\.seq\]\);/.test(CANVAS) && /copyRef\.current\?\.focus\(\);/.test(RIGHT));
check('6.2 the Type tool on a text frame types into it where clicked (never a new frame over it); double-click and A as before',
  /activeTool === 'type' &&\n\s*canDesign &&\n\s*TEXT_EDIT_TYPES\.has\(el\.type\)/.test(CANVAS) && /onMouseDown=\{\(e\) => pressFrame\(e, page, dim, el\)\}/.test(CANVAS) &&
  /caretPoint=\{caretPointFor\(el\.id\)\}/.test(CANVAS) && /caretPositionFromPoint|caretRangeFromPoint/.test(EDITOR));
check('6.3 Arrange in the Object menu (with the keys shown), off for a Content editor with the reason',
  /\.\.\.ARRANGE_ITEMS\.map\(\(a\) => \(\{\n\s*label: a\.label,\n\s*shortcut: a\.shortcut,\n\s*disabled: !canDesign \|\| selectedCount === 0,\n\s*action: \(\) => onArrange\(a\.action\),/.test(BAR) &&
  /\.\.\.\(canDesign \? \[\] : \[\{ label: LAYER_ORDER_REASON, note: true \}\]\)/.test(BAR) &&
  L.ARRANGE_ITEMS.map(function (a) { return a.label + ' ' + a.shortcut; }).join('|') === 'Bring to Front Shift+Ctrl+]|Bring Forward Ctrl+]|Send Backward Ctrl+[|Send to Back Shift+Ctrl+[');
check('6.4 the right-click menu: Arrange and duplicate, delete, lock or unlock, hide, group or ungroup; off for a Content editor with the reason',
  ['duplicate', 'delete', "'unlock' : 'lock'", 'hide', 'group', 'ungroup'].every(function (a) { return MENU.indexOf(a) !== -1; }) && /\.\.\.ARRANGE_ITEMS\.map\(\(a\) => \(\{ action: a\.action, label: a\.label, shortcut: a\.shortcut, disabled: !canDesign \}\)\)/.test(MENU) &&
  /\{!canDesign && \(\n\s*<p[^>]*>\n\s*\{FRAME_MENU_DESIGN_REASON\}/.test(MENU) && /onContextMenu=\{\(e\) => openFrameMenu\(e, page, el\)\}/.test(CANVAS) &&
  /onFrameContextMenu=\{setFrameMenu\}/.test(APPX) && /onAction=\{\(action\) => handleFrameMenu\(action, page\.id, ids\)\}/.test(APPX) &&
  /removeEventListener\('mousedown', away, true\)/.test(MENU) && /removeEventListener\('keydown', key, true\)/.test(MENU));
check('6.5 the keys: one listener of its own, never while typing, Cmd+[ and ] kept from the browser\'s Back and Forward',
  /const action = arrangeShortcutOf\(e\);[\s\S]{0,200}t\.isContentEditable \|\| t\.tagName === 'INPUT'[\s\S]{0,200}e\.preventDefault\(\);\n\s*arrangeRef\.current\(action\);/.test(APPX) &&
  /window\.removeEventListener\('keydown', onArrangeKey\)/.test(APPX));
check('6.6 the Layers panel: a Designer drags a row (top = front) with a clear drop line; a Content editor cannot, and is told why',
  /draggable=\{canDesign && editingLayerId !== el\.id\}/.test(LEFT) && /setData\('application\/x-bookstudio-layer', el\.id\)/.test(LEFT) &&
  /onMoveLayer\(activePage\.id, id, el\.id, place\)/.test(LEFT) && /\{dropHere && \(/.test(LEFT) && /Layer order is part of the design: a Designer changes it\./.test(LEFT) &&
  /onMoveLayer=\{handleMoveLayer\}/.test(APPX));
check('6.7 every reorder is one undo step (commitProjectUpdate with history), and none when nothing moves',
  /commitProjectUpdate\(\(proj\) => \(\{\n\s*\.\.\.proj,\n\s*pages: proj\.pages\.map\(\(p\) => \(p\.id === pageId \? \{ \.\.\.p, elements: reorder\(p\.elements\) \|\| p\.elements \} : p\)\),\n\s*\}\)\);/.test(APPX));
var small = [CANVAS, EDITOR, MENU, LEFT, BAR].join('\n').match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/g) || [];
check('6.8 nothing under 11 px; no bare "ET" in what the new parts say', small.length === 0 && !/[^A-Za-z]ET[^A-Za-z0-9]/.test((MENU + EDITOR + FTS + src('engines/layerOrder.ts')).replace(/ETB2B/g, '')), small);

process.stdout.write('books-frames: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
