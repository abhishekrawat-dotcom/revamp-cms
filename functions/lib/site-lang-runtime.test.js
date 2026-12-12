/* node functions/lib/site-lang-runtime.test.js — a site in more than one language, on the visitor's page:
   templates/_shared/rv-pages.js (a language's addresses: /e/<id>/<code>/<slug>, a preview's ?lang=<code>) and
   templates/_shared/rv-forms.js (the runtime's own sentences in the page's language; Hindi so far).
   The main language's page (no <html data-rv-lang>) is as it always was. No network. Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }

/* ---------- 1. rv-pages.js: addresses ---------- */
var RP = require('../../templates/_shared/rv-pages.js');
var PAGES = [{ slug: 'agenda', title: 'Agenda' }, { slug: 'award-faqs', title: 'FAQs' }, { slug: 'hi', title: 'Hi there' }];
function loc(pathname, search) { return { pathname: pathname, search: search || '' }; }

ok(RP.baseOf('/e/summit/hi', PAGES, 'hi') === '/e/summit/hi', 'the home of a language is its base: /e/<id>/hi');
ok(RP.baseOf('/e/summit/hi/', PAGES, 'hi') === '/e/summit/hi', '… with a slash after it too');
ok(RP.baseOf('/e/summit/hi/agenda', PAGES, 'hi') === '/e/summit/hi', 'a page of a language has the same base');
ok(RP.pageFromPath('/e/summit/hi', PAGES, 'hi') === 'home', '/e/<id>/hi is the home page, never a page called "hi"');
ok(RP.pageFromPath('/e/summit/hi/agenda', PAGES, 'hi') === 'agenda' && RP.pageFromPath('/e/summit/hi/agenda/', PAGES, 'hi') === 'agenda', '/e/<id>/hi/agenda is the agenda');
ok(RP.pageFromPath('/e/summit/hi/nothing', PAGES, 'hi') === 'home', 'a page the site does not have is the home page');
ok(RP.hrefFor('agenda', loc('/e/summit/hi'), PAGES, 'hi') === '/e/summit/hi/agenda', 'a link to a page, from the language\'s home');
ok(RP.hrefFor('award-faqs', loc('/e/summit/hi/agenda'), PAGES, 'hi') === '/e/summit/hi/award-faqs', '… and from another of its pages');
ok(RP.hrefFor('home', loc('/e/summit/hi/agenda'), PAGES, 'hi') === '/e/summit/hi', 'home, from a page of the language, is the language\'s home');
ok(RP.hrefFor('agenda', loc('/e/summit/hi', '?utm_source=x'), PAGES, 'hi') === '/e/summit/hi/agenda', 'a live address carries no query, as before');
/* an event whose id is the code, a language whose code is in the id */
ok(RP.baseOf('/e/hi/hi/agenda', PAGES, 'hi') === '/e/hi/hi' && RP.pageFromPath('/e/hi/hi', PAGES, 'hi') === 'home', 'an event called "hi" in Hindi');
ok(RP.baseOf('/e/summit/ar/agenda', PAGES, 'ar') === '/e/summit/ar' && RP.baseOf('/e/summit/kok', PAGES, 'kok') === '/e/summit/kok', 'two- and three-letter codes');
/* a preview: the language is in the query, and is kept */
ok(RP.hrefFor('agenda', loc('/preview/summit', '?lang=hi'), PAGES, 'hi') === '/preview/summit/agenda?lang=hi', 'a preview keeps ?lang=hi on its pages');
ok(RP.hrefFor('home', loc('/preview/summit/agenda', '?staged=1&lang=hi&lv=4&frame=1'), PAGES, 'hi') === '/preview/summit?staged=1&lang=hi&lv=4', '… beside ?staged=1, and the version of its words (?lv=N); nothing else');
ok(RP.pageFromPath('/preview/summit/agenda', PAGES, 'hi') === 'agenda' && RP.baseOf('/preview/summit/agenda', PAGES, 'hi') === '/preview/summit', 'a preview\'s path is read as before');
/* a code that cannot be one is no language */
ok(RP.baseOf('/e/summit/hi', PAGES, 'H.I') === '/e/summit' && RP.baseOf('/e/summit/hi', PAGES, '') === '/e/summit', 'a mark that is not a code changes nothing');

/* the main language: exactly as before (the same calls with and without the last argument) */
[['/e/summit', ''], ['/e/summit/agenda', ''], ['/e/summit/hi', ''], ['/preview/summit', '?draft=1&lang=hi'], ['/preview/summit/agenda', '?version=3'], ['/s/tok/agenda', ''], ['/somewhere/agenda', '']].forEach(function (c) {
  ['home', 'agenda'].forEach(function (slug) {
    ok(RP.hrefFor(slug, loc(c[0], c[1]), PAGES) === RP.hrefFor(slug, loc(c[0], c[1]), PAGES, ''), 'no language: hrefFor(' + slug + ') from ' + c[0] + c[1]);
  });
});
ok(RP.pageFromPath('/e/summit/hi', PAGES) === 'hi' && RP.baseOf('/e/summit/hi', PAGES) === '/e/summit', 'without the mark, a page called "hi" is still that page');
ok(RP.hrefFor('agenda', loc('/preview/summit', '?draft=1&lang=hi'), PAGES) === '/preview/summit/agenda?draft=1', 'without the mark, a preview does not carry ?lang');
ok(RP.hrefFor('agenda', loc('/e/summit'), PAGES) === '/e/summit/agenda' && RP.hrefFor('home', loc('/e/summit/agenda'), PAGES) === '/e/summit', 'the main language\'s addresses');

/* ---------- 2. rv-pages.js on a page: a small stand-in document ---------- */
function fakePage(pathname, search, lang, current) {
  var attrs = {}, listeners = { doc: {}, win: {} }, pushed = [], events = [];
  if (lang) attrs['data-rv-lang'] = lang;
  if (current) attrs['data-rv-current-page'] = current;
  function link(to) {
    var a = { tagName: 'A', attrs: { 'data-rv-page-link': to } };
    a.getAttribute = function (k) { return has(a.attrs, k) ? a.attrs[k] : null; };
    a.setAttribute = function (k, v) { a.attrs[k] = String(v); };
    a.removeAttribute = function (k) { delete a.attrs[k]; };
    a.closest = function (sel) { return sel === '[data-rv-page-link]' ? a : null; };
    a.nodeType = 1;
    return a;
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  var links = [link('home'), link('agenda'), link('award-faqs')];
  var html = {
    getAttribute: function (k) { return has(attrs, k) ? attrs[k] : null; }, hasAttribute: function (k) { return has(attrs, k); },
    setAttribute: function (k, v) { attrs[k] = String(v); }, removeAttribute: function (k) { delete attrs[k]; }
  };
  var style = null;
  var win = { location: { pathname: pathname, search: search || '', hash: '' }, scrollTo: function () {},
    CustomEvent: function (name, init) { this.type = name; this.detail = init && init.detail; },
    history: { pushState: function (state, t, url) { pushed.push(url); var q = String(url).split('?'); win.location.pathname = q[0].split('#')[0]; win.location.search = q[1] ? '?' + q[1].split('#')[0] : ''; } },
    addEventListener: function (n, f) { listeners.win[n] = f; } };
  var doc = { documentElement: html, title: 'Summit 2027', defaultView: win, head: { appendChild: function (n) { style = n; } },
    querySelector: function (sel) { return sel === 'meta[name="rv-pages"]' ? { getAttribute: function () { return JSON.stringify(PAGES); } } : null; },
    querySelectorAll: function (sel) { return sel === '[data-rv-page-link]' ? links : []; },
    getElementById: function (id) { return id === RP.STYLE_ID ? style : null; },
    createElement: function () { return { setAttribute: function () {} }; },
    addEventListener: function (n, f) { listeners.doc[n] = f; },
    dispatchEvent: function (e) { events.push(e); } };
  win.document = doc;
  return { win: win, doc: doc, links: links, pushed: pushed, events: events, attrs: attrs,
    click: function (a) { var e = { target: a, preventDefault: function () { e.prevented = true; } }; listeners.doc.click(e); return e; },
    pop: function (pathname) { win.location.pathname = pathname; listeners.win.popstate(); } };
}
(function () {
  var p = fakePage('/e/summit/hi', '', 'hi', '');
  RP.init(p.win);
  ok(p.links[0].attrs.href === '/e/summit/hi' && p.links[1].attrs.href === '/e/summit/hi/agenda', 'Hindi, live: the page links are the language\'s addresses', JSON.stringify(p.links.map(function (a) { return a.attrs.href; })));
  ok(p.links[0].attrs['aria-current'] === 'page', '… and the home link is the page shown');
  var e = p.click(p.links[1]);
  ok(e.prevented && p.pushed[0] === '/e/summit/hi/agenda', 'a click changes page in place, to /e/<id>/hi/agenda', p.pushed.join());
  ok(p.attrs['data-rv-current-page'] === 'agenda', '… the agenda shows');
  ok(p.events.length === 1 && p.events[0].type === 'rv:pagechange' && p.events[0].detail.page === 'agenda', '… and the page says so (rv:pagechange), for the language switch');
  ok(p.links[2].attrs.href === '/e/summit/hi/award-faqs' && p.links[0].attrs.href === '/e/summit/hi', '… its links are still the language\'s');
  p.click(p.links[2]);
  ok(p.pushed[1] === '/e/summit/hi/award-faqs', 'from one page of the language to another', p.pushed.join());
  p.pop('/e/summit/hi');
  ok(!('data-rv-current-page' in p.attrs), 'Back to /e/<id>/hi shows the home page (not a page called "hi")');
  p.pop('/e/summit/hi/agenda');
  ok(p.attrs['data-rv-current-page'] === 'agenda', 'Forward to /e/<id>/hi/agenda shows the agenda');
})();
(function () {
  /* a copy the server did not mark with its page: read off the address */
  var p = fakePage('/e/summit/hi/agenda', '', 'hi', '');
  RP.init(p.win);
  ok(p.attrs['data-rv-current-page'] === 'agenda', 'opened at /e/<id>/hi/agenda: the agenda');
  var q = fakePage('/preview/summit', '?lang=hi', 'hi', '');
  RP.init(q.win);
  q.click(q.links[1]);
  ok(q.pushed[0] === '/preview/summit/agenda?lang=hi', 'a preview in Hindi stays in Hindi from page to page', q.pushed.join());
  /* the main language */
  var m = fakePage('/e/summit', '', '', '');
  RP.init(m.win);
  m.click(m.links[1]);
  ok(m.links[0].attrs.href === '/e/summit' && m.pushed[0] === '/e/summit/agenda', 'the main language: addresses as before', m.pushed.join());
  var h = fakePage('/e/summit/hi', '', '', '');
  RP.init(h.win);
  ok(h.attrs['data-rv-current-page'] === 'hi', 'the main language: a page called "hi" opens as that page');
})();

/* ---------- 3. rv-forms.js: its own sentences ---------- */
var FORMS_SRC = fs.readFileSync(path.join(__dirname, '../../templates/_shared/rv-forms.js'), 'utf8');
function loadForms(lang) {
  var win = { RV_FORMS_NO_AUTO: true };
  win.document = { documentElement: { getAttribute: function (k) { return k === 'data-rv-lang' ? lang : null; } } };
  vm.runInContext(FORMS_SRC, vm.createContext({ window: win, console: console }), { filename: 'rv-forms.js' });
  return win.RevampForms;
}
var EN = loadForms(null), HI = loadForms('hi'), FR = loadForms('fr');
ok(EN.lang === '' && HI.lang === 'hi' && FR.lang === 'fr', 'the runtime knows the page\'s language');
var en = EN.messages.en, hi = EN.messages.langs.hi;
var enKeys = Object.keys(en), hiKeys = Object.keys(hi);
ok(enKeys.length >= 80, 'the English table holds every sentence of the runtime', String(enKeys.length));
ok(enKeys.filter(function (k) { return !hi[k]; }).length === 0, 'every English sentence has a Hindi one', enKeys.filter(function (k) { return !hi[k]; }).join());
ok(hiKeys.filter(function (k) { return !(k in en); }).length === 0, 'Hindi has no sentence English does not', hiKeys.filter(function (k) { return !(k in en); }).join());
function parts(s) { return (String(s).match(/\{[A-Za-z]+\}/g) || []).sort().join(); }
ok(enKeys.every(function (k) { return parts(en[k]) === parts(hi[k]); }), 'each Hindi sentence has the same parts ({L}, {n} …)', enKeys.filter(function (k) { return parts(en[k]) !== parts(hi[k]); }).join());
ok(enKeys.every(function (k) { return !/[०-९]/.test(hi[k]); }), 'numbers stay in Western digits');
ok(enKeys.every(function (k) { return (en[k].match(/\d+/g) || []).sort().join() === (hi[k].match(/\d+/g) || []).sort().join(); }), '… and are the same numbers', enKeys.filter(function (k) { return (en[k].match(/\d+/g) || []).sort().join() !== (hi[k].match(/\d+/g) || []).sort().join(); }).join());
ok(enKeys.every(function (k) { return /^\s/.test(en[k]) === /^\s/.test(hi[k]) && /\s$/.test(en[k]) === /\s$/.test(hi[k]); }), '… with the spaces a sentence starts or ends with');
ok(enKeys.filter(function (k) { return k !== 'honeypot' && /[A-Za-z]{4,}/.test(hi[k].replace(/\{[A-Za-z]+\}|name@company\.com|https:\/\/example\.com|PowerPoint|Excel|Word|Preview/g, '')); }).length === 0, 'no English sentence left in the Hindi table',
  enKeys.filter(function (k) { return /[A-Za-z]{4,}/.test(hi[k].replace(/\{[A-Za-z]+\}|name@company\.com|https:\/\/example\.com|PowerPoint|Excel|Word|Preview/g, '')); }).join());

var COMPANY = { id: 'company', type: 'text', label: 'कंपनी', required: true };
var NAME = { id: 'name', type: 'text', label: 'Full name', required: true };
var EMAIL = { id: 'email', type: 'email', label: 'Email', required: true };
var MEAL = { id: 'meal', type: 'radio', label: 'Meal', required: true, options: ['Veg'] };
var PHONE = { id: 'phone', type: 'phone', label: 'Mobile', required: true };
ok(HI.cleanValue(COMPANY, '').error === 'कृपया कंपनी भरें।', 'Hindi: an empty required box', HI.cleanValue(COMPANY, '').error);
ok(HI.cleanValue(NAME, '').error === hi.reqName && HI.cleanValue(EMAIL, 'nope').error === hi.email, 'Hindi: the name, a wrong email');
ok(HI.cleanValue(MEAL, 'Fish').error === hi.notInList.replace('{L}', 'Meal'), 'Hindi: an answer that is not an option');
ok(HI.cleanValue({ id: 'consent', type: 'consent' }, false).error === hi.consentRequired, 'Hindi: the consent');
ok(/^कृपया भारत का सही फ़ोन नंबर लिखें: \+91 के बाद 10 अंक/.test(HI.cleanValue(PHONE, '+91 12345').error), 'Hindi: a wrong Indian number', HI.cleanValue(PHONE, '+91 12345').error);
ok(HI.doneHeading({ counts: true }, { status: 'confirmed', event: { name: 'CIO Summit 2027' } }) === 'CIO Summit 2027 के लिए आपका पंजीकरण हो गया है', 'Hindi: the thank-you\'s heading keeps the event\'s name as written');
ok(HI.doneHeading({ counts: false }, {}) === 'धन्यवाद', 'Hindi: thank you');
/* English, and a language with no table: as it always was */
[EN, FR].forEach(function (R, i) {
  var who = i ? 'a language with no table' : 'the main language';
  ok(R.cleanValue({ id: 'company', type: 'text', label: 'Company', required: true }, '').error === 'Please fill in Company.', who + ': an empty required box');
  ok(R.cleanValue(NAME, '').error === 'Please enter your name.' && R.cleanValue(EMAIL, 'nope').error === 'Please enter a valid email address, like name@company.com.', who + ': the name, a wrong email');
  ok(R.cleanValue(PHONE, '+91 12345').error === 'Please enter a valid phone number for India: 10 digits after +91, starting with 6, 7, 8 or 9.', who + ': a wrong Indian number');
  ok(R.doneHeading({ counts: true }, { status: 'waitlist', event: { name: 'X' } }) === 'You’re on the waitlist for X' && R.doneHeading({ counts: true }, { status: 'pending' }) === 'Registration received' &&
    R.doneHeading({ counts: true }, { status: 'confirmed', event: { name: 'X' } }) === 'You’re registered for X', who + ': the thank-you\'s headings');
});
/* the registration says which language's page it came from, and only there */
ok(/if \(PAGE_LANG\) body\.lang = PAGE_LANG;/.test(FORMS_SRC), 'a registration from a language\'s page carries the language');
/* the runtime's address was bumped for it (functions/lib/forms.js) */
ok(require('./forms').FORMS_RUNTIME_V >= 8, 'the forms runtime\'s address was bumped for the languages');

/* ---------- the forms' own words, laid over a form on a language's page (rv-forms.js localize) ---------- */
ok(/page\.payload = validPayload\(inline\) \? localize\(inline\) : null;/.test(FORMS_SRC) && /page\.payload = localize\(p\);/.test(FORMS_SRC), 'the forms that came with the page and the forms fetched afresh both go through localize()');
ok(/function localize\(p\) \{\s*if \(!PAGE_LANG \|\|/.test(FORMS_SRC), 'on the main language\'s page localize() changes nothing');
ok(/put\(f, 'title'\); put\(f, 'intro'\); put\(f, 'submitLabel'\);/.test(FORMS_SRC) && /put\(fields\[j\], 'label'\); put\(fields\[j\], 'placeholder'\); put\(fields\[j\], 'help'\);/.test(FORMS_SRC) && !/put\([^)]*'options'/.test(FORMS_SRC),
  'the same fields as site-lang.js formWords reads; a list\'s choices are left (a choice is the stored answer)');

/* ---------- the after-event line (rv-after.js) in Hindi on a Hindi page ---------- */
(function () {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'templates', '_shared', 'rv-after.js'), 'utf8');
  function load(lang) {
    var doc = { documentElement: { getAttribute: function (n) { return n === 'data-rv-lang' ? lang : null; } }, readyState: 'loading', addEventListener: function () {} };
    var win = { document: doc }; win.window = win;
    var mod = { exports: {} };
    vm.runInNewContext(src, { window: win, document: doc, module: mod, exports: mod.exports, console: console, setTimeout: setTimeout });
    return (mod.exports && mod.exports.WORDS) || (win.RevampAfter && win.RevampAfter.WORDS) || null;
  }
  var en = load(null), hi = load('hi'), ta = load('ta');
  ok(!!en && en.took === 'This event took place on ' && en.tookEnd === '.', 'rv-after: the main language\'s sentences are as they were');
  ok(!!hi && Object.keys(en).every(function (k) { return typeof hi[k] === 'string' && hi[k] && hi[k] !== en[k]; }), 'rv-after: every sentence has its Hindi on a Hindi page');
  ok(!!ta && Object.keys(en).every(function (k) { return ta[k] === en[k]; }), 'rv-after: a language with no table stays in the main language');
  ok(require('./site-after').RUNTIME_V >= 2, 'rv-after: its address was bumped for it');
})();

if (failures.length) { console.error('site-lang-runtime: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('site-lang-runtime: all ' + checks + ' checks passed');
