/* A section's own background and spacing, each picked in one click from the section's tools in the site editor
   (editor-template-ui.js: Background, Spacing). Shared by the editor, which writes the choice onto the section and
   adds these rules to the page once (editor-canvas.js ensureLookStyle: <style data-rv-look>, saved with the page, so
   the preview, the published site and "Copy for another website" all carry them), and by the tests
   (functions/lib/section-look.test.js). A page on which no section has a choice carries none of this.

   THE CHOICE IS TWO ATTRIBUTES ON THE SECTION'S ROOT, and nothing else is the state:
     data-rv-bg     page | soft | brand | dark | light      absent: as designed
     data-rv-space  compact | normal | roomy                absent: as designed
   Helper marks inside the section, written with the choice and taken off with it:
     data-rv-bg-off            a picture or veil layer a flat background takes away (shown again with "As designed")
     data-rv-ink="text|ground" words whose own fixed colour would not read on the new ground: they take the section's
                               text colour, or (on a button that turned light) the ground's
     data-rv-space-in="top bottom" on the root, data-rv-space-edge="top bottom" inside: where the section keeps its
                               top / bottom space in a box inside it, the choice scales that box and not the root

   BACKGROUND. A swatch is a small theme for one section: the page's own variables (--rv-bg, --rv-surface,
   --rv-text, --rv-muted, the brand pair --rv-theme-fill / --rv-on-theme, --rv-theme-ink …, templates/_shared/
   rv-theme.js) are set again for everything inside the section, so cards, words, links and buttons written in those
   variables turn with the ground, exactly as they do when the whole site changes theme. The values are taken from
   the page's theme, so a swatch follows the theme when it changes, in light and in dark:
     page    the page's ground and panels
     soft    the two swapped: the panel colour as the ground, the page's ground for the cards on it
     brand   the readable brand button colour as the ground, its words' colour as the text; a button on it is the
             reverse (the same pair, so it reads the same)
     dark    a fixed dark ground with light words; light: a fixed light ground with dark words. The brand colour as
             text is taken far enough towards white (black) to read on them whatever the colour is.
   Every pair is 4.5:1 or better (WCAG AA) by construction; section-look.test.js works the ratios out. Never a free
   colour: the Theme panel has those.

   SPACING. Compact, Normal and Roomy are half, once and one and a half times one measure: the site-wide "Space
   around each section" where Theme sets it (editor-canvas.js writes it as --rv-section-space), else
   clamp(48px, 7vw, 96px), which a phone reads as 48px.

   ETB2B's top bar and footer follow fixed rules and the banner keeps its own tone (its logo is drawn for it):
   offered() is false for them, and the editor shows neither tool there.

   An AI redesign of a section keeps its spacing and clears its background: the new design brings its own colours
   (afterRedesign). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RevampLook = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BACKGROUNDS = ['page', 'soft', 'brand', 'dark', 'light'];
  var SPACES = ['compact', 'normal', 'roomy'];
  var EDGES = ['top', 'bottom', 'top bottom'];
  var INKS = ['text', 'ground'];
  /* attribute -> the values it may have (null: a mark with no value). functions/lib/sanitize.js holds markup it did
     not write to this list. */
  var ATTRS = {
    'data-rv-bg': BACKGROUNDS, 'data-rv-space': SPACES,
    'data-rv-bg-off': null, 'data-rv-ink': INKS, 'data-rv-space-in': EDGES, 'data-rv-space-edge': EDGES
  };
  function valueAllowed(attr, value) {
    if (!Object.prototype.hasOwnProperty.call(ATTRS, attr)) return true;
    var list = ATTRS[attr];
    return list ? list.indexOf(String(value == null ? '' : value)) !== -1 : String(value == null ? '' : value) === '';
  }

  /* the fixed grounds (rv-theme.js DEFAULTS: the same light and dark a site's own themes stand on) */
  var FIXED = {
    light: { bg: '#ffffff', surface: '#f4f5f7', text: '#14161b', muted: '#545b66' },
    dark: { bg: '#0c0d11', surface: '#17181f', text: '#f3f4f6', muted: '#a6abb5' }
  };
  /* how much of the brand colour stays when it is text on a fixed ground: the rest is white (black). Any colour
     at all then reads at 4.5:1 on both the ground and its panels (section-look.test.js tries the worst ones). */
  var BRAND_ON_DARK = 45, BRAND_ON_LIGHT = 40;
  var SPACE_BASE = 'clamp(48px, 7vw, 96px)';
  var SPACE_FACTOR = { compact: 0.5, normal: 1, roomy: 1.5 };
  var BRAND_FALLBACK = '#186bf9';

  /* ---------- the rules ---------- */
  var S = '[data-rv-section]';
  /* black or white, whichever reads on a colour (WCAG luminance against 0.179: white reads at 4.5:1 below 0.183,
     black above 0.175), worked out by the browser where it can; used only where the page's theme gives no
     --rv-on-theme of its own */
  function blackOrWhiteOn(v) {
    var k = 'clamp(0, calc((0.179 - (0.2126 * r + 0.7152 * g + 0.0722 * b)) * 100000), 1)';
    return 'color(from ' + v + ' srgb-linear ' + k + ' ' + k + ' ' + k + ')';
  }
  function opposite(v) { return 'color(from ' + v + ' srgb-linear calc(1 - r) calc(1 - g) calc(1 - b))'; }

  function palette(name) {
    var brand = 'var(--theme-color, ' + BRAND_FALLBACK + ')';
    var pass = [
      '--rv-s-brand: var(--theme-color)', '--rv-s-accent: var(--accent-color)',
      '--rv-s-fill: var(--rv-theme-fill)', '--rv-s-on: var(--rv-on-theme)', '--rv-s-ink: var(--rv-theme-ink)',
      '--rv-s-afill: var(--rv-accent-fill)', '--rv-s-aon: var(--rv-on-accent)', '--rv-s-aink: var(--rv-accent-ink)',
      /* the brand colour as text, for the editor's ready-made designs (.rv-generic below) */
      '--rv-s-mark: var(--rv-theme-ink, var(--rv-s-text))'
    ];
    var L = FIXED.light, D = FIXED.dark;
    if (name === 'page') return [
      '--rv-s-bg: var(--rv-bg, ' + L.bg + ')', '--rv-s-surface: var(--rv-surface, ' + L.surface + ')',
      '--rv-s-text: var(--rv-text, ' + L.text + ')', '--rv-s-muted: var(--rv-muted, ' + L.muted + ')'].concat(pass);
    if (name === 'soft') return [
      '--rv-s-bg: var(--rv-surface, ' + L.surface + ')', '--rv-s-surface: var(--rv-bg, ' + L.bg + ')',
      '--rv-s-text: var(--rv-text, ' + L.text + ')', '--rv-s-muted: var(--rv-muted, ' + L.muted + ')'].concat(pass);
    if (name === 'brand') return [
      '--rv-s-bg: var(--rv-theme-fill, ' + brand + ')', '--rv-s-surface: var(--rv-s-bg)',
      '--rv-s-text: var(--rv-on-theme, #ffffff)', '--rv-s-muted: var(--rv-s-text)',
      '--rv-s-brand: var(--rv-s-text)', '--rv-s-accent: var(--rv-s-text)',
      '--rv-s-fill: var(--rv-s-text)', '--rv-s-on: var(--rv-s-bg)', '--rv-s-ink: var(--rv-s-text)',
      '--rv-s-afill: var(--rv-s-text)', '--rv-s-aon: var(--rv-s-bg)', '--rv-s-aink: var(--rv-s-text)',
      '--rv-s-mark: var(--rv-s-text)'];
    var fixed = name === 'dark' ? D : L, pole = name === 'dark' ? '#ffffff' : '#000000', keep = name === 'dark' ? BRAND_ON_DARK : BRAND_ON_LIGHT;
    var ink = 'color-mix(in srgb, ' + brand + ' ' + keep + '%, ' + pole + ')';
    var aink = 'color-mix(in srgb, var(--accent-color, ' + brand + ') ' + keep + '%, ' + pole + ')';
    return [
      '--rv-s-bg: ' + fixed.bg, '--rv-s-surface: ' + fixed.surface, '--rv-s-text: ' + fixed.text, '--rv-s-muted: ' + fixed.muted,
      '--rv-s-brand: var(--theme-color)', '--rv-s-accent: var(--accent-color)',
      '--rv-s-fill: var(--rv-theme-fill)', '--rv-s-on: var(--rv-on-theme)', '--rv-s-ink: ' + ink,
      '--rv-s-afill: var(--rv-accent-fill)', '--rv-s-aon: var(--rv-on-accent)', '--rv-s-aink: ' + aink,
      '--rv-s-mark: ' + ink];
  }

  function css() {
    var out = [];
    out.push('/* A section\'s own background and spacing (templates/_shared/rv-look.js). */');
    BACKGROUNDS.forEach(function (name) {
      out.push(S + '[data-rv-bg="' + name + '"]{ ' + palette(name).join('; ') + '; }');
    });
    /* a brand ground on a page whose theme names no words for it: black or white, by the ground's own luminance;
       and its cards a step away from the words, so they show */
    out.push('@supports (color: color(from red srgb-linear r g b)){',
      '  ' + S + '[data-rv-bg="brand"]{ --rv-s-text: var(--rv-on-theme, ' + blackOrWhiteOn('var(--rv-s-bg)') + '); --rv-s-surface: color-mix(in srgb, var(--rv-s-bg) 88%, ' + opposite('var(--rv-s-text)') + '); }',
      '}');
    /* the ground and the words; a picture or a gradient of the section's own goes with the flat ground */
    out.push(S + '[data-rv-bg]{ background-color: var(--rv-s-bg) !important; background-image: none !important; color: var(--rv-s-text) !important; }');
    out.push(S + '[data-rv-bg]::before, ' + S + '[data-rv-bg]::after{ background-color: transparent !important; background-image: none !important; }');
    /* everything inside reads the section's palette where it read the page's */
    out.push(S + '[data-rv-bg] > *, ' + S + '[data-rv-bg]::before, ' + S + '[data-rv-bg]::after{',
      '  --rv-bg: var(--rv-s-bg); --rv-surface: var(--rv-s-surface); --rv-text: var(--rv-s-text); --rv-muted: var(--rv-s-muted);',
      '  --default-color: var(--rv-s-text); --body-color: var(--rv-s-text);',
      '  --theme-color: var(--rv-s-brand); --accent-color: var(--rv-s-accent);',
      '  --rv-theme-fill: var(--rv-s-fill); --rv-on-theme: var(--rv-s-on); --rv-theme-ink: var(--rv-s-ink);',
      '  --rv-accent-fill: var(--rv-s-afill); --rv-on-accent: var(--rv-s-aon); --rv-accent-ink: var(--rv-s-aink);',
      '}');
    /* the layers and words the editor marked when the choice was made */
    out.push(S + '[data-rv-bg] [data-rv-bg-off]{ background-color: transparent !important; background-image: none !important; }');
    out.push(S + '[data-rv-bg] :is(img, picture, video, canvas, svg)[data-rv-bg-off]{ visibility: hidden !important; }');
    out.push(S + '[data-rv-bg] [data-rv-ink="text"]{ color: var(--rv-s-text) !important; -webkit-text-fill-color: currentColor !important; }');
    out.push(S + '[data-rv-bg] [data-rv-ink="ground"]{ color: var(--rv-s-bg) !important; -webkit-text-fill-color: currentColor !important; }');
    /* the editor's ready-made designs are written in their own tokens (editor-canvas.js GENERIC_BASE): the same
       palette, in those. Their inner bands give up their own ground for the section's. */
    out.push('.rv-generic' + S + '[data-rv-bg]{',
      '  --site-text: var(--rv-s-text); --site-text-muted: var(--rv-s-muted); --site-text-faint: var(--rv-s-muted);',
      '  --site-surface: var(--rv-s-surface); --site-border: color-mix(in srgb, var(--rv-s-text) 22%, transparent);',
      '  --site-accent: var(--rv-s-mark); --site-accent-contrast: var(--rv-s-bg);',
      '  --site-accent-soft: color-mix(in srgb, var(--rv-s-mark) 14%, var(--rv-s-bg));',
      '  --site-hero-bg: transparent; --site-hero-text: var(--rv-s-text); --site-hero-muted: var(--rv-s-muted);',
      '  --site-band-bg: transparent; --site-band-text: var(--rv-s-text); --site-band-muted: var(--rv-s-muted);',
      '  --site-quote-bg: transparent; --site-quote-text: var(--rv-s-text);',
      '  --site-image-bg: var(--rv-s-surface); --site-image-text: var(--rv-s-muted); --site-tile-bg: var(--rv-s-surface);',
      '}');
    out.push('.rv-generic' + S + '[data-rv-bg] :is(.who, .eyebrow){ opacity: 1; }');

    /* spacing. :not(#_) gives the rules the weight to stand over the site-wide setting, which is !important too;
       a section hidden in the editor is a slim bar there (editor-canvas.css) and keeps that shape. */
    var W = ':not(#_):not(.is-hidden-sec)';
    out.push(S + '[data-rv-space]{ --rv-sp: var(--rv-section-space, ' + SPACE_BASE + '); }');
    SPACES.forEach(function (name) {
      var f = SPACE_FACTOR[name];
      out.push(S + '[data-rv-space="' + name + '"]{ --rv-sp-y: ' + (f === 1 ? 'var(--rv-sp)' : 'calc(var(--rv-sp) * ' + f + ')') + '; }');
    });
    out.push(S + '[data-rv-space]:not([data-rv-space-in~="top"])' + W + '{ padding-top: var(--rv-sp-y) !important; }');
    out.push(S + '[data-rv-space]:not([data-rv-space-in~="bottom"])' + W + '{ padding-bottom: var(--rv-sp-y) !important; }');
    out.push(S + '[data-rv-space] [data-rv-space-edge~="top"]:not(#_){ padding-top: var(--rv-sp-y) !important; }');
    out.push(S + '[data-rv-space] [data-rv-space-edge~="bottom"]:not(#_){ padding-bottom: var(--rv-sp-y) !important; }');
    return out.join('\n') + '\n';
  }

  /* ---------- colour arithmetic (WCAG 2.x) ---------- */
  function parseColour(s) {
    s = String(s == null ? '' : s).trim().toLowerCase();
    var m;
    if ((m = /^#([0-9a-f]{3,8})$/.exec(s))) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) h = h.replace(/./g, function (c) { return c + c; });
      if (h.length !== 6 && h.length !== 8) return null;
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
    }
    /* what Chrome computes for contrast-color() and colour mixes: color(srgb …) or color(srgb-linear …), 0–1 each */
    if ((m = /^color\((srgb|srgb-linear)\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(s))) {
      var lin = m[1] === 'srgb-linear';
      var enc = function (v) { v = Math.max(0, Math.min(1, +v)); return Math.round(255 * (lin ? (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) : v)); };
      return [enc(m[2]), enc(m[3]), enc(m[4]), m[5] == null ? 1 : (m[6] ? +m[5] / 100 : +m[5])];
    }
    if ((m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(s))) {
      return [+m[1], +m[2], +m[3], m[4] == null ? 1 : (m[5] ? +m[4] / 100 : +m[4])];
    }
    /* what a browser answers for color-mix() and color(): color(srgb r g b / a), channels 0..1 */
    if ((m = /^color\(\s*srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(s))) {
      return [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] == null ? 1 : (m[5] ? +m[4] / 100 : +m[4])];
    }
    if (s === 'transparent') return [0, 0, 0, 0];
    return null;
  }
  function luminance(c) {
    return [c[0], c[1], c[2]].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce(function (s, v, i) { return s + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function contrast(a, b) {
    a = typeof a === 'string' ? parseColour(a) : a; b = typeof b === 'string' ? parseColour(b) : b;
    if (!a || !b) return 0;
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function over(fg, bg) {
    var a = fg[3] == null ? 1 : fg[3];
    return [0, 1, 2].map(function (i) { return fg[i] * a + bg[i] * (1 - a); }).concat([1]);
  }
  function mix(a, b, share) {       // share of a, 0..100, the rest b (color-mix in srgb)
    a = parseColour(a); b = parseColour(b);
    var t = share / 100;
    return [0, 1, 2].map(function (i) { return a[i] * t + b[i] * (1 - t); }).concat([1]);
  }

  /* ---------- which sections ---------- */
  function type(sec) { return (sec && sec.getAttribute && sec.getAttribute('data-rv-section')) || ''; }
  function has(sec, selector) { try { return !!sec.querySelector(selector); } catch (e) { return false; } }
  /* ETB2B's top bar and footer */
  function fixedSection(sec) {
    var t = type(sec);
    if (t === 'nav' || t === 'footer' || sec.hasAttribute('data-rv-etnav') || sec.hasAttribute('data-rv-et-footer')) return true;
    /* … or the section that only wraps one of them */
    return Array.prototype.some.call(sec.children || sec.childNodes || [], function (k) {
      return k.nodeType === 1 && (k.hasAttribute('data-rv-etnav') || k.hasAttribute('data-rv-et-footer'));
    });
  }
  /* the banner: a picture under a veil, its logo drawn for that tone */
  function bannerSection(sec) {
    var t = type(sec);
    return t === 'hero' || t === 'banner' || !!(sec.classList && sec.classList.contains('hero-root')) || has(sec, '.hero-root, [data-rv-logo-unit]');
  }
  function offered(sec) {
    return !!sec && !!sec.getAttribute && sec.hasAttribute('data-rv-section') && !fixedSection(sec) && !bannerSection(sec);
  }

  /* ---------- reading and writing the choice ---------- */
  function backgroundOf(sec) { var v = sec.getAttribute('data-rv-bg') || ''; return BACKGROUNDS.indexOf(v) !== -1 ? v : ''; }
  function spacingOf(sec) { var v = sec.getAttribute('data-rv-space') || ''; return SPACES.indexOf(v) !== -1 ? v : ''; }
  function each(sec, selector, fn) { Array.prototype.forEach.call(sec.querySelectorAll(selector), fn); }
  function used(root) { return !!root && (root.matches && root.matches('[data-rv-bg], [data-rv-space]') || has(root, '[data-rv-bg], [data-rv-space]')); }

  function clearBackground(sec) {
    sec.removeAttribute('data-rv-bg');
    each(sec, '[data-rv-bg-off]', function (n) { n.removeAttribute('data-rv-bg-off'); });
    each(sec, '[data-rv-ink]', function (n) { n.removeAttribute('data-rv-ink'); });
  }
  function clearSpacing(sec) {
    sec.removeAttribute('data-rv-space');
    sec.removeAttribute('data-rv-space-in');
    each(sec, '[data-rv-space-edge]', function (n) { n.removeAttribute('data-rv-space-edge'); });
  }

  function styleOf(win, el, pseudo) { return win.getComputedStyle(el, pseudo || null); }
  function shown(c) { return !!c && c[3] > 0.02; }
  function paints(cs) { return /url\(|gradient\(/.test(cs.backgroundImage || '') || shown(parseColour(cs.backgroundColor)); }
  function inFlow(win, el) {
    if (/^(STYLE|SCRIPT|TEMPLATE|LINK|META|NOSCRIPT)$/i.test(el.tagName) || el.hasAttribute('data-rv-editor') || el.hasAttribute('data-rv-ed-note')) return false;
    var cs = styleOf(win, el);
    return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed';
  }

  /* the layers a flat ground takes away: the picture behind the section when it is on a box inside it (host: what
     the editor's "Background picture" changes, or null) and the veils laid over it: empty boxes that cover most
     of the section and paint something. Read with the section as designed. */
  function pictureLayers(sec, win, host) {
    var out = [], whole = sec.getBoundingClientRect(), area = whole.width * whole.height;
    if (host && host !== sec) out.push(host);
    if (!area) return out;
    each(sec, '*', function (el) {
      if (out.indexOf(el) !== -1 || /\S/.test(el.textContent || '') || el.querySelector('img, svg, video, iframe, picture, canvas, input, button')) return;
      if (/^(IMG|SVG|VIDEO|IFRAME|PICTURE|CANVAS|STYLE|SCRIPT|TEMPLATE)$/i.test(el.tagName)) return;
      var cs = styleOf(win, el);
      if (cs.position !== 'absolute' && cs.position !== 'fixed') return;
      var r = el.getBoundingClientRect();
      if (r.width * r.height >= area * 0.6 && paints(cs)) out.push(el);
    });
    return out;
  }

  /* Words whose own colour does not read on the ground they now stand on take the section's text colour, or the
     ground's colour where that is the one that reads (a button that turned light under white words). Only where
     the ground under the words is known: a flat colour, the section's or a box's inside it. */
  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true;
    return false;
  }
  function groundUnder(el, sec, win) {
    for (var n = el; n; n = n.parentElement) {
      var cs = styleOf(win, n);
      if (n !== sec && /url\(|gradient\(/.test(cs.backgroundImage || '')) return null;      // a picture: not known
      var c = parseColour(cs.backgroundColor);
      if (c && c[3] >= 0.5) return c[3] >= 0.99 || n === sec ? [c[0], c[1], c[2], 1] : null;
      if (n === sec) return null;
    }
    return null;
  }
  function fixInk(sec, win) {
    each(sec, '[data-rv-ink]', function (n) { n.removeAttribute('data-rv-ink'); });
    var scs = styleOf(win, sec), text = parseColour(scs.color), ground = parseColour(scs.backgroundColor);
    if (!text || !ground || ground[3] < 0.99) return 0;
    var marked = 0;
    each(sec, '*', function (el) {
      if (/^(STYLE|SCRIPT|TEMPLATE|SVG|PATH|IMG|VIDEO|IFRAME)$/i.test(el.tagName) || !ownText(el)) return;
      if (el.closest('[data-rv-editor], [data-rv-ed-note], [data-rv-form-preview], [data-rv-ai-mark]')) return;
      var cs = styleOf(win, el), fg = parseColour(cs.color);
      if (!fg || fg[3] < 0.1) return;                       // words drawn another way (a gradient clipped to them)
      var bg = groundUnder(el, sec, win);
      if (!bg) return;
      var size = parseFloat(cs.fontSize) || 16, bold = (parseInt(cs.fontWeight, 10) || 400) >= 700;
      var need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
      if (contrast(over(fg, bg), bg) >= need) return;
      var asText = contrast(text, bg), asGround = contrast(ground, bg);
      var pick = asText >= asGround ? 'text' : 'ground';
      if (Math.max(asText, asGround) > contrast(over(fg, bg), bg)) { el.setAttribute('data-rv-ink', pick); marked++; }
    });
    return marked;
  }

  /* value: one of BACKGROUNDS, or '' for as designed. env: { win, host } — host: the element carrying the section's
     background picture as designed, when the caller knows one (canvas.backgroundHost). -> the value now set */
  function setBackground(sec, value, env) {
    env = env || {};
    var win = env.win || (sec.ownerDocument && sec.ownerDocument.defaultView);
    clearBackground(sec);
    if (BACKGROUNDS.indexOf(value) === -1) return '';
    var layers = win ? pictureLayers(sec, win, env.host || null) : [];
    sec.setAttribute('data-rv-bg', value);
    layers.forEach(function (el) { el.setAttribute('data-rv-bg-off', ''); });
    if (win) fixInk(sec, win);
    return value;
  }

  /* where the section keeps its space at one edge: the root, or the box inside it that carries the padding (the
     editor's ready-made designs, a real template's inner wrapper). Read with the section as designed. */
  function spaceBox(sec, win, edge) {
    var el = sec, prop = edge === 'top' ? 'paddingTop' : 'paddingBottom';
    for (var depth = 0; depth < 4; depth++) {
      if (parseFloat(styleOf(win, el)[prop]) >= 12) return el;
      var kids = Array.prototype.filter.call(el.children, function (k) { return inFlow(win, k); });
      var next = edge === 'top' ? kids[0] : kids[kids.length - 1];
      if (!next) break;
      /* the box must reach the section's edge: one held away from it (a margin, a heading before it) is not
         where the section's space is */
      var a = el.getBoundingClientRect(), b = next.getBoundingClientRect();
      if (Math.abs(edge === 'top' ? b.top - a.top : a.bottom - b.bottom) > 14) break;
      el = next;
    }
    return sec;
  }
  function addEdge(el, attr, edge) {
    var now = (el.getAttribute(attr) || '').split(/\s+/).filter(Boolean);
    if (now.indexOf(edge) === -1) now.push(edge);
    el.setAttribute(attr, now.sort().reverse().join(' '));       // "top bottom"
  }
  /* value: one of SPACES, or '' for as designed -> the value now set */
  function setSpacing(sec, value, env) {
    env = env || {};
    var win = env.win || (sec.ownerDocument && sec.ownerDocument.defaultView);
    clearSpacing(sec);
    if (SPACES.indexOf(value) === -1) return '';
    var boxes = win ? { top: spaceBox(sec, win, 'top'), bottom: spaceBox(sec, win, 'bottom') } : { top: sec, bottom: sec };
    sec.setAttribute('data-rv-space', value);
    ['top', 'bottom'].forEach(function (edge) {
      if (boxes[edge] === sec) return;
      addEdge(sec, 'data-rv-space-in', edge);
      addEdge(boxes[edge], 'data-rv-space-edge', edge);
    });
    return value;
  }

  /* a section designed again by the AI (old: the section it replaces): its spacing stays, found again in the new
     markup; its background goes, with whatever marks the AI copied over */
  function afterRedesign(old, fresh, env) {
    var space = old ? spacingOf(old) : '';
    clearBackground(fresh);
    setSpacing(fresh, space, env);
  }
  /* markup sent to the AI to design again: as designed, none of the marks */
  function strip(root) { clearBackground(root); clearSpacing(root); return root; }

  /* ---------- what the editor offers ----------
     page: { themed, dark, brand } — themed: the page's theme has its own grounds (--rv-bg); dark: the page is dark;
     brand: it has a brand colour. A themed page offers its own Page and Soft; any page the opposite of what it is
     (Dark on a light page, Light on a dark one), and both where the page has no theme to take Page from. */
  var LABELS = { page: 'Page', soft: 'Soft', brand: 'Brand', dark: 'Dark', light: 'Light' };
  var SPACE_LABELS = { compact: 'Compact', normal: 'Normal', roomy: 'Roomy' };
  function backgroundChoices(page) {
    page = page || {};
    var list = page.themed ? ['page', 'soft'] : [];
    /* Brand only where the theme says what reads on it (--rv-on-theme and the theme's own button colours): on a page
       with no theme its buttons and accents are often the brand colour itself, so a brand ground hid them ("Register
       now" read at 1:1 on a test page, 7 Dec 2026) */
    if (page.brand && page.themed) list.push('brand');
    if (!page.themed) list.push('light', 'dark'); else list.push(page.dark ? 'light' : 'dark');
    return list.map(function (id) { return { id: id, label: LABELS[id] }; });
  }
  function spacingChoices() { return SPACES.map(function (id) { return { id: id, label: SPACE_LABELS[id] }; }); }

  return {
    BACKGROUNDS: BACKGROUNDS, SPACES: SPACES, ATTRS: ATTRS, FIXED: FIXED, LABELS: LABELS, SPACE_LABELS: SPACE_LABELS,
    BRAND_ON_DARK: BRAND_ON_DARK, BRAND_ON_LIGHT: BRAND_ON_LIGHT, SPACE_BASE: SPACE_BASE, SPACE_FACTOR: SPACE_FACTOR,
    css: css, valueAllowed: valueAllowed, offered: offered, fixedSection: fixedSection, bannerSection: bannerSection,
    backgroundOf: backgroundOf, spacingOf: spacingOf, used: used,
    setBackground: setBackground, setSpacing: setSpacing, clearBackground: clearBackground, clearSpacing: clearSpacing,
    afterRedesign: afterRedesign, strip: strip, pictureLayers: pictureLayers, fixInk: fixInk, spaceBox: spaceBox,
    backgroundChoices: backgroundChoices, spacingChoices: spacingChoices,
    contrast: contrast, parseColour: parseColour, mix: mix, over: over, luminance: luminance
  };
});
