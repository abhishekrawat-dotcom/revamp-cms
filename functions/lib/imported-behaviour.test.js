/* node functions/lib/imported-behaviour.test.js — an imported (Lovable) page's behaviour, in a real Chrome:
     1. the capture (lovable-scraper-service settlePage + finishPage) of a page whose script keeps only the
        chosen tab's content, makes FAQ answers only while open, and changes its top bar once scrolled;
     2. that capture, its scripts gone, brought back to life by templates/_shared/et-runtime.js: tabs switch
        (and the chosen tab's progress bar goes with them), answers open (the nearest panel of that id), a
        "Read more" closed by its grid row opens, the bar takes its scrolled look, the carousel arrows in the
        section's heading move the row beside it, a sign-up button opens the event's form, and an in-page
        link lands on its section;
     3. the page's own motion recorded at capture and played again by the runtime (and still in the editor);
     4. a banner picture sized by a class inside a cascade layer (Tailwind v4) keeps that size beside the
        sized-picture rule lib/pictures.js writes;
     5. every button pressed at capture (lovable-scraper-service/switches.js) and what it did played back by the
        runtime: rows of choices, arrows, strips, "Show all", photo pop-ups, a chat taken out, "Back to top",
        "Replay";
     6. a menu button that scrolls the page smoothly past a section held in place: that section is not a pop-up;
     7. what a page does as it is looked at, kept (CIO Annual Conclave 2027, 18 Dec 2026): cards that open the one
        pointed at, a number counting up and a bar growing as they come into view, blocks a class fades in, a
        closed card's words staying hidden, and a closed answer showing nothing of itself.
   It needs Chrome and puppeteer-core (CHROME_PATH / RV_PUPPETEER, else the usual places); without them it
   says so and passes. No network, no Firebase. Exits 1 listing every failure. */
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var P = require('./pictures');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 400) : '')); }
function finish() {
  if (failures.length) { console.error('imported-behaviour: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('imported-behaviour: all ' + checks + ' checks passed');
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
if (!puppeteer || !CHROME) { console.log('imported-behaviour: skipped — no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER)'); process.exit(0); }

var scraper = require(path.join(ROOT, 'lovable-scraper-service', 'server.js'));
var RUNTIME = fs.readFileSync(path.join(ROOT, 'templates', '_shared', 'et-runtime.js'), 'utf8');
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* The page as its own script draws it: a fixed top bar that floats once scrolled, a tab set showing only the
   chosen tab (with a progress bar in that tab only) that moves on every 10 s, FAQ answers made on opening. */
var CSS = '@layer theme, base, components, utilities;' +
  '@layer utilities{.h-full{height:100%}.fixed{position:fixed}.top-0{top:0}.inset-x-0{left:0;right:0}.bg-clear{background:transparent}' +
  '.floaty{background:rgb(255,255,255);border-radius:999px;max-width:600px;margin:0 auto}.dim{opacity:.4}.bright{opacity:1}' +
  '.grid{display:grid}.grid-rows-\\[0fr\\]{grid-template-rows:0fr}.opacity-0{opacity:0}.overflow-hidden{overflow:hidden}' +
  '.grid-rows-\\[1fr\\]{grid-template-rows:1fr}.opacity-100{opacity:1}.mt-3{margin-top:12px}.text-accent{color:rgb(200,0,0)}.text-muted{color:rgb(100,100,100)}' +
  '.scale-y-0{transform:scaleY(0)}.scale-y-100{transform:scaleY(1)}.trans{transition:all .5s}' +
  '.prog{display:block;height:2px;background:red;animation:prog 10s linear forwards}@keyframes prog{from{transform:scaleX(0)}to{transform:scaleX(1)}}}' +
  'html{scroll-behavior:auto}body{margin:0;font:16px sans-serif}section{min-height:700px}';
var LIVE = '<!doctype html><html><head><style>' + CSS + '</style></head><body><div id="root">' +
  '<div id="bar" class="fixed top-0 inset-x-0"><header id="hdr" class="bg-clear"><a href="#top">Brand</a> <a href="#lens">Lens</a></header></div>' +
  '<section id="top"><h1>Top</h1><button type="button" id="apply">Apply to join →</button></section>' +
  '<section id="lens" aria-roledescription="carousel"><div class="bg"><img id="bg0" class="dim" alt=""><img id="bg1" class="dim" alt=""></div>' +
  '<div class="wrap"><p>Understanding</p><div role="tablist" id="tl"></div><div id="content"></div></div></section>' +
  '<section id="faqs"><div role="tablist" id="ftl"></div><div id="faq-panel" role="tabpanel"></div></section>' +
  '<section id="also"><header><h2>Also</h2><div><button aria-label="Previous slide">‹</button><button aria-label="Next slide">›</button></div></header>' +
  '<div role="region" style="width:600px"><div class="row" style="display:flex;gap:16px;overflow:hidden;width:600px"><article style="flex:0 0 280px;height:50px">A</article><article style="flex:0 0 280px;height:50px">B</article><article style="flex:0 0 280px;height:50px">C</article></div></div></section>' +
  /* the same, with the region itself scrolling a row wider than it (Lovable's "You may also be interested in") */
  '<section id="also2"><header><h2>Also</h2><div><button aria-label="Previous programmes">‹</button><button aria-label="Next programmes">›</button></div></header>' +
  '<div role="region" style="width:600px;overflow-x:auto"><div style="display:flex;gap:16px;width:max-content"><article style="width:280px;height:50px">A</article><article style="width:280px;height:50px">B</article><article style="width:280px;height:50px">C</article><article style="width:280px;height:50px">D</article></div></div></section>' +
  /* ETDavos Immersions' "Davos ET Immersions Experience" (20 Nov 2026): each row one button — number, title, arrow and
     the text that opens inside it as a grid row — the first open, a picture and its caption beside the list showing
     the open row's own picture and title */
  '<section id="imm"><ul id="imm-list">' + [['01', 'Presence', '#a', true], ['02', 'Promenade', '#b', false], ['03', 'Studio', '#c', false]].map(function (r) {
    var on = r[3];
    return '<li class="relative"><span class="trans ' + (on ? 'scale-y-100' : 'scale-y-0') + '"></span><button class="row" aria-expanded="' + on + '">' +
      '<span class="num trans ' + (on ? 'text-accent' : 'text-muted') + '">' + r[0] + '</span><span class="flex-1"><span class="t">' + r[1] + '</span>' +
      '<span class="trans ' + (on ? 'opacity-100' : 'opacity-0') + '" aria-hidden="true">↗</span>' +
      '<span class="grid trans ' + (on ? 'mt-3 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0') + '"><span class="overflow-hidden"><span>' + r[1] + ' text</span>' +
      '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==' + r[2] + '" alt="' + r[1] + '"></span></span></span></button></li>';
  }).join('') + '</ul><div><img id="imm-side" src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==#a" alt="Presence" style="opacity:1">' +
  '<span id="imm-cap">Presence</span></div></section>' +
  '<section id="what"><div class="card"><h3>Card</h3><button type="button" aria-expanded="false" aria-controls="hb-1">Read more</button><div id="hb-1" class="grid grid-rows-[0fr] opacity-0"><div class="overflow-hidden"><p>Body text</p></div></div></div></section>' +
  '</div><script>' +
  'var TABS=[["Legacy","Legacy body"],["Craft","Bohemian glass"],["Brands","Brand trust"]],cur=0;' +
  'function drawTabs(){var tl=document.getElementById("tl");tl.innerHTML="";TABS.forEach(function(t,i){var b=document.createElement("button");b.type="button";b.setAttribute("role","tab");' +
  'b.setAttribute("aria-selected",i===cur?"true":"false");b.className=i===cur?"on":"off";b.innerHTML="<span>"+t[0]+"</span><span class=track>"+(i===cur?"<span class=prog></span>":"")+"</span>";' +
  'b.onclick=function(){cur=i;draw();};tl.appendChild(b);});' +
  'document.getElementById("content").innerHTML="<h2>"+TABS[cur][0]+"</h2><p>"+TABS[cur][1]+"</p>";' +
  'document.getElementById("bg0").className=cur===0?"bright":"dim";document.getElementById("bg1").className=cur===1?"bright":"dim";}' +
  'var FAQ=[["Joining",["Who?","When?"]],["Cost",["How much?","Refunds?"]]],fcur=0,open=-1;' +
  'function drawFaq(){var t=document.getElementById("ftl");t.innerHTML="";FAQ.forEach(function(f,i){var b=document.createElement("button");b.type="button";b.setAttribute("role","tab");' +
  'b.setAttribute("aria-controls","faq-panel");b.setAttribute("aria-selected",i===fcur?"true":"false");b.textContent=f[0];b.onclick=function(){fcur=i;open=-1;drawFaq();};t.appendChild(b);});' +
  'var p=document.getElementById("faq-panel");p.innerHTML="";FAQ[fcur][1].forEach(function(q,j){var d=document.createElement("div");var h=document.createElement("h3");' +
  'var b=document.createElement("button");b.type="button";b.setAttribute("aria-expanded",open===j?"true":"false");b.setAttribute("aria-controls","faq-answer-"+j);b.innerHTML=q+"<span aria-hidden=true class="+(open===j?"turned":"flat")+">"+(open===j?"×":"+")+"</span>";' +
  'b.onclick=function(){open=open===j?-1:j;drawFaq();};h.appendChild(b);d.appendChild(h);if(open===j){var a=document.createElement("div");a.id="faq-answer-"+j;a.textContent="Answer to "+q;d.appendChild(a);}p.appendChild(d);});}' +
  'function draw(){drawTabs();}draw();drawFaq();setInterval(function(){cur=(cur+1)%TABS.length;draw();},10000);' +
  'cur=2;draw();' +   /* the set has moved on by the time the page is read: it opened on the first tab */
  'window.addEventListener("scroll",function(){var s=scrollY>24;document.getElementById("hdr").className=s?"floaty":"bg-clear";});' +
  '</script></body></html>';

(async function () {
  var browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
  try {
    /* ---------- 1. the capture ---------- */
    var page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    /* the tab set opened on its first tab: what settlePage reads first, before anything moves */
    await page.setContent(LIVE.replace('cur=2;draw();', 'setTimeout(function(){cur=2;draw();},1000);'));
    await scraper.settlePage(page);
    var captured = await page.evaluate(scraper.finishPage);
    await page.close();
    var markup = captured.replace(/<script\b[\s\S]*?<\/script>/gi, '');
    var count = function (re) { return (markup.match(re) || []).length; };
    ok(count(/data-rv-tab="0:\d"/g) === 3 && count(/data-rv-tab="1:\d"/g) === 2, 'every tab of both sets is marked', count(/data-rv-tab="/g));
    ok(captured.indexOf('Bohemian glass') !== -1 && captured.indexOf('Brand trust') !== -1 && captured.indexOf('Legacy body') !== -1, 'every tab\'s content is in the capture');
    ok(/data-rv-tab="0:0"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-rv-tab="0:0"/.test(captured), 'the set is put back on the tab it opened on');
    ok(count(/Answer to /g) === 4 && captured.indexOf('Answer to Refunds?') !== -1, 'every FAQ answer, of every category, is in the capture', count(/Answer to /g));
    ok(count(/data-rv-tab-only=/g) === 3, 'the progress bar each tab has only while chosen is kept for that tab', count(/data-rv-tab-only=/g));
    ok(/id="bg0"[^>]*data-rv-tab-classes=|data-rv-tab-classes=[^>]*id="bg0"/.test(captured), 'a background picture fading in with its tab carries its classes for each tab');
    ok(/data-rv-scrolled-class="floaty"/.test(captured), 'the top bar carries its scrolled look');

    /* ---------- 2. the capture brought back by the runtime ---------- */
    var body = /<body[^>]*>([\s\S]*)<\/body>/.exec(captured)[1].replace(/<script\b[\s\S]*?<\/script>/gi, '');
    var built = '<!doctype html><html><head>' + P.SIZED_CSS + '<style>' + CSS + '</style><script>' + RUNTIME + '</script></head><body>' +
      '<div class="rv-imported">' + body + '</div></body></html>';
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent(built, { waitUntil: 'load' });
    await sleep(400);
    var lens = function () {
      return page.evaluate(function () {
        var shown = Array.prototype.filter.call(document.querySelectorAll('#lens [data-rv-tabpanel]'), function (p) { return !p.hidden && p.getClientRects().length; });
        var sel = Array.prototype.map.call(document.querySelectorAll('#tl [role=tab]'), function (t) { return t.getAttribute('aria-selected'); }).join(',');
        var bars = Array.prototype.filter.call(document.querySelectorAll('#tl .prog'), function (p) { return p.getClientRects().length; }).length;
        return { text: shown.map(function (p) { return p.textContent; }).join('|'), sel: sel, bars: bars, bg1: document.getElementById('bg1').className };
      });
    };
    var l0 = await lens();
    ok(l0.text === 'LegacyLegacy body' && l0.sel === 'true,false,false' && l0.bars === 1, 'the page opens on the first tab, one progress bar', l0);
    await page.click('#tl [role=tab]:nth-child(2)');
    await sleep(100);
    var l1 = await lens();
    ok(l1.text === 'CraftBohemian glass' && l1.sel === 'false,true,false' && l1.bars === 1 && l1.bg1 === 'bright', 'a click on a tab shows its content, its picture and its progress bar', l1);
    await page.focus('#tl [role=tab]:nth-child(2)');
    await page.keyboard.press('ArrowRight');
    var l2 = await lens();
    ok(l2.text === 'BrandsBrand trust' && l2.sel === 'false,false,true', 'the arrow keys move between tabs', l2);

    await page.click('#ftl [role=tab]:nth-child(2)');
    await sleep(100);
    var q = await page.evaluateHandle(function () {
      return Array.prototype.filter.call(document.querySelectorAll('#faqs button[aria-expanded]'), function (b) { return b.getClientRects().length; })[1];
    });
    await q.click();
    await sleep(100);
    var faq = await page.evaluate(function () {
      var open = Array.prototype.filter.call(document.querySelectorAll('#faqs button[aria-expanded="true"]'), function (b) { return b.getClientRects().length; });
      var shown = Array.prototype.filter.call(document.querySelectorAll('#faqs [id^="faq-answer"]'), function (a) { return a.getClientRects().length && a.getBoundingClientRect().height > 0 && getComputedStyle(a).opacity === '1'; });
      return { open: open.map(function (b) { return b.textContent; }), sign: open.map(function (b) { return b.querySelector('span').className; }), shown: shown.map(function (a) { return a.textContent; }), panelId: !!document.querySelector('[data-rv-tabpanel="1:1"]#faq-panel') };
    });
    ok(faq.sign.join() === 'turned', 'the open question\'s sign looks as it did open on the original page', faq);
    ok(faq.open.join() === 'Refunds?×' && faq.shown.join() === 'Answer to Refunds?', 'a question of the second FAQ category opens its own answer (not the first category\'s of the same id)', faq);
    ok(faq.panelId, 'the panel the FAQ tabs name keeps its id on the panel on show');

    await page.click('#what button[aria-expanded]');
    await sleep(50);
    var more = await page.evaluate(function () { var b = document.querySelector('#what button[aria-expanded]'); var p = document.getElementById('hb-1'); return { label: b.textContent, h: p.getBoundingClientRect().height, op: getComputedStyle(p).opacity }; });
    ok(more.label === 'Read less' && more.h > 0 && more.op === '1', '"Read more" opens a panel its grid row kept closed, and says "Read less"', more);

    /* the rows whose whole face is the button (ETDavos Immersions): the open look learned from the row open as the
       page came, the picture and its caption beside the list following the open row */
    var imm = function () {
      return page.evaluate(function () {
        var rows = Array.prototype.slice.call(document.querySelectorAll('#imm-list li'));
        return { exp: rows.map(function (li) { return li.querySelector('button').getAttribute('aria-expanded'); }).join(','),
          num: rows.map(function (li) { return li.querySelector('.num').className.replace(/\s*rv-\S+/g, ''); }),
          bar: rows.map(function (li) { return li.firstElementChild.className; }),
          panel: rows.map(function (li) { var p = li.querySelector('.grid'); return p.className + ' h' + Math.round(p.getBoundingClientRect().height); }),
          shown: document.querySelectorAll('#imm-list .rv-shown').length,
          side: document.getElementById('imm-side').getAttribute('src').slice(-2), alt: document.getElementById('imm-side').getAttribute('alt'),
          cap: document.getElementById('imm-cap').textContent };
      });
    };
    await page.evaluate(function () { document.getElementById('imm').scrollIntoView(); });
    await page.click('#imm-list li:nth-child(2) button');
    await sleep(900);
    var i1 = await imm();
    ok(i1.exp === 'false,true,false', 'a row whose text opens inside its button opens, and the open one closes', i1);
    ok(i1.num[0] === 'num trans text-muted' && i1.num[1] === 'num trans text-accent' && /scale-y-0/.test(i1.bar[0]) && /scale-y-100/.test(i1.bar[1]),
      'the row takes the open look the page came with (number, bar), the closed one the closed look', i1);
    ok(/grid-rows-\[1fr\]/.test(i1.panel[1]) && /opacity-100/.test(i1.panel[1]) && /grid-rows-\[0fr\]/.test(i1.panel[0]) && !/ h0$/.test(i1.panel[1]) && / h0$/.test(i1.panel[0]),
      '…its text opens by its own classes (so its transitions play), the other\'s closes', i1.panel);
    ok(i1.side === '#b' && i1.alt === 'Promenade' && i1.cap === 'Promenade', 'the picture and its caption beside the list follow the open row', i1);
    ok(i1.shown === 0, 'no closed row\'s text is forced shown (it fades in as it opens)', i1.shown);
    await page.click('#imm-list li:nth-child(2) button');
    await sleep(300);
    var i2 = await imm();
    ok(i2.exp === 'false,true,false', 'rows a picture follows keep one open: a click on the open row leaves it open', i2.exp);

    var apply = await page.evaluate(function () { return document.getElementById('apply').hasAttribute('data-register-cta'); });
    ok(apply, 'a sign-up button with no link opens the event\'s form (data-register-cta)');

    await page.evaluate(function () { document.getElementById('also').scrollIntoView(); });
    await page.click('#also [data-rv-carousel-next]');
    await sleep(700);
    var car = await page.evaluate(function () { var t = document.querySelector('#also [data-rv-carousel-track]'); return t ? t.scrollLeft : -1; });
    ok(car > 200, 'carousel arrows in the section\'s heading move the row beside it', car);
    await page.evaluate(function () { document.getElementById('also2').scrollIntoView(); });
    await page.click('#also2 [data-rv-carousel-next]');
    await sleep(700);
    var car2 = await page.evaluate(function () { var t = document.querySelector('#also2 [data-rv-carousel-track]'); return t ? [t.getAttribute('role'), t.scrollLeft] : null; });
    ok(car2 && car2[0] === 'region' && car2[1] >= 290 && car2[1] <= 300, 'where the region itself scrolls, it is the track and a step is one card', car2);

    await page.evaluate(function () { window.scrollTo(0, 900); window.dispatchEvent(new Event('scroll')); });
    await sleep(100);
    var hdr = await page.evaluate(function () { return document.getElementById('hdr').className; });
    ok(/(^|\s)floaty(\s|$)/.test(hdr), 'the top bar takes its scrolled look', hdr);
    await page.evaluate(function () { window.scrollTo(0, 0); window.dispatchEvent(new Event('scroll')); });
    await sleep(100);
    hdr = await page.evaluate(function () { return document.getElementById('hdr').className; });
    ok(/(^|\s)bg-clear(\s|$)/.test(hdr) && !/floaty/.test(hdr), 'and its first look again at the top', hdr);

    await page.click('#hdr a[href="#lens"]');
    await sleep(300);
    var land = await page.evaluate(function () { return Math.round(document.getElementById('lens').getBoundingClientRect().top); });
    ok(Math.abs(land) <= 2, 'an in-page link lands on its section', land);
    await page.close();

    /* the same page imported before its bar's scrolled look was read: the clear bar gets a background once scrolled */
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent(built.replace(/ data-rv-scrolled-class="[^"]*"/g, ''), { waitUntil: 'load' });
    await sleep(300);
    await page.evaluate(function () { window.scrollTo(0, 900); window.dispatchEvent(new Event('scroll')); });
    await sleep(100);
    var bar = await page.evaluate(function () { var b = document.getElementById('bar'); return { cls: b.className, bg: getComputedStyle(b).backgroundColor }; });
    ok(/rv-bar-clear/.test(bar.cls) && /rv-bar-solid/.test(bar.cls) && bar.bg !== 'rgba(0, 0, 0, 0)', 'a clear top bar on show gets a background once the visitor scrolls', bar);
    await page.close();

    /* a capture taken with reveals still at their start (Trendies on Lovable): heading words parked tilted below
       their frames, pictures behind shut curtains — and what must stay as it is beside them */
    var PIC = '<img alt="" style="display:block;width:100%;height:100%" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22/%3E">';
    var word = function (id, tf) { return '<span style="display:inline-block;overflow:hidden;padding-bottom:.08em;vertical-align:bottom" aria-hidden="true"><span id="' + id + '" style="display:inline-block;transform:' + tf + '">' + id + '&nbsp;</span></span>'; };
    var parked = '<!doctype html><html><head><style>body{margin:0;font:48px sans-serif}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}</style><script>' + RUNTIME + '</script></head><body><div class="rv-imported">' +
      '<h2><span aria-label="Who Should Enter">' + word('who', 'translateY(110%) rotate(4deg)') + word('should', 'translateY(110%) rotate(4deg)') + word('done', 'none') + '</span></h2>' +
      '<div style="position:relative;overflow:hidden;width:300px;height:200px"><div id="c1" style="position:absolute;inset:0;clip-path:inset(0 0 100% 0)">' + PIC + '</div></div>' +
      '<div style="position:relative;overflow:hidden;width:300px;height:200px"><div id="c2" style="position:absolute;inset:0;clip-path:polygon(0 0, 0 0, 0 100%, 0 100%)">' + PIC + '</div></div>' +
      '<div style="position:relative;width:300px;height:200px">' + PIC + '<div id="hover" style="position:absolute;inset:0;clip-path:inset(0 0 100% 0);background:#000;color:#fff">More</div></div>' +
      '<div id="shape" style="width:200px;height:200px;clip-path:circle(50%)">' + PIC + '</div>' +
      '<span class="sr-only" id="sr">Only for screen readers</span>' +
      '<div style="overflow:hidden;width:300px"><div id="track" style="display:flex;width:900px;transform:translate3d(-300px,0,0)"><p style="flex:0 0 300px">A</p><p style="flex:0 0 300px">B</p><p style="flex:0 0 300px">C</p></div></div>' +
      '</div></body></html>';
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent(parked, { waitUntil: 'load' });
    await sleep(300);
    var reveal = await page.evaluate(function () {
      var cls = function (id) { return document.getElementById(id).className; };
      var inFrame = function (id) { var a = document.getElementById(id).getBoundingClientRect(), f = document.getElementById(id).parentElement.getBoundingClientRect(); return a.top >= f.top - 1 && a.bottom <= f.bottom + 1; };
      var clip = function (id) { return getComputedStyle(document.getElementById(id)).clipPath; };
      return { who: inFrame('who'), should: inFrame('should'), done: cls('done'), c1: clip('c1'), c2: clip('c2'), hover: clip('hover'), shape: clip('shape'), sr: clip('sr'), track: [cls('track'), getComputedStyle(document.getElementById('track')).transform] };
    });
    ok(reveal.who && reveal.should, 'the words of a heading left tilted below their frames rise into them', reveal);
    ok(reveal.done === '', 'a word already in place is left alone', reveal);
    ok(reveal.c1 === 'none' && reveal.c2 === 'none', 'a picture behind a shut curtain (inset or flat shape) shows', reveal);
    ok(reveal.hover !== 'none' && reveal.shape !== 'none' && reveal.sr !== 'none', 'a shut layer over other content, a picture\'s own shape and a screen-reader-only label keep their clip', reveal);
    ok(reveal.track[0] === '' && reveal.track[1] !== 'none', 'a row wider than its frame keeps where it was moved to', reveal);
    await page.close();

    /* ---------- 3. the page's own motion: recorded (motionRecorder, settlePage) and played again (playMotion) ----------
       As framer-motion runs it: an entrance as the page opens (a delay in its timing), entrances set off by an
       IntersectionObserver with a margin (one delayed by a later start, as framer delays a transform), a loop, a
       style rewritten on every scroll, and one entrance whose narrow trigger the walk steps over. */
    var MOVES = '<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px sans-serif}.tall{height:1400px}' +
      '#frame{overflow:hidden;height:40px}#word{display:inline-block}.box{height:200px;background:#ccc}#par{height:200px}#late{height:20px}</style></head><body>' +
      '<h1 id="intro" style="opacity:0">Intro</h1><div id="spin" style="width:20px">o</div><div class="tall"></div>' +
      '<section id="sec"><div id="frame"><span id="word" style="transform:translateY(110%)">Word</span></div><div id="card" class="box" style="opacity:0">Card</div></section>' +
      '<div class="tall"></div><div id="par" style="transform:translateY(0px)">Parallax</div><div class="tall"></div><div id="late" style="opacity:0">Late</div><div class="tall"></div>' +
      '<script>' +
      'function settle(el, prop, value, a) { a.finished.then(function () { el.style[prop] = value; a.cancel(); }); }' +
      'var intro = document.getElementById("intro");' +
      'settle(intro, "opacity", "1", intro.animate({ opacity: [0, 1] }, { duration: 600, delay: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }));' +
      'document.getElementById("spin").animate({ transform: ["rotate(0deg)", "rotate(360deg)"] }, { duration: 2000, iterations: Infinity });' +
      'var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; io.unobserve(e.target);' +
      '  var w = document.getElementById("word"), c = document.getElementById("card");' +
      '  var a = w.animate({ transform: ["translateY(110%)", "translateY(0%)"] }, { duration: 500, fill: "both" }); a.startTime = document.timeline.currentTime + 80; settle(w, "transform", "translateY(0%)", a);' +
      '  settle(c, "opacity", "1", c.animate({ opacity: [0, 1] }, { duration: 500, delay: 100, fill: "both" })); }); }, { rootMargin: "0px 0px -10% 0px" });' +
      'io.observe(document.getElementById("sec"));' +
      'var late = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; late.unobserve(e.target);' +
      '  settle(e.target, "opacity", "1", e.target.animate({ opacity: [0, 1] }, { duration: 300, fill: "both" })); }); }, { rootMargin: "-48% 0px -48% 0px", threshold: 1 });' +
      'late.observe(document.getElementById("late"));' +
      'addEventListener("scroll", function () { document.getElementById("par").style.transform = "translateY(" + Math.round(scrollY * 0.2) + "px)"; });' +
      '</script></body></html>';
    var server = require('http').createServer(function (req, res) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(MOVES); });
    await new Promise(function (r) { server.listen(0, '127.0.0.1', r); });
    page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800 });
    await page.evaluateOnNewDocument(scraper.motionRecorder);
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'load' });
    await sleep(1200);
    await scraper.settlePage(page);
    var movedHtml = await page.evaluate(scraper.finishPage);
    await page.close();
    server.close();
    var motionOf = function (id) {
      var m = new RegExp('<[a-z0-9]+ [^>]*id="' + id + '"[^>]*>').exec(movedHtml);
      var a = m && /data-rv-motion="([^"]*)"/.exec(m[0]);
      return { tag: m && m[0], m: a ? JSON.parse(a[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')) : null };
    };
    var mi = motionOf('intro'), ms = motionOf('spin'), mw = motionOf('word'), mc = motionOf('card'), mp = motionOf('par'), ml = motionOf('late');
    ok(mi.m && mi.m.on === 'load' && mi.m.a.length === 1 && mi.m.a[0].d === 600 && Math.abs(mi.m.a[0].w - 200) <= 40 && /cubic-bezier/.test(mi.m.a[0].e),
      'an entrance as the page opens is recorded with its length, delay and easing', mi.m);
    ok(ms.m && !ms.m.on && ms.m.l && ms.m.l[0].i === 'inf' && ms.m.l[0].d === 2000, 'a loop is recorded as a loop', ms.m);
    ok(mw.m && mw.m.on === 'view' && mw.m.v && mw.m.v.m === '0px 0px -10% 0px' && mw.m.v.u === 2 && Math.abs((mw.m.a[0].w || 0) - 80) <= 40,
      'an entrance set off by a watched container: the container (2 up), its margin, and a delay given as a later start', mw.m);
    ok(mc.m && mc.m.on === 'view' && mc.m.v && mc.m.v.u === 1 && Math.abs((mc.m.a[0].w || 0) - 100) <= 40, 'and its sibling, one up, with its own delay', mc.m);
    ok(mp.m && !mp.m.on && mp.m.s && mp.m.s.transform && mp.m.s.transform.length >= 3, 'a style rewritten as the page scrolls is recorded by place', mp.m);
    ok(ml.m && ml.m.on === 'view' && /opacity:\s*1/.test(ml.tag), 'an entrance the walk stepped over is brought into view and recorded', ml.tag);
    ok(/id="word"[^>]*style="[^"]*translateY\(0%\)/.test(movedHtml) && /id="card"[^>]*style="[^"]*opacity:\s*1/.test(movedHtml) && /id="intro"[^>]*style="[^"]*opacity:\s*1/.test(movedHtml),
      'the capture holds each element as its entrance ends');

    var movedBody = /<body[^>]*>([\s\S]*)<\/body>/.exec(movedHtml)[1].replace(/<script\b[\s\S]*?<\/script>/gi, '');
    var replay = function (extra) {
      return '<!doctype html><html' + (extra || '') + '><head><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px sans-serif}.tall{height:1400px}' +
        '#frame{overflow:hidden;height:40px}#word{display:inline-block}.box{height:200px;background:#ccc}#par{height:200px}#late{height:20px}</style><script>' + RUNTIME + '</script></head><body>' +
        '<div class="rv-imported">' + movedBody + '</div></body></html>';
    };
    var looks = function () {
      return page.evaluate(function () {
        function anims(id) { return document.getAnimations().filter(function (a) { return a.effect && a.effect.target && a.effect.target.id === id; }).map(function (a) { return a.playState; }); }
        function ty(id) { var t = getComputedStyle(document.getElementById(id)).transform; var m = /matrix\(([^)]*)\)/.exec(t); return m ? +m[1].split(',')[5] : 0; }
        return { ready: document.documentElement.hasAttribute('data-rv-motion-ready'), intro: anims('intro'), spin: anims('spin'), word: anims('word'), card: anims('card'),
          wordY: ty('word'), cardOp: getComputedStyle(document.getElementById('card')).opacity, parY: ty('par'), shown: document.querySelectorAll('[data-rv-motion].rv-shown').length };
      });
    };
    page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 800 });
    await page.setContent(replay(), { waitUntil: 'load' });
    await sleep(150);
    var l0 = await looks();
    ok(l0.ready && l0.intro.length === 1 && l0.spin.join() === 'running', 'the entrance as the page opens plays at once, the loop runs', l0);
    ok(l0.word.join() === 'paused' && l0.wordY > 15 && l0.card.join() === 'paused' && l0.cardOp === '0', 'what comes in later is held at its start, out of sight', l0);
    ok(l0.shown === 0, 'nothing held is taken for content stuck hidden (rv-shown)', l0);
    await page.evaluate(function () { window.scrollTo(0, document.getElementById('sec').offsetTop - 300); });
    await sleep(150);
    var l1 = await looks();
    ok(l1.word.join() === 'running' && l1.card.join() === 'running', 'coming into view sets the entrances off', l1);
    await sleep(900);
    var l2 = await looks();
    ok(l2.word.length === 0 && Math.abs(l2.wordY) < 0.5 && l2.cardOp === '1' && l2.intro.length === 0, 'each entrance ends where the capture has the element, and lets it go', l2);
    var par = [];
    for (var py of [1000, 2000]) {
      await page.evaluate(function (y) { window.scrollTo(0, y); }, py);
      await sleep(120);
      par.push((await looks()).parY);
    }
    ok(par[1] > par[0] && Math.abs(par[1] - par[0] - 200) <= 30, 'a style tied to the scroll follows the scroll as it did (a fifth of it)', par);
    await page.close();

    page = await browser.newPage();
    await page.setContent(replay(), { waitUntil: 'load' });
    await sleep(100);
    await page.evaluate(function () { window.dispatchEvent(new Event('beforeprint')); });
    await sleep(50);
    var pr = await looks();
    ok(pr.cardOp === '1' && Math.abs(pr.wordY) < 0.5, 'a printed page shows everything as it ends', pr);
    await page.close();

    for (var mode of ['editing', 'reduce']) {
      page = await browser.newPage();
      if (mode === 'reduce') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setContent(replay(mode === 'editing' ? ' data-rv-editing' : ''), { waitUntil: 'load' });
      await sleep(150);
      var still = await looks();
      ok(!still.intro.length && !still.word.length && !still.card.length && !still.spin.length && still.cardOp === '1' && Math.abs(still.wordY) < 0.5 && still.ready === (mode === 'reduce'),
        mode === 'editing' ? 'in the editor nothing moves, everything shows, and the page is not marked as taken over' : 'a visitor who asked for no motion sees everything still', still);
      await page.close();
    }

    /* ---------- 3b. a site's no-motion rules: one that shows what a script was to reveal is applied for everyone;
       one that stands a for-ever animation still (birds crossing the banner) is not ---------- */
    var loopCss = '@keyframes fly{from{transform:translateX(0)}to{transform:translateX(600px)}}' +
      '.bird{width:20px;height:20px;background:#000;animation:4s linear infinite fly}.tick{animation:var(--d,3s) linear infinite fly}.reveal{opacity:0}' +
      '@media (prefers-reduced-motion:reduce){.bird,.tick{opacity:.8!important;animation:none!important;transform:none!important}.reveal{opacity:1!important}}';
    var loopPage = '<!doctype html><html><head><style data-rv-imported-css="page">' + loopCss + '</style><script>' + RUNTIME + '</script></head><body>' +
      '<div class="rv-imported"><div class="bird" id="bird"></div><div class="tick" id="tick">news</div><p class="reveal" id="reveal">Shown</p>' +
      '<div id="own" style="animation:4s linear infinite fly;width:10px;height:10px"></div></div></body></html>';
    for (var lm of ['visitor', 'reduce']) {
      page = await browser.newPage();
      if (lm === 'reduce') await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setContent(loopPage, { waitUntil: 'load' });
      await sleep(400);
      var lp = await page.evaluate(function () {
        function x(id) { return Math.round(document.getElementById(id).getBoundingClientRect().left); }
        var a = [x('bird'), x('tick')];
        return new Promise(function (res) { setTimeout(function () {
          res({ before: a, after: [x('bird'), x('tick')], reveal: getComputedStyle(document.getElementById('reveal')).opacity,
            settled: (document.querySelector('style[data-rv-settled]') || {}).textContent || '' });
        }, 500); });
      });
      if (lm === 'visitor') {
        ok(lp.after[0] > lp.before[0] + 20 && lp.after[1] > lp.before[1] + 20 && !/\.bird|\.tick/.test(lp.settled),
          'what the page keeps moving for ever goes on moving: its no-motion rule is not applied for everyone (a rule\'s loop, and one set with var())', lp);
        ok(lp.reveal === '1' && /\.reveal/.test(lp.settled), 'a no-motion rule that shows what a script was to reveal is still applied for everyone', lp);
      } else {
        ok(lp.after[0] === lp.before[0] && lp.after[1] === lp.before[1] && lp.reveal === '1', 'a visitor who asked for no motion: the site\'s own rules stand the loops still', lp);
      }
      await page.close();
    }

    /* ---------- 5. buttons that are not tabs (lovable-scraper-service switches.js) ----------
       ETCIO Annual Conclave 2027 (Google AI Studio, 18 Dec 2026): a row of years whose story shows in another
       column, a row of pillars with arrows beside it, a strip that arrows slide, "Show all", photos that open
       large, a chat, a "Back to top" that comes only once scrolled, a "Replay" — all of it the page's script,
       none of it marked as tabs. Each is pressed at capture and done again by the runtime. */
    var CSS5 = 'body{margin:0;font:16px sans-serif}section{min-height:500px}.on{font-weight:700}.pop{display:inline-block;animation:pop .6s forwards}' +
      '@keyframes pop{from{opacity:0}to{opacity:1}}.ov{position:fixed;inset:0;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center}';
    var LIVE5 = '<!doctype html><html><head><style>' + CSS5 + '</style></head><body><main>' +
      '<section id="journey"><div class="cols"><div id="story"></div><div id="years"></div></div></section>' +
      '<section id="pillars"><div><button type="button" aria-label="Previous pillar" id="pp">‹</button><button type="button" aria-label="Next pillar" id="pn">›</button></div><div id="pil"></div><p id="pilbody"></p></section>' +
      '<section id="slides"><div style="overflow:hidden;width:300px"><div id="track" style="display:flex;transform:translateX(0px)"><div style="flex:0 0 300px">S1</div><div style="flex:0 0 300px">S2</div><div style="flex:0 0 300px">S3</div></div></div>' +
      '<button type="button" aria-label="Previous slide">‹</button><button type="button" aria-label="Next slide">›</button></section>' +
      '<section id="more"><ul id="list"><li>One</li><li>Two</li></ul><button type="button" id="all">Show all</button></section>' +
      '<section id="gal"><button type="button" aria-label="View photo 1">P1</button><button type="button" aria-label="View photo 2">P2</button></section>' +
      '<section id="redo"><div id="draw"><span class="pop">A</span><span class="pop">B</span></div><button type="button" id="replay">Replay</button></section>' +
      '</main><button type="button" id="chat" aria-label="Ask the assistant" style="position:fixed;right:10px;bottom:10px">Ask</button><script>' +
      'var Y=[["2019","Story of 2019"],["2020","Story of 2020"],["2021","Story of 2021"]],y=2;' +
      'function years(){var r=document.getElementById("years");r.innerHTML="";Y.forEach(function(t,i){var b=document.createElement("button");b.type="button";' +
      'b.setAttribute("aria-pressed",i===y?"true":"false");b.className=i===y?"on":"off";b.textContent=t[0];b.onclick=function(){y=i;years();};r.appendChild(b);});' +
      'document.getElementById("story").innerHTML="<h3>"+Y[y][0]+"</h3><p>"+Y[y][1]+"</p>";}years();' +
      'var PI=["Alpha","Beta","Gamma","Delta"],pc=0;function pil(){var r=document.getElementById("pil");r.innerHTML="";PI.forEach(function(t,i){var b=document.createElement("button");' +
      'b.type="button";b.className=i===pc?"on":"off";b.textContent=t;b.onclick=function(){pc=i;pil();};r.appendChild(b);});document.getElementById("pilbody").textContent="Pillar "+PI[pc];}pil();' +
      'document.getElementById("pp").onclick=function(){pc=(pc+3)%4;pil();};document.getElementById("pn").onclick=function(){pc=(pc+1)%4;pil();};' +
      'var si=0,tr=document.getElementById("track");Array.prototype.forEach.call(document.querySelectorAll("#slides > button"),function(b,i){b.onclick=function(){si=(si+(i?1:2))%3;tr.style.transform="translateX("+(-300*si)+"px)";};});' +
      'var on=false;document.getElementById("all").onclick=function(){on=!on;document.getElementById("list").innerHTML=on?"<li>One</li><li>Two</li><li>Three</li><li>Four</li>":"<li>One</li><li>Two</li>";this.textContent=on?"Show less":"Show all";};' +
      'function shut(){var o=document.querySelector(".ov");if(o)o.remove();}document.addEventListener("keydown",function(e){if(e.key==="Escape")shut();});' +
      'function photo(n){shut();var o=document.createElement("div");o.className="ov";o.innerHTML="<div role=dialog aria-label=Photo><p>Photo "+(n+1)+"</p><button type=button aria-label=Close>×</button>' +
      '<button type=button aria-label=\'Previous photo\'>‹</button><button type=button aria-label=\'Next photo\'>›</button></div>";' +
      'o.querySelector("[aria-label=Close]").onclick=shut;document.body.appendChild(o);}' +
      'Array.prototype.forEach.call(document.querySelectorAll("#gal button"),function(b,i){b.onclick=function(){photo(i);};});' +
      'document.getElementById("chat").onclick=function(){var o=document.createElement("div");o.className="ov";o.innerHTML="<div role=dialog><input type=text placeholder=Ask></div>";document.body.appendChild(o);};' +
      'document.getElementById("replay").onclick=function(){var d=document.getElementById("draw");d.innerHTML=d.innerHTML;};' +
      'window.addEventListener("scroll",function(){var b=document.getElementById("totop");if(scrollY>400&&!b){b=document.createElement("button");b.type="button";b.id="totop";b.textContent="Back to top";' +
      'b.style.cssText="position:fixed;left:10px;bottom:10px";b.onclick=function(){scrollTo(0,0);};document.body.appendChild(b);}else if(scrollY<=400&&b)b.remove();});' +
      '</script></body></html>';
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent(LIVE5);
    await scraper.settlePage(page);
    var cap5 = (await page.evaluate(scraper.finishPage)).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    await page.close();
    var c5 = function (re) { return (cap5.match(re) || []).length; };
    ok(c5(/<button[^>]*data-rv-tab="sw\d+:[0-2]"[^>]*>20(19|20|21)</g) === 3 && cap5.indexOf('Story of 2019') !== -1 && cap5.indexOf('Story of 2020') !== -1,
      'a row of years (aria-pressed) is a set, each year\'s story kept, though it stands in another column', c5(/data-rv-tab="/g));
    ok(c5(/data-rv-tab-step="sw\d+:-?1"/g) >= 6, 'the arrows beside a row, beside a strip, and "Show all" step', c5(/data-rv-tab-step=/g));
    ok(/id="track"[^>]*data-rv-tab-attrs=/.test(cap5) && cap5.indexOf('translateX(-600px)') !== -1, 'a strip the arrows slide carries its place per state', /<div id="track"[^>]*>/.exec(cap5));
    ok(c5(/data-rv-dialog-open="/g) === 2 && c5(/data-rv-dialog="/g) === 2 && c5(/data-rv-dialog-close/g) === 2 && c5(/data-rv-dialog-step="1"/g) === 2, 'each photo\'s pop-up is copied, its close button and arrows marked');
    ok(/id="chat"[^>]*data-rv-dead="popup"|data-rv-dead="popup"[^>]*id="chat"/.test(cap5) && cap5.indexOf('placeholder="Ask"') === -1, 'a chat pop-up (a box to type in) is not copied; its button is marked for the import to take away');
    ok(/data-rv-float=""[\s\S]{0,200}data-rv-scroll="top"|data-rv-scroll="top"[^>]*>Back to top/.test(cap5) && c5(/data-rv-float/g) === 1, '"Back to top", there only once scrolled, is kept to show once scrolled', cap5.slice(cap5.lastIndexOf('Back to top') - 300, cap5.lastIndexOf('Back to top') + 20));
    ok(/id="replay"[^>]*data-rv-replay|data-rv-replay[^>]*id="replay"/.test(cap5), '"Replay" is marked to play its section\'s animations again');
    ok(cap5.indexOf('data-rv-sw-') === -1, 'the capture\'s own working marks are gone');

    var body5 = /<body[^>]*>([\s\S]*)<\/body>/.exec(cap5)[1];
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent('<!doctype html><html><head><style>' + CSS5 + '</style><script>' + RUNTIME + '</script></head><body><div class="rv-imported">' + body5 + '</div></body></html>', { waitUntil: 'load' });
    await sleep(400);
    var r5 = await page.evaluate(async function () {
      function w(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
      function seen(sel) { return Array.prototype.filter.call(document.querySelectorAll(sel), function (e) { return e.getClientRects().length && !e.closest('[hidden]'); }); }
      function txt(sel) { return seen(sel).map(function (e) { return e.textContent.trim(); }).join('|'); }
      function btn(t) { return seen('button').filter(function (b) { return (b.getAttribute('aria-label') || b.textContent).trim() === t; })[0]; }
      var out = {};
      out.story0 = txt('#journey p');
      btn('2019').click(); await w(50);
      out.story1 = txt('#journey p');
      out.pressed = btn('2019').getAttribute('aria-pressed') + btn('2021').getAttribute('aria-pressed');
      out.pil0 = txt('#pilbody');
      btn('Next pillar').click(); await w(50); out.pil1 = txt('#pilbody');
      btn('Previous pillar').click(); btn('Previous pillar').click(); await w(50); out.pil2 = txt('#pilbody');
      btn('Next slide').click(); await w(50); out.slide = document.getElementById('track').style.transform;
      btn('Show all').click(); await w(50); out.all = seen('#list li').length + ':' + (btn('Show less') ? 'less' : '-');
      btn('Show less').click(); await w(50); out.less = seen('#list li').length;
      btn('View photo 2').click(); await w(50); out.photo = txt('[data-rv-dialog] p');
      btn('Next photo').click(); await w(50); out.photoNext = txt('[data-rv-dialog] p');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(50);
      out.closed = seen('[data-rv-dialog]').length + ':' + document.documentElement.hasAttribute('data-rv-modal');
      out.chat = seen('#chat').length;
      window.scrollTo(0, 0); await w(100);
      out.floatTop = seen('[data-rv-float]').length;
      window.scrollTo(0, 1500); await w(100);
      out.floatScrolled = seen('[data-rv-float]').length;
      var top = btn('Back to top');
      if (top) { top.click(); await w(1200); }
      out.y = Math.round(window.scrollY);
      var anim = document.querySelector('#draw .pop').getAnimations()[0];
      await w(700);
      btn('Replay').click(); await w(30);
      var again = document.querySelector('#draw .pop').getAnimations()[0];
      out.replayed = !!(anim && again && again.currentTime < 400);
      return out;
    });
    await page.close();
    ok(r5.story0 === 'Story of 2021' && r5.story1 === 'Story of 2019' && r5.pressed === 'truefalse', 'a year shows its own story (the page opened on its last), and is the one pressed', r5);
    ok(r5.pil0 === 'Pillar Alpha' && r5.pil1 === 'Pillar Beta' && r5.pil2 === 'Pillar Delta', 'the arrows step through the row beside them, round the ends', r5);
    ok(r5.slide === 'translateX(-300px)', 'the strip\'s arrow slides it', r5);
    ok(r5.all === '4:less' && r5.less === 2, '"Show all" shows all and becomes "Show less", which puts it back', r5);
    ok(r5.photo === 'Photo 2' && r5.photoNext === 'Photo 1' && r5.closed === '0:false', 'a photo opens large, its arrow goes to the next photo of the row (round the end), Escape shuts it', r5);
    ok(r5.chat === 0, 'the chat that needs the original site is not shown', r5);
    ok(r5.floatTop === 0 && r5.floatScrolled === 1 && r5.y === 0, '"Back to top" comes once scrolled and goes to the top', r5);
    ok(r5.replayed, '"Replay" plays the drawing again', r5);

    /* ---------- 6. a menu button that scrolls the page smoothly past a section held in place (18 Dec 2026:
       making-ai-work's "THE PEOPLE" scrolled with Lenis; its held "questions" section, fixed on the way, was taken
       for a pop-up and hidden: the copy was 4 screens shorter) ---------- */
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent('<!doctype html><html><head><style>body{margin:0}section{height:900px}.pin-spacer{height:1700px}#held{height:800px;background:#123}</style></head><body>' +
      '<header style="position:fixed;top:0;left:0;right:0;z-index:5"><nav><button type="button" id="go">THE PEOPLE</button></nav></header><main>' +
      '<section id="intro"><h2>Intro</h2></section><div class="pin-spacer"><div id="held"><h2>The questions</h2><p>Held while scrolled</p></div></div>' +
      '<section id="people"><h2>The people</h2></section><section><h2>End</h2></section></main><script>' +
      'var held=document.getElementById("held"),sp=held.parentElement;' +
      'function pin(){var t=sp.offsetTop,y=scrollY;held.style.cssText=y>=t&&y<t+900?"position:fixed;top:0;left:0;width:1200px;height:800px":"";}' +
      'window.addEventListener("scroll",pin);' +
      'document.getElementById("go").onclick=function(){var from=scrollY,to=document.getElementById("people").offsetTop,t0=performance.now();' +
      '(function f(t){var k=Math.min(1,(t-t0)/700);scrollTo(0,from+(to-from)*k);if(k<1)requestAnimationFrame(f);})(t0);};' +
      '</script></body></html>');
    await scraper.settlePage(page);
    var y6 = await page.evaluate(function () { return window.scrollY; });
    var cap6 = (await page.evaluate(scraper.finishPage)).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    await page.close();
    ok(cap6.indexOf('data-rv-dialog') === -1 && /<div id="held"[^>]*>(?:(?!<\/div>)[\s\S])*The questions/.test(cap6) && !/data-rv-dialog[^>]*>[\s\S]{0,400}The questions/.test(cap6),
      'a section held in place while a menu button scrolls the page is not taken for a pop-up: it stays in the page', cap6.slice(cap6.indexOf('pin-spacer') - 50, cap6.indexOf('pin-spacer') + 300));
    ok(y6 === 0, 'the page is back at its top, standing still, once the buttons have been pressed', y6);

    /* ---------- 7. what a page does as it is looked at (CIO Annual Conclave 2027, 18 Dec 2026: "the Five
       Enterprise Challenges are expanding on mouse hover", "the numbers … increase from 0 to their desired
       number", and gaps: a closed card's words and a line of each closed answer showing) ---------- */
    var CSS7 = 'body{margin:0;font:16px sans-serif}section{min-height:900px}.card{display:block;width:300px;height:120px;position:relative}' +
      '.opacity-0{opacity:0}.bar{height:8px;background:#c00;transform-origin:left;transition:transform 1s ease-out}' +
      '.rv{opacity:0;transform:translateY(24px);transition:opacity .6s,transform .6s}.rv.is-visible{opacity:1;transform:none}.pb{padding-bottom:24px}';
    var LIVE7 = '<!doctype html><html><head><style>' + CSS7 + '</style></head><body>' +
      '<section id="cards"><div id="row">' + ['Alpha', 'Beta', 'Gamma'].map(function (t, i) {
        return '<button type="button" aria-pressed="' + (i === 0) + '" class="card"><span>' + t + '</span><p class="txt' + (i ? ' opacity-0' : '') + '">' + t + ' in full</p></button>';
      }).join('') + '</div></section>' +
      '<section id="stats"><h2>Stats</h2><strong id="num">0%</strong><div id="bar" class="bar" style="transform: scaleX(0);"></div><span id="year">2027</span></section>' +
      '<section id="more"><div id="block" class="rv"><h2>Faded in</h2><p>By its class</p></div><div id="decoy"><p>Watched, never changing</p></div></section>' +
      '<section id="faq"><div class="row"><button type="button" aria-expanded="false" id="q1">Where is it?</button></div></section>' +
      '<script>' +
      'var bs=[].slice.call(document.querySelectorAll(".card"));' +
      'function choose(i){bs.forEach(function(b,j){b.setAttribute("aria-pressed",String(i===j));b.querySelector(".txt").className="txt"+(i===j?"":" opacity-0");});}' +
      'bs.forEach(function(b,j){b.addEventListener("mouseenter",function(){choose(j);});b.addEventListener("click",function(){choose(j);});});' +
      'var num=document.getElementById("num"),bar=document.getElementById("bar");' +
      'var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io.disconnect();bar.style.transform="scaleX(0.58)";var t0=performance.now();' +
      '(function f(t){var k=Math.min(1,(t-t0)/700);num.textContent=Math.round(58*(1-Math.pow(1-k,3)))+"%";if(k<1)requestAnimationFrame(f);})(t0);});},{threshold:0.2});' +
      'io.observe(document.getElementById("stats"));' +
      'var rv=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;rv.unobserve(e.target);e.target.classList.add(e.target.id==="block"?"is-visible":"seen");});},{threshold:0.1});' +
      'rv.observe(document.getElementById("block"));rv.observe(document.getElementById("decoy"));' +
      'document.getElementById("q1").onclick=function(){var o=this.getAttribute("aria-expanded")==="true";this.setAttribute("aria-expanded",String(!o));' +
      'var a=document.getElementById("a1");if(o){a&&a.remove();}else{a=document.createElement("div");a.id="a1";a.className="pb";a.textContent="In Goa, in May.";this.parentElement.appendChild(a);}};' +
      '</script></body></html>';
    var server7 = require('http').createServer(function (req, res) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(LIVE7); });
    await new Promise(function (r) { server7.listen(0, '127.0.0.1', r); });
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.evaluateOnNewDocument(scraper.motionRecorder);
    await page.goto('http://127.0.0.1:' + server7.address().port + '/', { waitUntil: 'load' });
    await sleep(600);
    await scraper.settlePage(page);
    var cap7 = (await page.evaluate(scraper.finishPage)).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    await page.close();
    server7.close();
    var attr7 = function (id, name) {
      var m = new RegExp('<[^>]*id="' + id + '"[^>]*>').exec(cap7), a = m && new RegExp(name + '="([^"]*)"').exec(m[0]);
      return a ? a[1].replace(/&quot;/g, '"') : null;
    };
    ok((cap7.match(/<button[^>]*data-rv-tab-hover="1"/g) || []).length === 3, 'cards the page opens as the pointer comes onto them are marked to do so', cap7.slice(cap7.indexOf('id="row"'), cap7.indexOf('id="row"') + 600));
    var count7 = JSON.parse(attr7('num', 'data-rv-count') || 'null');
    ok(count7 && count7.f === 0 && count7.d >= 300 && count7.d <= 1500 && /58%/.test(cap7) && attr7('year', 'data-rv-count') === null,
      'a number counted up as it comes into view is marked (from 0, about as long as it took); a number that never moved is not', count7);
    var bar7 = JSON.parse(attr7('bar', 'data-rv-motion') || 'null');
    ok(bar7 && bar7.on === 'view' && bar7.a && bar7.a[0].d === 1000 && bar7.a[0].k[0].transform === 'scaleX(0)' && bar7.a[0].k[1].transform === 'scaleX(0.58)',
      'a bar whose width is set once as it comes into view, its stylesheet easing it there, grows as an entrance', bar7);
    ok(/"c":"is-visible"/.test(attr7('block', 'data-rv-class-in') || '') && attr7('decoy', 'data-rv-class-in') === null,
      'a block a class fades in as it comes into view is marked; a class that changes nothing is not', [attr7('block', 'data-rv-class-in'), attr7('decoy', 'data-rv-class-in')]);
    ok(/id="a1"[^>]*style="[^"]*height: 0px[^"]*padding-top: 0px; padding-bottom: 0px/.test(cap7), 'a closed answer is kept closed with no padding', /<div[^>]*id="a1"[^>]*>/.exec(cap7));

    var body7 = /<body[^>]*>([\s\S]*)<\/body>/.exec(cap7)[1];
    page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 800 });
    await page.setContent('<!doctype html><html><head><style>' + CSS7 + '</style><script>' + RUNTIME + '</script></head><body><div class="rv-imported">' + body7 + '</div></body></html>', { waitUntil: 'load' });
    await sleep(400);
    var shown7 = function () {
      return page.evaluate(function () {
        var on = [].filter.call(document.querySelectorAll('.card'), function (b) { return b.offsetParent && !b.closest('[hidden]') && b.getAttribute('aria-pressed') === 'true'; });
        var txt = [].filter.call(document.querySelectorAll('.card .txt'), function (t) { return t.offsetParent && !t.closest('[hidden]'); }).map(function (t) { return t.textContent.split(' ')[0] + ':' + getComputedStyle(t).opacity; });
        return (on[0] ? on[0].querySelector('span').textContent : '') + '|' + txt.join(',');
      });
    };
    var rest7 = await shown7();
    var beta = await page.evaluate(function () { var b = [].filter.call(document.querySelectorAll('.card'), function (x) { return x.offsetParent && !x.closest('[hidden]'); })[1].getBoundingClientRect(); return { x: b.left + 40, y: b.top + 40 }; });
    await page.mouse.move(beta.x, beta.y, { steps: 3 });
    await sleep(300);
    var hovered7 = await shown7();
    var r7 = await page.evaluate(async function () {
      function w(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
      var out = { blockBefore: getComputedStyle(document.getElementById('block')).opacity, numBefore: document.getElementById('num').textContent };
      document.getElementById('stats').scrollIntoView(); await w(250);
      out.numDuring = document.getElementById('num').textContent;
      out.barDuring = new DOMMatrix(getComputedStyle(document.getElementById('bar')).transform).a;
      await w(1300);
      out.numAfter = document.getElementById('num').textContent;
      out.barAfter = Math.round(new DOMMatrix(getComputedStyle(document.getElementById('bar')).transform).a * 100) / 100;
      document.getElementById('more').scrollIntoView(); await w(900);
      out.blockAfter = getComputedStyle(document.getElementById('block')).opacity;
      var a = document.getElementById('a1');
      out.closed = a.getBoundingClientRect().height;
      document.getElementById('q1').click(); await w(400);
      out.open = Math.round(a.getBoundingClientRect().height) + ':' + getComputedStyle(a).paddingBottom;
      document.getElementById('q1').click(); await w(400);
      out.closedAgain = a.getBoundingClientRect().height;
      return out;
    });
    await page.close();
    ok(rest7 === 'Alpha|Alpha:1,Beta:0,Gamma:0', 'a closed card\'s words stay hidden as the page had them', rest7);
    ok(hovered7.indexOf('Beta|') === 0 && /Beta:1/.test(hovered7) && /Alpha:0/.test(hovered7), 'the pointer on a card opens it, as on the original', hovered7);
    ok(r7.numBefore === '0%' && parseInt(r7.numDuring, 10) > 0 && parseInt(r7.numDuring, 10) < 58 && r7.numAfter === '58%', 'the number counts up from 0 to 58% as it comes into view', r7);
    ok(r7.barDuring < 0.58 && r7.barAfter === 0.58, 'the bar grows to where it stands as it comes into view', r7);
    ok(r7.blockBefore === '0' && r7.blockAfter === '1', 'the block is faded in by its class as it comes into view', r7);
    ok(r7.closed === 0 && r7.open === '42:24px' && r7.closedAgain === 0, 'a closed answer shows nothing of itself; it opens with its padding and closes again', r7);

    /* ---------- 4. a banner picture sized by a layered class ---------- */
    page = await browser.newPage();
    await page.setContent('<!doctype html><html><head>' + P.SIZED_CSS + '<style>' + CSS + '</style></head><body>' +
      '<div style="height:500px;width:400px"><img id="a" class="h-full" data-rv-sized width="100" height="50" style="width:200px" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%2250%22/%3E"></div>' +
      '<div style="width:400px"><img id="b" data-rv-sized width="100" height="50" style="width:200px" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%2250%22/%3E"></div></body></html>', { waitUntil: 'load' });
    var hs = await page.evaluate(function () { return [document.getElementById('a').getBoundingClientRect().height, document.getElementById('b').getBoundingClientRect().height]; });
    ok(hs[0] === 500, 'a picture whose class (in a layer) fills its banner keeps that height', hs);
    ok(hs[1] === 100, 'a picture with only a width still follows it (not its height attribute)', hs);
    await page.close();
  } finally {
    await browser.close();
  }
})().then(finish, function (err) { failures.push('threw: ' + (err && err.stack)); finish(); });
