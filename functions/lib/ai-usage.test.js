/* node functions/lib/ai-usage.test.js — API usage (the owner, 15 Dec 2026: "can you create an API usage section which
   will record my API consumption in realtime. this section will be only visible on sachitanand.rai@timesinternet.in"),
   against an in-memory Firestore through the real router (lib/api.js handleApi), the real gate (lib/access.js) and the
   real page server (lib/web-server.js):
     1. the record (lib/ai-ledger.js): the document of a call; nothing at all where there is no database; never throws,
        never awaited (written after the call has answered); claude.js and gemini.js write one each, logging as before;
     2. who: the owner alone, signed in with Google and verified — everyone else gets exactly what an address that does
        not exist gets (404), Books only the 403 every other address gives them; the dashboard's flag (you.aiUsage) and
        the page itself the same; the local test override only off Cloud Run;
     3. adding up and the answer: totals, steps in words, events by name, people, models, the feed, the bars;
     4. reads kept bounded: only new calls on every ask, nothing within 2 seconds, the window moving with the days, a
        month that has ended added up once and kept (only once it has settled);
     5. the backfill (tools/ai-usage-backfill.js): what is written, what is skipped, written twice = written once.
   No network (a loopback stand-in for the providers), no real project. Exits 1 on any failure. */
'use strict';

var fs = require('fs');
var path = require('path');
var http = require('http');
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 700) : '') + '\n');
}
var realLog = console.log, realError = console.error;
var said = [];
['log', 'info', 'warn', 'error'].forEach(function (k) { console[k] = function () { said.push(Array.prototype.join.call(arguments, ' ')); }; });
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function tick() { return new Promise(function (r) { setImmediate(function () { setImmediate(r); }); }); }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* a computer with no database and not Cloud Run, whatever the shell running this has set */
delete process.env.FIREBASE_STORAGE_BUCKET;
delete process.env.K_SERVICE;
delete process.env.AI_CALLS_COL_PREFIX;
delete process.env.AI_USAGE_LOCAL_VIEWER;
delete process.env.ACCESS_CONFIG_DOC;
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';

/* ---------- an in-memory Firestore: ordered queries, pages, selects, getAll, batches, and every document read counted ---------- */
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function makeDb() {
  var docs = Object.create(null), seq = 0;
  var reads = { total: 0, byCol: Object.create(null) };
  var faults = { set: null, collection: null };
  function colOf(p) { return p.split('/').slice(0, -1).join('/'); }
  function counted(col, n) { reads.total += n; reads.byCol[col] = (reads.byCol[col] || 0) + n; }
  function snapOf(p, fields) {
    var d = docs[p];
    function data() {
      if (!d) return undefined;
      if (!fields) return clone(d);
      var o = {}; fields.forEach(function (f) { if (f in d) o[f] = clone(d[f]); }); return o;
    }
    return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: data, get: function (k) { return d ? d[k] : undefined; }, _path: p, _raw: d };
  }
  function docRef(p) {
    return {
      id: p.split('/').pop(), path: p,
      get: function () { counted(colOf(p), 1); return Promise.resolve(snapOf(p)); },
      set: function (data, o) {
        if (faults.set) return Promise.reject(faults.set);
        docs[p] = o && o.merge ? Object.assign(docs[p] || {}, clone(data)) : clone(data);
        return Promise.resolve();
      },
      delete: function () { delete docs[p]; return Promise.resolve(); }
    };
  }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function query(col, st) {
    function next(o) { return query(col, Object.assign({}, st, o)); }
    return {
      path: col,
      doc: function (id) { return docRef(col + '/' + (id || ('auto' + String(++seq).padStart(4, '0')))); },
      where: function (field, op, value) { return next({ filters: st.filters.concat([{ field: field, op: op, value: value }]) }); },
      orderBy: function (field) { return next({ order: field }); },
      startAfter: function (s) { return next({ after: { v: s._raw ? s._raw[st.order] : undefined, id: s.id } }); },
      limit: function (n) { return next({ lim: n }); },
      select: function () { return next({ sel: Array.prototype.slice.call(arguments) }); },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return colOf(k) === col; }).filter(function (k) {
          var d = docs[k];
          return st.filters.every(function (f) {
            var v = d[f.field];
            if (v === undefined) return false;
            return f.op === '>=' ? v >= f.value : f.op === '<' ? v < f.value : f.op === '>' ? v > f.value : f.op === '<=' ? v <= f.value : f.op === '==' ? v === f.value : false;
          });
        });
        if (st.order) {
          list = list.filter(function (k) { return docs[k][st.order] !== undefined; });
          list.sort(function (x, y) { return cmp(docs[x][st.order], docs[y][st.order]) || cmp(x.split('/').pop(), y.split('/').pop()); });
          if (st.after) {
            list = list.filter(function (k) { var v = docs[k][st.order], id = k.split('/').pop(); return v > st.after.v || (v === st.after.v && id > st.after.id); });
          }
        }
        if (st.lim != null) list = list.slice(0, st.lim);
        counted(col, Math.max(1, list.length));   /* Firestore bills a query that finds nothing as one read */
        var snaps = list.map(function (k) { return snapOf(k, st.sel); });
        return Promise.resolve({ docs: snaps, size: snaps.length, empty: !snaps.length, forEach: function (f) { snaps.forEach(f); } });
      }
    };
  }
  var db = {
    collection: function (n) { if (faults.collection) throw faults.collection; return query(n, { filters: [], order: null, after: null, lim: null, sel: null }); },
    getAll: function () {
      var args = Array.prototype.slice.call(arguments);
      var opts = args.length && !args[args.length - 1].path ? args.pop() : null;
      var fields = opts && opts.fieldMask;
      args.forEach(function (r) { counted(colOf(r.path), 1); });
      return Promise.resolve(args.map(function (r) { return snapOf(r.path, fields); }));
    },
    batch: function () {
      var ops = [];
      var b = { set: function (r, d, o) { ops.push(function () { return r.set(d, o); }); return b; }, delete: function (r) { ops.push(function () { return r.delete(); }); return b; },
        commit: function () { return Promise.all(ops.map(function (f) { return f(); })).then(function () {}); } };
      return b;
    }
  };
  return {
    db: db, docs: docs, reads: reads, faults: faults,
    count: function (col) { return Object.keys(docs).filter(function (k) { return colOf(k) === col; }).length; },
    of: function (col) { return Object.keys(docs).filter(function (k) { return colOf(k) === col; }).map(function (k) { return Object.assign({ id: k.split('/').pop() }, docs[k]); }); },
    resetReads: function () { reads.total = 0; reads.byCol = Object.create(null); }
  };
}

/* "Bearer <name>" signs in as <name>@timesinternet.in (with Google, verified); a token with an @ is that address;
   "pw:<name>" is an email/password sign-in; "unverified:<name>" an address Google has not verified; "bad" fails */
var auth = { verifyIdToken: function (t) {
  if (t === 'bad') return Promise.reject(new Error('bad token'));
  var provider = /^pw:/.test(t) ? 'password' : 'google.com', verified = !/^unverified:/.test(t);
  var name = t.replace(/^(pw|unverified):/, '');
  var email = name.indexOf('@') !== -1 ? name : name + '@timesinternet.in';
  return Promise.resolve({ email: email, uid: 'u-' + name.replace(/[^a-z0-9]/gi, ''), email_verified: verified, firebase: { sign_in_provider: provider } });
} };
var MAIN = makeDb();
var FB = { db: MAIN.db, auth: auth, bucket: { name: 'b', file: function () { return { download: function () { return Promise.reject(Object.assign(new Error('none'), { code: 404 })); }, save: function () { return Promise.resolve(); } }; } } };
var getFirebaseCalls = 0;
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true,
  exports: { getFirebase: function () { getFirebaseCalls++; return FB; } } };

var ledger = require('./ai-ledger');
var U = require('./ai-usage');
var AC = require('./access-control');
var api = require('./api');
var access = require('./access');
var web = require('./web-server');
var backfill = require(path.join(ROOT, 'tools', 'ai-usage-backfill.js'));
var T = U._test;

var OWNER = 'sachitanand.rai@timesinternet.in';
function g(email, extra) { return Object.assign({ email: email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }, extra || {}); }
function cl(o) { return Object.assign({ at: 'claude', kind: 'json', route: 'chat-edit', eventId: 'ev1', user: 'asha@timesinternet.in', model: 'claude-sonnet-5-5', mode: 'strict', code: 'ok', ms: 1200, attempts: 1, promptChars: 900, promptTokens: 1000, outputTokens: 200, costUsd: 0.006 }, o || {}); }
function gm(o) { return Object.assign({ at: 'gemini', kind: 'image', route: 'pictures', eventId: 'ev2', user: 'meera@timesinternet.in', model: 'gemini-3-pro-image-preview', code: 'ok', ms: 9000, attempts: 1, promptChars: 400, promptTokens: 300, outputTokens: 1290, thoughtTokens: 100, totalTokens: 1690 }, o || {}); }
/* one call, as the ledger writes it; -> its id */
function put(F, at, line, where) {
  var d = ledger.docOf(line, at, where || 'live');
  var id = ledger.idFor(d.at);
  F.docs[ledger.callsCol() + '/' + id] = d;
  return id;
}
function q(s) { return new URLSearchParams(s || ''); }

/* a request through the router (as access-control.test.js) */
function call(method, url, token, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var headers = { host: 'localhost', 'x-forwarded-for': '10.9.0.' + Math.floor(Math.random() * 250) };
    if (token) headers.authorization = 'Bearer ' + token;
    if (opts.cookie) headers.cookie = opts.cookie;
    var req = { method: method, url: url, headers: headers, socket: {}, rawBody: Buffer.from('') };
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, h) { res.statusCode = s; Object.keys(h || {}).forEach(function (k) { res.headers[k.toLowerCase()] = h[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) { var t = b ? String(b) : ''; var j = null; try { j = JSON.parse(t); } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: t, headers: res.headers }); }
    };
    if (opts.gate) access.gate(req, res, function () { api.handleApi(req, res); });
    else api.handleApi(req, res);
  });
}
/* a page through the page server, with the gate's answer (req.user) given */
function page(url, user) {
  var serve = web.handler({ guard: function (req, res, next) { if (user) req.user = user; next(); }, handleApi: function (req, res) { res.writeHead(299); res.end('api'); } });
  return new Promise(function (resolve) {
    var out = { status: 0, headers: {}, body: '' };
    var res = { headersSent: false,
      setHeader: function (k, v) { out.headers[String(k).toLowerCase()] = v; },
      writeHead: function (s, h) { out.status = s; Object.keys(h || {}).forEach(function (k) { out.headers[k.toLowerCase()] = h[k]; }); this.headersSent = true; },
      end: function (b) { out.body = b == null ? '' : String(b); resolve(out); } };
    serve({ url: url, method: 'GET', headers: {}, on: function () {}, socket: {} }, res);
  });
}

/* the stand-in for Claude: one whole answer, streamed */
function sse(events) { return events.map(function (e) { return 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n'; }).join(''); }
var CLAUDE_ANSWER = sse([
  { type: 'message_start', message: { id: 'msg_1', role: 'assistant', content: [], usage: { input_tokens: 21, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"a":"b"}' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } },
  { type: 'message_stop' }
]);
var stub = http.createServer(function (req, res) {
  req.on('data', function () {});
  req.on('end', function () { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(CLAUDE_ANSWER); });
});
var SCHEMA = { type: 'OBJECT', properties: { a: { type: 'STRING', description: 'a word', minLength: 1, maxLength: 80 } }, required: ['a'], propertyOrdering: ['a'] };

(async function () {
  /* ================= 1. the record ================= */
  var d = ledger.docOf(cl({ cacheTokens: 50 }), '2026-12-15T05:00:00.000Z', 'live');
  check('1 a Claude call: provider, model, step, event, person, tokens (cache counted in), cost, where', d && d.provider === 'claude' && d.model === 'claude-sonnet-5-5' && d.kind === 'json' &&
    d.route === 'chat-edit' && d.eventId === 'ev1' && d.user === 'asha@timesinternet.in' && d.inputTokens === 1050 && d.outputTokens === 200 && d.usd === 0.006 &&
    d.pictures === 0 && d.ok === true && d.code === 'ok' && d.where === 'live' && d.at === '2026-12-15T05:00:00.000Z' && d.day === '2026-12-15' && d.attempts === 1 && d.mode === 'strict', d);
  d = ledger.docOf(gm(), '2026-12-15T05:00:00Z', 'local');
  check('1 a Gemini picture: counted, its thinking with its answer, never priced (no invented Gemini price)', d && d.provider === 'gemini' && d.kind === 'image' && d.pictures === 1 &&
    d.usd === null && d.inputTokens === 300 && d.outputTokens === 1390 && d.where === 'local', d);
  d = ledger.docOf(gm({ code: 'ai-blocked' }), '2026-12-15T05:00:00Z', 'live');
  check('1 a picture that was refused: a failed call, no picture', d && d.ok === false && d.code === 'ai-blocked' && d.pictures === 0, d);
  d = ledger.docOf(gm({ kind: 'json', costUsd: 5 }), '2026-12-15T05:00:00Z', 'live');
  check('1 Gemini words: no picture, and a price on the line is not taken for Gemini', d && d.pictures === 0 && d.usd === null && d.kind === 'json', d);
  d = ledger.docOf(cl({ costUsd: undefined, code: 'ai-truncated', outputTokens: 8000 }), '2026-12-15T05:00:00Z', 'live');
  check('1 a Claude call with no cost on its line: unpriced (null), its tokens kept, failed', d && d.usd === null && d.outputTokens === 8000 && d.ok === false, d);
  check('1 not written: a call that never went out (attempts 0), another kind of line, no time, nothing', ledger.docOf(cl({ attempts: 0 }), '2026-12-15T05:00:00Z', 'live') === null &&
    ledger.docOf({ at: 'figma', attempts: 1 }, '2026-12-15T05:00:00Z', 'live') === null && ledger.docOf(cl(), 'not a time', 'live') === null &&
    ledger.docOf(null, '2026-12-15T05:00:00Z') === null && ledger.docOf('claude', '2026-12-15T05:00:00Z') === null);
  check('1 the day is the day in India', ledger.istDay('2026-12-14T18:29:59.999Z') === '2026-12-14' && ledger.istDay('2026-12-14T18:30:00.000Z') === '2026-12-15' && ledger.istDay('x') === '');
  check('1 where: only live, log or local', ledger.docOf(cl(), '2026-12-15T05:00:00Z', 'elsewhere').where === 'local' && ledger.docOf(cl(), '2026-12-15T05:00:00Z', 'log').where === 'log');
  check('1 the line\'s words are kept short and on one line', ledger.docOf(cl({ user: 'a\nb' + 'x'.repeat(400), route: 'r\u0000s' }), '2026-12-15T05:00:00Z').user.length === 160 &&
    ledger.docOf(cl({ user: 'a\nb' }), '2026-12-15T05:00:00Z').user === 'a b' && ledger.docOf(cl({ route: 'r\u0000s' }), '2026-12-15T05:00:00Z').route === 'r s');
  check('1 ids sort by time', /^\d{8}T\d{9}Z-[0-9a-f]{8}$/.test(ledger.idFor('2026-12-15T10:15:30.123Z')) && ledger.idFor('2026-12-15T10:15:30.123Z') < ledger.idFor('2026-12-15T10:15:31.000Z'), ledger.idFor('2026-12-15T10:15:30.123Z'));
  check('1 the collections: aiCalls and aiCallMonths, qa- prefixed on a test server', ledger.callsCol() === 'aiCalls' && ledger.monthsCol() === 'aiCallMonths');
  process.env.AI_CALLS_COL_PREFIX = 'q-A!';
  check('1 …the prefix is letters and digits only', ledger.callsCol() === 'qa-aiCalls' && ledger.monthsCol() === 'qa-aiCallMonths', ledger.callsCol());
  delete process.env.AI_CALLS_COL_PREFIX;
  process.env.K_SERVICE = 'svc';
  var live = ledger.whereNow();
  delete process.env.K_SERVICE;
  check('1 live on Cloud Run (K_SERVICE), local elsewhere', live === 'live' && ledger.whereNow() === 'local');

  /* no database: nothing at all */
  said = []; getFirebaseCalls = 0;
  var threw = null;
  try { ledger.record(cl()); ledger.record(gm()); } catch (e) { threw = e; }
  await tick(); await wait(5);
  check('1 no database (unit tests, a computer without the Firebase settings): nothing read, written or said, the database never set up', !threw && getFirebaseCalls === 0 &&
    MAIN.count('aiCalls') === 0 && said.length === 0, { getFirebaseCalls: getFirebaseCalls, said: said });

  /* a database: written after the call's own work, never awaited */
  var L = makeDb();
  ledger._test.setDb(L.db);
  var back = ledger.record(cl());
  check('1 record() answers nothing to wait for, and has written nothing yet when it returns', back === undefined && L.count('aiCalls') === 0);
  await tick(); await wait(5);
  var got = L.of('aiCalls');
  check('1 …then one document, where: local (not Cloud Run)', got.length === 1 && got[0].provider === 'claude' && got[0].where === 'local' && got[0].usd === 0.006 &&
    /^\d{8}T\d{9}Z-[0-9a-f]{8}$/.test(got[0].id), got);
  ledger.record(cl({ attempts: 0 }));
  await tick(); await wait(5);
  check('1 …a call that never went out: not written', L.count('aiCalls') === 1);

  /* never throws, never fails the call: a broken line, a refused write, a database that throws */
  threw = null; said = [];
  try { ledger.record(undefined); ledger.record(42); ledger.record({ at: 'claude', attempts: 1, get costUsd() { throw new Error('boom'); } }); } catch (e) { threw = e; }
  await tick(); await wait(5);
  check('1 a line that is not one, or breaks while it is read: nothing thrown, nothing written, said in the log', !threw && L.count('aiCalls') === 1 &&
    said.length === 1 && /ai-ledger: .*boom/.test(said[0]), { threw: threw && threw.message, said: said });
  ledger._test.setDb(L.db);
  threw = null; said = [];
  try { L.faults.set = new Error('PERMISSION_DENIED'); ledger.record(cl()); ledger.record(cl()); } catch (e) { threw = e; }
  await tick(); await wait(10);
  var warned = said.filter(function (s) { return /ai-ledger/.test(s); });
  check('1 a write the database refuses: nothing thrown, said once (at most every 10 minutes)', !threw && warned.length === 1 && said.length === 1 &&
    /could not be written to aiCalls/.test(warned[0]) && /PERMISSION_DENIED/.test(warned[0]), { threw: threw && threw.message, said: said });
  L.faults.set = null; L.faults.collection = new Error('collection exploded');
  threw = null;
  try { ledger.record(cl()); } catch (e) { threw = e; }
  await tick(); await wait(5);
  check('1 …a database that throws as it is asked: nothing thrown', !threw);
  L.faults.collection = null;

  /* the real calls: claude.js and gemini.js each write one document per call, and log exactly as before */
  await new Promise(function (r) { stub.listen(0, '127.0.0.1', r); });
  process.env.ANTHROPIC_API_BASE = 'http://127.0.0.1:' + stub.address().port + '/';
  process.env.ANTHROPIC_API_KEY = 'sk-test-ledger';
  var claude = require('./claude');
  var E = makeDb();
  ledger._test.setDb(E.db);
  said = [];
  var r = await claude.callClaudeJson('prompt text', SCHEMA, { route: 'chat-edit', eventId: 'ev-claude', user: 'asha@timesinternet.in' });
  var answeredWith = E.count('aiCalls');
  await tick(); await wait(10);
  var cdocs = E.of('aiCalls');
  var claudeLines = said.filter(function (s) { return /^\{"at":"claude"/.test(s); });
  check('1 Claude: the call answers first (nothing written yet), then one document of it', r && r.parsed && r.parsed.a === 'b' && answeredWith === 0 && cdocs.length === 1 &&
    cdocs[0].provider === 'claude' && cdocs[0].model === claude.CLAUDE_SONNET && cdocs[0].route === 'chat-edit' && cdocs[0].eventId === 'ev-claude' &&
    cdocs[0].user === 'asha@timesinternet.in' && cdocs[0].inputTokens === 21 && cdocs[0].outputTokens >= 9 && typeof cdocs[0].usd === 'number' && cdocs[0].usd > 0 &&
    cdocs[0].ok === true && cdocs[0].where === 'local', { r: r, docs: cdocs });
  check('1 …and its one log line, as before', claudeLines.length === 1 && said.length === 1, said);
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_API_BASE = 'https://gemini.invalid';
  var realFetch = global.fetch;
  global.fetch = function () {
    var body = JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 1290, thoughtsTokenCount: 30, totalTokenCount: 1332 } });
    return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return null; } }, text: function () { return Promise.resolve(body); }, json: function () { return Promise.resolve(JSON.parse(body)); } });
  };
  var gemini = require('./gemini');
  said = [];
  var gi;
  try { gi = await gemini.callGeminiImage('a picture', { route: 'pictures', eventId: 'ev-gemini', user: 'meera@timesinternet.in', retry: false, timeoutMs: 5000 }); }
  finally { global.fetch = realFetch; }
  await tick(); await wait(10);
  var gdocs = E.of('aiCalls').filter(function (x) { return x.provider === 'gemini'; });
  check('1 Gemini: one document of the picture, the model named, counted not priced', gi && gi.base64 && gdocs.length === 1 && gdocs[0].model === gemini.GEMINI_IMAGE_MODEL &&
    gdocs[0].kind === 'image' && gdocs[0].pictures === 1 && gdocs[0].usd === null && gdocs[0].inputTokens === 12 && gdocs[0].outputTokens === 1320 &&
    gdocs[0].eventId === 'ev-gemini' && gdocs[0].route === 'pictures', { gi: gi && Object.keys(gi), docs: gdocs });
  check('1 …and its one log line, now naming the model', said.length === 1 && JSON.parse(said[0]).model === gemini.GEMINI_IMAGE_MODEL, said);
  ledger._test.setDb(null);
  stub.close();
  var CLAUDE_SRC = read('functions/lib/claude.js'), GEMINI_SRC = read('functions/lib/gemini.js');
  check('1 both providers write from logCall, once, never awaited', (CLAUDE_SRC.match(/ledger\.record\(/g) || []).length === 1 && (GEMINI_SRC.match(/ledger\.record\(/g) || []).length === 1 &&
    !/await\s+ledger|ledger\.record\([^)]*\)\.then/.test(CLAUDE_SRC + GEMINI_SRC));
  check('1 no browser reads the record: the rules stay deny-all, nothing opened for aiCalls', /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/.test(read('firestore.rules')) &&
    !/aiCall/.test(read('firestore.rules')));

  /* ================= 2. who ================= */
  check('2 the one person: the owner\'s address, set from the first admin', U.VIEWER === OWNER && U.VIEWER === AC.FIRST_ADMIN.toLowerCase());
  var OWNER_ACCESS = { email: OWNER, role: 'admin', portals: ['*'] };
  check('2 the owner, signed in with Google, verified: yes (any letter case)', U.isViewer(g(OWNER, { access: OWNER_ACCESS })) && U.isViewer(g('Sachitanand.Rai@TimesInternet.in', { access: OWNER_ACCESS })));
  check('2 the owner\'s address not verified, or signed in with a password, or blocked: no', !U.isViewer(g(OWNER, { email_verified: false })) &&
    !U.isViewer(g(OWNER, { firebase: { sign_in_provider: 'password' } })) && !U.isViewer(g(OWNER, { access: { denied: 'blocked' } })) && !U.isViewer(g(OWNER, { firebase: null })));
  check('2 anyone else: no — another admin, a look-alike address, nobody', !U.isViewer(g('other.admin@timesinternet.in', { access: { role: 'admin' } })) &&
    !U.isViewer(g('sachitanand.rai@timesinternet.in.evil.com')) && !U.isViewer(g('xsachitanand.rai@timesinternet.in')) && !U.isViewer(g(' ' + OWNER + 'x')) &&
    !U.isViewer(null) && !U.isViewer({}) && !U.isViewer({ email: OWNER }));
  process.env.AI_USAGE_LOCAL_VIEWER = 'Tester@TimesInternet.in';
  var localYes = U.isViewer(g('tester@timesinternet.in'));
  process.env.K_SERVICE = 'svc';
  var liveNo = U.isViewer(g('tester@timesinternet.in')), liveOwner = U.isViewer(g(OWNER));
  delete process.env.K_SERVICE;
  delete process.env.AI_USAGE_LOCAL_VIEWER;
  check('2 the local test override lets one more address in on a computer, never on Cloud Run', localYes && !liveNo && liveOwner && !U.isViewer(g('tester@timesinternet.in')));

  /* through the router */
  MAIN.docs['config/access'] = { defaultRole: 'editor', stored: true, members: {
    'sachitanand.rai@timesinternet.in': { role: 'admin', portals: ['*'] }, 'other.admin@timesinternet.in': { role: 'admin', portals: ['*'] },
    'books.person@timesinternet.in': { role: 'books', books: 'designer', portals: [] }, 'gone@timesinternet.in': { role: 'blocked', portals: ['*'] },
    'ext@gmail.com': { role: 'editor', portals: ['cio'] } } };
  AC.forget();
  var NOW = Date.parse('2026-12-15T06:30:00.000Z');   /* noon in India */
  T.setClock(function () { return NOW; });
  T.release();
  put(MAIN, '2026-12-15T05:00:00.000Z', cl());
  put(MAIN, '2026-12-15T05:10:00.000Z', gm());
  var own = await call('GET', '/api/ai-usage?period=today', 'sachitanand.rai');
  check('2 the owner: 200 and the usage', own.status === 200 && own.body && own.body.totals && own.body.totals.calls === 2 && own.body.period.id === 'today' && own.body.feed.length === 2, own);
  var cookie = await call('GET', '/api/ai-usage', null, { cookie: '__session=sachitanand.rai' });
  check('2 …with the sign-in cookie alone too (the way pages are asked for)', cookie.status === 200 && cookie.body.totals.calls === 2, cookie.status);
  var unknown = await call('GET', '/api/ai-usagf', 'sachitanand.rai');
  var ABSENT = { error: 'No such endpoint: GET /api/ai-usage' };
  function sameAsAbsent(o) {
    return o.status === 404 && JSON.stringify(o.body) === JSON.stringify(ABSENT) && Object.keys(o.headers).sort().join() === Object.keys(unknown.headers).sort().join() &&
      o.headers['content-type'] === unknown.headers['content-type'] && o.headers['cache-control'] === unknown.headers['cache-control'] && o.headers['x-public-base'] === unknown.headers['x-public-base'];
  }
  check('2 (an address that does not exist answers 404 "No such endpoint")', unknown.status === 404 && unknown.body.error === 'No such endpoint: GET /api/ai-usagf', unknown);
  var others = [['another admin', 'other.admin'], ['an editor', 'editor1'], ['an invited account', 'ext@gmail.com'], ['the owner\'s address, not verified', 'unverified:sachitanand.rai'],
    ['the owner\'s address with a password', 'pw:sachitanand.rai'], ['a token that does not check', 'bad'], ['a blocked account', 'gone'], ['an uninvited account', 'stranger@gmail.com'],
    ['nobody signed in', null]];
  for (var i = 0; i < others.length; i++) {
    var o = await call('GET', '/api/ai-usage?period=all', others[i][1]);
    check('2 ' + others[i][0] + ': exactly what an address that does not exist answers', sameAsAbsent(o) && !/aiCalls|usage|owner|sachitanand/i.test(o.text.replace('/api/ai-usage', '')), { status: o.status, body: o.body, headers: o.headers });
  }
  var posted = await call('POST', '/api/ai-usage', 'sachitanand.rai');
  check('2 any other method, the owner\'s included: no such address', posted.status === 404 && posted.body.error === 'No such endpoint: POST /api/ai-usage', posted);
  var books = await call('GET', '/api/ai-usage', 'books.person');
  check('2 Books only: the 403 every address that is not Books\' gives them', books.status === 403 && books.body.code === 'books-only' && books.body.error === 'Your access is to Books only.', books);
  process.env.AI_USAGE_LOCAL_VIEWER = 'editor1@timesinternet.in';
  var lo = await call('GET', '/api/ai-usage', 'editor1');
  process.env.K_SERVICE = 'svc';
  var lo2 = await call('GET', '/api/ai-usage', 'editor1');
  delete process.env.K_SERVICE; delete process.env.AI_USAGE_LOCAL_VIEWER;
  check('2 the local override through the router: in on a computer, absent on Cloud Run', lo.status === 200 && sameAsAbsent(lo2), [lo.status, lo2.status]);

  /* through the gate in front of the router (production's order): the same answers as an address that does not exist */
  var pairs = [[null, 'signed out'], ['stranger@gmail.com', 'outside'], ['gone', 'blocked'], ['books.person', 'Books only'], ['editor1', 'an editor'], ['other.admin', 'another admin']];
  for (var p = 0; p < pairs.length; p++) {
    var a1 = await call('GET', '/api/ai-usage', pairs[p][0], { gate: true });
    var a2 = await call('GET', '/api/ai-usaga', pairs[p][0], { gate: true });
    check('2 through the gate, ' + pairs[p][1] + ': the same as an address that does not exist', a1.status === a2.status && a1.text.replace('ai-usage', 'ai-usaga') === a2.text &&
      a1.headers['content-type'] === a2.headers['content-type'], [a1.status, a1.text, a2.status, a2.text]);
  }
  var viaGate = await call('GET', '/api/ai-usage', 'sachitanand.rai', { gate: true });
  check('2 …and the owner through it: 200', viaGate.status === 200 && viaGate.body.totals.calls === 2, viaGate.status);

  /* the dashboard's link: said to the owner alone, in no form to anyone else */
  var meOwner = await call('GET', '/api/access/me', 'sachitanand.rai');
  check('2 /api/access/me tells the owner you.aiUsage: true', meOwner.status === 200 && meOwner.body.you && meOwner.body.you.aiUsage === true, meOwner.body && meOwner.body.you);
  var meList = [['another admin', 'other.admin'], ['an editor', 'editor1'], ['Books only', 'books.person'], ['an invited account', 'ext@gmail.com']];
  for (var m = 0; m < meList.length; m++) {
    var me = await call('GET', '/api/access/me', meList[m][1]);
    check('2 …' + meList[m][0] + ': no such key at all', me.status === 200 && me.body.you && !('aiUsage' in me.body.you) && !/aiUsage|api-usage/.test(me.text), me.body && me.body.you);
  }

  /* the page itself */
  var OWNER_USER = g(OWNER, { access: OWNER_ACCESS }), OTHER_USER = g('other.admin@timesinternet.in', { access: { email: 'other.admin@timesinternet.in', role: 'admin', portals: ['*'] } });
  var nopage = await page('/no-such-page.html', OTHER_USER);
  var pg = await page('/api-usage.html', OWNER_USER);
  check('2 api-usage.html: the owner gets the page', pg.status === 200 && /<title>[^<]*API usage/.test(pg.body) && /ETB2B EventSphere/.test(pg.body), pg.status);
  var pq = await page('/api-usage.html?period=7d', OWNER_USER);
  check('2 …with a period in its address too', pq.status === 200);
  var pageCases = [['another admin', '/api-usage.html', OTHER_USER], ['nobody (no gate ran: REVAMP_AUTH_DISABLED)', '/api-usage.html', null],
    ['another admin, in capitals', '/API-USAGE.html', OTHER_USER], ['another admin, spelt with %2D', '/api%2Dusage.html', OTHER_USER],
    ['another admin, by way of ./', '/./api-usage.html', OTHER_USER], ['the owner\'s address not verified', '/api-usage.html', g(OWNER, { email_verified: false, access: OWNER_ACCESS })]];
  for (var c = 0; c < pageCases.length; c++) {
    var pc = await page(pageCases[c][1], pageCases[c][2]);
    check('2 api-usage.html, ' + pageCases[c][0] + ': a page that does not exist', pc.status === 404 && pc.status === nopage.status && pc.body === nopage.body &&
      pc.headers['content-type'] === nopage.headers['content-type'], [pc.status, pc.body.slice(0, 80)]);
  }
  check('2 the owner-only pages are named in one place', web.OWNER_ONLY_PAGES.has('api-usage.html') && web.OWNER_ONLY_PAGES.size === 1);
  var PAGE_SRC = read('api-usage.html'), LISTING = read('Event_Listing.html');
  check('2 neither page names the owner (the server decides)', !/sachitanand/i.test(PAGE_SRC) && !/sachitanand/i.test(LISTING));
  check('2 the page asks again while it is open, stops while hidden, and says when nothing is recorded yet', /visibilitychange/.test(PAGE_SRC) && /document\.hidden/.test(PAGE_SRC) &&
    /No AI calls recorded yet — they appear here as people use ETB2B AI\./.test(PAGE_SRC) && /Updating live/.test(PAGE_SRC) && /\/api\/ai-usage/.test(PAGE_SRC));
  check('2 the page says the cost is at list prices and where the exact bill is', /list prices/.test(PAGE_SRC) && /Anthropic console/.test(PAGE_SRC) && /Google Cloud/.test(PAGE_SRC) && !/[^B]\bET\b(?!B2B)/.test(PAGE_SRC.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '')));

  /* ================= 3. adding up and the answer ================= */
  var docs = [
    ledger.docOf(cl({ costUsd: 0.01 }), '2026-12-15T05:00:00Z', 'live'), ledger.docOf(cl({ costUsd: 0.02, route: 'dash-bot', eventId: '' }), '2026-12-14T05:00:00Z', 'live'),
    ledger.docOf(cl({ costUsd: undefined, code: 'ai-timeout' }), '2026-12-14T06:00:00Z', 'log'), ledger.docOf(gm(), '2026-12-15T06:00:00Z', 'local'),
    ledger.docOf(gm({ kind: 'json', model: '' }), '2026-12-13T06:00:00Z', 'log')
  ];
  var agg = T.aggregate(docs);
  check('3 totals: calls, failed, Claude cost, unpriced, Gemini counted apart, pictures', agg.totals.calls === 5 && agg.totals.failed === 1 && Math.abs(agg.totals.usd - 0.03) < 1e-9 &&
    agg.totals.unpriced === 1 && agg.totals.claudeCalls === 3 && agg.totals.geminiCalls === 2 && agg.totals.pictures === 1 && agg.totals.claudeIn === 3000 && agg.totals.geminiOut === 2780, agg.totals);
  check('3 by day (India), step, event, person, model, and where from', agg.byDay['2026-12-15'].calls === 2 && agg.byDay['2026-12-14'].calls === 2 && agg.byRoute['dash-bot'].calls === 1 &&
    agg.byEvent[''].calls === 1 && agg.byUser['meera@timesinternet.in'].calls === 2 && agg.byModel['gemini|?json'].calls === 1 && agg.byModel['claude|claude-sonnet-5-5'].calls === 3 &&
    agg.where.live === 2 && agg.where.log === 2 && agg.where.local === 1, agg);
  var merged = T.mergeAgg(T.mergeAgg(T.emptyAgg(), T.aggregate(docs.slice(0, 2))), T.aggregate(docs.slice(2)));
  check('3 added up in parts = added up at once (the kept months)', JSON.stringify(merged) === JSON.stringify(agg) || JSON.stringify(T.mergeAgg(T.emptyAgg(), JSON.parse(JSON.stringify(merged)))) === JSON.stringify(T.mergeAgg(T.emptyAgg(), agg)));
  check('3 the periods: today, 7 days, 30 days, this month, all recorded', JSON.stringify(T.rangeOf('7d', '2026-12-15', '')) === '{"from":"2026-12-09","to":"2026-12-15"}' &&
    JSON.stringify(T.rangeOf('30d', '2026-12-15', '')) === '{"from":"2026-11-16","to":"2026-12-15"}' && JSON.stringify(T.rangeOf('month', '2026-12-15', '')) === '{"from":"2026-12-01","to":"2026-12-15"}' &&
    JSON.stringify(T.rangeOf('all', '2026-12-15', '2026-10-02')) === '{"from":"2026-10-02","to":"2026-12-15"}' && JSON.stringify(T.rangeOf('today', '2026-12-15', '')) === '{"from":"2026-12-15","to":"2026-12-15"}');

  var R = makeDb();
  T.release();
  R.docs['events/ev1'] = { name: 'ETCIO Annual Conclave 2027', portal: 'cio', secret: 'not read' };
  R.docs['events/ev2'] = { name: 'ETHRWorld Future Skills Summit', portal: 'hr' };
  for (var k = 0; k < 60; k++) put(R, new Date(Date.parse('2026-12-15T04:00:00Z') + k * 60000).toISOString(), cl({ costUsd: 0.001, user: k % 2 ? 'asha@timesinternet.in' : 'ravi@timesinternet.in' }));
  put(R, '2026-12-15T05:30:00Z', gm());
  put(R, '2026-12-15T05:31:00Z', cl({ route: 'books-assistant', eventId: '', costUsd: 0.5, model: 'claude-opus-5-5' }), 'local');
  put(R, '2026-12-15T05:32:00Z', cl({ route: 'some-new-step', eventId: 'ev-gone', costUsd: 0.002, code: 'ai-overloaded' }));
  put(R, '2026-12-10T05:00:00Z', cl({ costUsd: 1 }));
  put(R, '2026-12-01T05:00:00Z', gm({ model: '' }), 'log');
  put(R, '2026-11-30T17:00:00Z', cl({ costUsd: 2 }));   /* 30 Nov 22:30 in India: last month */
  var rep = await T.report(R.db, q('period=today'), NOW);
  check('3 today: the calls of today in India, and this month\'s beside them', rep.todayTotals.calls === 63 && rep.monthTotals.calls === 65 && rep.totals.calls === 63 &&
    Math.abs(rep.todayTotals.usd - 0.562) < 1e-9 && rep.todayTotals.claude.calls === 62 && rep.todayTotals.gemini.pictures === 1 && rep.todayTotals.failed === 1 &&
    Math.abs(rep.monthTotals.usd - 1.562) < 1e-9, { today: rep.todayTotals, month: rep.monthTotals });
  check('3 …the period said in words, India\'s day', rep.period.id === 'today' && rep.period.label === 'Today' && rep.today === '2026-12-15' && rep.period.from === '2026-12-15');
  check('3 the steps in words (a new step by its own name), biggest cost first', rep.byStep[0].id === 'books-assistant' && rep.byStep[0].label === 'Books: editorial assistant' &&
    rep.byStep.some(function (s) { return s.id === 'chat-edit' && s.label === 'ETB2B AI in the site editor' && s.calls === 60; }) &&
    rep.byStep.some(function (s) { return s.id === 'some-new-step' && s.label === 'some-new-step' && s.failed === 1; }), rep.byStep);
  check('3 the events by name (only their names read), one that is gone or none by its id', rep.byEvent.some(function (e) { return e.id === 'ev1' && e.name === 'ETCIO Annual Conclave 2027'; }) &&
    rep.byEvent.some(function (e) { return e.id === 'ev-gone' && e.name === ''; }) && rep.byEvent.some(function (e) { return e.id === '' && e.name === ''; }) && !/not read/.test(JSON.stringify(rep)), rep.byEvent);
  check('3 the people and the models', rep.byPerson.some(function (x) { return x.id === 'asha@timesinternet.in' && x.calls === 32; }) &&
    rep.byModel.some(function (x) { return x.label === 'Claude Opus 5.5' && x.provider === 'claude'; }) && rep.byModel.some(function (x) { return x.label === 'Claude Sonnet 5.5' && x.calls === 61; }) &&
    rep.byModel.some(function (x) { return x.provider === 'gemini' && x.label === 'gemini-3-pro-image-preview' && x.pictures === 1; }), rep.byModel);
  check('3 the feed: the newest 50, newest first, with names, steps, cost, failed, where', rep.feed.length === 50 && rep.feed[0].at === '2026-12-15T05:32:00.000Z' && rep.feed[0].ok === false &&
    rep.feed[0].code === 'ai-overloaded' && rep.feed[1].where === 'local' && rep.feed[1].step === 'Books: editorial assistant' && rep.feed[2].provider === 'gemini' && rep.feed[2].usd === null &&
    rep.feed[2].eventName === 'ETHRWorld Future Skills Summit' && rep.feed.every(function (f, j) { return !j || f.at <= rep.feed[j - 1].at; }), rep.feed.slice(0, 3));
  check('3 the bars: one for today', rep.chart.unit === 'day' && rep.chart.bars.length === 1 && rep.chart.bars[0].id === '2026-12-15' && rep.chart.bars[0].calls === 63, rep.chart);
  var rep7 = await T.report(R.db, q('period=7d'), NOW);
  check('3 7 days: seven bars, the empty days at nought', rep7.chart.bars.length === 7 && rep7.chart.bars[0].id === '2026-12-09' && rep7.chart.bars[1].calls === 1 &&
    rep7.chart.bars[2].calls === 0 && rep7.totals.calls === 64, rep7.chart.bars.map(function (b) { return b.id + ':' + b.calls; }));
  var repM = await T.report(R.db, q('period=month'), NOW);
  check('3 this month: from the 1st (India)', repM.totals.calls === 65 && repM.period.from === '2026-12-01' && repM.chart.bars.length === 15, repM.totals.calls);
  var repX = await T.report(R.db, q('period=nonsense'), NOW);
  check('3 a period it does not know: today', repX.period.id === 'today');
  var same = await T.report(R.db, q('period=today&v=' + encodeURIComponent(rep.v)), NOW + 500);
  check('3 asked again with nothing new: "unchanged", nothing else sent', same.unchanged === true && same.v === rep.v && Object.keys(same).sort().join() === 'now,unchanged,v', same);
  var otherPeriod = await T.report(R.db, q('period=7d&v=' + encodeURIComponent(rep.v)), NOW + 600);
  check('3 …another period is a new answer', !otherPeriod.unchanged && otherPeriod.period.id === '7d');
  check('3 recorded since: the first call there is', rep.recordedSince === '2026-11-30T17:00:00.000Z' && rep.empty === false, rep.recordedSince);
  var EMPTY = makeDb();
  var none = await T.report(EMPTY.db, q('period=today'), NOW);
  check('3 nothing recorded yet: empty, every total nought, no feed', none.empty === true && none.totals.calls === 0 && none.feed.length === 0 && none.recordedSince === null && none.byStep.length === 0, none);
  check('3 the answer carries no prompt, no key, no provider wording', !/prompt text|sk-test|x-api-key|promptChars/.test(JSON.stringify(rep)));

  /* ================= 4. reads kept bounded ================= */
  var C = makeDb();
  T.release();
  var T0 = NOW;
  for (var n = 0; n < 40; n++) put(C, new Date(T0 - 10 * 60000 - n * 6 * 3600000).toISOString(), cl());   /* the newest 10 minutes ago, back 10 days */
  for (var old = 0; old < 5; old++) put(C, new Date(Date.parse('2026-11-01T05:00:00Z') + old * 60000).toISOString(), cl());   /* before the window */
  var c1 = await T.refresh(C.db, T0);
  check('4 the first ask reads the window (31 days) once, and the first call there is', C.reads.byCol.aiCalls === 41 && c1.docs.length === 40 && c1.firstAt === '2026-11-01T05:00:00.000Z', C.reads.byCol);
  C.resetReads();
  await T.refresh(C.db, T0 + 1000);
  check('4 asked again within 2 seconds (two tabs): nothing read', C.reads.total === 0, C.reads);
  var newId = put(C, new Date(T0 + 1500).toISOString(), gm());
  C.resetReads();
  var c3 = await T.refresh(C.db, T0 + 3000);
  check('4 then: only the calls since the newest held (a minute\'s overlap), none counted twice', C.reads.byCol.aiCalls === 2 && c3.docs.length === 41 && c3.docs[40].id === newId &&
    c3.docs.filter(function (x) { return x.id === newId; }).length === 1, { reads: C.reads.byCol, n: c3.docs.length });
  var lateId = put(C, new Date(T0 + 1000).toISOString(), cl({ route: 'late' }));   /* written after a later one landed */
  C.resetReads();
  var c4 = await T.refresh(C.db, T0 + 6000);
  check('4 a write that lands late (within the minute): caught, kept in order', c4.docs.length === 42 && c4.docs[40].id === lateId && c4.docs[41].id === newId && C.reads.byCol.aiCalls === 2, { reads: C.reads.byCol, last: c4.docs.slice(-2).map(function (x) { return x.id; }) });
  C.resetReads();
  var both = [T.refresh(C.db, T0 + 9000), T.refresh(C.db, T0 + 9000)];
  check('4 two asks at once: one read', both[0] === both[1]);
  await Promise.all(both);
  C.resetReads();
  await T.refresh(C.db, T0 + 6000 + 31 * 60000);
  check('4 after 30 minutes nobody asked: read again in full', C.reads.byCol.aiCalls === 43, C.reads.byCol);
  T.release();
  check('4 let go: nothing held', T.cache() === null);

  /* the window moves on with the days, without reading everything again */
  var W = makeDb();
  var E1 = Date.parse('2026-12-15T18:20:00Z');   /* 23:50 in India */
  var edge = put(W, '2026-11-15T10:00:00Z', cl());   /* the first day of the window tonight, outside it tomorrow */
  put(W, '2026-12-15T18:00:00Z', cl());
  var w1 = await T.refresh(W.db, E1);
  var hadEdge = w1.docs.some(function (x) { return x.id === edge; });
  W.resetReads();
  var w2 = await T.refresh(W.db, E1 + 20 * 60000);   /* 00:10, the next day */
  check('4 past midnight in India the oldest day leaves the window (only new calls read)', hadEdge && !w2.docs.some(function (x) { return x.id === edge; }) && !(edge in w2.byId) &&
    w2.docs.length === 1 && W.reads.byCol.aiCalls === 1, { hadEdge: hadEdge, n: w2.docs.length, reads: W.reads.byCol });
  T.release();

  /* a month that has ended: added up once, kept, read as one document */
  var MO = makeDb();
  var oct = [0, 1, 2].map(function (x) { return put(MO, new Date(Date.parse('2026-10-10T05:00:00Z') + x * 60000).toISOString(), cl({ costUsd: 0.1 })); });
  put(MO, '2026-11-02T05:00:00Z', gm()); put(MO, '2026-11-02T06:00:00Z', cl({ costUsd: 0.2 }));
  put(MO, '2026-11-20T05:00:00Z', cl({ costUsd: 0.3 })); put(MO, '2026-11-20T06:00:00Z', gm());
  for (var dd = 0; dd < 4; dd++) put(MO, '2026-12-1' + dd + 'T05:00:00Z', cl({ costUsd: 0.01 }));
  MO.docs['aiCallMonths/2026-10'] = { v: 1, month: '2026-10', calls: 999, computedAt: '2026-10-31T18:31:00.000Z', data: JSON.stringify(T.aggregate([])) };   /* kept before the month had settled */
  var all1 = await T.report(MO.db, q('period=all'), NOW);
  await tick();
  var kept10 = MO.docs['aiCallMonths/2026-10'], kept11 = MO.docs['aiCallMonths/2026-11'];
  check('4 All recorded: every call, the months before this one added up', all1.totals.calls === 11 && Math.abs(all1.totals.usd - 0.84) < 1e-9 && all1.totals.pictures === 2 &&
    all1.period.from === '2026-10-10' && all1.chart.unit === 'day' && all1.chart.bars.length === 67, { totals: all1.totals, period: all1.period, bars: all1.chart.bars.length });
  check('4 …each ended month kept as one document (a total kept before it settled is not trusted)', kept10 && kept10.calls === 3 && kept10.v === 1 && kept10.computedAt === new Date(NOW).toISOString() &&
    JSON.parse(kept10.data).totals.calls === 3 && kept11 && kept11.calls === 4, { kept10: kept10 && kept10.calls, kept11: kept11 && kept11.calls });
  T.release();
  MO.resetReads();
  var all2 = await T.report(MO.db, q('period=all'), NOW + 60000);
  check('4 …asked again by a fresh server: the kept months read as one document each, none of their calls', all2.totals.calls === 11 && MO.reads.byCol.aiCallMonths === 2 &&
    MO.reads.byCol.aiCalls === 6 + 1, MO.reads.byCol);
  MO.resetReads();
  await T.report(MO.db, q('period=all'), NOW + 63000);
  check('4 …and while it is held here, not even those (only the newest calls are asked for)', !MO.reads.byCol.aiCallMonths && MO.reads.byCol.aiCalls === 1, MO.reads.byCol);
  var longAgo = makeDb();
  put(longAgo, '2026-03-02T05:00:00Z', cl()); put(longAgo, '2026-12-15T05:00:00Z', cl());
  T.release();
  var allLong = await T.report(longAgo.db, q('period=all'), NOW);
  check('4 a long range: one bar a month', allLong.chart.unit === 'month' && allLong.chart.bars.length === 10 && allLong.chart.bars[0].id === '2026-03' && allLong.chart.bars[0].calls === 1 &&
    allLong.totals.calls === 2, allLong.chart.bars.map(function (b) { return b.id; }));
  T.release();

  /* a month only just over: held here, not kept, until it has settled */
  var JUST = makeDb();
  put(JUST, '2026-11-10T05:00:00Z', cl()); put(JUST, '2026-11-30T18:29:00Z', cl());
  var S0 = Date.parse('2026-11-30T18:35:00Z');   /* 1 Dec, 00:05 in India: November ended five minutes ago */
  var j1 = await T.report(JUST.db, q('period=all'), S0);
  await tick();
  check('4 a month just over: counted, not kept yet', j1.totals.calls === 2 && !JUST.docs['aiCallMonths/2026-11'], j1.totals.calls);
  JUST.resetReads();
  await T.report(JUST.db, q('period=all'), S0 + 2 * 60000);
  check('4 …held until it settles: not read again', !JUST.reads.byCol.aiCallMonths && !(JUST.reads.byCol.aiCalls > 1), JUST.reads.byCol);
  await T.report(JUST.db, q('period=all'), S0 + 6 * 60000);
  await tick();
  check('4 …once settled (10 minutes): added up again and kept', JUST.docs['aiCallMonths/2026-11'] && JUST.docs['aiCallMonths/2026-11'].calls === 2 &&
    JUST.docs['aiCallMonths/2026-11'].computedAt === '2026-11-30T18:41:00.000Z', JUST.docs['aiCallMonths/2026-11']);
  T.release();
  check('4 the queries are on one field (at) only: no new index needed', !/"collectionGroup":\s*"aiCalls"/.test(read('firestore.indexes.json')) &&
    !/where\('(?!at')/.test(read('functions/lib/ai-usage.js')));

  /* ================= 5. the backfill ================= */
  var ENTRIES = [
    { insertId: 'abc/1', timestamp: '2026-12-10T05:00:00.123456789Z', logName: 'projects/x/logs/run', jsonPayload: cl({ costUsd: 0.25 }) },
    { insertId: 'g1', timestamp: '2026-11-28T10:00:00Z', jsonPayload: gm({ model: undefined }) },
    { insertId: 'zero', timestamp: '2026-12-09T10:00:00Z', jsonPayload: cl({ attempts: 0, code: 'ai-config' }) },
    { insertId: 'after', timestamp: '2026-12-14T00:00:00Z', jsonPayload: cl() },
    { insertId: 'abc/1', timestamp: '2026-12-10T05:00:00.123456789Z', jsonPayload: cl({ costUsd: 0.25 }) },
    { insertId: 'bad-time', timestamp: 'yesterday', jsonPayload: cl() },
    { insertId: 'no-line', timestamp: '2026-12-09T10:00:00Z' },
    { insertId: 'other', timestamp: '2026-12-09T10:00:00Z', jsonPayload: { at: 'figma', attempts: 1 } }
  ];
  var CUT = '2026-12-12T00:00:00.000Z';
  var plan = backfill.plan(ENTRIES, CUT);
  check('5 the plan: the calls before recording began, one each', plan.writes.length === 2 && plan.writes[0].id === 'log-abc_1' && plan.writes[1].id === 'log-g1' &&
    JSON.stringify(plan.months) === '["2026-11","2026-12"]', plan);
  check('5 …skipped: from the first live call on, not sent, unreadable, repeated', JSON.stringify(plan.skipped) === '{"live":1,"notCall":2,"bad":2,"repeated":1}', plan.skipped);
  var w0 = plan.writes[0].doc;
  check('5 …built as a live call\'s is, with where: log and the log\'s own time (nanoseconds read)', w0.where === 'log' && w0.at === '2026-12-10T05:00:00.123Z' && w0.day === '2026-12-10' &&
    w0.usd === 0.25 && w0.provider === 'claude' && plan.writes[1].doc.model === '' && plan.writes[1].doc.pictures === 1, plan.writes.map(function (x) { return x.doc; }));
  check('5 …nothing recorded live yet: every call copied', backfill.plan(ENTRIES, '').writes.length === 3);
  var asArray = JSON.stringify(ENTRIES), asLines = ENTRIES.map(function (e) { return JSON.stringify(e); }).join('\n') + '\n';
  check('5 the log file: a JSON array (gcloud --format=json) or one entry a line', backfill.readEntries(asArray).length === 8 && backfill.readEntries(asLines).length === 8 &&
    backfill.readEntries('  ').length === 0 && backfill.docIdOf('a b/c') === 'log-a_b_c' && backfill.docIdOf('') === '');
  var BF = makeDb();
  process.env.AI_CALLS_COL_PREFIX = 'qa';
  check('5 --qa: the test collections', ledger.callsCol() === 'qa-aiCalls' && ledger.monthsCol() === 'qa-aiCallMonths');
  check('5 the first live call: none yet', await backfill.firstLiveAt(BF.db, 'qa-aiCalls') === '');
  for (var b = 0; b < 501; b++) put(BF, new Date(Date.parse('2026-11-01T00:00:00Z') + b * 1000).toISOString(), cl(), 'log');
  put(BF, '2026-12-11T00:00:00Z', cl(), 'local');
  put(BF, '2026-12-12T00:00:00Z', cl(), 'live');
  put(BF, '2026-12-13T00:00:00Z', cl(), 'live');
  BF.resetReads();
  var first = await backfill.firstLiveAt(BF.db, 'qa-aiCalls');
  check('5 …read page by page (a copied or a computer\'s call is not live), only two fields', first === '2026-12-12T00:00:00.000Z' && BF.reads.byCol['qa-aiCalls'] === 504, { first: first, reads: BF.reads.byCol });
  BF.docs['qa-aiCallMonths/2026-11'] = { v: 1, calls: 1 }; BF.docs['qa-aiCallMonths/2026-12'] = { v: 1, calls: 1 }; BF.docs['qa-aiCallMonths/2026-10'] = { v: 1, calls: 1 };
  var before = BF.count('qa-aiCalls');
  await backfill.write(BF.db, 'qa-aiCalls', 'qa-aiCallMonths', plan);
  var after1 = BF.count('qa-aiCalls');
  await backfill.write(BF.db, 'qa-aiCalls', 'qa-aiCallMonths', backfill.plan(ENTRIES, CUT));
  var after2 = BF.count('qa-aiCalls');
  check('5 written: one document per call, under the log entry\'s id; written again = the same documents', after1 === before + 2 && after2 === after1 &&
    BF.docs['qa-aiCalls/log-abc_1'] && BF.docs['qa-aiCalls/log-abc_1'].where === 'log' && BF.docs['qa-aiCalls/log-g1'].pictures === 1, { before: before, after1: after1, after2: after2 });
  check('5 …the kept totals of the months it added to are removed (added up again), others left', !BF.docs['qa-aiCallMonths/2026-11'] && !BF.docs['qa-aiCallMonths/2026-12'] && !!BF.docs['qa-aiCallMonths/2026-10']);
  T.release();
  var shown = await T.report(BF.db, q('period=month'), NOW);
  check('5 the copied calls are shown, said to be from the log', shown.where.log === 1 && shown.feed.some(function (f) { return f.id === 'log-abc_1' && f.where === 'log'; }), shown.where);
  delete process.env.AI_CALLS_COL_PREFIX;
  T.release();
  var TOOL = read('tools/ai-usage-backfill.js');
  check('5 the tool writes only when asked (--dry-run writes nothing) and reads the log the owner fetched', /if \(dry\) \{[\s\S]*?return;\s*\}\s*await write\(/.test(TOOL) && /gcloud logging read/.test(TOOL) &&
    /require\.main === module/.test(TOOL));

  T.setClock(null);
  console.log = realLog; console.error = realError;
  process.stdout.write('ai-usage: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (err) {
  console.log = realLog; console.error = realError;
  process.stderr.write('ai-usage test crashed: ' + (err && err.stack || err) + '\n');
  process.exit(1);
});
