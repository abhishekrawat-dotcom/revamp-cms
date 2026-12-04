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
//     Object menu, the right-click menu and the keys; the Layers drag; a Content editor sees them off with the reason;
//   7 the QA fixes (30 Nov 2026): words that don't fit fill the columns in order and keep their first line, as the
//     PDF prints them (textEngine.drawnTextFill, frameText), typing never scrolls to words not drawn; the zoom keys while
//     typing, Cmd/Ctrl+[ ] never Back/Forward (layerOrder.handleArrangeKey); re-applying or editing a master keeps the
//     page's stacking (masterPageEngine, on the Legacy Monograph's essay page); groups of one never left (layerOrder);
//     the menus' keys the platform's way (keyLabels); the frame menu from a handle; page captions within their page.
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
  /onDragOver=\{\(e\) => \{\n\s*if \(el\.type === 'image'\) \{\n\s*e\.preventDefault\(\);/.test(CANVAS) && /onDropImageOnPage\(ownerPageId, asset, el\.xMm, el\.yMm, el\.id\)/.test(CANVAS));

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
  /const hits = framesAtPoint\(placed\.filter\(\(f\) => !isFrozen\(f\)\), xMm, yMm\);/.test(CANVAS) && /const drawnHere = framesShownOn\(page\.id\);/.test(CANVAS) && /const next = nextFrameBehind\(hits, selectedElementIds\);/.test(CANVAS) &&
  /const a = \(-canvasViewRotation \* Math\.PI\) \/ 180;/.test(CANVAS));

/* ---------- 4 the selection never changes the stacking ---------- */
check('4.1 a frame is always drawn at its own layer (selecting never lifts it)', /zIndex: el\.zIndex,\n/.test(CANVAS) && !/isSelected \? 30/.test(CANVAS) && !/zIndex: isSelected/.test(CANVAS));
check('4.2 the page\'s frames are their own stacking, clipped (to the bleed box when the bleed shows, books-spread), never scrolled (the caret of words past the page moves nothing)',
  /<div\n\s*className="absolute overflow-clip isolate pointer-events-none"\n\s*data-page-content=""/.test(CANVAS));
var ov = CANVAS.slice(CANVAS.indexOf('data-selection-overlay'), CANVAS.indexOf('data-selection-overlay') + 4000);
check('4.3 outline and handles are drawn in an overlay above every frame; only the handles take the pointer; they resize and rotate',
  /<div className="absolute inset-0 pointer-events-none z-30" data-selection-overlay="">/.test(CANVAS) && /ring-\[#C6A26B\]/.test(ov) &&
  /isSelected && canDesign && !el\.locked && !isEditingText && !isCropping/.test(ov) && /onMouseDown=\{\(e\) => startResize\(e, page, el, h, ownerPageId, dxMm\)\}/.test(ov) &&
  /pointer-events-auto/.test(ov) && /onMouseDown=\{\(e\) => startRotate\(e, page, el, ownerPageId, dxMm\)\}/.test(ov));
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
  (drawnHtml.match(/^<div style="([^"]*)"/) || [])[1] === (editorHtml.match(/^<div style="([^"]*)"/) || [])[1] && /overflow:clip/.test(drawnHtml) && /justify-content:safe center/.test(drawnHtml) &&
  /contentEditable="true"|contenteditable="true"/.test(editorHtml) && !/<textarea/.test(editorHtml) && !/overflow:auto|overflow-y:auto/.test(editorHtml));
check('5.12 one style builder: the page (FrameArt), the editor and the template previews all draw words with frameTextStyle / frameTextBoxStyle / textBlocksOf',
  /style=\{frameTextBoxStyle\(el\.textStyle, pxPerMm\)\}/.test(CANVAS) && /className=\{`\$\{FRAME_TEXT_CLASS\} select-none pointer-events-none`\} style=\{frameTextStyle\(el, pxPerMm, pageNumber\)\}/.test(CANVAS) &&
  /style=\{frameTextStyle\(el, pxPerMm\)\}/.test(EDITOR) && /className=\{`\$\{FRAME_TEXT_CLASS\} /.test(EDITOR) && /frameTextStyle\(el, pxPerMm, pageNumber\)/.test(PREVIEW) &&
  /textBlocksOf\(shownTextOf\(el, pageNumber\)\)/.test(PREVIEW) && !/<textarea/.test(CANVAS));
check('5.13 the stylesheet draws each later paragraph\'s empty line and its gap (and while typing after everything was deleted)',
  /\.bs-frame-text > div \+ div,\n\.bs-frame-text\[data-lead-inline\] > div \{\n\s*margin-top: var\(--bs-para-gap, 0px\);/.test(CSS) && /\.bs-frame-text > div \+ div::before,\n\.bs-frame-text\[data-lead-inline\] > div::before \{\n\s*content: "\\A";/.test(CSS));
check('5.14 the editor: typing goes back to the frame without an undo step each time, one undo step when the typing ends (onGestureEnd), Escape/away ends it',
  /onUpdateElement\(\n\s*ownerPageId,\n\s*el\.id,[\s\S]{0,500}: \{ text: next \},\n\s*false\n\s*\)/.test(CANVAS) && /onGestureEnd\?: \(\) => void;/.test(CANVAS) && /onGestureEnd=\{onGestureEnd\}/.test(CANVAS) &&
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
  /activeTool === 'type' &&\n\s*canDesign &&\n\s*TEXT_EDIT_TYPES\.has\(el\.type\)/.test(CANVAS) && /onMouseDown=\{\(e\) => pressFrame\(e, page, dim, el, ownerPageId, dxMm\)\}/.test(CANVAS) &&
  /caretPoint=\{caretPointFor\(el\.id\)\}/.test(CANVAS) && /caretPositionFromPoint|caretRangeFromPoint/.test(EDITOR));
check('6.3 Arrange in the Object menu (with the keys shown), off for a Content editor with the reason',
  /\.\.\.ARRANGE_ITEMS\.map\(\(a\) => \(\{\n\s*label: a\.label,\n\s*shortcut: a\.shortcut,\n\s*disabled: !canDesign \|\| selectedCount === 0,\n\s*action: \(\) => onArrange\(a\.action\),/.test(BAR) &&
  /\.\.\.\(canDesign \? \[\] : \[\{ label: LAYER_ORDER_REASON, note: true \}\]\)/.test(BAR) &&
  L.ARRANGE_ITEMS.map(function (a) { return a.label + ' ' + a.shortcut; }).join('|') === 'Bring to Front Shift+Ctrl+]|Bring Forward Ctrl+]|Send Backward Ctrl+[|Send to Back Shift+Ctrl+[');
check('6.4 the right-click menu: Arrange and duplicate, delete, lock or unlock, hide, group or ungroup; off for a Content editor with the reason',
  ['duplicate', 'delete', "'unlock' : 'lock'", 'hide', 'group', 'ungroup'].every(function (a) { return MENU.indexOf(a) !== -1; }) && /\.\.\.ARRANGE_ITEMS\.map\(\(a\) => \(\{ action: a\.action, label: a\.label, shortcut: a\.shortcut, disabled: !canDesign \}\)\)/.test(MENU) &&
  /\{!canDesign && \(\n\s*<p[^>]*>\n\s*\{FRAME_MENU_DESIGN_REASON\}/.test(MENU) && /onContextMenu=\{\(e\) => openFrameMenu\(e, page, el, ownerPageId\)\}/.test(CANVAS) &&
  /onFrameContextMenu=\{setFrameMenu\}/.test(APPX) && /onAction=\{\(action\) => handleFrameMenu\(action, page\.id, ids\)\}/.test(APPX) &&
  /removeEventListener\('mousedown', away, true\)/.test(MENU) && /removeEventListener\('keydown', key, true\)/.test(MENU));
check('6.5 the keys: one listener of its own, never while typing, Cmd+[ and ] kept from the browser\'s Back and Forward (everywhere: section 7)',
  /const onArrangeKey = \(e: KeyboardEvent\) => \{\n\s*handleArrangeKey\(e, \(action\) => arrangeRef\.current\(action\)\);/.test(APPX) &&
  /window\.addEventListener\('keydown', onArrangeKey\)/.test(APPX) && /window\.removeEventListener\('keydown', onArrangeKey\)/.test(APPX));
check('6.6 the Layers panel: a Designer drags a row (top = front) with a clear drop line; a Content editor cannot, and is told why',
  /draggable=\{canDesign && editingLayerId !== el\.id\}/.test(LEFT) && /setData\('application\/x-bookstudio-layer', el\.id\)/.test(LEFT) &&
  /onMoveLayer\(activePage\.id, id, el\.id, place\)/.test(LEFT) && /\{dropHere && \(/.test(LEFT) && /Layer order is part of the design: a Designer changes it\./.test(LEFT) &&
  /onMoveLayer=\{handleMoveLayer\}/.test(APPX));
check('6.7 every reorder is one undo step (commitProjectUpdate with history), and none when nothing moves',
  /commitProjectUpdate\(\(proj\) => mapPage\(proj, pageId, \(p\) => \(\{ \.\.\.p, elements: reorder\(p\.elements\) \|\| p\.elements \}\)\)\);/.test(APPX));
var small = [CANVAS, EDITOR, MENU, LEFT, BAR].join('\n').match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/g) || [];
check('6.8 nothing under 11 px; no bare "ET" in what the new parts say', small.length === 0 && !/[^A-Za-z]ET[^A-Za-z0-9]/.test((MENU + EDITOR + FTS + src('engines/layerOrder.ts')).replace(/ETB2B/g, '')), small);

/* ---------- 7 the QA fixes (30 Nov 2026) ---------- */
/* one bundle, so the measure set here is the one frameText and the master engine use */
function loadEntry(contents) {
  var file = path.join(APP, 'src', 'qa-entry.ts');
  var out = esbuild.buildSync({ stdin: { contents: contents, resolveDir: path.join(APP, 'src'), sourcefile: 'qa-entry.ts', loader: 'ts' }, bundle: true, write: false, format: 'cjs',
    platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/server', 'lucide-react'] });
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports;
}
var Q = loadEntry([
  "export { frameTextStyle, frameTextBoxStyle } from './engines/frameText';",
  "export { drawnTextFill, layoutTextLines, measureTextOverflow, textBoxOf } from './engines/textEngine';",
  "export { setMeasure, PT_TO_MM } from './engines/textMeasure';",
  "export { applyMasterToPage, syncMasterChangesAcrossBook } from './engines/masterPageEngine';",
  "export { createProjectFromBookTemplate } from './data/sampleProject';",
  "export * from './engines/layerOrder';",
  "export { shortcutLabel, isMacKeyboard } from './engines/keyLabels';",
  "export { ZOOM_SHORTCUTS, zoomCommandOf } from './engines/zoom';"
].join('\n'));
/* a monospace measure: every character 0.5 em, so what fits is known exactly */
Q.setMeasure(function (text, font) { return Array.from(text).length * 0.5 * font.sizePt * Q.PT_TO_MM + (font.letterSpacingEm || 0) * font.sizePt * Q.PT_TO_MM * Array.from(text).length; });
function tf(id, w, h, text, st, extra) {
  return el(id, 'text', 10, 10, w, h, 1, Object.assign({ textRole: 'body', text: text, textStyle: Object.assign({}, style, { fontFamily: 'Mono', textAlign: 'left' }, st || {}) }, extra || {}));
}
function many(n, from) { var out = []; for (var i = 0; i < n; i++) out.push('w' + ((from || 0) + i)); return out.join(' '); }
var big = tf('big', 100, 40, many(400) + '\n\n' + many(80, 400), { columns: 2, verticalAlign: 'middle' });
var small = tf('small', 100, 40, many(30), { columns: 2, verticalAlign: 'middle' });
var fillBig = Q.drawnTextFill(big), fillSmall = Q.drawnTextFill(small);
var bigBox = Q.textBoxOf(big.textStyle, big.widthMm, big.heightMm);
check('7.1 words that don\'t fit: the canvas lays them as the PDF does (the same decision as layoutTextLines), the block the frame\'s text height plus the fit\'s own tolerance',
  fillBig.overflow === true && Q.layoutTextLines(big).overflow === true && Math.abs(fillBig.blockHeightMm - (bigBox.heightMm + Math.max(0.05, bigBox.lineHeightMm * 0.04))) < 1e-9 &&
  fillSmall.overflow === false && Q.layoutTextLines(small).overflow === false, { fillBig: fillBig, fillSmall: fillSmall });
(function () {
  /* the same decision as the PDF's for many frames: columns, alignment, inset, paragraph gaps, sizes, page numbers */
  var bad = [], seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var k = 0; k < 300; k++) {
    var cols = 1 + Math.floor(rnd() * 3), n = Math.floor(rnd() * 260), paras = [];
    for (var p = 0, at = 0; at < n; p++) { var len = 1 + Math.floor(rnd() * 60); paras.push(many(Math.min(len, n - at), at)); at += len; }
    var e = tf('r' + k, 30 + rnd() * 150, 8 + rnd() * 90, paras.join(rnd() < 0.5 ? '\n\n' : '\n'), { columns: cols, columnGapMm: rnd() < 0.2 ? 0 : 2 + rnd() * 8, insetMm: rnd() * 5,
      paragraphSpacingMm: rnd() * 12, fontSizePt: 6 + rnd() * 10, lineHeight: 1 + rnd() * 0.8, verticalAlign: ['top', 'middle', 'bottom'][Math.floor(rnd() * 3)] }, rnd() < 0.1 ? { type: 'pageNumber', text: 'Page {{page}} ' + many(Math.floor(rnd() * 40)) } : {});
    var f = Q.drawnTextFill(e, 123), l = Q.layoutTextLines(e, { pageNumber: 123 });
    if (f.overflow !== l.overflow) bad.push(e.id);
  }
  check('7.2 …for 300 random frames (1–3 columns, any alignment, inset, paragraph gap, size and leading; page number frames) the canvas and the PDF decide alike', bad.length === 0, bad);
})();
(function () {
  /* the PDF's lines of an overflowing frame: from the top whatever the alignment, the columns filled in order */
  var ok2 = ['top', 'middle', 'bottom'].every(function (va) {
    var e = Object.assign({}, big, { textStyle: Object.assign({}, big.textStyle, { verticalAlign: va }) });
    var lines = Q.layoutTextLines(e).lines, words = [];
    lines.slice().sort(function (a, b) { return a.column - b.column || a.yMm - b.yMm; }).forEach(function (ln) { words.push.apply(words, ln.text.trim().split(/\s+/)); });
    var inOrder = words.every(function (w, i) { return w === 'w' + i; });
    return inOrder && Math.abs(lines[0].yMm - (e.textStyle.insetMm || 0)) < 1e-6 && lines.some(function (ln) { return ln.column === 1; });
  });
  check('7.3 the PDF prints an overflowing frame from its top whatever its alignment, column 2 straight on from column 1 (what the canvas now shows)', ok2);
})();
var sBig = Q.frameTextStyle(big, 2), sSmall = Q.frameTextStyle(small, 2);
check('7.4 the canvas (and the editor: one style) for words that don\'t fit: that height, the columns filled in order (column-fill auto), no orphan or widow rule, the column past the last never drawn (clip-path, half a gap out), glyphs whole above and below',
  sBig.height === (fillBig.blockHeightMm * 2) + 'px' && sBig.flexShrink === 0 && sBig.columnFill === 'auto' && sBig.orphans === 1 && sBig.widows === 1 &&
  sBig.clipPath === 'inset(-' + (big.textStyle.fontSizePt * Q.PT_TO_MM * 2) + 'px -' + (big.textStyle.columnGapMm / 2 * 2) + 'px)' && sBig.overflow === undefined &&
  sSmall.height === undefined && sSmall.columnFill === undefined && sSmall.clipPath === undefined && sSmall.columnCount === 2, { sBig: sBig, sSmall: sSmall });
check('7.5 …its box keeps the first line of a block taller than the frame (safe centre / safe end), as the PDF lays it; top as before',
  Q.frameTextBoxStyle({ verticalAlign: 'middle' }, 2).justifyContent === 'safe center' && Q.frameTextBoxStyle({ verticalAlign: 'bottom' }, 2).justifyContent === 'safe flex-end' &&
  Q.frameTextBoxStyle({ verticalAlign: 'top' }, 2).justifyContent === 'flex-start' && Q.frameTextStyle(tf('c', 100, 40, 'x', { columns: 2.6 }), 2).columnCount === 3 &&
  /CSS\.supports\('justify-content', 'safe center'\) \? 'safe ' : ''/.test(FTS));
check('7.6 one style everywhere: the page, the template previews and the turning leaf give it the page number; previews and the leaf draw again when the font arrives',
  /style=\{frameTextStyle\(el, pxPerMm, pageNumber\)\}/.test(CANVAS) && /frameTextStyle\(el, pxPerMm, pageNumber\)/.test(PREVIEW) && /style=\{frameTextStyle\(el, pxPerMm\)\}/.test(EDITOR) &&
  /export const PagePreview = React\.memo\(function PagePreview\([\s\S]{0,400}useFontsVersion\(\);/.test(PREVIEW) && /export const CleanPage = React\.memo\(function CleanPage\([\s\S]{0,500}useFontsVersion\(\);/.test(CANVAS));
check('7.7 typing never scrolls the canvas to words not drawn (held while a key types or moves the caret, and while an edit lands); the caret in the words drawn is followed; Cmd/Ctrl keys and the wheel let go',
  /const caretDrawn = \(\): boolean =>/.test(EDITOR) && /if \(caretDrawn\(\)\) \{\n\s*letGo\(\);/.test(EDITOR) && /if \(e\.metaKey \|\| e\.ctrlKey\) letGo\(\);\n\s*else hold\(\);/.test(EDITOR) &&
  /for \(const t of \['beforeinput', 'paste', 'cut', 'drop'\]\) root\.addEventListener\(t, hold, true\);/.test(EDITOR) && /n\.addEventListener\('scroll', keep, \{ passive: true \}\);/.test(EDITOR) &&
  /n\.addEventListener\('wheel', letGo, \{ passive: true \}\);/.test(EDITOR) && /n\.removeEventListener\('scroll', keep\);/.test(EDITOR) && /root\.removeEventListener\('input', settle\);/.test(EDITOR));

/* keys while typing */
var keyOf = function (key, code, mods) { return Object.assign({ key: key, code: code, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }, mods || {}); };
check('7.8 the editor lets the zoom keys reach the canvas zoom (default prevented, not stopped) and stops Cmd/Ctrl+[ ] (prevented and stopped: no Arrange, no Back/Forward)',
  /if \(zoomCommandOf\(e\)\) \{\n\s*e\.preventDefault\(\);\n\s*return;\n\s*\}/.test(EDITOR) && /if \(arrangeShortcutOf\(e\)\) \{\n\s*e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);\n\s*return;\n\s*\}/.test(EDITOR) &&
  EDITOR.indexOf('if (zoomCommandOf(e))') < EDITOR.indexOf('// nothing else reaches the editor\'s shortcuts') && ['=', '-', '0', '1'].every(function (k) { return !!Q.zoomCommandOf(keyOf(k, '', { metaKey: true })); }));
(function () {
  function press(e, tag, editable) {
    var log = { prevented: false, arranged: null };
    var ev = Object.assign({}, e, { target: tag ? { tagName: tag, isContentEditable: !!editable } : null, preventDefault: function () { log.prevented = true; } });
    var was = Q.handleArrangeKey(ev, function (a) { log.arranged = a; });
    log.was = was;
    return log;
  }
  var inInput = press(keyOf('[', 'BracketLeft', { metaKey: true }), 'INPUT'), inArea = press(keyOf(']', 'BracketRight', { ctrlKey: true, shiftKey: true }), 'TEXTAREA'),
    inWords = press(keyOf(']', 'BracketRight', { metaKey: true }), 'DIV', true), onPage = press(keyOf('}', 'BracketRight', { metaKey: true, shiftKey: true }), 'DIV'),
    other = press(keyOf('s', 'KeyS', { metaKey: true }), 'INPUT'), alt = press(keyOf('[', 'BracketLeft', { metaKey: true, altKey: true }), 'DIV');
  check('7.9 Cmd/Ctrl+[ ] in a Properties box, a text area or the words: Back/Forward prevented and nothing else; elsewhere they arrange; other keys untouched',
    inInput.prevented && inInput.arranged === null && inArea.prevented && inArea.arranged === null && inWords.prevented && inWords.arranged === null &&
    onPage.prevented && onPage.arranged === 'front' && !other.prevented && other.was === false && !alt.prevented && alt.arranged === null,
    { inInput: inInput, inArea: inArea, inWords: inWords, onPage: onPage, other: other, alt: alt });
})();

/* re-applying a master keeps the page's stacking (Legacy Monograph, page 17, master "A — Essay page") */
(function () {
  var book = Q.createProjectFromBookTemplate('tpl_premium_legacy_monograph');
  var page = book.pages[16], master = book.masterPages.filter(function (m) { return m.id === page.masterPageId; })[0];
  var short = function (id) { return id.replace(/^tpl_premium_legacy_monograph_p17_/, '').replace(/^el_.*_m_tpl_premium_legacy_monograph_m_essay_(\w+)_\d+$/, 'new:$1'); };
  function orderOf(pg) { return Q.stackOf(pg.elements).map(function (e) { return short(e.id); }).join(','); }
  function tidyZ(pg) { var z = pg.elements.map(function (e) { return e.zIndex; }).sort(function (a, b) { return a - b; }); return z.every(function (v, i) { return v === i + 1; }); }
  function arranged(pg, id, action) { return Object.assign({}, pg, { elements: Q.arrangeFrames(pg.elements, [id], action) }); }
  var heading = page.elements.filter(function (e) { return /p17_heading$/.test(e.id); })[0].id;
  [['as the template has them (some marked changed on the page)', page], ['all still following their master', Object.assign({}, page, { elements: page.elements.map(function (e) { return Object.assign({}, e, { overriddenFromMaster: false }); }) })]].forEach(function (c, ci) {
    var front = arranged(c[1], heading, 'front');
    var re = Q.applyMasterToPage(front, master, false, { masters: book.masterPages });
    var twice = Q.applyMasterToPage(re, master, false, { masters: book.masterPages });
    check('7.10.' + (ci + 1) + ' Bring to Front on the heading, then Masters › A — Essay page › Apply to Current Page (' + c[0] + '): the order stays, layers 1..N, no ties; again changes nothing',
      orderOf(front) === 'stand,body,tline,tstart,tend,tseg,rh,folio,heading' && orderOf(re) === orderOf(front) && tidyZ(re) && JSON.stringify(twice) === JSON.stringify(re),
      { front: orderOf(front), reapplied: orderOf(re), z: re.elements.map(function (e) { return short(e.id) + e.zIndex; }) });
  });
  var back = arranged(page, page.elements.filter(function (e) { return /p17_folio$/.test(e.id); })[0].id, 'back');
  var edited = Object.assign({}, master, { backgroundColor: '#EEEEEE', elements: master.elements.map(function (m) { return Object.assign({}, m, { zIndex: 10 - m.zIndex }); }) });
  var bookBack = Object.assign({}, book, { pages: book.pages.map(function (p, i) { return i === 16 ? back : p; }) });
  var synced = Q.syncMasterChangesAcrossBook(bookBack, edited).pages[16];
  check('7.11 editing the master (even its own layer order) keeps the page\'s stacking for the frames on it; layers 1..N', orderOf(synced) === orderOf(back) && tidyZ(synced) && synced.backgroundColor === '#EEEEEE',
    { page: orderOf(back), synced: orderOf(synced) });
  /* a master frame the page lacks comes back where the master has it: just in front of the master frame below it */
  var noStand = Object.assign({}, arranged(page, heading, 'front'));
  noStand.elements = noStand.elements.filter(function (e) { return !/p17_tstart$/.test(e.id); });
  var back2 = Q.applyMasterToPage(noStand, master, false, { masters: book.masterPages });
  check('7.12 a master frame new to the page goes where the master has it (just in front of the master frame below it, tline); the rest keep their order; 1..N',
    orderOf(back2) === 'stand,body,tline,new:tstart,tend,tseg,rh,folio,heading' && tidyZ(back2), orderOf(back2));
  var opener = book.masterPages.filter(function (m) { return /m_opener$/.test(m.id); })[0];
  var grouped = Object.assign({}, page, { elements: page.elements.map(function (e) { return /p17_heading$/.test(e.id) ? Object.assign({}, e, { groupId: 'gq' }) : e; })
    .concat([el('own1', 'shape', 20, 20, 10, 10, 10, { groupId: 'gq', shape: { shapeKind: 'rect', fill: '#000', stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } })]) });
  var moved = Q.applyMasterToPage(grouped, opener, false, { masters: book.masterPages });
  var sizes = {};
  moved.elements.forEach(function (e) { if (e.groupId) sizes[e.groupId] = (sizes[e.groupId] || 0) + 1; });
  check('7.12b a page changing master: a frame whose group partner went is no longer a group (never a group of one)',
    Object.keys(sizes).every(function (k) { return sizes[k] > 1; }) && moved.elements.some(function (e) { return e.id === 'own1' && !e.groupId; }), sizes);
  var switched = Q.applyMasterToPage(arranged(page, heading, 'front'), opener, false, { masters: book.masterPages });
  var all = Q.applyMasterToPage(page, master, true);
  check('7.13 a page changing master, and a fresh copy of a master: layers 1..N, never two frames on one layer', tidyZ(switched) && tidyZ(all) && switched.elements.length > 0,
    { switched: switched.elements.map(function (e) { return e.zIndex; }), all: all.elements.map(function (e) { return e.zIndex; }) });
})();

/* groups: never a group of one */
(function () {
  var g = [el('a', 'shape', 0, 0, 1, 1, 1, { groupId: 'g' }), el('b', 'shape', 0, 0, 1, 1, 2, { groupId: 'g' }), el('c', 'shape', 0, 0, 1, 1, 3, { groupId: 'h' }), el('d', 'shape', 0, 0, 1, 1, 4, { groupId: 'h' }), el('e', 'shape', 0, 0, 1, 1, 5)];
  var gid = function (els) { return els.map(function (x) { return x.id + ':' + (x.groupId || '-'); }).join(' '); };
  check('7.14 Ungroup with one member chosen ungroups its whole group (its partner too); nothing to ungroup is no change (no undo step)',
    gid(Q.ungroupFrames(g, ['a'])) === 'a:- b:- c:h d:h e:-' && gid(Q.ungroupFrames(g, ['b', 'c'])) === 'a:- b:- c:- d:- e:-' && Q.ungroupFrames(g, ['e']) === null && !('groupId' in Q.ungroupFrames(g, ['a'])[1]));
  check('7.15 Group: a new group of the chosen frames; a group it leaves with one frame is no group; fewer than two frames is no change',
    gid(Q.groupFrames(g, ['b', 'c', 'd'], 'n')) === 'a:- b:n c:n d:n e:-' && gid(Q.groupFrames(g, ['b', 'e'], 'n')) === 'a:- b:n c:h d:h e:n' && Q.groupFrames(g, ['e'], 'n') === null);
  check('7.16 after a delete (or anything) no group of one is left; nothing to tidy keeps the same frames',
    gid(Q.tidyGroups(g.filter(function (x) { return x.id !== 'a'; }))) === 'b:- c:h d:h e:-' && Q.tidyGroups(g) === g && Q.withoutLoneGroups(g) === null);
  var n = 0;
  var copies = Q.regroupCopies([Object.assign({}, g[0], { id: 'a2' }), Object.assign({}, g[1], { id: 'b2' }), Object.assign({}, g[2], { id: 'c2' }), Object.assign({}, g[4], { id: 'e2' })], function () { return 'new' + (++n); });
  check('7.17 copies (Duplicate, Paste): a copied group is a new group of its own; a copy of one member alone is not grouped', gid(copies) === 'a2:new1 b2:new1 c2:- e2:-', gid(copies));
  check('7.18 the editor uses them: Ungroup and Group (no undo step when nothing changes), Delete, Duplicate and Paste',
    /const handleUngroupSelected = \(\) => \{\n\s*if \(!ungroupFrames\(activePage\.elements, selectedElementIds\)\) return;/.test(APPX) && /elements: ungroupFrames\(p\.elements, selectedElementIds\) \|\| p\.elements/.test(APPX) &&
    /const handleGroupSelected = \(\) => \{\n\s*if \(!groupFrames\(activePage\.elements, selectedElementIds, 'grp'\)\) return;/.test(APPX) && /elements: groupFrames\(p\.elements, selectedElementIds, gid\) \|\| p\.elements/.test(APPX) &&
    /elements: tidyGroups\(p\.elements\.filter\(\(el\) => !idSet\.has\(el\.id\)\)\)/.test(APPX) && (APPX.match(/regroupCopies\(/g) || []).length === 2);
})();

var LEFTX = src('components/LeftSidebar.tsx');
check('7.18b the Layers panel marks a frame "· grp" only in a group of two or more (a book saved with a group of one shows it as not grouped)',
  /\{el\.groupId && \(groupSizes\.get\(el\.groupId\) \|\| 0\) > 1 && \(\n\s*<span className="text-\[11px\] text-\[#C6A26B\] ml-1">· grp<\/span>/.test(LEFTX) &&
  /for \(const el of activePage\.elements\) if \(el\.groupId\) sizes\.set\(el\.groupId, \(sizes\.get\(el\.groupId\) \|\| 0\) \+ 1\);/.test(LEFTX));

/* the menus' keys, the platform's way */
check('7.19 the keys on a Mac: ⌘ ⇧ ⌥ in Apple\'s order (⌃⌥⇧⌘), Delete ⌫; elsewhere as written',
  Q.ARRANGE_ITEMS.map(function (a) { return Q.shortcutLabel(a.shortcut, true); }).join(' ') === '⇧⌘] ⌘] ⌘[ ⇧⌘[' &&
  ['in', 'out', 'fit-page', 'fit-spread', 'actual'].map(function (k) { return Q.shortcutLabel(Q.ZOOM_SHORTCUTS[k], true); }).join(' ') === '⌘= ⌘− ⌘0 ⌥⌘0 ⌘1' &&
  Q.shortcutLabel('Ctrl+Shift+Z', true) === '⇧⌘Z' && Q.shortcutLabel('Del', true) === '⌫' && Q.shortcutLabel('W', true) === 'W' && Q.shortcutLabel('Ctrl++', true) === '⌘+' &&
  Q.ARRANGE_ITEMS.map(function (a) { return Q.shortcutLabel(a.shortcut, false); }).join(' ') === 'Shift+Ctrl+] Ctrl+] Ctrl+[ Shift+Ctrl+[' && Q.shortcutLabel('Ctrl+Alt+0', false) === 'Ctrl+Alt+0' &&
  Q.shortcutLabel('Del', false) === 'Del' && Q.shortcutLabel('Hyper+X', true) === 'Hyper+X');
check('7.20 …which keyboard: a Mac or an iPad by its platform; Windows, Linux, ChromeOS and no browser not',
  Q.isMacKeyboard({ platform: 'MacIntel' }) && Q.isMacKeyboard({ userAgentData: { platform: 'macOS' } }) && Q.isMacKeyboard({ platform: 'iPad' }) &&
  !Q.isMacKeyboard({ platform: 'Win32' }) && !Q.isMacKeyboard({ userAgentData: { platform: 'Windows' }, platform: 'MacIntel' }) && !Q.isMacKeyboard({ platform: 'Linux x86_64' }) && !Q.isMacKeyboard(null));
var BAR = src('components/InDesignControlBar.tsx');
check('7.21 one helper for every menu\'s keys: the menu bar (File, Edit, Object, View…), the frame menu and the Undo, Redo and Save tooltips',
  /\{shortcutLabel\(item\.shortcut\)\}/.test(BAR) && /\{shortcutLabel\(row\.shortcut\)\}/.test(MENU) && /title=\{`Undo \(\$\{shortcutLabel\('Ctrl\+Z'\)\}\)`\}/.test(BAR) &&
  /title=\{`Redo \(\$\{shortcutLabel\('Ctrl\+Shift\+Z'\)\}\)`\}/.test(BAR) && /save the book \(\$\{shortcutLabel\('Ctrl\+S'\)\}\)/.test(BAR) && !/>\{item\.shortcut\}<|\{row\.shortcut\}<\/span>/.test(BAR + MENU));

/* the frame menu from a handle; captions within their page */
var overlay = CANVAS.slice(CANVAS.indexOf('data-selection-overlay'), CANVAS.indexOf('data-selection-overlay') + 4000);
check('7.22 a right-click on a resize or rotate handle opens the frame\'s menu (a thin rule\'s handles cover its middle); the handles still resize only with the main button',
  (overlay.match(/onContextMenu=\{\(e\) => openFrameMenu\(e, page, el, ownerPageId\)\}/g) || []).length === 2 && /onMouseDown=\{\(e\) => startResize\(e, page, el, h, ownerPageId, dxMm\)\}\n\s*onContextMenu=\{\(e\) => openFrameMenu\(e, page, el, ownerPageId\)\}/.test(overlay) &&
  /if \(el\.locked \|\| !canDesign \|\| isPanActive \|\| e\.button !== 0\) return;/.test(CANVAS));
var caption = CANVAS.slice(CANVAS.indexOf('data-page-caption'), CANVAS.indexOf('data-page-caption') + 700);
check('7.23 the page captions: within their own page\'s width, no wrapping, each part shortened with an ellipsis; the page number and name first, the size gives way',
  /className="absolute left-0 right-0 px-1\.5 flex items-center gap-3 overflow-hidden whitespace-nowrap text-\[11px\][^"]*"\n\s*style=\{\{ bottom: -24 - shownBleedPx \}\}\n\s*data-page-caption=""/.test(CANVAS) &&
  /<span className="min-w-0 truncate">\n\s*\{asCover\?\.slot \? COVER_SLOT_LABEL\[asCover\.slot\] : `Page \$\{pageNumber\} · \$\{page\.label\}`\}/.test(caption) && /<span className="ml-auto min-w-0 truncate font-mono-tabular" style=\{\{ flexShrink: 100 \}\}>/.test(caption) && !/justify-between/.test(caption));
check('7.24 nothing under 11 px and no bare "ET" in the new parts', !/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/.test(caption + overlay) &&
  !/[^A-Za-z]ET[^A-Za-z0-9]/.test((src('engines/keyLabels.ts') + EDITOR + FTS).replace(/ETB2B/g, '')));

/* ---------- a photo picked with no frame selected (small fixes, 4 Dec 2026; QA 30 Nov: it landed at the top margin, over the text) ---------- */
(function placePhoto() {
  var PP = load('engines/placePhoto.ts');
  var dims = { widthMm: 210, heightMm: 270, bleedMm: 3, margins: { top: 20, bottom: 25, inner: 22, outer: 15 } };
  function tf(id, x, y, w, h, extra) { return Object.assign({ id: id, name: id, type: 'text', xMm: x, yMm: y, widthMm: w, heightMm: h, hidden: false, locked: false, text: 'words' }, extra || {}); }
  function img(id, x, y, w, h, src, extra) { return Object.assign({ id: id, name: id, type: 'image', xMm: x, yMm: y, widthMm: w, heightMm: h, hidden: false, locked: false, image: { src: src } }, extra || {}); }
  var page = { id: 'p', elements: [img('full', 0, 0, 210, 270, ''), img('b', 100, 150, 60, 40, ''), img('a', 20, 150, 60, 40, ''), img('top', 20, 30, 60, 40, '/x.jpg'), img('locked', 20, 10, 30, 10, '', { locked: true })] };
  var e = PP.emptyPhotoFrame(page);
  check('8.1 the page\'s first empty photo frame, top to bottom then left to right; never a locked or hidden one, never one with a photo',
    e && e.id === 'full' && PP.emptyPhotoFrame({ elements: page.elements.slice(1) }).id === 'a' && PP.emptyPhotoFrame({ elements: [img('h', 0, 0, 5, 5, '', { hidden: true }), img('l', 0, 0, 5, 5, '', { locked: true })] }) === null, e && e.id);
  /* a right-hand page (index 0) with text across the top half: the photo goes below it, inside the margins, the photo's shape */
  var textTop = { id: 't', elements: [tf('body', 22, 20, 173, 110), { id: 'bg', type: 'shape', xMm: 0, yMm: 0, widthMm: 210, heightMm: 270, hidden: false }] };
  var s1 = PP.freeSpotForPhoto(textTop, dims, 0, 3 / 2);
  check('8.2 a new frame goes where the page has least under it (below the text, not at the top margin over it), inside the margins, the photo\'s shape; a full-page background does not count',
    s1.yMm >= 130 && s1.xMm >= 22 && s1.xMm + s1.widthMm <= 210 - 15 + 0.05 && s1.yMm + s1.heightMm <= 270 - 25 + 0.05 && Math.abs(s1.widthMm / s1.heightMm - 1.5) < 0.02 && s1.widthMm === 110, s1);
  var empty = { id: 'e', elements: [] };
  var r0 = PP.freeSpotForPhoto(empty, dims, 0, 4 / 3), l1 = PP.freeSpotForPhoto(empty, dims, 1, 4 / 3);
  check('8.3 an empty page: at the top, on the outer edge (a right-hand page: right; a left-hand page: left)', r0.yMm === 20 && Math.abs(r0.xMm + r0.widthMm - (210 - 15)) < 0.1 && l1.yMm === 20 && l1.xMm === 15, { r0: r0, l1: l1 });
  var tall = PP.freeSpotForPhoto(empty, dims, 0, 1 / 4), bad = PP.freeSpotForPhoto(empty, dims, 0, 0);
  check('8.4 a tall photo is kept to 70% of the text area\'s height; an unknown shape is 110 × 82 mm', Math.abs(tall.heightMm - 0.7 * 225) < 0.1 && Math.abs(tall.widthMm - tall.heightMm / 4) < 0.1 &&
    bad.widthMm === 110 && Math.abs(bad.heightMm - 82) < 0.1, { tall: tall, bad: bad });
  /* a page full of text but for a strip at the foot: a smaller frame fits there, clear of the text */
  var strip = { id: 's', elements: [tf('col', 22, 20, 173, 170)] };
  var s5 = PP.freeSpotForPhoto(strip, dims, 0, 3 / 2);
  check('8.4b no clear place at 110 mm: a smaller frame (80, then 60 mm wide) where it covers nothing', s5.yMm >= 190 && s5.widthMm < 110 && s5.yMm + s5.heightMm <= 245.05, s5);
  check('8.5 the app: picked with no frame selected, into the first empty photo frame (said so), else a Designer\'s new frame at the free spot, selected; a Content editor is asked to select a frame',
    /const empty = emptyPhotoFrame\(activePage\);/.test(APPX) && /The photo went into the empty photo frame/.test(APPX) &&
    /const spot = freeSpotForPhoto\(activePage, dim, Math\.max\(0, at\)/.test(APPX) && /const id = handleDropImageOnPage\(activePage\.id, asset, spot\.xMm, spot\.yMm, undefined, spot\);\n\s*if \(id\) setSelectedElementIds\(\[id\]\);/.test(APPX) &&
    !/dim\.margins\.outer, dim\.margins\.top \+ 14/.test(APPX));
})();

process.stdout.write('books-frames: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
