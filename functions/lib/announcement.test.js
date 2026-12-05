/* node functions/lib/announcement.test.js — exits 1 on a failure. No network, no Firebase (a fake Storage and
   Firestore in memory).

   The announcement bar (the owner, 5 Dec 2026): one line above the top bar of every page — "Venue changed", "Last 50
   seats", "Agenda is live". Typed in Basics (three fields), drawn into the saved site as Content is (stageContent), so
   it is on the staged copy at once and live only through approval; named for the approver; in the brand colour with
   words that read on it; closed by the visitor for the visit; gone after its last day, in the event's time zone. A
   site with no announcement is the same page it was, byte for byte. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var A = require('./announcement');
var api = require('./api');
var hooks = api._testHooks;
var pageDiff = require('./page-diff');
var siteRecords = require('./site-records');
var rvTheme = require('../../templates/_shared/rv-theme.js');
var genDesign = require('./gen-design');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) { failures.push(name); console.error('FAIL ' + name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900) : '')); } }

/* ---------- what is stored: the cap, plain text, the link choices ---------- */
var c = A.clean({ text: '  Venue changed   to Taj Lands End,\n Mumbai ', link: '', until: '2027-03-14' });
check('the line is one line, trimmed', c.value && c.value.text === 'Venue changed to Taj Lands End, Mumbai' && c.value.until === '2027-03-14', c);
var long = new Array(122).join('a');
check('120 characters at most: 121 are refused, saying how many', /up to 120 characters \(now 121\)/.test(A.clean({ text: long }).error || '') && A.clean({ text: long }).field === 'settings.announcement.text');
check('exactly 120 are kept', A.clean({ text: long.slice(0, 120) }).value.text.length === 120);
check('letters outside ASCII count as one each (120 of them fit)', !!A.clean({ text: new Array(121).join('é') }).value && !!A.clean({ text: new Array(121).join('😀') }).value);
check('empty text is no announcement: its link and date go with it', JSON.stringify(A.clean({ text: '   ', link: 'https://x.example', until: '2027-01-01' }).value) === '{"text":"","link":"","until":""}');
check('nothing sent is no announcement', JSON.stringify(A.clean(null).value) === '{"text":"","link":"","until":""}');
check('link: none', A.clean({ text: 'x' }).value.link === '');
check('link: the registration form', A.clean({ text: 'x', link: 'register' }).value.link === 'register');
check('link: a web address', A.clean({ text: 'x', link: 'https://etcio.com/agenda?x=1' }).value.link === 'https://etcio.com/agenda?x=1');
check('link: an address typed without its start is that address', A.clean({ text: 'x', link: 'etcio.com/agenda' }).value.link === 'https://etcio.com/agenda');
['javascript:alert(1)', 'data:text/html,x', 'https://x.example/"><script>', 'mailto:a@b.co', 'not an address', '#speakers'].forEach(function (bad) {
  check('link: ' + bad + ' is refused', !!A.clean({ text: 'x', link: bad }).error && A.clean({ text: 'x', link: bad }).field === 'settings.announcement.link');
});
check('“Show until” is a date', !!A.clean({ text: 'x', until: '14 March' }).error && !!A.clean({ text: 'x', until: '2027-02-30' }).error && A.clean({ text: 'x', until: '' }).value.until === '');
check('anything else in it is refused by name', /"settings\.announcement\.colour" is not a setting/.test(A.clean({ text: 'x', colour: 'red' }).error || ''));
/* through the event's settings (PATCH /api/event): one of the settings, kept whole */
var cs = hooks.cleanSettings({ announcement: { text: 'Last 50 seats', link: 'register' } });
check('settings.announcement is a setting', cs.value && cs.value.announcement.text === 'Last 50 seats' && cs.value.announcement.link === 'register', cs);
check('…and a bad one is refused with its field', hooks.cleanSettings({ announcement: { text: long } }).field === 'settings.announcement.text');
var merged = hooks.mergeSettings({ seo: { title: 'T' }, announcement: { text: 'old', link: 'register', until: '2027-01-01' } }, { announcement: { text: 'new', link: '', until: '' } });
check('a new announcement replaces the old one whole; the other settings stay', merged.announcement.text === 'new' && merged.announcement.link === '' && merged.seo.title === 'T', merged);

/* ---------- “Show until”: the last day, in the event's time zone (India time) ---------- */
check('the last day ends at midnight India time (18:30 UTC)', A.endsAt('2027-03-14') === '2027-03-14T18:30:00.000Z', A.endsAt('2027-03-14'));
var EV = { name: 'QA Summit', start: '2027-03-12T09:30', end: '2027-03-14T18:00', settings: { announcement: { text: 'Venue changed to Taj Lands End', link: '', until: '2027-03-14' } } };
check('the console offers the event’s last day', A.defaultUntil(EV) === '2027-03-14' && A.defaultUntil({ start: '2027-03-12' }) === '2027-03-12' && A.defaultUntil({}) === '');
var a = A.of(EV);
check('it shows at 23:59 India time on its last day', A.live(a, Date.parse('2027-03-14T23:59:00+05:30')) === true);
check('…and not at 00:00 the next day (still the 14th in UTC)', A.live(a, Date.parse('2027-03-15T00:00:00+05:30')) === false && new Date(Date.parse('2027-03-15T00:00:00+05:30')).toISOString().slice(0, 10) === '2027-03-14');
check('no last day: it shows until it is taken down', A.live(A.of({ settings: { announcement: { text: 'x' } } }), Date.parse('2099-01-01T00:00:00Z')) === true);
check('no text: no announcement', A.of({ settings: { announcement: { text: '  ' } } }) === null && A.of({}) === null);

/* ---------- on the saved page: written, rewritten, taken away; nothing else touched ---------- */
var PAGE = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>QA</title></head><body class="microsite rv-generated" data-rv-template-id="gen-qa-an" style="--theme-color: #ed1c24; --rv-bg: #ffffff;">' +
  '<header data-rv-section="nav" data-rv-key="nav" class="rv-etnav"><div class="rv-etnav-bar"><a href="#about">About</a></div></header>' +
  '<section data-rv-section="hero" data-rv-key="hero" id="hero"><h1>QA Summit</h1></section>' +
  '<section data-rv-section="about" data-rv-key="about" id="about"><h2>About</h2><p>Two days.</p></section>' +
  '<footer data-rv-section="footer" data-rv-key="footer"><p>f</p></footer></body></html>';
var none = A.draw(PAGE, { name: 'QA Summit' });
check('an event with no announcement: the saved page is not touched', none.changed === false && none.html === PAGE);
var drawn = A.draw(PAGE, EV);
check('with one, the page keeps it in a <template> at the end of <body> (no browser shows it; the editor keeps it)',
  drawn.changed && drawn.html === PAGE.replace('</body>', '<template data-rv-announce="" data-rv-until="2027-03-14" data-rv-ends="2027-03-14T18:30:00.000Z">Venue changed to Taj Lands End</template>\n</body>'), drawn.html.slice(-260));
check('drawing it again changes nothing', A.draw(drawn.html, EV).changed === false);
check('what the page carries is read back', JSON.stringify(A.read(drawn.html)) === JSON.stringify(a), A.read(drawn.html));
var changedEv = { settings: { announcement: { text: 'Last 50 seats', link: 'register', until: '' } } };
var redrawn = A.draw(drawn.html, changedEv);
check('a changed one replaces it (one on the page)', redrawn.changed && (redrawn.html.match(/data-rv-announce/g) || []).length === 1 && A.read(redrawn.html).text === 'Last 50 seats' && A.read(redrawn.html).link === 'register');
check('taken down: the page is the page it was, byte for byte', A.draw(drawn.html, { settings: { announcement: { text: '' } } }).html === PAGE);
/* never HTML */
var EVIL = { settings: { announcement: { text: 'Agenda <b>live</b> <script>alert(1)</script> & "more" </template><img src=x onerror=1>', link: 'https://x.example/?a=1&b=2' } } };
var evil = A.draw(PAGE, EVIL);
check('the line is kept as plain words: no tag of it is a tag on the page', evil.html.indexOf('<script>alert') === -1 && evil.html.indexOf('<b>live') === -1 && evil.html.indexOf('<img src=x') === -1 &&
  (evil.html.match(/<\/template>/g) || []).length === 1 && A.read(evil.html).text === 'Agenda <b>live</b> <script>alert(1)</script> & "more" </template><img src=x onerror=1>', evil.html.slice(-400));
check('a link that is not an address is dropped when the page is read (a page somebody wrote by hand)', A.read(PAGE.replace('</body>', '<template data-rv-announce="" data-rv-link="javascript:alert(1)">Hi</template></body>')).link === '');

/* through the records drawing (site-records.js renderRecords), as stageContent and a save in the editor call it */
var rr = siteRecords.renderRecords(PAGE, {}, { templateId: 'gen-qa-an', event: EV });
check('renderRecords writes the announcement with the event’s records and facts', rr.changed && rr.announcement === true && A.read(rr.html).text === 'Venue changed to Taj Lands End');
check('…and leaves a page of an event without one alone', siteRecords.renderRecords(PAGE, {}, { templateId: 'gen-qa-an', event: { name: 'QA Summit' } }).html.indexOf('data-rv-announce') === -1);
check('an imported site gets it too (it is the event’s, not the design’s)', A.read(siteRecords.renderRecords(PAGE, {}, { templateId: 'imported-x', event: EV }).html) !== null);

/* ---------- the approver's words ---------- */
var items = pageDiff.diffPages(PAGE, drawn.html);
check('a new announcement is one change, named “Announcement: Venue changed to…”', items.length === 1 && items[0].type === 'announcement' && items[0].name === 'Announcement: Venue changed to Taj Lands End' &&
  items[0].before === '' && items[0].after === 'Venue changed to Taj Lands End\nShows until 14 March 2027', items);
check('the summary says so', pageDiff.summarise(items) === 'announcement changed', pageDiff.summarise(items));
var items2 = pageDiff.diffPages(drawn.html, redrawn.html);
check('a changed one: before and after, with its link and last day in words', items2.length === 1 && items2[0].name === 'Announcement: Last 50 seats' &&
  items2[0].before === 'Venue changed to Taj Lands End\nShows until 14 March 2027' && items2[0].after === 'Last 50 seats\nLink: opens the registration form\nShows until it is taken down', items2);
var items3 = pageDiff.diffPages(drawn.html, PAGE);
check('taken down: named so', items3.length === 1 && items3[0].name === 'Announcement taken down' && items3[0].after === '', items3);
check('the same announcement on both pages is no change', pageDiff.diffPages(drawn.html, drawn.html.replace('Two days.', 'Two days.')).length === 0);
check('the review page has a word for it', /announcement:'Top of the site'/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'review.html'), 'utf8')));

/* ---------- on the way to a visitor: the bar above the top bar ---------- */
function transform(html, mode, now, ev) {
  return hooks.publishTransform(html, { eventId: 'qa-an', event: ev || EV, mode: mode || 'live', templateId: 'gen-qa-an', publicBase: 'https://cms.example', now: now == null ? Date.parse('2027-03-01T00:00:00Z') : now });
}
var plainLive = transform(PAGE), live = transform(drawn.html);
check('a site with no announcement is byte-identical to before: no bar, no rule, no script',
  plainLive.indexOf('rv-announce') === -1 && plainLive.indexOf('data-rv-announce') === -1 &&
  plainLive === transform(PAGE, 'live', null, { name: 'QA Summit', start: EV.start, end: EV.end }));
/* the page with the announcement, less the four things the bar brings, is the page without it */
var bar = A.bar(a, { themeColor: '#ed1c24', now: Date.parse('2027-03-01T00:00:00Z') });
var stripped = live.replace(bar.css + '\n', '').replace(bar.html + '\n', '').replace(bar.script + '\n', '').replace(/<template data-rv-announce[\s\S]*?<\/template>\n/, '');
check('with one, the page differs only by the bar, its rules, its runtime and the kept line', stripped === plainLive, { a: stripped.length, b: plainLive.length });
var bodyAt = live.search(/<body\b[^>]*>/), barAt = live.indexOf('<div class="rv-announce"'), navAt = live.indexOf('data-rv-section="nav"');
check('the bar is the first thing in <body>, above the top bar', bodyAt !== -1 && barAt > bodyAt && barAt < navAt && live.slice(live.indexOf('>', bodyAt) + 1, barAt).trim() === '', live.slice(bodyAt, bodyAt + 300));
check('the top bar itself is not altered', live.indexOf('<div class="rv-etnav-bar"><a href="#about">About</a></div>') !== -1 && !/rv-etnav[^{]*\{/.test(A.CSS));
check('it is a status region, one line of text, with a close button that is hidden until the runtime shows it',
  /<div class="rv-announce" data-rv-announce-bar="[a-z0-9]+" data-rv-runtime role="status" data-rv-ends="2027-03-14T18:30:00.000Z" style="[^"]+"><p class="rv-announce-text">Venue changed to Taj Lands End<\/p><button type="button" class="rv-announce-x" aria-label="Close this announcement" hidden>&times;<\/button><\/div>/.test(live), live.slice(barAt, barAt + 400));
check('its runtime is on the page once, like the other rv- files', (live.match(/<script src="\/templates\/_shared\/rv-announce\.js" data-rv-runtime><\/script>/g) || []).length === 1 &&
  fs.existsSync(path.join(__dirname, '..', '..', 'templates', '_shared', 'rv-announce.js')) && require('./access').isServableFile('templates/_shared/rv-announce.js'));
check('a second pass leaves the same bytes (one bar, one sheet, one script)', transform(live) === live);
check('the preview (the staged copy) shows it too', transform(drawn.html, 'preview').indexOf('<div class="rv-announce"') !== -1);
check('past its last day, a page going out has no bar', transform(drawn.html, 'live', Date.parse('2027-03-14T18:30:00Z')).indexOf('class="rv-announce"') === -1 &&
  transform(drawn.html, 'live', Date.parse('2027-03-14T18:29:59Z')).indexOf('class="rv-announce"') !== -1);
check('it wraps on a phone: nothing in its rules keeps it on one line', !/nowrap|text-overflow|overflow:hidden/.test(A.CSS) && /overflow-wrap:anywhere/.test(A.CSS) && /@media \(max-width:640px\)/.test(A.CSS));
/* the link choices, as drawn */
var liveReg = transform(redrawn.html);
check('“Open the registration form”: the line is the Register link the forms runtime opens', /<p class="rv-announce-text"><a href="#register" data-register-cta="">Last 50 seats<\/a><\/p>/.test(liveReg), liveReg.slice(liveReg.indexOf('rv-announce-text') - 20, liveReg.indexOf('rv-announce-text') + 200));
var liveWeb = transform(A.draw(PAGE, { settings: { announcement: { text: 'Agenda is live', link: 'https://etcio.com/agenda?a=1&b=2' } } }).html);
check('a web address: a link that opens it', /<a href="https:\/\/etcio\.com\/agenda\?a=1&amp;b=2" target="_blank" rel="noopener">Agenda is live<\/a>/.test(liveWeb));
var liveEvil = transform(evil.html);
var evilBar = liveEvil.slice(liveEvil.indexOf('<div class="rv-announce"'), liveEvil.indexOf('</div>', liveEvil.indexOf('<div class="rv-announce"')));
check('the line is escaped in the bar: no tag, no script, no attribute of its own', evilBar.indexOf('<script') === -1 && evilBar.indexOf('<b>') === -1 && evilBar.indexOf('<img') === -1 &&
  evilBar.indexOf('Agenda &lt;b&gt;live&lt;/b&gt; &lt;script&gt;alert(1)&lt;/script&gt; &amp; "more"') !== -1 && /href="https:\/\/x\.example\/\?a=1&amp;b=2"/.test(evilBar), evilBar);

/* ---------- the colours: the brand colour, with words that read on it (WCAG AA, 4.5:1) ---------- */
function styleOf(html) { var m = /class="rv-announce"[^>]*style="background:(#[0-9a-f]{6});color:(#[0-9a-f]{6})"/.exec(html); return m ? { bg: m[1], fg: m[2] } : null; }
var st = styleOf(live);
check('the bar is in the site’s brand colour (ET red, taken as deep as white words need)', st && st.bg === rvTheme.fillFor('#ed1c24') && rvTheme.contrast(st.bg, st.fg) >= 4.5, st);
var brands = ['#186bf9', '#ed1c24', '#e02751', '#f5c518', '#ffffff', '#000000', '#111111', '#7fd1ff', '#ff7a00', '#00a651', '#8a2be2', '#777777', '#767676', '#959595', '#c0c0c0', '#0b3d91', '#ffd400', '#ff69b4'];
/* every theme of the designs the generator makes: its own palettes, light and dark */
[{ mode: 'light' }, { mode: 'dark' }].forEach(function (d) {
  brands.slice().forEach(function (b) {
    rvTheme.themesFor(Object.assign({ themeColor: b }, d)).forEach(function (t) { brands.push(t.colours.theme); brands.push(t.colours.accent); });
  });
});
if (genDesign.PALETTES) Object.keys(genDesign.PALETTES).forEach(function (k) { var p = genDesign.PALETTES[k]; if (p && p.themeColor) brands.push(p.themeColor); });
var worst = 99, worstOf = '';
brands.forEach(function (b) { var col = A.colours(b), r = rvTheme.contrast(col.bg, col.fg); if (r < worst) { worst = r; worstOf = b + ' -> ' + col.bg + ' / ' + col.fg; } });
check('for every theme default and brand colour tried (' + brands.length + '), the words read on the bar at 4.5:1 or better', worst >= 4.5, worst + ' ' + worstOf);
check('no theme colour on the page, or one that is not a colour: the default brand blue, still readable', (function () {
  var x = A.colours(''), y = A.colours('var(--x)'); return x.bg === '#186bf9' && y.bg === '#186bf9' && rvTheme.contrast(x.bg, x.fg) >= 4.5;
})());
var yellow = styleOf(transform(drawn.html.replace('--theme-color: #ed1c24;', '--theme-color: #f5c518;')));
check('a light brand colour gets dark words, a dark one light words: always the two colours themselves, never a variable that could be anything',
  yellow && yellow.bg === '#f5c518' && rvTheme.contrast(yellow.bg, yellow.fg) >= 4.5 && rvTheme.lum(yellow.fg) < 0.05 && st.fg === '#ffffff', yellow);

/* ---------- closed by the visitor, for the visit (templates/_shared/rv-announce.js, run as a browser would) ---------- */
var RUNTIME = fs.readFileSync(path.join(__dirname, '..', '..', 'templates', '_shared', 'rv-announce.js'), 'utf8');
function fakePage(opts) {
  var listeners = {}, attrs = { 'data-rv-announce-bar': opts.key || 'k1', 'data-rv-ends': opts.ends || '' };
  var x = { hidden: true, addEventListener: function (n, fn) { listeners[n] = fn; }, click: function () { listeners.click(); } };
  var barEl = { hidden: false, getAttribute: function (n) { return attrs[n] || null; }, querySelector: function (s) { return s === '.rv-announce-x' ? x : null; } };
  var doc = { readyState: 'complete', body: { getAttribute: function (n) { return n === 'data-rv-event-id' ? 'qa-an' : null; } },
    querySelector: function (s) { return s === '[data-rv-announce-bar]' && !opts.none ? barEl : null; }, addEventListener: function () {} };
  var win = { document: doc, Date: { now: function () { return opts.now; }, parse: Date.parse } };
  if (opts.store !== undefined) Object.defineProperty(win, 'sessionStorage', { get: function () { if (opts.store === 'throws') throw new Error('denied'); return opts.store; } });
  win.self = win;
  vm.runInNewContext(RUNTIME, win);
  return { bar: barEl, x: x, win: win };
}
function storage() { var kept = {}; return { kept: kept, getItem: function (k) { return k in kept ? kept[k] : null; }, setItem: function (k, v) { kept[k] = String(v); } }; }
var NOW = Date.parse('2027-03-01T00:00:00Z'), ENDS = '2027-03-14T18:30:00.000Z';
var visit = storage();
var p1 = fakePage({ now: NOW, ends: ENDS, store: visit });
check('on a visitor’s page the bar shows and its close button appears', p1.bar.hidden === false && p1.x.hidden === false);
p1.x.click();
check('closing hides it and remembers it for the visit, per event', p1.bar.hidden === true && visit.kept['rv.announce.qa-an'] === 'k1', visit.kept);
check('the next page of the same visit keeps it closed', fakePage({ now: NOW, ends: ENDS, store: visit }).bar.hidden === true);
check('a new visit (nothing remembered) shows it again', fakePage({ now: NOW, ends: ENDS, store: storage() }).bar.hidden === false);
check('a new announcement shows, though the last one was closed', fakePage({ now: NOW, ends: ENDS, store: visit, key: 'k2' }).bar.hidden === false);
check('the key changes with the announcement', A.keyOf(a) !== A.keyOf(A.of(changedEv)) && A.keyOf(a) === A.keyOf(A.of(EV)));
var p2 = fakePage({ now: NOW, ends: ENDS, store: 'throws' });
p2.x.click();
check('a browser that keeps nothing: it still closes, for this page', p2.bar.hidden === true);
check('past its last day it is hidden on a page that went live before then', fakePage({ now: Date.parse(ENDS), ends: ENDS, store: storage() }).bar.hidden === true &&
  fakePage({ now: Date.parse(ENDS) - 1, ends: ENDS, store: storage() }).bar.hidden === false);
check('a page with no bar: the runtime does nothing', fakePage({ now: NOW, none: true, store: storage() }).bar.hidden === false);

/* ---------- staged at once, live only through approval (lib/api.js stageContent, with a fake Firebase) ---------- */
function fakeFb(docs, objects) {
  function special(v) { return v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype; }
  function snapOf(p) { var d = docs[p]; return { exists: !!d, id: p.split('/').pop(), data: function () { return d ? JSON.parse(JSON.stringify(d)) : undefined; }, ref: docRef(p) }; }
  function coll(p) {
    return {
      doc: function (id) { return docRef(p + '/' + id); },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).sort().map(snapOf);
        return Promise.resolve({ docs: list, empty: !list.length, size: list.length });
      },
      orderBy: function () { return this; }, limit: function () { return this; }, where: function () { return this; },
      add: function (v) { var id = 'n' + String(Object.keys(docs).length).padStart(4, '0'); docs[p + '/' + id] = JSON.parse(JSON.stringify(v)); return Promise.resolve({ id: id }); }
    };
  }
  function docRef(p) {
    return {
      path: p, id: p.split('/').pop(),
      get: function () { return Promise.resolve(snapOf(p)); },
      collection: function (name) { return coll(p + '/' + name); },
      update: function (v) {
        var d = Object.assign({}, docs[p]);
        Object.keys(v).forEach(function (k) { if (special(v[k])) delete d[k]; else d[k] = JSON.parse(JSON.stringify(v[k])); });
        docs[p] = d;
        return Promise.resolve();
      },
      set: function (v) { docs[p] = JSON.parse(JSON.stringify(v)); return Promise.resolve(); }
    };
  }
  return {
    docs: docs, objects: objects,
    bucket: { name: 'revamp-cms.firebasestorage.app', file: function (p) {
      return {
        download: function () { return Object.prototype.hasOwnProperty.call(objects, p) ? Promise.resolve([Buffer.from(objects[p], 'utf8')]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
        save: function (buf) { objects[p] = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf); return Promise.resolve(); },
        exists: function () { return Promise.resolve([Object.prototype.hasOwnProperty.call(objects, p)]); }
      };
    } },
    db: { collection: function (name) { return coll(name); },
      runTransaction: function (fn) { return Promise.resolve(fn({ get: function (ref) { return ref.get(); }, update: function (ref, v) { return ref.update(v); }, set: function (ref, v) { return ref.set(v); } })); } }
  };
}
function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }
var WHO = { email: 'qa-agent@timesinternet.in' };
var LIVE_OBJECT = 'the page that is live now (version 3)';
/* a page as the server last drew it: the event's facts already written, so the only change is the announcement */
var SAVED = siteRecords.renderRecords(PAGE, {}, { templateId: 'gen-qa-an', event: { name: 'QA Summit', start: EV.start, end: EV.end } }).html;
var fb = fakeFb({ 'events/qa-an': { name: 'QA Summit', start: EV.start, end: EV.end, createdAt: '2026-12-05T08:00:00.000Z', templateId: 'gen-qa-an', published: true, publishedVersion: 3,
  site: { version: 3, templateId: 'gen-qa-an' } } },
  { 'events/qa-an/site/page.html': SAVED, 'events/qa-an/published/index.html': LIVE_OBJECT });
function changesOf(f) { return Object.keys(f.docs).filter(function (k) { return k.indexOf('events/qa-an/changes/') === 0; }).sort().map(function (k) { return f.docs[k]; }); }

var run = hooks.stageContent(fb, 'qa-an', WHO).then(function (out) {
  check('no announcement, nothing new in Content: no version is made', out.staged === false && out.version === 3 && fb.objects['events/qa-an/site/page.html'] === SAVED, out);
  /* Basics › Announcement saved (PATCH /api/event writes settings.announcement), then the console stages Content */
  fb.docs['events/qa-an'].settings = hooks.mergeSettings(null, hooks.cleanSettings({ announcement: EV.settings.announcement }).value);
  return hooks.stageContent(fb, 'qa-an', WHO);
}).then(function (out) {
  check('the announcement is a version of its own on the saved site, at once', out.staged === true && out.version === 4 && out.summary === 'announcement changed', out);
  check('the staged copy holds it', A.read(fb.objects['events/qa-an/staging/index.html'] || '') !== null && A.read(fb.objects['events/qa-an/site/versions/4/page.html'] || '').text === 'Venue changed to Taj Lands End');
  check('the live site is not touched: it goes live only when that version is approved or published',
    fb.objects['events/qa-an/published/index.html'] === LIVE_OBJECT && fb.docs['events/qa-an'].publishedVersion === 3 && fb.docs['events/qa-an'].site.version === 4);
  return tick();
}).then(function () {
  var ch = changesOf(fb), last = ch[ch.length - 1];
  check('the version’s changes — what the approver is shown — name it: “Announcement: Venue changed to Taj Lands End”',
    last && last.kind === 'content' && last.version === 4 && last.items.length === 1 && last.items[0].name === 'Announcement: Venue changed to Taj Lands End', last);
  /* what approving version 4 puts live: the publish transform of that version */
  var goesLive = transform(fb.objects['events/qa-an/site/versions/4/page.html'], 'live', null, fb.docs['events/qa-an']);
  check('approved, version 4 goes live with the bar above the top bar', goesLive.indexOf('<div class="rv-announce"') !== -1 && goesLive.indexOf('<div class="rv-announce"') < goesLive.indexOf('data-rv-section="nav"'));
  return hooks.stageContent(fb, 'qa-an', WHO);
}).then(function (out) {
  check('staging again changes nothing (no version of nothing)', out.staged === false && out.version === 4, out);
  fb.docs['events/qa-an'].settings = hooks.mergeSettings(fb.docs['events/qa-an'].settings, hooks.cleanSettings({ announcement: { text: '' } }).value);
  return hooks.stageContent(fb, 'qa-an', WHO);
}).then(function (out) {
  check('taken down in Basics: a version without it, the live site still as it was until approved', out.staged === true && out.version === 5 &&
    A.read(fb.objects['events/qa-an/site/page.html']) === null && fb.objects['events/qa-an/site/page.html'] === SAVED && fb.objects['events/qa-an/published/index.html'] === LIVE_OBJECT, out);
  return tick();
}).then(function () {
  var ch = changesOf(fb);
  check('…named for the approver', ch[ch.length - 1].items[0].name === 'Announcement taken down', ch[ch.length - 1]);
});

/* ---------- the console: three fields in Basics, no styling choice ---------- */
var SAID = fs.readFileSync(path.join(__dirname, '..', '..', 'edit-event-said.js'), 'utf8');
var CONSOLE = fs.readFileSync(path.join(__dirname, '..', '..', 'edit-event.html'), 'utf8');
check('Basics has the Announcement box, wired', /EditEventSaid\.announcement\.panel\(CTX\)/.test(CONSOLE) && /EditEventSaid\.announcement\.wire\(CTX\)/.test(CONSOLE) && /<script src="edit-event-said\.js"><\/script>/.test(CONSOLE));
var boxes = (SAID.match(/id="an-[a-z-]+"/g) || []).filter(function (id) { return /<(input|select)[^>]*$/.test(SAID.slice(0, SAID.indexOf(id)).split('\n').pop()) || /(input|select) class="inp" id="an-/.test(SAID.slice(SAID.indexOf(id) - 30, SAID.indexOf(id) + 10)); });
check('three things to fill in: the line (120), the link, “Show until” — and no colour or style to choose', /id="an-text" maxlength="' \+ MAX_LINE/.test(SAID) && /var MAX_LIST = 30, MAX_TEXT = 1500, MAX_LINE = 120/.test(SAID) &&
  /Open the registration form/.test(SAID) && /id="an-until" type="date"/.test(SAID) && !/type="color"|colour|font/i.test(SAID.slice(SAID.indexOf('function announcementHtml'), SAID.indexOf('function wireAnnouncement'))), boxes);
check('“Show until” opens on the event’s last day', /value="' \+ esc\(a\.until \|\| lastDay\(ev\)\)/.test(SAID));
check('saving it stages the site as a Content change does, on any kind of site', /ctx\.said\.contentChanged\(true\)/.test(SAID) && /function contentChanged\(any\)/.test(CONSOLE));

run.then(function () {
  console.log(checks + ' checks, ' + failures.length + ' failed');
  process.exit(failures.length ? 1 : 0);
}, function (err) { console.error('FAIL the staging run threw — ' + (err && err.stack || err)); process.exit(1); });
