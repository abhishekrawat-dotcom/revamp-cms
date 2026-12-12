/* node functions/lib/site-cookies.test.js — the cookie notice of a published site, only when it is needed.
     - a site with no tracker comes out of the publish transform as it always did: no notice, nothing held back;
     - a page that carries a tag which measures visitors with cookies (Google Analytics by its id, Tag Manager, a
       pixel, a section's own script that loads one) has the tag held back in its own HTML and gets the notice;
     - the notice (templates/_shared/rv-cookies.js, in a small DOM): Accept lets the tag go, "No thanks" does not,
       either answer is remembered for six months and then asked again; never in the editor;
     - a YouTube or Vimeo video is made cookie-free with no notice; a Google map is shown as it is, with no notice;
     - the check before Publish says one line: the notice will be shown, and why. Never something to put right.
   No network, no Firebase. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path');
var SC = require('./site-cookies');
var browser = require('./mini-browser');
var api = require('./api');
var hooks = api._testHooks, kit = hooks.TOKEN_KIT;

var ROOT = path.join(__dirname, '..', '..');
var RUNTIME = path.join(ROOT, 'templates', '_shared', 'rv-cookies.js');
var failures = [], checks = 0;
function check(name, ok, detail) {
  checks++;
  if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : ''));
}
function count(text, needle) { return String(text).split(needle).length - 1; }

/* ---------- pages ---------- */
function page(body, head) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>x</title>' +
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap">' + (head || '') + '</head>' +
    '<body data-rv-event-id="other" class="rv-generated"><section id="hero" data-rv-section="hero"><h1>Summit</h1><a href="#" data-register-cta>Register now</a></section>' +
    '<section id="about" data-rv-section="about"><h2>About</h2><p>We measure what matters: clarity of thought.</p>' +
    '<script type="application/ld+json">{"@type":"Event","sameAs":"https://www.google-analytics.com/about"}</script></section>' + (body || '') + '</body></html>';
}
var GA_ID = 'G-TEST12345';
var GA = '<script async src="https://www.googletagmanager.com/gtag/js?id=' + GA_ID + '&amp;l=dataLayer"></script>' +
  '<script>window.dataLayer = window.dataLayer || [];function gtag(){dataLayer.push(arguments);}gtag("js", new Date());gtag("config", "' + GA_ID + '");window.__inline = (window.__inline || 0) + 1;</script>';
var GTM = '<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer","GTM-ABCD123");</script>' +
  '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-ABCD123" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>';
var PIXEL = '<img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=123&amp;ev=PageView&amp;noscript=1" alt="">';
var SECTION_JS = '<section id="extra" data-rv-section="extra"><p>Extra</p><script type="text/plain" data-rv-js>window.__sectionRan = section.getAttribute("data-rv-section"); var s = document.createElement("script"); s.src = "https://snap.licdn.com/li.lms-analytics/insight.min.js"; window._linkedin_partner_id = "1";</script></section>';
var HARMLESS_JS = '<section id="plain" data-rv-section="plain"><script type="text/plain" data-rv-js>section.className += " ready";</script></section>';
var YOUTUBE = '<iframe src="https://www.youtube.com/embed/abc123?rel=0" title="Film" allowfullscreen></iframe>';
var VIMEO = '<iframe src="https://player.vimeo.com/video/987654" title="Film"></iframe>';
var MAP = '<div class="map"><iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12" title="Venue map" loading="lazy"></iframe></div>';

function publish(html, mode, extra) {
  return hooks.publishTransform(html, Object.assign({ eventId: 'qa-cookies', event: { name: 'Summit', portal: 'cio' }, mode: mode || 'live', templateId: 'gen-qa', publicBase: 'https://sites.example', year: 2026 }, extra || {}));
}

/* ---------- a site with no tracker: as it always was ---------- */
var clean = page(HARMLESS_JS);
var cleanLive = publish(clean);
check('a site with no tracker: nothing found', SC.find(clean, kit).purposes.length === 0 && SC.find(cleanLive, kit).purposes.length === 0);
var gatedClean = SC.gate(cleanLive, kit, { portal: 'cio' });
check('...the published page is byte for byte what the transform made before this step (the same string comes back)', gatedClean.html === cleanLive && gatedClean.notice === false);
check('...no notice, nothing held back, no runtime: none of it is in the page', !/rv-cookies|data-rv-consent|data-rv-js-held/.test(cleanLive));
check('...its own script still runs as before (data-rv-js kept), and words such as "clarity" or JSON naming an analytics site hold nothing back',
  count(cleanLive, '<script type="text/plain" data-rv-js>') === 1 && cleanLive.indexOf('"sameAs":"https://www.google-analytics.com/about"') !== -1);
check('...Google Fonts is not a tracker', cleanLive.indexOf('https://fonts.googleapis.com/css2') !== -1);
check('...a second run leaves the same bytes', publish(cleanLive) === cleanLive);
check('a page of plain words is not even read token by token', SC.gate('<p>Hello</p>', { tokenizeHtml: function () { throw new Error('read'); } }).html === '<p>Hello</p>');

/* ---------- a Google Analytics id on the page ---------- */
var gaPage = page(GA);
var found = SC.find(gaPage, kit);
check('Google Analytics is found, by its id', found.purposes.join() === 'measure' && found.trackers.length === 1 && found.trackers[0].name === 'Google Analytics' && found.trackers[0].id === GA_ID, found);
var gaLive = publish(gaPage);
check('the tag is held back in the page itself: no script the browser would load from Google', !/<script[^>]*\ssrc="[^"]*googletagmanager/.test(gaLive) && !/<script(?![^>]*type="text\/plain")[^>]*>[^<]*gtag\(/.test(gaLive), gaLive.slice(-1200));
check('...the loader keeps its address aside, the tag\'s own code is kept as text',
  gaLive.indexOf('data-rv-consent="measure" type="text/plain" data-rv-consent-src="https://www.googletagmanager.com/gtag/js?id=' + GA_ID + '&amp;l=dataLayer"') !== -1 &&
  count(gaLive, 'data-rv-consent="measure"') === 2 && count(gaLive, 'type="text/plain"') === 2, gaLive.slice(-1200));
check('the notice\'s runtime is added once, before </body>, saying what the page holds and where the privacy policy is',
  count(gaLive, '/templates/_shared/rv-cookies.js') === 1 && /<script src="\/templates\/_shared\/rv-cookies\.js\?v=\d+" data-rv-cookies="measure" data-rv-privacy="https:\/\/cio\.economictimes\.indiatimes\.com\/privacy_policy[^"]*" data-rv-runtime><\/script>\n<\/body>/.test(gaLive), gaLive.slice(-400));
check('a second run leaves the same bytes', publish(gaLive) === gaLive && SC.gate(gaLive, kit, { portal: 'cio' }).html === gaLive);
check('the preview holds the tag back too (the team\'s own visits are not measured unasked)', count(publish(gaPage, 'preview'), 'data-rv-consent="measure"') === 2 && count(publish(gaPage, 'preview'), 'rv-cookies.js') === 1);
check('a portal that is not known links ETB2B\'s own privacy policy', SC.privacyHref('') === 'https://b2b.economictimes.indiatimes.com/privacy_policy.php' && SC.privacyHref('nonsense') === SC.privacyHref(''));
check('the file is one the web server sends', require('./access').isServableFile('templates/_shared/rv-cookies.js'));

/* ---------- other tags ---------- */
var gtmLive = publish(page(GTM));
check('Tag Manager: its code is held back, and its <noscript> frame is taken out (without scripts nobody can be asked)',
  SC.find(page(GTM), kit).trackers[0].name === 'Google Tag Manager' && SC.find(page(GTM), kit).trackers[0].id === 'GTM-ABCD123' &&
  gtmLive.indexOf('ns.html') === -1 && gtmLive.indexOf('<noscript>') === -1 && count(gtmLive, 'data-rv-consent="measure"') === 1 && count(gtmLive, 'rv-cookies.js') === 1, gtmLive.slice(-900));
var pixelLive = publish(page(PIXEL));
check('a pixel: its picture is not asked for until the answer', !/<img[^>]*\ssrc="https:\/\/www\.facebook\.com\/tr/.test(pixelLive) && /data-rv-consent="measure" data-rv-consent-src="https:\/\/www\.facebook\.com\/tr\?id=123&amp;ev=PageView&amp;noscript=1"/.test(pixelLive), pixelLive.slice(-700));
var secLive = publish(page(SECTION_JS + HARMLESS_JS));
check('a section\'s own script that loads a tag waits whole; another section\'s script is left to run',
  count(secLive, 'data-rv-js-held') === 1 && count(secLive, '<script type="text/plain" data-rv-js>') === 1 && /<script type="text\/plain" data-rv-consent="measure" data-rv-js-held="">/.test(secLive), secLive.slice(-900));
check('...found as LinkedIn Insight', SC.find(page(SECTION_JS), kit).trackers[0].name === 'LinkedIn Insight');

/* ---------- embeds ---------- */
var ytLive = publish(page(YOUTUBE + VIMEO));
check('a YouTube video plays from youtube-nocookie.com and a Vimeo one carries dnt=1: no cookies, so no notice',
  ytLive.indexOf('src="https://www.youtube-nocookie.com/embed/abc123?rel=0"') !== -1 && ytLive.indexOf('src="https://player.vimeo.com/video/987654?dnt=1"') !== -1 && !/rv-cookies|data-rv-consent/.test(ytLive), ytLive.slice(-700));
check('...the same bytes on a second run', publish(ytLive) === ytLive);
var mapLive = publish(page(MAP));
check('a Google map is shown as it is: no notice, nothing held, the same bytes', mapLive === publish(page(MAP)) && /<iframe src="https:\/\/www\.google\.com\/maps\/embed\?pb=!1m18!1m12"/.test(mapLive) && !/rv-cookies|data-rv-consent/.test(mapLive), mapLive.slice(-700));
check('a map and a tag together: only the tag waits, the map shows', /data-rv-cookies="measure"/.test(publish(page(GA + MAP))) && /<iframe src="https:\/\/www\.google\.com\/maps\/embed/.test(publish(page(GA + MAP))) && publish(publish(page(GA + MAP))) === publish(page(GA + MAP)));

/* ---------- the runtime ---------- */
var SRC = fs.readFileSync(RUNTIME, 'utf8');
var code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^:'"])\/\/[^\n]*/g, '$1');
check('plain ES5: no arrows, let/const/class or template strings', !/=>/.test(code) && !/\b(let|const|class)\s/.test(code) && code.indexOf('`') === -1);
var DAY = 24 * 60 * 60 * 1000, T0 = Date.UTC(2026, 11, 5);
function attrsOf(html) {
  var m = /<script src="[^"]*rv-cookies\.js[^"]*" data-rv-cookies="([^"]*)" data-rv-privacy="([^"]*)"/.exec(html);
  return m ? { 'data-rv-cookies': m[1], 'data-rv-privacy': m[2].replace(/&amp;/g, '&') } : null;
}
function visit(html, opts) { return browser.open(html, opts).run(RUNTIME, attrsOf(html)); }
function notice(doc) { return doc.querySelector('.rv-ck'); }
function shown(doc) { var n = notice(doc); return !!n && !n.hasAttribute('hidden'); }
function waiting(doc) { return doc.querySelectorAll('script[data-rv-consent], img[data-rv-consent-src], iframe[data-rv-consent-src]').length; }
function loaded(doc) { return doc.querySelectorAll('script').filter(function (s) { return /googletagmanager/.test(String(s.src || '')); }); }

var jar = {};
var v1 = visit(gaLive, { storage: jar, now: T0 }), d1 = v1.document, n1 = notice(d1);
check('first visit: the notice shows', shown(d1));
check('...its words: "This site uses cookies to measure visits." and a "Privacy policy" link to the portal\'s own policy, in a new tab',
  n1.querySelector('.rv-ck-text').textContent === 'This site uses cookies to measure visits. Privacy policy' && n1.querySelector('a').href === SC.privacyHref('cio') && /^https:\/\/cio\.economictimes\.indiatimes\.com\/privacy_policy/.test(SC.privacyHref('cio')) &&
  n1.querySelector('a').target === '_blank' && n1.querySelector('a').rel === 'noopener', n1.querySelector('.rv-ck-text').textContent + ' -> ' + n1.querySelector('a').href);
var buttons = n1.querySelectorAll('button');
check('...two buttons, "Accept" and "No thanks", of the same size', buttons.length === 2 && buttons[0].textContent === 'Accept' && buttons[1].textContent === 'No thanks' && buttons.every(function (b) { return /\brv-ck-btn\b/.test(b.className); }));
check('...a dialog by name, not a pop-up: no focus taken, the page is not blocked', n1.getAttribute('role') === 'dialog' && n1.getAttribute('aria-label') === 'Cookies on this site' && !n1.hasAttribute('aria-modal') && v1.active() === null);
check('...first in the page, so the keyboard meets it first', d1.body.firstElementChild === n1);
check('...until an answer the tag has not loaded: both scripts still wait, nothing was asked of Google', waiting(d1) === 2 && loaded(d1).length === 0 && !v1.window.__inline && Object.keys(jar).length === 0);
v1.click(buttons[0]);
check('Accept: the notice goes', !shown(d1));
check('...the tag loads now: Google\'s loader first, then the tag\'s own code, in the page\'s order',
  waiting(d1) === 0 && loaded(d1).length === 1 && loaded(d1)[0].src === 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID + '&l=dataLayer' && loaded(d1)[0].async === false &&
  d1.querySelectorAll('script').filter(function (s) { return /gtag\("config"/.test(String(s.text || '')); }).length === 1 && d1.documentElement.getAttribute('data-rv-cookies') === 'yes');
check('...and the answer is kept for this site only', JSON.parse(jar['rv.cookies.qa-cookies']).v === 'yes' && JSON.parse(jar['rv.cookies.qa-cookies']).t === T0 && Object.keys(jar).length === 1);
var v2 = visit(gaLive, { storage: jar, now: T0 + 30 * DAY });
check('a later visit (a month on): not asked again, the tag loads at once', !notice(v2.document) && waiting(v2.document) === 0 && loaded(v2.document).length === 1);
var v3 = visit(gaLive, { storage: jar, now: T0 + 184 * DAY });
check('after six months the answer has run out: asked again, and the tag waits again', shown(v3.document) && waiting(v3.document) === 2 && !jar['rv.cookies.qa-cookies']);

var jarNo = {};
var v4 = visit(gaLive, { storage: jarNo, now: T0 }), d4 = v4.document;
v4.click(notice(d4).querySelectorAll('button')[1]);
check('No thanks: the notice goes and nothing is loaded', !shown(d4) && waiting(d4) === 2 && loaded(d4).length === 0 && d4.documentElement.getAttribute('data-rv-cookies') === 'no');
check('...remembered', JSON.parse(jarNo['rv.cookies.qa-cookies']).v === 'no');
var v5 = visit(gaLive, { storage: jarNo, now: T0 + 182 * DAY });
check('...a later visit within six months: not asked again, still nothing loaded', !notice(v5.document) && waiting(v5.document) === 2 && loaded(v5.document).length === 0);
check('...and asked again after six months', shown(visit(gaLive, { storage: jarNo, now: T0 + 184 * DAY }).document));
check('an answer kept for another site of the same host does not count here', shown(visit(gaLive, { storage: { 'rv.cookies.another-event': JSON.stringify({ v: 'yes', t: T0 }) }, now: T0 }).document));
check('something else under the key is not an answer', shown(visit(gaLive, { storage: { 'rv.cookies.qa-cookies': '{"v":"maybe"}' }, now: T0 }).document) && shown(visit(gaLive, { storage: { 'rv.cookies.qa-cookies': 'x' }, now: T0 }).document));
var v6 = visit(gaLive, { noStorage: true, now: T0 });
v6.click(notice(v6.document).querySelectorAll('button')[0]);
check('a browser that keeps nothing: the notice still works, the answer holds for the page', !shown(v6.document) && loaded(v6.document).length === 1 && v6.window.RevampCookies.answer() === 'yes');

/* a section's own script, a pixel, a map */
var v7 = visit(secLive, { now: T0 });
check('a held section script has not run before the answer (et-runtime.js no longer finds it)', !v7.window.__sectionRan && v7.document.querySelectorAll('script[data-rv-js]').length === 1 && v7.document.querySelectorAll('script[data-rv-js-held]').length === 1);
v7.click(notice(v7.document).querySelectorAll('button')[0]);
check('...Accept runs it, with its section, once', v7.window.__sectionRan === 'extra' && v7.document.querySelectorAll('script[data-rv-consent]').length === 0);
var v8 = visit(pixelLive, { now: T0 });
v8.click(notice(v8.document).querySelectorAll('button')[0]);
check('Accept asks for a pixel\'s picture', v8.document.querySelectorAll('img').some(function (i) { return i.getAttribute('src') === 'https://www.facebook.com/tr?id=123&ev=PageView&noscript=1'; }));
var v9 = visit(mapLive, { now: T0 });
check('a map alone: the page carries no notice at all, the map is there at once', attrsOf(mapLive) === null && v9.document.querySelector('iframe').getAttribute('src') === 'https://www.google.com/maps/embed?pb=!1m18!1m12');
var v10 = visit(publish(page(GA + MAP)), { now: T0 });
check('a map and a tag: "to measure visits"; the map shows before any answer, Accept lets the tag go',
  notice(v10.document).querySelector('.rv-ck-text').textContent.indexOf('This site uses cookies to measure visits.') === 0 && v10.document.querySelector('iframe').getAttribute('src') === 'https://www.google.com/maps/embed?pb=!1m18!1m12' &&
  (v10.click(notice(v10.document).querySelectorAll('button')[0]), waiting(v10.document) === 0 && !v10.document.querySelector('[data-rv-ck-embed]')));
/* a map held by an earlier build still has its own button (the runtime keeps that part) */
var heldMap = page('<div class="map"><iframe title="Venue map" data-rv-consent="embed" data-rv-consent-src="https://www.google.com/maps/embed?pb=!1m18!1m12"></iframe></div>');
var v12 = visit(publish(heldMap), { now: T0 }), f12 = v12.document.querySelector('iframe');
v12.click(notice(v12.document).querySelectorAll('button')[1]);
check('...a map held by an earlier build: "Show the map" shows it', !!v12.document.querySelector('[data-rv-ck-embed]') &&
  (v12.click(v12.document.querySelector('[data-rv-ck-embed] button')), f12.getAttribute('src') === 'https://www.google.com/maps/embed?pb=!1m18!1m12'));

/* the editor */
var edLive = publish(gaPage, 'preview', { liveView: true });
var v11 = visit(edLive, { now: T0 });
check('in the site editor\'s live view: no notice, and the tag never loads', v11.document.documentElement.hasAttribute('data-rv-editor-mode') && !notice(v11.document) && waiting(v11.document) === 2 && !v11.window.RevampCookies);

/* the notice's look */
check('the notice: at the foot, both themes, 44 px buttons, above a bar fixed to the foot of a phone, gone in print',
  /\.rv-ck\{position:fixed;[^}]*bottom:16px/.test(SRC) && /var\(--rv-surface,#fff\)/.test(SRC) && /var\(--rv-text,#191b1f\)/.test(SRC) && /prefers-color-scheme:dark/.test(SRC) &&
  /\.rv-ck-btn\{[^}]*min-height:44px/.test(SRC) && /data-register-cta/.test(SRC) && /footClearance/.test(SRC) && /@media print\{\.rv-ck\{display:none\}\}/.test(SRC) && !/transition|animation/.test(code));

/* ---------- the check before Publish ---------- */
var line = SC.advisory(gaPage, kit);
check('the check\'s line: the notice will be shown, and why', line && line.code === 'cookies' && line.level === 'info' && line.advisory === true && line.title === 'Visitors will see a cookie notice' &&
  line.lines.length === 1 && line.lines[0] === 'Google Analytics (' + GA_ID + ') is on the page: it loads only after a visitor chooses Accept.' && /^Nothing to do\./.test(line.hint) && /this page measures visits with cookies/.test(line.hint), line);
check('...nothing to say of a site with no tracker, nor of a video', SC.advisory(clean, kit) === null && SC.advisory(page(YOUTUBE + VIMEO), kit) === null);
check('...nor of a map alone', SC.advisory(page(MAP), kit) === null);
check('...and it reads the same of a page already published', SC.advisory(gaLive, kit).lines.join() === line.lines.join());
check('...a section\'s own script that loads a tag: the check says that whole script waits for Accept', /Developer zone\) loads it, so that whole script runs only after Accept\./.test(SC.advisory(secLive, kit).lines.join(' ')) && !/Developer zone/.test(line.lines.join(' ')), SC.advisory(secLive, kit).lines);

function fakeFb() {
  function coll() { return { doc: function () { return { get: function () { return Promise.resolve({ exists: false, data: function () { return undefined; } }); }, collection: coll }; },
    get: function () { return Promise.resolve({ docs: [], empty: true, size: 0 }); }, orderBy: function () { return this; }, limit: function () { return this; }, where: function () { return this; }, select: function () { return this; } }; }
  return { bucket: { name: 'revamp-cms.firebasestorage.app', file: function () { return { exists: function () { return Promise.resolve([false]); }, download: function () { return Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); } }; } },
    db: { collection: coll } };
}
var EVENT = { name: 'Summit 2027', portal: 'cio', templateId: 'gen-qa' };
var FORMS = { v: 1, open: true, defaultFormId: 'register', forms: [{ id: 'register', name: 'Registration', open: true }] };
function noFetch() { return Promise.reject(new Error('no network in tests')); }
Promise.all([
  hooks.siteCheckOf(fakeFb(), 'qa-cookies', EVENT, gaPage, { forms: FORMS, advisory: { version: 1, waitMs: 0, fetch: noFetch } }),
  hooks.siteCheckOf(fakeFb(), 'qa-cookies', EVENT, clean, { forms: FORMS, advisory: { version: 1, waitMs: 0, fetch: noFetch } }),
  hooks.siteCheckOf(fakeFb(), 'qa-cookies', EVENT, gaPage, { forms: FORMS })
]).then(function (r) {
  var item = r[0].items.filter(function (x) { return x.code === 'cookies'; });
  check('the check before Publish carries the line, as something to know: it never holds the site back', item.length === 1 && item[0].level === 'info' && item[0].advisory === true &&
    !r[0].items.some(function (x) { return x.code === 'cookies' && x.level !== 'info'; }) && hooks.siteCheckError({ items: item, blocking: false }, 'owner') === null, r[0].items.map(function (x) { return x.code + ':' + x.level; }));
  check('...a site with no tracker has no such line', !r[1].items.some(function (x) { return x.code === 'cookies'; }));
  check('...and the console\'s own site check (not the check before Publish) does not carry it', !r[2].items.some(function (x) { return x.code === 'cookies'; }));
}).then(function () {
  if (failures.length) {
    console.error(failures.length + ' of ' + checks + ' checks FAILED:\n');
    failures.forEach(function (f) { console.error('  - ' + f + '\n'); });
    process.exit(1);
  }
  console.log('site-cookies: all ' + checks + ' checks passed');
  process.exit(0);
}, function (e) { console.error('site-cookies test crashed: ' + (e && e.stack || e)); process.exit(1); });
