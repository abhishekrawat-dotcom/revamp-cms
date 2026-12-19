/* node functions/lib/picture-bands.test.js — bands inside a made picture are cut off before it is cut to its frame
   (lib/picture-shape.js trimBands, withoutBands). The owner, 19 Dec 2026: two section pictures on real sites had a solid
   black band across the top (letterbox) and the picture check let them through. Pictures are made here with sharp.
   No network, no AI. */
'use strict';
var shape = require('./picture-shape');
var failures = [], checks = 0;
function check(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail) : '')); }

(async function () {
  var some = Buffer.from('not a picture at all');
  var none = await shape.trimBands(some, { sharp: null });
  check(none.bytes === some && !none.trimmed && !none.tooSmall, 'sharp missing: the picture is unchanged');
  var passed = await shape.withoutBands(function () { return Promise.resolve({ raw: some }); }, 'a hall', { sharp: null });
  check(passed.raw === some && !passed.error, 'sharp missing: a made picture goes on as it is');
  var bad = await shape.trimBands(some);
  check(bad.bytes === some && !bad.trimmed && !bad.tooSmall, 'what is not a picture is unchanged');
  var failed = await shape.withoutBands(function () { return Promise.resolve({ error: 'busy' }); }, 'a hall', {});
  check(failed.error === 'busy', 'a picture that was not made stays an error');

  var sharp = null;
  try { sharp = require('sharp'); } catch (e) { sharp = null; }
  if (!sharp) {
    console.log('picture-bands: sharp is not on this machine; the bands themselves are not checked here');
  } else {
    var W = 800, H = 600;
    /* a busy picture: a colour gradient with noise, never flat */
    function scene(w, h, dark) {
      var d = Buffer.alloc(w * h * 3), seed = 7;
      function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 3, n = rnd() * 30;
        if (dark) { d[i] = Math.min(255, 2 + n * 0.5 + y / h * 14); d[i + 1] = Math.min(255, 3 + n * 0.5 + y / h * 18); d[i + 2] = Math.min(255, 8 + n + y / h * 40); }
        else { d[i] = 60 + x / w * 150 + n; d[i + 1] = 90 + y / h * 100 + n; d[i + 2] = 140 + n; }
      }
      return sharp(d, { raw: { width: w, height: h, channels: 3 } });
    }
    function flat(w, h, v) { return sharp({ create: { width: w, height: h, channels: 3, background: { r: v, g: v, b: v } } }).png().toBuffer(); }
    async function banded(o, fmt) {
      var layers = [];
      if (o.top) layers.push({ input: await flat(W, o.top, o.v || 0), left: 0, top: 0 });
      if (o.bottom) layers.push({ input: await flat(W, o.bottom, o.v || 0), left: 0, top: H - o.bottom });
      if (o.left) layers.push({ input: await flat(o.left, H, o.v || 0), left: 0, top: 0 });
      if (o.right) layers.push({ input: await flat(o.right, H, o.v || 0), left: W - o.right, top: 0 });
      var p = sharp(await scene(W, H).png().toBuffer()).composite(layers);
      return fmt === 'jpeg' ? p.jpeg({ quality: 85 }).toBuffer() : p.png().toBuffer();
    }
    async function sizeOf(buf) { var m = await sharp(buf).metadata(); return [m.width, m.height, m.format]; }
    /* the darkest line mean left at the top of a picture: no band is left when it is well above black */
    async function topMean(buf) {
      var r = await sharp(buf).raw().toBuffer({ resolveWithObject: true }), s = 0, n = r.info.width * r.info.channels;
      for (var i = 0; i < n; i++) s += r.data[i];
      return s / n;
    }

    var plain = await scene(W, H).png().toBuffer();
    var t0 = await shape.trimBands(plain);
    check(t0.bytes === plain && !t0.trimmed && !t0.tooSmall, 'a picture without bands is untouched');

    var top = await banded({ top: 70 });
    var t1 = await shape.trimBands(top), s1 = await sizeOf(t1.bytes);
    check(t1.trimmed && !t1.tooSmall && t1.colour === 'black', 'a black band across the top is found', t1.colour);
    check(s1[0] === W && s1[1] <= H - 70 && s1[1] >= H - 70 - 4 && s1[2] === 'png', 'the top band is cut off, and little else', s1);
    check(t1.top >= 70 && t1.left === 0 && (await topMean(t1.bytes)) > 60, 'no black is left at the top', [t1.top, await topMean(t1.bytes)]);

    var both = await banded({ top: 50, bottom: 50 }, 'jpeg');
    var t2 = await shape.trimBands(both), s2 = await sizeOf(t2.bytes);
    check(t2.trimmed && s2[0] === W && s2[1] <= H - 100 && s2[1] >= H - 100 - 8 && s2[2] === 'jpeg', 'top and bottom bands of a JPEG are cut off, and it stays a JPEG', s2);
    check((await topMean(t2.bytes)) > 60, 'no black is left at the top of the JPEG', await topMean(t2.bytes));

    var sides = await banded({ left: 60, right: 60, v: 252 });
    var t3 = await shape.trimBands(sides), s3 = await sizeOf(t3.bytes);
    check(t3.trimmed && t3.colour === 'white' && s3[1] === H && s3[0] <= W - 120 && s3[0] >= W - 120 - 8, 'white bands at the sides are cut off', [t3.colour, s3]);

    var thin = await banded({ top: 8 });
    var t4 = await shape.trimBands(thin);
    check(t4.bytes === thin && !t4.trimmed, 'a line thinner than 3% of the height is not a band');

    var night = await scene(W, H, true).png().toBuffer();
    var t5 = await shape.trimBands(night);
    check(t5.bytes === night && !t5.trimmed && !t5.tooSmall, 'a dark night picture is untouched');
    /* a night sky that is pure black at the top and slowly lightens: flat rows, but no step */
    var g = Buffer.alloc(W * H * 3);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var v = Math.max(0, Math.round((y - 150) / 8)); g[(y * W + x) * 3] = v; g[(y * W + x) * 3 + 1] = v; g[(y * W + x) * 3 + 2] = Math.min(255, v * 2); }
    var fade = await sharp(g, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
    var t6 = await shape.trimBands(fade);
    check(t6.bytes === fade && !t6.trimmed && !t6.tooSmall, 'a black sky that lightens slowly is untouched (no step)');
    var black = await flat(W, H, 0), t7 = await shape.trimBands(black);
    check(t7.bytes === black && !t7.trimmed && !t7.tooSmall, 'a picture that is black all over is untouched');

    /* an illustration on a white ground: the ground goes on beside the subject, so it is not a band */
    var drawn = await sharp(await flat(W, H, 255)).composite([{ input: await scene(300, 300).png().toBuffer(), left: 250, top: 150 }]).png().toBuffer();
    var t8 = await shape.trimBands(drawn);
    check(t8.bytes === drawn && !t8.trimmed && !t8.tooSmall, 'an illustration on a white ground is untouched');

    var mostly = await banded({ top: 140, bottom: 140 });
    var t9 = await shape.trimBands(mostly);
    check(t9.tooSmall && !t9.trimmed && t9.bytes === mostly && t9.colour === 'black', 'bands that leave less than 60% of the picture: not usable', t9.tooSmall);

    /* withoutBands: cut, or made once more, or refused */
    var asked = [];
    var w1 = await shape.withoutBands(function (text) { asked.push(text); return Promise.resolve({ raw: top }); }, 'a hall', { label: 'the picture' });
    check(asked.length === 1 && w1.trimmed && (await sizeOf(w1.raw))[1] < H, 'a banded picture is cut, not made again', asked.length);
    asked = [];
    var w2 = await shape.withoutBands(function (text) { asked.push(text); return Promise.resolve({ raw: asked.length === 1 ? mostly : plain }); }, 'a hall', { label: 'the picture' });
    check(asked.length === 2 && asked[1] === 'a hall ' + shape.BAND_LINE && w2.raw === plain && !w2.error, 'one that is mostly bands is made once more, told to fill the frame', asked);
    asked = [];
    var w3 = await shape.withoutBands(function (text) { asked.push(text); return Promise.resolve({ raw: mostly }); }, 'a hall', { label: 'the picture for "about"' });
    check(asked.length === 2 && /had black bands in it twice/.test(w3.error || '') && w3.refused.join() === 'bands' && !w3.raw, 'mostly bands twice: refused, never a third try', w3);
    asked = [];
    var w4 = await shape.withoutBands(function (text) { asked.push(text); return Promise.resolve({ raw: mostly }); }, 'a hall', { label: 'the banner', deadlineAt: Date.now() + 1000, needsMs: 60000 });
    check(asked.length === 1 && /no time/.test(w4.error || '') && w4.refused.join() === 'bands', 'no time left: refused without another try', w4);

    /* the cut to the frame comes after: a letterboxed 4:3 ends as a clean 4:3 */
    var framed = await shape.crop(t2.bytes, shape.ratioOf('4:3')), sf = await sizeOf(framed.bytes);
    check(Math.abs(sf[0] / sf[1] - 4 / 3) < 0.01 && (await topMean(framed.bytes)) > 60, 'after the bands, the picture is cut to its frame with no black left', sf);
  }

  /* both makers of site pictures go through it */
  var src = require('fs').readFileSync(require('path').join(__dirname, 'api-generate.js'), 'utf8');
  check((src.match(/pictureShape\.withoutBands\(/g) || []).length === 2, 'the banner and the section pictures both have their bands cut off (api-generate.js)');
  check(!/pictureShape\.crop\(Buffer\.from\(r\.base64/.test(src), 'no made picture is cut to its frame before its bands are looked at');

  if (failures.length) { console.error('picture-bands: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('picture-bands: all ' + checks + ' checks passed');
})().catch(function (e) { console.error(e.stack); process.exit(1); });
