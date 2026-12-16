/* node functions/lib/imported-pins.test.js — an imported (Lovable) page's pinned sections, in a real Chrome:
     1. the capture (lovable-scraper-service motionRecorder, settlePage + finishPage) of a page that pins two
        sections as GSAP ScrollTrigger does (a .pin-spacer as tall as the section and its hold, the section fixed
        in the window while the scroll is in the hold) and moves what is in them with the scroll, eased behind
        it by the page's clock (GSAP's scrub: 1): panels taking turns with a "1 / 2" counter, pinned on a wide
        window only (the first, height-long hold), and a row of cards sliding sideways, pinned at every width,
        its hold as long as the window is wide (the second). What is recorded: data-rv-pin on each spacer (how
        long it holds and in what unit, where in the window, from what width), each moving element's track
        (p, pt), the spacer and section freed of the pin's own sizes, and the section written where its first
        panel has fully come in;
     2. that capture, its scripts gone, played by templates/_shared/et-runtime.js: the spacer as tall as the
        original's, the section held at the top of the window through the hold (with a box around it that clips
        made to clip without stopping it), what moves where the original had it at each scroll (lengths scaled
        to the window), the counter turning; a narrow window, a visitor who asked for less motion and the editor
        get the section unpinned (wrapper laying nothing out, what moves let go: shown, in its own place).
   It needs Chrome and puppeteer-core (CHROME_PATH / RV_PUPPETEER, else the usual places); without them it
   says so and passes. No network, no Firebase. Exits 1 listing every failure. */
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 500) : '')); }
function finish() {
  if (failures.length) { console.error('imported-pins: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('imported-pins: all ' + checks + ' checks passed');
  process.exit(0);
}

function driver() {
  var tries = [process.env.RV_PUPPETEER, 'puppeteer-core', path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer-core')].filter(Boolean);
  for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e) { /* next */ } }
  return null;
}
var CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } })[0];
var puppeteer = driver();
if (!puppeteer || !CHROME) { console.log('imported-pins: skipped — no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER)'); process.exit(0); }
var scraper = require(path.join(ROOT, 'lovable-scraper-service', 'server.js'));
var RUNTIME = fs.readFileSync(path.join(ROOT, 'templates', '_shared', 'et-runtime.js'), 'utf8');
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

var CSS = 'body{margin:0;font:16px sans-serif}.tall{height:1200px}#qsec{overflow:hidden}' +
  '.stage{height:600px;position:relative;overflow:hidden;background:#123}.panel{position:absolute;inset:0;background:#234}' +
  '#bar{height:4px;background:red;transform-origin:left}#rsec .stage{height:500px}#row{display:flex;width:max-content}#row article{width:60vw;height:300px}';
var BODY = '<div class="tall"></div>' +
  '<section id="qsec"><div id="stage" class="stage" style="color:white"><div id="p1" class="panel"><h3 id="t1">Where will the value accrue?</h3></div>' +
  '<div id="p2" class="panel"><h3 id="t2">How will the enterprise change?</h3></div><span id="count">1 / 2</span><div id="bar"></div></div></section>' +
  '<div class="tall"></div>' +
  '<section id="rsec"><div id="rstage" class="stage"><div id="row"><article>A</article><article>B</article><article>C</article></div></div></section>' +
  '<div class="tall"></div>';
/* the pin, as GSAP writes it: the section wrapped in a spacer of its height and the hold, fixed in the window
   through the hold and left at the spacer's foot after it; what is in it eased toward where the scroll has it by
   300 ms of the page's clock */
var SCRIPT = 'var pins = [];' +
  'function clamp(v) { return Math.max(0, Math.min(1, v)); }' +
  'function pin(id, hold, wide) {' +
  '  var el = document.getElementById(id), x = { el: el, hold: hold, wide: wide, cur: 0 };' +
  '  x.setup = function () {' +
  '    var want = !x.wide || innerWidth >= 768;' +
  '    if (want && !x.sp) { x.sp = document.createElement("div"); x.sp.className = "pin-spacer"; el.parentNode.insertBefore(x.sp, el); x.sp.appendChild(el); }' +
  '    if (!want && x.sp) { x.sp.parentNode.insertBefore(el, x.sp); x.sp.remove(); x.sp = null; el.removeAttribute("style"); x.clear(); }' +
  '    if (x.sp) { x.d = x.hold(); var h = el.offsetHeight; x.sp.setAttribute("style", "display:block;width:" + innerWidth + "px;height:" + (h + x.d) + "px;padding:0 0 " + x.d + "px;position:relative;box-sizing:border-box");' +
  '      el.setAttribute("style", "translate:none;rotate:none;scale:none;inset:0px auto auto 0px;margin:0px;max-width:" + innerWidth + "px;width:" + innerWidth + "px;max-height:" + h + "px;height:" + h + "px;padding:0px;transform:translate(0px, 0px);"); }' +
  '  };' +
  '  pins.push(x); return x;' +
  '}' +
  'function placeOf(e) { var t = 0; for (; e; e = e.offsetParent) t += e.offsetTop; return t; }' +
  'var q = pin("stage", function () { return Math.round(innerHeight * 2); }, true);' +
  'q.clear = function () { ["t1", "t2", "p2", "bar"].forEach(function (i) { document.getElementById(i).removeAttribute("style"); }); document.getElementById("count").textContent = "1 / 2"; };' +
  'q.draw = function (p) {' +
  '  document.getElementById("t1").style.opacity = String(Math.round(clamp(p * 4) * 1000) / 1000);' +
  '  document.getElementById("p2").style.clipPath = "inset(" + Math.round((1 - clamp((p - 0.5) * 4)) * 1000) / 10 + "% 0px 0px)";' +
  '  document.getElementById("t2").style.opacity = String(Math.round(clamp((p - 0.5) * 4) * 1000) / 1000);' +
  '  document.getElementById("bar").style.transform = "scale(" + Math.round(p * 1000) / 1000 + ", 1)";' +
  '  document.getElementById("count").textContent = p < 0.6 ? "1 / 2" : "2 / 2";' +
  '};' +
  'var r = pin("rstage", function () { return Math.round(innerWidth * 1.5); }, false);' +
  'r.clear = function () {};' +
  'r.draw = function (p) { document.getElementById("row").style.transform = "translate(" + Math.round(-p * r.d * 10) / 10 + "px, 0px)"; };' +
  'var last = Date.now();' +
  'function tick() {' +
  '  var now = Date.now(), dt = Math.min(now - last, 500); last = now;' +
  '  pins.forEach(function (x) {' +
  '    if (!x.sp) return;' +
  '    var start = placeOf(x.sp), into = scrollY - start, target = clamp(into / x.d);' +
  '    x.cur += (target - x.cur) * Math.min(1, dt / 300);' +
  '    if (Math.abs(target - x.cur) < 0.0005) x.cur = target;' +
  '    var base = "translate:none;rotate:none;scale:none;margin:0px;max-width:" + innerWidth + "px;width:" + innerWidth + "px;max-height:" + x.el.offsetHeight + "px;height:" + x.el.offsetHeight + "px;padding:0px;";' +
  '    if (into >= 0 && into <= x.d) x.el.setAttribute("style", base + "position:fixed;left:0px;top:0px;");' +
  '    else x.el.setAttribute("style", base + "inset:0px auto auto 0px;transform:translate(0px, " + (into > x.d ? x.d : 0) + "px);");' +
  '    x.draw(x.cur);' +
  '  });' +
  '  requestAnimationFrame(tick);' +
  '}' +
  'pins.forEach(function (x) { x.setup(); x.draw(0); });' +
  'addEventListener("resize", function () { setTimeout(function () { pins.forEach(function (x) { x.setup(); }); }, 100); });' +
  'requestAnimationFrame(tick);';
var LIVE = '<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>' + CSS + '</style></head><body>' + BODY + '<script>' + SCRIPT + '</script></body></html>';

function motionOf(html, id) {
  var m = new RegExp('<[a-z0-9]+ [^>]*id="' + id + '"[^>]*>').exec(html);
  var a = m && /data-rv-motion="([^"]*)"/.exec(m[0]);
  return { tag: m && m[0], m: a ? JSON.parse(a[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')) : null };
}
function pinsOf(html) {
  var out = [], re = /<div class="pin-spacer"([^>]*)>/g, m;
  while ((m = re.exec(html))) {
    var a = /data-rv-pin="([^"]*)"/.exec(m[1]), st = /style="([^"]*)"/.exec(m[1]);
    out.push({ pin: a ? JSON.parse(a[1].replace(/&quot;/g, '"')) : null, style: st ? st[1] : '' });
  }
  return out;
}

(async function () {
  var browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
  try {
    /* ---------- 1. the capture ---------- */
    var server = require('http').createServer(function (req, res) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(LIVE); });
    await new Promise(function (r) { server.listen(0, '127.0.0.1', r); });
    var page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800 });
    await page.evaluateOnNewDocument(scraper.motionRecorder);
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load' });
    await sleep(600);
    var t0 = Date.now();
    await scraper.settlePage(page);
    var settleMs = Date.now() - t0;
    var html = await page.evaluate(scraper.finishPage);
    var view = page.viewport();
    await page.close();
    server.close();

    var pins = pinsOf(html);
    ok(pins.length === 2, 'both pinned sections are found and kept in their spacers', pins);
    var qp = pins[0] && pins[0].pin, rp = pins[1] && pins[1].pin;
    ok(qp && qp.d === 2000 && qp.t === 0 && qp.c === 800 && qp.w === 768 && !qp.u, 'the panels: held two windows\' height, at the top, from 768 px wide', qp);
    ok(rp && rp.d === 1500 && rp.u === 'w' && rp.c === 1000 && !rp.w, 'the row of cards: held a window and a half of its width (u "w"), at every width', rp);
    ok(pins.every(function (p) { return /^display:\s*contents;?$/.test(p.style.trim()); }), 'each spacer lays nothing out in the markup', pins.map(function (p) { return p.style; }));
    ok(/<div id="stage" class="stage" style="color:white"/.test(html) && !/id="rstage"[^>]*style=/.test(html), 'the pinned sections have their own style back (color:white, none), free of the pin\'s sizes',
      (/<div id="stage"[^>]*>/.exec(html) || [])[0]);
    var t1 = motionOf(html, 't1'), p2 = motionOf(html, 'p2'), cnt = motionOf(html, 'count'), bar = motionOf(html, 'bar'), row = motionOf(html, 'row');
    ok(t1.m && t1.m.p && t1.m.p.opacity && t1.m.p.opacity.length >= 4, 'a panel\'s words carry their opacity by place in the hold', t1.m);
    var o = t1.m && t1.m.p.opacity, at = function (list, q) { var v = list[0][1]; list.forEach(function (s) { if (s[0] <= q) v = s[1]; }); return v; };
    ok(o && at(o, -500) === '0' && +at(o, 600) === 1, 'the first panel\'s words: hidden before the hold, in by a quarter of it (eased in, read once settled)', o);
    ok(p2.m && p2.m.p && p2.m.p['clip-path'] && /inset\(100%/.test(p2.m.p['clip-path'][0][1]) && /inset\(0%/.test(p2.m.p['clip-path'][p2.m.p['clip-path'].length - 1][1]),
      'the second panel is uncovered by its clip through the hold', p2.m);
    ok(cnt.m && cnt.m.pt && cnt.m.pt.length === 2 && cnt.m.pt[0][1] === '1 / 2' && cnt.m.pt[1][1] === '2 / 2' && Math.abs(cnt.m.pt[1][0] - 1200) <= 80, 'the counter\'s words, by where they change', cnt.m);
    ok(bar.m && bar.m.p && bar.m.p.transform, 'the progress bar\'s scale is recorded', bar.m);
    var rt = row.m && row.m.p && row.m.p.transform;
    ok(rt && /translate\(-1500px/.test(rt[rt.length - 1][1]), 'the row slides the length of its hold', rt && rt.slice(-2));
    ok(/id="t1"[^>]*style="[^"]*opacity:\s*1/.test(html) && /id="p2"[^>]*style="[^"]*inset\(100%/.test(html) && /id="count"[^>]*>1 \/ 2</.test(html),
      'the markup holds the panels as the first has fully come in (what the editor shows)', [(/<h3 id="t1"[^>]*>/.exec(html) || [])[0], (/<div id="p2"[^>]*>/.exec(html) || [])[0]]);
    ok(view.width === 1000 && view.height === 800, 'the window is put back as it was after trying narrower ones', view);
    ok(settleMs < 45000, 'the walk through both holds stays within its time', settleMs);

    /* ---------- 2. played again ---------- */
    var body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)[1].replace(/<script\b[\s\S]*?<\/script>/gi, '');
    var replay = function (extra) {
      return '<!doctype html><html' + (extra || '') + '><head><meta name="viewport" content="width=device-width"><style>' + CSS + '</style><script>' + RUNTIME + '</script></head><body>' +
        '<div class="rv-imported">' + body + '</div></body></html>';
    };
    var looks = function () {
      return page.evaluate(function () {
        var sp = document.querySelectorAll('.pin-spacer'), st = document.getElementById('stage'), rs = document.getElementById('rstage');
        function cs(id, k) { return getComputedStyle(document.getElementById(id))[k]; }
        return {
          H: document.documentElement.scrollHeight, y: Math.round(scrollY),
          sp0: { h: sp[0].offsetHeight, disp: getComputedStyle(sp[0]).display }, sp1: { h: sp[1].offsetHeight, disp: getComputedStyle(sp[1]).display },
          stageTop: Math.round(st.getBoundingClientRect().top), stagePos: getComputedStyle(st).position, rstageTop: Math.round(rs.getBoundingClientRect().top),
          t1: +cs('t1', 'opacity'), t2: +cs('t2', 'opacity'), p2: cs('p2', 'clipPath'), count: document.getElementById('count').textContent,
          row: (document.getElementById('row').style.transform || ''), qsec: cs('qsec', 'overflowY')
        };
      });
    };
    page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800 });
    await page.setContent(replay(), { waitUntil: 'load' });
    await sleep(150);
    var l0 = await looks();
    ok(l0.sp0.disp === 'block' && l0.sp0.h === 600 + 1600 && l0.sp1.h === 500 + 1500, 'each spacer is as tall as the section and its hold (by height, by width)', l0);
    ok(l0.stagePos === 'sticky' && l0.qsec === 'clip', 'the section sticks, its clipping box made to clip with overflow: clip', l0);
    ok(l0.t1 === 0 && l0.count === '1 / 2', 'before the hold the first panel\'s words are not yet in', l0);
    var spTop = await page.evaluate(function () { return document.querySelectorAll('.pin-spacer')[0].getBoundingClientRect().top + scrollY; });
    await page.evaluate(function (y) { window.scrollTo(0, y); }, Math.round(spTop + 0.4 * 1600));
    await sleep(120);
    var l1 = await looks();
    ok(l1.stageTop === 0 && l1.t1 === 1 && /inset\(100%/.test(l1.p2) && l1.count === '1 / 2', 'two fifths into the hold: held at the top, the first panel in, the second still covered', l1);
    await page.evaluate(function (y) { window.scrollTo(0, y); }, Math.round(spTop + 0.9 * 1600));
    await sleep(120);
    var l2 = await looks();
    ok(l2.stageTop === 0 && l2.t2 === 1 && /inset\(0/.test(l2.p2) && l2.count === '2 / 2', 'near its end: still held, the second panel uncovered, the counter turned', l2);
    await page.evaluate(function (y) { window.scrollTo(0, y); }, Math.round(spTop + 1600 + 300));
    await sleep(120);
    var l3 = await looks();
    ok(l3.stageTop === -300, 'after the hold the section scrolls on with the page', l3);
    var rTop = await page.evaluate(function () { return document.querySelectorAll('.pin-spacer')[1].getBoundingClientRect().top + scrollY; });
    await page.evaluate(function (y) { window.scrollTo(0, y); }, Math.round(rTop + 750));
    await sleep(120);
    var l4 = await looks();
    var tx = +((/translate\((-?[\d.]+)px/.exec(l4.row) || [])[1]);
    ok(l4.rstageTop === 0 && Math.abs(tx + 750) <= 40, 'halfway through the row\'s hold it has slid half its length', l4);
    await page.close();

    /* a narrower desktop: the width-long hold and its lengths follow the width */
    page = await browser.newPage();
    await page.setViewport({ width: 800, height: 800 });
    await page.setContent(replay(), { waitUntil: 'load' });
    await sleep(150);
    rTop = await page.evaluate(function () { return document.querySelectorAll('.pin-spacer')[1].getBoundingClientRect().top + scrollY; });
    await page.evaluate(function (y) { window.scrollTo(0, y); }, Math.round(rTop + 600));
    await sleep(120);
    var n1 = await looks();
    tx = +((/translate\((-?[\d.]+)px/.exec(n1.row) || [])[1]);
    ok(n1.sp1.h === 500 + 1200 && Math.abs(tx + 600) <= 40, 'on an 800 px window the row is held 1200 px and slides 600 px by its middle', n1);
    await page.close();

    /* a phone: the panels unpinned (the original stacks them there), the row still pinned */
    page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.setContent(replay(), { waitUntil: 'load' });
    await sleep(150);
    var ph = await looks();
    ok(ph.sp0.disp === 'contents' && ph.stagePos !== 'sticky' && ph.t1 === 1 && ph.t2 === 1 && /none|inset\(0/.test(ph.p2), 'narrower than 768 px: the panels are not pinned and show, at their end', ph);
    ok(ph.sp1.disp === 'block' && ph.sp1.h === 500 + 585, 'the row pinned at every width keeps its hold (a phone\'s width and a half)', ph);
    var wide = await page.evaluate(function () { return document.documentElement.scrollWidth; });
    ok(wide <= 390, 'nothing is wider than the phone', wide);
    await page.close();

    for (var mode of ['editing', 'reduce']) {
      page = await browser.newPage();
      await page.setViewport({ width: 1000, height: 800 });
      if (mode === 'reduce') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setContent(replay(mode === 'editing' ? ' data-rv-editing' : ''), { waitUntil: 'load' });
      await sleep(150);
      var still = await looks();
      ok(still.sp0.disp === 'contents' && still.sp1.disp === 'contents' && still.stagePos !== 'sticky' && still.t1 === 1,
        mode === 'editing' ? 'in the editor nothing is pinned and the section shows as written' : 'a visitor who asked for less motion gets the sections unpinned, shown', still);
      if (mode === 'editing') ok(/inset\(100%/.test(still.p2) && still.qsec === 'hidden' && !/rv-/.test(await page.evaluate(function () { return document.getElementById('stage').getAttribute('style') || ''; })),
        'and the editor\'s copy is left exactly as saved', still);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().then(finish, function (err) { failures.push('threw: ' + (err && err.stack)); finish(); });
