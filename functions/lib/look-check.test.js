/* node functions/lib/look-check.test.js — "does the copy look like the original?" (lovable-scraper-service/look-check.js):
   the pure parts — headings paired, places mapped, screens read as blank or different, the differences said in plain
   words — and what the app keeps and shows of a check (lib/api-look-check.js, look-check-ui.js), and the capture
   service's POST /compare refusing what it must. No network, no Firebase, no Chrome. Exits 1 on any failure. */
const path = require('path');
const look = require('../../lovable-scraper-service/look-check');
const lookApi = require('./api-look-check');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 400) : '')); }

var G = look.GRID, CELLS = G.cols * G.rows;
var COMPUTER = look.SIZES[0], PHONE = look.SIZES[1];

/* screens as grids of cells: one colour, or one colour with "text" in some cells */
function flat(r, g, b) { var a = new Array(CELLS * 3); for (var i = 0; i < CELLS; i++) { a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b; } return a; }
function withText(base, share, seed) {
  var a = base.slice(), n = Math.round(CELLS * share), x = seed || 7;
  for (var k = 0; k < n; k++) { x = (x * 48271) % 2147483647; var i = x % CELLS; a[i * 3] = 230; a[i * 3 + 1] = 220; a[i * 3 + 2] = 200; }
  return a;
}
function facts(o) {
  return Object.assign({ width: 1440, height: 6000, viewport: 1440, headings: [], links: [], pictures: 10, broken: [], canvases: 0, fonts: [], fontFiles: {} }, o || {});
}
function heads(list) { return list.map(function (h) { return { tag: 'h2', text: h[0], y: h[1], size: h[2] || 40, family: h[3] || 'Fraunces', weight: '600', drawn: h[4] || 400 }; }); }
function stops(n, rgbOf) { var out = []; for (var k = 0; k < n; k++) out.push({ y: k * 800, rgb: rgbOf(k), rects: [] }); return out; }
function codes(r) { return r.differences.map(function (d) { return d.code; }).sort().join(','); }

/* ---------- the pieces ---------- */
ok(look.norm('  The “AI” Mandate! ') === 'the ai mandate', 'words compared without case, quotes or punctuation', look.norm('  The “AI” Mandate! '));

var m = look.matchHeadings(heads([['Intro', 0], ['Speakers', 100], ['Agenda', 200], ['FAQ', 300]]), heads([['Intro', 0], ['Agenda', 150], ['Speakers', 260], ['Venue', 280]]));
ok(m.pairs.length === 2 && m.missing.length === 1 && m.moved.length === 1 && m.extra.length === 1, 'headings paired in order: one missing (FAQ), one out of order, one extra', m);

var mp = look.placeMap({ height: 3000, headings: heads([['A', 1000], ['B', 2000]]) }, { height: 3500, headings: heads([['A', 1000], ['B', 2500]]) }, [[0, 0], [1, 1]]);
ok(mp(500) === 500 && mp(1500) === 1750 && mp(2000) === 2500 && mp(2900) === 3400, 'a place of the original is found on the copy, stretched between the headings both have', [mp(500), mp(1500), mp(2000), mp(2900)]);

var st = look.stopsFor(10000, 900, 14);
ok(st[0] === 0 && st[st.length - 1] === 9100 && st.length === 13, 'stops about a screen apart, top to bottom', st);
ok(look.stopsFor(40000, 900, 14).length === 14 && look.stopsFor(800, 900, 14).length === 1, 'fewer, further apart, on a very long page; one on a page shorter than a screen');

var mask = look.maskCells([[0, 0, 720, 450]], 1440, 900, G.cols, G.rows);
ok(Object.keys(mask).length === (G.cols / 2) * Math.ceil(G.rows / 2) && mask[0] && !mask[G.cols - 1], 'a canvas covering a quarter of the screen masks a quarter of its cells', Object.keys(mask).length);

var dark = flat(8, 12, 30);
ok(look.screenContent(dark, null, CELLS).share === 0, 'an even dark screen shows nothing');
ok(look.screenContent(withText(dark, 0.08), null, CELLS).share > look.TOL.contentDeviation, 'a dark screen with words on it shows something');
ok(look.screenContent(withText(dark, 0.001), null, CELLS).share < look.TOL.blankDeviation, 'a stray dot is still an empty screen');
ok(look.screenChange(dark, dark, null, CELLS) === 0 && look.screenChange(dark, flat(240, 240, 240), null, CELLS) === 1, 'the same screen has not changed; a dark and a white one have');
ok(look.screenChange(withText(dark, 0.3, 3), withText(dark, 0.3, 3), null, CELLS) === 0, 'the same words at the same places: no change');

ok(look.sectionAt(heads([['Intro', 0], ['Questions', 4000], ['Footer', 6000]]), 3800, 900) === 'Questions', 'the section seen at a place is the heading above the middle of the screen');

/* where a difference of length comes from: one stretch, or several sections in a row */
var oS = { height: 4000, headings: heads([['A', 1000], ['B', 2000], ['C', 3000]]) }, pS = [[0, 0], [1, 1], [2, 2]];
var one = look.heightSpan(oS, { headings: heads([['A', 1000], ['B', 2600], ['C', 3600]]) }, pS, 600);
ok(one && one.from.text === 'A' && one.to.text === 'B' && one.next, 'a section 600 px longer: just before the next heading', one);
var spread = look.heightSpan(oS, { headings: heads([['A', 1000], ['B', 1500], ['C', 2000]]) }, pS, -1000);
ok(spread && spread.from.text === 'A' && spread.to.text === 'C' && !spread.next, 'two sections each shorter: between the first and the last', spread);
var end = look.heightSpan(oS, { headings: heads([['A', 1000], ['B', 2000], ['C', 3000]]) }, pS, 900);
ok(end && end.from.text === 'C' && end.to === null, 'all of it after the last heading: near the end', end);

/* ---------- a copy that looks the same ---------- */
var H = heads([['The Great AI Power Shift', 400], ['Speakers', 2000], ['Questions', 4200]]);
var screens = function (k) { return withText(dark, 0.06, k + 3); };
var same = look.compareSize({ facts: facts({ headings: H, links: ['Register', 'Edit with Lovable'] }), errors: ['their own error'], stops: stops(8, screens) },
  { facts: facts({ height: 6100, headings: H, links: ['Register'] }), errors: [], stops: stops(8, screens) }, COMPUTER, {});
ok(same.differences.length === 0, 'the same page (100 px longer, the badge gone, the original\'s own error): no difference', same.differences);
var fin = look.finish([same]);
ok(fin.same === true && fin.title === 'Looks the same as the original', 'its verdict says so', fin);

/* ---------- a stretch between headings longer or shorter, too little for the page's length (CIO Annual Conclave
   2027, 18 Dec 2026: each closed answer showing a line of itself, 144 px on a page of 15,000) ---------- */
var Hg = heads([['The Great AI Power Shift', 400], ['Speakers', 2000], ['Questions', 4800]]);
var gapO = { facts: facts({ headings: Hg }), errors: [], stops: stops(8, screens) };
var faqGap = look.compareSize(gapO, { facts: facts({ height: 6144, headings: Hg }), errors: [], stops: stops(8, screens) }, COMPUTER, {});
ok(codes(faqGap) === 'gap' && /144 px more after the “Questions” section \(to the end\)/.test(faqGap.differences[0].words) && /keeps hidden/.test(faqGap.differences[0].words),
  '144 px more after the last heading is a difference, said where, though the page is only 2% longer', faqGap.differences);
var shortGap = look.compareSize(gapO, { facts: facts({ height: 5800, headings: heads([['The Great AI Power Shift', 400], ['Speakers', 1800], ['Questions', 4600]]) }), errors: [], stops: stops(8, screens) }, COMPUTER, {});
ok(codes(shortGap) === 'gap' && /200 px less between the “The Great AI Power Shift” and “Speakers” sections/.test(shortGap.differences[0].words) && /missing/.test(shortGap.differences[0].words),
  'a stretch 200 px shorter is said as something missing there', shortGap.differences);
var longPage = look.compareSize(gapO, { facts: facts({ height: 6600, headings: Hg }), errors: [], stops: stops(8, screens) }, COMPUTER, {});
ok(codes(longPage) === 'height', 'a page longer by enough for its length to tell is said once, by its length', codes(longPage));
ok(look.finish([faqGap]).differences[0].code === 'gap', 'its verdict lists it');

/* ---------- a copy with the problems a person found by hand ---------- */
var Hc = heads([['The Great AI Power Shift', 400, 40, 'Fraunces', 440], ['Speakers', 2600, 40, 'Fraunces', 440]]);
var Ho = heads([['The Great AI Power Shift', 400, 40, 'Fraunces', 400], ['Speakers', 2000, 40, 'Fraunces', 400], ['Questions', 4200]]);
var orig = { facts: facts({ width: 390, height: 6000, headings: Ho, links: ['Register', 'Agenda'], pictures: 12 }), errors: [],
  stops: stops(8, function (k) { return withText(dark, 0.06, k + 1); }) };
var copy = { facts: facts({ width: 1440, height: 6590, headings: Hc, links: ['Register'], pictures: 6, broken: ['a.jpg', 'b.jpg'] }), errors: ['x is not defined'],
  stops: stops(8, function (k) { return k >= 5 && k <= 6 ? dark : withText(dark, 0.06, k + 1); }) };
var bad = look.compareSize(orig, copy, PHONE, {});
var c = codes(bad);
['sideways', 'headings-missing', 'height', 'font-wider', 'links-missing', 'pictures-broken', 'pictures-missing', 'errors', 'blank'].forEach(function (code) {
  ok(c.indexOf(code) !== -1, 'found: ' + code, c);
});
function wordsOf(r, code) { var d = r.differences.filter(function (x) { return x.code === code; })[0]; return d ? d.words : ''; }
ok(/^On a phone the page is wider than the screen, so it scrolls sideways\.$/.test(wordsOf(bad, 'sideways')), 'sideways, in plain words (no pixels)', wordsOf(bad, 'sideways'));
ok(/^On a phone, 2 screens are blank where the original shows the “Questions” section\.$/.test(wordsOf(bad, 'blank')), 'blank screens, named by the original\'s section', wordsOf(bad, 'blank'));
ok(/page is a little longer than the original, most of it just before the “Speakers” section/.test(wordsOf(bad, 'height')), 'how much longer (in screens, no pixels), and where from', wordsOf(bad, 'height'));
ok(look.screensOf(300, 844) === 'a little' && look.screensOf(900, 900) === 'about 1 screen' && look.screensOf(1350, 900) === 'about 1.5 screens' && look.screensOf(2757, 900) === 'about 3 screens',
  'a length counted in screens', [look.screensOf(300, 844), look.screensOf(900, 900), look.screensOf(1350, 900), look.screensOf(2757, 900)]);
ok(!/\bpx\b/.test(bad.differences.map(function (d) { return d.words; }).join(' ')), 'no pixels in any sentence a person reads', bad.differences.map(function (d) { return d.words; }));
ok(/heavier, wider version of the font: they are drawn about 10% wider/.test(wordsOf(bad, 'font-wider')), 'large headings drawn wider', wordsOf(bad, 'font-wider'));
ok(/A heading of the original is missing: “Questions”/.test(wordsOf(bad, 'headings-missing')), 'the missing heading named', wordsOf(bad, 'headings-missing'));
ok(/“Agenda”/.test(wordsOf(bad, 'links-missing')) && !/Lovable/.test(wordsOf(bad, 'links-missing')), 'the missing button named', wordsOf(bad, 'links-missing'));
ok(bad.differences.filter(function (d) { return d.code === 'blank'; })[0].stops.join() === '5,6', 'the blank screens are the ones pictured', bad.differences);

/* a link the import itself took out (its report says so already) is not said again */
var hid = look.compareSize(orig, copy, PHONE, { hidden: ['Agenda'] });
ok(codes(hid).indexOf('links-missing') === -1, 'links the import hid on purpose do not count');

/* links to the original's other pages are the import's to lead or hide: only buttons and same-page links count */
var lk = look.compareSize({ facts: facts({ headings: H, links: [{ t: 'Sponsors', k: 'away' }, { t: 'Register now', k: 'button' }, { t: 'Agenda', k: 'here' }] }), errors: [], stops: [] },
  { facts: facts({ headings: H, links: [{ t: 'Agenda', k: 'here' }] }), errors: [], stops: [] }, COMPUTER, {});
ok(lk.differences.length === 1 && /“Register now”/.test(lk.differences[0].words) && !/Sponsors/.test(lk.differences[0].words), 'a missing button is said; a link to another page is not', lk.differences);

/* moving parts (a canvas of drifting dots) are left out of the comparison of screens */
var dotsO = { facts: facts({ headings: H }), errors: [], stops: stops(4, function (k) { return withText(dark, 0.2, k + 9); }) };
var dotsC = { facts: facts({ headings: H }), errors: [], stops: stops(4, function () { return dark; }) };
dotsO.stops.forEach(function (s) { s.rects = [[0, 0, 1440, 900]]; });
ok(look.compareSize(dotsO, dotsC, COMPUTER, {}).differences.length === 0, 'a screen that is all canvas is not called blank or different');

/* another font: said as such, not as wider */
var famC = heads([['The Great AI Power Shift', 400, 40, 'Times New Roman', 520], ['Speakers', 2000, 40, 'Times New Roman', 520], ['Questions', 4200, 40, 'Times New Roman']]);
var fam = look.compareSize({ facts: facts({ headings: H, fonts: [{ family: 'Fraunces', faces: 2, loaded: 2, variable: true }] }), errors: [], stops: [] },
  { facts: facts({ headings: famC, fonts: [{ family: 'Fraunces', faces: 2, loaded: 0, variable: false }] }), errors: [], stops: [] }, COMPUTER, {});
ok(/The font “Fraunces” does not load/.test(fam.differences.map(function (d) { return d.words; }).join(' | ')) && codes(fam).indexOf('font-wider') === -1, 'a font that does not load is said; its fallback\'s width is not', fam.differences);
/* the usual case: the page still asks for "Fraunces", the browser draws a stand-in, wider */
var standIn = look.compareSize({ facts: facts({ headings: H, fonts: [{ family: 'Fraunces', faces: 2, loaded: 2, variable: true }] }), errors: [], stops: [] },
  { facts: facts({ headings: heads([['The Great AI Power Shift', 400, 40, 'Fraunces', 470], ['Speakers', 2000, 40, 'Fraunces', 470], ['Questions', 4200, 40, 'Fraunces', 470]]),
    fonts: [{ family: 'Fraunces', faces: 2, loaded: 0, variable: false }] }), errors: [], stops: [] }, COMPUTER, {});
ok(codes(standIn) === 'font-missing', 'a stand-in font\'s width is not called "a heavier, wider version of the font"', standIn.differences);

/* ---------- buttons pressed on both pages (18 Dec 2026: CIO Annual Conclave was "Looks the same" with dead buttons) ---------- */
function pressedSide(list) { return { facts: facts({ headings: H, links: ['Register'] }), errors: [], stops: stops(8, screens), pressed: list }; }
var pO = pressedSide([{ l: '2018: Invent the Future', did: 'changed' }, { l: '2019: Age of Disruption', did: 'changed' }, { l: 'Next pillar', did: 'changed' },
  { l: 'Open photo', did: 'popup' }, { l: 'Ask Concierge', did: 'popup' }, { l: 'CIOs', did: '' }, { l: 'Back to top', did: 'scroll' }]);
var deadCopy = look.compareSize(pO, pressedSide([{ l: '2018: Invent the Future', did: '' }, { l: '2019: Age of Disruption', did: 'changed' }, { l: 'Next pillar', did: '' },
  { l: 'Open photo', did: '' }, { l: 'CIOs', did: '' }, { l: 'Back to top', did: 'scroll' }]), COMPUTER, {});
var bd = deadCopy.differences.filter(function (d) { return d.code === 'buttons'; })[0];
ok(codes(deadCopy) === 'buttons' && /^On a computer, 3 of 5 buttons do nothing in the copy/.test(bd.words) && /2018: Invent the Future/.test(bd.words) && !/Concierge|CIOs|Back to top/.test(bd.words),
  'buttons that do something on the original and nothing in the copy are named; one the copy does not have (taken out) and one that does nothing on either are not', bd);
ok(deadCopy.numbers.buttons.dead === 3 && deadCopy.numbers.buttons.work === 2, 'the numbers say how many were pressed, work and do nothing', deadCopy.numbers.buttons);
var oneDead = look.compareSize(pO, pressedSide([{ l: 'Open photo', did: '' }]), PHONE, {});
ok(/^On a phone, a button does nothing in the copy that does something on the original: .Open photo.\.$/.test(oneDead.differences[0].words), 'one button: said as one', oneDead.differences[0].words);
var worksAll = look.compareSize(pO, pressedSide(pO.pressed.filter(function (p) { return !/Concierge/.test(p.l); })), COMPUTER, {});
ok(worksAll.differences.length === 0 && look.finish([worksAll]).same, 'every button that works on the original works in the copy: still the same', worksAll.differences);
ok(look.compareSize(pO, pressedSide(null), COMPUTER, {}).differences.length === 0, 'a page whose buttons could not be pressed is not compared on them');
ok(look.finish([deadCopy, look.compareSize(orig, copy, PHONE, {})]).differences[1].code === 'buttons', 'dead buttons come right after blank screens', look.finish([deadCopy]).differences.map(function (d) { return d.code; }));

/* ---------- both sizes as one list ---------- */
var both = look.finish([look.compareSize(orig, copy, COMPUTER, {}), bad]);
var missing = both.differences.filter(function (d) { return d.code === 'headings-missing'; });
ok(missing.length === 1 && missing[0].sizes.join() === 'computer,phone', 'the same difference at both sizes is said once', missing);
ok(both.differences.filter(function (d) { return d.code === 'height'; }).length === 2, 'a size\'s own measure stays one line per size');
ok(both.differences[0].code === 'blank' && /differences found$/.test(both.title) && !both.same, 'the most telling first, and the count in the title', both.title);

/* ---------- what the app keeps and shows ---------- */
var sum = lookApi.summaryOf({ version: look.VERSION, same: false, title: '3 differences found', differences: [{ words: 'a' }, { words: 'b' }, { words: 'c' }], ms: 50000 }, { from: 'import', eventId: '', version: 0 });
ok(sum.status === 'done' && sum.count === 3 && sum.words.join() === 'a,b,c' && sum.from === 'import', 'the summary kept on the import', sum);
var item = lookApi.siteCheckItem(sum, 'imp-abc');
ok(item && item.code === 'look' && item.level === 'warn' && item.title === '3 differences from the original Lovable site' && item.lines.length === 3 && item.look.importId === 'imp-abc', 'the console\'s site check lists them', item);
var well = lookApi.siteCheckItem({ status: 'done', version: look.VERSION, same: true, checkedAt: '2026-12-16T10:00:00Z' }, 'imp-abc');
ok(well.level === 'info' && /Looks the same/.test(well.title), 'all well: one line that holds nothing back', well);
ok(lookApi.siteCheckItem(Object.assign({}, sum, { version: 1 }), 'imp-abc') === null && !lookApi.current({ status: 'done' }) && lookApi.current({ status: 'done', version: lookApi.MIN_VERSION }) &&
  look.VERSION >= lookApi.MIN_VERSION, 'a check made by an older engine is not listed, and is made again (the engine\'s version is at least the one asked for)', sum);
ok(lookApi.siteCheckItem({ status: 'running' }, 'imp-abc') === null && lookApi.siteCheckItem(null, 'imp-abc') === null, 'no check yet: nothing listed');
ok(lookApi.hiddenLabels({ importRepairs: [{ label: 'Agenda' }, { text: 'Menu' }, {}] }).join() === 'Agenda,Menu', 'the import\'s own repairs are handed over as labels');

var doc = lookApi.importDocument('imp-abc', 'Making <AI> Work', [{ id: 'imported', html: '<style>.x{}</style><div class="rv-imported"><h1>Hi</h1></div>' }], null);
ok(/<title>Making &lt;AI&gt; Work<\/title>/.test(doc) && /<div data-rv-section="imported" class="rv-imported"><h1>Hi/.test(doc) && /et-runtime\.js/.test(doc) &&
  /<body id="imported" data-rv-template-id="imported-imp-abc" class="microsite imported-microsite"/.test(doc), 'the import built as the site editor builds it', doc.slice(0, 600));

/* the small pictures are shown only as the check's own JPEGs; words are escaped */
global.window = global;
require('../../look-check-ui.js');
var ui = global.RevampLookCheck;
var html = ui.html({ status: 'done', check: { differences: [{ words: '<b>x</b>', shots: [{ size: 'phone', original: 'data:image/jpeg;base64,AAAA', copy: 'javascript:alert(1)' }] }] } });
ok(/&lt;b&gt;x&lt;\/b&gt;/.test(html) && /src="data:image\/jpeg;base64,AAAA"/.test(html) && !/javascript:/.test(html), 'words escaped; only the check\'s JPEGs become pictures', html);
ok(/Looks the same as your original design/.test(ui.html({ status: 'done', check: { differences: [] } })) && /Comparing/.test(ui.html({ status: 'running' })) && ui.html({ status: 'failed' }) === '',
  'one line when all is well, one while it runs, nothing when it could not be made');

/* ---------- the capture service: POST /compare refuses what it must ---------- */
const scraper = require('../../lovable-scraper-service/server.js');
const http = require('http');
function post(port, p, headers, body) {
  return new Promise(function (resolve) {
    var req = http.request({ host: '127.0.0.1', port: port, path: p, method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers) }, function (res) {
      var chunks = [];
      res.on('data', function (d) { chunks.push(d); });
      res.on('end', function () { var t = Buffer.concat(chunks).toString(); var j = {}; try { j = JSON.parse(t); } catch (e) { /* not json */ } resolve({ status: res.statusCode, body: j }); });
    });
    req.on('error', function (e) { resolve({ status: 0, body: { error: e.message } }); });
    req.end(body);
  });
}
(async function () {
  /* ---------- each page in a window of its own (16 Dec 2026) ----------
     A page in a tab behind another is hidden and Chrome does not draw it: the original's own script stood still (GSAP
     never gave making-ai-work's last held section its length; framer-motion's cards stayed where they start). The
     check asks for a window per page — the original, the copy and the page that reads the screens — and takes a tab
     from a browser that cannot open one. A stand-in browser, no Chrome: its first page refuses to be used, which ends
     the run once every page has been asked for, and every page is closed. */
  function standIn(windows) {
    var asked = [], closed = 0;
    function page() {
      return { setContent: function () { return Promise.reject(new Error('stand-in: stop here')); }, close: function () { closed++; return Promise.resolve(); } };
    }
    return {
      asked: asked, closed: function () { return closed; },
      newPage: function (o) {
        asked.push(o ? o.type || 'tab' : 'tab');
        if (o && !windows) return Promise.reject(new Error('Protocol error: no windows here'));
        return Promise.resolve(page());
      }
    };
  }
  var win = standIn(true), winErr = null;
  try { await look.runLookCheck(win, { original: 'https://a.lovable.app/', copy: { html: '<p>x</p>', at: 'https://app.example/preview/x' } }); } catch (e) { winErr = e; }
  ok(winErr && /stand-in/.test(winErr.message) && win.asked.join() === 'window,window,window' && win.closed() === 3,
    'the original, the copy and the screen reader each opened in a window of their own (never a hidden tab), and closed', { asked: win.asked, closed: win.closed() });
  var tabs = standIn(false), tabsErr = null;
  try { await look.runLookCheck(tabs, { original: 'https://a.lovable.app/', copy: { html: '<p>x</p>', at: 'https://app.example/preview/x' } }); } catch (e) { tabsErr = e; }
  ok(tabsErr && /stand-in/.test(tabsErr.message) && tabs.asked.join() === 'window,tab,window,tab,window,tab' && tabs.closed() === 3,
    'a browser that cannot open a window: a tab each instead, and the check goes on', { asked: tabs.asked, closed: tabs.closed() });
  ok(look.VERSION >= 2, 'a check made with each page in a window is told apart from the ones before (version 2)', look.VERSION);

  var compared = [];
  var svc = scraper.createService({ secret: 'test-secret-for-the-unit-test',
    check: function (u) { return Promise.resolve(/internal/.test(u) ? { code: 'blocked-address' } : null); },
    compare: function (original, copyIn, opts) { compared.push({ original: original, at: copyIn.at, html: copyIn.html, hidden: opts.hidden }); return Promise.resolve({ same: true, differences: [] }); } });
  await new Promise(function (r) { svc.listen(0, '127.0.0.1', r); });
  var port = svc.address().port, S = { 'X-Scraper-Secret': 'test-secret-for-the-unit-test' };
  var body = JSON.stringify({ original: 'https://a.lovable.app/', copyHtml: '<!DOCTYPE html><p>copy</p>', copyAt: 'https://app.example/preview/x', hidden: ['Agenda', 5] });
  var noSecret = await post(port, '/compare', {}, body);
  ok(noSecret.status === 401, 'no secret: refused', noSecret);
  var good = await post(port, '/compare', S, body);
  ok(good.status === 200 && good.body.result && good.body.result.same === true && compared.length === 1 && compared[0].at === 'https://app.example/preview/x' &&
    compared[0].hidden.join() === 'Agenda', 'with the secret: compared, the copy shown at the address given, labels kept as text', { good: good, compared: compared });
  var internal = await post(port, '/compare', S, JSON.stringify({ original: 'https://a.lovable.app/', copyHtml: '<p>x</p>', copyAt: 'http://internal.example/' }));
  ok(internal.status === 400 && internal.body.code === 'blocked-address' && compared.length === 1, 'the copy shown at an address that is not public: refused', internal);
  var missingCopy = await post(port, '/compare', S, JSON.stringify({ original: 'https://a.lovable.app/', copyAt: 'https://app.example/x' }));
  ok(missingCopy.status === 400 && missingCopy.body.code === 'bad-request', 'no copy: refused', missingCopy);
  var big = await post(port, '/compare', S, JSON.stringify({ original: 'https://a.lovable.app/', copyAt: 'https://app.example/x', copyHtml: 'x'.repeat(scraper.LIMITS.MAX_COMPARE_BYTES + 10) }));
  ok(big.status === 413, 'a page over the limit: refused', big.status);
  var scrapeStill = await post(port, '/scrape', S, JSON.stringify({ url: 'http://internal.example/' }));
  ok(scrapeStill.status === 400 && scrapeStill.body.code === 'blocked-address', '/scrape answers as before', scrapeStill);
  svc.close();

  /* which copy is compared: the event's saved site only while it is as Create Event saved it (version 1, never
     published); once a person has changed or published it, the import itself (their own changes are not the import's) */
  var savedReads = [];
  lookApi.wire({
    publishTransform: function (html) { return html; }, deliverPage: function (p) { return p; },
    readObject: function (_fb, p) { savedReads.push(p); return Promise.resolve('<!DOCTYPE html><p>SAVED SITE</p>'); },
    sitePath: function (id, f) { return 'events/' + id + '/site/' + f; },
    eventDocRef: function (_fb, id) { return { get: function () { return Promise.resolve({ exists: true, data: function () { return EV[id]; } }); } }; },
    siteVersionOf: function (d) { return +d.siteVersion || 0; }, publicFormsFor: function () { return Promise.resolve(null); },
    withHeroVideo: function (_fb, p) { return Promise.resolve(p); }, sendFailure: function () {},
    importedMarkup: function (h) { return h; }, importedFrame: function (o, c) { return { open: o || '', close: c || '' }; }
  });
  var EV = {
    fresh: { templateId: 'imported-imp-abc', siteVersion: 1 },
    edited: { templateId: 'imported-imp-abc', siteVersion: 4 },
    live: { templateId: 'imported-imp-abc', siteVersion: 1, published: true },
    other: { templateId: 'gen-other', siteVersion: 1 }
  };
  var fbStub = { bucket: { name: 'b', file: function () { return { download: function () { return Promise.resolve([Buffer.from('<section><h1>IMPORT ITSELF</h1></section>')]); } }; } } };
  var rec = { sectionHtmlPath: 'imports/imp-abc/section.html', page: { title: 'T' } };
  var got = {};
  for (const id of ['fresh', 'edited', 'live', 'other']) got[id] = await lookApi.copyPage(fbStub, 'imp-abc', rec, id, null);
  ok(got.fresh.from === 'saved' && /SAVED SITE/.test(got.fresh.html) && got.fresh.eventId === 'fresh', 'a site as Create Event saved it: the saved site is compared', got.fresh.from);
  ok(got.edited.from === 'import' && /IMPORT ITSELF/.test(got.edited.html) && !/SAVED SITE/.test(got.edited.html), 'a site a person has changed: the import itself is compared', got.edited.from);
  ok(got.live.from === 'import' && /IMPORT ITSELF/.test(got.live.html), 'a published site: the import itself is compared', got.live.from);
  ok(got.other.from === 'import' && got.other.eventId === '', 'an event that does not use this import: the import itself, under no event', got.other);
  ok(savedReads.length === 1 && savedReads[0] === 'events/fresh/site/page.html', 'only the untouched site\'s saved page is read', savedReads);

  if (failures.length) {
    console.log(failures.length + ' of ' + checks + ' checks FAILED:\n\n  - ' + failures.join('\n  - '));
    process.exit(1);
  }
  console.log('look-check: all ' + checks + ' checks passed');
  process.exit(0);
})().catch(function (e) { console.log('look-check: crashed — ' + (e && e.stack)); process.exit(1); });
