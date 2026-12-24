/* node functions/lib/site-after.test.js — "after the event, the site switches by itself".

   The server's half (lib/site-after.js): when an event is over (India's clock, an event abroad, a made-up time, no
   end), what a publish writes on <html>, what a stored page carries when it is served (one published before this
   existed included: site-after-old-pages.test.js has the rest of that), and what POST /api/register refuses. The page's half (templates/_shared/rv-after.js), run as it is on the repo's small DOM (mini-dom.js) with
   a clock the test sets: before, during, one minute after the end and a year after; with and without a gallery; a
   partner button untouched; a page without the marker untouched; the dismissed line stays dismissed for the visit;
   and, with no JavaScript, the page as published. Then the wiring: the publish step, the forms runtime's question,
   the console's one switch. No network, no Firebase, no browser. Exits 1 on any failure. */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var { parseDocument } = require('htmlparser2');
var miniDom = require('./mini-dom');
var S = require('./site-after');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
function count(text, needle) { return text.split(needle).length - 1; }

var ROOT = path.resolve(__dirname, '..', '..');
var RUNTIME_FILE = path.join(ROOT, 'templates/_shared/rv-after.js');
var RUNTIME = fs.readFileSync(RUNTIME_FILE, 'utf8');
var CSS = fs.readFileSync(path.join(ROOT, 'templates/_shared/rv-after.css'), 'utf8');

/* =====================================================================================================
   1. when an event is over (endOf)
   ===================================================================================================== */
function ms(isoText) { return Date.parse(isoText); }
var e;

e = S.endOf({ start: '2026-12-05T09:30', end: '2026-12-05T18:00' });
check('India: a chosen end time is the moment the event is over', e && e.iso === '2026-12-05T18:00:00+05:30' && e.ms === ms('2026-12-05T12:30:00Z'), e);
check('India: the day it took place, in words', e && e.date === '5 December 2026', e);
check('India: not over at the end minus a minute, over at the end and a minute after',
  !S.ended({ start: '2026-12-05T09:30', end: '2026-12-05T18:00' }, ms('2026-12-05T17:59:00+05:30')) &&
  S.ended({ start: '2026-12-05T09:30', end: '2026-12-05T18:00' }, ms('2026-12-05T18:00:00+05:30')) &&
  S.ended({ start: '2026-12-05T09:30', end: '2026-12-05T18:00' }, ms('2026-12-05T18:01:00+05:30')));

e = S.endOf({ start: '2026-12-03T10:41', end: '2026-12-05T10:41' });
check('a made-up time (10:41, the minute the form was filled in) is not an end time: the end of that day in India',
  e && e.iso === '2026-12-06T00:00:00+05:30' && e.ms === ms('2026-12-05T18:30:00Z'), e);
check('three days, one month: "3–5 December 2026"', e && e.date === '3–5 December 2026', e);
check('not over at 23:59 India time on the last day (18:29 UTC), over at midnight',
  !S.ended({ start: '2026-12-03', end: '2026-12-05' }, ms('2026-12-05T18:29:00Z')) && S.ended({ start: '2026-12-03', end: '2026-12-05' }, ms('2026-12-05T18:30:00Z')));
check('a date alone is its whole day in India, not UTC midnight',
  S.endOf({ start: '2026-12-05' }).iso === '2026-12-06T00:00:00+05:30' && !S.ended({ start: '2026-12-05' }, ms('2026-12-05T00:30:00Z')));
check('no end: the end of the day it starts on (the start time is not an end time)',
  S.endOf({ start: '2026-12-05T19:00' }).iso === '2026-12-06T00:00:00+05:30');
check('midnight is not a chosen end time: the end of that day', S.endOf({ start: '2026-12-05T09:00', end: '2026-12-05T00:00' }).iso === '2026-12-06T00:00:00+05:30');
check('an end time at or before the start (10:00 to 09:00) is the day\'s end', S.endOf({ start: '2026-12-05T10:00', end: '2026-12-05T09:00' }).iso === '2026-12-06T00:00:00+05:30');
check('an end before the start day is dropped: the start day\'s end', S.endOf({ start: '2026-12-05T10:00', end: '2026-12-01T18:00' }).iso === '2026-12-06T00:00:00+05:30');
check('two months: "30 November – 2 December 2026"', S.endOf({ start: '2026-11-30', end: '2026-12-02' }).date === '30 November – 2 December 2026');
check('two years: both in full', S.endOf({ start: '2026-12-30', end: '2027-01-02' }).date === '30 December 2026 – 2 January 2027');
check('no date, a date that is not one, and a date that is not exact: never over',
  S.endOf({}) === null && S.endOf({ start: 'soon' }) === null && S.endOf({ start: '2026-02-31' }) === null &&
  S.endOf({ start: '2026-12-05', dateMode: 'month' }) === null && S.endOf({ start: '2026-12-05', dateMode: 'exact' }) !== null &&
  !S.ended({}, ms('2030-01-01T00:00:00Z')));

/* an event abroad: its dates name their own offset */
var DUBAI = { start: '2027-03-10T09:00:00+04:00', end: '2027-03-10T18:00:00+04:00' };
e = S.endOf(DUBAI);
check('abroad (+04:00): the end is that moment, written with its own offset', e && e.iso === '2027-03-10T18:00:00+04:00' && e.ms === ms('2027-03-10T14:00:00Z'), e);
check('abroad: 19:29 India time is before its end, 19:31 after (India\'s own 18:00 would have been wrong)',
  !S.ended(DUBAI, ms('2027-03-10T19:29:00+05:30')) && S.ended(DUBAI, ms('2027-03-10T19:31:00+05:30')));
var NY = { start: '2027-06-01T09:00:00-04:00', end: '2027-06-02T21:30:00-04:00' };
e = S.endOf(NY);
check('abroad (−04:00): over at 21:30 New York, which is already the next morning in India; the day in words is New York\'s',
  e && e.iso === '2027-06-02T21:30:00-04:00' && e.ms === ms('2027-06-03T01:30:00Z') && e.date === '1–2 June 2027' &&
  !S.ended(NY, ms('2027-06-03T06:59:00+05:30')) && S.ended(NY, ms('2027-06-03T07:01:00+05:30')), e);
e = S.endOf({ start: '2027-06-01T09:00:00-04:00', end: '2027-06-02T21:40:00-04:00' });
check('abroad, a time nobody chose: the end of that day on its own clock', e && e.iso === '2027-06-03T00:00:00-04:00', e);
e = S.endOf({ start: '2026-12-05T12:30:00Z', end: '2026-12-05T12:30:00Z' });
check('a UTC stamp is its moment, read on India\'s clock (18:00 on 5 December)', e && e.date === '5 December 2026' && e.iso === '2026-12-06T00:00:00+05:30', e);

/* =====================================================================================================
   2. what a publish writes, what a served page carries, the switch
   ===================================================================================================== */
var EV = { name: 'CISO Summit', start: '2026-12-05T09:30', end: '2026-12-05T18:00' };
var OFF = Object.assign({}, EV, { settings: { registration: { afterEvent: false } } });
check('the switch is on unless turned off', S.enabled(EV) && S.enabled({ settings: { registration: { open: false } } }) && !S.enabled(OFF));
var a = S.htmlAttrs(EV);
check('<html> carries the marker, the end with its zone and the day in words',
  a['data-rv-after'] === 'auto' && a['data-rv-after-end'] === '2026-12-05T18:00:00+05:30' && a['data-rv-after-date'] === '5 December 2026', a);
a = S.htmlAttrs(OFF);
check('switched off: the marker says off and no end is written', a['data-rv-after'] === 'off' && a['data-rv-after-end'] == null && a['data-rv-after-date'] == null, a);
a = S.htmlAttrs({ name: 'No date yet' });
check('no date: the marker alone', a['data-rv-after'] === 'auto' && a['data-rv-after-end'] == null, a);

var H = require('./api')._testHooks;
var PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>T</title></head><body data-rv-event-id="x">' +
  '<header data-rv-section="nav"><a href="#register" data-register-cta>Register now</a></header>' +
  '<section id="hero" data-rv-section="hero"><h1>CISO Summit</h1></section></body></html>';
var TOPTS = { eventId: 'qa-after', event: EV, mode: 'live', templateId: 'gen-qa-after' };
var plain = H.publishTransform(PAGE, TOPTS);
check('without the publish\'s say-so (a page published before, on its way out) nothing of it is on the page',
  plain.indexOf('data-rv-after') === -1 && plain.indexOf('rv-after.js') === -1 && plain.indexOf('rv-after.css') === -1);
var pub = H.publishTransform(PAGE, Object.assign({ after: true }, TOPTS));
var htmlTag = /<html\b[^>]*>/.exec(pub)[0];
check('the publish step writes the marker and the dates on <html>',
  htmlTag.indexOf('data-rv-after="auto"') !== -1 && htmlTag.indexOf('data-rv-after-end="2026-12-05T18:00:00+05:30"') !== -1 && htmlTag.indexOf('data-rv-after-date="5 December 2026"') !== -1, htmlTag);
check('...and links the runtime once, before the forms runtime, and its stylesheet in <head>',
  count(pub, '/templates/_shared/rv-after.js?v=' + S.RUNTIME_V) === 1 && pub.indexOf('rv-after.js') < pub.indexOf('rv-forms.js') &&
  count(pub, '/templates/_shared/rv-after.css?v=' + S.RUNTIME_V) === 1 && pub.indexOf('rv-after.css') < pub.indexOf('</head>'));
check('publishing again changes nothing', H.publishTransform(pub, Object.assign({ after: true }, TOPTS)) === pub);
var moved = H.publishTransform(pub, Object.assign({ after: true }, TOPTS, { event: Object.assign({}, EV, { start: '2027-01-10', end: '2027-01-11' }) }));
check('published again after the event moved: the new end, once',
  count(moved, 'data-rv-after-end=') === 1 && moved.indexOf('data-rv-after-end="2027-01-12T00:00:00+05:30"') !== -1 && moved.indexOf('10–11 January 2027') !== -1);
var stripped = H.publishTransform(pub, TOPTS);
check('transformed without it: the marker, the script and the stylesheet go', stripped.indexOf('data-rv-after') === -1 && stripped.indexOf('rv-after.') === -1);
var pubOff = H.publishTransform(PAGE, Object.assign({ after: true }, TOPTS, { event: OFF }));
check('published with the switch off: marked off, no end', /<html\b[^>]*>/.exec(pubOff)[0].indexOf('data-rv-after="off"') !== -1 && pubOff.indexOf('data-rv-after-end') === -1);
var liveView = H.publishTransform(PAGE, Object.assign({ after: true }, TOPTS, { mode: 'preview', liveView: true }));
check('the editor\'s live view never carries it', liveView.indexOf('data-rv-after=') === -1 && liveView.indexOf('rv-after.js') === -1);
var apiSrc = fs.readFileSync(path.join(__dirname, 'api.js'), 'utf8');
check('a publish (direct or approved) asks for it, and records on the event that its stored page carries it',
  /function liveWithShareCard[\s\S]{0,400}after: true/.test(apiSrc) && count(apiSrc, 'publishedAfter: true') === 2);
check('a page published before forms/versions (transformed as it is served) does not ask for it',
  !/publishTransform\(html, \{\s*eventId: eventId, event: data, mode: 'live', templateId: data\.templateId[^}]*after:/.test(apiSrc));
check('a new event made over a leftover address does not inherit it', /SHELL_STATE_FIELDS = \[[^\]]*'publishedAfter'/.test(apiSrc));

/* a stored page on its way out */
function afterAttrsOf(page) { return (/<html\b[^>]*>/.exec(page)[0].match(/\sdata-rv-after(?:-end|-date)?="[^"]*"/g) || []).join(''); }
check('served: a page without the marker (published before 5 Dec 2026) is given it, the end and the day as the event has them',
  afterAttrsOf(S.served(plain, EV)) === afterAttrsOf(pub) && afterAttrsOf(pub).length > 0 && count(S.served(plain, EV), 'rv-after.js?v=' + S.RUNTIME_V) === 1);
check('served: ...but with the switch off, or no date to switch on, it comes back byte for byte (more: site-after-old-pages.test.js)',
  S.served(plain, OFF) === plain && S.served(PAGE, { name: 'No date yet' }) === PAGE);
check('served: a page with the marker and an unchanged event comes back byte for byte', S.served(pub, EV) === pub);
var later = S.served(pub, Object.assign({}, EV, { start: '2026-12-12T09:30', end: '2026-12-12T18:00' }));
check('served: the event was moved a week after the publish: the page carries the new end (it never switches on the old day)',
  later.indexOf('data-rv-after-end="2026-12-12T18:00:00+05:30"') !== -1 && later.indexOf('12 December 2026') !== -1 && /<html\b[^>]*>/.exec(later)[0].indexOf('2026-12-05') === -1 &&
  later.replace(/<html\b[^>]*>/, '') === pub.replace(/<html\b[^>]*>/, ''));
var servedOff = S.served(pub, OFF);
check('served: the switch was turned off after the publish: the page says off at once, with no end',
  /<html\b[^>]*>/.exec(servedOff)[0].indexOf('data-rv-after="off"') !== -1 && servedOff.indexOf('data-rv-after-end') === -1);
check('served: ...and on again', S.served(servedOff, EV) === pub);
check('the page cache keeps a copy per end and switch', S.cacheKey(EV) !== S.cacheKey(OFF) && S.cacheKey(EV) !== S.cacheKey(Object.assign({}, EV, { end: '2026-12-06T18:00' })) && S.cacheKey(EV) === S.cacheKey(Object.assign({}, EV)));
check('...and per day in words (a start moved, the end kept)', S.cacheKey(EV) !== S.cacheKey(Object.assign({}, EV, { start: '2026-12-04T09:30' })));
check('handlePublicPage keys its cache on it and stamps the page', apiSrc.indexOf("siteAfter.cacheKey(data)") !== -1 && apiSrc.indexOf('page = siteAfter.served(page, data);') !== -1);

/* =====================================================================================================
   3. the server's refusal
   ===================================================================================================== */
var AFTER = ms('2026-12-05T18:01:00+05:30'), DURING = ms('2026-12-05T12:00:00+05:30'), BEFORE = ms('2026-12-01T12:00:00+05:30');
var LIVE = Object.assign({}, EV, { published: true, publishedAfter: true });
check('the refusal says so plainly', S.ENDED_MESSAGE === 'Registration is closed: this event has ended.' && S.refusal(LIVE, { counts: true }, AFTER) === S.ENDED_MESSAGE);
check('before and during the event a registration is taken', S.refusal(LIVE, { counts: true }, BEFORE) === '' && S.refusal(LIVE, { counts: true }, DURING) === '');
check('a year after it is still refused', S.refusal(LIVE, { counts: true }, ms('2027-12-05T12:00:00+05:30')) === S.ENDED_MESSAGE);
check('a partner enquiry and a nomination request are taken after the event', S.refusal(LIVE, { counts: true, enquiry: 'partner' }, AFTER) === '' && S.refusal(LIVE, { counts: true, enquiry: 'nominate' }, AFTER) === '');
check('a request for an invitation to the ended event is refused', S.refusal(LIVE, { counts: false, enquiry: 'ceremony' }, AFTER) === S.ENDED_MESSAGE);
check('a form that is not a registration (a brochure, feedback) is taken', S.refusal(LIVE, { counts: false }, AFTER) === '');
check('an event whose site was published before this existed is refused too (its page switches as it is served)', S.refusal(Object.assign({}, EV, { published: true }), { counts: true }, AFTER) === S.ENDED_MESSAGE);
check('an event that is not published is not this check\'s to refuse (POST /api/register turns it away first)', S.refusal(Object.assign({}, EV, { publishedAfter: true }), { counts: true }, AFTER) === '');
check('the console\'s switch off: registration stays open after the event', S.refusal(Object.assign({}, LIVE, OFF), { counts: true }, AFTER) === '');
check('abroad: refused from its own end, not India\'s',
  S.refusal(Object.assign({ published: true }, DUBAI), { counts: true }, ms('2027-03-10T19:29:00+05:30')) === '' &&
  S.refusal(Object.assign({ published: true }, DUBAI), { counts: true }, ms('2027-03-10T19:31:00+05:30')) === S.ENDED_MESSAGE);
var audSrc = fs.readFileSync(path.join(__dirname, 'api-audience.js'), 'utf8');
check('POST /api/register refuses it as it refuses a closed form (403, a code, the words), on arrival and again in the transaction',
  count(audSrc, 'siteAfter.refusal(ev, ') === 2 && count(audSrc, "registerError(403, over, 'ended')") === 2);
check('an admin\'s test from the preview is not refused', /var over = preview \? '' : siteAfter\.refusal\(/.test(audSrc));
var cleaned = H.cleanSettings({ registration: { afterEvent: false } });
check('the event takes the switch (settings.registration.afterEvent), on or off only',
  cleaned.value && cleaned.value.registration.afterEvent === false && !!H.cleanSettings({ registration: { afterEvent: 'no' } }).error, cleaned);

/* =====================================================================================================
   4. the page's half, on a small DOM with a clock the test sets
   ===================================================================================================== */
var code = RUNTIME.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
check('the runtime is plain ES5 (it runs on every visitor\'s browser)', !/=>/.test(code) && !/\b(let|const|class)\s/.test(code) && code.indexOf('`') === -1);

var FORMS = { v: 1, eventId: 'qa-after', open: true, defaultFormId: 'register', forms: [
  { id: 'register', name: 'Register now', counts: true, open: true }, { id: 'brochure', name: 'Get the brochure', counts: false, open: true }] };
var GALLERY = '<section id="gallery" data-rv-section="gallery"><h2>Gallery</h2><div data-rv-auto="glimpses"><figure data-rv-item="glimpses"><img src="/p/1.jpg" alt=""></figure></div></section>';
var EMPTY_GALLERY = '<section id="gallery" data-rv-section="gallery" data-rv-empty><h2>Gallery</h2><div data-rv-auto="glimpses"><template data-rv-repeat-template="glimpses"><img src="/x.jpg"></template></div></section>';
var PREVIOUS = '<section id="previous-glimpses" data-rv-section="previous-glimpses"><img src="/p/last-year.jpg" alt=""></section>';
function sitePage(o) {
  o = o || {};
  var marker = o.marker === undefined ? ' data-rv-after="auto" data-rv-after-end="' + (o.end || '2026-12-05T18:00:00+05:30') + '" data-rv-after-date="' + (o.date || '5 December 2026') + '"' : o.marker;
  return '<!DOCTYPE html><html lang="en"' + marker + (o.editing ? ' ' + o.editing : '') + '><head><title>T</title></head><body data-rv-event-id="qa-after">' +
    '<header id="nav" data-rv-etnav><a class="nav-cta" href="#register" data-register-cta>Register now</a></header>' +
    '<section id="hero" data-rv-section="hero"><h1>CISO Summit</h1>' +
      '<a id="hero-cta" class="btn" href="#rv-form-register" data-rv-form="register"><svg><path></path></svg> Register <b>now</b></a>' +
      '<button id="hero-btn" type="button" data-register-cta aria-label="Register now">Book your seat</button>' +
      '<div id="count" data-rv-countdown>12 days to go</div><p id="urgent" data-rv-urgency>Seats are filling fast</p><p id="free">Seats are filling fast (free text)</p>' +
      '<a id="plain" href="#register">Register</a>' +
    '</section>' +
    '<section id="partners" data-rv-section="partners">' +
      '<a id="partner" href="#register" data-register-cta data-rv-form-title="Partner with us" data-rv-form-source="partner-enquiry">Join as partner</a>' +
      '<a id="nominate" href="#register" data-register-cta data-rv-form-source="nomination-enquiry">Start a nomination</a>' +
      '<a id="invite" href="#hero" data-register-cta data-rv-form-source="ceremony-invitation">Request an invitation</a>' +
      '<a id="brochure" href="#rv-form-brochure" data-rv-form="brochure">Get the brochure</a>' +
      '<a id="award" href="#register" data-rv-award-cta data-register-cta data-ceremony="2026-12-05">Nominate Now</a>' +
      '<a id="agenda-link" href="#agenda">Agenda</a>' +
    '</section>' +
    (o.embed ? '<section id="signup" data-rv-section="signup"><div id="embed" class="rv-block-form" data-rv-form-embed="register"><p data-rv-form-fallback>This form needs JavaScript.</p><div data-rv-form-root><form>fields</form></div></div>' +
      '<div id="embed2" class="rv-block-form" data-rv-form-embed="brochure"><div data-rv-form-root><form>fields</form></div></div></section>' : '') +
    (o.gallery === undefined ? GALLERY : o.gallery) +
    (o.contact === false ? '' : '<section id="contact" data-rv-section="contact"><h2>Contact</h2><p>team@example.com</p></section>') +
    '<footer data-rv-section="footer"><div class="band"><a id="foot-cta" href="#register" data-register-cta>Register now</a></div></footer>' +
    (o.forms === false ? '' : '<script id="rv-forms" type="application/json">' + JSON.stringify(FORMS) + '</script>') +
    '</body></html>';
}

/* the page in a window of its own, the runtime started on it as a browser starts it, at the given moment */
function open(html, nowIso, session) {
  var doc = miniDom.wrapDocument(parseDocument(html));
  doc.readyState = 'complete';
  doc.getElementById = function (id) { return id ? doc.querySelector('[id="' + String(id).replace(/"/g, '\\"') + '"]') : null; };
  doc.addEventListener = function () {};
  var clock = { now: Date.parse(nowIso) };
  var listeners = { click: [], keydown: [], load: [] }, went = [], replaced = [];
  var store = session || {};
  var win = {
    document: doc,
    addEventListener: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    setTimeout: function (fn) { win._timeouts.push(fn); return win._timeouts.length; },
    setInterval: function (fn) { win._ticks.push(fn); return win._ticks.length; },
    _timeouts: [], _ticks: [],
    sessionStorage: { getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } },
    location: { hash: '', pathname: '/e/qa-after', search: '' },
    history: { state: null, replaceState: function (s, t, url) { replaced.push(url); win.location.hash = ''; } },
    RevampSections: { goTo: function (hash) { went.push(hash); return true; } }
  };
  function FakeDate(v) { return arguments.length ? new Date(v) : new Date(clock.now); }
  FakeDate.parse = Date.parse; FakeDate.now = function () { return clock.now; }; FakeDate.UTC = Date.UTC;
  vm.runInNewContext(RUNTIME, { window: win, Date: FakeDate, JSON: JSON, Array: Array, Object: Object, String: String, Number: Number, isFinite: isFinite }, { filename: RUNTIME_FILE });
  var page = {
    win: win, doc: doc, A: win.RevampAfter, clock: clock, went: went, replaced: replaced, store: store,
    q: function (sel) { return doc.querySelector(sel); },
    id: function (id) { return doc.getElementById(id); },
    html: function () { return miniDom.render(doc.documentElement); },
    at: function (isoText) { clock.now = Date.parse(isoText); win._ticks.forEach(function (fn) { fn(); }); },
    click: function (el) {
      var ev = { target: el, button: 0, defaultPrevented: false, stopped: false,
        preventDefault: function () { ev.defaultPrevented = true; }, stopPropagation: function () { ev.stopped = true; }, stopImmediatePropagation: function () { ev.stopped = true; } };
      listeners.click.forEach(function (fn) { fn(ev); });
      return ev;
    },
    bar: function () { return doc.querySelector('[data-rv-after-bar]'); },
    text: function (el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; }
  };
  return page;
}
var T_BEFORE = '2026-12-01T10:00:00+05:30', T_DURING = '2026-12-05T12:00:00+05:30', T_LAST = '2026-12-05T17:59:00+05:30';
var T_AFTER = '2026-12-05T18:01:00+05:30', T_YEAR = '2027-12-05T18:01:00+05:30';

/* ---- before and during: nothing at all ---- */
var NO_JS = miniDom.render(miniDom.wrapDocument(parseDocument(sitePage({ embed: true }))).documentElement);
[['before the event', T_BEFORE], ['during the event', T_DURING], ['a minute before the end', T_LAST]].forEach(function (c) {
  var p = open(sitePage({ embed: true }), c[1]);
  check(c[0] + ': the page is exactly as published', p.html() === NO_JS && !p.bar());
  check(c[0] + ': the registration form may open', p.A.refuse('register', p.id('hero-cta')) === false && p.A.refuse('', null) === false);
});
check('no JavaScript: the page is as published (the stylesheet acts only on marks the runtime sets)',
  CSS.replace(/\/\*[\s\S]*?\*\//g, '').split('}').every(function (rule) {
    var sel = rule.split('{')[0].trim();
    return !sel || sel.charAt(0) === '@' || /data-rv-after-state="ended"|\.rv-after-|^\.rv-after/.test(sel);
  }) && NO_JS.indexOf('rv-after-bar') === -1 && NO_JS.indexOf('data-rv-after-state') === -1 && NO_JS.indexOf('data-rv-after-cta') === -1);

/* ---- one minute after the end, with a gallery ---- */
var p = open(sitePage({ embed: true }), T_AFTER);
check('after: <html> says the event has ended', p.q('html').getAttribute('data-rv-after-state') === 'ended');
['.nav-cta', '#hero-cta', '#hero-btn', '#plain', '#invite', '#foot-cta'].forEach(function (sel) {
  var el = p.q(sel);
  check('after: ' + sel + ' says "See highlights" and leads to the gallery',
    p.text(el) === 'See highlights' && el.getAttribute('data-rv-after-cta') === 'highlights' && el.getAttribute('data-rv-after-go') === '#gallery' &&
    (el.tagName !== 'A' || el.getAttribute('href') === '#gallery') && !el.hasAttribute('hidden'), miniDom.render(el));
});
check('after: a button\'s icon stays beside the new words', p.id('hero-cta').querySelector('svg') !== null && p.id('hero-cta').querySelector('b') !== null);
check('after: a button named for screen readers is renamed too', p.id('hero-btn').getAttribute('aria-label') === 'See highlights');
check('after: the partner button is untouched', miniDom.render(p.id('partner')) === '<a id="partner" href="#register" data-register-cta="" data-rv-form-title="Partner with us" data-rv-form-source="partner-enquiry">Join as partner</a>', miniDom.render(p.id('partner')));
check('after: a nomination request, a form that is not a registration, an award\'s own button and a plain link are untouched',
  p.text(p.id('nominate')) === 'Start a nomination' && !p.id('nominate').hasAttribute('data-rv-after-cta') &&
  p.text(p.id('brochure')) === 'Get the brochure' && p.id('brochure').getAttribute('href') === '#rv-form-brochure' && !p.id('brochure').hasAttribute('data-rv-after-cta') &&
  p.text(p.id('award')) === 'Nominate Now' && !p.id('award').hasAttribute('data-rv-after-cta') &&
  p.id('agenda-link').getAttribute('href') === '#agenda');
check('after: a partner enquiry still opens; the registration form does not', p.A.refuse('register', p.id('partner')) === false && p.A.refuse('brochure', p.id('brochure')) === false && p.A.refuse('register', p.id('award')) === false);
check('after: the countdown and the line marked as urgency are hidden by the stylesheet, free text is not guessed at',
  /html\[data-rv-after-state="ended"\] \[data-rv-countdown\]/.test(CSS) && /html\[data-rv-after-state="ended"\] \[data-rv-urgency\]/.test(CSS) &&
  /display: none !important/.test(CSS) && p.text(p.id('free')) === 'Seats are filling fast (free text)' && !p.id('free').hasAttribute('hidden'));
var bar = p.bar();
check('after: one slim line under the top bar says when it took place, with the way to the highlights',
  !!bar && p.text(bar.querySelector('.rv-after-text')) === 'This event took place on 5 December 2026.' &&
  bar.querySelector('a.rv-after-link').getAttribute('href') === '#gallery' && p.text(bar.querySelector('a.rv-after-link')) === 'See highlights' &&
  p.id('nav').nextElementSibling === bar && count(p.html(), 'data-rv-after-bar') === 1, bar && miniDom.render(bar));
check('after: the line can be dismissed (a button with a name)', !!bar && bar.querySelector('button[data-rv-after-x]').getAttribute('aria-label') === 'Dismiss');
check('after: a registration form drawn in the page gives way to the closed words and the contact link; another form stays',
  p.id('embed').hasAttribute('data-rv-after-closed') && p.text(p.id('embed').querySelector('[data-rv-after-note]')) === 'Registration is closed: this event has ended. Contact the team' &&
  p.id('embed').querySelector('[data-rv-after-note] a').getAttribute('href') === '#contact' && !p.id('embed2').hasAttribute('data-rv-after-closed') &&
  /\[data-rv-after-closed\] > :not\(\[data-rv-after-note\]\)/.test(CSS));
var once = p.html();
p.A.apply(p.doc, new Date(Date.parse(T_AFTER) + 60000));
p.win._ticks.forEach(function (fn) { fn(); });
check('after: applying again changes nothing (no loop with the page\'s own watchers)', p.html() === once);

/* a button that is not a link is taken to the gallery; a link is left to the page's own link handling */
var ev1 = p.click(p.id('hero-btn'));
check('after: a click on a <button> goes to the gallery and never reaches the forms runtime', ev1.defaultPrevented && ev1.stopped && p.went.join() === '#gallery', p.went);
var ev2 = p.click(p.id('hero-cta'));
check('after: a link is a plain link to the gallery (the site\'s own runtime scrolls or changes page)', !ev2.defaultPrevented && !ev2.stopped);
check('after: asked by the forms runtime for such a button, it goes to the gallery instead of opening the form',
  p.A.refuse('register', p.id('hero-cta')) === true && p.went.length === 2 && p.went[1] === '#gallery');

/* a direct link to the form */
p.win.location.hash = '#register';
check('after: a direct link to the form is refused', p.A.refuse('', null) === true);
bar = p.bar();
check('after: ...in plain words, with the contact section\'s link and the highlights',
  !!bar && p.text(bar.querySelector('.rv-after-text')) === 'Registration is closed: this event has ended.' &&
  p.text(bar.querySelectorAll('a.rv-after-link')[0]) === 'Contact the team' && bar.querySelectorAll('a.rv-after-link')[0].getAttribute('href') === '#contact' &&
  p.text(bar.querySelectorAll('a.rv-after-link')[1]) === 'See highlights', bar && miniDom.render(bar));
check('after: ...and the address no longer names the form, so the same link says it again', p.replaced.join() === '/e/qa-after');
var ev3 = p.click(bar.querySelectorAll('a.rv-after-link')[0]);
check('after: the contact link goes to the contact section', ev3.defaultPrevented && p.went[p.went.length - 1] === '#contact');

/* dismissed, for the visit */
var ev4 = p.click(p.bar().querySelector('[data-rv-after-x]'));
check('dismiss: the line goes', ev4.defaultPrevented && !p.bar());
p.at('2026-12-05T18:30:00+05:30');
p.A.apply(p.doc, new Date(Date.parse(T_AFTER)));
check('dismiss: it stays away as the page goes on (the buttons keep their state)', !p.bar() && p.text(p.id('foot-cta')) === 'See highlights');
var again = open(sitePage(), T_AFTER, p.store);
check('dismiss: and on the next page of the same visit', !again.bar() && again.text(again.q('.nav-cta')) === 'See highlights');
var fresh = open(sitePage(), T_AFTER);
check('dismiss: a new visit sees it again', !!fresh.bar());
check('dismiss: after it, a direct link to the form still says registration is closed', again.A.refuse('', null) === true && again.text(again.bar().querySelector('.rv-after-text')) === 'Registration is closed: this event has ended.');
var noStore = open(sitePage(), T_AFTER);
noStore.win.sessionStorage = { getItem: function () { throw new Error('blocked'); }, setItem: function () { throw new Error('blocked'); } };
noStore.click(noStore.bar().querySelector('[data-rv-after-x]'));
noStore.A.apply(noStore.doc, new Date(Date.parse(T_AFTER)));
check('dismiss: with storage blocked it still stays away on this page', !noStore.bar());

/* ---- a year after ---- */
p = open(sitePage(), T_YEAR);
check('a year after: the same state', p.text(p.q('.nav-cta')) === 'See highlights' && p.text(p.bar().querySelector('.rv-after-text')) === 'This event took place on 5 December 2026.');

/* ---- the event ends while the page is open ---- */
p = open(sitePage(), T_LAST);
check('open across the end: untouched a minute before', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now');
p.at(T_AFTER);
check('open across the end: switched a minute after, with no reload', !!p.bar() && p.text(p.q('.nav-cta')) === 'See highlights');

/* ---- without a gallery ---- */
[['no gallery section', ''], ['a gallery with no pictures yet', EMPTY_GALLERY], ['only the previous edition\'s glimpses', PREVIOUS]].forEach(function (c) {
  var g = open(sitePage({ gallery: c[1], embed: true }), T_AFTER);
  check(c[0] + ': the registration buttons are hidden', ['.nav-cta', '#hero-cta', '#hero-btn', '#plain', '#invite', '#foot-cta'].every(function (sel) {
    var el = g.q(sel);
    return el.hasAttribute('hidden') && el.getAttribute('data-rv-after-cta') === 'hidden' && !el.hasAttribute('data-rv-after-go');
  }) && /\[data-rv-after-cta="hidden"\]/.test(CSS));
  check(c[0] + ': their words and addresses are left as published', g.text(g.q('.nav-cta')) === 'Register now' && g.q('.nav-cta').getAttribute('href') === '#register');
  check(c[0] + ': the line has no "See highlights"', !!g.bar() && g.bar().querySelectorAll('a').length === 0 && g.text(g.bar().querySelector('.rv-after-text')) === 'This event took place on 5 December 2026.');
  check(c[0] + ': the partner button is untouched', !g.id('partner').hasAttribute('hidden') && g.text(g.id('partner')) === 'Join as partner');
});
/* photos added to Content › Gallery after the event: the buttons come back, with no publish */
p = open(sitePage({ gallery: EMPTY_GALLERY }), T_AFTER);
var sec = p.id('gallery');
sec.removeAttribute('data-rv-empty');
var fig = p.doc.createElement('figure'); fig.setAttribute('data-rv-item', 'glimpses');
var img = p.doc.createElement('img'); img.setAttribute('src', '/p/new.jpg'); fig.appendChild(img);
sec.querySelector('[data-rv-auto]').appendChild(fig);
p.A.apply(p.doc, new Date(Date.parse(T_AFTER)));
check('photos added after the event: the buttons show again and lead to them',
  !p.q('.nav-cta').hasAttribute('hidden') && p.text(p.q('.nav-cta')) === 'See highlights' && p.q('.nav-cta').getAttribute('href') === '#gallery' && p.bar().querySelectorAll('a').length === 1);
/* a gallery section with no id gets one to go to */
p = open(sitePage({ gallery: '<section data-rv-section="moments"><img src="/p/1.jpg" alt=""></section>' }), T_AFTER);
check('a gallery with no id of its own gets one for the link', p.q('.nav-cta').getAttribute('href') === '#rv-highlights' && p.q('[data-rv-section="moments"]').id === 'rv-highlights');
/* no contact section */
p = open(sitePage({ contact: false, embed: true }), T_AFTER);
p.A.refuse('', null);
check('no contact section: the closed words alone', p.text(p.id('embed').querySelector('[data-rv-after-note]')) === 'Registration is closed: this event has ended.' &&
  p.bar().querySelectorAll('a.rv-after-link').length === 1 && p.text(p.bar().querySelector('a.rv-after-link')) === 'See highlights');
/* no forms block on the page: only the default form is taken to be a registration */
p = open(sitePage({ forms: false }), T_AFTER);
check('no form definitions on the page: the default form\'s buttons switch, a named form is not guessed at',
  p.text(p.q('.nav-cta')) === 'See highlights' && p.text(p.id('hero-cta')) === 'See highlights' && p.text(p.id('brochure')) === 'Get the brochure' && !p.id('brochure').hasAttribute('data-rv-after-cta'));

/* ---- pages that never switch ---- */
var OLD = sitePage({ marker: '', embed: true });
p = open(OLD, T_YEAR);
check('a page without the marker (published before) is untouched a year after, and its form opens',
  p.html() === miniDom.render(miniDom.wrapDocument(parseDocument(OLD)).documentElement) && !p.bar() && p.A.refuse('register', p.id('hero-cta')) === false && p.A.refuse('', null) === false);
p = open(sitePage({ marker: ' data-rv-after="off"' }), T_YEAR);
check('a page whose switch is off is untouched', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now' && p.A.refuse('', null) === false);
p = open(sitePage({ marker: ' data-rv-after="auto"' }), T_YEAR);
check('a page with no end written (no date yet) is untouched', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now');
p = open(sitePage({ marker: ' data-rv-after="auto" data-rv-after-end="2026-12-05" data-rv-after-date="x"' }), T_YEAR);
check('an end that is not a full moment with its zone is no end', !p.bar() && p.A.refuse('', null) === false);
p = open(sitePage({ editing: 'data-rv-editing' }), T_YEAR);
check('the editor\'s canvas is untouched', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now' && p.A.refuse('', null) === false);
p = open(sitePage({ editing: 'data-rv-editor-mode="ai"' }), T_YEAR);
check('the editor\'s live view is untouched', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now');

/* ---- the event's own clock, wherever the visitor is ---- */
var NYPAGE = sitePage({ end: '2027-06-02T21:30:00-04:00', date: '1–2 June 2027' });
p = open(NYPAGE, '2027-06-03T06:59:00+05:30');
check('abroad: a visitor in India at 06:59 the next morning still sees the event on (it ends at 21:30 in New York)', !p.bar() && p.text(p.q('.nav-cta')) === 'Register now');
p = open(NYPAGE, '2027-06-03T07:01:00+05:30');
check('abroad: two minutes later it has ended, and the day shown is the event\'s own, not the visitor\'s',
  !!p.bar() && p.text(p.bar().querySelector('.rv-after-text')) === 'This event took place on 1–2 June 2027.');
check('the page reads the moment the same in any zone the visitor is in',
  ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland', 'UTC'].every(function (tz) {
    var keep = process.env.TZ; process.env.TZ = tz;
    try {
      var A = require(RUNTIME_FILE);
      var h = { getAttribute: function (n) { return { 'data-rv-after': 'auto', 'data-rv-after-end': '2026-12-05T18:00:00+05:30', 'data-rv-after-date': '5 December 2026' }[n] || null; } };
      return A.read(h).endMs === ms('2026-12-05T12:30:00Z') && !A.endedAt(ms('2026-12-05T12:29:00Z'), h) && A.endedAt(ms('2026-12-05T12:31:00Z'), h);
    } finally { if (keep === undefined) delete process.env.TZ; else process.env.TZ = keep; }
  }));

/* =====================================================================================================
   5. the wiring: the forms runtime asks first; the console's one switch
   ===================================================================================================== */
var formsSrc = fs.readFileSync(path.join(ROOT, 'templates/_shared/rv-forms.js'), 'utf8');
check('the forms runtime asks before any form opens (a button, the keyboard, #register in the address)',
  /function openModal\(formId, opener, fallbackDefault, fromHash\) \{\s*if \(afterRefuses\(formId, opener\)\) return false;/.test(formsSrc) && /window\.RevampAfter\.refuse\(/.test(formsSrc));
check('...and leaves a button that now leads to the highlights alone', /cta\.hasAttribute\('data-rv-after-cta'\) \? null : cta/.test(formsSrc) && /t\.hasAttribute\('data-rv-after-cta'\)\) return;/.test(formsSrc));
check('the forms runtime\'s address was bumped for it', require('./forms').FORMS_RUNTIME_V >= 7);
check('both files are ones the server sends', require('./access').isServableFile('templates/_shared/rv-after.js') && require('./access').isServableFile('templates/_shared/rv-after.css'));
var consoleSrc = fs.readFileSync(path.join(ROOT, 'edit-event.html'), 'utf8');
check('the console has one switch for it, beside "Registration open", on by default, in plain words',
  count(consoleSrc, 'id="rg-after"') === 1 && consoleSrc.indexOf('After the event, switch the site by itself') !== -1 && /after: r\.afterEvent !== false/.test(consoleSrc));
check('...saved with the registration settings (the same Save, no new step)',
  /var reg = \{ open: c\.open, afterEvent: c\.after, capacity: cap\.value, target: tgt\.value \};/.test(consoleSrc) && /\['open', 'after', 'capacity', 'target'\]/.test(consoleSrc));
check('no bare "ET" and no "Revamp" in what visitors and the team read',
  Object.keys(require(RUNTIME_FILE).WORDS).every(function (k) { return !/\bET\b|Revamp/.test(require(RUNTIME_FILE).WORDS[k]); }) && !/\bET\b|Revamp/.test(S.ENDED_MESSAGE));

console.log(failures.length ? 'FAILED ' + failures.length + ' of ' + checks + ' checks:\n  - ' + failures.join('\n  - ') : 'site-after: all ' + checks + ' checks passed');
process.exit(failures.length ? 1 : 0);
