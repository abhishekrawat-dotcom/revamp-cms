// node functions/lib/books-only.test.js — "Books only" access (the owner, 30 Nov 2026: "If I have given access for
// designer or editor only, the after login screen should be book page directly; no need to showcase the event,
// speaker, sponsors etc. Create a short dashboard for the book section if required."). Someone given the EventSphere
// role 'books' (lib/access-control.js, rank 0, with a Books role of Designer or Content editor) must open Books and
// nothing of the events side. Checked here:
//   1. through the real router (lib/api.js handleApi), with an in-memory Firestore: 200 from /api/books/me, /list and
//      a save, 200 from GET /api/access/me; and EVERY other /api/ route of the router's table (read from api.js, so a
//      route added later is checked too) and of its event records answered 403 'books-only' "Your access is to Books
//      only." before anything is read or written — the public routes as for anyone signed out (a draft's site data and
//      forms stay closed: lib/http.js adminFromRequest), the preview page sent to sign-in;
//   2. auth.js, run with a stand-in page and sign-in: where each role lands after signing in (landingFor), and a
//      Books-only person on any other CMS page sent to /books.html (a page from the browser's cache), never on a
//      public page, never anyone else;
//   3. the sign-in page uses that landing;
//   4. Settings › Access (settings-access.js, run with a stand-in page): "Books only" in the role choice, portals and
//      sections hidden for it, "No access" not offered as its Books role with a line saying why, Save refusing none and
//      sending role 'books' with the Books role, the row "Books only · Designer", the change log;
//   5. the Books dashboard (books-app DashboardView.tsx, api.ts): no way back to the events for Books only, the welcome
//      block, the books at a glance and the last three edited.
// No network (fetch and http(s) requests refused), no real project, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), stream = require('stream'), vm = require('vm');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
['log', 'info', 'warn', 'error'].forEach(function (k) { console[k] = function () {}; });
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

/* ---------- no network, no AI ---------- */
['GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'OPENAI_API_KEY', 'K_SERVICE', 'ACCESS_CONFIG_DOC', 'BOOKS_COL_PREFIX'].forEach(function (k) { delete process.env[k]; });
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
var NETWORK = [];
global.fetch = function (u) { NETWORK.push(String(u)); return Promise.reject(new Error('no network in this test')); };
['http', 'https'].forEach(function (m) {
  var mod = require(m);
  mod.request = mod.get = function (u) { NETWORK.push(String(u && u.href || u && u.hostname || u)); throw new Error('no network in this test'); };
});
var LLM = require.resolve('./llm'), AI_ASKS = [];
require.cache[LLM] = { id: LLM, filename: LLM, loaded: true, children: [], paths: [], exports: new Proxy({}, { get: function (t, k) {
  if (k === 'LIMITS') return { budgetMs: 1000 };
  return function () { AI_ASKS.push(String(k)); return Promise.reject(new Error('no AI in this test')); };
} }) };

/* ---------- in-memory Firebase (the shape api-books.test.js uses) ---------- */
var DOCS = {}, FILES = {}, WRITES = [], READS = [], AUTO = 0;
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function snapOf(p) { var d = DOCS[p]; return { id: p.split('/').pop(), ref: refOf(p), exists: !!d, data: function () { return clone(d); }, get: function (k) { return d ? d[k] : undefined; } }; }
function applyUpdate(p, patch) {
  var d = DOCS[p];
  Object.keys(patch).forEach(function (k) {
    var v = patch[k], keys = k.split('.'), o = d;
    for (var i = 0; i < keys.length - 1; i++) { o[keys[i]] = o[keys[i]] || {}; o = o[keys[i]]; }
    var last = keys[keys.length - 1];
    if (v && typeof v === 'object' && 'operand' in v) o[last] = (o[last] || 0) + v.operand; else o[last] = clone(v);
  });
}
function refOf(p) {
  return { id: p.split('/').pop(), path: p,
    get: function () { READS.push(p); return Promise.resolve(snapOf(p)); },
    set: function (d, o) { DOCS[p] = o && o.merge ? Object.assign(DOCS[p] || {}, clone(d)) : clone(d); WRITES.push('set ' + p); return Promise.resolve(); },
    create: function (d) { if (DOCS[p]) { var e = new Error('ALREADY_EXISTS'); e.code = 6; return Promise.reject(e); } DOCS[p] = clone(d); WRITES.push('create ' + p); return Promise.resolve(); },
    update: function (d) { if (!DOCS[p]) return Promise.reject(new Error('NOT_FOUND')); applyUpdate(p, d); WRITES.push('update ' + p); return Promise.resolve(); },
    delete: function () { delete DOCS[p]; WRITES.push('delete ' + p); return Promise.resolve(); },
    collection: function (n) { return colOf(p + '/' + n); } };
}
function query(p, filters, order, lim) {
  return {
    select: function () { return query(p, filters, order, lim); },
    limit: function (n) { return query(p, filters, order, n); },
    offset: function () { return query(p, filters, order, lim); },
    startAfter: function () { return query(p, filters, order, lim); },
    where: function (f, op, v) { return query(p, filters.concat([[f, v, op]]), order, lim); },
    orderBy: function (f, dir) { return query(p, filters, [f, dir], lim); },
    get: function () {
      READS.push(p + '/*');
      var depth = p.split('/').length + 1;
      var docs = Object.keys(DOCS).filter(function (k) { return k.indexOf(p + '/') === 0 && k.split('/').length === depth; })
        .filter(function (k) { return filters.every(function (f) { return DOCS[k][f[0]] === f[1]; }); }).map(snapOf);
      if (order) docs.sort(function (a, b) { var x = String(a.data()[order[0]]), y = String(b.data()[order[0]]); return order[1] === 'desc' ? y.localeCompare(x) : x.localeCompare(y); });
      if (lim) docs = docs.slice(0, lim);
      return Promise.resolve({ docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); } });
    }
  };
}
function colOf(p) {
  var q = query(p, [], null, 0);
  q.doc = function (id) { return refOf(p + '/' + (id === undefined ? 'auto' + String(++AUTO).padStart(6, '0') : id)); };
  q.add = function (d) { var r = q.doc(); return r.set(d).then(function () { return r; }); };
  return q;
}
var FB = {
  db: {
    collection: function (n) { return colOf(n); },
    collectionGroup: function (n) { return query('**/' + n, [], null, 0); },
    getAll: function () { return Promise.resolve([].slice.call(arguments).filter(function (r) { return r && r.path; }).map(function (r) { READS.push(r.path); return snapOf(r.path); })); },
    batch: function () { var ops = []; return { set: function (r, d) { ops.push(function () { return r.set(d); }); }, update: function (r, d) { ops.push(function () { return r.update(d); }); },
      delete: function (r) { ops.push(function () { return r.delete(); }); }, commit: function () { return ops.reduce(function (c, f) { return c.then(f); }, Promise.resolve()); } }; },
    runTransaction: function (fn) { return fn({ get: function (r) { return r.get(); }, set: function (r, d, o) { r.set(d, o); }, update: function (r, d) { applyUpdate(r.path, d); WRITES.push('update ' + r.path); },
      create: function (r, d) { return r.create(d); }, delete: function (r) { r.delete(); } }); }
  },
  bucket: { name: 'qa-bucket', file: function (p) {
    return {
      save: function (buf, opts) { FILES[p] = { body: Buffer.from(buf), opts: opts }; WRITES.push('file ' + p); return Promise.resolve(); },
      download: function () { return FILES[p] ? Promise.resolve([FILES[p].body]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      exists: function () { return Promise.resolve([!!FILES[p]]); },
      getMetadata: function () { return FILES[p] ? Promise.resolve([{}]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      delete: function () { delete FILES[p]; return Promise.resolve(); },
      createReadStream: function () { var s = new stream.PassThrough(); setImmediate(function () { if (FILES[p]) s.end(FILES[p].body); else s.emit('error', new Error('No such object')); }); return s; }
    };
  }, getFiles: function () { return Promise.resolve([[]]); } },
  /* "Bearer <name>" is <name>@timesinternet.in; one with an @ is that address */
  auth: { verifyIdToken: function (t) {
    var email = t.indexOf('@') !== -1 ? t : t + '@timesinternet.in';
    return Promise.resolve({ uid: 'u-' + t.replace(/[^a-z0-9]/gi, ''), email: email, email_verified: true, firebase: { sign_in_provider: 'google.com' } });
  } }
};
var FIREBASE = require.resolve('./firebase');
require.cache[FIREBASE] = { id: FIREBASE, filename: FIREBASE, loaded: true, children: [], paths: [], exports: { getFirebase: function () { return FB; } } };

var api = require('./api');
var AC = require('./access-control');

/* the people: two with Books only (a company account, a Designer; an invited Google account, a Content editor), an
   Editor who is also a Designer, the admin */
var BO = 'bo.designer', BO2 = 'bo.content@gmail.com', ED = 'ed.itor', ADMIN = 'sachitanand.rai';
DOCS['config/access'] = { stored: true, defaultRole: 'editor', members: {
  'sachitanand.rai@timesinternet.in': { role: 'admin', portals: ['*'] },
  'bo.designer@timesinternet.in': { role: 'books', books: 'designer' },
  'bo.content@gmail.com': { role: 'books', books: 'content', portals: ['*'], sections: ['*'] },
  'ed.itor@timesinternet.in': { role: 'editor', portals: ['*'], books: 'designer' } } };
/* an event of each kind a Books-only person must never see: a draft, a live one; a speaker of it */
var CREATED = '2026-10-01T09:00:00.000Z';
DOCS['events/bo-draft'] = { name: 'Draft Summit', portal: 'cio', createdAt: CREATED, createdBy: 'ed.itor@timesinternet.in', updatedAt: CREATED, status: 'draft', published: false };
DOCS['events/bo-live'] = { name: 'Live Summit', portal: 'cio', createdAt: CREATED, createdBy: 'ed.itor@timesinternet.in', updatedAt: CREATED, status: 'published', published: true };
DOCS['events/bo-draft/speakers/s1'] = { name: 'Asha Rao', status: 'confirmed' };

function call(method, url, body, token, extraHeaders) {
  return new Promise(function (resolve) {
    var raw = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    var headers = Object.assign({ host: 'cms.example', 'x-forwarded-for': '10.9.0.' + Math.floor(Math.random() * 250) }, token ? { authorization: 'Bearer ' + token } : {},
      body == null ? {} : { 'content-type': 'application/json' }, extraHeaders || {});
    var req = { method: method, url: url, headers: headers, socket: {}, rawBody: raw };
    req.on = function () { return req; }; req.resume = function () {};
    var chunks = [], out = { status: 200, headers: {} }, done = false;
    var res = new stream.Writable({ write: function (c, e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    res.headersSent = false;
    res.setHeader = function (k, v) { out.headers[k.toLowerCase()] = v; };
    res.getHeader = function (k) { return out.headers[k.toLowerCase()]; };
    res.removeHeader = function (k) { delete out.headers[k.toLowerCase()]; };
    res.writeHead = function (s, h) { out.status = s; res.headersSent = true; Object.keys(h || {}).forEach(function (k) { out.headers[k.toLowerCase()] = h[k]; }); return res; };
    res.on('finish', function () {
      if (done) return; done = true;
      out.body = Buffer.concat(chunks);
      try { out.json = JSON.parse(out.body.toString('utf8')); } catch (e) { out.json = null; }
      resolve(out);
    });
    /* a route that never answers is a failure of its own, not a hang of the test */
    setTimeout(function () { if (!done) { done = true; resolve({ status: 0, timeout: true }); } }, 4000);
    try { api.handleApi(req, res); } catch (e) { if (!done) { done = true; resolve({ status: -1, error: String(e && e.message) }); } }
  });
}
function q(url, sep) { return url + (url.indexOf('?') === -1 ? '?' : '&') + 'eventId=bo-draft&id=x&portal=cio' + (sep || ''); }

/* every route of the router's table, and its event records (/api/event/<name>), read from lib/api.js itself */
function routesOfApi() {
  var s = read('functions/lib/api.js');
  var a = s.indexOf('var ROUTES = {'), b = s.indexOf('\n};', a), block = s.slice(a, b), out = [], m;
  var re = /'(GET|POST|PUT|PATCH|DELETE|HEAD) (\/api\/[^']+)':/g;
  while ((m = re.exec(block))) out.push([m[1], m[2]]);
  var ra = s.indexOf('var RESOURCES = {'), rb = s.indexOf('\n};', ra), rblock = s.slice(ra, rb), names = [];
  var r2 = /^  '([a-z-]+)': subcollectionRoutes/mg; while ((m = r2.exec(rblock))) names.push(m[1]);
  var r3 = /RESOURCES\['([a-z-]+)'\] =/g; while ((m = r3.exec(s))) names.push(m[1]);
  names.forEach(function (n) { ['GET', 'POST', 'PATCH', 'DELETE'].forEach(function (verb) { out.push([verb, '/api/event/' + n]); }); });
  return { routes: out, resources: names };
}
function isPublicApi(p) { return p === '/api/register' || p === '/api/track' || p.indexOf('/api/public/') === 0; }

(async function () {
  /* ================= 1. through the router ================= */
  var r = await call('GET', '/api/books/me', null, BO);
  check('1 Books only (Designer): GET /api/books/me 200, a Designer', r.status === 200 && r.json.role === 'designer' && r.json.canDesign === true, r.json);
  r = await call('GET', '/api/books/me', null, BO2);
  check('1 …an invited Google account with Books only (Content editor): 200, a Content editor', r.status === 200 && r.json.role === 'content' && r.json.canDesign === false, r.json);
  r = await call('GET', '/api/books/list', null, BO);
  check('1 …GET /api/books/list 200', r.status === 200 && Array.isArray(r.json.books), r.json);
  var book = { id: 'bo-book-1', name: 'Coffee Table', status: 'draft', category: 'Heritage', subtitle: '', unit: 'mm', dimensions: { widthMm: 210, heightMm: 297 },
    designSystem: {}, masterPages: [], pages: [{ id: 'p1', orderIndex: 0, label: 'Cover', role: 'cover', backgroundColor: '#fff', elements: [] }], manuscript: null, assets: [] };
  r = await call('PUT', '/api/books/book', { book: book, baseRev: null }, BO);
  check('1 …a Designer with Books only starts a book: 200', r.status === 200 && r.json.rev >= 1, r.json);
  r = await call('GET', '/api/books/list', null, BO2);
  check('1 …and the Content editor sees it in the list', r.status === 200 && r.json.books.some(function (b) { return b.id === 'bo-book-1' && b.updatedBy === 'bo.designer@timesinternet.in'; }), r.json);
  r = await call('GET', '/api/books/list?eventId=no-such-event&portal=hr', null, BO);
  var r1b = await call('POST', '/api/books/presence', { bookId: 'bo-book-1', pageId: 'p1', eventId: 'bo-draft', slug: 'no-such-event', portal: 'hr' }, BO);
  check('1 …portals do not apply to Books only: a Books call that names an event or a portal is not refused for it (nor answered 503)',
    r.status === 200 && r1b.status === 200, [r.status, r.json, r1b.status, r1b.json]);
  r = await call('GET', '/api/access/me', null, BO);
  check('1 GET /api/access/me: 200, role books, its label and Books role, nothing of the events side', r.status === 200 && r.json.you.role === 'books' && r.json.you.label === 'Books only' &&
    r.json.you.books === 'designer' && !r.json.portals && !r.json.members && !r.json.sections && JSON.stringify(r.json.you.portals) === '[]', r.json);

  /* every other route: 403 books-only before anything is read or written */
  var all = routesOfApi(), wrong = [], publicSeen = [], counted = 0;
  check('1 the router\'s table was read (routes and event records)', all.routes.length > 150 && all.resources.indexOf('speakers') !== -1 && all.resources.indexOf('leads') !== -1, all.routes.length);
  var body = { eventId: 'bo-draft', sourceEventId: 'bo-live', id: 'x', name: 'Taken', message: 'hello', email: 'x@example.com', role: 'admin', books: 'designer' };
  for (var i = 0; i < all.routes.length; i++) {
    var verb = all.routes[i][0], p = all.routes[i][1];
    if (p.indexOf('/api/books/') === 0 || (p === '/api/access/me' && verb === 'GET')) continue;
    if (isPublicApi(p)) { publicSeen.push(verb + ' ' + p); continue; }
    var w0 = WRITES.length, a0 = AI_ASKS.length, n0 = NETWORK.length;
    var out = await call(verb, q(p), verb === 'GET' || verb === 'HEAD' ? null : body, BO);
    counted++;
    var ok = out.status === 403 && out.json && out.json.code === 'books-only' && out.json.error === 'Your access is to Books only.' &&
      WRITES.length === w0 && AI_ASKS.length === a0 && NETWORK.length === n0;
    if (!ok) wrong.push(verb + ' ' + p + ' -> ' + out.status + ' ' + (out.json ? JSON.stringify(out.json).slice(0, 120) : out.timeout ? 'no answer' : ''));
  }
  check('1 EVERY other /api/ route of the router (' + counted + '): 403 books-only, "Your access is to Books only.", nothing written, no AI, no network', !wrong.length && counted > 150, wrong);
  /* the same for the content editor, on a sample */
  var sample2 = [['GET', '/api/events'], ['GET', '/api/event'], ['GET', '/api/people/speakers'], ['GET', '/api/access'], ['POST', '/api/dash-bot'], ['GET', '/api/chat/history'],
    ['POST', '/api/chat/turn'], ['GET', '/api/event/speakers'], ['GET', '/api/event/registrations'], ['GET', '/api/promo/kit'], ['GET', '/api/settings/approvals'], ['POST', '/api/access/member']];
  var wrong2 = [];
  for (var j = 0; j < sample2.length; j++) {
    var o2 = await call(sample2[j][0], q(sample2[j][1]), sample2[j][0] === 'GET' ? null : body, BO2);
    if (!(o2.status === 403 && o2.json && o2.json.code === 'books-only')) wrong2.push(sample2[j].join(' ') + ' -> ' + o2.status);
  }
  check('1 …the Content editor with Books only too: events, an event, people, the access list, ETB2B AI, the chat, speakers, registrations, promotions, settings', !wrong2.length, wrong2);
  check('1 …and nothing about an event was ever read for them', !READS.some(function (x) { return /^events\//.test(x); }), READS.filter(function (x) { return /^events\//.test(x); }).slice(0, 10));
  check('1 …(the needs say the same: only reading one\'s own access and Books are below Viewer)', AC.needFor('POST', '/api/access/me') === 'admin' && AC.needFor('GET', '/api/access/me') === 'books');
  var other = await call('GET', '/api/no-such-route', null, BO);
  check('1 …an address that is no route: 404, as for anyone', other.status === 404, other.status);

  /* the public routes: as for anyone signed out — a draft's site data and forms stay closed, a live one is open */
  check('1 the public routes were seen in the table', publicSeen.indexOf('GET /api/public/site-data') !== -1 && publicSeen.indexOf('POST /api/register') !== -1, publicSeen);
  var sd = await call('GET', '/api/public/site-data?eventId=bo-draft', null, BO), sdOut = await call('GET', '/api/public/site-data?eventId=bo-draft', null, null),
    sdEd = await call('GET', '/api/public/site-data?eventId=bo-draft', null, ED);
  check('1 a draft\'s site data: 404 for Books only, as for anyone signed out (an Editor of the event gets it)', sd.status === 404 && sdOut.status === 404 && sdEd.status === 200, [sd.status, sdOut.status, sdEd.status]);
  var fm = await call('GET', '/api/public/forms?eventId=bo-draft', null, BO), fmOut = await call('GET', '/api/public/forms?eventId=bo-draft', null, null);
  check('1 …its forms: the same as signed out', fm.status === fmOut.status && fm.status === 404, [fm.status, fmOut.status]);
  var live = await call('GET', '/api/public/site-data?eventId=bo-live', null, BO), liveOut = await call('GET', '/api/public/site-data?eventId=bo-live', null, null);
  check('1 a live site\'s data: the same for Books only as for anyone', live.status === liveOut.status && live.status === 200, [live.status, liveOut.status]);
  var pv = await call('GET', '/preview/bo-draft', null, BO);
  check('1 the preview page of a draft: sent to sign-in, as anyone not on the team (the gate sends Books only to /books.html first)', pv.status === 302 && /^\/\?next=/.test(pv.headers.location || ''), [pv.status, pv.headers.location]);

  /* the Designer and Content editor with an events role are unchanged */
  r = await call('GET', '/api/events', null, ED);
  check('1 an Editor (and Designer) still lists the events', r.status === 200 && Array.isArray(r.json.items), r.status);
  r = await call('GET', '/api/books/me', null, ED);
  check('1 …and opens Books as a Designer', r.status === 200 && r.json.role === 'designer', r.json);

  /* ================= 2. auth.js: where each role lands ================= */
  var AUTH = read('auth.js');
  function runAuth(pathname, answer) {
    var replaced = [], assigned = [], fetched = [], user = { email: 'person@timesinternet.in', displayName: 'Person', getIdToken: function () { return Promise.resolve('tok'); } };
    var authObj = { currentUser: user, onIdTokenChanged: function () {}, onAuthStateChanged: function (cb) { setImmediate(function () { cb(user); }); } };
    var docEl = { setAttribute: function () {}, getAttribute: function () { return null; }, style: {} };
    var sb = {
      document: { readyState: 'complete', addEventListener: function () {}, querySelectorAll: function () { return []; }, getElementById: function () { return null; },
        documentElement: docEl, cookie: '', head: { appendChild: function () {} }, body: { appendChild: function () {} }, dispatchEvent: function () {},
        createElement: function () { return { setAttribute: function () {}, appendChild: function () {}, style: {}, classList: { add: function () {} } }; } },
      location: { pathname: pathname, search: '', hash: '', href: 'https://cms.example' + pathname, origin: 'https://cms.example', protocol: 'https:',
        replace: function (u) { replaced.push(u); }, assign: function (u) { assigned.push(u); } },
      sessionStorage: { getItem: function () { return null; }, setItem: function () {} },
      fetch: function (u) { fetched.push(String(u)); return Promise.resolve({ status: answer ? 200 : 500, ok: !!answer, json: function () { return Promise.resolve(answer); } }); },
      URL: URL, URLSearchParams: URLSearchParams, Headers: function () { var h = {}; this.set = function (k, v) { h[k] = v; }; this.has = function (k) { return k in h; }; },
      CustomEvent: function () {}, atob: function (s) { return Buffer.from(s, 'base64').toString('binary'); }, console: console, Promise: Promise,
      setTimeout: function (f, ms) { return ms > 1000 ? 0 : setTimeout(f, ms); }, clearTimeout: clearTimeout, setInterval: function () { return 0; }, clearInterval: function () {}
    };
    sb.window = sb; sb.self = sb; sb.addEventListener = function () {}; sb.removeEventListener = function () {};
    sb.firebase = { apps: [{}], initializeApp: function () {}, auth: function () { return authObj; } };
    vm.runInNewContext(AUTH, sb);
    return new Promise(function (resolve) { setTimeout(function () { resolve({ RA: sb.RevampAuth, replaced: replaced, assigned: assigned, fetched: fetched, hidden: docEl.style.visibility === 'hidden' }); }, 60); });
  }
  var BOOKS_ME = { you: { email: 'person@timesinternet.in', role: 'books', label: 'Books only', books: 'designer', portals: [], sections: [] }, canManage: false };
  var EDITOR_ME = { you: { email: 'person@timesinternet.in', role: 'editor', label: 'Editor', books: 'designer', portals: ['*'], sections: ['*'] }, canManage: false };
  var a1 = await runAuth('/Event_Listing.html', BOOKS_ME);
  var L = a1.RA && a1.RA.landingFor;
  check('2 auth.js offers landingFor and booksOnly', typeof L === 'function' && typeof a1.RA.booksOnly === 'function' && a1.RA.booksOnly(BOOKS_ME) && !a1.RA.booksOnly(EDITOR_ME) && !a1.RA.booksOnly(null));
  check('2 landing, Books only: always /books.html — whatever next says, unless next is in Books',
    L('books', null) === '/books.html' && L('books', '/Event_Listing.html') === '/books.html' && L('books', '/edit-event.html?event=x#content/speakers') === '/books.html' &&
    L('books', '/settings.html') === '/books.html' && L('books', '/books.html') === '/books.html' && L('books', '/books.html?book=b1#p2') === '/books.html?book=b1#p2' &&
    L('books', '/books.html.evil') === '/books.html' && L('books', '/books/app.js') === '/books.html');
  check('2 landing, every events role: as today (next, else the events list); a Viewer with a Books role too',
    ['admin', 'approver', 'editor', 'viewer'].every(function (role) { return L(role, null) === '/Event_Listing.html' && L(role, '/edit-event.html?event=x') === '/edit-event.html?event=x' && L(role, '/books.html') === '/books.html'; }) &&
    L('', null) === '/Event_Listing.html' && L('', '/people.html') === '/people.html');
  check('2 Books only on another CMS page (one the browser kept): hidden and sent to /books.html', a1.replaced.length === 1 && a1.replaced[0] === '/books.html' && a1.hidden && a1.fetched.some(function (u) { return /\/api\/access\/me$/.test(u); }), a1);
  var cms = ['/edit-event.html', '/settings.html', '/people.html', '/create-event.html', '/custom_editor.html', '/marketing.html', '/preview/bo-draft'], sentOn = [];
  for (var c = 0; c < cms.length; c++) { var ac = await runAuth(cms[c], BOOKS_ME); sentOn.push(ac.replaced[0] === '/books.html' ? 'books' : cms[c]); }
  check('2 …on each of them', sentOn.every(function (x) { return x === 'books'; }), sentOn);
  var a2 = await runAuth('/books.html', BOOKS_ME);
  check('2 …but not on books.html itself', a2.replaced.length === 0 && !a2.hidden, a2.replaced);
  var a3 = await runAuth('/e/bo-live', BOOKS_ME), a3b = await runAuth('/speakers/asha-rao', BOOKS_ME);
  check('2 …nor on a public page (a published site, a speaker\'s page)', a3.replaced.length === 0 && a3b.replaced.length === 0, [a3.replaced, a3b.replaced]);
  var a4 = await runAuth('/Event_Listing.html', EDITOR_ME);
  check('2 an Editor stays on the events list', a4.replaced.length === 0 && a4.assigned.length === 0 && !a4.hidden, a4.replaced);
  var a5 = await runAuth('/Event_Listing.html', null);
  check('2 access that cannot be read: nothing is decided on it (the server\'s gate still decides)', a5.replaced.length === 0, a5.replaced);
  check('2 auth.js is ES5 where it matters: no arrow functions, let or const', !/=>|\blet\s|\bconst\s/.test(AUTH.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));
  check('2 the account menu: "Books only · Designer", and no Access & settings for Books only (nor anyone without Events)', /function roleWords\(a\)/.test(AUTH) &&
    /if \(noEvents\(a\) && settings\.parentNode\)/.test(AUTH) && /if \(!noEvents\(knownAccess\)\) pop\.appendChild\(settings\)/.test(AUTH) &&
    /function noEvents\(a\) \{\s*if \(booksOnly\(a\)\) return true;/.test(AUTH));
  /* PRODUCTS (the owner, 1 Dec 2026): someone without Events lands on, and is sent to, their first product */
  check('2 landing by products: a next in one of them kept, else the first product\'s page; an admin, or an answer without products, as before',
    L('editor', '/Event_Listing.html', ['speakers']) === '/people.html?kind=speakers' && L('editor', null, ['sponsors', 'books']) === '/people.html?kind=sponsors' &&
    L('viewer', '/people.html?kind=sponsors', ['sponsors']) === '/people.html?kind=sponsors' && L('editor', '/books.html', ['speakers', 'books']) === '/books.html' &&
    L('editor', '/edit-event.html?event=x', ['events']) === '/edit-event.html?event=x' && L('admin', '/x.html', ['speakers']) === '/x.html' && L('editor', '/x.html', null) === '/x.html');
  var SP_ME = { you: { email: 'person@timesinternet.in', role: 'editor', label: 'Editor', books: '', portals: ['*'], sections: ['*'], products: ['speakers'] }, canManage: false };
  var SO_ME = { you: { email: 'person@timesinternet.in', role: 'editor', label: 'Editor', books: '', portals: ['*'], sections: ['*'], products: ['sponsors', 'books'] }, canManage: false };
  var p1 = await runAuth('/Event_Listing.html', SP_ME), p2 = await runAuth('/people.html', SP_ME), p3 = await runAuth('/people.html', SO_ME), p4 = await runAuth('/books.html', SO_ME);
  check('2 a page of a product not given (one the browser kept): hidden and sent to their first product; their own pages stay',
    p1.replaced[0] === '/people.html?kind=speakers' && p1.hidden && p2.replaced.length === 0 && p3.replaced[0] === '/people.html?kind=sponsors' && p4.replaced.length === 0,
    [p1.replaced, p2.replaced, p3.replaced, p4.replaced]);
  check('2 RevampAuth.productOk follows the answer', p2.RA.productOk('speakers') && !p2.RA.productOk('events') && !p2.RA.productOk('sponsors') &&
    p2.RA.productOfUrl('/people.html?kind=sponsors') === 'sponsors' && p2.RA.labelOfUrl('/books.html') === 'Books');

  /* ================= 3. the sign-in page ================= */
  var INDEX = read('index.html');
  check('3 the sign-in page asks the role and products after signing in and lands with landingFor (next kept for everyone else)', /function roleNow\(\)/.test(INDEX) && /RevampAuth\.access\(\)/.test(INDEX) &&
    /RevampAuth\.landingFor\(you\.role, destination\(\), you\.products\)/.test(INDEX) && /location\.replace\(location\.origin \+ go\)/.test(INDEX));

  /* ================= 4. Settings › Access ================= */
  var SA = read('settings-access.js');
  var admin = AC.accessOf(AC._test.normalise(DOCS['config/access']), { email: 'sachitanand.rai@timesinternet.in', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
  var view = AC.publicView(AC._test.normalise(DOCS['config/access']), admin);
  var screen = (function () {
    var html = '', sent = [], els = {}, nodes = { role: [], product: [], books: [], edit: [] };
    var stub = function (id) { return els[id] || (els[id] = { id: id, hidden: false, checked: true, value: '', innerHTML: '', focus: function () {}, scrollIntoView: function () {}, setAttribute: function () {} }); };
    var box = function (name, value, checked) { return { name: name, value: value, checked: !!checked, disabled: false }; };
    var body = {
      querySelectorAll: function (s) {
        if (s === 'input[name="ac-role"], input[name="ac-product"]') return nodes.role.concat(nodes.product);
        if (s === 'input[name="ac-product"]:checked') return nodes.product.filter(function (x) { return x.checked; });
        if (s === 'input[name="ac-books"]') return nodes.books;
        if (s === '[data-edit]') return nodes.edit;
        return [];
      },
      querySelector: function (s) {
        if (s === 'input[name="ac-role"]:checked') return nodes.role.filter(function (x) { return x.checked; })[0] || null;
        if (s === 'input[name="ac-books"]:checked') return nodes.books.filter(function (x) { return x.checked; })[0] || null;
        return null;
      }
    };
    /* each render: the inputs as the page now draws them */
    Object.defineProperty(body, 'innerHTML', { get: function () { return html; }, set: function (v) {
      html = v; els = {};
      nodes.role = ['admin', 'approver', 'editor', 'viewer', 'blocked'].map(function (r) { return box('ac-role', r, new RegExp('name="ac-role" value="' + r + '" checked').test(v)); });
      nodes.product = ['events', 'speakers', 'sponsors', 'books'].map(function (p) { return box('ac-product', p, new RegExp('name="ac-product" value="' + p + '" checked').test(v)); });
      nodes.books = ['designer', 'content'].map(function (b) { return box('ac-books', b, new RegExp('name="ac-books" value="' + b + '" checked').test(v)); });
      var m, re = /data-edit="([^"]+)"/g; nodes.edit = [];
      while ((m = re.exec(v))) (function (email) { nodes.edit.push({ getAttribute: function () { return email; } }); })(m[1]);
    } });
    var d = JSON.parse(JSON.stringify(view));
    d.portals = [{ slug: 'cio', name: 'ETCIO' }];
    d.members = [{ email: 'sachitanand.rai@timesinternet.in', role: 'admin', label: 'Admin', portals: ['*'], sections: ['*'], books: 'designer' },
      { email: 'bo.designer@timesinternet.in', role: 'books', label: 'Books only', portals: [], sections: [], books: 'designer', products: ['books'] },
      { email: 'bo.content@gmail.com', role: 'books', label: 'Books only', portals: [], sections: [], books: 'content', products: ['books'] },
      { email: 'ed.itor@timesinternet.in', role: 'editor', label: 'Editor', portals: ['*'], sections: ['*'], books: 'designer', products: ['events', 'speakers', 'sponsors', 'books'] }];
    d.log = [{ action: 'changed', email: 'ed2@timesinternet.in', by: 'sachitanand.rai@timesinternet.in', at: '', before: { role: 'editor', portals: ['*'], sections: ['*'], books: 'designer' }, after: { role: 'books', portals: [], sections: [], books: 'designer' } },
      { action: 'added', email: 'bo.content@gmail.com', by: 'sachitanand.rai@timesinternet.in', at: '', before: null, after: { role: 'books', portals: [], sections: [], books: 'content' } },
      { action: 'changed', email: 'ed3@timesinternet.in', by: 'sachitanand.rai@timesinternet.in', at: '', before: { role: 'books', portals: [], sections: [], books: 'content' }, after: { role: 'editor', portals: ['*'], sections: ['*'], books: '' } }];
    var now = function (v) { return { then: function (ok) { ok(JSON.parse(JSON.stringify(v))); } }; };
    var Cb = { fmtDate: function () { return ''; }, errText: String, fetchAccess: function () { return now(d); }, saveAccessMember: function (m) { sent.push(m); return now(d); },
      renderLoadError: function () {} };
    try { vm.runInNewContext(SA, { window: { RevampCore: Cb }, document: { getElementById: function (id) { return id === 'ac-body' ? body : stub(id); } }, JSON: JSON, Object: Object }); } catch (e) { return { err: String(e && e.stack) }; }
    var first = html;
    var row = function (email) { var k = html.indexOf('data-edit="' + email + '"'); var s0 = html.lastIndexOf('<li class="ac-row', k); return html.slice(s0, html.indexOf('</li>', s0)); };
    var rows = { designer: row('bo.designer@timesinternet.in'), content: row('bo.content@gmail.com'), editor: row('ed.itor@timesinternet.in') };
    /* a new person: Books ticked alone */
    stub('ac-email').value = 'new.books@timesinternet.in';
    nodes.product.forEach(function (x) { x.checked = x.value === 'books'; });
    nodes.product[3].onchange && nodes.product[3].onchange();
    var shown = { portals: els['ac-portals'] && els['ac-portals'].hidden, note: els['ac-books-only-note'] && els['ac-books-only-note'].hidden, products: els['ac-products'] && els['ac-products'].hidden };
    els['ac-save'].onclick();
    var refusedMsg = els['ac-form-msg'].innerHTML, sentBefore = sent.length;
    nodes.books[1].checked = true;   // Content editor
    els['ac-save'].onclick();
    var afterSave = html;
    /* ticking Events again gives the portals back */
    nodes.product.forEach(function (x) { x.checked = x.value === 'books' || x.value === 'events'; });
    if (nodes.product[0].onchange) nodes.product[0].onchange();
    var back = { portals: els['ac-portals'] && els['ac-portals'].hidden, note: els['ac-books-only-note'] && els['ac-books-only-note'].hidden };
    /* changing a Books-only person: the form opens on Books alone */
    var editBtn = nodes.edit.filter(function (x) { return x.getAttribute() === 'bo.content@gmail.com'; })[0];
    if (editBtn) editBtn.onclick();
    var editForm = html;
    return { first: first, rows: rows, shown: shown, refusedMsg: refusedMsg, sentBefore: sentBefore, sent: sent, afterSave: afterSave, back: back, editForm: editForm };
  })();
  check('4 the screen ran', !screen.err, screen.err);
  check('4 Books only is no role to choose: it is Books ticked alone among the products (Events, Speakers, Sponsors, Books, in that order)', !screen.err && !/name="ac-role" value="books"/.test(screen.first) &&
    /Products they can open/.test(screen.first) && screen.first.indexOf('value="events"') < screen.first.indexOf('value="speakers"') &&
    screen.first.indexOf('value="sponsors"') < screen.first.indexOf('name="ac-product" value="books"'));
  check('4 the rows: "Books only · Designer", "Books only · Content editor" — no portals, sections or Books lines; others as before',
    !screen.err && /ac-chip ac-books">Books only · Designer</.test(screen.rows.designer) && /ac-chip ac-books">Books only · Content editor</.test(screen.rows.content) &&
    !/Sections:|Books:|every portal/.test(screen.rows.designer) && /Books: Designer/.test(screen.rows.editor) && /every portal/.test(screen.rows.editor), screen.rows);
  check('4 Books ticked alone: portals hidden, its note shown', !screen.err && screen.shown.portals === true && screen.shown.note === false && screen.shown.products === false, screen.shown);
  check('4 Save with no Books role: not sent, and says what to choose', !screen.err && screen.sentBefore === 0 && /Choose Designer or Content editor for their Books role\./.test(screen.refusedMsg), screen.refusedMsg);
  check('4 Save with Content editor: sends Books alone, no portals or sections, the Books role (the server makes it Books only)', !screen.err && screen.sent.length === 1 &&
    JSON.stringify(screen.sent[0]) === JSON.stringify({ email: 'new.books@timesinternet.in', name: '', role: 'editor', portals: [], sections: [], books: 'content', products: ['books'] }), screen.sent);
  check('4 …and says so: "Gave … access: Books only · Content editor."', !screen.err && /Gave new\.books@timesinternet\.in access: Books only · Content editor\.</.test(screen.afterSave), screen.afterSave.slice(0, 300));
  check('4 ticking Events again gives the portals back and drops the note', !screen.err && screen.back.portals === false && screen.back.note === true, screen.back);
  check('4 changing someone with Books only: the form opens on Books alone with their role, portals hidden, the note shown',
    !screen.err && /name="ac-product" value="books" checked/.test(screen.editForm) && !/name="ac-product" value="events" checked/.test(screen.editForm) &&
    /name="ac-books" value="content" checked/.test(screen.editForm) && /id="ac-portals" hidden/.test(screen.editForm) && /id="ac-books-only-note">/.test(screen.editForm), screen.editForm.slice(0, 200));
  check('4 the change log in words: to Books only, added as Books only, from Books only (Books given back to none)',
    !screen.err && /ed2@timesinternet\.in: Editor on every portal → Books only · Designer</.test(screen.first) && /Gave bo\.content@gmail\.com access: Books only · Content editor</.test(screen.first) &&
    /ed3@timesinternet\.in: Books only · Content editor → Editor on every portal \(Books: Content editor → No access\)</.test(screen.first), screen.first.slice(screen.first.indexOf('Changes to access'), screen.first.indexOf('Changes to access') + 900));
  var CSS = read('settings.css');
  check('4 settings.css: the chip, and the product blocks', /\.ac-chip\.ac-books\{/.test(CSS) && /\.ac-prod\.on\{/.test(CSS) && /\.ac-fbtn\[aria-pressed="true"\]\{/.test(CSS));

  /* ================= 5. the Books dashboard ================= */
  var DV = read('books-app/src/components/DashboardView.tsx'), APIT = read('books-app/src/services/api.ts');
  check('5 api.ts reads the EventSphere role from auth.js (RevampAuth.access, GET /api/access/me), null when unknown', /export async function loadAccess\(\)/.test(APIT) &&
    /booksOnly: role === 'books' \|\| products\.indexOf\('events'\) === -1/.test(APIT) && /access\?\(\): Promise/.test(APIT));
  check('5 the dashboard: without Events, links to the speaker or sponsor pages they have (Settings › Access products)',
    /const otherProducts = access !== null && access\.booksOnly/.test(DV) && /aria-label="Your other products"/.test(DV) && /access\.products\.includes\(id\)/.test(DV));
  check('5 the dashboard: no way back to the events for Books only (and none until it is known)', /const showEventsLink = access !== null && !access\.booksOnly;/.test(DV) &&
    /\{showEventsLink && \(\s*<a\s+href="\/Event_Listing\.html"/.test(DV) && (DV.match(/href="\/Event_Listing\.html"/g) || []).length === 1);
  check('5 …a welcome block: "Welcome, <first name>", the role in plain words and one line of what it means',
    /\{firstName \? `Welcome, \$\{firstName\}` : 'Welcome'\}/.test(DV) && /designer: 'You can start, design and export books\.'/.test(DV) &&
    /content: 'You can change pages, text, photos and charts, not the design\.'/.test(DV) && /designer: 'Designer', content: 'Content editor'/.test(DV));
  check('5 …the books at a glance (in progress, archived) and the last three they edited, each opening the book',
    />In progress</.test(DV) && />Archived</.test(DV) && /Your last edits/.test(DV) && /lastEditedBy\(projects, user \? user\.email : ''\)/.test(DV) &&
    /onClick=\{\(\) => onOpenProject\(p\.id\)\}/.test(DV));
  /* the two helpers themselves, run as written (their TypeScript types taken out) */
  var helpers = /export function firstNameOf[\s\S]*?\n}\n\/\*\* the last[\s\S]*?\n}\n/.exec(DV);
  var H = null;
  if (helpers) {
    var js = helpers[0].replace(/export /g, '').replace(/\(user: SignedInUser \| null\): string/, '(user)').replace(/\(projects: BookSummary\[\], email: string, n = 3\): BookSummary\[\]/, '(projects, email, n = 3)')
      .replace(/\(p\)/g, '(p)').replace(/\(a, b\)/g, '(a, b)');
    try { H = vm.runInNewContext(js + ';({ firstNameOf: firstNameOf, lastEditedBy: lastEditedBy })', {}); } catch (e) { H = { err: String(e) }; }
  }
  check('5 firstNameOf: the first name, or from the address, or nothing', H && !H.err && H.firstNameOf({ displayName: 'Asha Rao', email: 'x@y.z' }) === 'Asha' &&
    H.firstNameOf({ displayName: '', email: 'asha.rao@timesinternet.in' }) === 'Asha' && H.firstNameOf({ displayName: '', email: '' }) === '' && H.firstNameOf(null) === '', H);
  var list = [{ id: 'a', updatedBy: 'me@x.in', updatedAt: '2026-11-01' }, { id: 'b', updatedBy: 'other@x.in', updatedAt: '2026-11-29' }, { id: 'c', updatedBy: 'ME@x.in', updatedAt: '2026-11-20' },
    { id: 'd', updatedBy: 'me@x.in', updatedAt: '2026-11-25' }, { id: 'e', updatedBy: 'me@x.in', updatedAt: '2026-10-01' }];
  check('5 lastEditedBy: their last three saves, newest first, by address in any case', H && !H.err && H.lastEditedBy(list, 'me@x.in').map(function (x) { return x.id; }).join() === 'd,c,a' &&
    H.lastEditedBy(list, '').length === 0, H && !H.err && H.lastEditedBy(list, 'me@x.in'));
  check('5 no bare "ET" in the new words', !/\bET\b/.test(DV.replace(/ETB2B/g, '')) && !/\bET\b/.test(SA.replace(/ETB2B|ETCIO/g, '').replace(/\/\*[\s\S]*?\*\//g, '')));

  process.stdout.write('books-only: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { process.stderr.write('CRASH ' + (e && e.stack || e) + '\n'); process.exit(1); });
