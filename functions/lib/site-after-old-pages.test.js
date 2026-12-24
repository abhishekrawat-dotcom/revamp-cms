/* node functions/lib/site-after-old-pages.test.js — every live site switches after its event, whenever it was
   published, and a change to a live site reaches its visitors within about a minute.

   The tester's two points of 24 Dec 2026:
     1. "After the event, switch the site by itself" (lib/site-after.js) only reached a site published from 5 Dec
        2026 on: a page published before had no marker, so it went on saying "Register Now", and the server took
        sign-ups after the event (Brand World Summit 2026: ended 7 Dec, published 21 Oct). Now such a page is given
        the marker, the runtime and its stylesheet as it is served, and POST /api/register refuses for every
        published event whose switch is on — never for one whose switch is off.
     2. A live page was kept by the CDN and by browsers for up to 11 minutes (max-age=60, stale-while-revalidate=600),
        so a site taken offline or published again went on showing the old page. Now 30 + 30 seconds, and the
        console's words say "within about a minute" instead of "at once".

   Parts:
     1. served() on a page published before: the marker, once, as a publish writes it; nothing else changed; the
        switch off, no date, or a date that is not exact leave the page byte for byte; a page cut short (no </head>,
        no forms runtime, no </body>) still gets it; a template site, an import and an award site alike.
     2. the page cache's key: what the served page depends on, so two events with one key get one page.
     3. the page's half on such a page (templates/_shared/rv-after.js, on the repo's small DOM): before the end
        nothing changes; after it, "Register Now" leads to the highlights or is hidden and the line says when it took
        place — in Hindi on a Hindi page; an award site's own button is left to the award's dates.
     4. refusal(): an old site is refused after its event; not before; not with the switch off; an award site's
        nominations and partner enquiries are taken, a request for a ceremony seat is not.
     5. the real router (lib/api.js handleApi) against an in-memory Firestore and bucket: GET /e/<id> of a site
        published on 21 Oct carries the switch and the shorter cache header (the 302 to a section too, and a Hindi
        page); the stored page is never changed; POST /api/register is refused once the event is over, and taken
        with the switch off or before the event.
     6. the words: no "at once" left where a site is published, taken offline, deleted or put back.
   No network, no real project. Exits 1 on any failure. */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + (typeof detail === 'string' ? detail.slice(0, 600) : JSON.stringify(detail).slice(0, 600)) : '')); }
function count(text, needle) { return String(text).split(needle).length - 1; }

delete process.env.K_SERVICE;
delete process.env.ACCESS_CONFIG_DOC;
delete process.env.QA_SHARE_ONLY_QA;
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';

var ROOT = path.resolve(__dirname, '..', '..');
var S = require('./site-after');

/* ---------- an in-memory Firestore (documents by path) and an in-memory bucket ---------- */
var DOCS = {}, OBJECTS = {}, seq = 0, WRITES = [];
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function isIncrement(v) { return !!v && typeof v === 'object' && v.constructor && /Increment/.test(v.constructor.name); }
function isDelete(v) { return !!v && typeof v === 'object' && v.constructor && /Delete/.test(v.constructor.name); }
function isServerTime(v) { return !!v && typeof v === 'object' && v.constructor && /ServerTimestamp/.test(v.constructor.name); }
function segments(key) {
  if (key && typeof key === 'object' && Array.isArray(key.segments)) return key.segments.slice();
  if (key && typeof key === 'object' && typeof key.formattedName === 'string') return key.formattedName.split('.');
  return String(key).split('.');
}
function put(obj, segs, value) {
  var o = obj;
  for (var i = 0; i < segs.length - 1; i++) { if (!o[segs[i]] || typeof o[segs[i]] !== 'object') o[segs[i]] = {}; o = o[segs[i]]; }
  var k = segs[segs.length - 1];
  if (isIncrement(value)) o[k] = (Number(o[k]) || 0) + Number(value.operand);
  else if (isDelete(value)) delete o[k];
  else if (isServerTime(value)) o[k] = new Date().toISOString();
  else if (value && typeof value === 'object' && !Array.isArray(value)) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; Object.keys(value).forEach(function (x) { put(o[k], [x], value[x]); }); }
  else o[k] = clone(value);
}
function apply(p, op, args) {
  WRITES.push(p);
  if (op === 'delete') { delete DOCS[p]; return; }
  if (op === 'update' && !DOCS[p]) throw new Error('NOT_FOUND: ' + p);
  if (op === 'set' && !(args[1] && args[1].merge)) DOCS[p] = {};
  if (!DOCS[p]) DOCS[p] = {};
  if (op === 'update' && args.length > 1 && (typeof args[0] !== 'object' || Array.isArray(args[0].segments) || typeof args[0].formattedName === 'string')) {
    for (var i = 0; i < args.length; i += 2) put(DOCS[p], segments(args[i]), args[i + 1]);
    return;
  }
  var data = args[0] || {};
  Object.keys(data).forEach(function (k) { put(DOCS[p], op === 'update' ? k.split('.') : [k], data[k]); });
}
function snapOf(p) {
  var d = DOCS[p], data = d ? clone(d) : undefined;
  return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return data === undefined ? undefined : clone(data); },
    get: function (f) { var v = data; String(f).split('.').forEach(function (s) { v = v == null ? undefined : v[s]; }); return v; } };
}
function docRef(p) {
  return { id: p.split('/').pop(), path: p,
    collection: function (n) { return colRef(p + '/' + n); },
    get: function () { return Promise.resolve(snapOf(p)); },
    set: function (data, o) { apply(p, 'set', [data, o]); return Promise.resolve(); },
    create: function (data) { apply(p, 'set', [data]); return Promise.resolve(); },
    update: function () { try { apply(p, 'update', [].slice.call(arguments)); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
    delete: function () { apply(p, 'delete'); return Promise.resolve(); } };
}
function colRef(p, qy) {
  qy = qy || { filters: [], lim: 0, order: null };
  function next(change) { return colRef(p, Object.assign({}, qy, change)); }
  function rows() {
    var list = Object.keys(DOCS).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).sort()
      .filter(function (k) { return qy.filters.every(function (w) { return w[1] === '==' && DOCS[k][w[0]] === w[2]; }); })
      .map(function (k) { return snapOf(k); });
    if (qy.lim) list = list.slice(0, qy.lim);
    return list;
  }
  return { path: p,
    doc: function (id) { return docRef(p + '/' + (id || ('auto' + String(++seq).padStart(12, '0')))); },
    add: function (data) { var r = docRef(p + '/auto' + String(++seq).padStart(12, '0')); apply(r.path, 'set', [data]); return Promise.resolve(r); },
    where: function (f, op, v) { return next({ filters: qy.filters.concat([[f, op, v]]) }); },
    select: function () { return next({}); },
    orderBy: function () { return next({}); },
    startAfter: function () { return next({}); },
    limit: function (n) { return next({ lim: n }); },
    count: function () { return { get: function () { var n = rows().length; return Promise.resolve({ data: function () { return { count: n }; } }); } }; },
    get: function () { var list = rows(); return Promise.resolve({ docs: list, size: list.length, empty: !list.length }); } };
}
function txOf(queued) {
  var tx = {
    get: function (x) { return x.get(); },
    set: function (ref, data, o) { queued.push([ref.path, 'set', [data, o]]); return tx; },
    update: function (ref) { queued.push([ref.path, 'update', [].slice.call(arguments, 1)]); return tx; },
    create: function (ref, data) { queued.push([ref.path, 'set', [data]]); return tx; },
    delete: function (ref) { queued.push([ref.path, 'delete', []]); return tx; }
  };
  return tx;
}
function gone(name) { var e = new Error('No such object: ' + name); e.code = 404; return e; }
var SAVED = [];
function fileOf(name) {
  return { name: name, get metadata() { return OBJECTS[name] ? OBJECTS[name].metadata : {}; },
    save: function (buf, opts) { SAVED.push(name); OBJECTS[name] = { buffer: Buffer.from(buf), metadata: (opts && opts.metadata) || {} }; return Promise.resolve(); },
    getMetadata: function () { return OBJECTS[name] ? Promise.resolve([clone(OBJECTS[name].metadata)]) : Promise.reject(gone(name)); },
    download: function () { return OBJECTS[name] ? Promise.resolve([Buffer.from(OBJECTS[name].buffer)]) : Promise.reject(gone(name)); },
    delete: function () { if (!OBJECTS[name]) return Promise.reject(gone(name)); delete OBJECTS[name]; return Promise.resolve(); },
    exists: function () { return Promise.resolve([!!OBJECTS[name]]); },
    makePublic: function () { return Promise.resolve(); },
    copy: function (dest) { if (!OBJECTS[name]) return Promise.reject(gone(name)); OBJECTS[dest.name] = { buffer: Buffer.from(OBJECTS[name].buffer), metadata: {} }; return Promise.resolve([dest]); } };
}
var FB = {
  db: {
    collection: function (n) { return colRef(n); },
    getAll: function () { var a = [].slice.call(arguments).filter(function (r) { return r && r.path; }); return Promise.resolve(a.map(function (r) { return snapOf(r.path); })); },
    runTransaction: function (fn) {
      var queued = [];
      return Promise.resolve().then(function () { return fn(txOf(queued)); }).then(function (out) { queued.forEach(function (w) { apply(w[0], w[1], w[2]); }); return out; });
    },
    batch: function () {
      var queued = [], tx = txOf(queued);
      tx.commit = function () { queued.forEach(function (w) { apply(w[0], w[1], w[2]); }); return Promise.resolve(); };
      return tx;
    }
  },
  bucket: {
    name: 'test-bucket',
    file: fileOf,
    getFiles: function (opts) {
      var names = Object.keys(OBJECTS).filter(function (n) { return n.indexOf((opts && opts.prefix) || '') === 0; }).sort();
      return Promise.resolve([names.map(fileOf), null]);
    }
  },
  auth: { verifyIdToken: function () { return Promise.reject(new Error('no sign-in in this test')); } }
};
var FIREBASE = require.resolve('./firebase');
require.cache[FIREBASE] = { id: FIREBASE, filename: FIREBASE, loaded: true, children: [], paths: [], exports: { getFirebase: function () { return FB; } } };
var etEvents = require('./et-events');
etEvents.listIpEvents = function () { return Promise.resolve([]); };
etEvents.listAwards = function () { return Promise.resolve([]); };
global.fetch = function () { return Promise.resolve({ ok: false, status: 404, text: function () { return Promise.resolve(''); }, json: function () { return Promise.resolve({}); }, arrayBuffer: function () { return Promise.resolve(new ArrayBuffer(0)); } }); };

var api = require('./api');
var H = api._testHooks;

/* one request through the router */
var ipN = 0;
function call(method, url, body) {
  return new Promise(function (resolve) {
    var h = { host: 'sites.example', 'x-forwarded-for': '10.9.' + Math.floor(++ipN / 250) + '.' + (ipN % 250) };
    var raw = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    if (body !== undefined) h['content-type'] = 'application/json';
    var req = { method: method, url: url, headers: h, socket: { remoteAddress: '127.0.0.1' }, rawBody: raw };
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, hh) { res.statusCode = s; Object.keys(hh || {}).forEach(function (k) { res.headers[k.toLowerCase()] = hh[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) {
        var buf = b == null ? Buffer.alloc(0) : Buffer.isBuffer(b) ? b : Buffer.from(String(b)), j = null;
        try { j = JSON.parse(buf.toString('utf8')); } catch (e) { /* not JSON */ }
        resolve({ status: res.statusCode, json: j, text: buf.toString('utf8'), headers: res.headers });
      } };
    api.handleApi(req, res);
  });
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

/* =====================================================================================================
   the pages: as they were stored by a publish before 5 Dec 2026 (publishTransform without the switch)
   ===================================================================================================== */
var ENDED = { name: 'QA Brand Summit 2026', start: '2026-12-06T09:30', end: '2026-12-07T18:00' };   // over, for good
var LATER = { name: 'QA Summit 2099', start: '2099-03-10T09:30', end: '2099-03-11T18:00' };         // still to come
var OFF = Object.assign({}, ENDED, { settings: { registration: { afterEvent: false } } });
var BANNER = fs.readFileSync(path.join(ROOT, 'templates/tech500/sections/banner/index.html'), 'utf8');
var CONTACT = fs.readFileSync(path.join(ROOT, 'templates/tech500/sections/contact-us/index.html'), 'utf8');
var GALLERY = '<section id="glimpses" data-rv-section="glimpses"><h2>Glimpses</h2><div data-rv-auto="glimpses"><figure data-rv-item="glimpses"><img src="/p/1.jpg" alt=""></figure></div></section>';
var AGENDA = '<section id="agenda" data-rv-section="agenda"><h2>Agenda</h2><p>09:30 Welcome</p></section>';
/* a template site (tech500's own banner and contact sections) */
function templateSource(id) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>QA Brand Summit 2026</title>' +
    '<link rel="stylesheet" href="/templates/tech500/theme.css"></head><body data-rv-event-id="' + id + '">' +
    '<header data-rv-section="nav" data-rv-etnav><a href="#register" data-register-cta class="nav-cta">Register Now</a></header>' +
    BANNER + AGENDA + GALLERY + CONTACT + '</body></html>';
}
/* an imported (Lovable) site: its own <html> attributes, a module bundle, buttons of its own */
function importSource(id) {
  return '<!doctype html><html lang="en" class="scroll-smooth" style="--radius:12px"><head><meta charset="UTF-8"><title>QA Import</title>' +
    '<script type="module" crossorigin src="https://storage.googleapis.com/test-bucket/events/' + id + '/import/assets/index-Bx1.js"></script></head>' +
    '<body data-rv-event-id="' + id + '"><div id="root"><nav class="fixed top-0"><a href="#register" data-register-cta>Register</a></nav>' +
    '<section id="hero"><h1>QA Import</h1><a href="#register" data-register-cta class="btn">Book your seat</a></section></div></body></html>';
}
/* an award site: its own lifecycle button, a nomination request, a ceremony seat */
function awardSource(id) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>QA Awards 2026</title></head><body data-rv-event-id="' + id + '">' +
    '<header data-rv-section="nav"><a id="award" href="#register" data-rv-award-cta data-register-cta data-ceremony="2026-12-07" data-nominations-open="2026-10-01" data-nominations-close="2026-11-20" data-winners-href="#winners">Nominate Now</a></header>' +
    '<section id="hero" data-rv-section="hero"><h1>QA Awards 2026</h1>' +
    '<a id="invite" href="#register" data-register-cta data-rv-form-source="ceremony-invitation">Request an invitation</a>' +
    '<a id="nominate" href="#register" data-register-cta data-rv-form-source="nomination-enquiry">Start a nomination</a></section>' +
    '<section id="winners" data-rv-section="winners"><h2>Winners</h2></section></body></html>';
}
function oldPage(source, id, event) {
  return H.publishTransform(source, { eventId: id, event: event, mode: 'live', templateId: 'gen-' + id, publicBase: 'https://sites.example' });
}
function htmlTag(page) { return /<html\b[^>]*>/i.exec(page)[0]; }
function afterAttrsOf(page) { return (htmlTag(page).match(/\sdata-rv-after(?:-end|-date)?="[^"]*"/g) || []).join(''); }
/* the page with what served() adds taken out again: the page as it was stored */
function withoutAfter(page) {
  return page.replace(/\sdata-rv-after(?:-end|-date)?="[^"]*"/g, '').split(S.STYLE_TAG).join('').split(S.SCRIPT_TAG + '\n').join('');
}

/* =====================================================================================================
   1. served() on a page published before the switch existed
   ===================================================================================================== */
var tpl = oldPage(templateSource('qa-old-tpl'), 'qa-old-tpl', ENDED);
check('the stored page of a site published before 5 Dec 2026 has no marker (the starting point)', !/data-rv-after/.test(tpl) && tpl.indexOf('rv-after.') === -1);
var tplServed = S.served(tpl, ENDED);
var want = afterAttrsOf(H.publishTransform(templateSource('qa-old-tpl'), { eventId: 'qa-old-tpl', event: ENDED, mode: 'live', templateId: 'gen-qa-old-tpl', publicBase: 'https://sites.example', after: true }));
check('1.1 a template site: given the marker, the end and the day exactly as a publish writes them today',
  afterAttrsOf(tplServed) === want && want === ' data-rv-after="auto" data-rv-after-end="2026-12-07T18:00:00+05:30" data-rv-after-date="6–7 December 2026"', [afterAttrsOf(tplServed), want]);
check('1.2 ...the stylesheet once, in <head>; the runtime once, just before the forms runtime (which asks it before a form opens)',
  count(tplServed, S.STYLE_TAG) === 1 && tplServed.indexOf(S.STYLE_TAG) < tplServed.indexOf('</head>') &&
  count(tplServed, S.SCRIPT_TAG) === 1 && tplServed.indexOf(S.SCRIPT_TAG) < tplServed.indexOf('/templates/_shared/rv-forms.js') &&
  tplServed.indexOf(S.SCRIPT_TAG + '\n<script src="/templates/_shared/rv-forms.js') !== -1);
check('1.3 ...and nothing else of the page changed', withoutAfter(tplServed) === tpl);
check('1.4 served again (a cached copy, a language page made from it): the same page, nothing doubled', S.served(tplServed, ENDED) === tplServed);
check('1.5 the switch turned off: the page comes back byte for byte (it never switches)', S.served(tpl, OFF) === tpl);
check('1.6 no date yet, or a date that is not exact ("March 2027"): nothing to switch, byte for byte',
  S.served(tpl, { name: 'x' }) === tpl && S.served(tpl, Object.assign({}, ENDED, { dateMode: 'month' })) === tpl);
check('1.7 an event still to come gets the marker too (it switches on its own day, with no publish)',
  afterAttrsOf(S.served(tpl, LATER)) === ' data-rv-after="auto" data-rv-after-end="2099-03-11T18:00:00+05:30" data-rv-after-date="10–11 March 2099"');
var moved = S.served(tplServed, Object.assign({}, ENDED, { start: '2026-12-13T09:30', end: '2026-12-14T18:00' }));
check('1.8 the event moved after the page was first served: the new end, once', count(moved, 'data-rv-after-end=') === 1 && moved.indexOf('data-rv-after-end="2026-12-14T18:00:00+05:30"') !== -1);
var bare = '<html><body><a href="#register" data-register-cta>Register</a></body></html>';
var bareServed = S.served(bare, ENDED);
check('1.9 a page cut short (a bare <html>, no </head>, no forms runtime): the marker, the stylesheet after <html>, the runtime before </body>',
  bareServed.indexOf('<html data-rv-after="auto" data-rv-after-end="2026-12-07T18:00:00+05:30" data-rv-after-date="6–7 December 2026">' + S.STYLE_TAG) === 0 &&
  bareServed.indexOf(S.SCRIPT_TAG + '\n</body>') !== -1, bareServed);
check('1.10 no </body> either: the runtime at the end; no <html> at all: left as it is',
  S.served('<html><p>x</p>', ENDED).slice(-(S.SCRIPT_TAG.length + 1)) === S.SCRIPT_TAG + '\n' && S.served('<p>x</p>', ENDED) === '<p>x</p>');
var imp = H.ensureFormsRuntime(importSource('qa-old-imp'));
var impServed = S.served(imp, ENDED);
check('1.11 an imported (Lovable) site: its own <html> attributes kept, the marker added after them, its bundle untouched',
  htmlTag(impServed) === '<html lang="en" class="scroll-smooth" style="--radius:12px" data-rv-after="auto" data-rv-after-end="2026-12-07T18:00:00+05:30" data-rv-after-date="6–7 December 2026">' &&
  withoutAfter(impServed) === imp && impServed.indexOf(S.SCRIPT_TAG) < impServed.indexOf('rv-forms.js'), htmlTag(impServed));
var award = oldPage(awardSource('qa-old-award'), 'qa-old-award', ENDED);
var awardServed = S.served(award, ENDED);
check('1.12 an award site: the marker added, its own lifecycle runtime kept as it was',
  afterAttrsOf(awardServed) !== '' && count(awardServed, 'rv-award-cta.js') === count(award, 'rv-award-cta.js') && count(award, 'rv-award-cta.js') === 1 && withoutAfter(awardServed) === award);
var unmarkedOff = S.served(award, Object.assign({}, ENDED, { settings: { registration: { afterEvent: false } } }));
check('1.13 a page a publish marked "off" stays off; an unmarked one with the switch off stays unmarked',
  S.served(H.publishTransform(award, { eventId: 'qa-old-award', event: OFF, mode: 'live', templateId: 'gen-x', after: true }), OFF).indexOf('data-rv-after="off"') !== -1 && unmarkedOff === award);

/* =====================================================================================================
   2. the page cache's key: what the served page depends on
   ===================================================================================================== */
var variants = [ENDED, LATER, OFF, { name: 'none' }, Object.assign({}, ENDED, { start: '2026-12-05T09:30' }), Object.assign({}, ENDED, { end: '2026-12-07T21:00' }),
  Object.assign({}, ENDED, { name: 'Another name' }), Object.assign({}, ENDED, { dateMode: 'month' }), Object.assign({}, ENDED, { venue: 'Mumbai' })];
var sameKeySamePage = true, diffKeyDiffPage = true;
variants.forEach(function (a) {
  variants.forEach(function (b) {
    var same = S.cacheKey(a) === S.cacheKey(b), pa = S.served(tpl, a), pb = S.served(tpl, b);
    if (same && pa !== pb) sameKeySamePage = false;
    if (!same && pa === pb && JSON.stringify(S.htmlAttrs(a)) !== JSON.stringify(S.htmlAttrs(b)) && S.enabled(a) && S.enabled(b) && S.endOf(a) && S.endOf(b)) diffKeyDiffPage = false;
  });
});
check('2.1 two events with one cache key are served the same page (an old page and a marked one alike)', sameKeySamePage);
check('2.2 an event whose marker changes has another key', diffKeyDiffPage && S.cacheKey(ENDED) !== S.cacheKey(Object.assign({}, ENDED, { start: '2026-12-05T09:30' })));
var apiSrc = fs.readFileSync(path.join(__dirname, 'api.js'), 'utf8'), langSrc = fs.readFileSync(path.join(__dirname, 'api-lang.js'), 'utf8');
check('2.3 /e/<id> and a language\'s page key their copies on it', count(apiSrc, 'siteAfter.cacheKey(data)') === 1 && count(langSrc, 'H.siteAfter.cacheKey(data)') === 1);
check('2.4 every live page goes through served(): one published with versions, one published before them, and a language\'s page (made from the main page as served)',
  /page = siteAfter\.served\(page, data\);/.test(apiSrc) && /withHeroVideo\(fb, siteAfter\.served\(made, data\), data\)/.test(apiSrc) && /H\.livePageAsServed\(fb, eventId, data, r\[0\], \{\}\)/.test(langSrc));

/* =====================================================================================================
   3. the page's half on such a page (rv-after.js, as a browser runs it)
   ===================================================================================================== */
var { parseDocument } = require('htmlparser2');
var miniDom = require('./mini-dom');
var RUNTIME_FILE = path.join(ROOT, 'templates/_shared/rv-after.js');
var RUNTIME = fs.readFileSync(RUNTIME_FILE, 'utf8');
function open(html, nowIso) {
  var doc = miniDom.wrapDocument(parseDocument(html));
  doc.readyState = 'complete';
  doc.getElementById = function (id) { return id ? doc.querySelector('[id="' + String(id).replace(/"/g, '\\"') + '"]') : null; };
  doc.addEventListener = function () {};
  var now = Date.parse(nowIso), store = {};
  var win = { document: doc, addEventListener: function () {}, setTimeout: function () { return 1; }, setInterval: function () { return 1; },
    sessionStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = String(v); } },
    location: { hash: '', pathname: '/e/x', search: '' }, history: { state: null, replaceState: function () {} } };
  function FakeDate(v) { return arguments.length ? new Date(v) : new Date(now); }
  FakeDate.parse = Date.parse; FakeDate.now = function () { return now; }; FakeDate.UTC = Date.UTC;
  /* the page's own language mark is read when the file starts, as a browser does (document is the page's) */
  vm.runInNewContext(RUNTIME, { window: win, document: doc, Date: FakeDate, JSON: JSON, Array: Array, Object: Object, String: String, Number: Number, isFinite: isFinite }, { filename: RUNTIME_FILE });
  return { doc: doc, A: win.RevampAfter, q: function (s) { return doc.querySelector(s); }, text: function (el) { return el ? String(el.textContent).replace(/\s+/g, ' ').trim() : null; },
    bar: function () { return doc.querySelector('[data-rv-after-bar]'); } };
}
var before = open(tplServed, '2026-12-06T12:00:00+05:30');
check('3.1 an old template site during its event: nothing changes ("Register Now" as published, no line)', !before.bar() && before.text(before.q('.book-btn')) === 'Register Now');
var after = open(tplServed, '2026-12-24T12:00:00+05:30');
var bannerBtn = after.q('#banner a[href="#glimpses"], #banner a[data-rv-after-cta]');
check('3.2 ...after it: the banner\'s "Register Now" says "See highlights" and leads to the glimpses; the line says when it took place',
  !!bannerBtn && after.text(bannerBtn) === 'See highlights' && bannerBtn.getAttribute('href') === '#glimpses' && !!after.bar() &&
  after.text(after.bar().querySelector('.rv-after-text')) === 'This event took place on 6–7 December 2026.', after.bar() ? after.text(after.bar()) : 'no line');
check('3.3 ..."Join as Partner" (not a registration) is left as it is', after.text(after.q('a[href="#contact-us"].book-btn')) === 'Join as Partner');
var plain = open(tpl, '2026-12-24T12:00:00+05:30');
check('3.4 the same page as stored, without what served() adds: untouched (that was the bug)', !plain.bar() && plain.text(plain.q('.book-btn')) === 'Register Now');
var off = open(S.served(tpl, OFF), '2026-12-24T12:00:00+05:30');
check('3.5 with the switch off: untouched after the event', !off.bar() && off.text(off.q('.book-btn')) === 'Register Now');
var aw = open(awardServed, '2026-12-24T12:00:00+05:30');
check('3.6 an award site: its own button is left to the award\'s dates; a ceremony seat is closed; a nomination request is left alone',
  aw.text(aw.q('#award')) === 'Nominate Now' && !aw.q('#award').getAttribute('data-rv-after-cta') && aw.q('#invite').getAttribute('data-rv-after-cta') === 'hidden' &&
  !aw.q('#nominate').getAttribute('data-rv-after-cta') && aw.A.refuse('', aw.q('#award')) === false);
var hindi = S.served(tpl, ENDED).replace(/<html\b/, '<html data-rv-lang="hi"');
var hp = open(hindi, '2026-12-24T12:00:00+05:30');
check('3.7 a Hindi page made from it: the line in Hindi, the date as the event has it', !!hp.bar() && hp.text(hp.bar().querySelector('.rv-after-text')) === 'यह आयोजन इस तारीख़ को हुआ: 6–7 December 2026।',
  hp.bar() ? hp.text(hp.bar()) : 'no line');
var im = open(impServed, '2026-12-24T12:00:00+05:30');
check('3.8 an imported site: its Register buttons are hidden (no gallery to lead to), the line shown under its fixed top bar or at the top',
  im.q('#hero a.btn').getAttribute('data-rv-after-cta') === 'hidden' && !!im.bar(), im.q('#hero a.btn').getAttribute('data-rv-after-cta'));

/* =====================================================================================================
   4. the server's refusal, whenever the site was published
   ===================================================================================================== */
var NOW = Date.parse('2026-12-24T12:00:00+05:30'), DURING = Date.parse('2026-12-06T12:00:00+05:30');
var OLD_LIVE = Object.assign({}, ENDED, { published: true, publishedAt: '2026-10-21T10:00:00.000Z', publishedVersion: 2 });   // no publishedAfter
check('4.1 an old site after its event: a registration is refused, in plain words', S.refusal(OLD_LIVE, { counts: true }, NOW) === 'Registration is closed: this event has ended.');
check('4.2 ...a new one alike', S.refusal(Object.assign({ publishedAfter: true }, OLD_LIVE), { counts: true }, NOW) === S.ENDED_MESSAGE);
check('4.3 during the event it is taken', S.refusal(OLD_LIVE, { counts: true }, DURING) === '');
check('4.4 the switch turned off: taken after the event', S.refusal(Object.assign({}, OLD_LIVE, { settings: { registration: { afterEvent: false } } }), { counts: true }, NOW) === '');
check('4.5 no exact date: never refused', S.refusal(Object.assign({}, OLD_LIVE, { dateMode: 'month' }), { counts: true }, NOW) === '' && S.refusal({ published: true }, { counts: true }, NOW) === '');
check('4.6 an award site: a nomination request and a partner enquiry are taken, a ceremony seat is refused, an interest form is taken',
  S.refusal(OLD_LIVE, { counts: true, enquiry: 'nominate' }, NOW) === '' && S.refusal(OLD_LIVE, { counts: true, enquiry: 'partner' }, NOW) === '' &&
  S.refusal(OLD_LIVE, { counts: false, enquiry: 'ceremony' }, NOW) === S.ENDED_MESSAGE && S.refusal(OLD_LIVE, { counts: false }, NOW) === '');
check('4.7 a draft that was never published is not this check\'s (POST /api/register turns it away before)', S.refusal(Object.assign({}, ENDED), { counts: true }, NOW) === '');

/* =====================================================================================================
   5. through the real router
   ===================================================================================================== */
var T0 = '2026-10-01T00:00:00.000Z';
function seed(id, event, page, extra) {
  DOCS['events/' + id] = Object.assign({ createdAt: T0, updatedAt: T0, status: 'live', published: true, publishedVersion: 2, publishedAt: '2026-10-21T10:00:00.000Z',
    publishedPath: '/e/' + id, portal: 'cio', counters: { audienceV: 2 }, site: { version: 2, templateId: 'gen-' + id } }, clone(event), extra || {});
  DOCS['events/' + id + '/forms/register'] = { name: 'Register', title: 'Register', purpose: 'registration', fields: [{ id: 'email', type: 'email', label: 'Official email', required: true }],
    submitLabel: 'Register', successMessage: 'Thank you.', countsAsRegistration: true, needsApproval: false, open: true, duplicates: 'reject', order: 1, template: 'blank', rev: 1, createdAt: T0, updatedAt: T0 };
  OBJECTS['events/' + id + '/published/index.html'] = { buffer: Buffer.from(page), metadata: { contentType: 'text/html; charset=utf-8' } };
}
function register(id, extra) {
  return call('POST', '/api/register', Object.assign({ eventId: id, formId: 'register', answers: { email: 'asha.' + (++seq) + '@example.com' }, consent: true, website: '' }, extra || {}));
}
var CC = 'public, max-age=30, stale-while-revalidate=30';

(async function () {
  seed('qa-old-bws', ENDED, oldPage(templateSource('qa-old-bws'), 'qa-old-bws', ENDED));
  seed('qa-old-off', OFF, oldPage(templateSource('qa-old-off'), 'qa-old-off', OFF));
  seed('qa-old-later', LATER, oldPage(templateSource('qa-old-later'), 'qa-old-later', LATER));
  seed('qa-old-award', ENDED, oldPage(awardSource('qa-old-award'), 'qa-old-award', ENDED));
  /* a page published before versions were kept: the editor's own output, transformed as it is served */
  seed('qa-old-prever', ENDED, templateSource('qa-old-prever'), { publishedVersion: null, site: { templateId: 'gen-qa-old-prever' } });
  /* a site with a live Hindi page */
  seed('qa-old-hindi', ENDED, oldPage(templateSource('qa-old-hindi'), 'qa-old-hindi', ENDED), { siteLanguages: { hi: { published: true, publishedVersion: 1, name: 'Hindi' } } });
  OBJECTS['events/qa-old-hindi/published/lang/hi.json'] = { buffer: Buffer.from(JSON.stringify({ version: 1, units: {} })), metadata: {} };
  var stored = OBJECTS['events/qa-old-bws/published/index.html'].buffer.toString('utf8');
  var storedDoc = JSON.stringify(DOCS['events/qa-old-bws']);

  var r = await call('GET', '/e/qa-old-bws');
  check('5.1 GET /e/<id> of a site published on 21 Oct, its event over: 200, the marker on <html>',
    r.status === 200 && afterAttrsOf(r.text) === ' data-rv-after="auto" data-rv-after-end="2026-12-07T18:00:00+05:30" data-rv-after-date="6–7 December 2026"', r.status + ' ' + (r.status === 200 ? htmlTag(r.text) : r.text.slice(0, 300)));
  /* (as delivered: lib/delivery.js puts a small stylesheet into the page and names a script by its contents) */
  check('5.2 ...the runtime once, before the forms runtime, and its stylesheet once', count(r.text, '/templates/_shared/rv-after.js') === 1 && count(r.text, '/templates/_shared/rv-after.css') === 1 &&
    r.text.indexOf('rv-after.js') < r.text.indexOf('rv-forms.js'), (r.text.match(/<[^>]*rv-after\.(?:js|css)[^>]*>/g) || []).join(' ') + ' / forms at ' + r.text.indexOf('rv-forms.js'));
  check('5.3 ...kept by the CDN and browsers for 30 seconds, then up to 30 more while a fresh copy is fetched', r.headers['cache-control'] === CC, r.headers['cache-control']);
  var r2 = await call('GET', '/e/qa-old-bws');
  check('5.4 the second visit (this server\'s copy): the same page, the same header', r2.status === 200 && r2.text === r.text && r2.headers['cache-control'] === CC);
  await wait(50);
  check('5.5 the stored page is never changed by serving it', OBJECTS['events/qa-old-bws/published/index.html'].buffer.toString('utf8') === stored && SAVED.indexOf('events/qa-old-bws/published/index.html') === -1);
  var docNow = clone(DOCS['events/qa-old-bws']); delete docNow.shareCard;
  var docThen = JSON.parse(storedDoc); delete docThen.shareCard;
  check('5.6 ...nor is the event (no publishedAfter is written to make it switch)', JSON.stringify(docNow) === JSON.stringify(docThen) && DOCS['events/qa-old-bws'].publishedAfter === undefined);
  var a = await call('GET', '/e/qa-old-bws/agenda');
  check('5.7 /e/<id>/agenda on a one-page site: the 302 to its agenda, with the same short header', a.status === 302 && a.headers.location === '/e/qa-old-bws#agenda' && a.headers['cache-control'] === CC,
    a.status + ' ' + JSON.stringify(a.headers));
  var o = await call('GET', '/e/qa-old-off');
  check('5.8 the switch turned off: no marker, no runtime (the page as it was published, on its way out)', o.status === 200 && !/data-rv-after/.test(htmlTag(o.text)) && o.text.indexOf('rv-after.') === -1);
  var l = await call('GET', '/e/qa-old-later');
  check('5.9 an event still to come: the marker with its own end, so it switches on the day', l.status === 200 && htmlTag(l.text).indexOf('data-rv-after-end="2099-03-11T18:00:00+05:30"') !== -1);
  var aw5 = await call('GET', '/e/qa-old-award');
  check('5.10 an award site: the marker, its lifecycle runtime still there', aw5.status === 200 && afterAttrsOf(aw5.text) !== '' && count(aw5.text, 'rv-award-cta.js') === 1);
  var pv = await call('GET', '/e/qa-old-prever');
  check('5.11 a site published before versions were kept: the marker too', pv.status === 200 && afterAttrsOf(pv.text) !== '' && count(pv.text, 'rv-after.js') === 1, pv.status + ' ' + pv.text.slice(0, 200));
  var hi = await call('GET', '/e/qa-old-hindi/hi');
  var hiTag = hi.status === 200 ? htmlTag(hi.text) : '';
  check('5.12 its Hindi page (a site in more than one language): the marker and the Hindi mark on one <html>, the runtime once',
    hi.status === 200 && afterAttrsOf(hi.text) !== '' && /\sdata-rv-lang="hi"/.test(hiTag) && count(hi.text, 'rv-after.js') === 1 && hi.headers['cache-control'] === CC, hi.status + ' ' + hiTag);

  var reg = await register('qa-old-bws');
  check('5.13 POST /api/register on that site after its event: refused (403, "ended"), in plain words',
    reg.status === 403 && reg.json && reg.json.code === 'ended' && reg.json.error === S.ENDED_MESSAGE, reg.status + ' ' + reg.text);
  check('5.14 ...and nothing stored', !Object.keys(DOCS).some(function (k) { return k.indexOf('events/qa-old-bws/registrations/') === 0; }));
  var partner = await register('qa-old-bws', { source: 'partner-enquiry' });
  check('5.15 a partner enquiry on it is still taken', partner.status === 200 && partner.json && partner.json.ok === true, partner.status + ' ' + partner.text);
  var offReg = await register('qa-old-off');
  check('5.16 the switch turned off: the registration is taken', offReg.status === 200 && offReg.json && offReg.json.ok === true, offReg.status + ' ' + offReg.text);
  var laterReg = await register('qa-old-later');
  check('5.17 an event still to come: taken', laterReg.status === 200 && laterReg.json && laterReg.json.ok === true, laterReg.status + ' ' + laterReg.text);
  var nom = await register('qa-old-award', { source: 'nomination-enquiry' });
  var seat = await register('qa-old-award', { source: 'ceremony-invitation' });
  check('5.18 an award site after the ceremony: a nomination request taken, a ceremony seat refused',
    nom.status === 200 && seat.status === 403 && seat.json && seat.json.code === 'ended', nom.status + ' / ' + seat.status + ' ' + seat.text);
  DOCS['events/qa-old-bws'].published = false;
  H.forgetCachedPage('qa-old-bws');
  var down = await call('GET', '/e/qa-old-bws');
  check('5.19 taken offline: "not available" at once from this server, never kept by the CDN (no-store)', down.status === 404 && down.headers['cache-control'] === 'no-store');

  /* =====================================================================================================
     6. the header and the words
     ===================================================================================================== */
  var m = /var LIVE_PAGE_CACHE_CONTROL = '([^']*)';/.exec(apiSrc);
  var parts = m ? /max-age=(\d+), stale-while-revalidate=(\d+)/.exec(m[1]) : null;
  check('6.1 the live page header: at most about a minute in all (max-age + stale-while-revalidate)', !!parts && +parts[1] + +parts[2] <= 60 && m[1] === CC, m && m[1]);
  check('6.2 the header is the one constant on every live page and its redirect', count(apiSrc, "'Cache-Control': LIVE_PAGE_CACHE_CONTROL") === 1 && count(apiSrc, 'sendHtml(req, res, 200, entry.html, LIVE_PAGE_CACHE_CONTROL, entry.packed)') === 1 &&
    count(langSrc, 'H.LIVE_PAGE_CACHE_CONTROL') === 1 && !/stale-while-revalidate=600/.test(apiSrc));
  var UI = {
    'Event_Listing.html': ['Its live site stops showing within about a minute'],
    'edit-event.html': ['to everyone within about a minute, until the site is published again', 'again, to everyone within about a minute, in place of version', 'Within about a minute, \' + url + \' shows “This page is not available” to everyone.', '. Visitors see it within about a minute. Version '],
    'publish-flow.js': ['</b>. Visitors see it within about a minute.</p>', ' is live. Visitors see it within about a minute.</p>'],
    'review.html': ['again, to everyone within about a minute, in place of version', '</a>. Visitors see it within about a minute. Version ', '</a>. Visitors see it within about a minute.\');'],
    'editor-languages.js': ['Within about a minute, its address leads to the ']
  };
  Object.keys(UI).forEach(function (f) {
    var src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    UI[f].forEach(function (w) { check('6.3 ' + f + ' says: ' + w.slice(0, 70), src.indexOf(w) !== -1); });
  });
  var promised = [
    ['Event_Listing.html', /stops showing at once/], ['edit-event.html', /to everyone, at once/], ['publish-flow.js', /goes live at <b>' \+ esc\(url\) \+ '<\/b> at once/],
    ['publish-flow.js', /' is live now\.<\/p>'/], ['review.html', /again, at once, in place of/], ['review.html', /Publish goes live at once/], ['settings.js', /live at once|go live immediately/],
    ['editor-languages.js', /' site at once\. '/], ['edit-event.html', /' now shows “This page is not available”/]
  ];
  promised.forEach(function (p) { check('6.4 no promise of an instant change left in ' + p[0] + ' (' + p[1] + ')', !p[1].test(fs.readFileSync(path.join(ROOT, p[0]), 'utf8'))); });
  check('6.5 no bare "ET" in the new words', Object.keys(UI).every(function (f) { return UI[f].every(function (w) { return !/\bET\b/.test(w); }); }));

  console.log(failures.length ? 'FAILED ' + failures.length + ' of ' + checks + ' checks:\n  - ' + failures.join('\n  - ') : 'site-after-old-pages: all ' + checks + ' checks passed');
  process.exit(failures.length ? 1 : 0);
})().catch(function (err) {
  console.error('site-after-old-pages: the test itself failed — ' + (err && err.stack || err));
  process.exit(1);
});
