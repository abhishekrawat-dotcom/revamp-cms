/* node functions/lib/section-look-browser.test.js — a section's own background and spacing (templates/_shared/
   rv-look.js), drawn in a real Chrome on a page built here: AI-designed sections as the model writes them (in the
   theme's variables), an older one with fixed colours, two with a picture behind them (on a layer under a veil, and on
   the section itself), and the editor's own ready-made designs (custom_editor.html sectionTemplates, with their CSS as
   editor-canvas.js scopes it). For every background, in a light theme, its dark one, the bold brand one and on a page
   with no theme at all, at 1440 and 390 px:
     - every word in every section reads on what is under it (WCAG AA: 4.5:1, 3:1 for large type), measured from what
       Chrome computes — not from the rules;
     - the ground is the flat colour chosen: the picture and its veil are gone, and back with "As designed";
     - "As designed" leaves the section's markup exactly as it was (what Undo compares);
     - Compact / Normal / Roomy are half, once and one and a half times one measure, the site-wide one where Theme set
       it, on the section's own top and bottom padding or on the box inside that carries it; left and right untouched;
     - nothing runs past the screen's edge on a phone;
     - the tools are not offered on ETB2B's top bar and footer, nor the banner;
     - an AI redesign keeps the spacing and clears the background.
   RV_LOOK_SHOTS=<folder> also saves a picture of each state there. It needs Chrome and puppeteer-core (CHROME_PATH /
   RV_PUPPETEER, else the usual places); without them it says so and passes. No network. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 900) : '')); }
function finish() {
  if (failures.length) { console.error('section-look-browser: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('section-look-browser: all ' + checks + ' checks passed');
  process.exit(0);
}
function driver() {
  var tries = [process.env.RV_PUPPETEER, 'puppeteer-core', path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer-core'), path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer')].filter(Boolean);
  for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e) { /* next */ } }
  return null;
}
var CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } })[0];
var puppeteer = driver();
if (!puppeteer || !CHROME) { console.log('section-look-browser: skipped — no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER)'); process.exit(0); }

function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var T = require('../../templates/_shared/rv-theme.js');
var SHOTS = process.env.RV_LOOK_SHOTS || '';

/* ---------- the editor's ready-made designs, as the canvas puts them on a page ---------- */
var EDITOR_PAGE = read('custom_editor.html'), CANVAS = read('editor-canvas.js');
function block(src, startMark, open, close) {
  var i = src.indexOf(startMark), from = src.indexOf(open, i), depth = 0;
  for (var j = from; j < src.length; j++) {
    if (src[j] === open) depth++;
    else if (src[j] === close && --depth === 0) return src.slice(i, j + 1);
  }
  return '';
}
var firstStyle = /<style[^>]*>([\s\S]*?)<\/style>/.exec(EDITOR_PAGE)[1];
var at = firstStyle.indexOf('SITE CONTENT STYLES');
var siteCss = firstStyle.slice(firstStyle.lastIndexOf('/*', at));
var ctx = vm.createContext({});
vm.runInContext(block(CANVAS, 'var GENERIC_BASE = [', '[', ']') + ".join('\\n');\n" + block(CANVAS, 'function scopeGenericCss(css)', '{', '}') + '\nthis.out = scopeGenericCss;', ctx);
var GENERIC_CSS = ctx.out(siteCss);
vm.runInContext(block(EDITOR_PAGE, 'var sectionTemplates = {', '{', '}') + ';\nthis.templates = sectionTemplates;', ctx);
var TEMPLATES = ctx.templates;
ok(/\.rv-generic \.s-cards-sec\{/.test(GENERIC_CSS) && Object.keys(TEMPLATES).length >= 10, 'setup: the ready-made designs and their CSS were read from the editor', Object.keys(TEMPLATES));
function generic(key) { return '<section class="rv-generic" data-rv-section="generic" data-rv-key="generic-' + key + '" id="g-' + key + '">' + TEMPLATES[key].html + '</section>'; }

/* ---------- AI-designed sections ---------- */
var PIC = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200'><defs><linearGradient id='g' x1='0' x2='1'><stop offset='0' stop-color='%23f59e0b'/><stop offset='1' stop-color='%237c3aed'/></linearGradient></defs><rect width='400' height='200' fill='url(%23g)'/></svg>\")";
var SECTION_CSS = [
  /* as the model is told to write them: the theme's variables, the root's own padding and ground */
  '.s-about{background:var(--rv-bg);padding:clamp(64px,9vw,128px) 24px}',
  '.s-about-in{max-width:1200px;margin:0 auto;display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:start}',
  '.s-about-eyebrow{display:block;color:var(--rv-theme-ink,var(--theme-color));font-size:.875rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;margin-bottom:14px}',
  '.s-about h2{color:var(--rv-text);font-size:2.25rem;margin-bottom:18px}',
  '.s-about p{color:var(--rv-muted);font-size:1.125rem;line-height:1.65;max-width:68ch}',
  '.s-about-acts{display:flex;gap:14px;margin-top:28px;flex-wrap:wrap}',
  '.s-about-btn{display:inline-flex;background:var(--rv-theme-fill,var(--theme-color));color:var(--rv-on-theme,#ffffff);padding:15px 30px;border-radius:var(--rv-radius);font-weight:600}',
  '.s-about-btn2{display:inline-flex;border:2px solid var(--rv-theme-ink,var(--theme-color));color:var(--rv-theme-ink,var(--theme-color));padding:13px 28px;border-radius:var(--rv-radius);font-weight:600}',
  '.s-about-card{background:var(--rv-surface);border-radius:var(--rv-radius);padding:28px;border:1px solid color-mix(in srgb,var(--rv-text) 12%,transparent)}',
  '.s-about-card h3{color:var(--rv-text);font-size:1.25rem;margin-bottom:8px}',
  '.s-about-card p{color:var(--rv-muted);font-size:1rem}',
  '.s-about-card a{color:var(--rv-theme-ink,var(--theme-color));font-weight:600}',
  '.s-about-tag{display:inline-block;background:var(--rv-accent-fill,var(--accent-color));color:var(--rv-on-accent,#ffffff);font-size:.8125rem;font-weight:700;padding:4px 10px;border-radius:999px;margin-bottom:12px}',
  '@media (max-width:820px){.s-about-in{grid-template-columns:1fr}}',
  /* an alternating band on the panel colour, its cards on the page's ground */
  '.s-stats{background:var(--rv-surface);padding:clamp(48px,5vw,72px) 24px}',
  '.s-stats-in{max-width:1200px;margin:0 auto;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}',
  '.s-stats-card{background:var(--rv-bg);border-radius:var(--rv-radius);padding:28px;text-align:center}',
  '.s-stats-n{color:var(--rv-theme-ink,var(--theme-color));font-size:2.5rem;font-weight:800}',
  '.s-stats-l{color:var(--rv-muted);font-size:1rem}',
  '@media (max-width:820px){.s-stats-in{grid-template-columns:1fr}}',
  /* an older section: fixed colours, the brand colour both as a button and as text, a white card */
  '.s-old{background:#f7f7f9;padding:80px 24px}',
  '.s-old-in{max-width:1100px;margin:0 auto}',
  '.s-old-eyebrow{color:var(--theme-color);font-weight:700;font-size:.875rem;text-transform:uppercase}',
  '.s-old h2{color:#1a1a1a;font-size:2rem;margin:10px 0 14px}',
  '.s-old p{color:#6b7280;font-size:1.0625rem;line-height:1.6}',
  '.s-old-btn{display:inline-block;margin-top:20px;background:var(--theme-color);color:#fff;padding:14px 28px;border-radius:8px;font-weight:600}',
  '.s-old-card{margin-top:28px;background:#ffffff;color:#222222;padding:24px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.08)}',
  '.s-old-card p{color:#555555}',
  /* a picture behind the section, on a layer of its own under a veil */
  '.s-cta{position:relative;padding:clamp(64px,9vw,128px) 24px;color:#fff;text-align:center;overflow:hidden}',
  '.s-cta-bg{position:absolute;inset:0;background-image:' + PIC + ';background-size:cover;background-position:center}',
  '.s-cta-veil{position:absolute;inset:0;background:linear-gradient(rgba(8,10,16,.72),rgba(8,10,16,.55))}',
  '.s-cta-in{position:relative;max-width:800px;margin:0 auto}',
  '.s-cta h2{color:#fff;font-size:2.25rem;margin-bottom:14px}',
  '.s-cta p{color:rgba(255,255,255,.86);font-size:1.125rem}',
  '.s-cta-btn{display:inline-flex;margin-top:26px;background:var(--rv-theme-fill,var(--theme-color));color:var(--rv-on-theme,#ffffff);padding:15px 30px;border-radius:var(--rv-radius);font-weight:600}',
  /* a picture on the section itself, under a veil in the same background */
  '.s-pic{background-image:linear-gradient(rgba(0,0,0,.62),rgba(0,0,0,.62)),' + PIC + ';background-size:cover;padding:96px 24px;color:#fff}',
  '.s-pic::before{content:"";display:block;height:4px;width:64px;background:var(--theme-color);margin:0 auto 20px}',
  '.s-pic-in{max-width:900px;margin:0 auto;text-align:center}',
  '.s-pic h2{font-size:2rem;color:#fff}',
  '.s-pic p{font-size:1.125rem;color:#f3f4f6;margin-top:12px}',
  /* the fixed parts */
  '.etnav{background:#fff;padding:14px 24px}', '.hero-root{min-height:300px;background:#111;color:#fff;padding:120px 24px}', '.etfoot{background:#111;color:#fff;padding:40px 24px}'
].join('\n');
var SECTIONS = [
  '<header class="etnav" id="nav" data-rv-section="nav" data-rv-etnav><a href="#about">About</a></header>',
  '<section id="hero" class="hero-root hero-on-dark" data-rv-section="hero"><div data-rv-logo-unit><h1>Event</h1></div></section>',
  '<section class="s-about" id="about" data-rv-section="about"><div class="s-about-in"><div><span class="s-about-eyebrow">About the summit</span><h2>Where leaders meet</h2>' +
    '<p>Two days of conversations with the people shaping the industry. Read <a href="#x">the full story</a> of the last edition.</p>' +
    '<div class="s-about-acts"><a class="s-about-btn" href="#r">Register now</a><a class="s-about-btn2" href="#a">See the agenda</a></div></div>' +
    '<div class="s-about-card"><span class="s-about-tag">New</span><h3>300+ delegates</h3><p>From forty cities. <a href="#d">Who attends</a></p></div></div></section>',
  '<section class="s-stats" id="stats" data-rv-section="stats"><div class="s-stats-in"><div class="s-stats-card"><div class="s-stats-n">40</div><div class="s-stats-l">Speakers</div></div>' +
    '<div class="s-stats-card"><div class="s-stats-n">18</div><div class="s-stats-l">Sessions</div></div><div class="s-stats-card"><div class="s-stats-n">12</div><div class="s-stats-l">Partners</div></div></div></section>',
  '<section class="s-old" id="old" data-rv-section="old"><div class="s-old-in"><span class="s-old-eyebrow">Why attend</span><h2>An older section</h2><p>Written with fixed colours.</p>' +
    '<a class="s-old-btn" href="#r">Book a seat</a><div class="s-old-card"><strong>On a white card</strong><p>Its own ground and words.</p></div></div></section>',
  '<section class="s-cta" id="cta" data-rv-section="cta"><div class="s-cta-bg"></div><div class="s-cta-veil"></div><div class="s-cta-in"><h2>Be in the room</h2><p>Seats are limited.</p><a class="s-cta-btn" href="#r">Request an invitation</a></div></section>',
  '<section class="s-pic" id="pic" data-rv-section="pic"><div class="s-pic-in"><h2>The venue</h2><p>Taj Lands End, Mumbai</p></div></section>',
  generic('cards'), generic('cta'), generic('quote'), generic('stats'), generic('overview'), generic('sponsors'), generic('gallery'),
  '<footer class="etfoot" id="footer" data-rv-section="footer" data-rv-et-footer="et"><p>ETB2B</p></footer>'
].join('\n');

function styleAttr(vars) { return Object.keys(vars).map(function (k) { return k + ':' + vars[k]; }).join(';'); }
function pageHtml(theme) {
  var vars = theme ? T.varsOf(theme) : { '--theme-color': '#ed1c24', '--heading-font-family': 'Georgia, serif', '--body-font-family': 'Arial, sans-serif', 'background-color': '#ffffff', 'color': '#222222' };
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<style>' + read('templates/_shared/gen-base.css') + '</style><style data-rv-generic>' + GENERIC_CSS + '</style><style>' + SECTION_CSS + '</style>' +
    '<script>' + read('templates/_shared/rv-look.js') + '</script></head>' +
    '<body class="' + (theme ? 'rv-generated' : '') + '"' + (theme ? ' data-rv-mode="' + theme.mode + '"' : '') + ' style="' + styleAttr(vars).replace(/"/g, '&quot;') + '"><div id="content">' + SECTIONS + '</div></body></html>';
}

/* ---------- run in the page ---------- */
/* what the editor does to put the rules on the page (editor-canvas.js ensureLookStyle) */
function inPageSetup() {
  var st = document.createElement('style');
  st.setAttribute('data-rv-look', '');
  st.textContent = window.RevampLook.css();
  document.head.appendChild(st);
  window.__original = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-rv-section]'), function (sec) { window.__original[sec.id] = sec.outerHTML; });
  return Array.prototype.map.call(document.querySelectorAll('[data-rv-section]'), function (sec) { return { id: sec.id, offered: window.RevampLook.offered(sec) }; });
}
/* the picture behind a section, as the editor finds it (editor-canvas.js backgroundHost): the section or the largest
   thing inside it with a picture as its background covering a good part of it */
function inPageApply(bg, space) {
  var L = window.RevampLook;
  function host(sec) {
    var whole = sec.getBoundingClientRect(), area = whole.width * whole.height, best = null, bestArea = 0;
    [sec].concat(Array.prototype.slice.call(sec.querySelectorAll('*'))).forEach(function (el) {
      if (!/url\(/.test(getComputedStyle(el).backgroundImage || '')) return;
      var r = el.getBoundingClientRect(), a = r.width * r.height;
      if (a >= area * 0.3 && a > bestArea) { best = el; bestArea = a; }
    });
    return best;
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-rv-section]'), function (sec) {
    if (!L.offered(sec)) return;
    if (bg !== undefined) { L.setBackground(sec, ''); L.setBackground(sec, bg, { win: window, host: bg ? host(sec) : null }); }
    if (space !== undefined) L.setSpacing(sec, space, { win: window });
  });
}
/* every word, against what Chrome draws under it */
function inPageAudit() {
  function parse(s) {
    var m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+))?\s*\)$/.exec(s);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    m = /^color\((srgb|srgb-linear)\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(s);
    if (!m) return null;
    var enc = function (v) { v = +v; return m[1] === 'srgb-linear' ? (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) : v; };
    return [enc(m[2]) * 255, enc(m[3]) * 255, enc(m[4]) * 255, m[5] == null ? 1 : +m[5]];
  }
  function lum(c) { return [c[0], c[1], c[2]].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (s, v, i) { return s + v * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function over(fg, bg) { return [0, 1, 2].map(function (i) { return fg[i] * fg[3] + bg[i] * (1 - fg[3]); }).concat([1]); }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  /* the ground under an element: every painted layer from the page up to it, the later over the earlier; null when
     a picture or a gradient is among them from the section inwards */
  function ground(el, sec) {
    var chain = [];
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    var bg = [255, 255, 255, 1], inside = false, unknown = false;
    chain.forEach(function (n) {
      if (n === sec) inside = true;
      var cs = getComputedStyle(n);
      if (inside && cs.backgroundImage && cs.backgroundImage !== 'none') unknown = true;
      var c = parse(cs.backgroundColor);
      if (c && c[3] > 0) { bg = over(c, bg); if (c[3] === 1) unknown = unknown && !inside ? unknown : (cs.backgroundImage !== 'none' && inside ? true : false); }
    });
    return unknown ? null : bg;
  }
  var out = { low: [], words: 0, pictured: 0, wide: [], grounds: {} };
  Array.prototype.forEach.call(document.querySelectorAll('[data-rv-section][data-rv-bg]'), function (sec) {
    var cs = getComputedStyle(sec);
    out.grounds[sec.id] = { colour: cs.backgroundColor, image: cs.backgroundImage, text: cs.color,
      before: getComputedStyle(sec, '::before').backgroundImage + ' / ' + getComputedStyle(sec, '::before').backgroundColor,
      layers: Array.prototype.filter.call(sec.querySelectorAll('*'), function (el) { return /url\(|gradient\(/.test(getComputedStyle(el).backgroundImage || ''); }).map(function (el) { return el.className; }) };
    Array.prototype.forEach.call(sec.querySelectorAll('*'), function (el) {
      var own = Array.prototype.some.call(el.childNodes, function (t) { return t.nodeType === 3 && /\S/.test(t.nodeValue); });
      if (!own) return;
      var ecs = getComputedStyle(el), fg = parse(ecs.color), bg = ground(el, sec);
      if (!fg) return;
      if (!bg) { out.pictured++; return; }
      out.words++;
      /* the element's own opacity and its ancestors' thin the words too */
      var alpha = fg[3];
      for (var n = el; n && n !== sec.parentElement; n = n.parentElement) alpha *= parseFloat(getComputedStyle(n).opacity);
      var r = ratio(over([fg[0], fg[1], fg[2], alpha], bg), bg);
      var size = parseFloat(ecs.fontSize), bold = (parseInt(ecs.fontWeight, 10) || 400) >= 700;
      var need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
      /* an element's own fill (a template's own button, a badge): the same whatever ground the section has, so the
         design's own contrast, not this tool's; counted apart */
      var fill = null;
      for (var q = el; q && q !== sec; q = q.parentElement) { var qc = parse(getComputedStyle(q).backgroundColor); if (qc && qc[3] >= 0.99) { fill = q; break; } }
      if (r < need && fill) { out.ownFill = (out.ownFill || 0) + 1; return; }
      if (r < need) out.low.push({ sec: sec.id, el: el.className || el.tagName, text: el.textContent.trim().slice(0, 24), ratio: Math.round(r * 100) / 100, need: need, fg: ecs.color, bg: bg.map(Math.round).join(',') });
    });
  });
  /* nothing past the screen's edge */
  var vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.wide.push('page: ' + document.documentElement.scrollWidth + ' > ' + vw);
  return out;
}
function inPagePads() {
  var out = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-rv-section]'), function (sec) {
    var box = sec.hasAttribute('data-rv-space-in') ? null : sec;
    var top = sec.querySelector('[data-rv-space-edge~="top"]') || sec, bottom = sec.querySelector('[data-rv-space-edge~="bottom"]') || sec;
    var first = sec.firstElementChild || sec;
    out[sec.id] = {
      top: parseFloat(getComputedStyle(top).paddingTop), bottom: parseFloat(getComputedStyle(bottom).paddingBottom),
      rootTop: parseFloat(getComputedStyle(sec).paddingTop), rootBottom: parseFloat(getComputedStyle(sec).paddingBottom),
      left: parseFloat(getComputedStyle(sec).paddingLeft) + '/' + parseFloat(getComputedStyle(first).paddingLeft),
      height: Math.round(sec.getBoundingClientRect().height), inner: !box, space: sec.getAttribute('data-rv-space') || '',
      edges: (sec.getAttribute('data-rv-space-in') || '')
    };
  });
  return out;
}
function inPageSame() {
  var diff = [];
  Array.prototype.forEach.call(document.querySelectorAll('[data-rv-section]'), function (sec) { if (window.__original[sec.id] !== sec.outerHTML) diff.push({ id: sec.id, now: sec.outerHTML.slice(0, 200) }); });
  return diff;
}

(async function () {
  var browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--no-first-run'] });
  try {
    var light = T.themesFor({ themeColor: '#ed1c24', accentColor: '#0f6f5c', mode: 'light' });      // ETB2B's red: a mid-tone, the awkward kind
    var blue = T.themesFor({ themeColor: '#186bf9', accentColor: '#f59e0b', mode: 'light' });
    var PAGES = [
      { name: 'light', theme: light[0] }, { name: 'dark', theme: light[1] }, { name: 'bold-brand', theme: light[2] },
      { name: 'blue-light', theme: blue[0] }, { name: 'no-theme', theme: null }
    ];
    var WIDTHS = [1440, 390];
    var OFFERED = ['about', 'stats', 'old', 'cta', 'pic', 'g-cards', 'g-cta', 'g-quote', 'g-stats', 'g-overview', 'g-sponsors', 'g-gallery'];
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

    for (var pi = 0; pi < PAGES.length; pi++) {
      var P = PAGES[pi];
      for (var wi = 0; wi < WIDTHS.length; wi++) {
        var W = WIDTHS[wi], tag = P.name + ' @' + W;
        var page = await browser.newPage();
        var errors = [];
        page.on('pageerror', function (e) { errors.push(e.message); });
        await page.setViewport({ width: W, height: 900, deviceScaleFactor: 1 });
        await page.setContent(pageHtml(P.theme), { waitUntil: 'load' });
        var offered = await page.evaluate(inPageSetup);

        if (pi === 0 && wi === 0) {
          ok(JSON.stringify(offered.filter(function (o) { return o.offered; }).map(function (o) { return o.id; })) === JSON.stringify(OFFERED), 'the tools are offered on every section but the fixed ones', offered);
          ok(offered.filter(function (o) { return !o.offered; }).map(function (o) { return o.id; }).join(',') === 'nav,hero,footer', 'never on ETB2B\'s top bar, the banner or the footer', offered);
        }
        var designedPads = await page.evaluate(inPagePads);
        if (SHOTS && (pi === 0 || pi === 1)) await page.screenshot({ path: path.join(SHOTS, P.name + '-' + W + '-0-as-designed.png'), fullPage: true });

        /* ---- backgrounds ---- */
        var BGS = ['page', 'soft', 'brand', 'dark', 'light'];
        for (var bi = 0; bi < BGS.length; bi++) {
          var bg = BGS[bi];
          /* Brand is offered only on a themed page (rv-look.js offeredBackgrounds) */
          if (bg === 'brand' && !P.theme) continue;
          await page.evaluate(inPageApply, bg, undefined);
          var a = await page.evaluate(inPageAudit);
          ok(a.low.length === 0, tag + ' ' + bg + ': every word reads on its ground (' + a.words + ' measured)', a.low.slice(0, 6));
          ok(a.words >= 50, tag + ' ' + bg + ': the words were measured, not skipped', { words: a.words, pictured: a.pictured });
          ok(a.pictured === 0, tag + ' ' + bg + ': no words are left standing on a picture', a.pictured);
          ok(a.wide.length === 0, tag + ' ' + bg + ': nothing runs past the screen\'s edge', a.wide);
          ok(Object.keys(a.grounds).length === OFFERED.length && OFFERED.every(function (id) { return a.grounds[id] && a.grounds[id].image === 'none' && /^rgb\(|^color\(/.test(a.grounds[id].colour); }),
            tag + ' ' + bg + ': each section stands on one flat colour', a.grounds);
          ok(a.grounds.cta.layers.length === 0 && /^none \/ rgba\(0, 0, 0, 0\)$/.test(a.grounds.pic.before), tag + ' ' + bg + ': the picture and its veil are gone with a flat background', { cta: a.grounds.cta.layers, pic: a.grounds.pic.before });
          /* one ground for all the sections of the page: the same choice looks the same on each */
          var groundsSeen = {}; OFFERED.forEach(function (id) { groundsSeen[a.grounds[id].colour] = 1; });
          ok(Object.keys(groundsSeen).length === 1, tag + ' ' + bg + ': the same choice is the same ground on every section', Object.keys(groundsSeen));
          if (SHOTS && (pi === 0 || (pi === 1 && (bg === 'light' || bg === 'brand')) || (pi === 4 && bg === 'brand'))) await page.screenshot({ path: path.join(SHOTS, P.name + '-' + W + '-' + (bi + 1) + '-' + bg + '.png'), fullPage: true });
        }
        /* as designed again */
        await page.evaluate(inPageApply, '', undefined);
        var back = await page.evaluate(inPageSame);
        ok(back.length === 0, tag + ': "As designed" leaves every section\'s markup exactly as it was', back);
        var layersBack = await page.evaluate(function () { return [getComputedStyle(document.querySelector('.s-cta-bg')).backgroundImage.slice(0, 4), getComputedStyle(document.querySelector('.s-cta-veil')).backgroundImage.slice(0, 15), getComputedStyle(document.getElementById('pic')).backgroundImage.slice(0, 15)]; });
        ok(layersBack[0] === 'url(' && layersBack[1] === 'linear-gradient' && layersBack[2] === 'linear-gradient', tag + ': … and the picture and its veil are back', layersBack);

        /* ---- spacing ---- */
        var base = W === 1440 ? 96 : 48, pads = {};
        var SP = ['compact', 'normal', 'roomy'];
        for (var si = 0; si < SP.length; si++) {
          await page.evaluate(inPageApply, undefined, SP[si]);
          pads[SP[si]] = await page.evaluate(inPagePads);
          var wide = await page.evaluate(function () { return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
          ok(wide <= 1, tag + ' ' + SP[si] + ': nothing runs past the screen\'s edge', wide);
          if (SHOTS && pi === 0) await page.screenshot({ path: path.join(SHOTS, P.name + '-' + W + '-s' + (si + 1) + '-' + SP[si] + '.png'), fullPage: true });
        }
        var bad = [];
        OFFERED.forEach(function (id) {
          var c = pads.compact[id], n = pads.normal[id], r = pads.roomy[id];
          [[c, 0.5], [n, 1], [r, 1.5]].forEach(function (x) {
            if (Math.abs(x[0].top - base * x[1]) > 0.6 || Math.abs(x[0].bottom - base * x[1]) > 0.6) bad.push({ id: id, space: x[0].space, top: x[0].top, bottom: x[0].bottom, want: base * x[1] });
            if (x[0].left !== designedPads[id].left) bad.push({ id: id, left: x[0].left, was: designedPads[id].left });
          });
          if (!(c.height < n.height && n.height < r.height)) bad.push({ id: id, heights: [c.height, n.height, r.height] });
          /* a box inside carries the space: the root gains none of its own at that edge */
          if (n.inner && /top/.test(n.edges) && n.rootTop !== designedPads[id].rootTop) bad.push({ id: id, rootTop: n.rootTop, was: designedPads[id].rootTop });
          if (n.inner && /bottom/.test(n.edges) && n.rootBottom !== designedPads[id].rootBottom) bad.push({ id: id, rootBottom: n.rootBottom, was: designedPads[id].rootBottom });
        });
        ok(bad.length === 0, tag + ': Compact, Normal and Roomy are ' + base / 2 + ', ' + base + ' and ' + base * 1.5 + 'px above and below every section, the sides untouched', bad.slice(0, 8));
        ok(OFFERED.filter(function (id) { return /^g-/.test(id); }).every(function (id) { return pads.normal[id].inner; }) && ['about', 'stats', 'old', 'cta', 'pic'].every(function (id) { return !pads.normal[id].inner; }),
          tag + ': a ready-made design is scaled on the box that carries its space, an AI-designed section on its root', pads.normal);
        ok(['nav', 'hero', 'footer'].every(function (id) { return pads.roomy[id].top === designedPads[id].top && pads.roomy[id].space === ''; }), tag + ': the top bar, the banner and the footer keep their own space');
        await page.evaluate(inPageApply, undefined, '');
        var back2 = await page.evaluate(inPageSame), padsBack = await page.evaluate(inPagePads);
        ok(back2.length === 0 && OFFERED.every(function (id) { return padsBack[id].top === designedPads[id].top && padsBack[id].bottom === designedPads[id].bottom && padsBack[id].height === designedPads[id].height; }),
          tag + ': "As designed" gives every section its own space and markup back', back2);

        /* ---- the site-wide spacing Theme set (editor-canvas.js writes both rules) ---- */
        if (wi === 0 && pi === 0) {
          await page.evaluate(function () {
            var st = document.createElement('style');
            st.setAttribute('data-rv-design', '');
            st.textContent = '[data-rv-section]:not([data-rv-section="nav"]):not([data-rv-section="hero"]):not([data-rv-section="footer"]){ padding-top: 40px !important; padding-bottom: 40px !important; }\nbody{ --rv-section-space: 40px; }';
            document.head.appendChild(st);          // after the look rules, as in the editor: last in <head>
          });
          var site = await page.evaluate(inPagePads);
          ok(site.about.top === 40 && site.stats.bottom === 40, 'site-wide spacing: every section has it', { about: site.about, stats: site.stats });
          var got = {};
          for (var k = 0; k < SP.length; k++) {
            await page.evaluate(function (v) { window.RevampLook.setSpacing(document.getElementById('about'), v, { win: window }); }, SP[k]);
            got[SP[k]] = (await page.evaluate(inPagePads)).about;
          }
          ok(got.compact.top === 20 && got.normal.top === 40 && got.roomy.top === 60 && got.roomy.bottom === 60, 'a section\'s own spacing is half, once and one and a half times the site-wide one, over its rule', got);
          var others = (await page.evaluate(inPagePads)).stats;
          ok(others.top === 40 && others.bottom === 40, '… and the other sections keep the site-wide one', others);
          await page.evaluate(function () { window.RevampLook.setSpacing(document.getElementById('about'), '', { win: window }); document.querySelector('style[data-rv-design]').remove(); });

          /* a section hidden in the editor is a slim bar there: its spacing must not change the bar */
          var bar = await page.evaluate(function () {
            var st = document.createElement('style');
            st.textContent = '[data-rv-section].is-hidden-sec{ height:44px !important; padding:0 !important; overflow:hidden !important; }';
            document.head.appendChild(st);
            var s = document.getElementById('about');
            window.RevampLook.setSpacing(s, 'roomy', { win: window });
            s.classList.add('is-hidden-sec');
            var h = s.getBoundingClientRect().height;
            s.classList.remove('is-hidden-sec'); s.removeAttribute('class'); s.className = 's-about';
            window.RevampLook.setSpacing(s, '', { win: window });
            st.remove();
            return h;
          });
          ok(bar === 44, 'a hidden section\'s bar keeps its height with a spacing chosen', bar);

          /* ---- an AI redesign: spacing kept (found again in the new markup), background cleared ---- */
          var re = await page.evaluate(function () {
            var L = window.RevampLook, old = document.getElementById('about');
            L.setBackground(old, 'dark', { win: window }); L.setSpacing(old, 'roomy', { win: window });
            var t = document.createElement('template');
            /* the AI's answer: new markup, the space now on a box inside, the old marks copied along */
            t.innerHTML = '<section class="s-about" id="about" data-rv-section="about" data-rv-bg="dark" style="padding:0"><div style="padding:80px 24px" data-rv-ink="text"><h2>New design</h2><p>Words</p></div></section>';
            var fresh = t.content.firstElementChild;
            old.replaceWith(fresh);
            L.afterRedesign(old, fresh, { win: window });
            var inner = fresh.firstElementChild;
            var out = { bg: fresh.getAttribute('data-rv-bg'), ink: !!fresh.querySelector('[data-rv-ink]'), space: fresh.getAttribute('data-rv-space'), into: fresh.getAttribute('data-rv-space-in'),
              edge: inner.getAttribute('data-rv-space-edge'), top: parseFloat(getComputedStyle(inner).paddingTop), rootTop: parseFloat(getComputedStyle(fresh).paddingTop), ground: getComputedStyle(fresh).backgroundColor };
            fresh.outerHTML = window.__original.about;
            return out;
          });
          ok(re.bg === null && !re.ink && re.space === 'roomy' && re.into === 'top bottom' && re.edge === 'top bottom' && re.top === 144 && re.rootTop === 0, 'an AI redesign keeps the section\'s spacing, on the new design\'s own box, and clears its background', re);

          /* ---- words on a ground the rules cannot turn: the marks the editor writes ---- */
          var marks = await page.evaluate(function () {
            var L = window.RevampLook, old = document.getElementById('old');
            L.setBackground(old, 'dark', { win: window, host: null });
            var dark = Array.prototype.map.call(old.querySelectorAll('[data-rv-ink]'), function (n) { return (n.className || n.tagName) + ':' + n.getAttribute('data-rv-ink'); });
            L.setBackground(old, 'brand', { win: window, host: null });
            var brand = Array.prototype.map.call(old.querySelectorAll('[data-rv-ink]'), function (n) { return (n.className || n.tagName) + ':' + n.getAttribute('data-rv-ink'); });
            L.setBackground(old, '', { win: window });
            return { dark: dark, brand: brand, left: old.querySelectorAll('[data-rv-ink]').length };
          });
          ok(marks.dark.indexOf('H2:text') !== -1 && marks.dark.indexOf('P:text') !== -1 && marks.dark.every(function (m) { return !/s-old-card|STRONG/.test(m); }),
            'fixed dark words on a dark ground take the section\'s text colour; words on their own white card are left alone', marks);
          ok(marks.brand.indexOf('s-old-btn:ground') !== -1, 'a button that turned light under white words takes the ground\'s colour', marks);
          ok(marks.left === 0, 'the marks go with the choice', marks.left);
        }
        ok(errors.length === 0, tag + ': no script errors', errors);
        await page.close();
      }
    }

    /* ---- the brand ground where the page names no words for it: black or white by the ground itself ---- */
    var p2 = await browser.newPage();
    await p2.setContent('<!doctype html><html><head><script>' + read('templates/_shared/rv-look.js') + '</script></head><body><section id="s" data-rv-section="a" data-rv-bg="brand"><p id="p" style="color:var(--rv-text)">x</p><div id="c" style="background:var(--rv-surface)">c</div></section></body></html>');
    var bw = await p2.evaluate(function () {
      var L = window.RevampLook, st = document.createElement('style');
      st.textContent = L.css(); document.head.appendChild(st);
      var s = document.getElementById('s'), out = [];
      ['#ffd400', '#ed1c24', '#0b1f4b', '#ffffff', '#000000', '#8a8f98', '#00a86b', '#767676', '#7f7f7f'].forEach(function (brand) {
        document.body.style.setProperty('--theme-color', brand);
        var cs = getComputedStyle(s);
        out.push({ brand: brand, ground: cs.backgroundColor, text: cs.color, child: getComputedStyle(document.getElementById('p')).color, card: getComputedStyle(document.getElementById('c')).backgroundColor,
          ratio: Math.round(L.contrast(cs.color, cs.backgroundColor) * 100) / 100, onCard: Math.round(L.contrast(cs.color, getComputedStyle(document.getElementById('c')).backgroundColor) * 100) / 100 });
      });
      return out;
    });
    ok(bw.every(function (r) { return r.ratio >= 4.5 && r.onCard >= r.ratio && r.child === r.text; }), 'brand with no named words: Chrome picks black or white so that it reads, on the ground and on a card', bw);
    await p2.close();
  } finally {
    await browser.close();
  }
  finish();
})().catch(function (e) { console.error('section-look-browser: ' + (e && e.stack || e)); process.exit(1); });
