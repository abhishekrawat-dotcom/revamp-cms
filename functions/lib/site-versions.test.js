/* node functions/lib/site-versions.test.js — the site editor's "Earlier versions" (the owner, 5 Dec 2026), through the
   real router (lib/api.js handleApi) with an in-memory Firestore and Storage, the words of the list (editor-versions.js)
   run in node, and the editor's wiring read from its source.
     1  the list route: signed out refused, a site never saved, newest first, who / when / what, "updated
        automatically", "Live now", what can be brought back and why not
     2  one version's editor state: read only, nothing written; a version that does not exist; one saved before states
        were kept
     3  bringing a version back: the ordinary Save makes a NEW version and every old one stays as it was
     4  who may: a Viewer and someone without the Site editor read but cannot save; another portal's event is refused;
        one event never lists another's versions
     5  at most 30, "Show older" pages through the rest; bad input
     6  a version made by Content shares the state of the version before it; a site designed again
     7  the words of each row
     8  the entry point: More › Earlier versions, and the editor's side of going back */
'use strict';
var fs = require('fs'), path = require('path');
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }

/* ---------- an in-memory Firestore + Storage: where ==, <, >; orderBy; limit ---------- */
function isDelete(v) { return !!v && typeof v === 'object' && (/Delete/i.test((v.constructor && v.constructor.name) || '') || v.methodName === 'FieldValue.delete'); }
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function fakeFb() {
  var docs = {}, files = {}, seq = 0;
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
process.env.ACCESS_CONFIG_DOC = 'config/test-versions-access';
require('./delivery')._testFetch(function (url, done) { done(null); });
var quiet = console.error; // the routes log what they refuse on purpose; the checks below say what matters
const api = require('./api');
const SV = require('./site-versions');
const V = require('../../editor-versions.js').RevampVersions;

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
function changes(id) { return Object.keys(FB.docs).filter(function (k) { return k.indexOf('events/' + id + '/changes/') === 0; }).map(function (k) { return FB.docs[k]; }).sort(function (a, b) { return a.version - b.version; }); }
function versionsOf(r) { return ((r.body && r.body.versions) || []).map(function (v) { return v.version; }); }

var NOW = '2026-11-01T10:00:00.000Z';
function page(o) {
  o = o || {};
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Site</title></head><body style="--theme-color:#123456">' +
    '<nav data-rv-section="nav" data-rv-key="nav"><a href="#agenda">Agenda</a></nav>' +
    '<section data-rv-section="hero" data-rv-key="hero" id="hero"><h1>' + (o.hero || 'Big Summit 2027') + '</h1></section>' +
    '<section data-rv-section="agenda" data-rv-key="agenda" id="agenda"><h2>' + (o.agenda || 'What is happening') + '</h2><p>The plan for the summit.</p></section>' +
    '<section data-rv-section="faq" data-rv-key="faq" id="faq" data-rv-empty="faq"><h2>Questions</h2><div class="list">' +
      '<div class="qa" data-rv-repeat-template="faq"><h3 class="q" data-rv-field="t">Question goes here</h3><p class="a" data-rv-field="d">Answer goes here.</p></div></div></section>' +
    '<footer data-rv-section="footer" data-rv-key="footer"><p>© 2027</p></footer></body></html>';
}
function put(id, who, base, o, extra) {
  return call('PUT', '/api/event/site', { token: who, body: Object.assign({ eventId: id, templateId: 'gen-' + id, baseVersion: base, snapshot: { v: 1, nodes: [o.state] }, html: page(o) }, extra || {}) });
}

(async function () {
  console.error = function () {};
  FB.docs['config/approvals'] = { required: true, allowSelf: false };
  FB.docs['config/test-versions-access'] = { stored: true, defaultRole: 'editor', members: {
    'vic@timesinternet.in': { role: 'viewer', portals: ['*'] },
    'pat@timesinternet.in': { role: 'editor', portals: ['retail'] },
    'nod@timesinternet.in': { role: 'editor', portals: ['*'], sections: ['content', 'speakers'] } } };
  var A = 'ver-a';
  FB.docs['events/' + A] = { name: 'Version Summit', createdAt: NOW, createdBy: 'asha@timesinternet.in', portal: 'cio', templateId: 'gen-' + A };

  /* ======================= 1 the list ======================= */
  var r = await call('GET', '/api/event/site/versions?eventId=' + A);
  check('1.1 signed out: the list is refused', r.status === 401, r.status + ' ' + r.text);
  r = await call('GET', '/api/event/site/version?eventId=' + A + '&version=1');
  check('1.2 signed out: a version is refused', r.status === 401, r.status + ' ' + r.text);
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  check('1.3 a site never saved: an empty list, not a failure', r.status === 200 && r.body.current === 0 && Array.isArray(r.body.versions) && !r.body.versions.length && r.body.older === false, r.text);
  r = await call('GET', '/api/event/site/versions?eventId=no-such-event', { token: 'asha' });
  check('1.4 an event that does not exist: 404', r.status === 404, r.status + ' ' + r.text);

  r = await put(A, 'asha', 0, { state: 's1' });
  check('1.5 the first save is version 1', r.status === 200 && r.body.version === 1, r.status + ' ' + r.text.slice(0, 300));
  r = await put(A, 'asha', 1, { state: 's2', hero: 'Big Summit 2027, Mumbai' });
  check('1.6 version 2', r.status === 200 && r.body.version === 2, r.text.slice(0, 300));
  r = await put(A, 'bina', 2, { state: 's3', hero: 'Big Summit 2027, Mumbai', agenda: 'The two days' }, { automatic: true, note: 'Updated automatically: the ETB2B logo and menu' });
  check('1.7 version 3, the editor\'s own update', r.status === 200 && r.body.version === 3, r.text.slice(0, 300));
  r = await put(A, 'bina.rao', 3, { state: 's4', hero: 'The Big Summit', agenda: 'Two days, one hall' });
  check('1.8 version 4', r.status === 200 && r.body.version === 4, r.text.slice(0, 300));
  var site = FB.docs['events/' + A].site;
  check('1.9 each save keeps the editor\'s state beside its page, and the site says which', [1, 2, 3, 4].every(function (n) {
    return file('events/' + A + '/site/versions/' + n + '/snapshot.json') === JSON.stringify({ v: 1, nodes: ['s' + n] }) && !!file('events/' + A + '/site/versions/' + n + '/page.html');
  }) && site.stateVersion === 4 && site.version === 4 && site.snapshotVersion === 4, site);
  var ch = changes(A);
  check('1.10 each record names the state it opens with and the design it was made on', ch.length === 4 && ch.every(function (c) { return c.stateVersion === c.version && c.templateId === 'gen-' + A; }), ch.map(function (c) { return [c.version, c.stateVersion, c.templateId]; }));

  FB.docs['events/' + A].published = true; FB.docs['events/' + A].publishedVersion = 2;
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  var rows = (r.body && r.body.versions) || [];
  check('1.11 newest first, every version once', r.status === 200 && versionsOf(r).join() === '4,3,2,1' && r.body.current === 4 && r.body.live === 2 && r.body.older === false && r.body.next === null, r.text.slice(0, 500));
  check('1.12 who saved each, and when', rows.length === 4 && rows[0].by === 'bina.rao@timesinternet.in' && rows[2].by === 'asha@timesinternet.in' && rows.every(function (v) { return /^\d{4}-\d\d-\d\dT/.test(v.at); }), rows);
  check('1.13 what changed, with the sections by name', rows.length === 4 && rows[0].summary === '2 sections edited' && rows[0].sections.length === 2 && rows[2].summary === '1 section edited' && rows[2].sections.length === 1, rows.map(function (v) { return [v.summary, v.sections]; }));
  check('1.14 the editor\'s own update is marked automatic, in nobody\'s name', rows.length === 4 && rows[1].automatic === true && rows[1].by === 'Site editor (automatic)' && rows[0].automatic === false && rows[3].automatic === false, rows[1]);
  check('1.15 the first version says so', rows.length === 4 && rows[3].first === true && rows[3].summary === 'first saved version' && rows[0].first === false, rows[3]);
  check('1.16 only the version visitors see is marked live', rows.map(function (v) { return v.live; }).join() === 'false,false,true,false', rows.map(function (v) { return v.live; }));
  check('1.17 every one of them can be brought back', rows.every(function (v) { return v.canBringBack === true && v.why === ''; }), rows);
  check('1.18 the list carries no page and no editor state', !/snapshot|nodes|<section/.test(r.text), r.text.slice(0, 300));
  FB.docs['events/' + A].published = false;
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  check('1.19 a site taken down has no live version', r.body.live === 0 && r.body.versions.every(function (v) { return v.live === false; }), r.text.slice(0, 200));
  FB.docs['events/' + A].published = true;

  /* ======================= 2 one version ======================= */
  var docsBefore = JSON.stringify(FB.docs), filesBefore = Object.keys(FB.files).sort().join('|');
  r = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2', { token: 'asha' });
  check('2.1 version 2\'s editor state, as it was saved', r.status === 200 && r.body.version === 2 && r.body.stateVersion === 2 && r.body.current === 4 && r.body.templateId === 'gen-' + A &&
    r.body.snapshot && r.body.snapshot.nodes.join() === 's2' && r.body.by === 'asha@timesinternet.in', r.text.slice(0, 400));
  check('2.2 reading a version writes nothing', JSON.stringify(FB.docs) === docsBefore && Object.keys(FB.files).sort().join('|') === filesBefore);
  r = await call('GET', '/api/event/site/version?eventId=' + A + '&version=9', { token: 'asha' });
  check('2.3 a version that does not exist: 404', r.status === 404 && r.body.code === 'version-not-found', r.status + ' ' + r.text);
  r = await call('GET', '/api/event/site/version?eventId=' + A + '&version=0', { token: 'asha' });
  var r2 = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2;drop', { token: 'asha' });
  var r3 = await call('GET', '/api/event/site/version?eventId=' + A, { token: 'asha' });
  check('2.4 a version that is not a number: 400', r.status === 400 && r2.status === 400 && r3.status === 400, [r.status, r2.status, r3.status]);

  /* ======================= 3 bringing a version back ======================= */
  var kept = {};
  Object.keys(FB.files).filter(function (k) { return k.indexOf('events/' + A + '/site/versions/') === 0; }).forEach(function (k) { kept[k] = String(FB.files[k]); });
  var oldChanges = JSON.stringify(changes(A));
  var back = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2', { token: 'asha' });
  /* the editor opens that state as unsaved work; Save sends it as any other save, on the newest version */
  r = await call('PUT', '/api/event/site', { token: 'asha', body: { eventId: A, templateId: 'gen-' + A, baseVersion: 4, snapshot: back.body.snapshot, html: page({ hero: 'Big Summit 2027, Mumbai' }) } });
  check('3.1 saving the version brought back makes a NEW version', r.status === 200 && r.body.version === 5 && r.body.unchanged !== true && FB.docs['events/' + A].site.version === 5, r.text.slice(0, 300));
  check('3.2 every old version is still there, byte for byte', Object.keys(kept).every(function (k) { return String(FB.files[k]) === kept[k]; }) && Object.keys(kept).length === 8, Object.keys(kept));
  check('3.3 every old record is as it was, and there is one more', JSON.stringify(changes(A).slice(0, 4)) === oldChanges && changes(A).length === 5, changes(A).length);
  check('3.4 the new version shows what version 2 showed', file('events/' + A + '/site/versions/5/page.html') === file('events/' + A + '/site/versions/2/page.html') &&
    file('events/' + A + '/site/versions/5/snapshot.json') === file('events/' + A + '/site/versions/2/snapshot.json'));
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  check('3.5 the list only grows: 5 on top, the live one still version 2', versionsOf(r).join() === '5,4,3,2,1' && r.body.versions[3].live === true && r.body.versions[0].live === false, r.text.slice(0, 300));
  check('3.6 publishing is untouched: nothing went live, nothing was sent for approval', FB.docs['events/' + A].publishedVersion === 2 && !FB.docs['events/' + A].approval);
  r = await call('PUT', '/api/event/site', { token: 'asha', body: { eventId: A, templateId: 'gen-' + A, baseVersion: 2, snapshot: back.body.snapshot, html: page({ hero: 'Another' }) } });
  check('3.7 a save made on an older version still asks first (409), as before', r.status === 409 && r.body.code === 'site-conflict', r.status + ' ' + r.text.slice(0, 200));

  /* ======================= 4 who may ======================= */
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'vic' });
  r2 = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2', { token: 'vic' });
  check('4.1 a Viewer reads the list and a version', r.status === 200 && versionsOf(r).length === 5 && r2.status === 200, [r.status, r2.status]);
  r = await call('PUT', '/api/event/site', { token: 'vic', body: { eventId: A, templateId: 'gen-' + A, baseVersion: 5, snapshot: back.body.snapshot, html: page({ hero: 'By a viewer' }) } });
  check('4.2 …but cannot keep one: Save is refused as it always was', r.status === 403 && r.body.code === 'view-only' && FB.docs['events/' + A].site.version === 5, r.status + ' ' + r.text);
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'nod' });
  r2 = await call('PUT', '/api/event/site', { token: 'nod', body: { eventId: A, templateId: 'gen-' + A, baseVersion: 5, snapshot: back.body.snapshot, html: page({ hero: 'No site editor' }) } });
  check('4.3 someone without the Site editor: reads, cannot save', r.status === 200 && r2.status === 403 && r2.body.code === 'no-section' && FB.docs['events/' + A].site.version === 5, [r.status, r2.status, r2.text]);
  var B = 'ver-b';
  FB.docs['events/' + B] = { name: 'Retail Day', createdAt: NOW, createdBy: 'pat@timesinternet.in', portal: 'retail', templateId: 'gen-' + B };
  r = await put(B, 'pat', 0, { state: 'b1', hero: 'Retail Day' });
  r2 = await put(B, 'pat', 1, { state: 'b2', hero: 'Retail Day 2027' });
  check('4.4 another event, in another portal, saved twice', r.status === 200 && r2.status === 200 && r2.body.version === 2, [r.text, r2.text]);
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'pat' });
  r2 = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2', { token: 'pat' });
  check('4.5 an event of a portal that is not theirs: the list and a version are refused', r.status === 403 && r.body.code === 'not-your-portal' && r2.status === 403 && r2.body.code === 'not-your-portal' && !/snapshot/.test(r2.text), [r.status, r2.status, r2.text]);
  r = await call('GET', '/api/event/site/versions?eventId=' + B, { token: 'pat' });
  check('4.6 their own event lists its own two versions only', r.status === 200 && versionsOf(r).join() === '2,1' && r.body.versions.every(function (v) { return v.by === 'pat@timesinternet.in'; }), r.text.slice(0, 300));
  r = await call('GET', '/api/event/site/version?eventId=' + B + '&version=2', { token: 'asha' });
  check('4.7 a version is read from its own event', r.status === 200 && r.body.snapshot.nodes.join() === 'b2' && r.body.eventId === B, r.text.slice(0, 200));
  r = await call('GET', '/api/event/site/version?eventId=' + B + '&version=4', { token: 'asha' });
  check('4.8 …never another event\'s: version 4 exists only on the other one', r.status === 404, r.status + ' ' + r.text);
  r = await call('POST', '/api/event/site/versions', { token: 'asha', body: { eventId: A } });
  check('4.9 the routes only read: nothing answers a POST there', r.status === 404 || r.status === 405, r.status);

  /* ======================= 5 thirty at a time ======================= */
  var M = 'ver-many';
  FB.docs['events/' + M] = { name: 'Many', createdAt: NOW, createdBy: 'asha@timesinternet.in', portal: 'cio', templateId: 'gen-' + M, published: true, publishedVersion: 40,
    site: { version: 75, snapshotVersion: 75, stateVersion: 75, templateId: 'gen-' + M, updatedAt: NOW, updatedBy: 'asha@timesinternet.in' } };
  for (var n = 1; n <= 75; n++) {
    FB.docs['events/' + M + '/changes/c' + String(n).padStart(3, '0')] = { at: '2026-11-' + String(1 + Math.floor(n / 4)).padStart(2, '0') + 'T10:00:00.000Z', by: 'asha@timesinternet.in', version: n, baseVersion: n - 1,
      summary: n === 1 ? 'first saved version' : '1 section edited', items: n === 1 ? [] : [{ type: 'edited', name: 'Agenda' }], note: '', stateVersion: n, templateId: 'gen-' + M };
  }
  /* a version recorded twice, and a record for a version the site does not have: neither is a row */
  FB.docs['events/' + M + '/changes/c070b'] = Object.assign({}, FB.docs['events/' + M + '/changes/c070'], { summary: 'twice' });
  FB.docs['events/' + M + '/changes/c999'] = Object.assign({}, FB.docs['events/' + M + '/changes/c070'], { version: 99 });
  r = await call('GET', '/api/event/site/versions?eventId=' + M, { token: 'asha' });
  var first = versionsOf(r);
  check('5.1 at most the last 30, newest first', r.status === 200 && first.length === 30 && first[0] === 75 && first[29] === 46 && r.body.older === true && r.body.next === 46, [first.length, first[0], first[29], r.body.older, r.body.next]);
  check('5.2 a version recorded twice is one row', first.filter(function (v) { return v === 70; }).length === 1 && first.indexOf(99) === -1);
  r = await call('GET', '/api/event/site/versions?eventId=' + M + '&before=' + r.body.next, { token: 'asha' });
  var second = versionsOf(r);
  check('5.3 "Show older": the next 30, none twice', second.length === 30 && second[0] === 45 && second[29] === 16 && r.body.older === true && r.body.next === 16, [second.length, second[0], second[29], r.body.next]);
  check('5.4 the live version is marked on whichever page holds it', r.body.versions.filter(function (v) { return v.live; }).map(function (v) { return v.version; }).join() === '40');
  r = await call('GET', '/api/event/site/versions?eventId=' + M + '&before=16', { token: 'asha' });
  var third = versionsOf(r);
  check('5.5 the last page ends at version 1 and says there are no more', third.length === 15 && third[0] === 15 && third[14] === 1 && r.body.older === false && r.body.next === null, [third.length, r.body.older, r.body.next]);
  check('5.6 the three pages are every version once', first.concat(second, third).join() === Array.from({ length: 75 }, function (x, i) { return 75 - i; }).join());
  r = await call('GET', '/api/event/site/versions?eventId=' + M + '&limit=5', { token: 'asha' });
  r2 = await call('GET', '/api/event/site/versions?eventId=' + M + '&limit=500', { token: 'asha' });
  check('5.7 a smaller page is given; a larger one is still 30', versionsOf(r).join() === '75,74,73,72,71' && r.body.older === true && r.body.next === 71 && versionsOf(r2).length === 30, [versionsOf(r), versionsOf(r2).length]);
  r = await call('GET', '/api/event/site/versions?eventId=' + M + '&before=abc', { token: 'asha' });
  r2 = await call('GET', '/api/event/site/versions?eventId=' + M + '&limit=-1', { token: 'asha' });
  r3 = await call('GET', '/api/event/site/versions', { token: 'asha' });
  check('5.8 a "before" or a "limit" that is not a number, or no event: 400', r.status === 400 && r2.status === 400 && r3.status === 400, [r.status, r2.status, r3.status]);
  check('5.9 never more than 30 at a time', SV.PAGE_MAX === 30);

  /* ======================= 6 states: Content, before states were kept, designed again ======================= */
  var O = 'ver-old';
  FB.docs['events/' + O] = { name: 'Saved before', createdAt: NOW, createdBy: 'asha@timesinternet.in', portal: 'cio', templateId: 'gen-' + O,
    site: { version: 3, snapshotVersion: 3, templateId: 'gen-' + O, updatedAt: NOW, updatedBy: 'asha@timesinternet.in' } };
  [1, 2, 3].forEach(function (v) {
    FB.docs['events/' + O + '/changes/o' + v] = { at: '2026-11-0' + v + 'T10:00:00.000Z', by: 'asha@timesinternet.in', version: v, baseVersion: v - 1, summary: v === 1 ? 'first saved version' : '1 section edited', items: [], note: '' };
    FB.files['events/' + O + '/site/versions/' + v + '/page.html'] = Buffer.from(page({ hero: 'Old ' + v }));
  });
  FB.files['events/' + O + '/site/page.html'] = Buffer.from(page({ hero: 'Old 3' }));
  FB.files['events/' + O + '/site/snapshot.json'] = Buffer.from(JSON.stringify({ v: 1, nodes: ['old3'] }));
  r = await call('GET', '/api/event/site/versions?eventId=' + O, { token: 'asha' });
  check('6.1 versions saved before states were kept: listed, to look at, not to bring back; the newest still can be', r.status === 200 && versionsOf(r).join() === '3,2,1' &&
    r.body.versions.map(function (v) { return v.canBringBack + ':' + v.why; }).join() === 'true:,false:not-kept,false:not-kept', r.text.slice(0, 400));
  r = await call('GET', '/api/event/site/version?eventId=' + O + '&version=2', { token: 'asha' });
  check('6.2 asking for one of them says why, in words', r.status === 409 && r.body.code === 'version-not-kept' && r.body.error === SV.WHY_WORDS['not-kept'] && !/snapshot|json|state/i.test(r.body.error), r.status + ' ' + r.text);
  r = await call('GET', '/api/event/site/version?eventId=' + O + '&version=3', { token: 'asha' });
  check('6.3 the newest opens with the state the editor itself opens', r.status === 200 && r.body.snapshot.nodes.join() === 'old3', r.text.slice(0, 200));
  r = await put(O, 'asha', 3, { state: 'old4', hero: 'Old 4' });
  check('6.4 the next save keeps its state', r.status === 200 && r.body.version === 4 && file('events/' + O + '/site/versions/4/snapshot.json') === JSON.stringify({ v: 1, nodes: ['old4'] }) && FB.docs['events/' + O].site.stateVersion === 4, r.text.slice(0, 200));

  /* Content changes the page, not the editor's state: its version opens with the state of the save before it */
  FB.docs['events/' + O + '/faqs/f1'] = { question: 'Is there parking at the venue?', answer: 'Yes, in the basement.', createdAt: NOW, order: 0 };
  r = await call('POST', '/api/event/site/records', { token: 'asha', body: { eventId: O } });
  var c5 = changes(O).filter(function (c) { return c.version === 5; })[0];
  check('6.5 a version made by Content names the state it shares', r.status === 200 && r.body.version === 5 && !!c5 && c5.kind === 'content' && c5.stateVersion === 4 && !file('events/' + O + '/site/versions/5/snapshot.json') &&
    FB.docs['events/' + O].site.stateVersion === 4, { body: r.body, c5: c5 });
  r = await call('GET', '/api/event/site/versions?eventId=' + O, { token: 'asha' });
  check('6.6 …is listed as Content\'s, and can be brought back', r.body.versions[0].version === 5 && r.body.versions[0].content === true && r.body.versions[0].automatic === false && r.body.versions[0].canBringBack === true && /^Content: 1 FAQ added/.test(r.body.versions[0].summary), r.body.versions[0]);
  r = await call('GET', '/api/event/site/version?eventId=' + O + '&version=5', { token: 'asha' });
  check('6.7 …with version 4\'s state', r.status === 200 && r.body.version === 5 && r.body.stateVersion === 4 && r.body.snapshot.nodes.join() === 'old4', r.text.slice(0, 200));

  /* a state that could not be kept never fails the save: that version is simply not one to bring back */
  FB.failSaves(/versions\/6\/snapshot\.json$/);
  r = await put(O, 'asha', 5, { state: 'old6', hero: 'Old 6' });
  FB.failSaves(null);
  var c6 = changes(O).filter(function (c) { return c.version === 6; })[0];
  check('6.8 a state that could not be kept does not fail the save', r.status === 200 && r.body.version === 6 && !!c6 && c6.stateVersion === undefined && FB.docs['events/' + O].site.stateVersion === undefined, { r: r.text.slice(0, 200), c6: c6 });
  r = await call('GET', '/api/event/site/versions?eventId=' + O, { token: 'asha' });
  check('6.9 …the newest still opens (with the editor\'s own state), the others are as they were', r.body.versions.map(function (v) { return v.version + ':' + v.canBringBack; }).join() === '6:true,5:true,4:true,3:false,2:false,1:false', r.body.versions.map(function (v) { return v.version + ':' + v.canBringBack; }));

  /* an AI-designed site made again: the versions from before it cannot open on the new design */
  FB.docs['events/' + A].generatedAt = new Date(Date.now() + 1000).toISOString();
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  check('6.10 designed again since: every version from before says so', r.body.versions.length === 5 && r.body.versions.every(function (v) { return v.canBringBack === false && v.why === 'designed-again'; }), r.body.versions.map(function (v) { return v.why; }));
  r = await call('GET', '/api/event/site/version?eventId=' + A + '&version=2', { token: 'asha' });
  check('6.11 …and asking for one is refused in words', r.status === 409 && r.body.code === 'version-not-kept' && r.body.why === 'designed-again' && /designed again/.test(r.body.error), r.status + ' ' + r.text);
  delete FB.docs['events/' + A].generatedAt;
  FB.docs['events/' + A].site.templateId = 'tech500';
  r = await call('GET', '/api/event/site/versions?eventId=' + A, { token: 'asha' });
  check('6.12 made on another design: not brought back onto this one', r.body.versions.every(function (v) { return v.canBringBack === false && v.why === 'other-design'; }), r.body.versions.map(function (v) { return v.why; }));
  FB.docs['events/' + A].site.templateId = 'gen-' + A;
  console.error = quiet;

  /* ======================= 7 the words of each row ======================= */
  /* moments read as written (UTC), so the checks do not depend on the computer's clock */
  var UTC = { parts: function (iso) { var d = new Date(iso); return isNaN(d) ? null : { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes() }; } };
  var AT = '2026-12-05T18:00:00.000Z', ctx = { here: 24, now: AT, zone: UTC, eventId: 'my-event' };
  check('7.1 today', V.whenWords('2026-12-05T15:10:00.000Z', AT, UTC) === 'today 3:10 pm', V.whenWords('2026-12-05T15:10:00.000Z', AT, UTC));
  check('7.2 yesterday', V.whenWords('2026-12-04T09:02:00.000Z', AT, UTC) === 'yesterday 9:02 am', V.whenWords('2026-12-04T09:02:00.000Z', AT, UTC));
  check('7.3 earlier this year: the day, no year', V.whenWords('2026-11-28T00:05:00.000Z', AT, UTC) === '28 Nov, 12:05 am', V.whenWords('2026-11-28T00:05:00.000Z', AT, UTC));
  check('7.4 another year says its year', V.whenWords('2025-12-28T12:00:00.000Z', AT, UTC) === '28 Dec 2025, 12:00 pm', V.whenWords('2025-12-28T12:00:00.000Z', AT, UTC));
  check('7.5 yesterday across a month\'s end; no moment is no words', V.whenWords('2026-11-30T23:59:00.000Z', '2026-12-01T00:01:00.000Z', UTC) === 'yesterday 11:59 pm' && V.whenWords('', AT, UTC) === '' && V.whenWords('not a date', AT, UTC) === '');
  check('7.6 a person is named, not their address', V.personName('asha.verma@timesinternet.in') === 'Asha Verma' && V.personName('asha@timesinternet.in') === 'Asha' && V.personName('Site editor (automatic)') === 'Site editor (automatic)');
  var w = V.rowWords({ version: 24, at: '2026-12-05T15:10:00.000Z', by: 'asha@timesinternet.in', summary: '2 sections edited', sections: ['Banner', 'Agenda'], canBringBack: true, why: '' }, { here: 20, now: AT, zone: UTC });
  check('7.7 a row as the owner wrote it', w.line === 'Version 24 — today 3:10 pm — Asha — 2 sections edited (Banner, Agenda)' && w.canBringBack === true && !w.marks.length && w.note === '', w);
  w = V.rowWords({ version: 23, at: '2026-12-05T15:08:00.000Z', by: 'Site editor (automatic)', automatic: true, summary: '1 section edited', sections: ['FAQs'], canBringBack: true }, { here: 20, now: AT, zone: UTC });
  check('7.8 an automatic version says so in place of a name', w.line === 'Version 23 — today 3:08 pm — updated automatically — 1 section edited (FAQs)' && !/Site editor/.test(w.line), w.line);
  w = V.rowWords({ version: 12, at: '2026-12-01T10:00:00.000Z', by: 'bina.rao@timesinternet.in', summary: '1 section edited', sections: ['Agenda'], live: true, canBringBack: true }, ctx);
  check('7.9 the live version is marked "Live now"', w.marks.length === 1 && w.marks[0].text === 'Live now' && w.canBringBack === true, w);
  w = V.rowWords({ version: 24, at: AT, by: 'asha@timesinternet.in', summary: '1 section edited', sections: [], live: true, canBringBack: true }, ctx);
  check('7.10 the version in the editor is marked "You are here", and is not one to go back to', w.marks.map(function (m) { return m.text; }).join() === 'Live now,You are here' && w.canBringBack === false, w);
  w = V.rowWords({ version: 24, at: AT, by: 'asha@timesinternet.in', summary: '1 section edited', canBringBack: true }, Object.assign({}, ctx, { dirty: true }));
  check('7.11 …unless unsaved changes sit on top of it', w.canBringBack === true && w.marks[0].text === 'You are here', w);
  w = V.rowWords({ version: 1, at: '2026-11-02T10:00:00.000Z', by: 'asha@timesinternet.in', first: true, summary: 'first saved version', sections: [], canBringBack: false, why: 'not-kept' }, ctx);
  check('7.12 the first version; one saved before versions could be brought back says so plainly', w.line === 'Version 1 — 2 Nov, 10:00 am — Asha — first saved version' && w.canBringBack === false && w.note === V.WHY['not-kept'] && /still look at it/.test(w.note), w);
  w = V.rowWords({ version: 9, at: AT, by: 'asha@timesinternet.in', summary: '7 sections edited', sections: ['A', 'B', 'C', 'D', 'E', 'F'], moreSections: 1, canBringBack: true }, ctx);
  check('7.13 many sections: the first six and how many more', /\(A, B, C, D, E, F and 1 more\)$/.test(w.what), w.what);
  check('7.14 going back, in one line', V.backLine(12) === 'This brings version 12 back as your working copy. Save to keep it; nothing is lost.' && V.backDoneLine(12) === 'Version 12 is back as your working copy. Save to keep it; nothing is lost.');
  var html = V.listHtml([
    { version: 24, at: AT, by: 'asha@timesinternet.in', summary: '1 section edited', sections: ['Banner'], canBringBack: true },
    { version: 23, at: AT, by: 'x@timesinternet.in', summary: '<b>1 section</b> edited', sections: ['"Agenda"'], live: true, canBringBack: true },
    { version: 22, at: AT, by: 'asha@timesinternet.in', summary: '1 section edited', sections: [], canBringBack: false, why: 'not-kept' }
  ], ctx);
  check('7.15 every row can be looked at, in the preview of that version, in a new tab', (html.match(/data-ver-look/g) || []).length === 3 && /href="\/preview\/my-event\?version=23" target="_blank" rel="noopener"/.test(html) && V.lookUrl('my-event', 7) === '/preview/my-event?version=7');
  check('7.16 "Go back to this version" only where it can be: not where you are, not one that was not kept', (html.match(/data-ver-back="/g) || []).length === 1 && /data-ver-back="23"[^>]*>Go back to this version</.test(html), html.match(/data-ver-back="\d+"/g));
  check('7.17 the button says what it does before it is pressed', html.indexOf('title="' + V.backLine(23) + '"') !== -1);
  check('7.18 what was saved is shown as text, never as markup', html.indexOf('<b>1 section') === -1 && html.indexOf('&lt;b&gt;1 section&lt;/b&gt; edited') !== -1 && html.indexOf('(&quot;Agenda&quot;)') !== -1);
  check('7.19 plain words: no ids, no "snapshot", no "staging", no bare "ET"', !/snapshot|staging|\bstate\b|\bET\b|Revamp/i.test(html + V.LEAD + V.EMPTY + Object.keys(V.WHY).map(function (k) { return V.WHY[k]; }).join(' ') +
    Object.keys(SV.WHY_WORDS).map(function (k) { return SV.WHY_WORDS[k]; }).join(' ')));
  check('7.20 the list says once that nothing is lost', /nothing is lost/.test(V.LEAD) && /working copy/.test(V.LEAD));

  /* the dialog, driven with a small document of its own */
  (function () {
    function el(tag) {
      var node = { tag: tag, hidden: false, textContent: '', children: [], html: '', attrs: {}, listeners: {},
        classList: { list: [], add: function (c) { node.classList.list.push(c); } },
        addEventListener: function (t, f) { node.listeners[t] = f; }, appendChild: function (c) { node.children.push(c); return c; },
        insertAdjacentHTML: function (where, h) { node.html += h; }, setAttribute: function (k, v) { node.attrs[k] = v; } };
      return node;
    }
    var parts = { '[data-ver-list]': el('ol'), '[data-ver-status]': el('p'), '[data-ver-more]': el('p') };
    var modal = el('div'); modal.querySelector = function (s) { return parts[s]; };
    var closed = 0, opened = null, asked = [], brought = [];
    global.document = { contains: function () { return true; }, createElement: el, createTextNode: function (t) { return { text: t }; } };
    var pages = { '': { versions: [{ version: 3, at: AT, by: 'a@x.in', summary: '1 section edited', canBringBack: true }, { version: 2, at: AT, by: 'a@x.in', summary: '1 section edited', canBringBack: true }], older: true, next: 2 },
      '2': { versions: [{ version: 1, at: AT, by: 'a@x.in', first: true, summary: 'first saved version', canBringBack: true }], older: false, next: null } };
    var pending = [];
    var handle = V.open({ eventId: 'my-event',
      core: { fetchSiteVersions: function (id, before) { asked.push(before || ''); return { then: function (ok) { pending.push(function () { ok(pages[String(before || '')]); }); } }; } },
      host: { openDialog: function (spec) { opened = spec; return { el: modal, close: function () { closed++; } }; } },
      state: function () { return { here: 3, dirty: false }; }, bringBack: function (v) { brought.push(v); } });
    check('8.1 the list opens in the editor\'s own dialog, titled plainly, with one Close', !!handle && opened.title === 'Earlier versions' && opened.actions.length === 1 && opened.actions[0].label === 'Close' && modal.classList.list.join() === 'ver-dialog');
    check('8.2 it says it is loading, and asks for the newest', parts['[data-ver-status]'].textContent === 'Loading the versions…' && asked.join() === '');
    pending.shift()();
    check('8.3 the rows are drawn; "Show older" is offered while there are more', (parts['[data-ver-list]'].html.match(/class="ver-row/g) || []).length === 2 && parts['[data-ver-more]'].hidden === false && parts['[data-ver-status]'].hidden === true);
    function click(attr, value) { modal.listeners.click({ target: { closest: function () { return { hasAttribute: function (a) { return a === attr; }, getAttribute: function () { return value; } }; } } }); }
    click('data-ver-older');
    pending.shift()();
    check('8.4 "Show older" adds the next ones below, and goes away at the end', asked.join() === ',2' && (parts['[data-ver-list]'].html.match(/class="ver-row/g) || []).length === 3 && parts['[data-ver-more]'].hidden === true);
    click('data-ver-back', '2');
    check('8.5 "Go back to this version": one click, the list closes, no question of its own', closed === 1 && brought.join() === '2');
    delete global.document;
  })();

  /* ======================= 8 the entry point and the editor's side ======================= */
  var ROOT = path.join(__dirname, '..', '..');
  var PAGE = fs.readFileSync(path.join(ROOT, 'custom_editor.html'), 'utf8');
  var UI = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
  var CORE = fs.readFileSync(path.join(ROOT, 'edit-event-core.js'), 'utf8');
  var API = fs.readFileSync(path.join(__dirname, 'api.js'), 'utf8');
  var menu = (/<div class="lyr-menu rail-more-menu" id="rail-more-menu"[\s\S]*?<\/div>/.exec(PAGE) || [''])[0];
  check('8.6 one entry point, in the More menu that was there: "Earlier versions", above the Developer zone', /<button type="button" role="menuitem" id="rail-more-versions">Earlier versions<small>[^<]+<\/small><\/button>\s*<button type="button" role="menuitem" id="rail-more-dev">/.test(menu) &&
    (PAGE.match(/id="rail-more-versions"/g) || []).length === 1, menu);
  check('8.7 no new button in the top bar or the tools row', (PAGE.match(/Earlier versions</g) || []).length === 1 && !/id="btn-versions"|id="rail-btn-versions"/.test(PAGE));
  check('8.8 the menu item opens the list', /getElementById\('rail-more-versions'\)\.addEventListener\('click', function\(\)\{\s*close\(false\);\s*window\.RevampTemplateUI\.openVersions\(\);/.test(PAGE));
  check('8.9 its script is loaded before the editor\'s', PAGE.indexOf('<script src="editor-versions.js"></script>') !== -1 && PAGE.indexOf('<script src="editor-versions.js"></script>') < PAGE.indexOf('<script src="editor-template-ui.js"></script>'));
  check('8.10 the list has its own styles on the page', /\.modal\.ver-dialog\{/.test(PAGE) && /\.ver-row\{/.test(PAGE) && /\.ver-mark-live\{/.test(PAGE));
  check('8.11 the editor offers it, and waits while ETB2B AI is changing the page', /openVersions: whenPageFree\(openVersions\)/.test(UI));
  var fn = (/function bringBackVersion\(version\) \{[\s\S]*?\n  \}\n/.exec(UI) || [''])[0];
  check('8.12 going back puts that version in the editor as a step of its own (Undo brings back what was there)', /canvas\.restore\(v\.snapshot, restoreOpts\(\)\);/.test(fn) && /commitNow\(\)/.test(fn) && /Undo brings back what you had/.test(fn));
  check('8.13 …as UNSAVED work: the editor is not moved onto that version, and nothing is saved by going back', fn.length > 0 && !/onSavedVersion\(/.test(fn) && !/writeMark\(/.test(fn) && !/baseVersion\s*=/.test(fn) && !/saveSite\(/.test(fn));
  check('8.14 unsaved changes are asked about with the editor\'s own question, and only then', /var q = !untouched && hasUnsavedWork\(\) \? workSafety\.leaveAsk\(\{[^}]*back: version/.test(fn) && (fn.match(/ask\(\{/g) || []).length === 1);
  check('8.15 it waits for ETB2B AI and for a save on its way', /workSafety\.busyLine\(aiState\)/.test(fn) && /if \(saving\) \{/.test(fn));
  check('8.16 a version of another design is never opened on this one', /v\.templateId && templateId && v\.templateId !== templateId/.test(fn));
  check('8.17 the records are drawn as they are today, as on opening', /drawRecords\(false\);/.test(fn));
  check('8.18 the client reads the two routes, nothing else', /api\('GET', '\/api\/event\/site\/versions\?eventId=' \+ q\(eventId\)/.test(CORE) && /api\('GET', '\/api\/event\/site\/version\?eventId=' \+ q\(eventId\) \+ '&version=' \+ q\(version\)\)/.test(CORE) &&
    /fetchSiteVersions: fetchSiteVersions, fetchSiteVersion: fetchSiteVersion/.test(CORE));
  check('8.19 the routes are reads beside the site\'s other routes', /'GET \/api\/event\/site\/versions': siteVersions\('handleList'\),\s*'GET \/api\/event\/site\/version': siteVersions\('handleOne'\),/.test(API) &&
    !/'(POST|PUT|DELETE|PATCH) \/api\/event\/site\/versions?'/.test(API));
  var AC = require('./access-control');
  check('8.20 they ask what reading the saved site asks: signed in, a Viewer or more, no section of their own', AC.needFor('GET', '/api/event/site/versions') === 'viewer' && AC.needFor('GET', '/api/event/site/version') === 'viewer' &&
    AC.sectionsFor('GET', '/api/event/site/versions') === AC.sectionsFor('GET', '/api/event/site') && AC.sectionsFor('GET', '/api/event/site/version') === null && AC.sectionsFor('PUT', '/api/event/site').join() === 'design');
  /* the question itself (workSafety, as functions/lib/editor-safety.test.js runs it) */
  var src = (/workSafety:begin[\s\S]*?\*\/([\s\S]*?)\/\* workSafety:end/.exec(UI) || [])[1];
  var W = null;
  try { W = new Function(src + '\nreturn workSafety;')(); } catch (e) { W = null; }
  check('8.21 the editor\'s unsaved-changes question, about going back', !!W && W.leaveAsk({ ai: 'ready', saving: false, dirty: true, back: 12 }).title === 'Go back to version 12 without saving?' &&
    W.leaveAsk({ ai: 'ready', saving: false, dirty: true, back: 12 }).text === W.leaveAsk({ ai: 'ready', saving: false, dirty: true }).text &&
    W.leaveAsk({ ai: 'ready', saving: false, dirty: true }).title === 'Leave without saving?' && W.leaveAsk({ ai: 'ready', saving: false, dirty: false, back: 12 }) === null, W ? W.leaveAsk({ ai: 'ready', saving: false, dirty: true, back: 12 }) : 'workSafety could not be read');

  if (failures.length) { console.error('site-versions: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('site-versions: all ' + checks + ' checks passed');
})().catch(function (e) { console.error = quiet; console.error(e); process.exit(1); });
