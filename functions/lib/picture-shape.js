/* A picture made for a frame has the frame's shape.

   WHY (owner, 16 Nov 2026: "the image dimension issue is still not fixed. AI has created a square image for a
   rectangular placeholder"). On ET DAVOS 2027, ETB2B AI was asked for a picture in Key Discussion Points, which had
   none. The picture was made 4:3 before the section was reworked around it, and the rework laid it out as a band
   three times as wide as tall, so the two armchairs it showed lost their seats. The 10 Nov fix (CISO Secufest) shaped
   a picture that takes an existing picture's place, but not one a rework adds, and the site's own first pictures were
   still made square (the picture model answers 1:1 when it is not told a shape, whatever the words say).

   HOW. The picture model takes ten shapes (gemini.js IMAGE_ASPECTS) and answers each only roughly: its "4:3" is
   1184 x 864 (2.8% off), its "21:9" 1536 x 672. So a picture is asked for in the supported shape nearest its frame
   and then cut, centred, to the frame's exact proportion. The page then shows the whole picture, and object-fit:
   cover in the frame has nothing left to cut.

     ASPECTS                 the shapes the picture model takes
     WORDS                   how a picture's prompt says each ("Landscape, 4:3.")
     LANDSCAPE               the shapes a banner may take (a banner is always wider than tall)
     FRAME_SHAPES            the shapes a frame that a rework adds may be given (not the very tall ones)
     DEFAULT_ASPECT          a picture whose frame is not known: 4:3, as the picture prompt has always said
     NEW_FRAME_ASPECT        a frame a rework adds, when the chat said no shape: 16:9, which sits well across the
                             section and in a column beside its text
     TOLERANCE               a picture this close to its frame's proportion (|log| of the two) is left whole
     ratioOf(aspect)         -> width / height; 0 for anything that is not one of ASPECTS
     isAspect(v)             -> true for one of ASPECTS
     nearest(w, h, list)     -> the shape in `list` (default ASPECTS) nearest w:h; '' without a size
     frameOf(w, h)           -> { w, h } whole numbers from 1 to 20000, or null: a frame's measured size, cleaned
     frameText(frame)        -> '1152:380' (the frame's size as the stored ask keeps it), '' for none
     frameFromText(v)        -> { w, h } from '1152:380' / { w, h } / an aspect '16:9', or null
     cssRatio(frame)         -> '1152 / 380' for CSS aspect-ratio; '' for none
     targetRatio(o)          -> the proportion a picture is cut to: o.frame's, else o.aspect's; 0 for none
     SITE_SHAPES             the shapes a site's own section picture is made in (landscape: a phone shows it at full
                             width, no taller than its rules allow)
     besideWords(text)       -> true when the layout puts its picture beside the words (a split) and nowhere else
     shapeForLayout(text)    -> the shape of a section's picture from the words of its planned layout: a band or a strip
                             21:9, a picture across the section 16:9, else 4:3 (site generation, before its code is
                             written; the code is then told to give the frame that shape)
     crop(bytes, ratio, o)   -> Promise<{ bytes, width, height, cropped, left, top, sourceWidth, sourceHeight }>: the
                                picture cut to exactly that proportion, in its own format (PNG stays lossless): centred,
                                or around o.focus { x, y } (0 to 1 across the picture, the point the Critic says the
                                picture is about: lib/picture-critic.js), held inside the picture. It never rejects: the
                                picture comes back as it was when it needs no cut or cannot be cut (no sharp on the
                                machine, bytes that are not a PNG, JPEG or WebP it can read), and the frame's
                                object-fit: cover does the rest. o.label names the picture in the log line (never its
                                bytes). left / top: where the cut starts in the picture it was cut from.
     focusIn(focus, cut)     -> the focus point as it falls in the cut picture ({ x, y }, 0 to 1), or null: what the page's
                                object-position is set from (editor-ai-picture.js place), so a phone frame keeps it too
   sharp is an optional native module (lib/pictures.js uses it the same way): looked up once, on first use. */
'use strict';

var ASPECTS = ['1:1', '5:4', '4:3', '3:2', '16:9', '21:9', '4:5', '3:4', '2:3', '9:16'];
var WORDS = { '1:1': 'Square, 1:1.', '5:4': 'Landscape, 5:4.', '4:3': 'Landscape, 4:3.', '3:2': 'Landscape, 3:2.', '16:9': 'Landscape, 16:9.',
  '21:9': 'Wide panorama, 21:9.', '4:5': 'Portrait, 4:5.', '3:4': 'Portrait, 3:4.', '2:3': 'Portrait, 2:3.', '9:16': 'Tall portrait, 9:16.' };
var LANDSCAPE = ['3:2', '16:9', '21:9'];
var FRAME_SHAPES = ['21:9', '16:9', '3:2', '4:3', '1:1', '4:5', '3:4'];
var DEFAULT_ASPECT = '4:3';
var NEW_FRAME_ASPECT = '16:9';
var TOLERANCE = 0.005;
var MAX_SIDE = 20000;
var MAX_INPUT_PIXELS = 60000000;

function isAspect(v) { return typeof v === 'string' && ASPECTS.indexOf(v) !== -1; }
function ratioOf(aspect) {
  if (!isAspect(aspect)) return 0;
  var x = aspect.split(':');
  return +x[0] / +x[1];
}
function nearest(w, h, list) {
  w = +w; h = +h;
  if (!(w > 0 && h > 0)) return '';
  var r = Math.log(w / h), best = '', gap = Infinity;
  (Array.isArray(list) && list.length ? list : ASPECTS).forEach(function (a) {
    if (!isAspect(a)) return;
    var d = Math.abs(Math.log(ratioOf(a)) - r);
    if (d < gap) { gap = d; best = a; }
  });
  return best;
}
function side(v) {
  var n = Math.round(+v);
  return n >= 1 && n <= MAX_SIDE ? n : 0;
}
function frameOf(w, h) {
  var a = side(w), b = side(h);
  return a && b ? { w: a, h: b } : null;
}
function frameText(f) {
  f = f && typeof f === 'object' ? frameOf(f.w, f.h) : null;
  return f ? f.w + ':' + f.h : '';
}
function frameFromText(v) {
  if (v && typeof v === 'object') return frameOf(v.w, v.h);
  var m = /^\s*(\d{1,5})\s*[:x\/]\s*(\d{1,5})\s*$/.exec(String(v == null ? '' : v));
  return m ? frameOf(m[1], m[2]) : null;
}
function cssRatio(f) {
  f = frameFromText(f);
  return f ? f.w + ' / ' + f.h : '';
}
function targetRatio(o) {
  o = o || {};
  var f = frameFromText(o.frame);
  if (f) return f.w / f.h;
  return ratioOf(o.aspect);
}

var SITE_SHAPES = ['21:9', '16:9', '4:3'];
/* the picture beside the words (a split, a column of it); a picture as a band or a strip; a picture across the
   section — read from what the layout says of the picture itself ("a band of four numbers" holds no picture) */
var PIC_WORD = '(?:photo|photograph|picture|image|plate|visual)';
var BESIDE_RE = /\bsplit\b|\bbeside\b|\bside[- ]by[- ]side\b|\btwo[- ]column\b|\bcolumns?\b|\b(?:photo|picture|image)[- ](?:left|right)\b|\b(?:left|right)[- ](?:photo|picture|image)\b/i;
var BAND_RE = new RegExp('\\b(?:band|strip|panorama|panoramic|ribbon)\\b[^.]{0,40}\\b' + PIC_WORD + '\\b|\\b' + PIC_WORD + '\\b[^.]{0,40}\\b(?:band|strip|panorama|panoramic|ribbon)\\b', 'i');
var ACROSS_RE = new RegExp('\\b(?:full[- ]width|full[- ]bleed|edge[- ]to[- ]edge|wide|widescreen|lead|banner|backdrop|cover)\\b[^.]{0,30}\\b' + PIC_WORD + '\\b|\\b' + PIC_WORD + '\\b[^.]{0,30}\\b(?:across|spanning)\\b', 'i');
/* a picture that stands on its own in the layout — above or under the content, behind the words, as a band or across
   the section — and not beside the words. A picture drawn by code is never used so (api-generate.js
   drawMissingPictures): large and alone it reads as a placeholder; framed beside the words it reads as meant. */
var ALONE_RE = new RegExp('\\b' + PIC_WORD + 's?\\b[^.]{0,40}\\b(?:above|over|atop|on top|behind|under|below|beneath|background)\\b|\\b(?:above|over|atop|on top|behind|under|below|beneath|background|backed by|topped by|headed by)\\b[^.]{0,40}\\b' + PIC_WORD + 's?\\b', 'i');
function besideWords(text) {
  var t = String(text == null ? '' : text);
  return BESIDE_RE.test(t) && !BAND_RE.test(t) && !ACROSS_RE.test(t) && !ALONE_RE.test(t);
}
function shapeForLayout(text) {
  var t = String(text == null ? '' : text);
  if (BESIDE_RE.test(t)) return DEFAULT_ASPECT;
  if (BAND_RE.test(t)) return '21:9';
  if (ACROSS_RE.test(t)) return '16:9';
  return DEFAULT_ASPECT;
}

var sharpModule;
function loadSharp() {
  if (sharpModule === undefined) {
    try { sharpModule = require('sharp'); } catch (e) {
      sharpModule = null;
      console.error('picture-shape: pictures cannot be cut to their frame here (sharp) — ' + e.message);
    }
  }
  return sharpModule;
}

/* a focus point, cleaned: { x, y } each from 0 to 1, or null */
function focusOf(v) {
  if (!v || typeof v !== 'object') return null;
  var x = +v.x, y = +v.y;
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x: x, y: y } : null;
}
/* the focus of the picture a cut came from, as it falls in the cut: object-position's percentages */
function focusIn(focus, cut) {
  var f = focusOf(focus);
  if (!f || !cut || !(cut.sourceWidth > 0 && cut.sourceHeight > 0 && cut.width > 0 && cut.height > 0)) return null;
  function at(v) { return Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000; }
  return { x: at((f.x * cut.sourceWidth - (cut.left || 0)) / cut.width), y: at((f.y * cut.sourceHeight - (cut.top || 0)) / cut.height) };
}

function crop(bytes, ratio, o) {
  o = o || {};
  var same = { bytes: bytes, width: 0, height: 0, cropped: false };
  ratio = +ratio;
  if (!Buffer.isBuffer(bytes) || !bytes.length || !(ratio > 0) || !isFinite(ratio)) return Promise.resolve(same);
  var sharp = loadSharp();
  if (!sharp) return Promise.resolve(same);
  var input = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' };
  return Promise.resolve().then(function () {
    return sharp(bytes, input).metadata();
  }).then(function (meta) {
    if (!meta || ['png', 'jpeg', 'webp'].indexOf(meta.format) === -1 || (meta.pages || 1) > 1) return same;
    var turned = (meta.orientation || 1) >= 5;
    var w = turned ? meta.height : meta.width, h = turned ? meta.width : meta.height;
    if (!(w > 0 && h > 0)) return same;
    if (Math.abs(Math.log((w / h) / ratio)) <= TOLERANCE) return { bytes: bytes, width: w, height: h, cropped: false, left: 0, top: 0, sourceWidth: w, sourceHeight: h };
    var cw = w, ch = h;
    if (w / h > ratio) cw = Math.max(1, Math.min(w, Math.round(h * ratio)));
    else ch = Math.max(1, Math.min(h, Math.round(w / ratio)));
    /* centred, or around the focus point, never past the picture's own edges */
    var f = focusOf(o.focus);
    var left = f ? Math.round(f.x * w - cw / 2) : Math.floor((w - cw) / 2), top = f ? Math.round(f.y * h - ch / 2) : Math.floor((h - ch) / 2);
    left = Math.max(0, Math.min(w - cw, left));
    top = Math.max(0, Math.min(h - ch, top));
    var pipe = sharp(bytes, input).rotate().extract({ left: left, top: top, width: cw, height: ch });
    pipe = meta.format === 'jpeg' ? pipe.jpeg({ quality: 92 }) : meta.format === 'webp' ? pipe.webp({ quality: 92 }) : pipe.png();
    return pipe.toBuffer().then(function (out) { return { bytes: out, width: cw, height: ch, cropped: true, left: left, top: top, sourceWidth: w, sourceHeight: h }; });
  }).catch(function (err) {
    console.error('picture-shape: ' + (o.label || 'a picture') + ' could not be cut to its frame — ' + (err && err.message));
    return same;
  });
}

/* Bands inside a made picture (owner, 19 Dec 2026: two section pictures on real sites came back letterboxed — a solid
   black band across the top, or top and bottom — and the picture check let them through). Found by measuring, never
   by another AI call: a band is a run of whole rows (or columns) from an edge, at least BAND_MIN of that side, every
   one flat and of ONE very dark or very light colour, with the picture itself — not more of that colour — right
   behind it. A picture that is simply dark (a night sky: not flat, no step) or an illustration on a white ground (the
   ground goes on beside the subject: no step) is never touched. The bands are cut off BEFORE the picture is cut to its
   frame; when less than BAND_KEEP of the picture is left it is not usable (tooSmall) and is made again (withoutBands).
   -> Promise<{ bytes, trimmed, tooSmall, colour ('black' | 'white' | ''), left, top, width, height }>; sharp missing,
   or a picture that cannot be read = unchanged. o: { label, sharp (tests: null = sharp missing) } */
var BAND_MIN = 0.03, BAND_KEEP = 0.6, BAND_DARK = 20, BAND_LIGHT = 235, BAND_FLAT = 12, BAND_STEP = 24, BAND_SCAN = 0.45, BAND_MARGIN = 2;
function trimBands(bytes, o) {
  o = o || {};
  var same = { bytes: bytes, trimmed: false, tooSmall: false, colour: '' };
  if (!Buffer.isBuffer(bytes) || !bytes.length) return Promise.resolve(same);
  var sharp = o.sharp !== undefined ? o.sharp : loadSharp();
  if (!sharp) return Promise.resolve(same);
  var input = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }, format = '';
  return Promise.resolve().then(function () {
    return sharp(bytes, input).metadata();
  }).then(function (meta) {
    if (!meta || ['png', 'jpeg', 'webp'].indexOf(meta.format) === -1 || (meta.pages || 1) > 1) return same;
    format = meta.format;
    return sharp(bytes, input).rotate().removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }).then(function (got) {
      var px = got.data, w = got.info.width, h = got.info.height, ch = got.info.channels;
      if (!(w >= 32 && h >= 32) || ch < 3) return same;
      /* how far pixel (x, y) is from colour c: the largest difference of its three channels */
      function far(x, y, c) {
        var i = (y * w + x) * ch;
        return Math.max(Math.abs(px[i] - c[0]), Math.abs(px[i + 1] - c[1]), Math.abs(px[i + 2] - c[2]));
      }
      /* line k of a side, counted inwards from its edge: its length, and its pixel n */
      function lineOf(side, k) {
        if (side === 'top') return { n: w, at: function (n) { return [n, k]; } };
        if (side === 'bottom') return { n: w, at: function (n) { return [n, h - 1 - k]; } };
        if (side === 'left') return { n: h, at: function (n) { return [k, n]; } };
        return { n: h, at: function (n) { return [w - 1 - k, n]; } };
      }
      /* the band at one side: { n: its lines, c: its colour }, n 0 when there is none */
      function band(side) {
        var deep = side === 'top' || side === 'bottom' ? h : w, first = lineOf(side, 0), sum = [0, 0, 0], n, p, i;
        for (n = 0; n < first.n; n++) { p = first.at(n); i = (p[1] * w + p[0]) * ch; sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; }
        var c = sum.map(function (v) { return v / first.n; });
        var dark = c.every(function (v) { return v <= BAND_DARK; }), light = c.every(function (v) { return v >= BAND_LIGHT; });
        if (!dark && !light) return { n: 0, c: c };
        var limit = Math.floor(deep * BAND_SCAN), k = 0;
        for (; k <= limit; k++) {
          var line = lineOf(side, k), off = 0, allowed = line.n * 0.005;
          for (n = 0; n < line.n && off <= allowed; n++) { p = line.at(n); if (far(p[0], p[1], c) > BAND_FLAT) off++; }
          if (off > allowed) break;
        }
        /* too thin to be a band, or it never ended (a picture that is that colour all over) */
        if (k < Math.ceil(deep * BAND_MIN) || k > limit) return { n: 0, c: c };
        return { n: k + BAND_MARGIN, c: c, dark: dark };
      }
      var b = { top: band('top'), bottom: band('bottom'), left: band('left'), right: band('right') };
      /* the step: just inside a band, across the whole picture, most of the line is the picture and not more of the
         band's colour (a white ground beside a subject, a black night go on: no step, not a band) */
      function steps(side) {
        var line = lineOf(side, b[side].n + 3), same2 = 0, n, p;
        for (n = 0; n < line.n; n++) { p = line.at(n); if (far(p[0], p[1], b[side].c) <= BAND_STEP) same2++; }
        return same2 < line.n * 0.5;
      }
      var real = {};
      ['top', 'bottom', 'left', 'right'].forEach(function (side) { real[side] = b[side].n > 0 && steps(side); });
      var cut = { top: real.top ? b.top.n : 0, bottom: real.bottom ? b.bottom.n : 0, left: real.left ? b.left.n : 0, right: real.right ? b.right.n : 0 };
      if (!cut.top && !cut.bottom && !cut.left && !cut.right) return same;
      var cw = w - cut.left - cut.right, chh = h - cut.top - cut.bottom;
      var colour = ['top', 'bottom', 'left', 'right'].some(function (side) { return real[side] && b[side].dark; }) ? 'black' : 'white';
      if (!(cw > 0 && chh > 0) || cw * chh < w * h * BAND_KEEP) return { bytes: bytes, trimmed: false, tooSmall: true, colour: colour };
      var pipe = sharp(bytes, input).rotate().extract({ left: cut.left, top: cut.top, width: cw, height: chh });
      pipe = format === 'jpeg' ? pipe.jpeg({ quality: 92 }) : format === 'webp' ? pipe.webp({ quality: 92 }) : pipe.png();
      return pipe.toBuffer().then(function (out) { return { bytes: out, trimmed: true, tooSmall: false, colour: colour, left: cut.left, top: cut.top, width: cw, height: chh }; });
    });
  }).catch(function (err) {
    console.error('picture-shape: ' + (o.label || 'a picture') + ' could not be looked at for bands — ' + (err && err.message));
    return same;
  });
}
/* A picture made without bands: once(text) -> Promise<{ raw: Buffer } | { error }> makes one; its bands are cut off,
   and one that is mostly bands is made once more, told so, while there is time (o.deadlineAt, o.needsMs); still mostly
   bands = { error, refused: ['bands'] }, which the caller treats as any refused picture. -> Promise<{ raw } | { error }>
   o: { label, deadlineAt, needsMs, sharp } */
var BAND_LINE = 'The picture fills its whole frame from edge to edge: no black or white bars, bands, borders or letterboxing at the top, bottom or sides.';
function withoutBands(once, text, o) {
  o = o || {};
  var label = o.label || 'the picture';
  return Promise.resolve(once(text)).then(function (got) {
    if (!got || got.error || !got.raw) return got || { error: 'not made' };
    return trimBands(got.raw, o).then(function (t) {
      if (!t.tooSmall) return { raw: t.bytes, trimmed: t.trimmed };
      if (o.deadlineAt && o.deadlineAt - Date.now() < (o.needsMs || 60000)) return { error: label + ' had ' + t.colour + ' bands in it, and there was no time to make it again', refused: ['bands'] };
      console.warn('picture-shape: ' + label + ' had ' + t.colour + ' bands in it; made once more');
      return Promise.resolve(once(text + ' ' + BAND_LINE)).then(function (again) {
        if (!again || again.error || !again.raw) return again || { error: 'not made' };
        return trimBands(again.raw, o).then(function (t2) {
          if (t2.tooSmall) return { error: label + ' had ' + t2.colour + ' bands in it twice', refused: ['bands'] };
          return { raw: t2.bytes, trimmed: t2.trimmed };
        });
      });
    });
  });
}

module.exports = {
  ASPECTS: ASPECTS, WORDS: WORDS, LANDSCAPE: LANDSCAPE, FRAME_SHAPES: FRAME_SHAPES, DEFAULT_ASPECT: DEFAULT_ASPECT,
  NEW_FRAME_ASPECT: NEW_FRAME_ASPECT, TOLERANCE: TOLERANCE,
  isAspect: isAspect, ratioOf: ratioOf, nearest: nearest, frameOf: frameOf, frameText: frameText, frameFromText: frameFromText,
  cssRatio: cssRatio, targetRatio: targetRatio, crop: crop, SITE_SHAPES: SITE_SHAPES, shapeForLayout: shapeForLayout, besideWords: besideWords,
  /* the advanced picture assistant (W2, 16 Nov 2026): a cut around the Critic's focus point */
  focusOf: focusOf, focusIn: focusIn,
  /* bands inside a made picture (19 Dec 2026) */
  trimBands: trimBands, withoutBands: withoutBands, BAND_LINE: BAND_LINE, BAND_KEEP: BAND_KEEP, BAND_MIN: BAND_MIN
};
