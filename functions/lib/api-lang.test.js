/* node functions/lib/api-lang.test.js — a site in more than one language, through the real router (lib/api.js handleApi)
   with an in-memory Firestore and Storage and a stand-in for ETB2B AI (no model is ever called: lib/llm.js callJson is
   replaced), so everything here works with an AI budget of 0.
     1  the switch OFF (as shipped): no route, no address, no field, no byte of a live page, a preview or the sitemap
        differs from before
     2  the switch ON, no language yet: the live page is still byte for byte the same; the editor is told
     3  adding a language: ETB2B AI translates; names, numbers and marks kept; a language twice, unknown, the main one
     4  ETB2B AI absent or failing: a plain sentence, the language not left behind empty, and the way by hand
     5  a person's corrections: kept, never written over by ETB2B AI; a refused one; back to the original
     6  the main language changes: that text needs a fresh translation (never stale, never lost); "Translate what
        changed" asks only for what is missing and hands a person's earlier wording along
     7  going live: only through approval; the live page in the language; the main page's switch; the preview
     8  who may: signed out, a Viewer, someone without the Site editor, another portal's event; one event never
        reads or changes another's words
     9  removing a language; its address leads to the main one; the sitemap; the check before Publish
    10  the guard on paid calls */
'use strict';
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }

/* ---------- an in-memory Firestore + Storage (as site-versions.test.js) ---------- */
function isDelete(v) { return !!v && typeof v === 'object' && (/Delete/i.test((v.constructor && v.constructor.name) || '') || v.methodName === 'FieldValue.delete'); }
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function fakeFb() {
  var docs = {}, files = {}, seq = 0;
  function snap(p) { var d = docs[p]; return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return d ? clone(d) : undefined; }, get: function (k) { return d ? d[k] : undefined; } }; }
  function write(p, data, merge) {
    if (!merge || !docs[p]) docs[p] = docs[p] && merge ? docs[p] : {};
    /* a dotted name is a path into the document, as Firestore's update() reads it ('siteLanguages.hi.version') */
    Object.keys(data).forEach(function (k) {
      var parts = k.split('.'), at = docs[p];
      for (var i = 0; i < parts.length - 1; i++) { if (!at[parts[i]] || typeof at[parts[i]] !== 'object') at[parts[i]] = {}; at = at[parts[i]]; }
      var last = parts[parts.length - 1];
      if (isDelete(data[k])) delete at[last]; else if (data[k] && typeof data[k] === 'object' && /Increment|Transform/i.test((data[k].constructor && data[k].constructor.name) || '')) at[last] = (+at[last] || 0) + (+data[k].operand || 1); else at[last] = clone(data[k]);
    });
  }
  function docRef(p) {
    return { id: p.split('/').pop(), path: p, collection: function (n) { return colRef(p + '/' + n); },
      get: function () { return Promise.resolve(snap(p)); },
      set: function (data, o) { write(p, data, o && o.merge); return Promise.resolve(); },
      update: function (data) { if (!docs[p]) return Promise.reject(new Error('NOT_FOUND ' + p)); write(p, data, true); return Promise.resolve(); },
      delete: function () { delete docs[p]; return Promise.resolve(); } };
  }
  function colRef(p, filters, order, lim) {
    filters = filters || [];
    var q = { path: p, doc: function (id) { return docRef(p + '/' + (id || 'auto' + String(++seq).padStart(8, '0'))); },
      add: function (data) { var r = docRef(p + '/auto' + String(++seq).padStart(8, '0')); docs[r.path] = clone(data); return Promise.resolve(r); },
      orderBy: function (f, dir) { return colRef(p, filters, { f: f, desc: dir === 'desc' }, lim); },
      limit: function (n) { return colRef(p, filters, order, n); }, select: function () { return q; },
      where: function (field, op, value) {
        if (['==', '<', '>'].indexOf(op) === -1) throw new Error('where ' + op + ' is not in this fake');
        return colRef(p, filters.concat([{ field: field, op: op, value: value }]), order, lim);
      },
      get: function () {
        var keys = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; })
          .filter(function (k) { return filters.every(function (f) { var v = docs[k][f.field]; return f.op === '>' ? v > f.value : f.op === '<' ? v < f.value : v === f.value; }); })
          .sort();
        if (order) keys = keys.filter(function (k) { return docs[k][order.f] !== undefined; }).sort(function (a, b) { var x = docs[a][order.f], y = docs[b][order.f]; return (x < y ? -1 : x > y ? 1 : 0) * (order.desc ? -1 : 1); });
        if (lim) keys = keys.slice(0, lim);
        var list = keys.map(snap);
        return Promise.resolve({ docs: list, size: list.length, empty: !list.length, forEach: function (f) { list.forEach(f); } });
      } };
    return q;
  }
  var db = { collection: function (n) { return colRef(n); },
    runTransaction: function (fn) {
      var tx = { get: function (r) { return r.get(); }, set: function (r, d, o) { write(r.path, d, o && o.merge); return tx; },
        update: function (r, d) { write(r.path, d, true); return tx; }, delete: function (r) { delete docs[r.path]; return tx; } };
      return Promise.resolve().then(function () { return fn(tx); });
    },
    batch: function () {
      var ops = [];
      return { set: function (r, d, o) { ops.push(function () { write(r.path, d, o && o.merge); }); }, update: function (r, d) { ops.push(function () { write(r.path, d, true); }); },
        delete: function (r) { ops.push(function () { delete docs[r.path]; }); }, commit: function () { ops.forEach(function (f) { f(); }); return Promise.resolve(); } };
    } };
  var failSave = null;      // a path that cannot be written, for one check
  var bucket = { name: 'test-bucket', file: function (p) {
    return { name: p,
      save: function (buf) { if (failSave && failSave.test(p)) return Promise.reject(new Error('storage is down')); files[p] = Buffer.from(buf); return Promise.resolve(); },
      delete: function () { delete files[p]; return Promise.resolve(); },
      exists: function () { return Promise.resolve([!!files[p]]); },
      download: function () { return files[p] ? Promise.resolve([files[p]]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      getMetadata: function () { return files[p] ? Promise.resolve([{ size: files[p].length, updated: '2026-01-01T00:00:00.000Z' }]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      setMetadata: function () { return Promise.resolve(); }, makePublic: function () { return Promise.resolve(); } };
  } };
  var auth = { verifyIdToken: function (t) { return Promise.resolve({ email: t + '@timesinternet.in', uid: 'u-' + t, email_verified: true, firebase: { sign_in_provider: 'google.com' } }); } };
  return { db: db, bucket: bucket, auth: auth, docs: docs, files: files, failSaves: function (re) { failSave = re; } };
}
var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
process.env.ACCESS_CONFIG_DOC = 'config/test-lang-access';
process.env.PUBLIC_BASE_URL = 'https://sites.test';
delete process.env.SITE_LANGUAGES;
require('./delivery')._testFetch(function (url, done) { done(null); });
var quiet = console.error;
const api = require('./api');
const SL = require('./site-lang');
const llm = require('./llm');
const AL = require('./api-lang');

function call(method, url, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var headers = { host: 'localhost' };
    if (opts.token) headers.authorization = 'Bearer ' + opts.token;
    var body = opts.body ? JSON.stringify(opts.body) : '';
    var req = { method: method, url: url, headers: headers, socket: {}, rawBody: Buffer.from(body) };
    if (body) headers['content-type'] = 'application/json';
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, h) { res.statusCode = s; Object.keys(h || {}).forEach(function (k) { res.headers[k.toLowerCase()] = h[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) { var t = b ? String(b) : ''; var j = null; try { j = JSON.parse(t); } catch (e) { /* html */ } resolve({ status: res.statusCode, text: t, body: j, headers: res.headers }); } };
    api.handleApi(req, res);
  });
}
function file(p) { return FB.files[p] ? String(FB.files[p]) : null; }

/* ---------- ETB2B AI's stand-in: "हि <the words>", marks, numbers and names kept; or a failure ---------- */
var AI = { calls: [], mode: 'ok' };
llm.callJson = function (prompt, schema, opts) {
  var texts = JSON.parse(prompt.slice(prompt.lastIndexOf('\nTEXTS\n') + 7));
  AI.calls.push({ route: opts.route, eventId: opts.eventId, texts: texts, prompt: prompt });
  if (AI.mode === 'down') return Promise.resolve({ error: 'ETB2B AI is not available right now. Please try again in a few minutes.', code: 'ai-unavailable', status: 503, retryable: true });
  return Promise.resolve({ parsed: { translations: texts.map(function (t) {
    if (AI.mode === 'sloppy' && /\d/.test(t.text)) return { id: t.id, text: 'हि ' + t.text.replace(/\d/g, '9') + '9' };
    return { id: t.id, text: 'हि ' + t.text };
  }) } });
};

var NOW = '2026-12-01T10:00:00.000Z';
function page(o) {
  o = o || {};
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Leaders meet in Mumbai</title></head><body>' +
    '<nav data-rv-section="nav" data-rv-key="nav"><a href="#agenda">Agenda</a></nav>' +
    '<section data-rv-section="hero" data-rv-key="hero" id="hero"><h1>' + (o.hero || 'Join <strong>500+ senior</strong> leaders') + '</h1><p>Asha Rao</p><a href="#register">Register</a></section>' +
    '<section data-rv-section="agenda" data-rv-key="agenda" id="agenda"><h2>' + (o.agenda || 'What is happening') + '</h2><p>The plan for 12 March.</p></section>' +
    '<footer data-rv-section="footer" data-rv-key="footer"><p>© 2027</p></footer></body></html>';
}
/* an event with a saved site (version 1) that is live as saved */
function seed(id, portal, o) {
  FB.docs['events/' + id] = { name: 'Big Summit 2027', portal: portal || 'retail', createdAt: NOW, city: 'Mumbai', templateId: 'gen-' + id, published: true, publishedVersion: 1, publishedAt: NOW,
    site: { version: 1, templateId: 'gen-' + id, updatedAt: NOW, updatedBy: 'asha@timesinternet.in' } };
  FB.docs['events/' + id + '/speakers/s1'] = { name: 'Asha Rao', company: 'Tata Consultancy Services', order: 1 };
  FB.files['events/' + id + '/site/page.html'] = Buffer.from(page(o));
  FB.files['events/' + id + '/published/index.html'] = Buffer.from(page(o));
}
function ev(id) { return FB.docs['events/' + id]; }
function L(id) { return ev(id).siteLanguages || {}; }
function dictOf(id, lang) { var t = file('events/' + id + '/site/lang/' + lang + '/dict.json'); return t ? JSON.parse(t).units : {}; }
function T(id, lang, key) { return dictOf(id, lang)[key] || {}; }
function unit(r, key) { return ((r.body && r.body.units) || []).filter(function (u) { return u.key === key; })[0] || {}; }
function get(url, who) { return call('GET', url, who ? { token: who } : {}); }
function post(url, who, body) { return call('POST', url, { token: who, body: body }); }

/* each part builds on the one before: a part that failed ends the run, so its own checks are what is shown */
function gate() { if (failures.length) { console.error = quiet; console.log('api-lang: ' + failures.length + ' of ' + checks + ' checks FAILED so far\n  - ' + failures.join('\n  - ')); process.exit(1); } }
var LANG_ROUTES = [['GET', '/api/event/site/languages?eventId=A'], ['POST', '/api/event/site/language'], ['POST', '/api/event/site/language/translate'], ['GET', '/api/event/site/language?eventId=A&lang=hi'],
  ['PUT', '/api/event/site/language'], ['POST', '/api/event/site/language/remove'], ['POST', '/api/event/site/language/request'], ['GET', '/api/event/site/language/approval?eventId=A&lang=hi'], ['POST', '/api/event/site/language/decide']];

(async function () {
  console.error = process.env.LOUD ? quiet : function () {};
  FB.docs['config/approvals'] = { required: true, allowSelf: false };
  FB.docs['config/test-lang-access'] = { stored: true, defaultRole: 'editor', members: {
    'boss@timesinternet.in': { role: 'approver', portals: ['*'] },
    'vic@timesinternet.in': { role: 'viewer', portals: ['*'] },
    'pat@timesinternet.in': { role: 'editor', portals: ['auto'] },
    'nod@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['content', 'speakers'] },
    'noai@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['design', 'content'] } } };
  var A = 'lang-a', B = 'lang-b', r, i;
  seed(A); seed(B);
  AL.LIMITS.rateMax = 1000;

  /* ---------- 1: OFF ---------- */
  /* on as shipped since 19 Dec 2026 (the owner's yes): the off state is set by the test */
  SL._set(false);
  check('1.1 the switch can be off', SL.on() === false);
  for (i = 0; i < LANG_ROUTES.length; i++) {
    r = await call(LANG_ROUTES[i][0], LANG_ROUTES[i][1].replace('eventId=A', 'eventId=' + A), { token: 'asha', body: LANG_ROUTES[i][0] === 'GET' ? null : { eventId: A, lang: 'hi' } });
    check('1.2 off: ' + LANG_ROUTES[i][0] + ' ' + LANG_ROUTES[i][1].split('?')[0] + ' does not exist', r.status === 404 && /^No such endpoint/.test((r.body && r.body.error) || ''), r.status + ' ' + r.text.slice(0, 120));
  }
  check('1.3 off: nothing was asked of ETB2B AI and nothing written', AI.calls.length === 0 && !ev(A).siteLanguages && !Object.keys(FB.files).some(function (k) { return /\/lang\//.test(k); }));
  r = await get('/api/event/site?eventId=' + A, 'asha');
  check('1.4 off: the editor is told nothing new', r.status === 404 || !('languagesOn' in (r.body || {})), r.text.slice(0, 200));
  FB.files['events/' + A + '/site/snapshot.json'] = Buffer.from(JSON.stringify({ v: 1, nodes: [] }));
  r = await get('/api/event/site?eventId=' + A, 'asha');
  check('1.5 off: GET /api/event/site has no languagesOn', r.status === 200 && !('languagesOn' in r.body), r.text.slice(0, 200));
  var liveOff = await get('/e/' + A), slugOff = await get('/e/' + A + '/hi'), twoOff = await get('/e/' + A + '/hi/agenda'), prevOff = await get('/preview/' + A + '?lang=hi', 'asha'), mapOff = await get('/sitemap.xml');
  check('1.6 off: the live page is served', liveOff.status === 200 && liveOff.text.indexOf('<h1>Join <strong>500+ senior</strong> leaders</h1>') !== -1 && liveOff.text.indexOf('data-rv-lang') === -1, liveOff.status);
  check('1.7 off: /e/<id>/hi is what any page that does not exist is', slugOff.status === 404 && twoOff.status === 404, slugOff.status + ' ' + twoOff.status);
  check('1.8 off: ?lang= on a preview changes nothing', prevOff.status === 200 && prevOff.text.indexOf('<h1>Join <strong>500+ senior</strong> leaders</h1>') !== -1 && prevOff.text.indexOf('data-rv-lang') === -1);
  /* a language record left on an event (the switch turned off again later) is not served either */
  ev(B).siteLanguages = { hi: { name: 'Hindi', native: 'हिन्दी', dir: 'ltr', version: 1, published: true, publishedVersion: 1 } };
  FB.files['events/' + B + '/published/lang/hi.json'] = Buffer.from(JSON.stringify({ version: 1, units: { Agenda: { t: 'कार्यक्रम' } } }));
  r = await get('/e/' + B); var r2 = await get('/e/' + B + '/hi');
  check('1.9 off: an event that has a live language is served as if it had none', r.status === 200 && r.text.indexOf('data-rv-lang') === -1 && r.text.indexOf('hreflang') === -1 && r2.status === 404);
  delete ev(B).siteLanguages; delete FB.files['events/' + B + '/published/lang/hi.json'];
  api._testHooks.forgetCachedPage(B);

  gate();
  /* ---------- 2: ON, no language ---------- */
  SL._set(true);
  api._testHooks.forgetCachedPage(A);
  r = await get('/e/' + A);
  check('2.1 on, no language: the live page is byte for byte what it was', r.status === 200 && r.text === liveOff.text);
  r = await get('/e/' + A + '/hi');
  check('2.2 on, no language: /e/<id>/hi is answered as before', r.status === slugOff.status && r.text === slugOff.text);
  r = await get('/sitemap.xml');
  check('2.3 on, no language: the sitemap is the same', r.status === mapOff.status);
  r = await get('/api/event/site?eventId=' + A, 'asha');
  check('2.4 on: the editor is told (languagesOn)', r.status === 200 && r.body.languagesOn === true);
  r = await get('/api/event/site/languages?eventId=' + A, 'asha');
  check('2.5 the list: none yet, the choices, the main language', r.status === 200 && r.body.languages.length === 0 && r.body.choices[0].code === 'hi' && r.body.main.code === 'en' && r.body.siteSaved === true, r.text.slice(0, 300));

  gate();
  /* ---------- 3: add ---------- */
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'Hindi' });
  check('3.1 Hindi is added and translated in one go', r.status === 200 && r.body.lang === 'hi' && r.body.translated === r.body.total && r.body.total >= 5 && r.body.changed === 0, r.text.slice(0, 400));
  check('3.2 ETB2B AI was asked once, for this event, on its own profile', AI.calls.length === 1 && AI.calls[0].route === 'site-translate' && AI.calls[0].eventId === A);
  check('3.3 the names of the site went with the question, never as texts', AI.calls[0].prompt.indexOf('"Asha Rao"') !== -1 && AI.calls[0].prompt.indexOf('Tata Consultancy Services') !== -1 && AI.calls[0].texts.every(function (t) { return t.text !== 'Asha Rao'; }));
  var d = dictOf(A, 'hi');
  check('3.4 the words are kept, marked as ETB2B AI\'s', T(A, 'hi', 'Join <1>500+ senior</1> leaders').t === 'हि Join <1>500+ senior</1> leaders' && T(A, 'hi', 'Agenda').by === 'ai', d);
  check('3.5 a version of the language is kept', (L(A).hi || {}).version === 1 && !!file('events/' + A + '/site/lang/hi/versions/1.json') && !(L(A).hi || {}).lock);
  check('3.6 the site itself is untouched', file('events/' + A + '/site/page.html') === page() && ev(A).site.version === 1);
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'hi' });
  check('3.7 the same language twice is refused', r.status === 409 && r.body.code === 'language-exists');
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'Klingon' });
  check('3.8 a language ETB2B does not know: a plain sentence', r.status === 400 && r.body.code === 'language-unknown' && /ETB2B does not know/.test(r.body.error));
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'English' });
  check('3.9 the main language cannot be added', r.status === 409 && r.body.code === 'language-is-main');
  r = await get('/api/event/site/language?eventId=' + A + '&lang=hi', 'asha');
  check('3.10 every text with its translation, for the editor', r.status === 200 && unit(r, 'Agenda').text === 'हि Agenda' && unit(r, 'Agenda').by === 'ai' && unit(r, 'Agenda').state === 'ok' && unit(r, 'Agenda').section === 'nav', r.text.slice(0, 300));
  check('3.11 nothing live yet: adding publishes nothing', r.body.published === false && r.body.livePath === null && (await get('/e/' + A + '/hi')).status === 404);
  r = await get('/api/event/site/language?eventId=' + A + '&lang=ta', 'asha');
  check('3.12 a language the site is not in', r.status === 404 && r.body.code === 'language-not-found');

  gate();
  /* ---------- 4: no AI ---------- */
  AI.mode = 'down'; AI.calls = [];
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'ta' });
  check('4.1 ETB2B AI down: the AI\'s own plain sentence', r.status === 503 && r.body.code === 'ai-unavailable' && /ETB2B AI/.test(r.body.error), r.text.slice(0, 200));
  check('4.2 and the language is not left behind, empty', !L(A).ta);
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'ta', byHand: true });
  check('4.3 "type the words myself": the language is added with nothing asked', r.status === 200 && r.body.byHand === true && r.body.translated === 0 && r.body.changed === r.body.total && AI.calls.length === 1, r.text.slice(0, 300));
  r = await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'ta', changes: [{ key: 'Agenda', text: 'நிகழ்ச்சி நிரல்' }] } });
  check('4.4 and every text can be typed by hand', r.status === 200 && r.body.changed === 1 && T(A, 'ta', 'Agenda').by === 'person');
  r = await post('/api/event/site/language/translate', 'asha', { eventId: A, lang: 'ta' });
  check('4.5 "Translate what changed" with ETB2B AI down: its sentence, what was typed is kept', r.status === 503 && T(A, 'ta', 'Agenda').t === 'நிகழ்ச்சி நிரல்');
  r = await post('/api/event/site/language', 'noai', { eventId: A, lang: 'mr' });
  check('4.6 someone not given ETB2B AI adds a language by hand', r.status === 200 && r.body.byHand === true, r.text.slice(0, 200));
  var before = AI.calls.length;
  r = await post('/api/event/site/language/translate', 'noai', { eventId: A, lang: 'mr' });
  check('4.7 and cannot ask ETB2B AI to translate', r.status === 403 && AI.calls.length === before, r.status + ' ' + r.text.slice(0, 160));
  AI.mode = 'sloppy'; AI.calls = [];
  r = await post('/api/event/site/language/translate', 'asha', { eventId: A, lang: 'ta' });
  check('4.8 a translation that changed a number is not used, and that is said', r.status === 200 && r.body.refused >= 1 && /still in the main language/.test(r.body.message) && !dictOf(A, 'ta')['The plan for 12 March.'], r.text.slice(0, 400));
  check('4.9 the rest of that answer is used', T(A, 'ta', 'What is happening').t === 'हि What is happening' && T(A, 'ta', 'Agenda').t === 'நிகழ்ச்சி நிரல்');
  AI.mode = 'ok';

  gate();
  /* ---------- 5: corrections ---------- */
  r = await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'hi', changes: [{ key: 'Agenda', text: '  कार्यक्रम  ' }, { key: 'Join <1>500+ senior</1> leaders', text: '<1>500+ वरिष्ठ</1> नेताओं से जुड़ें' }] } });
  check('5.1 a person\'s corrections are saved as a new version', r.status === 200 && r.body.changed === 2 && r.body.version === 2 && T(A, 'hi', 'Agenda').t === 'कार्यक्रम' && T(A, 'hi', 'Agenda').by === 'person' && T(A, 'hi', 'Agenda').who === 'asha@timesinternet.in');
  check('5.2 the version before it is kept', ((JSON.parse(file('events/' + A + '/site/lang/hi/versions/1.json') || '{"units":{}}').units.Agenda) || {}).t === 'हि Agenda');
  r = await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'hi', changes: [{ key: 'Agenda', text: 'कार्यक्रम' }] } });
  check('5.3 the same words again change nothing', r.status === 200 && r.body.unchanged === true && r.body.version === 2);
  r = await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'hi', changes: [{ key: 'Register', text: 'पंजीकरण' }, { key: 'Agenda', text: 'x <9>y</9>' }] } });
  check('5.4 a correction that cannot be kept is refused by name, and nothing of that save is stored', r.status === 400 && r.body.code === 'translation-refused' && r.body.key === 'Agenda' && T(A, 'hi', 'Register').t === 'हि Register');
  r = await get('/api/event/site/language?eventId=' + A + '&lang=hi', 'asha');
  check('5.5 the editor is told whose words each text is', unit(r, 'Agenda').by === 'person' && unit(r, 'Register').by === 'ai' && r.body.corrected === 2);
  AI.calls = [];
  r = await post('/api/event/site/language/translate', 'asha', { eventId: A, lang: 'hi' });
  check('5.6 nothing to translate: ETB2B AI is not asked', r.status === 200 && r.body.calls === 0 && AI.calls.length === 0 && /already/.test(r.body.message));

  gate();
  /* ---------- 6: the main language changes ---------- */
  FB.files['events/' + A + '/site/page.html'] = Buffer.from(page({ agenda: 'What is happening on the day' }));
  ev(A).site.version = 2;
  r = await get('/api/event/site/language?eventId=' + A + '&lang=hi', 'asha');
  check('6.1 the changed text needs a fresh translation', unit(r, 'What is happening on the day').state === 'changed' && unit(r, 'What is happening on the day').text === '' && r.body.changed === 1, r.text.slice(0, 300));
  check('6.2 every other text keeps its translation', unit(r, 'Agenda').text === 'कार्यक्रम' && unit(r, 'Register').state === 'ok');
  check('6.3 the old text\'s translation is not lost', T(A, 'hi', 'What is happening').t === 'हि What is happening');
  r = await get('/api/event/site/languages?eventId=' + A, 'asha');
  check('6.4 the list says how many need translating', r.body.languages.filter(function (l) { return l.code === 'hi'; })[0].changed === 1);
  r = await get('/api/event/site-check?eventId=' + A + '&of=saved', 'asha');
  check('6.5 the check before Publish says so, in plain words', r.status === 200 && r.body.items.some(function (it) { return it.code === 'language-hi' && /Hindi: 1 text has changed since it was translated/.test(it.title); }), JSON.stringify(r.body.items).slice(0, 400));
  r = await get('/preview/' + A + '?lang=hi', 'asha');
  check('6.6 in the preview it shows in the main language until translated', r.status === 200 && r.text.indexOf('<h2>What is happening on the day</h2>') !== -1 && r.text.indexOf('कार्यक्रम') !== -1);
  /* a person's wording of the old text is handed along for the new one */
  await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'hi', changes: [{ key: 'What is happening', text: 'क्या हो रहा है' }] } });
  AI.calls = [];
  r = await post('/api/event/site/language/translate', 'asha', { eventId: A, lang: 'hi' });
  check('6.7 "Translate what changed" asks only for what is missing', r.status === 200 && AI.calls.length === 1 && AI.calls[0].texts.length === 1 && AI.calls[0].texts[0].text === 'What is happening on the day', AI.calls[0] && AI.calls[0].texts);
  check('6.8 with the person\'s earlier wording of it', AI.calls[0].texts[0].earlier === 'क्या हो रहा है');
  check('6.9 a person\'s words are never written over', T(A, 'hi', 'Agenda').t === 'कार्यक्रम' && T(A, 'hi', 'Join <1>500+ senior</1> leaders').by === 'person' && T(A, 'hi', 'What is happening on the day').by === 'ai');

  gate();
  /* ---------- 7: going live ---------- */
  r = await get('/e/' + A + '/hi');
  check('7.1 nothing is live before approval', r.status === 404);
  r = await post('/api/event/site/language/request', 'asha', { eventId: A, lang: 'hi' });
  check('7.2 sent for approval', r.status === 200 && r.body.status === 'pending' && /review\.html\?event=lang-a&request=[^&]+&lang=hi/.test(r.body.reviewPath), r.text.slice(0, 300));
  var reqId = r.body.id;
  check('7.2b the request names who saved the words, so they cannot approve them while approving one\'s own is off (whyNotApprover)',
    JSON.stringify((FB.docs['events/' + A + '/langApprovals/' + reqId] || {}).contributors) === '["asha@timesinternet.in"]', FB.docs['events/' + A + '/langApprovals/' + reqId]);
  r = await get('/api/event/site/language/approval?eventId=' + A + '&lang=hi&id=' + reqId, 'asha');
  check('7.3 someone who is not an approver is told who can approve it, and sees what changed', r.status === 200 && r.body.canDecide === false && /boss@timesinternet\.in/.test(r.body.whyNot) && r.body.request.items.length > 0, JSON.stringify(r.body).slice(0, 400));
  r = await post('/api/event/site/language/decide', 'asha', { eventId: A, id: reqId, decision: 'approve' });
  check('7.4 and the server refuses it too', r.status === 403 && (await get('/e/' + A + '/hi')).status === 404);
  r = await post('/api/event/site/language/decide', 'boss', { eventId: A, id: reqId, decision: 'reject' });
  check('7.5 sending back needs a reason', r.status === 400 && r.body.field === 'note');
  r = await post('/api/event/site/language/decide', 'boss', { eventId: A, id: reqId, decision: 'approve' });
  check('7.6 an approver approves: the language is live', r.status === 200 && r.body.status === 'approved' && r.body.publishedPath === '/e/' + A + '/hi' && L(A).hi.published === true, r.text.slice(0, 300));
  r = await get('/e/' + A + '/hi');
  check('7.7 the live page in Hindi: the LIVE main page with the approved words', r.status === 200 && r.text.indexOf('<h1><strong>500+ वरिष्ठ</strong> नेताओं से जुड़ें</h1>') !== -1 && r.text.indexOf('>कार्यक्रम</a>') !== -1, r.status + ' ' + r.text.slice(0, 600));
  check('7.8 what is not live in the main language is not shown (the saved change waits for its own approval)', r.text.indexOf('What is happening on the day') === -1 && r.text.indexOf('क्या हो रहा है') !== -1);
  check('7.9 names and the footer are as they are', r.text.indexOf('<p>Asha Rao</p>') !== -1 && r.text.indexOf('© 2027') !== -1);
  check('7.10 it says its language, its own address, and links the others', /<html lang="hi" dir="ltr" data-rv-lang="hi"/.test(r.text) && r.text.indexOf('hreflang="en" href="https://sites.test/e/' + A + '"') !== -1 && /<nav data-rv-lang-switch[^>]*data-current="hi"/.test(r.text));
  r = await get('/e/' + A);
  check('7.11 the main page now carries the switch and the links, and is otherwise itself', r.status === 200 && r.text.indexOf('<h1>Join <strong>500+ senior</strong> leaders</h1>') !== -1 && /<nav data-rv-lang-switch[^>]*data-current="en"/.test(r.text) && r.text.indexOf('hreflang="hi" href="https://sites.test/e/' + A + '/hi"') !== -1 && r.text.indexOf('data-rv-lang=') === -1);
  r = await get('/e/' + B);
  check('7.12 another event is untouched', r.status === 200 && r.text.indexOf('data-rv-lang-switch') === -1 && (await get('/e/' + B + '/hi')).status === 404);
  await call('PUT', '/api/event/site/language', { token: 'asha', body: { eventId: A, lang: 'hi', changes: [{ key: 'Register', text: 'पंजीकरण करें' }] } });
  api._testHooks.forgetCachedPage(A);
  r = await get('/e/' + A + '/hi');
  check('7.13 a correction saved after that is not live until approved', r.text.indexOf('पंजीकरण करें') === -1 && r.text.indexOf('हि Register') !== -1);
  r = await get('/preview/' + A + '?lang=hi', 'asha');
  check('7.14 the preview shows it', r.status === 200 && r.text.indexOf('पंजीकरण करें') !== -1 && /<html lang="hi"/.test(r.text) && r.text.indexOf('href="/preview/' + A + '?lang=hi"') !== -1);
  /* the main language's preview carries the same switch, so there is a way back to Hindi */
  r = await get('/preview/' + A, 'asha');
  check('7.14a the main language\'s preview has the switch, English marked, with the way to Hindi', r.status === 200 && /<html lang="en"/.test(r.text) && /<nav data-rv-lang-switch[^>]*data-current="en"[^>]*data-mode="preview"/.test(r.text) &&
    r.text.indexOf('href="/preview/' + A + '?lang=hi"') !== -1 && /<a href="\/preview\/lang-a"[^>]*data-lang="en"[^>]* aria-current="true"/.test(r.text) && (r.text.match(/<nav data-rv-lang-switch/g) || []).length === 1 &&
    r.text.indexOf('hreflang="x-default"') === -1, r.text.slice(-1500));
  var r2 = await get('/preview/' + A + '?lang=hi', 'asha');
  check('7.14b both versions list the same languages', (r.text.match(/data-lang="[a-z]+"/g) || []).join() === (r2.text.match(/data-lang="[a-z]+"/g) || []).join() && /data-lang="hi"[^>]* aria-current="true"/.test(r2.text));
  r = await get('/preview/' + A + '?frame=1', 'asha');
  check('7.14c a framed preview of the main language is left as it was', r.status === 200 && r.text.indexOf('data-rv-lang-switch') === -1);
  r = await get('/preview/' + B, 'asha');
  check('7.14d a site with one language has no switch in its preview', r.status === 200 && !ev(B).siteLanguages && r.text.indexOf('data-rv-lang-switch') === -1, r.status + ' ' + r.text.slice(0, 200));
  SL._set(false);
  r = await get('/preview/' + A, 'asha');
  check('7.14e languages switched off: the preview has no switch', r.status === 200 && r.text.indexOf('data-rv-lang-switch') === -1);
  SL._set(true);
  /* a shareable preview link (/s/<token>, share-preview.js): the same step with the link's own address — only
     ?lang= is read, and the switch never leads to /preview/ (which a signed-out reader cannot open) */
  var LM = require('./api-lang'), bare = (await get('/preview/' + A + '?frame=1', 'asha')).text;
  var sh = await LM.previewPass(FB, { url: '/s/TOKEN?lang=hi&staged=1&lv=3&draft=1' }, A, ev(A), bare, '', { base: '/s/TOKEN' });
  var shNav = (/<nav data-rv-lang-switch[^]*?<\/nav>/.exec(sh) || [''])[0];
  check('7.15a a shared link in Hindi: the Hindi page, the switch under the link\'s own address, nothing else of the query kept', /<html lang="hi"/.test(sh) && /data-lang="hi"[^>]* aria-current="true"/.test(shNav) &&
    shNav.indexOf('href="/s/TOKEN?lang=hi"') !== -1 && shNav.indexOf('href="/s/TOKEN"') !== -1 && shNav.indexOf('/preview/') === -1 && !/staged|draft|lv=|version/.test(shNav), shNav);
  sh = await LM.previewPass(FB, { url: '/s/TOKEN?frame=1' }, A, ev(A), bare, '', { base: '/s/TOKEN' });
  shNav = (/<nav data-rv-lang-switch[^]*?<\/nav>/.exec(sh) || [''])[0];
  check('7.15b a shared link in the main language has the switch too, English marked', /data-current="en"/.test(shNav) && shNav.indexOf('href="/s/TOKEN?lang=hi"') !== -1 && shNav.indexOf('/preview/') === -1, shNav);
  sh = await LM.previewPass(FB, { url: '/s/TOKEN?lang=zz' }, A, ev(A), bare, '', { base: '/s/TOKEN' });
  check('7.15c a language the site does not have: the main page', /<html lang="en"/.test(sh) && /data-current="en"/.test(sh));
  var SPsrc = require('fs').readFileSync(require('path').join(__dirname, 'share-preview.js'), 'utf8'), APIsrc = require('fs').readFileSync(require('path').join(__dirname, 'api.js'), 'utf8');
  check('7.15d the shared page goes through that step with its own address, and a failure leaves the page', /H\.langPass\(fb, req, eventId, data, page, parsed\.slug \|\| '', '\/s\/' \+ token\)/.test(SPsrc) && /the language step failed/.test(SPsrc) &&
    /lm\.previewPass\(fb, req, eventId, data, page, slug, \{ base: base \}\) : Promise\.resolve\(page\)/.test(APIsrc));
  r = await get('/preview/' + A + '?lang=hi');
  check('7.15 a preview is for the signed-in team only', r.status === 302);
  r = await get('/e/' + A + '/ta');
  check('7.16 a language that is not live has no address', r.status === 404);
  r = await get('/sitemap.xml');
  check('7.17 the sitemap leaves QA copies out as before (no error)', r.status === 200);
  var lines = AL.sitemapEntries(ev(A), 'https://sites.test', A, NOW);
  check('7.18 the sitemap\'s lines for the live languages', lines.length === 1 && lines[0].loc === 'https://sites.test/e/' + A + '/hi');

  gate();
  /* ---------- 8: who may ---------- */
  r = await get('/api/event/site/languages?eventId=' + A);
  check('8.1 signed out: refused', r.status === 401);
  r = await post('/api/event/site/language', 'vic', { eventId: A, lang: 'gu' });
  check('8.2 a Viewer cannot add a language', r.status === 403 && !L(A).gu, r.status);
  r = await call('PUT', '/api/event/site/language', { token: 'nod', body: { eventId: A, lang: 'hi', changes: [{ key: 'Agenda', text: 'x' }] } });
  check('8.3 someone without the Site editor cannot change the words', r.status === 403 && T(A, 'hi', 'Agenda').t === 'कार्यक्रम', r.status);
  r = await post('/api/event/site/language', 'pat', { eventId: A, lang: 'gu' });
  check('8.4 another portal\'s event is refused', r.status === 403 || r.status === 404, r.status);
  r = await get('/api/event/site/language?eventId=' + A + '&lang=hi', 'pat');
  check('8.5 and its words cannot be read', (r.status === 403 || r.status === 404) && !(r.body && r.body.units), r.status);
  AI.calls = [];
  r = await post('/api/event/site/language', 'asha', { eventId: B, lang: 'hi' });
  check('8.6 one event\'s language is its own: only that event\'s texts are sent, under its id', r.status === 200 && AI.calls.every(function (c) { return c.eventId === B; }) && T(B, 'hi', 'Agenda').t === 'हि Agenda' && T(A, 'hi', 'Agenda').t === 'कार्यक्रम');
  r = await post('/api/event/site/language/decide', 'boss', { eventId: B, id: reqId, decision: 'approve' });
  check('8.7 a request of one event cannot be decided through another', r.status === 404 && !L(B).hi.published, r.status);
  r = await post('/api/event/site/language', 'asha', { eventId: 'no-such-event', lang: 'hi' });
  check('8.8 an event that does not exist', r.status === 404);
  r = await post('/api/event/site/language', 'asha', { eventId: 'Bad/Id', lang: 'hi' });
  check('8.9 a bad event id', r.status === 400);

  gate();
  /* ---------- 9: removing ---------- */
  r = await post('/api/event/site/language/remove', 'asha', { eventId: A, lang: 'hi' });
  check('9.1 a live language is removed by an approver only', r.status === 403 && r.body.code === 'not-an-approver' && !!L(A).hi);
  r = await post('/api/event/site/language/remove', 'asha', { eventId: A, lang: 'ta' });
  check('9.2 one that is not live, by anyone with the Site editor', r.status === 200 && !L(A).ta);
  r = await post('/api/event/site/language/remove', 'boss', { eventId: A, lang: 'hi' });
  check('9.3 the approver removes Hindi', r.status === 200 && r.body.wasLive === true && !L(A).hi);
  r = await get('/e/' + A + '/hi');
  check('9.4 its address now leads to the main language', r.status === 302 && r.headers.location === '/e/' + A, r.status + ' ' + r.headers.location);
  r = await get('/e/' + A);
  check('9.5 the main page is itself again', r.status === 200 && r.text.indexOf('data-rv-lang-switch') === -1 && r.text.indexOf('hreflang') === -1);
  check('9.6 its words are kept', T(A, 'hi', 'Agenda').t === 'कार्यक्रम');
  AI.calls = [];
  r = await post('/api/event/site/language', 'asha', { eventId: A, lang: 'hi' });
  check('9.7 added again, it finds them: nothing is translated twice', r.status === 200 && AI.calls.length === 0 && r.body.translated === r.body.total && T(A, 'hi', 'Agenda').by === 'person', r.text.slice(0, 300));

  gate();
  /* ---------- 10: the guard ---------- */
  ev(B).siteLangAi = { day: new Date().toISOString().slice(0, 10), calls: AL.LIMITS.dayMax };
  FB.files['events/' + B + '/site/page.html'] = Buffer.from(page({ agenda: 'Something new to translate' }));
  AI.calls = [];
  r = await post('/api/event/site/language/translate', 'asha', { eventId: B, lang: 'hi' });
  check('10.1 an event\'s day of translating is bounded, said plainly, with the way by hand', r.status === 429 && r.body.code === 'translate-budget' && /by hand/.test(r.body.error) && /ETB2B AI/.test(r.body.error) && AI.calls.length === 0, r.status + ' ' + r.text.slice(0, 200));
  delete ev(B).siteLangAi;
  AL.LIMITS.rateMax = 0;
  r = await post('/api/event/site/language/translate', 'asha', { eventId: B, lang: 'hi' });
  check('10.2 and how often', r.status === 429 && r.body.code === 'rate-limited' && AI.calls.length === 0, r.status + ' ' + r.text.slice(0, 200));
  AL.LIMITS.rateMax = 1000;
  r = await post('/api/event/site/language/translate', 'asha', { eventId: B, lang: 'hi' });
  check('10.3 each call is counted on the event', r.status === 200 && ev(B).siteLangAi.calls === 1, r.text.slice(0, 200));

  SL._set(null);
  console.error = quiet;
  if (failures.length) { console.log('api-lang: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('api-lang: all ' + checks + ' checks passed');
})().catch(function (err) { console.error = quiet; console.error(err); process.exit(1); });
