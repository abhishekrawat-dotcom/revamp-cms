/* node functions/lib/section-look.test.js — a section's own background and spacing (the site editor's Background and
   Spacing on a section's pill; templates/_shared/rv-look.js has the rules and the contract):
     1. the sanitiser keeps the marks, and only with their own values;
     2. every background is a readable pair (WCAG AA, 4.5:1) in each of a site's themes, light and dark, and on a
        page with no theme at all: the ratios are worked out from the rules themselves, read back from the CSS, and
        the themes' own variables (rv-theme.js);
     3. spacing is half, once and one and a half times one measure, the site-wide one where Theme set it;
     4. neither tool is offered on ETB2B's top bar and footer, nor on the banner;
     5. a choice is one attribute, "As designed" takes it (and its helper marks) off again and leaves the markup as it
        was, which is what Undo's snapshot compares; in the editor a choice is one recorded step;
     6. an AI redesign keeps the spacing and clears the background;
     7. the rules are on a page only while a section uses them, and are saved with it.
   No browser, no network (section-look-browser.test.js draws the same in Chrome). Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path');
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 600) : '') + '\n');
}
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var L = require('../../templates/_shared/rv-look.js');
var T = require('../../templates/_shared/rv-theme.js');
var sanitize = require('./sanitize');
var makeDom = require('./fixtures/mini-dom').makeDom;

/* ======================= 1. the sanitiser ======================= */
['generated', 'imported'].forEach(function (profile) {
  var ok = '<section data-rv-section="about" data-rv-bg="soft" data-rv-space="roomy" data-rv-space-in="top bottom">' +
    '<div data-rv-bg-off data-rv-space-edge="top"><p data-rv-ink="text">x</p><a href="/a" data-rv-ink="ground">y</a></div></section>';
  var out = sanitize.sanitizeHtml(ok, { profile: profile });
  check('1 ' + profile + ': the two attributes and their helper marks stay as written', out.html === ok && !out.removed.length, out);
  L.BACKGROUNDS.forEach(function (v) {
    check('1 ' + profile + ': data-rv-bg="' + v + '" stays', sanitize.sanitizeHtml('<section data-rv-bg="' + v + '">x</section>', { profile: profile }).html.indexOf('data-rv-bg="' + v + '"') !== -1);
  });
  L.SPACES.forEach(function (v) {
    check('1 ' + profile + ': data-rv-space="' + v + '" stays', sanitize.sanitizeHtml('<section data-rv-space="' + v + '">x</section>', { profile: profile }).html.indexOf('data-rv-space="' + v + '"') !== -1);
  });
  [['data-rv-bg', '#ff0000'], ['data-rv-bg', 'red'], ['data-rv-bg', 'url(https://x.test/a.png)'], ['data-rv-bg', 'Soft'], ['data-rv-bg', 'soft dark'], ['data-rv-bg', ''],
    ['data-rv-bg', 'picture'], ['data-rv-space', '200px'], ['data-rv-space', 'huge'], ['data-rv-space', 'compact;'], ['data-rv-space', ''],
    ['data-rv-ink', 'white'], ['data-rv-space-in', 'left'], ['data-rv-space-edge', 'top top'], ['data-rv-bg-off', 'x']].forEach(function (pair) {
    var res = sanitize.sanitizeHtml('<section ' + pair[0] + '="' + pair[1] + '" data-rv-section="a">x</section>', { profile: profile });
    check('1 ' + profile + ': ' + pair[0] + '="' + pair[1] + '" does not stay', res.html.indexOf(pair[0]) === -1 && res.html.indexOf('data-rv-section="a"') !== -1 &&
      res.removed.some(function (r) { return r.what === 'unknown value in ' + pair[0]; }), res);
  });
});
check('1 any other data attribute is still kept as before', sanitize.sanitizeHtml('<div data-rv-reveal="left" data-anything="a b c">x</div>').html === '<div data-rv-reveal="left" data-anything="a b c">x</div>');
check('1 the list of values is one list: the sanitiser asks rv-look.js', /rvLook\.valueAllowed\(attr, value\)/.test(read('functions/lib/sanitize.js')));

/* ======================= 2. contrast, from the rules themselves ======================= */
var CSS = L.css();
/* the declarations of the rule for one background (the later @supports rule over the first, as a browser that
   knows relative colours reads them) */
function declsFor(name, modern) {
  var out = {};
  var re = /\[data-rv-section\]\[data-rv-bg="([a-z]+)"\]\{([^}]*)\}/g, m;
  var plain = CSS.replace(/@supports[^{]*\{([\s\S]*?\})\s*\}/, function (all, inner) { return modern ? inner : ''; });
  while ((m = re.exec(plain))) {
    if (m[1] !== name) continue;
    splitDecls(m[2]).forEach(function (d) { out[d[0]] = d[1]; });
  }
  return out;
}
function splitDecls(text) {
  var out = [], depth = 0, cur = '';
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === ';' && !depth) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out.map(function (d) { var at = d.indexOf(':'); return [d.slice(0, at).trim(), d.slice(at + 1).trim()]; }).filter(function (d) { return d[0]; });
}
function topSplit(s, sep) {
  var out = [], depth = 0, cur = '';
  for (var i = 0; i < s.length; i++) {
    var c = s[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === sep && !depth) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map(function (x) { return x.trim(); });
}
/* a value as a browser computes it: var() with fallbacks against `vars` (the section's own first, then the page's),
   color-mix in srgb, and the two relative colours the rules use -> [r, g, b, 1] or null (not a colour / not set) */
function resolve(value, vars, seen) {
  value = String(value == null ? '' : value).trim();
  seen = seen || {};
  if (!value) return null;
  var m;
  if (/^var\(/.test(value) && value[value.length - 1] === ')') {
    var parts = topSplit(value.slice(4, -1), ',');
    var name = parts[0], fallback = parts.slice(1).join(',');
    if (vars[name] !== undefined && !seen[name]) {
      var next = {}; Object.keys(seen).forEach(function (k) { next[k] = 1; }); next[name] = 1;
      var got = resolve(vars[name], vars, next);
      if (got) return got;
    }
    return fallback ? resolve(fallback, vars, seen) : null;
  }
  if ((m = /^color-mix\(in srgb,\s*([\s\S]+)\)$/.exec(value))) {
    var two = topSplit(m[1], ',');
    var a = /^([\s\S]+?)\s+([\d.]+)%$/.exec(two[0]);
    var ca = resolve(a ? a[1] : two[0], vars, seen), cb = resolve(two[1].replace(/\s+[\d.]+%$/, ''), vars, seen);
    if (!ca || !cb) return null;
    var t = a ? +a[2] / 100 : 0.5;
    return [0, 1, 2].map(function (i) { return ca[i] * t + cb[i] * (1 - t); }).concat([1]);
  }
  if ((m = /^color\(from\s+([\s\S]+?)\s+srgb-linear\s+([\s\S]+)\)$/.exec(value))) {
    var from = resolve(m[1], vars, seen);
    if (!from) return null;
    if (/0\.179 - \(0\.2126 \* r \+ 0\.7152 \* g \+ 0\.0722 \* b\)/.test(m[2])) return L.luminance(from) < 0.179 ? [255, 255, 255, 1] : [0, 0, 0, 1];
    if (/^calc\(1 - r\) calc\(1 - g\) calc\(1 - b\)$/.test(m[2].trim())) {
      /* 1 - each channel, in linear light */
      return [0, 1, 2].map(function (i) {
        var v = from[i] / 255, lin = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4), o = 1 - lin;
        return 255 * (o <= 0.0031308 ? o * 12.92 : 1.055 * Math.pow(o, 1 / 2.4) - 0.055);
      }).concat([1]);
    }
    return null;
  }
  return L.parseColour(value);
}
/* the section's palette on a page whose <body> carries `page` (its theme's variables) */
function paletteOn(name, page, modern) {
  var decls = declsFor(name, modern), vars = {};
  Object.keys(page).forEach(function (k) { vars[k] = page[k]; });
  /* the section's --rv-s-* read the page's variables and one another */
  Object.keys(decls).forEach(function (k) { vars[k] = decls[k]; });
  var out = {};
  Object.keys(decls).forEach(function (k) { out[k.replace('--rv-s-', '')] = resolve('var(' + k + ')', vars); });
  return out;
}
function ratio(a, b) { return a && b ? L.contrast(a, b) : null; }
/* every pair of words and ground the rules can put together inside a section with this palette */
function pairs(p) {
  var list = [
    ['text on the ground', p.text, p.bg], ['text on a card', p.text, p.surface],
    ['muted text on the ground', p.muted, p.bg], ['muted text on a card', p.muted, p.surface]];
  if (p.ink) list.push(['brand-coloured text on the ground', p.ink, p.bg], ['brand-coloured text on a card', p.ink, p.surface]);
  if (p.aink) list.push(['accent-coloured text on the ground', p.aink, p.bg], ['accent-coloured text on a card', p.aink, p.surface]);
  if (p.fill && p.on) list.push(['a button\'s words on the button', p.on, p.fill]);
  if (p.afill && p.aon) list.push(['an accent button\'s words on the button', p.aon, p.afill]);
  /* the editor's ready-made designs: their accent as text, and as a button with the ground's colour as its words */
  list.push(['a ready-made design\'s accent on the ground', p.mark, p.bg], ['a ready-made design\'s accent on a card', p.mark, p.surface],
    ['a ready-made design\'s button', p.bg, p.mark]);
  return list;
}
function worst(p) {
  var low = null;
  pairs(p).forEach(function (x) {
    var r = ratio(x[1], x[2]);
    if (r === null) { low = { pair: x[0], ratio: 'not a colour', fg: x[1], bg: x[2] }; return; }
    if (!low || (typeof low.ratio === 'number' && r < low.ratio)) low = { pair: x[0], ratio: Math.round(r * 100) / 100 };
  });
  return low;
}

check('2 the rules name every background', L.BACKGROUNDS.every(function (b) { return Object.keys(declsFor(b, true)).length >= 10; }));
check('2 the fixed grounds are the ones a site\'s own light and dark themes stand on',
  JSON.stringify(L.FIXED) === JSON.stringify({ light: { bg: '#ffffff', surface: '#f4f5f7', text: '#14161b', muted: '#545b66' }, dark: { bg: '#0c0d11', surface: '#17181f', text: '#f3f4f6', muted: '#a6abb5' } }));

/* a site's themes: the design's own (light, and dark), each with its opposite and its third format, for brand
   colours from the easy to the awkward (a mid-tone red, a yellow, a navy, black, a pale tint) */
var BRANDS = ['#186bf9', '#ed1c24', '#ffd400', '#0b1f4b', '#ff4f8b', '#0f6f5c', '#000000', '#7c3aed', '#f97316', '#e5e7eb', '#8a8f98'];
var themeCount = 0, lowest = { ratio: 99 };
BRANDS.forEach(function (brand) {
  ['light', 'dark'].forEach(function (mode) {
    T.themesFor({ themeColor: brand, accentColor: brand === '#186bf9' ? '#f59e0b' : brand, mode: mode }).forEach(function (theme) {
      var page = T.varsOf(theme);
      themeCount++;
      L.BACKGROUNDS.forEach(function (bg) {
        [true, false].forEach(function (modern) {
          var p = paletteOn(bg, page, modern), w = worst(p);
          if (typeof w.ratio === 'number' && w.ratio < lowest.ratio) lowest = { ratio: w.ratio, bg: bg, brand: brand, theme: theme.id, pair: w.pair };
          check('2 ' + bg + ' on ' + brand + ' / ' + theme.id + ' (' + theme.mode + (modern ? '' : ', an older browser') + '): every pair reads at 4.5:1', typeof w.ratio === 'number' && w.ratio >= 4.5, w);
        });
      });
      /* what each background is made of, in this theme */
      var pg = paletteOn('page', page, true), soft = paletteOn('soft', page, true), br = paletteOn('brand', page, true);
      check('2 page is the theme\'s own ground and soft its panel colour, swapped (' + brand + ' / ' + theme.id + ')',
        ratio(pg.bg, page['--rv-bg']) === 1 && ratio(soft.bg, page['--rv-surface']) === 1 && ratio(soft.surface, page['--rv-bg']) === 1 && ratio(pg.surface, page['--rv-surface']) === 1);
      check('2 brand is the theme\'s readable button colour with its words\' colour, a button on it the reverse (' + brand + ' / ' + theme.id + ')',
        ratio(br.bg, page['--rv-theme-fill']) === 1 && ratio(br.text, page['--rv-on-theme']) === 1 && ratio(br.fill, br.text) === 1 && ratio(br.on, br.bg) === 1);
    });
  });
});
check('2 the themes tried: light and dark designs, each with its opposite and its third format', themeCount === BRANDS.length * 6, themeCount);

/* a page with no theme of its own (an imported site; a real template with only its brand colour): light, dark and
   brand still read, for any brand colour at all — the corners of the colour cube and a grid through it */
var grid = [];
[0, 51, 102, 153, 204, 255].forEach(function (r) { [0, 51, 102, 153, 204, 255].forEach(function (g) { [0, 51, 102, 153, 204, 255].forEach(function (b) {
  grid.push('#' + [r, g, b].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''));
}); }); });
var gridLow = { ratio: 99 };
grid.forEach(function (brand) {
  ['dark', 'light', 'brand'].forEach(function (bg) {
    var p = paletteOn(bg, { '--theme-color': brand }, true), w = worst(p);
    if (typeof w.ratio === 'number' && w.ratio < gridLow.ratio) gridLow = { ratio: w.ratio, bg: bg, brand: brand, pair: w.pair };
    if (!(typeof w.ratio === 'number' && w.ratio >= 4.5)) check('2 ' + bg + ' with brand ' + brand + ' and no theme: every pair reads', false, w);
  });
});
check('2 light, dark and brand read at 4.5:1 for all ' + grid.length + ' brand colours of the grid, on a page with no theme', gridLow.ratio >= 4.5, gridLow);
['dark', 'light'].forEach(function (bg) {
  var p = paletteOn(bg, {}, true), w = worst(p);
  check('2 ' + bg + ' on a page with no variables at all: every pair reads', typeof w.ratio === 'number' && w.ratio >= 4.5, w);
});
check('2 page and soft fall back to the plain light ground where a page has no theme', (function () {
  var p = paletteOn('page', {}, true), s = paletteOn('soft', {}, true);
  return ratio(p.bg, '#ffffff') === 1 && ratio(s.bg, '#f4f5f7') === 1 && worst(p).ratio >= 4.5 && worst(s).ratio >= 4.5;
})());
/* without relative colours (an older browser) a brand ground with no named words keeps white: flagged here so the
   limit is known, not hidden — the page's theme names the words on every AI-designed site */
check('2 an older browser, no theme: the brand ground still has words set (white)', ratio(paletteOn('brand', { '--theme-color': '#186bf9' }, false).text, '#ffffff') === 1);

/* what the rules do with the palette */
check('2 the ground and the words are set on the section, over its own design', /\[data-rv-section\]\[data-rv-bg\]\{ background-color: var\(--rv-s-bg\) !important; background-image: none !important; color: var\(--rv-s-text\) !important; \}/.test(CSS));
check('2 everything inside reads the section\'s palette where it read the page\'s: grounds, words, links and buttons',
  ['--rv-bg: var(--rv-s-bg)', '--rv-surface: var(--rv-s-surface)', '--rv-text: var(--rv-s-text)', '--rv-muted: var(--rv-s-muted)', '--theme-color: var(--rv-s-brand)',
    '--rv-theme-fill: var(--rv-s-fill)', '--rv-on-theme: var(--rv-s-on)', '--rv-theme-ink: var(--rv-s-ink)', '--rv-accent-ink: var(--rv-s-aink)'].every(function (d) { return CSS.indexOf(d) !== -1; }) &&
  /\[data-rv-section\]\[data-rv-bg\] > \*, \[data-rv-section\]\[data-rv-bg\]::before, \[data-rv-section\]\[data-rv-bg\]::after\{/.test(CSS));
check('2 the editor\'s ready-made designs take the same palette in their own tokens', /\.rv-generic\[data-rv-section\]\[data-rv-bg\]\{/.test(CSS) &&
  ['--site-text: var(--rv-s-text)', '--site-accent: var(--rv-s-mark)', '--site-accent-contrast: var(--rv-s-bg)', '--site-band-bg: transparent', '--site-quote-text: var(--rv-s-text)'].every(function (d) { return CSS.indexOf(d) !== -1; }));
check('2 no rule reaches a section without the attribute, or anything that is not a section', CSS.split('\n').filter(function (l) { return /\{/.test(l) && !/^@supports|^\s*--|^\s*\}/.test(l); }).every(function (l) {
  return /\[data-rv-section\]\[data-rv-(bg|space)/.test(l.split('{')[0]);
}));
check('2 never a free colour: the only values are the named ones', JSON.stringify(L.BACKGROUNDS) === '["page","soft","brand","dark","light"]' && JSON.stringify(L.SPACES) === '["compact","normal","roomy"]');

/* ======================= 3. spacing ======================= */
check('3 Compact, Normal and Roomy are half, once and one and a half times one measure',
  /\[data-rv-space="compact"\]\{ --rv-sp-y: calc\(var\(--rv-sp\) \* 0\.5\); \}/.test(CSS) && /\[data-rv-space="normal"\]\{ --rv-sp-y: var\(--rv-sp\); \}/.test(CSS) &&
  /\[data-rv-space="roomy"\]\{ --rv-sp-y: calc\(var\(--rv-sp\) \* 1\.5\); \}/.test(CSS));
check('3 the measure is the site-wide spacing where Theme set it, else one that is 48px on a phone and 96px on a wide screen',
  CSS.indexOf('--rv-sp: var(--rv-section-space, clamp(48px, 7vw, 96px))') !== -1 &&
  /css\.push\('body\{ --rv-section-space: ' \+ rules\.sectionSpacing \+ 'px; \}'\)/.test(read('editor-canvas.js')));
check('3 it is the section\'s own top and bottom padding, over the site-wide rule (which is !important too), and not a hidden section\'s bar',
  /\[data-rv-space\]:not\(\[data-rv-space-in~="top"\]\):not\(#_\):not\(\.is-hidden-sec\)\{ padding-top: var\(--rv-sp-y\) !important; \}/.test(CSS) &&
  /\[data-rv-space\]:not\(\[data-rv-space-in~="bottom"\]\):not\(#_\):not\(\.is-hidden-sec\)\{ padding-bottom: var\(--rv-sp-y\) !important; \}/.test(CSS));
check('3 a section that keeps its space in a box inside it has that box scaled instead',
  /\[data-rv-space\] \[data-rv-space-edge~="top"\]:not\(#_\)\{ padding-top: var\(--rv-sp-y\) !important; \}/.test(CSS) &&
  /\[data-rv-space\] \[data-rv-space-edge~="bottom"\]:not\(#_\)\{ padding-bottom: var\(--rv-sp-y\) !important; \}/.test(CSS));
check('3 left and right are never touched', !/padding-(left|right)|padding:/.test(CSS));

/* ======================= 4. where the tools are offered ======================= */
function section(html) {
  var dom = makeDom(), holder = dom.document.createElement('div');
  dom.document.body.appendChild(holder);
  holder.innerHTML = html;
  return holder.children[0];
}
/* a section's markup as written (the test DOM has no outerHTML of its own) */
function markup(el) { return el.parentNode.innerHTML; }
check('4 a plain section has both', L.offered(section('<section data-rv-section="about" class="s-about"><h2>About</h2></section>')));
check('4 one of the editor\'s ready-made designs has both', L.offered(section('<section data-rv-section="generic" class="rv-generic"><div class="s-cards-sec"><h2>x</h2></div></section>')));
check('4 the top bar has neither', !L.offered(section('<header data-rv-section="nav"><a>Home</a></header>')));
check('4 ETB2B\'s top bar has neither, whatever its section is called', !L.offered(section('<header data-rv-section="topbar" data-rv-etnav><a>Home</a></header>')) &&
  !L.offered(section('<div data-rv-section="top"><header data-rv-etnav><a>Home</a></header></div>')));
check('4 the footer has neither', !L.offered(section('<footer data-rv-section="footer"><p>x</p></footer>')));
check('4 ETB2B\'s footer has neither, whatever its section is called', !L.offered(section('<footer data-rv-section="closing" data-rv-et-footer="et"><p>x</p></footer>')) &&
  !L.offered(section('<div data-rv-section="closing"><footer data-rv-et-footer="et"><p>x</p></footer></div>')));
check('4 the banner has neither: its logo is drawn for its own tone', !L.offered(section('<section data-rv-section="hero" class="hero-root"><h1>x</h1></section>')) &&
  !L.offered(section('<section data-rv-section="opening"><div data-rv-logo-unit><img></div></section>')) && !L.offered(section('<section data-rv-section="banner"><h1>x</h1></section>')));
check('4 something that is not a section has neither', !L.offered(section('<div class="card">x</div>')) && !L.offered(null));

var ED = read('editor-template-ui.js');
function body(name, src) {
  src = src || ED;
  var i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  var open = src.indexOf('{', i), depth = 0;
  for (var j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
  return '';
}
check('4 the pill shows Background and Spacing only where they are offered', /var looks = lookOffered\(sec\);\n\s*if \(looks\) main\.push\(\n\s*'<button data-action="section-look-bg"[^\n]*>Background<\/button>' \+\n\s*'<button data-action="section-look-space"[^\n]*>Spacing<\/button>'\);/.test(body('buildSecToolbar')));
check('4 … which the editor asks rv-look.js, and never for a hidden section', /L\.offered\(sec\) && !sec\.classList\.contains\('is-hidden-sec'\)/.test(body('lookOffered')));
check('4 a choice made some other way is refused there too', /if \(!L \|\| !isLive\(sec\) \|\| !lookOffered\(sec\)\) return false;/.test(body('applyLook')));
check('4 the buttons are words, in sentence case', />Background<\/button>/.test(ED) && />Spacing<\/button>/.test(ED) &&
  JSON.stringify(L.LABELS) === '{"page":"Page","soft":"Soft","brand":"Brand","dark":"Dark","light":"Light"}' && JSON.stringify(L.SPACE_LABELS) === '{"compact":"Compact","normal":"Normal","roomy":"Roomy"}');

/* what a page offers: 4 or 5 swatches with "As designed" (or "Picture"), never more than 6 */
check('4 an AI-designed light site: Page, Soft, Brand, Dark', JSON.stringify(L.backgroundChoices({ themed: true, brand: true, dark: false }).map(function (c) { return c.label; })) === '["Page","Soft","Brand","Dark"]');
check('4 an AI-designed dark site: Page, Soft, Brand, Light', JSON.stringify(L.backgroundChoices({ themed: true, brand: true, dark: true }).map(function (c) { return c.label; })) === '["Page","Soft","Brand","Light"]');
/* 7 Dec 2026: no Brand without a theme: such a page's own buttons and accents are often the brand colour itself */
check('4 a site with no theme of its own: Light and Dark only (no Brand, even with a brand colour)', JSON.stringify(L.backgroundChoices({ themed: false, brand: true }).map(function (c) { return c.id; })) === '["light","dark"]' &&
  JSON.stringify(L.backgroundChoices({}).map(function (c) { return c.id; })) === '["light","dark"]');
check('4 "As designed" leads the list, shown as "Picture" where the section has one behind it', /lookButton\('', designed\.picture \? 'Picture' : 'As designed', !now, first\)/.test(body('renderLookPop')) &&
  /lookButton\('', 'As designed', !space, ''\)/.test(body('renderLookPop')));
check('4 Spacing: Compact, Normal, Roomy', JSON.stringify(L.spacingChoices().map(function (c) { return c.label; })) === '["Compact","Normal","Roomy"]');

/* ======================= 5. one attribute, taken off again; one Undo step ======================= */
var MARKUP = '<section data-rv-section="about" class="s-about" id="about"><div class="s-about-bg"></div><div class="s-about-in"><h2>About</h2><p class="lead">Words</p><a class="btn" href="#x">Go</a></div></section>';
var sec = section(MARKUP), before = markup(sec);
check('5 (the test reads the markup)', before === MARKUP, before);
check('5 a background is one attribute', L.setBackground(sec, 'soft') === 'soft' && sec.getAttribute('data-rv-bg') === 'soft' && L.backgroundOf(sec) === 'soft');
L.setBackground(sec, 'dark');
check('5 another choice replaces it', sec.getAttribute('data-rv-bg') === 'dark');
/* the marks the editor adds in a browser (a picture layer taken away, words that took the section's colour) */
sec.querySelector('.s-about-bg').setAttribute('data-rv-bg-off', '');
sec.querySelector('.lead').setAttribute('data-rv-ink', 'text');
sec.querySelector('.btn').setAttribute('data-rv-ink', 'ground');
check('5 "As designed" removes the attribute and every mark that came with it', L.setBackground(sec, '') === '' && !sec.hasAttribute('data-rv-bg') &&
  !sec.querySelector('[data-rv-bg-off]') && !sec.querySelector('[data-rv-ink]') && L.backgroundOf(sec) === '');
check('5 … and the section is, to the letter, what it was (Undo compares exactly this)', markup(sec) === before, markup(sec));
check('5 a value that is not a choice sets nothing', L.setBackground(sec, '#ff0000') === '' && !sec.hasAttribute('data-rv-bg') && L.setSpacing(sec, '300px') === '' && !sec.hasAttribute('data-rv-space'));

check('5 spacing is one attribute', L.setSpacing(sec, 'roomy') === 'roomy' && sec.getAttribute('data-rv-space') === 'roomy' && L.spacingOf(sec) === 'roomy');
sec.setAttribute('data-rv-space-in', 'top bottom');
sec.querySelector('.s-about-in').setAttribute('data-rv-space-edge', 'top bottom');
check('5 "As designed" removes it and its marks', L.setSpacing(sec, '') === '' && !sec.hasAttribute('data-rv-space') && !sec.hasAttribute('data-rv-space-in') && !sec.querySelector('[data-rv-space-edge]'));
check('5 … and the section is what it was', markup(sec) === before, markup(sec));
L.setBackground(sec, 'brand'); L.setSpacing(sec, 'compact');
check('5 the two are independent', sec.getAttribute('data-rv-bg') === 'brand' && sec.getAttribute('data-rv-space') === 'compact' && (L.setBackground(sec, ''), sec.getAttribute('data-rv-space') === 'compact'));
L.setSpacing(sec, '');

/* Undo: a step is a snapshot of the page's markup (editor-canvas.js snapshot: each section's outerHTML), and Undo
   puts the one before back. So the change must be in the markup, and the way back must give the same markup. */
var CANVAS = read('editor-canvas.js');
check('5 a snapshot holds each section\'s own markup, attributes and all', /return n\.outerHTML;/.test(body('nodeHtml', CANVAS)) && /nodes: nodes/.test(body('snapshot', CANVAS)));
check('5 none of the marks is one the snapshot or the saved page leaves out', (function () {
  var transient = /var TRANSIENT = '([^']*)'/.exec(CANVAS)[1], editorAttrs = /var EDITOR_ATTRS = \[([\s\S]*?)\];/.exec(CANVAS)[1];
  return Object.keys(L.ATTRS).every(function (a) { return transient.indexOf(a) === -1 && editorAttrs.indexOf("'" + a + "'") === -1; });
})());
var apply = body('applyLook');
check('5 a choice is recorded at once, as one step of its own', (apply.match(/commitNow\(\)/g) || []).length === 1 && /flush\(\);[^\n]*\n\s*canvas\.ensureLookStyle\(\);/.test(apply) &&
  apply.indexOf('flush()') < apply.indexOf('L.setBackground(') && apply.indexOf('L.setSpacing(') < apply.indexOf('commitNow()'));
check('5 no dialog, no confirmation, no second step', !/openDialog|confirm\(|offerUndo/.test(apply) && /if \(opt && lookFor\) applyLook\(lookFor, lookKind, opt\.getAttribute\('data-look'\)\);/.test(body('toggleLookPop')));
check('5 it waits while ETB2B AI is applying a change, like the pill\'s other tools', /if \(aiWorking\) \{ busyToast\(\); return false; \}/.test(apply));
check('5 Undo closes the pop-up with the selection (step deselects)', /closeLookPop\(\);/.test(body('clearActiveSection')) && /deselect\(\);/.test(body('step')));
check('5 the pill opens the pop-up; every other tool closes it', /if \(action === 'section-look-bg' \|\| action === 'section-look-space'\) \{\n\s*toggleLookPop\(sec, action === 'section-look-bg' \? 'bg' : 'space'\);\n\s*return;\n\s*\}\n\s*closeLookPop\(\);/.test(body('onSecToolbarClick')));
check('5 the background is read as designed for the picture behind the section', /L\.setBackground\(sec, value, \{ win: canvas\.win, host: value \? lookDesigned\(sec\)\.host : null \}\)/.test(apply));

/* ======================= 6. an AI redesign ======================= */
var old = section('<section data-rv-section="about" data-rv-bg="dark" data-rv-space="roomy" data-rv-space-in="top"><div data-rv-space-edge="top"><p data-rv-ink="text">x</p></div></section>');
var fresh = section('<section data-rv-section="about" data-rv-bg="dark" data-rv-space="compact" class="s-about2"><div data-rv-bg-off></div><p data-rv-ink="text">new</p></section>');
L.afterRedesign(old, fresh);
check('6 the new design keeps the section\'s spacing', fresh.getAttribute('data-rv-space') === 'roomy');
check('6 … and starts with its own colours: the background choice and its marks are cleared', !fresh.hasAttribute('data-rv-bg') && !fresh.querySelector('[data-rv-bg-off]') && !fresh.querySelector('[data-rv-ink]'));
var plainOld = section('<section data-rv-section="about"><p>x</p></section>'), fresh2 = section('<section data-rv-section="about" data-rv-space="roomy" data-rv-bg="soft"><p>x</p></section>');
L.afterRedesign(plainOld, fresh2);
check('6 a section with no choice gets none from the AI', !fresh2.hasAttribute('data-rv-space') && !fresh2.hasAttribute('data-rv-bg'));
check('6 the AI is sent the section as designed', (function () {
  var c = section('<section data-rv-section="a" data-rv-bg="soft" data-rv-space="roomy" data-rv-space-in="top"><div data-rv-space-edge="top" data-rv-bg-off><p data-rv-ink="text">x</p></div></section>');
  return markup(L.strip(c)) === '<section data-rv-section="a"><div><p>x</p></div></section>';
})() && /if \(lookLib\(\)\) lookLib\(\)\.strip\(copy\);/.test(ED));
check('6 the editor does both when the redesign comes back, inside its one step', /if \(lookLib\(\)\) lookLib\(\)\.afterRedesign\(sec, fresh, \{ win: canvas\.win \}\);\n\s*commitNow\(\);/.test(ED));

/* ======================= 7. the rules travel with the page ======================= */
check('7 the rules are put on the page once, and kept up to date', /st\.setAttribute\('data-rv-look', ''\);/.test(body('ensureLookStyle', CANVAS)) && /if \(st\.textContent !== text\) st\.textContent = text;/.test(body('ensureLookStyle', CANVAS)));
check('7 they are the page\'s own, not the editor\'s: saved, previewed, published and copied with it', !/data-rv-editor/.test(body('ensureLookStyle', CANVAS)) && !/data-rv-runtime/.test(body('ensureLookStyle', CANVAS)));
check('7 a page opened, a step undone, a section copied in or rewritten: the rules are there when a section needs them',
  /syncLookStyle\(\);/.test(body('restore', CANVAS)) && /syncLookStyle\(\);/.test(body('adopt', CANVAS)) && /syncLookStyle\(\);/.test(body('replaceSection', CANVAS)));
check('7 a page no section uses them on is saved without them', /if \(!root\.querySelector\('\[data-rv-section\]\[data-rv-bg\], \[data-rv-section\]\[data-rv-space\]'\)\) \{\n\s*root\.querySelectorAll\('style\[data-rv-look\]'\)\.forEach\(function \(n\) \{ n\.remove\(\); \}\);/.test(body('serialize', CANVAS)));
check('7 the editor page loads the rules before the canvas', (function () {
  var page = read('custom_editor.html'), a = page.indexOf('<script src="templates/_shared/rv-look.js"></script>'), b = page.indexOf('<script src="editor-canvas.js"></script>');
  return a !== -1 && a < b;
})());
check('7 used() finds a choice on the section or inside a page', L.used(section('<section data-rv-section="a" data-rv-space="roomy">x</section>')) &&
  L.used(section('<div><section data-rv-section="a" data-rv-bg="soft">x</section></div>')) && !L.used(section('<div><section data-rv-section="a">x</section></div>')));

process.stdout.write('section-look: ' + passed + ' passed, ' + failed + ' failed (lowest ratio in a theme ' + lowest.ratio + ', with no theme ' + gridLow.ratio + ')\n');
process.exit(failed ? 1 : 0);
