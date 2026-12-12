/* node functions/lib/access-control.test.js — Settings › Access (the owner, 10 Nov 2026: "Create a access management
   section for this project where I can give access to other users"; company accounts plus invited ones, four roles,
   chosen portals, first admin sachitanand.rai@timesinternet.in), against an in-memory Firestore through the real
   router (lib/api.js handleApi):
     1. the rule (lib/access-control.js): who is let in and as what, what a request needs, which events are theirs;
     2. the list's changes: admins only, the last admin kept, nobody demoting or removing themselves, every change
        logged, nothing written by reading;
     3. through the router: a Viewer reads and changes nothing, an Editor in chosen portals sees and opens only
        those portals' events (the list, one event, a body that names one, a new event's portal, the preview page,
        the ET portal list), a blocked company account and an uninvited Google account are refused, an invited one
        is let in; the approvers are the Approvers and Admins;
     4. GET/POST /api/access;
     5. the pages: sign-in asks the server, no company-only hint, the denied messages, Settings › Access;
     7. Books roles on the server (Designer, Content editor, none): stored, read, changed, logged, shown, and let in.
   No network, no real project. Exits 1 on any failure. */
'use strict';

var fs = require('fs');
var path = require('path');
var EventEmitter = require('events');
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 700) : '') + '\n');
}
['log', 'info', 'warn', 'error'].forEach(function (k) { console[k] = function () {}; });
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

/* ---------- an in-memory Firestore, just enough ---------- */
function isDelete(v) { return !!v && typeof v === 'object' && (/Delete/i.test((v.constructor && v.constructor.name) || '') || v.methodName === 'FieldValue.delete'); }
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function fakeFb() {
  var docs = {}, seq = 0, failReads = false;
  function snap(p) {
    var d = docs[p];
    return { id: p.split('/').pop(), exists: !!d, ref: docRef(p), data: function () { return d ? clone(d) : undefined; }, get: function (k) { return d ? d[k] : undefined; } };
  }
  function write(p, kind, data, o) {
    if (kind === 'set' && !(o && o.merge)) docs[p] = {};
    if (!docs[p]) docs[p] = {};
    Object.keys(data).forEach(function (k) { if (isDelete(data[k])) delete docs[p][k]; else docs[p][k] = clone(data[k]); });
  }
  function docRef(p) {
    return {
      id: p.split('/').pop(), path: p,
      collection: function (n) { return colRef(p + '/' + n); },
      get: function () { return failReads && /^config\/access$/.test(p) ? Promise.reject(new Error('UNAVAILABLE')) : Promise.resolve(snap(p)); },
      set: function (data, o) { write(p, 'set', data, o); return Promise.resolve(); },
      update: function (data) { if (!docs[p]) return Promise.reject(new Error('NOT_FOUND ' + p)); write(p, 'update', data); return Promise.resolve(); },
      delete: function () { delete docs[p]; return Promise.resolve(); }
    };
  }
  function colRef(p, filters) {
    filters = filters || [];
    var q = {
      path: p,
      doc: function (id) { return docRef(p + '/' + (id || ('auto' + String(++seq).padStart(4, '0')))); },
      add: function (data) { var r = docRef(p + '/auto' + String(++seq).padStart(4, '0')); docs[r.path] = clone(data); return Promise.resolve(r); },
      orderBy: function () { return q; }, limit: function () { return q; }, select: function () { return q; },
      where: function (field, op, value) { return colRef(p, filters.concat([{ field: field, value: value }])); },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; })
          .filter(function (k) { return filters.every(function (f) { return docs[k][f.field] === f.value; }); }).map(snap);
        return Promise.resolve({ docs: list, size: list.length, empty: !list.length, forEach: function (f) { list.forEach(f); } });
      }
    };
    return q;
  }
  var db = {
    collection: function (n) { return colRef(n); },
    runTransaction: function (fn) {
      var tx = {
        get: function (r) { return r.get(); },
        set: function (r, d, o) { write(r.path, 'set', d, o); return tx; },
        update: function (r, d) { write(r.path, 'update', d); return tx; },
        delete: function (r) { delete docs[r.path]; return tx; }
      };
      return Promise.resolve().then(function () { return fn(tx); });
    }
  };
  /* "Bearer <name>" signs in as <name>@timesinternet.in; a token with an @ is that address; "pw:<name>" is an
     email/password sign-in; "unverified:<name>" an address Google has not verified */
  var auth = { verifyIdToken: function (t) {
    if (t === 'bad') return Promise.reject(new Error('bad token'));
    var provider = /^pw:/.test(t) ? 'password' : 'google.com', verified = !/^unverified:/.test(t);
    var name = t.replace(/^(pw|unverified):/, '');
    var email = name.indexOf('@') !== -1 ? name : name + '@timesinternet.in';
    return Promise.resolve({ email: email, uid: 'u-' + name.replace(/[^a-z0-9]/gi, ''), email_verified: verified, firebase: { sign_in_provider: provider } });
  } };
  return { db: db, auth: auth, docs: docs, bucket: { name: 'b', file: function () { return { download: function () { return Promise.reject(Object.assign(new Error('none'), { code: 404 })); }, save: function () { return Promise.resolve(); } }; } },
    failReads: function (on) { failReads = on; } };
}

var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
delete process.env.ACCESS_CONFIG_DOC;
var AC = require('./access-control');
var api = require('./api');
var access = require('./access');

/* stream: true sends the body as a stream (no rawBody), the way a plain Node server receives it */
function call(method, url, token, body, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var headers = { host: 'localhost', 'x-forwarded-for': '10.8.0.' + Math.floor(Math.random() * 250) };
    if (token) headers.authorization = 'Bearer ' + token;
    var text = body ? JSON.stringify(body) : '';
    if (text) headers['content-type'] = 'application/json';
    var req;
    if (opts.stream) {
      req = new EventEmitter();
      req.method = method; req.url = url; req.headers = headers; req.socket = {}; req.resume = function () {};
      setImmediate(function () { if (text) req.emit('data', Buffer.from(text)); req.emit('end'); });
    } else {
      req = { method: method, url: url, headers: headers, socket: {}, rawBody: Buffer.from(text) };
      req.on = function () { return req; }; req.resume = function () {};
    }
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, h) { res.statusCode = s; Object.keys(h || {}).forEach(function (k) { res.headers[k.toLowerCase()] = h[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) { var t = b ? String(b) : ''; var j = null; try { j = JSON.parse(t); } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: t, headers: res.headers }); }
    };
    api.handleApi(req, res);
  });
}
var CREATED = '2026-10-01T09:00:00.000Z';
function makeEvent(id, extra) {
  FB.docs['events/' + id] = Object.assign({ name: 'Event ' + id, createdAt: CREATED, createdBy: 'someone@timesinternet.in', updatedAt: CREATED, status: 'draft' }, extra || {});
}
function setList(members, defaultRole) {
  FB.docs['config/access'] = { defaultRole: defaultRole || 'editor', members: members, stored: true };
  AC.forget();
}
function M(role, portals) { return { role: role, portals: portals || ['*'] }; }
function ids(items) { return (items || []).map(function (e) { return e.id; }).sort().join(','); }
function g(email, extra) { return Object.assign({ email: email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }, extra || {}); }

(async function () {
  /* ================= 1. the rule ================= */
  var cfg0 = AC._test.startingPoint(['Boss@TimesInternet.in', 'not an address']);
  check('1 the starting point: the first admin and the approvers named before, as Approvers', cfg0.members['sachitanand.rai@timesinternet.in'].role === 'admin' &&
    cfg0.members['boss@timesinternet.in'].role === 'approver' && Object.keys(cfg0.members).length === 2 && cfg0.defaultRole === 'editor', cfg0);
  check('1 …its approvers: the Approvers and Admins, sorted', JSON.stringify(AC.approverEmails(cfg0)) === '["boss@timesinternet.in","sachitanand.rai@timesinternet.in"]');
  var cfg1 = AC._test.normalise({ defaultRole: 'viewer', members: {
    'Ext@Gmail.com': M('editor', ['cio', 'nonsense', 'cio']), 'gone@timesinternet.in': M('blocked'), 'bad@x': M('editor'),
    'who@timesinternet.in': { role: 'superuser' }, 'v@timesinternet.in': M('viewer', ['hr']), 'a@timesinternet.in': M('admin', ['cio']) } });
  check('1 a stored list is read safely: addresses in lower case, unknown roles and portals dropped, an admin on every portal',
    JSON.stringify(Object.keys(cfg1.members).sort()) === '["a@timesinternet.in","ext@gmail.com","gone@timesinternet.in","v@timesinternet.in"]' &&
    JSON.stringify(cfg1.members['ext@gmail.com'].portals) === '["cio"]' && JSON.stringify(cfg1.members['a@timesinternet.in'].portals) === '["*"]' && cfg1.defaultRole === 'viewer', cfg1.members);
  var a;
  a = AC.accessOf(cfg1, g('new@timesinternet.in'));
  check('1 a company account not on the list: the default role (here Viewer), every portal', a.role === 'viewer' && a.portals[0] === '*' && a.member === false, a);
  a = AC.accessOf(cfg0, g('new@TimesInternet.in'));
  check('1 …Editor by default, as before Access existed', a.role === 'editor' && a.email === 'new@timesinternet.in', a);
  a = AC.accessOf(cfg1, g('ext@gmail.com'));
  check('1 an invited Google account on another domain: let in, as invited', a.role === 'editor' && JSON.stringify(a.portals) === '["cio"]' && a.member === true, a);
  check('1 an uninvited one: outside', AC.accessOf(cfg1, g('stranger@gmail.com')).denied === 'outside');
  check('1 a blocked company account: blocked', AC.accessOf(cfg1, g('gone@timesinternet.in')).denied === 'blocked');
  check('1 not a verified Google sign-in: signin', AC.accessOf(cfg1, g('new@timesinternet.in', { email_verified: false })).denied === 'signin' &&
    AC.accessOf(cfg1, g('new@timesinternet.in', { firebase: { sign_in_provider: 'password' } })).denied === 'signin' && AC.accessOf(cfg1, null).denied === 'signin');
  check('1 can(): Viewer < Editor < Approver < Admin', AC.can({ role: 'approver' }, 'editor') && !AC.can({ role: 'editor' }, 'approver') && AC.can({ role: 'viewer' }, 'viewer') &&
    !AC.can({ role: 'viewer' }, 'editor') && AC.can({ role: 'admin' }, 'admin') && !AC.can({ denied: 'blocked' }, 'viewer'));
  check('1 needFor: reading needs Viewer, changing needs Editor', AC.needFor('GET', '/api/events') === 'viewer' && AC.needFor('PATCH', '/api/event') === 'editor' &&
    AC.needFor('POST', '/api/event/publish') === 'editor' && AC.needFor('DELETE', '/api/event') === 'editor');
  check('1 …a Viewer may still talk to ETB2B AI on the dashboard, keep a working portal and open mailers', ['POST /api/dash-bot', 'POST /api/dash-bot/turn', 'PUT /api/me/working-portal',
    'POST /api/promo/mailer/doc', 'POST /api/promo/mailer/render', 'POST /api/promo/social/html'].every(function (r) { var p = r.split(' '); return AC.needFor(p[0], p[1]) === 'viewer'; }));
  check('1 …the access list\'s changes need Admin, reading it Viewer — one\'s own access anyone let in (Books only included)', AC.needFor('POST', '/api/access/member') === 'admin' && AC.needFor('POST', '/api/access/default') === 'admin' &&
    AC.needFor('GET', '/api/access') === 'viewer' && AC.needFor('GET', '/api/access/me?x=1') === 'books' && AC.needFor('POST', '/api/access/me') === 'admin');
  var cio = { email: 'e@timesinternet.in', role: 'editor', portals: ['cio'] }, all = { email: 'x@timesinternet.in', role: 'editor', portals: ['*'] };
  check('1 eventOk: on every portal, any event', AC.eventOk(all, { portal: 'hr', createdAt: CREATED }));
  check('1 …in chosen portals: their portals\' events only', AC.eventOk(cio, { portal: 'cio', createdAt: CREATED }) && !AC.eventOk(cio, { portal: 'hr', createdAt: CREATED }));
  check('1 …an event with no portal yet: only one they made', AC.eventOk(cio, { createdAt: CREATED, createdBy: 'E@timesinternet.in' }) && !AC.eventOk(cio, { createdAt: CREATED, createdBy: 'other@timesinternet.in' }));
  check('1 …one that does not exist yet, or is still being made: not refused here', AC.eventOk(cio, null) && AC.eventOk(cio, { portal: 'hr' }));
  check('1 …an admin works on every portal, whatever is stored', AC.eventOk({ role: 'admin', portals: ['cio'] }, { portal: 'hr', createdAt: CREATED }));
  check('1 the sentences name the product, the portal and who to ask', /ETB2B EventSphere/.test(AC.deniedSentence('outside')) && /invite/.test(AC.deniedSentence('outside')) &&
    /no longer has access/.test(AC.deniedSentence('blocked')) && /ETHRWorld, which is not one of your portals \(ETCIO\)/.test(AC.outsideSentence(cio, 'hr')) &&
    /view-only access \(Viewer\)/.test(AC.refusedSentence({ role: 'viewer' }, 'editor')) && /Only an admin/.test(AC.refusedSentence({ role: 'editor' }, 'admin')));

  /* reading never writes; a list that cannot be read keeps the last one, or the rule before Access */
  AC.forget();
  var r0 = await AC.readConfig(FB);
  check('1 nothing saved: the starting point, and nothing is written by reading', r0.stored === false && r0.members['sachitanand.rai@timesinternet.in'].role === 'admin' && !FB.docs['config/access']);
  setList({ 'sachitanand.rai@timesinternet.in': M('admin'), 'v@timesinternet.in': M('viewer') });
  r0 = await AC.readConfig(FB);
  FB.failReads(true); AC.forget();
  var r1 = await AC.readConfig(FB);
  check('1 a read that fails keeps the last list read', r1.stored === true && r1.members['v@timesinternet.in'].role === 'viewer', r1);
  FB.failReads(false); AC.forget();

  /* ================= 2. changing the list ================= */
  delete FB.docs['config/access'];
  FB.docs['config/approvals'] = { approvers: ['boss@timesinternet.in'], required: true };
  AC.forget();
  var err = null;
  try { await AC.setMember(FB, 'boss@timesinternet.in', { email: 'x@gmail.com', role: 'editor', portals: ['*'] }); } catch (e) { err = e; }
  check('2 an Approver is not an admin: refused, nothing written', err && err.code === 'not-admin' && err.status === 403 && !FB.docs['config/access'], err && err.message);
  var cfg = await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: ' Guest@Gmail.com ', name: 'Guest Speaker', role: 'editor', portals: ['cio', 'ciso', 'nope'] });
  var stored = FB.docs['config/access'];
  check('2 the first admin invites someone: stored, from the starting point (the approvers named before kept)', stored && stored.stored === true && stored.members['guest@gmail.com'].role === 'editor' &&
    JSON.stringify(stored.members['guest@gmail.com'].portals) === '["cio","ciso"]' && stored.members['boss@timesinternet.in'].role === 'approver' &&
    stored.members['sachitanand.rai@timesinternet.in'].role === 'admin' && stored.members['guest@gmail.com'].name === 'Guest Speaker' && stored.members['guest@gmail.com'].addedBy === 'sachitanand.rai@timesinternet.in', stored);
  check('2 …the answer is the list as it now is', cfg.stored === true && cfg.members['guest@gmail.com'].role === 'editor');
  var logs = Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; }).map(function (k) { return FB.docs[k]; });
  check('2 …and logged, with who and what', logs.length === 1 && logs[0].action === 'added' && logs[0].email === 'guest@gmail.com' && logs[0].by === 'sachitanand.rai@timesinternet.in' &&
    logs[0].before === null && logs[0].after.role === 'editor', logs);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'guest@gmail.com', role: 'editor', portals: ['cio', 'ciso'] });
  logs = Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; });
  check('2 saving the same again changes and logs nothing', logs.length === 1);
  var bad = [];
  for (var t of [{ email: 'nope', role: 'editor', portals: ['*'] }, { email: 'a@b.co', role: 'owner', portals: ['*'] }, { email: 'a@b.co', role: 'editor', portals: ['nope'] }]) {
    try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', t); bad.push('accepted'); } catch (e) { bad.push(e.code); }
  }
  check('2 a bad address, role or portal list is refused in words', bad.join() === 'bad-email,bad-role,no-portals', bad);
  err = null;
  try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'sachitanand.rai@timesinternet.in', role: 'editor', portals: ['*'] }); } catch (e) { err = e; }
  check('2 an admin cannot take away their own admin access', err && err.code === 'self', err && err.message);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'second@timesinternet.in', role: 'admin', portals: ['cio'] });
  check('2 a second admin: stored on every portal', JSON.stringify(FB.docs['config/access'].members['second@timesinternet.in'].portals) === '["*"]');
  await AC.setMember(FB, 'second@timesinternet.in', { email: 'sachitanand.rai@timesinternet.in', role: 'approver', portals: ['*'] });
  check('2 …who may change the first admin', FB.docs['config/access'].members['sachitanand.rai@timesinternet.in'].role === 'approver');
  err = null;
  try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'second@timesinternet.in', role: 'viewer', portals: ['*'] }); } catch (e) { err = e; }
  check('2 …who is then no admin any more: refused', err && err.code === 'not-admin');
  err = null;
  try { await AC.removeMember(FB, 'second@timesinternet.in', 'second@timesinternet.in'); } catch (e) { err = e; }
  check('2 an admin cannot remove themselves', err && err.code === 'self');
  await AC.setMember(FB, 'second@timesinternet.in', { email: 'sachitanand.rai@timesinternet.in', role: 'admin', portals: ['*'] });
  /* the last admin: forcing the only other admin's demotion through a list with one admin left */
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'second@timesinternet.in', role: 'editor', portals: ['*'] });
  err = null;
  try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'sachitanand.rai@timesinternet.in', role: 'blocked' }); } catch (e) { err = e; }
  check('2 the last admin cannot be demoted (by themselves: refused as self)', err && (err.code === 'self' || err.code === 'last-admin'));
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'gone@timesinternet.in', role: 'blocked', portals: ['cio'] });
  check('2 a colleague can be blocked (stored as No access, every portal)', FB.docs['config/access'].members['gone@timesinternet.in'].role === 'blocked');
  await AC.removeMember(FB, 'sachitanand.rai@timesinternet.in', 'guest@gmail.com');
  logs = Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; }).map(function (k) { return FB.docs[k]; });
  var last = logs[logs.length - 1];
  check('2 taking someone off the list: gone, logged with what they were (an invited account: no access after)', !FB.docs['config/access'].members['guest@gmail.com'] && last.action === 'removed' &&
    last.before.role === 'editor' && last.after === null, last);
  await AC.removeMember(FB, 'sachitanand.rai@timesinternet.in', 'second@timesinternet.in');
  last = Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; }).map(function (k) { return FB.docs[k]; }).pop();
  check('2 …a company account: back to the company default, said so', last.after && last.after.role === 'editor' && last.after.note === 'company default', last);
  await AC.setDefaultRole(FB, 'sachitanand.rai@timesinternet.in', 'viewer');
  check('2 the default for company accounts: Viewer', FB.docs['config/access'].defaultRole === 'viewer');
  err = null;
  try { await AC.setDefaultRole(FB, 'sachitanand.rai@timesinternet.in', 'admin'); } catch (e) { err = e; }
  check('2 …only Editor or Viewer', err && err.code === 'bad-role');
  await AC.setDefaultRole(FB, 'sachitanand.rai@timesinternet.in', 'editor');
  var lg = await AC.readLog(FB, 50);
  check('2 readLog gives the changes in words for the page', lg.length >= 6 && lg.every(function (l) { return l.at && l.by && l.action; }), lg.length);

  /* ================= 3. through the router ================= */
  makeEvent('ac-cio-1', { name: 'CIO Summit', portal: 'cio' });
  makeEvent('ac-hr-1', { name: 'HR Summit', portal: 'hr' });
  makeEvent('ac-none-mine', { name: 'Mine, no portal', createdBy: 'scoped@timesinternet.in' });
  makeEvent('ac-none-other', { name: 'Theirs, no portal', createdBy: 'other@timesinternet.in' });
  setList({
    'sachitanand.rai@timesinternet.in': M('admin'), 'scoped@timesinternet.in': M('editor', ['cio']), 'look@timesinternet.in': M('viewer'),
    'gone@timesinternet.in': M('blocked'), 'guest@gmail.com': M('editor', ['cio']), 'appr@timesinternet.in': M('approver', ['*'])
  });
  var r = await call('GET', '/api/events', 'scoped');
  check('3 an Editor on ETCIO lists ETCIO\'s events and the ones without a portal they made', r.status === 200 && ids(r.body.items) === 'ac-cio-1,ac-none-mine', r.body && ids(r.body.items));
  r = await call('GET', '/api/events', 'anyone');
  check('3 a company account not on the list (Editor, every portal) lists them all', r.status === 200 && ['ac-cio-1', 'ac-hr-1', 'ac-none-mine', 'ac-none-other'].every(function (id) { return ids(r.body.items).indexOf(id) !== -1; }));
  r = await call('GET', '/api/event?eventId=ac-hr-1', 'scoped');
  check('3 …opening another portal\'s event: 403 not-your-portal, in words', r.status === 403 && r.body.code === 'not-your-portal' && /ETHRWorld, which is not one of your portals \(ETCIO\)/.test(r.body.error), r.text);
  r = await call('GET', '/api/event?eventId=ac-cio-1', 'scoped');
  check('3 …their own portal\'s: 200', r.status === 200 && r.body.name === 'CIO Summit', r.text.slice(0, 200));
  var before = JSON.stringify(FB.docs['events/ac-hr-1']);
  r = await call('PATCH', '/api/event', 'scoped', { eventId: 'ac-hr-1', name: 'Taken over' }, { stream: true });
  check('3 a body that names another portal\'s event (read from the stream): 403, nothing written', r.status === 403 && r.body.code === 'not-your-portal' && JSON.stringify(FB.docs['events/ac-hr-1']) === before, r.text);
  r = await call('PATCH', '/api/event', 'scoped', { eventId: 'ac-cio-1', name: 'CIO Summit 2027' }, { stream: true });
  check('3 …their own (the route reads the body the check already read): 200, saved', r.status === 200 && FB.docs['events/ac-cio-1'].name === 'CIO Summit 2027', r.text);
  r = await call('PATCH', '/api/event', 'scoped', { eventId: 'ac-cio-1', portal: 'hr' }, { stream: true });
  check('3 …moving it to a portal not theirs: 403', r.status === 403 && r.body.code === 'not-your-portal' && FB.docs['events/ac-cio-1'].portal === 'cio', r.text);
  r = await call('POST', '/api/event', 'scoped', { eventId: 'ac-new-hr', name: 'New HR', portal: 'hr' });
  check('3 creating an event on a portal not theirs: 403, nothing created', r.status === 403 && !FB.docs['events/ac-new-hr'], r.text);
  r = await call('POST', '/api/event/clone', 'scoped', { sourceEventId: 'ac-hr-1', eventId: 'ac-copy' }, { stream: true });
  check('3 copying another portal\'s event: 403', r.status === 403 && r.body.code === 'not-your-portal', r.text);
  r = await call('GET', '/api/et/portals', 'scoped');
  check('3 the ET portal list (Create Event, previous editions) offers only theirs', r.status === 200 && JSON.stringify(r.body.portals.map(function (p) { return p.slug; })) === '["cio"]', r.body);
  r = await call('GET', '/api/et/portals', 'anyone');
  check('3 …everyone else gets all of them', r.status === 200 && r.body.portals.length > 5);
  r = await call('PUT', '/api/me/working-portal', 'scoped', { workingPortal: 'hr' });
  check('3 the dashboard\'s working portal: not one that is not theirs', r.status === 403 && r.body.code === 'not-your-portal' && /^That is ETHRWorld, which is not one of your portals/.test(r.body.error), r.text);
  r = await call('PUT', '/api/me/working-portal', 'scoped', { workingPortal: 'cio' });
  var r2 = await call('PUT', '/api/me/working-portal', 'scoped', { workingPortal: 'all' });
  check('3 …their own, or All portals (which lists only theirs)', r.status === 200 && r2.status === 200, [r.text, r2.text]);
  r = await call('GET', '/api/events/portal-evidence', 'scoped');
  check('3 a report over every portal (Fill in portals): refused to someone in chosen portals', r.status === 403 && r.body.code === 'not-your-portal', r.text);
  r = await call('GET', '/preview/ac-hr-1', 'scoped');
  check('3 the preview of another portal\'s event: a 403 page that says so', r.status === 403 && /This event is not in your portals/.test(r.text), r.status);

  r = await call('GET', '/api/events', 'look');
  check('3 a Viewer reads', r.status === 200 && r.body.items.length >= 4);
  before = JSON.stringify(FB.docs['events/ac-cio-1']);
  r = await call('PATCH', '/api/event', 'look', { eventId: 'ac-cio-1', name: 'Changed by a viewer' });
  check('3 …and changes nothing: 403 view-only, in words', r.status === 403 && r.body.code === 'view-only' && /view-only access \(Viewer\)/.test(r.body.error) && JSON.stringify(FB.docs['events/ac-cio-1']) === before, r.text);
  r = await call('DELETE', '/api/event?eventId=ac-cio-1', 'look');
  check('3 …deleting neither', r.status === 403 && r.body.code === 'view-only' && !FB.docs['events/ac-cio-1'].deletedAt);
  r = await call('PUT', '/api/me/working-portal', 'look', { workingPortal: 'cio' });
  check('3 …but may keep their own working portal', r.status === 200, r.text);

  r = await call('GET', '/api/events', 'gone');
  check('3 a blocked company account: 403 no-access, in words', r.status === 403 && r.body.code === 'no-access' && /no longer has access/.test(r.body.error), r.text);
  r = await call('GET', '/api/events', 'stranger@gmail.com');
  check('3 an uninvited Google account: 403 no-access', r.status === 403 && r.body.code === 'no-access' && /has not been given access/.test(r.body.error), r.text);
  r = await call('GET', '/api/events', 'guest@gmail.com');
  check('3 an invited Google account: let in, to its portals', r.status === 200 && ids(r.body.items) === 'ac-cio-1', r.body && ids(r.body.items));
  r = await call('GET', '/api/events', 'pw:anyone');
  check('3 not a Google sign-in: refused', r.status === 403, r.status);

  r = await call('GET', '/api/settings/approvals', 'anyone');
  check('3 the approvers are the Approvers and Admins of the access list', r.status === 200 && JSON.stringify(r.body.approvers) === '["appr@timesinternet.in","sachitanand.rai@timesinternet.in"]' && r.body.approversFrom === 'access', r.body);
  r = await call('DELETE', '/api/event?eventId=ac-hr-1', 'anyone');
  check('3 …so an Editor cannot delete an event', r.status === 403 && r.body.code === 'not-an-approver', r.text);
  r = await call('DELETE', '/api/event?eventId=ac-hr-1', 'appr');
  check('3 …an Approver can', r.status === 200 && !!FB.docs['events/ac-hr-1'].deletedAt, r.text);

  /* ================= 4. GET / POST /api/access ================= */
  r = await call('GET', '/api/access/me', 'scoped');
  check('4 /api/access/me: their role, portals and the roster, no list', r.status === 200 && r.body.you.role === 'editor' && JSON.stringify(r.body.you.portals) === '["cio"]' &&
    r.body.canManage === false && !r.body.members && r.body.portals.length > 5 && JSON.stringify(r.body.admins) === '["sachitanand.rai@timesinternet.in"]', r.body);
  r = await call('GET', '/api/access', 'look');
  check('4 GET /api/access for someone not an admin: their own access only', r.status === 200 && r.body.you.role === 'viewer' && !r.body.members && !r.body.log);
  r = await call('GET', '/api/access', 'sachitanand.rai');
  check('4 …for an admin: everyone on the list, admins first, and the changes', r.status === 200 && r.body.canManage === true && r.body.members[0].role === 'admin' &&
    r.body.members.some(function (m) { return m.email === 'guest@gmail.com' && m.company === false; }) && Array.isArray(r.body.log) && r.body.defaultRole === 'editor', r.body);
  r = await call('POST', '/api/access/member', 'appr', { email: 'x@gmail.com', role: 'admin' });
  check('4 an Approver cannot change the list: 403 not-admin', r.status === 403 && r.body.code === 'not-admin' && !FB.docs['config/access'].members['x@gmail.com'], r.text);
  r = await call('POST', '/api/access/member', 'look', { email: 'x@gmail.com', role: 'admin' });
  check('4 …nor a Viewer', r.status === 403 && r.body.code === 'not-admin');
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'Partner@Agency.co', role: 'viewer', portals: ['ciso'], name: 'Agency' });
  check('4 an admin invites someone: 200, the list as it now is', r.status === 200 && r.body.members.some(function (m) { return m.email === 'partner@agency.co' && m.role === 'viewer' && m.portals[0] === 'ciso'; }) &&
    r.body.log[0] && r.body.log.some(function (l) { return l.email === 'partner@agency.co'; }), r.text.slice(0, 300));
  r = await call('GET', '/api/events', 'partner@agency.co');
  check('4 …who can then sign in, to ETCISO only (nothing there yet)', r.status === 200 && r.body.items.length === 0, r.text.slice(0, 200));
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'sachitanand.rai@timesinternet.in', role: 'viewer', portals: ['*'] });
  check('4 the admin demoting themselves: 400 self, in words', r.status === 400 && r.body.code === 'self' && /your own admin access/.test(r.body.error), r.text);
  r = await call('POST', '/api/access/remove', 'sachitanand.rai', { email: 'partner@agency.co' });
  check('4 taking them off: 200', r.status === 200 && !r.body.members.some(function (m) { return m.email === 'partner@agency.co'; }));
  r = await call('GET', '/api/events', 'partner@agency.co');
  check('4 …and they are refused at once (the cache dropped by the change)', r.status === 403 && r.body.code === 'no-access', r.text);
  r = await call('POST', '/api/access/default', 'sachitanand.rai', { role: 'viewer' });
  check('4 the company default set to Viewer: 200', r.status === 200 && r.body.defaultRole === 'viewer');
  r = await call('PATCH', '/api/event', 'anyone', { eventId: 'ac-cio-1', name: 'x' });
  check('4 …a company account not on the list now reads only', r.status === 403 && r.body.code === 'view-only', r.text);
  await call('POST', '/api/access/default', 'sachitanand.rai', { role: 'editor' });
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'nobody', role: 'editor', portals: ['*'] });
  check('4 a bad address: 400 bad-email', r.status === 400 && r.body.code === 'bad-email', r.text);
  r = await call('GET', '/api/access', 'bad');
  check('4 an expired sign-in: 401', r.status === 401);

  /* ================= 5. the pages ================= */
  var AUTH = read('auth.js'), INDEX = read('index.html'), SET = read('settings.html'), SA = read('settings-access.js');
  check('5 sign-in no longer hints Google to company accounts only', !/hd:\s*ALLOWED_DOMAIN/.test(AUTH) && /prompt: 'select_account'/.test(AUTH));
  check('5 …and asks the server right after the popup, signing out an account it refuses', /fetch\('\/api\/access\/me'/.test(AUTH) && /r\.status !== 403/.test(AUTH) && /revamp\/domain-not-allowed/.test(AUTH));
  check('5 …a remembered sign-in on another domain is no longer signed out by the page (the server decides)', !/if \(user && !isAllowedEmail\(user\.email\)\)/.test(AUTH));
  check('5 the sign-in page names invited accounts and says why an account was refused', /or the Google account you were invited with/.test(INDEX) && /denied === 'blocked'/.test(INDEX) &&
    /no longer has access to ETB2B EventSphere/.test(INDEX) && /has not been given access to ETB2B EventSphere/.test(INDEX));
  check('5 a Viewer is told on every page (RevampAuth.access, data-rv-role)', /data-rv-role/.test(AUTH) && /View only — you can look at everything here, but not change it\./.test(AUTH) && /access: access,/.test(AUTH));
  check('5 the account menu shows the role and leads to Access & settings', /Access & settings/.test(AUTH) && /settings\.href = '\/settings\.html'/.test(AUTH));
  check('5 Settings has Access first, then Publishing approvals', SET.indexOf('id="ac-body"') !== -1 && SET.indexOf('id="ac-body"') < SET.indexOf('id="pa-body"') &&
    SET.indexOf('settings-access.js') !== -1 && SET.indexOf('settings-access.js') < SET.indexOf('settings.js"') && SET.indexOf('Revamp CMS') === -1);
  check('5 settings-access.js: the four roles and No access, each in words; portals; the default; the log', ['admin', 'approver', 'editor', 'viewer', 'blocked'].every(function (r) { return new RegExp('\\b' + r + ': \'').test(SA); }) &&
    /ORDER = \['admin', 'approver', 'editor', 'viewer', 'blocked'\]/.test(SA) && /All portals/.test(SA) && /Company accounts not on the list below/.test(SA) && /Changes to access/.test(SA) &&
    /C\.saveAccessMember/.test(SA) && /C\.removeAccessMember/.test(SA) && /C\.saveAccessDefault/.test(SA) && /el\('ac-keep'\)\.focus\(\)/.test(SA));
  var esbuild = path.join(ROOT, 'node_modules', '.bin', 'esbuild');
  if (fs.existsSync(esbuild)) {
    var cp = require('child_process');
    ['settings-access.js', 'auth.js', 'settings.js'].forEach(function (f) {
      var out = cp.spawnSync(esbuild, ['--target=es5', '--log-level=error', path.join(ROOT, f)], { encoding: 'utf8' });
      check('5 ' + f + ' is ES5', out.status === 0, out.stderr);
    });
  }
  check('5 the old page rule (access.js) keeps one source of the sentences', /no longer has access/.test(access.deniedMessage('blocked')) && typeof access.accessFor === 'function');

  /* ================= 6. sections (the owner, 17 Nov 2026: share only some sections with the developers) ================= */
  var DEV = AC.PRESETS.filter(function (p) { return p.id === 'developer'; })[0];
  check('6 the Developer preset is the owner\'s eight sections', DEV && JSON.stringify(DEV.sections) === '["dashboard","content","speakers","agenda","sponsors","design","activity","settings"]', DEV);
  var cfg6 = AC._test.normalise({ members: {
    'dev@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['speakers', 'nonsense', 'design'] },
    'old@timesinternet.in': { role: 'editor', portals: ['*'] },
    'boss2@timesinternet.in': { role: 'admin', sections: ['speakers'] },
    'none@timesinternet.in': { role: 'editor', sections: [] },
    'every@timesinternet.in': { role: 'viewer', sections: AC.SECTION_IDS } } });
  check('6 stored sections are read safely: unknown ones dropped, missing = all, an admin has all, all ticked = all',
    JSON.stringify(cfg6.members['dev@timesinternet.in'].sections) === '["speakers","design"]' && JSON.stringify(cfg6.members['old@timesinternet.in'].sections) === '["*"]' &&
    JSON.stringify(cfg6.members['boss2@timesinternet.in'].sections) === '["*"]' && JSON.stringify(cfg6.members['none@timesinternet.in'].sections) === '["*"]' &&
    JSON.stringify(cfg6.members['every@timesinternet.in'].sections) === '["*"]', cfg6.members);
  a = AC.accessOf(cfg6, g('dev@timesinternet.in'));
  check('6 accessOf carries the sections; a company account not on the list has all', JSON.stringify(a.sections) === '["speakers","design"]' &&
    JSON.stringify(AC.accessOf(cfg6, g('newbie@timesinternet.in')).sections) === '["*"]', a);
  check('6 sectionOk: theirs yes, others no, an admin everything', AC.sectionOk(a, 'speakers') && !AC.sectionOk(a, 'marketing') && AC.sectionOk({ role: 'admin', sections: ['speakers'] }, 'marketing') &&
    !AC.sectionOk({ denied: 'blocked' }, 'speakers'));
  var sf = function (m, p) { return JSON.stringify(AC.sectionsFor(m, p)); };
  check('6 sectionsFor: writes by the screen that makes them, sensitive reads, shared routes none',
    sf('POST', '/api/event/speakers') === '["speakers"]' && sf('GET', '/api/event/speakers') === 'null' && sf('DELETE', '/api/event/sessions') === '["agenda"]' &&
    sf('GET', '/api/event/registrations') === '["audience"]' && sf('POST', '/api/promo/mailer/render') === '["marketing"]' && sf('GET', '/api/promo/image') === '["marketing","design"]' &&
    sf('POST', '/api/event') === '["create"]' && sf('PATCH', '/api/event') === 'null' && sf('GET', '/api/event') === 'null' && sf('POST', '/api/event/upload') === 'null' &&
    sf('PUT', '/api/event/site') === '["design"]' && sf('POST', '/api/event/forms') === '["settings","design"]' && sf('GET', '/api/activity/all') === '["all-activity"]' &&
    sf('POST', '/api/people/speakers/merge') === 'null' && sf('GET', '/api/access/me') === 'null' && sf('PUT', '/api/settings/approvals') === '["app-settings"]');
  makeEvent('ac-dev-1', { name: 'Dev Event', portal: 'cio' });
  setList({ 'sachitanand.rai@timesinternet.in': M('admin'), 'dev@timesinternet.in': { role: 'editor', portals: ['*'], sections: DEV.sections } });
  r = await call('GET', '/api/event/registrations?eventId=ac-dev-1', 'dev');
  check('6 through the router: a developer reading registrants (Reporting) — 403 no-section, in words', r.status === 403 && r.body.code === 'no-section' && /does not include Reporting/.test(r.body.error), r.body);
  r = await call('POST', '/api/promo/write', 'dev', { eventId: 'ac-dev-1' });
  check('6 …a promotion — 403 no-section', r.status === 403 && r.body.code === 'no-section', r.body);
  r = await call('POST', '/api/event', 'dev', { eventId: 'ac-dev-new', name: 'New' });
  check('6 …making a new event (Create Event not given) — 403 no-section, nothing written', r.status === 403 && r.body.code === 'no-section' && !FB.docs['events/ac-dev-new'], r.body);
  r = await call('GET', '/api/event?eventId=ac-dev-1', 'dev');
  check('6 …the event itself: 200', r.status === 200 && r.body.name === 'Dev Event', r.text.slice(0, 200));
  r = await call('PATCH', '/api/event', 'dev', { eventId: 'ac-dev-1', name: 'Dev Event 2027' }, { stream: true });
  check('6 …its details (shared): not refused for a section', r.status === 200 && FB.docs['events/ac-dev-1'].name === 'Dev Event 2027', r.body);
  r = await call('GET', '/api/event/history?eventId=ac-dev-1', 'dev');
  check('6 …its Activity log (given): not refused for a section', !(r.body && r.body.code === 'no-section'), r.body);
  r = await call('GET', '/api/event/registrations?eventId=ac-dev-1', 'sachitanand.rai');
  check('6 …an admin reading registrants: not refused for a section', !(r.body && r.body.code === 'no-section'), r.body);
  r = await call('GET', '/api/access/me', 'dev');
  check('6 GET /api/access/me: your sections, every section and the presets', r.status === 200 && JSON.stringify(r.body.you.sections) === JSON.stringify(DEV.sections) &&
    r.body.sections.length === AC.SECTION_IDS.length && r.body.presets[0].id === 'developer', r.body);
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'dev2@timesinternet.in', role: 'editor', portals: ['*'], sections: ['speakers', 'agenda'] });
  check('6 an admin gives someone two sections; the log says so', r.status === 200 && JSON.stringify(FB.docs['config/access'].members['dev2@timesinternet.in'].sections) === '["speakers","agenda"]' &&
    (r.body.log || []).some(function (h) { return h.email === 'dev2@timesinternet.in' && h.action === 'added' && h.after && JSON.stringify(h.after.sections) === '["speakers","agenda"]'; }),
    FB.docs['config/access'].members['dev2@timesinternet.in']);
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'dev2@timesinternet.in', role: 'viewer', portals: ['*'] });
  check('6 …a change that leaves sections out keeps them', r.status === 200 && FB.docs['config/access'].members['dev2@timesinternet.in'].role === 'viewer' &&
    JSON.stringify(FB.docs['config/access'].members['dev2@timesinternet.in'].sections) === '["speakers","agenda"]', FB.docs['config/access'].members['dev2@timesinternet.in']);
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'dev2@timesinternet.in', role: 'viewer', portals: ['*'], sections: ['nothing-real'] });
  check('6 …no real section chosen: 400 no-sections, nothing changed', r.status === 400 && r.body.code === 'no-sections' &&
    JSON.stringify(FB.docs['config/access'].members['dev2@timesinternet.in'].sections) === '["speakers","agenda"]', r.body);
  var AUTH6 = read('auth.js'), EE6 = read('edit-event.html'), SA6 = read('settings-access.js');
  check('6 the pages: auth.js hides what leads to a section not given and covers its page; the console keeps to the sections given',
    /data-rv-nosec/.test(AUTH6) && /function coverPage/.test(AUTH6) && /sectionOk: sectionOk/.test(AUTH6) && /'rv-sections'/.test(AUTH6) &&
    /var VIEW_SECTION = \{/.test(EE6) && /RevampAuth\.sectionOk\(id\)/.test(EE6) && /is not in your access/.test(EE6));
  /* the CTAs of a section not given are not shown (the owner, 17 Nov 2026), and the ones that act from script refuse */
  var sandbox6 = { window: {}, document: { readyState: 'complete', addEventListener: function () {}, querySelectorAll: function () { return []; },
    getElementById: function () { return null; }, documentElement: { setAttribute: function () {} }, cookie: '' },
    location: { pathname: '/Event_Listing.html', search: '', hash: '' }, navigator: {}, setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: function () { return 0; }, clearInterval: function () {}, console: console, URLSearchParams: URLSearchParams, Promise: Promise };
  sandbox6.window = sandbox6; sandbox6.self = sandbox6; sandbox6.addEventListener = function () {}; sandbox6.removeEventListener = function () {};
  sandbox6.document.createElement = function () { return { setAttribute: function () {}, appendChild: function () {}, style: {} }; };
  sandbox6.document.head = { appendChild: function () {} }; sandbox6.document.body = { appendChild: function () {} };
  var RA6 = null;
  try { require('vm').runInNewContext(AUTH6, sandbox6); RA6 = sandbox6.RevampAuth; } catch (e) { RA6 = null; }
  check('6 auth.js: the section of an address and of a console route', RA6 && RA6.sectionOfUrl('/edit-event.html?event=x#content/speakers') === 'speakers' &&
    RA6.sectionOfUrl('marketing.html?event=x&tab=mailers') === 'marketing' && RA6.sectionOfUrl('/create-event.html?new=1') === 'create' &&
    RA6.sectionOfUrl('/edit-event.html?event=x') === null && RA6.sectionOfUrl('/preview/x?draft=1') === null &&
    RA6.sectionOfRoute('audience/insights') === 'dashboard' && RA6.sectionOfRoute('audience/reg') === 'audience' && RA6.sectionOfRoute('settings/history') === 'activity' &&
    RA6.sectionOfRoute('design/editor') === 'design' && RA6.urlOk('/marketing.html?event=x') === true, RA6 && Object.keys(RA6));
  check('6 auth.js hides every kind of CTA: links, the console\'s buttons (data-goto), the events list\'s row buttons, Create Event\'s drafts',
    /'\[data-goto\^="content\/speakers"\]'/.test(AUTH6) && /'\[data-goto\^="design"\]'/.test(AUTH6) && /'\[data-row-action="reports"\]'/.test(AUTH6) &&
    /'\[data-row-action="duplicate"\]'/.test(AUTH6) && /'#create-drafts'/.test(AUTH6) && /'\[data-goto\^="marketing"\]'/.test(AUTH6));
  var DB6 = read('dash-bot-client.js'), ETU6 = read('editor-template-ui.js'), ECC6 = read('editor-chat-client.js');
  check('6 the CTAs that act from script refuse a section not given: the console\'s routes, ETB2B AI\'s pages, the editor\'s record links',
    /RevampAuth\.urlOk\(dest\.url\)/.test(EE6) && /function sectionRefusal\(url\)/.test(DB6) && /if \(sectionRefusal\(url\)\) return failed/.test(DB6) &&
    /RevampAuth\.urlOk\(href\) \? '' : href/.test(ETU6) && /A\.urlOk\(url\) \? '' : url/.test(ECC6));
  /* ETB2B AI itself is given or not (the owner, 17 Nov 2026: "I want to show AI bot on access based") */
  check('6 ETB2B AI is a section; the Developer preset leaves it out; its routes are known', AC.SECTION_IDS.indexOf('ai') !== -1 && DEV.sections.indexOf('ai') === -1 &&
    AC.aiRoute('/api/dash-bot') && AC.aiRoute('/api/chat-edit') && AC.aiRoute('/api/redesign-section') && AC.aiRoute('/api/event/live-view') && !AC.aiRoute('/api/event/speakers'));
  r = await call('POST', '/api/dash-bot', 'dev', { message: 'hello' });
  check('6 through the router: the assistant for someone not given ETB2B AI — 403 no-section, in words', r.status === 403 && r.body.code === 'no-section' && /does not include ETB2B AI/.test(r.body.error), r.body);
  r = await call('GET', '/api/chat/history?eventId=ac-dev-1', 'dev');
  check('6 …the editor chat\'s history too', r.status === 403 && r.body.code === 'no-section', r.body);
  var EAM6 = read('editor-ai-mode.js'), API6 = read('functions/lib/api.js');
  check('6 the pages: the assistant, the editor\'s (phone) switch and Redesign with AI hidden; the editor stays on the canvas, no live view, no panel; no Edit with AI on the preview',
    /ai: \['\.rvc', '#ed-mode-toggle', '\[data-action="redesign-section"\]'/.test(AUTH6) && /function aiAllowed\(\)/.test(EAM6) && /if \(!aiAllowed\(\)\) return 'manual'/.test(EAM6) &&
    /if \(next === 'ai' && !aiAllowed\(\)\) return;/.test(EAM6) && /accessControl\.sectionOk\(user\.access, 'ai'\)/.test(API6) && /group\('ai', 'Assistant'\)/.test(SA6));
  check('6 Settings › Access: sections they can open, All sections, the presets', /Sections they can open/.test(SA6) && /All sections/.test(SA6) && /data-preset/.test(SA6) &&
    /In each event/.test(SA6) && /Main pages/.test(SA6));

  /* ================= B. Books roles on the page (the owner, 26 Nov 2026; docs/bookstudio/PLAN.md, Phase 2) ================= */
  check('B settings-access.js: a Books role — No access, Designer, Content editor; an admin always a Designer; the one line of help',
    /id: '', label: 'No access'/.test(SA6) && /id: 'designer', label: 'Designer'/.test(SA6) && /id: 'content', label: 'Content editor'/.test(SA6) &&
    /Designer \(admins always are\)/.test(SA6) && /Designers set up books and their design; Content editors change pages, text, photos and infographics, not the design\./.test(SA6));
  /* the screen itself, run with a stand-in page: what each row says and what Save sends */
  var saB = (function () {
    var html = '', sent = [], pick = { role: null, books: null, products: [] }, els = {};
    var stub = function (id) { return els[id] || (els[id] = { hidden: false, checked: true, value: '', focus: function () {}, scrollIntoView: function () {}, setAttribute: function () {} }); };
    var body = { querySelectorAll: function (s) { return s === 'input[name="ac-product"]:checked' ? pick.products.map(function (v) { return { value: v }; }) : []; },
      querySelector: function (s) { return s === 'input[name="ac-role"]:checked' ? pick.role : s === 'input[name="ac-books"]:checked' ? pick.books : null; } };
    Object.defineProperty(body, 'innerHTML', { get: function () { return html; }, set: function (v) { html = v; } });
    var d = { you: { email: 'boss@timesinternet.in', role: 'admin', portals: ['*'], sections: ['*'], books: 'designer' }, canManage: true, domain: 'timesinternet.in', defaultRole: 'editor',
      roles: ['admin', 'approver', 'editor', 'viewer', 'blocked'].map(function (x) { return { id: x, label: x }; }), portals: [], sections: [], presets: [], admins: [], log: [
        { action: 'changed', email: 'd@timesinternet.in', before: { role: 'editor', portals: ['*'], sections: ['*'], books: '' }, after: { role: 'editor', portals: ['*'], sections: ['*'], books: 'designer' } }],
      members: [{ email: 'boss@timesinternet.in', role: 'admin', portals: ['*'], books: 'designer' }, { email: 'd@timesinternet.in', role: 'editor', portals: ['*'], books: 'designer' },
        { email: 'c@timesinternet.in', role: 'viewer', portals: ['*'], books: 'content' }, { email: 'n@timesinternet.in', role: 'editor', portals: ['*'] },
        { email: 'b@gmail.com', role: 'blocked', portals: ['*'], books: 'content' }] };
    var now = function (v) { return { then: function (ok) { ok(JSON.parse(JSON.stringify(v))); } }; };
    var Cb = { fmtDate: function () { return ''; }, errText: String, fetchAccess: function () { return now(d); }, saveAccessMember: function (m) { sent.push(m); return now(d); } };
    try { require('vm').runInNewContext(SA6, { window: { RevampCore: Cb }, document: { getElementById: function (id) { return id === 'ac-body' ? body : stub(id); } }, JSON: JSON }); } catch (e) { return { err: e }; }
    var row = function (email) { var i = html.indexOf('data-edit="' + email + '"'); i = i === -1 ? html.indexOf(email) : i; var s = html.lastIndexOf('<li class="ac-row', i); return html.slice(s, html.indexOf('</li>', s)); };
    var rows = { admin: row('boss@timesinternet.in'), designer: row('d@timesinternet.in'), content: row('c@timesinternet.in'), none: row('n@timesinternet.in'), blocked: row('b@gmail.com') };
    var formHtml = html;
    stub('ac-email').value = 'new@timesinternet.in';
    [['editor', 'content', ['events', 'books']], ['viewer', '', ['events']], ['admin', '', []], ['blocked', 'designer', []]].forEach(function (p) {
      pick.role = { value: p[0] }; pick.books = { value: p[1] }; pick.products = p[2]; els['ac-save'].onclick();
    });
    return { rows: rows, form: formHtml, sent: sent };
  })();
  check('B the rows: an admin "Designer (admins always are)", each person their Books role, No access by default, nothing for a blocked person',
    saB.rows && /Books: Designer \(admins always are\)/.test(saB.rows.admin) && /Books: Designer</.test(saB.rows.designer) && /Books: Content editor/.test(saB.rows.content) &&
    !/Books:/.test(saB.rows.none) && !/Books:/.test(saB.rows.blocked) && /Books: No access → Designer/.test(saB.form) &&
    /<span class="ac-prodchip">Books<\/span>/.test(saB.rows.designer) && !/<span class="ac-prodchip">Books<\/span>/.test(saB.rows.none), saB.err || saB.rows);
  check('B the form: Books a product with its two roles and the help line; Save sends books — the choice, an admin designer, a blocked person none',
    saB.form && /name="ac-product" value="books"/.test(saB.form) && !/name="ac-books" value=""/.test(saB.form) && /name="ac-books" value="content"/.test(saB.form) && /id="ac-books-help"/.test(saB.form) &&
    JSON.stringify(saB.sent.map(function (m) { return m.books; })) === '["content","","designer",""]', saB.err || saB.sent);
  var LIST_B = read('Event_Listing.html');
  check('B the dashboard menu shows Books by the products (Books by its role in an answer from before products; an admin always)',
    /navProducts && navProducts\.indexOf\('books'\) !== -1 \? '<a href="books\.html">'/.test(LIST_B) && /y\.books === 'designer' \|\| y\.books === 'content'/.test(LIST_B) &&
    /y\.role === 'admin' \? \['events', 'speakers', 'sponsors', 'books'\]/.test(LIST_B));

  /* ================= 7. Books roles on the server (the owner, 26 Nov 2026; docs/bookstudio/PLAN.md, Phase 2) ================= */
  check('7 BOOKS_ROLES: Designer and Content editor', JSON.stringify(AC.BOOKS_ROLES) === '[{"id":"designer","label":"Designer"},{"id":"content","label":"Content editor"}]');
  var cfg7 = AC._test.normalise({ members: {
    'd@timesinternet.in': { role: 'editor', books: 'designer' }, 'c@timesinternet.in': { role: 'viewer', books: 'content' },
    'x@timesinternet.in': { role: 'editor', books: 'owner' }, 'n@timesinternet.in': { role: 'editor' },
    'boss7@timesinternet.in': { role: 'admin', books: 'content' }, 'off@timesinternet.in': { role: 'blocked', books: 'designer' } } });
  check('7 stored Books roles are read safely: unknown ones and missing are none, an admin always a Designer, a blocked person none',
    cfg7.members['d@timesinternet.in'].books === 'designer' && cfg7.members['c@timesinternet.in'].books === 'content' && cfg7.members['x@timesinternet.in'].books === '' &&
    cfg7.members['n@timesinternet.in'].books === '' && cfg7.members['boss7@timesinternet.in'].books === 'designer' && cfg7.members['off@timesinternet.in'].books === '', cfg7.members);
  check('7 accessOf carries books: the member\'s own, an admin a Designer, a company account not on the list none (nobody has Books by default)',
    AC.accessOf(cfg7, g('d@timesinternet.in')).books === 'designer' && AC.accessOf(cfg7, g('c@timesinternet.in')).books === 'content' &&
    AC.accessOf(cfg7, g('boss7@timesinternet.in')).books === 'designer' && AC.accessOf(cfg7, g('n@timesinternet.in')).books === '' &&
    AC.accessOf(cfg7, g('walkin@timesinternet.in')).books === '' && AC.accessOf(cfg7, g('off@timesinternet.in')).denied === 'blocked');
  check('7 /api/books/ needs only \'books\' here (rank 0: Books checks its own role); everything else as before',
    AC.needFor('PUT', '/api/books/book') === 'books' && AC.needFor('POST', '/api/books/presence') === 'books' && AC.needFor('DELETE', '/api/books/book?id=x') === 'books' &&
    AC.needFor('POST', '/api/booksx') === 'editor' && AC.needFor('GET', '/api/booksx') === 'viewer' && AC.needFor('PATCH', '/api/event') === 'editor' &&
    ['viewer', 'editor', 'approver', 'admin'].every(function (r) { return AC.can({ role: r }, 'books'); }));
  var pv7 = AC.publicView(cfg7, AC.accessOf(cfg7, g('c@timesinternet.in')));
  check('7 publicView: you.books, and the roles to choose from', pv7.you.books === 'content' && JSON.stringify(pv7.booksRoles) === JSON.stringify(AC.BOOKS_ROLES) && !pv7.members, pv7.you);
  var pv7a = AC.publicView(cfg7, AC.accessOf(cfg7, g('boss7@timesinternet.in')));
  check('7 …an admin\'s listing shows each person\'s Books role', pv7a.you.books === 'designer' && pv7a.members.filter(function (m) { return m.email === 'c@timesinternet.in'; })[0].books === 'content' &&
    pv7a.members.filter(function (m) { return m.email === 'n@timesinternet.in'; })[0].books === '', pv7a.members);
  setList({ 'sachitanand.rai@timesinternet.in': M('admin'), 'bk@timesinternet.in': { role: 'editor', portals: ['*'] } });
  var logCount = function () { return Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; }).length; };
  var lastLog = function () { return Object.keys(FB.docs).filter(function (k) { return k.indexOf('config/access/log/') === 0; }).sort().map(function (k) { return FB.docs[k]; }).pop(); };
  var n0 = logCount();
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'editor', portals: ['*'], books: 'content' });
  check('7 setMember: changing only the Books role is saved and logged, before and after', FB.docs['config/access'].members['bk@timesinternet.in'].books === 'content' && logCount() === n0 + 1 &&
    lastLog().before.books === '' && lastLog().after.books === 'content', lastLog());
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'] });
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'], books: null });
  check('7 …left out (or null) keeps what the person had', FB.docs['config/access'].members['bk@timesinternet.in'].books === 'content' && FB.docs['config/access'].members['bk@timesinternet.in'].role === 'viewer');
  var n1 = logCount();
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'], books: 'content' });
  check('7 …the same again changes and logs nothing', logCount() === n1);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'], books: '' });
  check('7 …\'\' takes Books away', FB.docs['config/access'].members['bk@timesinternet.in'].books === '' && lastLog().before.books === 'content' && lastLog().after.books === '', lastLog());
  var bad7 = [];
  for (var bv of ['owner', 'Designer', 1, true, ['designer'], { id: 'designer' }]) {
    try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'], books: bv }); bad7.push('accepted'); } catch (e) { bad7.push(e.status + ' ' + e.code); }
  }
  check('7 …any other value: 400 bad-books with a sentence, nothing changed', bad7.every(function (x) { return x === '400 bad-books'; }) && FB.docs['config/access'].members['bk@timesinternet.in'].books === '', bad7);
  err = null;
  try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk@timesinternet.in', role: 'viewer', portals: ['*'], books: 'owner' }); } catch (e) { err = e; }
  check('7 …the sentence says what to choose', err && err.message === 'Choose a Books role: Designer, Content editor, or none.', err && err.message);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk2@timesinternet.in', role: 'admin', portals: ['*'], books: 'content' });
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk3@timesinternet.in', role: 'blocked', books: 'designer' });
  check('7 an admin is stored as a Designer whatever is sent; a blocked person with none', FB.docs['config/access'].members['bk2@timesinternet.in'].books === 'designer' &&
    FB.docs['config/access'].members['bk3@timesinternet.in'].books === '', [FB.docs['config/access'].members['bk2@timesinternet.in'], FB.docs['config/access'].members['bk3@timesinternet.in']]);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'bk2@timesinternet.in', role: 'editor', portals: ['*'] });
  check('7 …and an admin made an Editor, Books left out, stays the Designer they were', FB.docs['config/access'].members['bk2@timesinternet.in'].books === 'designer');
  await AC.removeMember(FB, 'sachitanand.rai@timesinternet.in', 'bk2@timesinternet.in');
  check('7 taking someone off the list logs the Books role they had, and none after', lastLog().action === 'removed' && lastLog().before.books === 'designer' && lastLog().after.books === '', lastLog());
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'bk4@timesinternet.in', role: 'viewer', portals: ['*'], books: 'designer' });
  check('7 through the route (api-access.js passes books): saved, in the answer and the log', r.status === 200 && FB.docs['config/access'].members['bk4@timesinternet.in'].books === 'designer' &&
    r.body.members.some(function (m) { return m.email === 'bk4@timesinternet.in' && m.books === 'designer'; }) &&
    r.body.log.some(function (l) { return l.email === 'bk4@timesinternet.in' && l.after && l.after.books === 'designer'; }), r.body && r.body.error);
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'bk4@timesinternet.in', role: 'viewer', portals: ['*'], books: 'boss' });
  check('7 …a value that is not a Books role: 400 bad-books', r.status === 400 && r.body.code === 'bad-books' && FB.docs['config/access'].members['bk4@timesinternet.in'].books === 'designer', r.body);
  r = await call('GET', '/api/access/me', 'bk4');
  var r7 = await call('GET', '/api/access/me', 'walkin');
  check('7 GET /api/access/me: you.books (the menu reads it); a company account not on the list has none', r.status === 200 && r.body.you.books === 'designer' &&
    r7.status === 200 && r7.body.you.books === '' && JSON.stringify(r.body.booksRoles) === JSON.stringify(AC.BOOKS_ROLES), [r.body && r.body.you, r7.body && r7.body.you]);
  r = await call('GET', '/api/books/me', 'bk4');
  check('7 …and Books lets that Viewer in as a Designer', r.status === 200 && r.body.role === 'designer' && r.body.canDesign === true, r.body);
  r = await call('GET', '/api/books/me', 'walkin');
  check('7 …but not a company account not on the list', r.status === 403 && r.body.code === 'no-books', r.body);

  /* ================= 8. Books only (the owner, 30 Nov 2026: "If I have given access for designer or editor only, the
     after login screen should be book page directly; no need to showcase the event, speaker, sponsors etc.") ========= */
  check('8 the role: Books only, rank 0 below Viewer, one of the roles', AC.ROLES.indexOf('books') !== -1 && AC.RANK.books === 0 && AC.RANK.viewer === 1 &&
    AC.LABELS.books === 'Books only');
  var cfg8 = AC._test.normalise({ members: {
    'bd@timesinternet.in': { role: 'books', books: 'designer', portals: ['cio'], sections: ['speakers'] },
    'bc@gmail.com': { role: 'books', books: 'content' },
    'bx@timesinternet.in': { role: 'books', books: 'owner' } } });
  check('8 stored: no portals and no sections whatever is stored, its Books role read safely (none when it is not one)',
    JSON.stringify(cfg8.members['bd@timesinternet.in'].portals) === '[]' && JSON.stringify(cfg8.members['bd@timesinternet.in'].sections) === '[]' &&
    cfg8.members['bd@timesinternet.in'].books === 'designer' && cfg8.members['bc@gmail.com'].books === 'content' && cfg8.members['bx@timesinternet.in'].books === '', cfg8.members);
  var bd = AC.accessOf(cfg8, g('bd@timesinternet.in')), bc = AC.accessOf(cfg8, g('bc@gmail.com'));
  check('8 accessOf: role books, no portals, no sections, the Books role; an invited Google account too',
    bd.role === 'books' && JSON.stringify(bd.portals) === '[]' && JSON.stringify(bd.sections) === '[]' && bd.books === 'designer' && bd.member === true &&
    bc.role === 'books' && bc.books === 'content' && !bc.denied, [bd, bc]);
  check('8 can(): only the \'books\' need — never Viewer or more; denied and unknown roles nothing; an unknown need nobody',
    AC.can(bd, 'books') && !AC.can(bd, 'viewer') && !AC.can(bd, 'editor') && !AC.can(bd, 'admin') && !AC.can({ denied: 'blocked' }, 'books') &&
    !AC.can({ role: 'owner' }, 'books') && !AC.can({ role: 'admin' }, 'nonsense') && AC.can({ role: 'viewer' }, 'books') && AC.booksOnly(bd) && !AC.booksOnly({ role: 'viewer' }));
  check('8 needFor: \'books\' only for /api/books/ and reading one\'s own access; every events route Viewer or more',
    AC.needFor('GET', '/api/books/me') === 'books' && AC.needFor('PUT', '/api/books/book') === 'books' && AC.needFor('HEAD', '/api/access/me') === 'books' &&
    ['GET /api/events', 'GET /api/event', 'GET /api/people/speakers', 'GET /api/access', 'POST /api/dash-bot', 'GET /api/chat/history', 'GET /api/promo/kit',
      'GET /api/event/registrations', 'GET /api/settings/approvals', 'GET /api/books', 'GET /api/booksx/me', 'GET /api/access/me/x', 'POST /api/access/member']
      .every(function (x) { var p = x.split(' '); var n = AC.needFor(p[0], p[1]); return n !== 'books' && !AC.can(bd, n); }));
  check('8 sections, portals, events: none of them theirs', !AC.sectionOk(bd, 'speakers') && !AC.sectionOk(bd, 'ai') && !AC.portalOk(bd, 'cio') && !AC.everywhere(bd) &&
    !AC.eventOk(bd, { portal: 'cio', createdAt: CREATED }) && !AC.eventOk(bd, null) && !AC.eventOk(bd, { createdAt: CREATED, createdBy: 'bd@timesinternet.in' }));
  check('8 the refusal sentence: "Your access is to Books only."', AC.refusedSentence(bd, 'viewer') === 'Your access is to Books only.' &&
    AC.refusedSentence(bd, 'admin') === 'Your access is to Books only.' && /view-only/.test(AC.refusedSentence({ role: 'viewer' }, 'editor')));
  var pv8 = AC.publicView(cfg8, bd);
  check('8 publicView: you.role books, its label and Books role, no portals or sections; the roles list has it; nothing of the events side\'s settings',
    pv8.you.role === 'books' && pv8.you.label === 'Books only' && pv8.you.books === 'designer' && JSON.stringify(pv8.you.portals) === '[]' && JSON.stringify(pv8.you.sections) === '[]' &&
    pv8.roles.some(function (x) { return x.id === 'books' && x.label === 'Books only'; }) && pv8.canManage === false && !pv8.members && !pv8.sections && !pv8.presets && pv8.defaultRole === undefined &&
    JSON.stringify(pv8.booksRoles) === JSON.stringify(AC.BOOKS_ROLES), pv8);
  check('8 …an admin\'s roles list has Books only, between Viewer and No access', JSON.stringify(AC.publicView(cfg8, { role: 'admin', email: 'x@timesinternet.in', portals: ['*'] }).roles.map(function (x) { return x.id; })) ===
    '["admin","approver","editor","viewer","books","blocked"]');
  setList({ 'sachitanand.rai@timesinternet.in': M('admin') });
  var bad8 = [];
  for (var t8 of [{ books: '' }, {}, { books: null }]) {
    try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', Object.assign({ email: 'only@gmail.com', role: 'books' }, t8)); bad8.push('accepted'); } catch (e) { bad8.push(e.status + ' ' + e.code + ' ' + e.message); }
  }
  check('8 setMember: Books only without Designer or Content editor — 400 in words, nothing stored', bad8.every(function (x) { return x === '400 books-needs-role Choose Designer or Content editor for someone with Books only.'; }) &&
    !FB.docs['config/access'].members['only@gmail.com'], bad8);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'only@gmail.com', role: 'books', books: 'content', portals: ['cio'], sections: ['speakers'], name: 'Only Books' });
  var only = FB.docs['config/access'].members['only@gmail.com'];
  check('8 …with one: stored as books, no portals or sections whatever was sent, the Books role, logged', only && only.role === 'books' && JSON.stringify(only.portals) === '[]' &&
    JSON.stringify(only.sections) === '[]' && only.books === 'content' && lastLog().email === 'only@gmail.com' && lastLog().after.role === 'books' && lastLog().after.books === 'content', [only, lastLog()]);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'only@gmail.com', role: 'books', books: null });
  check('8 …Books left out keeps the Books role it had', FB.docs['config/access'].members['only@gmail.com'].books === 'content');
  err = null;
  try { await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'nobk@timesinternet.in', role: 'books' }); } catch (e) { err = e; }
  check('8 …someone new, Books left out (none kept): refused', err && err.code === 'books-needs-role' && !FB.docs['config/access'].members['nobk@timesinternet.in'], err && err.message);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'only@gmail.com', role: 'editor', portals: ['*'] });
  check('8 …made an Editor later: every portal, every section, the Books role kept', FB.docs['config/access'].members['only@gmail.com'].role === 'editor' &&
    JSON.stringify(FB.docs['config/access'].members['only@gmail.com'].sections) === '["*"]' && FB.docs['config/access'].members['only@gmail.com'].books === 'content', FB.docs['config/access'].members['only@gmail.com']);
  err = null;
  try { await AC.setDefaultRole(FB, 'sachitanand.rai@timesinternet.in', 'books'); } catch (e) { err = e; }
  check('8 Books only is never the company default', err && err.code === 'bad-role');
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'only2@gmail.com', role: 'books', books: '' });
  check('8 through the route: 400 books-needs-role', r.status === 400 && r.body.code === 'books-needs-role' && /Books only/.test(r.body.error), r.body);
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'only2@gmail.com', role: 'books', books: 'designer' });
  check('8 …and saved with a Books role; the list shows "Books only"', r.status === 200 && r.body.members.some(function (m) { return m.email === 'only2@gmail.com' && m.role === 'books' && m.label === 'Books only' && m.books === 'designer'; }), r.body && r.body.error);
  r = await call('GET', '/api/access/me', 'only2@gmail.com');
  check('8 GET /api/access/me for Books only: 200, you.role books, no portal roster', r.status === 200 && r.body.you.role === 'books' && r.body.you.books === 'designer' && !r.body.portals && !r.body.members, r.body);
  r = await call('GET', '/api/access', 'only2@gmail.com');
  check('8 GET /api/access (the list) for Books only: 403 books-only, in words', r.status === 403 && r.body.code === 'books-only' && r.body.error === 'Your access is to Books only.', r.body);
  r = await call('GET', '/api/books/me', 'only2@gmail.com');
  check('8 …and Books lets them in as a Designer', r.status === 200 && r.body.role === 'designer', r.body);
  var SA8 = read('settings-access.js');
  check('8 settings-access.js: Books only in words (its row), and Books ticked alone says what it means', /books: 'Opens Books, the coffee table book editor, and nothing else/.test(SA8) &&
    /Books alone: they sign in straight to Books, and the role above does not apply\./.test(SA8) && /Choose Designer or Content editor for their Books role\./.test(SA8));

  /* ================= 9. Products (the owner, 1 Dec 2026: "In Access Management, categorised - Events, Sponsors,
     Speakers, Books as individual products and Whatever product I have selected for a user in the backend that will
     be only visible on their dashboard and not all") ================= */
  check('9 the four products, in order', JSON.stringify(AC.PRODUCT_IDS) === '["events","speakers","sponsors","books"]' && AC.SECTION_IDS.indexOf('library') === -1);
  var cfg9 = AC._test.normalise({ members: {
    'old-all@timesinternet.in': { role: 'editor', portals: ['*'] },
    'old-dev@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['dashboard', 'content', 'speakers'] },
    'old-lib@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['dashboard', 'library'] },
    'sp@timesinternet.in': { role: 'editor', portals: ['cio'], products: ['speakers'] },
    'spbk@timesinternet.in': { role: 'viewer', portals: ['*'], products: ['sponsors'], books: 'content' },
    'none@timesinternet.in': { role: 'editor', portals: ['*'], products: [] },
    'adm@timesinternet.in': { role: 'admin', products: ['speakers'] },
    'bo@timesinternet.in': { role: 'books', books: 'designer', products: ['events'] } } });
  var P = function (e) { return cfg9.members[e].products.join(','); };
  check('9 saved before products: every one, or Events alone when the sections left out the old library; stored ones kept',
    P('old-all@timesinternet.in') === '*' && P('old-dev@timesinternet.in') === 'events' && P('old-lib@timesinternet.in') === '*' && P('sp@timesinternet.in') === 'speakers' &&
    P('adm@timesinternet.in') === '*' && P('bo@timesinternet.in') === '' && cfg9.members['old-lib@timesinternet.in'].sections.indexOf('library') === -1,
    Object.keys(cfg9.members).map(function (e) { return e + ' ' + P(e); }));
  var A9 = function (e) { return AC.accessOf(cfg9, g(e)); };
  check('9 accessOf: the products each opens, Books by the Books role; a company account not on the list: Events, Speakers, Sponsors; nobody let in to open nothing',
    A9('sp@timesinternet.in').products.join() === 'speakers' && A9('spbk@timesinternet.in').products.join() === 'sponsors,books' &&
    A9('adm@timesinternet.in').products.join() === 'events,speakers,sponsors,books' && A9('bo@timesinternet.in').products.join() === 'books' &&
    A9('walkin@timesinternet.in').products.join() === 'events,speakers,sponsors' && A9('none@timesinternet.in').denied === 'blocked',
    [A9('sp@timesinternet.in'), A9('spbk@timesinternet.in'), A9('none@timesinternet.in')]);
  check('9 productOk, and no section at all without Events', AC.productOk(A9('sp@timesinternet.in'), 'speakers') && !AC.productOk(A9('sp@timesinternet.in'), 'events') &&
    !AC.productOk(A9('sp@timesinternet.in'), 'books') && AC.productOk(A9('spbk@timesinternet.in'), 'books') && !AC.sectionOk(A9('sp@timesinternet.in'), 'dashboard') &&
    AC.sectionOk(A9('old-dev@timesinternet.in'), 'dashboard') && AC.productOk({ role: 'editor', portals: ['*'] }, 'sponsors'));
  var pf = function (m, u) { return String(AC.productFor(m, u)); };
  check('9 productFor: the speaker and sponsor routes, Books, one\'s own access none, everything else Events',
    pf('GET', '/api/people/speakers') === 'speakers' && pf('PUT', '/api/people/sponsors/one') === 'sponsors' && pf('POST', '/api/books/save') === 'books' &&
    pf('GET', '/api/access/me') === 'null' && pf('POST', '/api/access/member') === 'null' && pf('GET', '/api/events') === 'events' &&
    pf('POST', '/api/library/build') === 'events' && pf('GET', '/api/people/speakersx') === 'events' && pf('GET', '/people.html') === 'null');
  var pp = function (p, q) { return String(AC.productOfPage(p, q)); };
  check('9 productOfPage / productOfUrl: Books, the kind of people.html, Events for the app\'s other pages and previews; nothing else',
    pp('/books.html') === 'books' && pp('/people.html', '') === 'speakers' && pp('/people.html', 'kind=sponsors') === 'sponsors' && pp('/Event_Listing.html') === 'events' &&
    pp('/preview/x') === 'events' && pp('/index.html') === 'null' && pp('/auth.js') === 'null' && pp('/templates/a/b.html') === 'null' &&
    AC.productOfUrl('/people.html?kind=sponsors#x') === 'sponsors' && AC.productOfUrl('https://h/edit-event.html?event=a#design') === 'events' && AC.productOfUrl('people.html') === 'speakers');
  check('9 landingOf: the first product\'s page', AC.landingOf(A9('sp@timesinternet.in')) === '/people.html?kind=speakers' &&
    AC.landingOf(A9('spbk@timesinternet.in')) === '/people.html?kind=sponsors' && AC.landingOf(A9('bo@timesinternet.in')) === '/books.html' &&
    AC.landingOf(A9('old-dev@timesinternet.in')) === '/Event_Listing.html');

  /* saving */
  var S9 = function (input) { return AC.setMember(FB, 'sachitanand.rai@timesinternet.in', Object.assign({ email: 'pr@timesinternet.in', role: 'editor', portals: ['*'] }, input)); };
  var mem = function () { return FB.docs['config/access'].members['pr@timesinternet.in']; };
  await S9({ products: ['speakers', 'sponsors'] });
  check('9 setMember: the products ticked are stored, and logged', mem().products.join() === 'speakers,sponsors' && mem().role === 'editor' && mem().books === '' &&
    lastLog().after.products.join() === 'speakers,sponsors', [mem(), lastLog()]);
  await S9({ portals: ['cio'] });
  check('9 …left out keeps them', mem().products.join() === 'speakers,sponsors' && mem().portals.join() === 'cio', mem());
  await S9({ products: ['events', 'books'], books: 'designer' });
  check('9 …Books ticked with its role', mem().products.join() === 'events' && mem().books === 'designer', mem());
  await S9({ products: ['events'], books: 'designer' });
  check('9 …Books not ticked is no Books role, whatever is sent', mem().books === '' && mem().products.join() === 'events', mem());
  await S9({ products: ['books'], books: 'content', portals: [], sections: [] });
  check('9 …Books alone is Books only: no portals, sections or other products', mem().role === 'books' && mem().books === 'content' && !mem().portals.length &&
    !mem().sections.length && !mem().products.length, mem());
  await S9({ products: ['events', 'speakers', 'sponsors'] });
  check('9 …and back from Books only with every other product', mem().role === 'editor' && mem().products.join() === '*' && mem().portals.join() === '*', mem());
  var bad9 = [];
  for (var t9 of [{ products: [] }, { products: ['events', 'books'], books: '' }, { products: ['events', 'magazines'] }, { products: ['books'] , books: '' }]) {
    try { await S9(t9); bad9.push('accepted'); } catch (e) { bad9.push(e.status + ' ' + e.code); }
  }
  check('9 …refused: nothing ticked, Books without a role, a product that is not one', JSON.stringify(bad9) === JSON.stringify(['400 no-products', '400 books-needs-role', '400 bad-products', '400 books-needs-role']), bad9);
  await AC.setMember(FB, 'sachitanand.rai@timesinternet.in', { email: 'pa@timesinternet.in', role: 'admin', portals: ['*'], products: ['speakers'] });
  check('9 …an admin has every product, whatever is sent', FB.docs['config/access'].members['pa@timesinternet.in'].products.join() === '*');
  r = await call('POST', '/api/access/member', 'sachitanand.rai', { email: 'sp9@timesinternet.in', role: 'editor', portals: ['*'], sections: ['*'], products: ['speakers'], books: '' });
  check('9 through the route (api-access.js passes products): saved, and in the list with its products', r.status === 200 &&
    FB.docs['config/access'].members['sp9@timesinternet.in'].products.join() === 'speakers' &&
    r.body.members.some(function (m) { return m.email === 'sp9@timesinternet.in' && m.products.join() === 'speakers'; }) && JSON.stringify(r.body.products.map(function (p) { return p.id; })) === JSON.stringify(AC.PRODUCT_IDS), r.body && (r.body.error || r.body.members));

  /* the server refuses a product not given (lib/http.js); Books keeps its own refusal */
  r = await call('GET', '/api/access/me', 'sp9');
  check('9 GET /api/access/me: you.products', r.status === 200 && r.body.you.products.join() === 'speakers', r.body && r.body.you);
  var r9 = await call('GET', '/api/events', 'sp9');
  check('9 someone with Speakers alone: an events route is 403 no-product, in words', r9.status === 403 && r9.body.code === 'no-product' && r9.body.product === 'events' &&
    r9.body.error === 'Your access does not include Events. Ask an admin if you need it.', r9.body);
  r9 = await call('GET', '/api/people/sponsors', 'sp9');
  check('9 …the sponsor pages too', r9.status === 403 && r9.body.code === 'no-product' && r9.body.product === 'sponsors', r9.body);
  r9 = await call('GET', '/api/people/speakers', 'sp9');
  check('9 …the speaker pages are let through', r9.body === null || r9.body.code !== 'no-product', r9.status + ' ' + r9.text.slice(0, 200));
  r9 = await call('GET', '/api/books/me', 'sp9');
  check('9 …Books answers in its own words (no-books)', r9.status === 403 && r9.body.code === 'no-books', r9.body);
  var SA9 = read('settings-access.js');
  check('9 settings-access.js: the products in blocks (Events with its sections, Books with its role), the portals for the first three, the list by product',
    /Products they can open/.test(SA9) && /name="ac-product"/.test(SA9) && /p\.id === 'events' \? sectionsBox\(m\) : p\.id === 'books' \? booksBox\(m\)/.test(SA9) &&
    /For Events, Speakers and Sponsors/.test(SA9) && /data-show=/.test(SA9) && /Show people by product/.test(SA9) && /products: prods/.test(SA9));


  process.stdout.write('access-control: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { process.stderr.write('CRASH ' + (e && e.stack || e) + '\n'); process.exit(1); });
