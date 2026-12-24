/* node functions/lib/approve-own-changes.test.js — nobody approves changes of their own while Settings › Approvals'
   "A person may approve their own changes" is off (config/approvals allowSelf false): not the person who sent them, nor
   one who saved some of them (the request's contributors), nor one who sent the request again (resubmittedBy) after a
   colleague sent it first — the gap a tester's report found on 24 Dec 2026 (api.js whyNotApprover). With the switch
   on, as the owner has it in production, each of them may. The approval page says so before anyone presses anything,
   and the server refuses the decision too. Languages (api-lang.js) keep who saved the words they send. In-process,
   against an in-memory Firestore and Storage (the harness of logo-note-gate.test.js). No network. Exits 1 listing
   every failure. */
'use strict';

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(detail).slice(0, 400) : '')); }

/* ---------- an in-memory Firestore + Storage ---------- */
function isDelete(v) { return !!v && typeof v === 'object' && (/Delete/i.test((v.constructor && v.constructor.name) || '') || v.methodName === 'FieldValue.delete'); }
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function fakeFb() {
  var docs = {}, files = {};
  function snap(p) { var d = docs[p]; return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return d ? clone(d) : undefined; }, get: function (k) { return d ? d[k] : undefined; } }; }
  function write(p, data, merge) {
    if (!merge || !docs[p]) docs[p] = docs[p] && merge ? docs[p] : {};
    Object.keys(data).forEach(function (k) { if (isDelete(data[k])) delete docs[p][k]; else docs[p][k] = clone(data[k]); });
  }
  function docRef(p) {
    return { id: p.split('/').pop(), path: p, collection: function (n) { return colRef(p + '/' + n); },
      get: function () { return Promise.resolve(snap(p)); },
      set: function (data, o) { write(p, data, o && o.merge); return Promise.resolve(); },
      update: function (data) { if (!docs[p]) return Promise.reject(new Error('NOT_FOUND ' + p)); write(p, data, true); return Promise.resolve(); },
      delete: function () { delete docs[p]; return Promise.resolve(); } };
  }
  function colRef(p) {
    var q = { path: p, doc: function (id) { return docRef(p + '/' + (id || 'auto' + Object.keys(docs).length + 'x' + Math.floor(Math.random() * 1e6))); },
      add: function (data) { var r = docRef(p + '/auto' + Object.keys(docs).length); docs[r.path] = clone(data); return Promise.resolve(r); },
      orderBy: function () { return q; }, limit: function () { return q; }, select: function () { return q; },
      where: function (field, op, value) {
        var base = q.get;
        return Object.assign({}, q, { get: function () { return base().then(function (r) { var list = r.docs.filter(function (d) { var v = (d.data() || {})[field]; return op === '>' ? v > value : v === value; }); return { docs: list, size: list.length, empty: !list.length, forEach: function (f) { list.forEach(f); } }; }); } });
      },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).map(snap);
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
  var bucket = { name: 'test-bucket', file: function (p) {
    return { name: p,
      save: function (buf) { files[p] = Buffer.from(buf); return Promise.resolve(); }, delete: function () { delete files[p]; return Promise.resolve(); },
      exists: function () { return Promise.resolve([!!files[p]]); },
      download: function () { return files[p] ? Promise.resolve([files[p]]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      getMetadata: function () { return files[p] ? Promise.resolve([{ size: files[p].length, updated: '2026-01-01T00:00:00.000Z' }]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      setMetadata: function () { return Promise.resolve(); }, makePublic: function () { return Promise.resolve(); } };
  } };
  var auth = { verifyIdToken: function (t) { return Promise.resolve({ email: t + '@timesinternet.in', uid: 'u-' + t, email_verified: true, firebase: { sign_in_provider: 'google.com' } }); } };
  return { db: db, bucket: bucket, auth: auth, docs: docs, files: files };
}
var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
process.env.ACCESS_CONFIG_DOC = 'config/test-own-changes-access';
const api = require('./api');
const hooks = api._testHooks;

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


/* ---------- 1. the rule ---------- */
var W = hooks.whyNotApprover;
var off = { approvers: ['ann@x.in', 'ben@x.in', 'cat@x.in'], allowSelf: false }, on = Object.assign({}, off, { allowSelf: true });
var req = { requestedBy: 'Ann@x.in', contributors: ['ben@x.in', 'ann@x.in'], resubmittedBy: 'cat@x.in' };
ok(/You sent these changes/.test(W(off, 'ann@x.in', req)), 'off: the person who sent them is refused (any case of the address)', W(off, 'ann@x.in', req));
ok(W(off, 'ben@x.in', req) === 'Some of these changes are yours, so someone else has to approve them.', 'off: a person who saved some of them is refused, in plain words', W(off, 'ben@x.in', req));
ok(W(off, 'cat@x.in', req) === 'You sent these changes for approval again, so someone else has to approve them.', 'off: a person who sent them again is refused', W(off, 'cat@x.in', req));
ok(W(off, 'cat@x.in', { requestedBy: 'ann@x.in', contributors: ['ann@x.in'] }) === '', 'off: an approver with no part in them may decide');
ok(W(on, 'ann@x.in', req) === '' && W(on, 'ben@x.in', req) === '' && W(on, 'cat@x.in', req) === '', 'on: each of them may approve their own, as the owner chose');
ok(/^Only ann@x\.in, ben@x\.in, cat@x\.in can approve/.test(W(on, 'dan@x.in', req)), 'someone who is not an approver is still told who can', W(on, 'dan@x.in', req));
ok(/You sent these changes/.test(W(off, 'ann@x.in', 'ann@x.in')) && W(off, 'ben@x.in', 'ann@x.in') === '', 'a caller that passes only who sent it gets the rule as before');
ok(W(off, 'ben@x.in', { requestedBy: 'ann@x.in', contributors: 'ben@x.in' }) === '' && W(off, 'ben@x.in', { requestedBy: 'ann@x.in', resubmittedBy: '' }) === '', 'a stored request without a list, or without a second sender, refuses nobody else');

/* ---------- 2. the routes ---------- */
var NOW = '2026-12-20T00:00:00.000Z';
var PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>T</title></head><body><section data-rv-section="hero" class="hero-root"><h1>Own Changes Summit 2027</h1></section></body></html>';
function save(path, text) { return FB.bucket.file(path).save(text); }
function approvers(allowSelf) {
  FB.docs['config/approvals'] = { required: true, allowSelf: allowSelf };
  FB.docs['config/test-own-changes-access'] = { stored: true, defaultRole: 'editor', members: {
    'ann@timesinternet.in': { role: 'approver', portals: ['*'] }, 'ben@timesinternet.in': { role: 'approver', portals: ['*'] },
    'cat@timesinternet.in': { role: 'approver', portals: ['*'] }, 'sachitanand.rai@timesinternet.in': { role: 'admin', portals: ['*'] } } };
  require('./access-control').forget && require('./access-control').forget();
}
function request(id, extra) {
  FB.docs['events/' + id] = { name: 'Own Changes Summit 2027', createdAt: NOW, site: { version: 2, templateId: 'gen-' + id }, approval: { id: 'req' + id.replace(/-/g, ''), toVersion: 2, requestedBy: 'ann@timesinternet.in' } };
  FB.docs['events/' + id + '/approvals/req' + id.replace(/-/g, '')] = Object.assign({ status: 'pending', eventId: id, toVersion: 2, fromVersion: 0, requestedBy: 'ann@timesinternet.in', requestedAt: NOW, items: [], saves: [] }, extra || {});
  return save('events/' + id + '/site/versions/2/page.html', PAGE);
}

(async function () {
  console.error = process.env.LOUD ? console.error : function () {};
  approvers(false);
  /* ann sent it; ben saved some of the changes */
  await request('own-saved', { contributors: ['ann@timesinternet.in', 'Ben@TimesInternet.in'] });
  var r = await call('GET', '/api/event/approval?eventId=own-saved', { token: 'ben' });
  ok(r.status === 200 && r.body.canDecide === false && r.body.whyNot === 'Some of these changes are yours, so someone else has to approve them.', 'approval page: a person who saved some of the changes is told someone else has to approve them', r.status + ' ' + r.text.slice(0, 300));
  r = await call('POST', '/api/event/approval/decide', { token: 'ben', body: { eventId: 'own-saved', id: 'reqownsaved', decision: 'approve' } });
  ok(r.status === 403 && r.body && r.body.code === 'not-an-approver' && /Some of these changes are yours/.test(r.body.error), 'decide: the server refuses their approval', r.status + ' ' + r.text);
  ok(FB.docs['events/own-saved/approvals/reqownsaved'].status === 'pending' && !FB.docs['events/own-saved'].published, 'decide: the request stays open, nothing went live');
  r = await call('GET', '/api/event/approval?eventId=own-saved', { token: 'cat' });
  ok(r.status === 200 && r.body.canDecide === true && !r.body.whyNot, 'approval page: an approver with no part in it may decide', r.text.slice(0, 300));
  r = await call('POST', '/api/event/approval/decide', { token: 'cat', body: { eventId: 'own-saved', id: 'reqownsaved', decision: 'approve' } });
  ok(r.status === 200 && FB.docs['events/own-saved'].published === true, 'decide: and their approval puts it live', r.status + ' ' + r.text.slice(0, 200));

  /* ann sent it; cat sent it again */
  await request('own-again', { contributors: ['ann@timesinternet.in'], resubmittedBy: 'cat@timesinternet.in' });
  r = await call('GET', '/api/event/approval?eventId=own-again', { token: 'cat' });
  ok(r.status === 200 && r.body.canDecide === false && /sent these changes for approval again/.test(r.body.whyNot) && r.body.request.resubmittedBy === 'cat@timesinternet.in', 'approval page: the person who sent it again is told someone else has to approve it', r.text.slice(0, 300));
  r = await call('POST', '/api/event/approval/decide', { token: 'cat', body: { eventId: 'own-again', id: 'reqownagain', decision: 'approve' } });
  ok(r.status === 403 && r.body.code === 'not-an-approver', 'decide: refused for them too', r.status + ' ' + r.text);
  r = await call('POST', '/api/event/approval/decide', { token: 'ann', body: { eventId: 'own-again', id: 'reqownagain', decision: 'approve' } });
  ok(r.status === 403 && /You sent these changes/.test(r.body.error), 'decide: and for the person who sent it first, as before', r.status + ' ' + r.text);
  r = await call('POST', '/api/event/approval/decide', { token: 'ben', body: { eventId: 'own-again', id: 'reqownagain', decision: 'reject', note: 'Not yet' } });
  ok(r.status === 200 && FB.docs['events/own-again/approvals/reqownagain'].status === 'rejected', 'decide: someone with no part in it may send it back', r.status + ' ' + r.text);

  /* a request sent again: who sent it again is kept with it (api.js handleApprovalRequest) */
  FB.docs['events/own-send'] = { name: 'Own Changes Summit 2027', createdAt: NOW, site: { version: 2, templateId: 'gen-own-send' } };
  FB.docs['events/own-send/changes/c1'] = { version: 1, at: NOW, by: 'ann@timesinternet.in', summary: '1 section edited', items: [] };
  FB.docs['events/own-send/changes/c2'] = { version: 2, at: NOW, by: 'ben@timesinternet.in', summary: '1 section edited', items: [] };
  await save('events/own-send/site/versions/2/page.html', PAGE);
  await save('events/own-send/site/page.html', PAGE);
  r = await call('POST', '/api/event/approval/request', { token: 'ann', body: { eventId: 'own-send' } });
  var sentId = r.body && r.body.id;
  ok(r.status === 200 && sentId, 'request: sent', r.status + ' ' + r.text.slice(0, 300));
  r = await call('POST', '/api/event/approval/request', { token: 'cat', body: { eventId: 'own-send' } });
  var sent = FB.docs['events/own-send/approvals/' + sentId] || {};
  ok(r.status === 200 && r.body.updated === true && sent.requestedBy === 'ann@timesinternet.in' && sent.resubmittedBy === 'cat@timesinternet.in' &&
    JSON.stringify(sent.contributors) === '["ann@timesinternet.in","ben@timesinternet.in"]', 'request: sent again, it names who sent it, who sent it again and who saved', JSON.stringify(sent).slice(0, 300));
  var who = await Promise.all(['ann', 'ben', 'cat'].map(function (t) { return call('POST', '/api/event/approval/decide', { token: t, body: { eventId: 'own-send', id: sentId, decision: 'approve' } }); }));
  ok(who.every(function (x) { return x.status === 403; }) && !FB.docs['events/own-send'].published, 'decide: none of the three may approve it', who.map(function (x) { return x.status; }).join(' '));
  r = await call('POST', '/api/event/approval/decide', { token: 'sachitanand.rai', body: { eventId: 'own-send', id: sentId, decision: 'approve' } });
  ok(r.status === 200 && FB.docs['events/own-send'].published === true, 'decide: an admin with no part in it approves it', r.status + ' ' + r.text.slice(0, 200));

  /* the owner's switch on: each of them may approve their own */
  approvers(true);
  await request('own-on', { contributors: ['ann@timesinternet.in', 'ben@timesinternet.in'], resubmittedBy: 'cat@timesinternet.in' });
  r = await call('GET', '/api/event/approval?eventId=own-on', { token: 'ben' });
  ok(r.status === 200 && r.body.canDecide === true && r.body.allowSelf === true, 'switch on: a person who saved some of them may decide', r.text.slice(0, 300));
  r = await call('POST', '/api/event/approval/decide', { token: 'ben', body: { eventId: 'own-on', id: 'reqownon', decision: 'approve' } });
  ok(r.status === 200 && FB.docs['events/own-on'].published === true, 'switch on: and approve them', r.status + ' ' + r.text.slice(0, 200));
  ok(FB.docs['config/approvals'].allowSelf === true, 'the switch itself is never changed by any of this');

  if (failures.length) { console.log('approve-own-changes: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('approve-own-changes: all ' + checks + ' checks passed');
  process.exit(0);
})().catch(function (e) { console.log('approve-own-changes: the checks did not run — ' + (e && e.stack)); process.exit(1); });
