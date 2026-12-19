/* A section picture DRAWN BY CODE, for when the one the picture model made was refused or never came.

   WHY (the owner, 19 Dec 2026: "only header image is being designed and rest entire website is text only"). The plan
   asks for six section pictures, and the picture check refused most of them (a league site kept 0 of 5: lettering,
   logos), so the sections were laid out without one. A section whose planned picture is lost now still gets a visual:
   an abstract composition in the site's own colours, drawn here — never by a model — so it can hold no words, no
   people and no logo, and costs nothing.

   HOW. Five compositions, each of two or three tones of the palette on a quiet ground (the page's surface, tinted
   with the theme colour; dark on a dark site, light on a light one), with the accent colour used once, thinly:
     arcs    broad concentric rings rising from a lower corner
     band    one wide diagonal band with a thin line beside it, and a small field of dots
     orbs    two or three large soft discs that overlap, and one fine ring
     grid    an even field of dots, with a large disc and a half disc set on it
     waves   three slow hills, one behind another, from the foot of the picture
   The composition is chosen by a hash of the event's id and the section's id (the same section always gets the same
   picture), stepping to the next one when the caller says which are already taken beside it (o.avoid), so neighbours
   differ; the hash also mirrors it and shifts its parts a little. Built as SVG (shapes and gradients only: there is no
   <text> element to draw a word with) and rendered with sharp to a JPEG of the frame's shape.

     COMPOSITIONS                 the five names
     SIZES                        shape -> [width, height] in pixels
     pick(eventId, sectionId, avoid) -> a composition's name
     palette(design)              -> { dark, ground, ground2, tone1, tone2, tone3, accent } hex colours
     svg(o)                       -> the SVG text. o: { eventId, sectionId, design, shape, avoid, composition }
     draw(o)                      -> Promise<{ bytes (JPEG), width, height, composition, type: 'image/jpeg' }>; rejects
                                     when sharp is not on the machine (the caller then lays the section out without one)
   sharp is an optional native module (lib/pictures.js uses it the same way). */
'use strict';

var COMPOSITIONS = ['arcs', 'band', 'orbs', 'grid', 'waves'];
var SIZES = { '4:3': [1600, 1200], '3:2': [1620, 1080], '16:9': [1600, 900], '21:9': [1680, 720], '1:1': [1200, 1200] };
var DEFAULT_SHAPE = '4:3';

function hash(text) {
  var h = 2166136261, s = String(text || '');
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function pick(eventId, sectionId, avoid) {
  var taken = (avoid || []).filter(function (c, i, a) { return COMPOSITIONS.indexOf(c) !== -1 && a.indexOf(c) === i; });
  var at = hash(String(eventId || '') + '/' + String(sectionId || '')) % COMPOSITIONS.length;
  for (var i = 0; i < COMPOSITIONS.length && taken.length < COMPOSITIONS.length; i++) {
    var c = COMPOSITIONS[(at + i) % COMPOSITIONS.length];
    if (taken.indexOf(c) === -1) return c;
  }
  return COMPOSITIONS[at];
}

function rgb(hex, fallback) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return fallback ? rgb(fallback) : [128, 128, 128];
  var n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hex(c) { return '#' + c.map(function (v) { var s = Math.max(0, Math.min(255, Math.round(v))).toString(16); return s.length < 2 ? '0' + s : s; }).join(''); }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function luma(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }

/* the site's own colours, as few quiet tones: the ground is the page's surface with a breath of the theme colour; the
   shapes are the theme colour let into the ground by degrees; the accent is kept whole, for one thin mark */
function palette(design) {
  var d = design || {};
  var theme = rgb(d.themeColor, '#1f3a5f'), accent = rgb(d.accentColor, d.themeColor || '#c8a04a');
  var dark = d.mode === 'dark' || (d.mode !== 'light' && /^#?[0-9a-f]{6}$/i.test(String(d.backgroundColor || '')) && luma(rgb(d.backgroundColor)) < 0.4);
  var base = rgb(d.surfaceColor || d.backgroundColor, dark ? '#10141c' : '#f5f3ee');
  /* a ground of the wrong lightness for the mode (a half-filled design) is put right, so the picture sits in the page */
  if (dark && luma(base) > 0.45) base = [16, 20, 28];
  if (!dark && luma(base) < 0.55) base = [245, 243, 238];
  var ground = mix(base, theme, dark ? 0.16 : 0.07), ground2 = mix(base, theme, dark ? 0.30 : 0.16);
  return {
    dark: dark, ground: hex(ground), ground2: hex(ground2),
    tone1: hex(mix(base, theme, dark ? 0.46 : 0.30)), tone2: hex(mix(base, theme, dark ? 0.66 : 0.55)), tone3: hex(mix(base, theme, dark ? 0.86 : 0.85)),
    accent: hex(accent)
  };
}

function n(v) { return String(Math.round(v * 10) / 10); }

var DRAW = {
  arcs: function (W, H, p, r) {
    var cx = W * (0.80 + r(0) * 0.12), cy = H * (1.02 + r(1) * 0.10), u = Math.max(W, H) * 0.115, out = '';
    [[7.2, p.tone1, 0.55], [5.6, p.tone1, 0.9], [4.0, p.tone2, 0.9], [2.4, p.tone3, 0.92]].forEach(function (a) {
      out += '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(u * a[0]) + '" fill="none" stroke="' + a[1] + '" stroke-opacity="' + a[2] + '" stroke-width="' + n(u * 1.02) + '"/>';
    });
    out += '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(u * 3.2) + '" fill="none" stroke="' + p.accent + '" stroke-width="' + n(Math.max(3, H * 0.006)) + '"/>';
    out += '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(u * 1.05) + '" fill="' + p.ground2 + '"/>';
    return out;
  },
  band: function (W, H, p, r) {
    var x = W * (0.34 + r(0) * 0.14), w = W * 0.30, lean = H * 0.62, g = Math.max(3, H * 0.006), out = '';
    out += '<polygon points="' + [n(x + lean) + ',0', n(x + lean + w) + ',0', n(x + w) + ',' + H, n(x) + ',' + H].join(' ') + '" fill="url(#gb)"/>';
    out += '<polygon points="' + [n(x + lean + w * 1.18) + ',0', n(x + lean + w * 1.52) + ',0', n(x + w * 1.52) + ',' + H, n(x + w * 1.18) + ',' + H].join(' ') + '" fill="' + p.tone1 + '" fill-opacity="0.7"/>';
    out += '<line x1="' + n(x + lean - w * 0.16) + '" y1="0" x2="' + n(x - w * 0.16) + '" y2="' + H + '" stroke="' + p.accent + '" stroke-width="' + n(g) + '"/>';
    out += dots(W * 0.06, H * (0.12 + r(1) * 0.1), 7, 5, Math.min(W, H) * 0.045, Math.min(W, H) * 0.0075, p.tone2, 0.8);
    return out;
  },
  orbs: function (W, H, p, r) {
    var m = Math.min(W, H), out = '';
    out += '<circle cx="' + n(W * (0.30 + r(0) * 0.08)) + '" cy="' + n(H * 0.62) + '" r="' + n(m * 0.52) + '" fill="url(#go1)"/>';
    out += '<circle cx="' + n(W * (0.66 + r(1) * 0.08)) + '" cy="' + n(H * 0.36) + '" r="' + n(m * 0.40) + '" fill="url(#go2)"/>';
    out += '<circle cx="' + n(W * 0.86) + '" cy="' + n(H * 0.84) + '" r="' + n(m * 0.20) + '" fill="' + p.tone1 + '" fill-opacity="0.85"/>';
    out += '<circle cx="' + n(W * (0.66 + r(1) * 0.08)) + '" cy="' + n(H * 0.36) + '" r="' + n(m * 0.47) + '" fill="none" stroke="' + p.accent + '" stroke-width="' + n(Math.max(3, H * 0.005)) + '"/>';
    return out;
  },
  grid: function (W, H, p, r) {
    var m = Math.min(W, H), step = m * 0.062, out = '';
    out += dots(step * 0.9, step * 0.9, Math.ceil(W / step), Math.ceil(H / step), step, m * 0.0085, p.tone1, 0.9);
    out += '<circle cx="' + n(W * (0.68 + r(0) * 0.08)) + '" cy="' + n(H * 0.46) + '" r="' + n(m * 0.34) + '" fill="url(#gb)"/>';
    var hx = W * (0.26 + r(1) * 0.06), hy = H * 0.78, hr = m * 0.24;
    out += '<path d="M ' + n(hx - hr) + ' ' + n(hy) + ' A ' + n(hr) + ' ' + n(hr) + ' 0 0 1 ' + n(hx + hr) + ' ' + n(hy) + ' Z" fill="' + p.tone1 + '"/>';
    out += '<line x1="' + n(hx - hr) + '" y1="' + n(hy + m * 0.03) + '" x2="' + n(hx + hr) + '" y2="' + n(hy + m * 0.03) + '" stroke="' + p.accent + '" stroke-width="' + n(Math.max(3, H * 0.006)) + '"/>';
    return out;
  },
  waves: function (W, H, p, r) {
    var out = '';
    function hill(top, amp, shift, fill, op) {
      var y = H * top, a = H * amp, s = W * shift;
      return '<path d="M 0 ' + n(y) + ' C ' + n(W * 0.22 + s) + ' ' + n(y - a) + ', ' + n(W * 0.42 + s) + ' ' + n(y + a) + ', ' + n(W * 0.62) + ' ' + n(y) +
        ' S ' + n(W * 0.9 + s) + ' ' + n(y - a) + ', ' + W + ' ' + n(y - a * 0.2) + ' L ' + W + ' ' + H + ' L 0 ' + H + ' Z" fill="' + fill + '" fill-opacity="' + op + '"/>';
    }
    out += '<circle cx="' + n(W * (0.70 + r(0) * 0.1)) + '" cy="' + n(H * 0.30) + '" r="' + n(Math.min(W, H) * 0.13) + '" fill="none" stroke="' + p.accent + '" stroke-width="' + n(Math.max(3, H * 0.006)) + '"/>';
    out += hill(0.50, 0.14, r(1) * 0.06, p.tone1, 0.9);
    out += hill(0.66, 0.11, -0.05, p.tone2, 0.92);
    out += hill(0.83, 0.08, 0.04, p.tone3, 0.95);
    return out;
  }
};
function dots(x0, y0, cols, rows, step, rad, fill, op) {
  var out = '<g fill="' + fill + '" fill-opacity="' + op + '">';
  for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++) out += '<circle cx="' + n(x0 + i * step) + '" cy="' + n(y0 + j * step) + '" r="' + n(rad) + '"/>';
  return out + '</g>';
}

function svg(o) {
  o = o || {};
  var size = SIZES[o.shape] || SIZES[DEFAULT_SHAPE], W = size[0], H = size[1];
  var p = palette(o.design), seed = hash(String(o.eventId || '') + '/' + String(o.sectionId || '') + '#');
  var composition = COMPOSITIONS.indexOf(o.composition) !== -1 ? o.composition : pick(o.eventId, o.sectionId, o.avoid);
  /* small shifts from the hash, each 0 to 1: the same composition on two sites is not the same picture */
  function r(i) { return ((seed >>> (i * 7 + 3)) & 127) / 127; }
  var mirror = (seed & 1) === 1;
  var defs = '<defs>' +
    '<linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p.ground + '"/><stop offset="1" stop-color="' + p.ground2 + '"/></linearGradient>' +
    '<linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + p.tone3 + '"/><stop offset="1" stop-color="' + p.tone2 + '"/></linearGradient>' +
    '<radialGradient id="go1" cx="0.38" cy="0.34" r="0.75"><stop offset="0" stop-color="' + p.tone2 + '"/><stop offset="1" stop-color="' + p.tone1 + '"/></radialGradient>' +
    '<radialGradient id="go2" cx="0.38" cy="0.34" r="0.75"><stop offset="0" stop-color="' + p.tone3 + '" stop-opacity="0.95"/><stop offset="1" stop-color="' + p.tone2 + '" stop-opacity="0.9"/></radialGradient>' +
    '</defs>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" data-composition="' + composition + '">' + defs +
    '<rect width="' + W + '" height="' + H + '" fill="url(#gg)"/>' +
    '<g' + (mirror ? ' transform="translate(' + W + ' 0) scale(-1 1)"' : '') + '>' + DRAW[composition](W, H, p, r) + '</g></svg>';
}

function draw(o) {
  o = o || {};
  var size = SIZES[o.shape] || SIZES[DEFAULT_SHAPE];
  var composition = COMPOSITIONS.indexOf(o.composition) !== -1 ? o.composition : pick(o.eventId, o.sectionId, o.avoid);
  return Promise.resolve().then(function () {
    var sharp = require('sharp');
    var text = svg(Object.assign({}, o, { composition: composition }));
    return sharp(Buffer.from(text, 'utf8')).resize(size[0], size[1], { fit: 'fill' }).flatten({ background: palette(o.design).ground }).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer();
  }).then(function (bytes) { return { bytes: bytes, width: size[0], height: size[1], composition: composition, type: 'image/jpeg' }; });
}

module.exports = { COMPOSITIONS: COMPOSITIONS, SIZES: SIZES, pick: pick, palette: palette, svg: svg, draw: draw };
