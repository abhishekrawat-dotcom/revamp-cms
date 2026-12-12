// node functions/lib/editor-design-presets.test.js — the site editor's Design panel: a colour palette, a font pair
// and a button shape picked by clicking pictures (the owner, 12 Dec 2026: "not easy for a no-code user… no options
// to add section, design").
//   1 the palettes: 8 to 10 offered with the site's own first, light ones and dark ones; in every one the body text
//     reads on the page background and on its panels (4.5:1), the quiet text too, the brand colour stands out on
//     the ground (3:1) and a button in it has words that read (4.5:1). A site's own colours that do not read are
//     put right; the event portal's brand colour makes one more when the code is given one
//   2 the font pairs: 6 to 8, each of two fonts the editor's pickers already offer; the site's own pair first
//   3 the shapes: 3 or 4, each a value the Fine-tune row "Corner roundness" names
//   4 the panel: "Design", its line, the pictures first, every exact setting under one closed "Fine-tune"
//   5 the editor applies a choice as one step through the existing settings, and offers only what the page supports
//   6 ES5
// No network, no AI, no browser.
'use strict';
const fs = require('fs');
const path = require('path');

var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var P = require(path.join(ROOT, 'editor-design-presets.js'));
var T = require(path.join(ROOT, 'templates', '_shared', 'rv-theme.js'));
var PRESETS = read('editor-design-presets.js');
var SRC = read('editor-template-ui.js');
var CANVAS = read('editor-canvas.js');
var PAGE = read('custom_editor.html');
var passed = 0, failed = 0;
function show(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail !== undefined ? ' — ' + show(detail) : ''));
}
function body(name, src) {
  var i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  var open = src.indexOf('{', src.indexOf(')', i)), depth = 0;
  for (var k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}' && --depth === 0) return src.slice(i, k + 1);
  }
  return '';
}

/* ======================= 1 the palettes ======================= */
(function () {
  var own = { mode: 'light', theme: '#0b5cab', accent: '#f08a24', bg: '#efeded', surface: '#e4e1e1', text: '#102820', muted: '#4c5a55' };
  var list = P.palettes({ own: own });
  check('1 8 to 10 palettes are offered', list.length >= 8 && list.length <= 10, list.length);
  check('1 the site\'s own colours are the first, as designed', list[0].id === 'own' && list[0].theme === own.theme && list[0].bg === own.bg && list[0].text === own.text && list[0].surface === own.surface, list[0]);
  check('1 light ones and dark ones', list.filter(function (p) { return p.mode === 'light'; }).length >= 3 && list.filter(function (p) { return p.mode === 'dark'; }).length >= 3);
  check('1 each has a name and an id of its own', list.every(function (p) { return p.id && p.label; }) && new Set(list.map(function (p) { return p.id; })).size === list.length);
  check('1 the least contrast for text is 4.5', P.MIN_TEXT === 4.5);
  list.forEach(function (p) {
    var hexes = [p.theme, p.accent, p.bg, p.surface, p.text, p.muted];
    check('1 ' + p.id + ': every colour is #rrggbb', hexes.every(function (h) { return /^#[0-9a-f]{6}$/.test(h); }), hexes);
    check('1 ' + p.id + ': body text reads on the page background (4.5:1)', T.contrast(p.text, p.bg) >= 4.5, T.contrast(p.text, p.bg));
    check('1 ' + p.id + ': … and on its panels', T.contrast(p.text, p.surface) >= 4.5, T.contrast(p.text, p.surface));
    check('1 ' + p.id + ': the quiet text reads on both', T.contrast(p.muted, p.bg) >= 4.5 && T.contrast(p.muted, p.surface) >= 4.5, [T.contrast(p.muted, p.bg), T.contrast(p.muted, p.surface)]);
    check('1 ' + p.id + ': the brand colour stands out on the ground (3:1)', T.contrast(p.theme, p.bg) >= 3, T.contrast(p.theme, p.bg));
    var fill = T.fillFor(p.theme);
    check('1 ' + p.id + ': a button in the brand colour has words that read (4.5:1)', T.contrast(T.inkOn(fill), fill) >= 4.5, [fill, T.inkOn(fill)]);
    check('1 ' + p.id + ': the ground is light in a light palette and dark in a dark one', p.mode === 'dark' ? T.lum(p.bg) < 0.2 : T.lum(p.bg) > 0.5, [p.mode, p.bg]);
    /* what the page is given with the palette (rv-theme.js derivedVars): the brand colour as small text */
    var d = T.derivedVars({ theme: p.theme, accent: p.accent, bg: p.bg, surface: p.surface, muted: p.muted });
    check('1 ' + p.id + ': the brand colour as text reads on the ground and the panels', T.contrast(d['--rv-theme-ink'], p.bg) >= 4.5 && T.contrast(d['--rv-theme-ink'], p.surface) >= 4.5, d['--rv-theme-ink']);
  });
  /* the ready ones are written readable: nothing had to be moved */
  P.PALETTES.forEach(function (def) {
    var p = P.palette(def);
    check('1 ' + def.id + ' is used as written', p.theme === def.theme && p.bg === def.bg && p.text === def.text, [def, p]);
    check('1 ' + def.id + ': its text is far past the least (7:1)', T.contrast(def.text, def.bg) >= 7, T.contrast(def.text, def.bg));
  });
  var faint = P.palettes({ own: { mode: 'light', theme: '#f4d35e', bg: '#ffffff', text: '#9aa0a6' } })[0];
  check('1 a site\'s own colours that do not read are put right: text', T.contrast(faint.text, faint.bg) >= 4.5 && T.contrast(faint.text, faint.surface) >= 4.5, faint);
  check('1 … and a brand colour too pale for its ground', T.contrast(faint.theme, faint.bg) >= 3, faint.theme);
  var withPortal = P.palettes({ own: own, portal: { name: 'ETCIO', colour: '#0a7d4f' } });
  check('1 the event portal\'s brand colour makes a palette when the code is given one', withPortal[1].id === 'portal' && withPortal[1].theme === '#0a7d4f' && /ETCIO/.test(withPortal[1].label), withPortal[1]);
  check('1 … and none when it is not', !P.palettes({ own: own }).some(function (p) { return p.id === 'portal'; }));
  check('1 a site whose own colours are a ready palette is offered it once', P.palettes({ own: { mode: 'light', theme: '#1d4ed8', bg: '#ffffff', text: '#14161b' } }).filter(function (p) { return p.theme === '#1d4ed8'; }).length === 1);
  check('1 only the page\'s own mode where asked', P.palettes({ mode: 'light', sameModeOnly: true }).every(function (p) { return p.mode === 'light'; }));
  check('1 no palette names the logos\' red square: the logos are pictures', !/et-business-verticals|data-rv-et-logo|data-rv-portal-logo/.test(PRESETS.replace(/\/\*[\s\S]*?\*\//g, '')));
})();

/* ======================= 2 the font pairs ======================= */
(function () {
  var kinds = (SRC.match(/var FONT_KINDS = \{([\s\S]*?)\};/) || [])[1] || '';
  var offered = (kinds.match(/'([^']+)':/g) || []).map(function (s) { return s.replace(/[':]/g, ''); });
  check('2 the editor\'s fonts are read', offered.length >= 10, offered);
  var pairs = P.fontPairs(null);
  check('2 6 to 8 pairs are offered', pairs.length >= 6 && pairs.length <= 8, pairs.length);
  check('2 every font of every pair is one the editor already offers', P.FONT_PAIRS.every(function (p) { return offered.indexOf(p.heading) !== -1 && offered.indexOf(p.body) !== -1; }),
    P.FONT_PAIRS.filter(function (p) { return offered.indexOf(p.heading) === -1 || offered.indexOf(p.body) === -1; }));
  check('2 no pair twice', new Set(P.FONT_PAIRS.map(function (p) { return p.heading + '|' + p.body; })).size === P.FONT_PAIRS.length);
  check('2 serif and sans-serif headings both', pairs.some(function (p) { return /Playfair|Fraunces|Lora|Merriweather|Noticia/.test(p.heading); }) && pairs.some(function (p) { return /Inter|Manrope|Poppins|Montserrat/.test(p.heading); }));
  var mine = P.fontPairs({ heading: 'Sora', body: 'Inter' });
  check('2 the site\'s own designed pair is first, and there are still at most 8', mine[0].id === 'own' && mine[0].heading === 'Sora' && mine.length <= 8, mine);
  check('2 … unless it is one of the ready ones', P.fontPairs({ heading: 'Montserrat', body: 'Inter' })[0].id === 'modern');
})();

/* ======================= 3 the shapes ======================= */
(function () {
  check('3 3 or 4 shapes', P.SHAPES.length >= 3 && P.SHAPES.length <= 4, P.SHAPES.length);
  check('3 Square, Soft, Round, Pill', P.SHAPES.map(function (s) { return s.label; }).join() === 'Square,Soft,Round,Pill');
  var select = (PAGE.match(/<select class="th-ctl" id="theme-radius"[\s\S]*?<\/select>/) || [''])[0];
  check('3 each is a value the Fine-tune row names, so that row shows the choice', P.SHAPES.every(function (s) { return select.indexOf('value="' + s.radius + '"') !== -1; }), select);
  var radii = P.SHAPES.map(function (s) { return parseInt(s.radius, 10); });
  check('3 from square to pill', radii.every(function (r, i) { return i === 0 || r > radii[i - 1]; }), radii);
})();

/* ======================= 4 the panel ======================= */
(function () {
  var panel = (PAGE.match(/<aside class="side-panel" id="panel-design"[\s\S]*?<\/aside>/) || [''])[0];
  check('4 the panel is "Design"', /<h3 id="panel-design-title">Design<\/h3>/.test(panel) && /aria-label="Close Design"/.test(panel));
  check('4 … with the line "Colours, fonts and shapes of the whole site"', /<span class="side-panel-sub">Colours, fonts and shapes of the whole site<\/span>/.test(panel));
  var themes = panel.indexOf('id="dp-themes"'), presets = panel.indexOf('id="dp-presets"'), fine = panel.indexOf('<details class="dp-fine" id="dp-fine">');
  check('4 the ready-made themes, then the choices by picture, then Fine-tune', themes !== -1 && presets > themes && fine > presets, [themes, presets, fine]);
  check('4 Fine-tune is closed until asked for', fine !== -1 && !/<details class="dp-fine" id="dp-fine"[^>]*\bopen\b/.test(panel) && /<summary><span class="dp-fine-t"><strong>Fine-tune<\/strong>/.test(panel));
  var inside = panel.slice(fine, panel.indexOf('</details>', fine));
  var before = panel.slice(0, fine);
  check('4 every exact setting is inside it', ['data-design-key="themeColor"', 'data-th-group="colors"', 'data-th-group="text"', 'data-design-key="headingFont"', 'data-th-group="headings"',
    'data-design-key="radius"', 'id="dp-edges-field"', 'data-th-group="spacing"', 'id="dp-motion-section"', 'data-design-key="reveals"', 'id="dp-hero-video"'].every(function (m) { return inside.indexOf(m) !== -1 && before.indexOf(m) === -1; }));
  check('4 nothing is after it', /<\/details>\s*<\/div>\s*<\/aside>$/.test(panel));
  check('4 the theme cards are pictures: a heading in the theme\'s font, lines, a button in its brand colour with its corners',
    /class="dp-theme-swatch"[^']*'[\s\S]{0,400}class="l1"[\s\S]{0,200}class="btn"[\s\S]{0,200}border-radius/.test(PAGE) && /\.dp-theme-list\{ display:grid;/.test(PAGE));
  check('4 a theme\'s card is marked only while the page shows its own colours', /var on = t\.id === info\.current && info\.exact !== false;/.test(PAGE) && /exact: exact/.test(body('themesInfo', SRC)));
  check('4 the presets are drawn with the panel', /syncThemes\(\);\s*syncPresets\(\);/.test(PAGE) && /RevampDesignPresets\.draw\(presetBox, window\.RevampTemplateUI\)/.test(PAGE) &&
    /<script src="editor-design-presets\.js"><\/script>[\s\S]*<script src="editor-template-ui\.js"><\/script>/.test(PAGE));
  check('4 the groups are Colours, Fonts, Buttons and corners', /'dp-palettes', 'Colours'/.test(PRESETS) && /'dp-fontpairs', 'Fonts'/.test(PRESETS) && /'dp-shapes', 'Buttons and corners'/.test(PRESETS));
  check('4 a font pair is shown in its own fonts', /aa\.style\.fontFamily = T\.stack\(p\.heading\)/.test(PRESETS) && /askFonts\(doc, info\.fontPairs\)/.test(PRESETS));
  check('4 every choice is a button that says its name and whether it is in use', /setAttribute\('aria-pressed', on \? 'true' : 'false'\)/.test(PRESETS) && /setAttribute\('aria-label', name \+ \(on \? ' \(in use\)' : ''\)\)/.test(PRESETS));
  check('4 a click is said with Undo, and the choice in use does nothing', /b\.classList\.contains\('on'\)\) return;/.test(PRESETS) && /if \(ok && ui\.offerUndo\) ui\.offerUndo\(said\);/.test(PRESETS) &&
    /'Colours changed across the whole site\.'/.test(PRESETS) && /'Fonts changed across the whole site\.'/.test(PRESETS));
  check('4 never the old product name, never a bare "ET"', !/Revamp CMS/.test(PRESETS) && !/[>'"\s]ET[\s'"<.,]/.test(PRESETS.replace(/\/\*[\s\S]*?\*\//g, '')));
})();

/* ======================= 5 applying a choice ======================= */
(function () {
  var api = SRC.slice(SRC.indexOf('window.RevampTemplateUI = {'));
  check('5 the editor offers and applies them, and waits while ETB2B AI is working', /designPresets: designPresets, applyPalette: whenPageFree\(applyPalette\), applyFontPair: whenPageFree\(applyFontPair\), applyShape: whenPageFree\(applyShape\)/.test(api));
  var dp = body('designPresets', SRC);
  check('5 only what the page supports is offered', /canvas\.design\.supports\('themeColor'\)/.test(dp) && /canvas\.design\.supports\('headingFont'\)/.test(dp) && /canvas\.design\.supports\('bodyFont'\)/.test(dp) && /canvas\.design\.supports\('radius'\)/.test(dp));
  check('5 … and what is not says why', /why\.palettes = unsupportedReason\('themeColor'\)/.test(dp) && /why\.fontPairs = unsupportedReason\('headingFont'\)/.test(dp) && /why\.shapes = unsupportedReason\('radius'\)/.test(dp));
  check('5 a design that is not AI-designed gets the brand colour only (its sections keep their own grounds)', /brandOnly: !info/.test(dp) && /canvas\.design\.set\('themeColor', p\.theme\)/.test(body('applyPalette', SRC)));
  var done = body('presetApplied', SRC);
  check('5 a choice is one step: the logos\' ink for the new ground, one commit, the panel drawn again', /syncEtLogos\(\);\s*commit\(\);\s*designChanged\(\);/.test(done));
  ['applyPalette', 'applyFontPair', 'applyShape'].forEach(function (fn) {
    var b = body(fn, SRC);
    check('5 ' + fn + ' ends in that one step and commits nowhere else', /return presetApplied\(\);\s*\}$/.test(b) && b.indexOf('commit()') === -1, b.slice(-80));
  });
  check('5 a font pair is the heading font and the text font, set as the pickers set them', /canvas\.design\.set\('headingFont', stackFor\(p\.heading\)\)/.test(body('applyFontPair', SRC)) && /canvas\.design\.set\('bodyFont', stackFor\(p\.body\)\)/.test(body('applyFontPair', SRC)));
  check('5 a shape is the corner setting', /canvas\.design\.set\('radius', s\.radius\)/.test(body('applyShape', SRC)));
  var pal = body('applyPalette', SRC);
  check('5 a palette on an AI-designed site: the sections\' fixed colours follow, the colours are set together, light or dark is marked',
    /themableSections\(info\);\s*canvas\.design\.setColours\(/.test(pal) && /setAttribute\('data-rv-mode', p\.mode === 'dark' \? 'dark' : 'light'\)/.test(pal));
  var set = CANVAS.slice(CANVAS.indexOf('setColours: function (c) {'), CANVAS.indexOf('isSet: function (key)'));
  check('5 setColours is the existing settings set together', /setters\.bgColor\(c\.bg\)/.test(set) && /setters\.textColor\(c\.text\)/.test(set) && /setters\.themeColor\(c\.theme\)/.test(set));
  check('5 … with the panels\' ground, the quiet text and the reading colours on an AI-designed site', /'--rv-surface', c\.surface/.test(set) && /'--rv-muted', c\.muted/.test(set) && /T\.derivedVars\(/.test(set));
  check('5 the light-or-dark mark is part of an Undo step by itself', /else if \(mode && mode !== \(was\.mode \|\| ''\)\) \{[\s\S]{0,400}snap\.mode = mode;/.test(CANVAS) &&
    /setBodyAttr\('data-rv-mode', snap\.mode \|\| was\.mode\);/.test(CANVAS) && /\(a\.mode \|\| ''\) !== \(b\.mode \|\| ''\)/.test(CANVAS));
  var theme = body('applyTheme', SRC);
  check('5 a ready-made theme is the whole look: a font or shape picked before it makes way', /\['headingFont', 'radius'\]\.forEach\(function \(key\) \{ if \(canvas\.design\.isSet && canvas\.design\.isSet\(key\)\) canvas\.design\.set\(key, ''\); \}\);\s*window\.RevampTheme\.apply\(canvas\.doc, t\);/.test(theme));
})();

/* ======================= 6 ES5 ======================= */
(function () {
  var esbuild = null;
  try { esbuild = require('esbuild'); } catch (e) { /* the checks above still run */ }
  check('6 esbuild is there to check ES5', !!esbuild);
  if (!esbuild) return;
  var es5 = (function () { try { esbuild.transformSync(PRESETS, { loader: 'js', target: 'es5' }); return true; } catch (e) { return String(e.message).split('\n').slice(0, 3).join(' '); } })();
  check('6 editor-design-presets.js is ES5 by esbuild', es5 === true, es5);
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
