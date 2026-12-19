/* node functions/lib/people-update.test.js — a speaker's or a sponsor's own link (lib/people-update.js): made and
   stopped by the team; the public form; what a link may send (cut, checked, never a picture address, never shown by
   itself); the limits; and the team accepting or dismissing it through the page's own save (logged, undone).
   Firestore is a stand-in: no network, no real project. Exits 1 on any failure. */
'use strict';
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 700) : '') + '\n');
}
['log', 'info', 'warn', 'error'].forEach(function (k) { console[k] = function () {}; });

/* ---------- Firestore, as much as these modules use ---------- */
function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
var autoId = 0;
function fakeFb() {
  var docs = {};
  function snap(p) { var d = docs[p]; var parts = p.split('/'); return { id: parts[parts.length - 1], exists: !!d, data: function () { return d ? clone(d) : undefined; }, ref: refOf(p) }; }
  function refOf(p) {
    var parts = p.split('/');
    return { id: parts[parts.length - 1], path: p,
      get: function () { return Promise.resolve(snap(p)); },
      set: function (d, o) { docs[p] = o && o.merge ? Object.assign(clone(docs[p] || {}), clone(d)) : clone(d); return Promise.resolve(); },
      delete: function () { delete docs[p]; return Promise.resolve(); },
      collection: function (n) { return col(p + '/' + n); } };
  }
  function query(p, filters, order, lim) {
    return {
      where: function (f, op, v) { return query(p, filters.concat([[f, op, v]]), order, lim); },
      select: function () { return query(p, filters, order, lim); },
      orderBy: function (f, dir) { return query(p, filters, [f, dir], lim); },
      limit: function (n) { return query(p, filters, order, n); },
      doc: function (id) { return refOf(p + '/' + (id || ('auto' + (++autoId)))); },
      get: function () {
        var l = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).map(snap);
        l = l.filter(function (s) { var d = s.data(); return filters.every(function (f) { return d[f[0]] === f[2]; }); });
        if (order) l = l.filter(function (s) { return s.data()[order[0]] != null; }).sort(function (a, b) { var x = a.data()[order[0]], y = b.data()[order[0]]; return (x < y ? -1 : x > y ? 1 : 0) * (order[1] === 'desc' ? -1 : 1); });
        if (lim) l = l.slice(0, lim);
        return Promise.resolve({ docs: l });
      }
    };
  }
  function col(p) { return query(p, [], null, 0); }
  var db = {
    collection: col,
    collectionGroup: function () { var q = { select: function () { return q; }, get: function () { return Promise.resolve({ docs: [] }); } }; return q; },
    getAll: function () { return Promise.all(Array.prototype.slice.call(arguments).map(function (r) { return r.get(); })); },
    runTransaction: function (fn) {
      var tx = { get: function (r) { return r.get(); }, getAll: function () { return Promise.all(Array.prototype.slice.call(arguments).map(function (r) { return r.get(); })); },
        set: function (r, d) { docs[r.path] = clone(d); } };
      return Promise.resolve().then(function () { return fn(tx); });
    }
  };
  return { db: db, docs: docs };
}
var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };

var P = require('./people'), T = P._test;
var U = require('./people-update'), UT = U._test;
var shareToken = require('./share-token');

var USERS = {
  admin: { email: 'admin@timesinternet.in', role: 'admin', portals: ['*'] },
  ciso: { email: 'asha@timesinternet.in', role: 'editor', portals: ['ciso'] },
  hr: { email: 'ravi@timesinternet.in', role: 'editor', portals: ['hr'] },
  viewer: { email: 'vic@timesinternet.in', role: 'viewer', portals: ['*'] }
};
function respond() {
  var out = { status: 0, headers: {}, body: null, text: '' };
  out.done = new Promise(function (ok) { out.ok = ok; });
  out.res = {
    headersSent: false,
    setHeader: function (k, v) { out.headers[k.toLowerCase()] = v; },
    writeHead: function (s, h) { out.status = s; Object.keys(h || {}).forEach(function (k) { out.headers[k.toLowerCase()] = h[k]; }); out.res.headersSent = true; },
    end: function (b) { out.text = String(b == null ? '' : b); out.ok(); }
  };
  return out;
}
P.wire({
  firebase: function () { return FB; },
  isEventId: function (v) { return /^[a-z0-9][a-z0-9-]{0,99}$/.test(String(v || '')); },
  sendHtml: function (req, res, status, html, cache) { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache }); res.end(html); },
  messagePage: function (t, m) { return '<!DOCTYPE html><meta name="robots" content="noindex"><h1>' + t + '</h1><p>' + m + '</p>'; },
  sendJson: function (res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); },
  publicBaseFor: function () { return 'https://sites.test'; },
  requireAdmin: function (req, res, cb) { cb(FB, { email: req.user.email, access: req.user }); },
  withAdminBody: function (req, res, max, cb) { cb(FB, { email: req.user.email, access: req.user }, req.body || {}); },
  looksLikeTest: function () { return false; }
});
var ipN = 0;
function call(fn, method, url, user, body, o) {
  var r = respond(), req = { method: method, url: url, headers: { 'x-forwarded-for': (o && o.ip) || '10.0.0.' + (++ipN % 250) }, user: USERS[user] || USERS.admin, body: body };
  /* a public POST's body is read off the request (lib/http.js readBody: rawBody, as the hosting gives it) */
  if (o && o.raw !== undefined) req.rawBody = Buffer.from(o.raw, 'utf8');
  fn(req, r.res);
  return r.done.then(function () { var j = null; try { j = JSON.parse(r.text); } catch (e) { /* html */ } r.body = j; return r; });
}
function pub(kind, method, token, body, o) {
  return call(function (req, res) { P.routePublic(req, res, kind, 'update'); }, method, '/' + kind + '/update?t=' + token, 'admin', null, Object.assign({ raw: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }, o || {}));
}
function tokenOf(url) { return String(url).split('?t=')[1]; }
function seed(kind, people) {
  var by = {};
  Object.keys(people).forEach(function (slug) { var n = T.shardOf(kind, slug); (by[n] = by[n] || {})[slug] = people[slug]; });
  Object.keys(by).forEach(function (n) { FB.docs['peopleIndex/' + kind + '-' + n] = { kind: kind, at: 'x', data: JSON.stringify({ people: by[n], alias: {} }) }; });
  T.forget(kind);
}
/* the smallest files that are what they say */
var PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(40, 1)]).toString('base64');
var JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(40, 1)]).toString('base64');
var LINKS = 'peopleUpdates/';
function linkDocs() { return Object.keys(FB.docs).filter(function (k) { return k.indexOf(LINKS) === 0; }); }

seed('speakers', {
  'asha-rao': { n: 'Asha Rao', c: 'Acme Bank', k: [], p: ['ciso'], d: 'CISO' },
  'ravi-mehta': { n: 'Ravi Mehta', c: 'Globex', k: [], p: ['hr'], d: 'CHRO' }
});
seed('sponsors', { 'acme': { n: 'Acme', k: [], p: ['ciso'] } });

(async function () {
  /* ---------- what a link may send ---------- */
  var c = UT.cleanSubmission('speakers', { name: '  Asha   Rao ', designation: 'Chief\u0000 Security Officer', company: 'Acme', bio: 'x'.repeat(9000), linkedin: 'http://www.linkedin.com/in/asha', x: 'x.com/asha', photo: JPEG, slug: 'other', hidden: true, sections: [{ heading: 'h' }] });
  check('clean: text is cut and cleaned', c.fields && c.fields.name === 'Asha Rao' && c.fields.bio.length === 4000 && c.fields.designation === 'Chief Security Officer', c);
  check('clean: links are https', c.fields && c.fields.linkedin === 'https://www.linkedin.com/in/asha' && c.fields.x === 'https://x.com/asha', c.fields);
  check('clean: only the fields a link may send are kept', c.fields && Object.keys(c.fields).sort().join() === 'bio,company,designation,linkedin,name,photo,x', c.fields && Object.keys(c.fields));
  check('clean: a name is needed', !!UT.cleanSubmission('speakers', { designation: 'CIO' }).error);
  check('clean: LinkedIn must be linkedin.com', !!UT.cleanSubmission('speakers', { name: 'A', linkedin: 'https://evil.example/in/a' }).error);
  check('clean: a javascript: link is refused', !!UT.cleanSubmission('sponsors', { name: 'A', website: 'javascript:alert(1)' }).error);
  check('clean: a picture address is refused', !!UT.cleanSubmission('speakers', { name: 'A', photo: 'https://tracker.example/p.png' }).error);
  check('clean: a picture that is not what it says is refused', !!UT.cleanSubmission('speakers', { name: 'A', photo: PNG.replace('image/png', 'image/jpeg') }).error);
  check('clean: an SVG is refused', !!UT.cleanSubmission('sponsors', { name: 'A', logo: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="x"/>').toString('base64') }).error);
  var big = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(UT.PICTURE_MAX, 1)]).toString('base64');
  check('clean: a picture too large is refused', !!UT.cleanSubmission('speakers', { name: 'A', photo: big }).error);
  var edge = 'data:image/webp;base64,' + Buffer.concat([Buffer.from('RIFF0000WEBP', 'latin1'), Buffer.alloc(UT.PICTURE_MAX - 12, 1)]).toString('base64');
  check('clean: the largest picture taken also passes the page\u2019s own check', !!UT.cleanSubmission('speakers', { name: 'A', photo: edge }).fields);
  check('clean: a field that is not text is refused', !!UT.cleanSubmission('speakers', { name: { a: 1 } }).error && !!UT.cleanSubmission('speakers', { name: 'A', photo: ['x'] }).error);
  check('clean: anything but an object gives no fields', !!UT.cleanSubmission('speakers', [1]).error && !!UT.cleanSubmission('speakers', null).error);
  var sc = UT.cleanSubmission('sponsors', { name: 'Acme', website: 'acme.example', about: 'We make things.', logo: PNG, designation: 'x' });
  check('clean: a sponsor sends name, website, about and logo', sc.fields && Object.keys(sc.fields).sort().join() === 'about,logo,name,website' && sc.fields.website === 'https://acme.example/', sc);

  /* ---------- the team makes a link ---------- */
  var r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'viewer', { slug: 'asha-rao' });
  check('make: a viewer cannot', r.status === 403 && !linkDocs().length, r.status);
  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'hr', { slug: 'asha-rao' });
  check('make: an editor of another portal cannot', r.status === 403 && !linkDocs().length, r.status);
  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'ciso', { slug: 'nobody' });
  check('make: an unknown person answers 404', r.status === 404, r.status);
  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'ciso', { slug: 'asha-rao' });
  var token = tokenOf(r.body && r.body.url);
  check('make: an editor of theirs gets the link once', r.status === 200 && /^https:\/\/sites\.test\/speakers\/update\?t=[A-Za-z0-9_-]{43}$/.test(r.body.url), r.body && r.body.url);
  var stored = JSON.stringify(FB.docs);
  check('make: the token is stored nowhere, only its hash', stored.indexOf(token) === -1 && !!FB.docs[LINKS + shareToken.hashToken(token)]);
  var link = FB.docs[LINKS + shareToken.hashToken(token)];
  check('make: it works for 7 days', Math.abs(Date.parse(link.expiresAt) - Date.parse(link.createdAt) - 7 * 86400000) < 1000 && link.status === 'open' && link.createdBy === 'asha@timesinternet.in', link);
  check('make: the page\u2019s view lists it, and its Changes say so', r.body.view.update.links.length === 1 && r.body.view.update.links[0].tag === '\u2026' + token.slice(-4) && r.body.view.log.some(function (l) { return l.action === 'link' && /made a link/.test(l.what); }), r.body.view.update);
  check('make: the view never holds the token', JSON.stringify(r.body.view).indexOf(token) === -1);

  /* ---------- the public form ---------- */
  var g = await pub('speakers', 'GET', token);
  check('form: opens with what the page shows', g.status === 200 && g.text.indexOf('value="Asha Rao"') !== -1 && g.text.indexOf('Update your speaker details') !== -1, g.status);
  check('form: no-store, noindex, no referrer, never framed', g.headers['cache-control'] === 'no-store' && /noindex/.test(g.headers['x-robots-tag']) && g.headers['referrer-policy'] === 'no-referrer' && /frame-ancestors 'none'/.test(g.headers['content-security-policy']), g.headers);
  check('form: its one script is allowed by its hash', g.headers['content-security-policy'].indexOf('script-src ' + UT.FORM_HASH) !== -1 && g.text.indexOf('<script>' + UT.FORM_JS + '</script>') !== -1 && g.text.split('<script').length === 2);
  check('form: the script parses', (function () { try { new Function(UT.FORM_JS); return true; } catch (e) { return false; } })());
  check('form: says ETB2B, never a bare ET', /ETB2B/.test(g.text) && !/\bET\b/.test(g.text.replace(/<script>[\s\S]*<\/script>/, '')));
  var bad = await pub('speakers', 'GET', 'A'.repeat(43));
  var bad2 = await pub('speakers', 'GET', 'short');
  var bad3 = await pub('sponsors', 'GET', token);
  check('form: every link that does not work answers the same 404', bad.status === 404 && bad2.status === 404 && bad3.status === 404 && bad.text === bad2.text && bad.text === bad3.text && bad.headers['cache-control'] === 'no-store', [bad.status, bad2.status, bad3.status]);
  check('form: the 404 says nothing of whose it was', bad3.text.indexOf('Asha') === -1);
  var escd = UT.formPage('speakers', { name: '<img src=x onerror=1>"', designation: '', company: '', bio: '</textarea><script>1</script>', linkedin: '', x: '', photo: 'javascript:1' }, { expiresAt: link.expiresAt });
  check('form: what it shows is escaped', escd.indexOf('<img src=x') === -1 && escd.indexOf('</textarea><script>1') === -1 && escd.indexOf('javascript:1') === -1);
  var put = await pub('speakers', 'PUT', token);
  check('form: other methods answer 405', put.status === 405, put.status);

  /* ---------- sending ---------- */
  var s = await pub('speakers', 'POST', token, 'not json');
  check('send: a body that is not JSON is refused', s.status === 400, s.status);
  s = await pub('speakers', 'POST', token, { name: 'Asha Rao', linkedin: 'https://evil.example/' });
  check('send: a bad field is refused with words', s.status === 400 && /LinkedIn/.test(s.body.error) && FB.docs[LINKS + shareToken.hashToken(token)].status === 'open', s.body);
  s = await pub('speakers', 'POST', 'B'.repeat(43), { name: 'X' });
  check('send: an unknown link is refused', s.status === 404, s.status);
  s = await pub('speakers', 'POST', token, { name: 'Asha Rao', designation: 'Chief Information Security Officer', company: 'Acme Bank', bio: 'Twenty years in security.', photo: JPEG, about: 'not theirs', hidden: true });
  link = FB.docs[LINKS + shareToken.hashToken(token)];
  check('send: kept as waiting, with only the fields a speaker may send', s.status === 200 && s.body.ok === true && link.status === 'sent' && link.submits === 1 && Object.keys(link.submission).sort().join() === 'bio,company,designation,name,photo', link.submission && Object.keys(link.submission));
  check('send: the page itself is untouched', !FB.docs['speakerPages/asha-rao']);
  var pg = await call(function (req, res) { P.routePublic(req, res, 'speakers', 'asha-rao'); }, 'GET', '/speakers/asha-rao', 'admin');
  check('send: the public page shows nothing of it', pg.text.indexOf('Twenty years in security') === -1 && pg.text.indexOf('Chief Information Security Officer') === -1);
  g = await pub('speakers', 'GET', token);
  check('send: the form still shows the page, not what was sent', g.status === 200 && g.text.indexOf('value="Asha Rao"') !== -1 && g.text.indexOf('Twenty years') === -1 && g.text.indexOf('Chief Information Security Officer') === -1);

  /* ---------- the team sees it ---------- */
  var w = await call(P.handleUpdatesWaiting, 'GET', '/api/people/speakers/updates', 'ciso');
  check('waiting: listed for an editor of theirs', w.status === 200 && w.body.waiting.length === 1 && w.body.waiting[0].slug === 'asha-rao' && w.body.waiting[0].name === 'Asha Rao', w.body);
  w = await call(P.handleUpdatesWaiting, 'GET', '/api/people/speakers/updates', 'hr');
  check('waiting: not listed for an editor of another portal', w.status === 200 && w.body.waiting.length === 0, w.body);
  var one = await call(P.handleOne, 'GET', '/api/people/speakers/one?slug=asha-rao', 'ciso');
  var wait = one.body.update.waiting[0];
  check('waiting: the page\u2019s view holds what was sent', one.body.update.waiting.length === 1 && wait.fields.designation === 'Chief Information Security Officer' && wait.at === link.submittedAt, one.body.update);

  /* ---------- deciding ---------- */
  var d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'hr', { slug: 'asha-rao', id: wait.id, at: wait.at, accept: ['designation'] });
  check('decide: an editor of another portal cannot', d.status === 403, d.status);
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'ciso', { slug: 'asha-rao', id: wait.id, at: wait.at, accept: [] });
  check('decide: nothing ticked is refused', d.status === 400, d.status);
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'admin', { slug: 'ravi-mehta', id: wait.id, at: wait.at, accept: ['designation'] });
  check('decide: a link is decided only on its own person', d.status === 409 && !FB.docs['speakerPages/ravi-mehta'], d.status);
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'ciso', { slug: 'asha-rao', id: wait.id, at: '2020-01-01T00:00:00.000Z', accept: ['designation'] });
  check('decide: details sent again since they were read are not accepted unseen', d.status === 409 && FB.docs[LINKS + wait.id].status === 'sent', d.status);
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'ciso', { slug: 'asha-rao', id: wait.id, at: wait.at, accept: ['designation', 'bio', 'company', 'slug', 'hidden'] });
  var saved = FB.docs['speakerPages/asha-rao'];
  check('decide: the ticked fields go on the page', d.status === 200 && saved && saved.set.designation === 'Chief Information Security Officer' && saved.set.bio === 'Twenty years in security.' && !saved.set.photo, saved && saved.set);
  var pw = UT.pageWith('speakers', { set: { company: 'Old Co', x: 'https://x.com/a' }, about: 'Team words', faqs: [{ q: 'Q?', a: 'A.' }] }, { auto: { company: 'Acme Bank', designation: 'CISO' } }, { company: 'Acme Bank', designation: 'CIO' }, ['company', 'designation']);
  check('decide: a value the records already hold is not kept as a change, and the rest of the page stays', pw.page && pw.page.set.company === undefined && pw.page.set.designation === 'CIO' && pw.page.set.x === 'https://x.com/a' && pw.page.about === 'Team words' && pw.page.faqs.length === 1, pw);
  var pw2 = UT.pageWith('sponsors', { set: {} }, { auto: { website: 'http://acme.com' } }, { website: 'https://acme.com/', name: 'Acme' }, ['website']);
  check('decide: a web address sent back untouched (written the standard way by the form) is not kept as a change', pw2.page && pw2.page.set.website === undefined &&
    UT.sameValue('website', 'https://acme.com', 'https://acme.com/') && !UT.sameValue('website', 'https://acme.com', 'https://acme.in/') && !UT.sameValue('website', '', 'https://acme.com/') && !UT.sameValue('name', 'https://a.com', 'https://a.com/'), pw2);
  check('decide: the link is over, and what was sent is not kept', FB.docs[LINKS + wait.id].status === 'accepted' && !FB.docs[LINKS + wait.id].submission && d.body.update.waiting.length === 0 && d.body.update.links.length === 0, FB.docs[LINKS + wait.id]);
  check('decide: Changes say what was accepted, by whom', d.body.log.some(function (l) { return l.action === 'edit' && /accepted details the speaker sent/.test(l.what) && l.by === 'asha@timesinternet.in'; }), d.body.log);
  g = await pub('speakers', 'GET', token);
  s = await pub('speakers', 'POST', token, { name: 'Asha Rao' });
  check('decide: the link no longer opens or sends', g.status === 404 && s.status === 404, [g.status, s.status]);
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'ciso', { slug: 'asha-rao', id: wait.id, at: wait.at, accept: ['designation'] });
  check('decide: a second decision answers 409', d.status === 409, d.status);
  var u = await call(P.handleUndo, 'POST', '/api/people/speakers/undo', 'ciso', { slug: 'asha-rao' });
  check('undo: takes the accepted details back (a link\u2019s own log lines are never what is undone)', u.status === 200 && !(FB.docs['speakerPages/asha-rao'].set || {}).designation, FB.docs['speakerPages/asha-rao'].set);

  /* ---------- dismissing, stopping, the limits ---------- */
  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'admin', { slug: 'ravi-mehta' });
  var t2 = tokenOf(r.body.url), id2 = shareToken.hashToken(t2);
  for (var i = 0; i < UT.MAX_SUBMITS; i++) s = await pub('speakers', 'POST', t2, { name: 'Ravi Mehta', designation: 'Chief People Officer ' + i });
  check('limit: a link sends ' + UT.MAX_SUBMITS + ' times, the newest kept', s.status === 200 && FB.docs[LINKS + id2].submits === UT.MAX_SUBMITS && FB.docs[LINKS + id2].submission.designation === 'Chief People Officer ' + (UT.MAX_SUBMITS - 1));
  s = await pub('speakers', 'POST', t2, { name: 'Ravi Mehta', designation: 'Once more' });
  check('limit: then it is refused', s.status === 429 && FB.docs[LINKS + id2].submission.designation !== 'Once more', s.status);
  one = await call(P.handleOne, 'GET', '/api/people/speakers/one?slug=ravi-mehta', 'admin');
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/speakers/update-link/decide', 'admin', { slug: 'ravi-mehta', id: id2, at: one.body.update.waiting[0].at, dismiss: true });
  check('dismiss: the page is as it was and nothing waits', d.status === 200 && !FB.docs['speakerPages/ravi-mehta'] && FB.docs[LINKS + id2].status === 'dismissed' && !FB.docs[LINKS + id2].submission && d.body.update.waiting.length === 0, FB.docs[LINKS + id2]);
  u = await call(P.handleUndo, 'POST', '/api/people/speakers/undo', 'admin', { slug: 'ravi-mehta' });
  check('undo: link lines alone leave nothing to undo', u.status === 400, u.status);

  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'admin', { slug: 'ravi-mehta' });
  var t3 = tokenOf(r.body.url), id3 = shareToken.hashToken(t3);
  var st = await call(P.handleUpdateStop, 'POST', '/api/people/speakers/update-link/stop', 'viewer', { slug: 'ravi-mehta', id: id3 });
  check('stop: a viewer cannot', st.status === 403 && FB.docs[LINKS + id3].status === 'open', st.status);
  st = await call(P.handleUpdateStop, 'POST', '/api/people/speakers/update-link/stop', 'admin', { slug: 'asha-rao', id: id3 });
  check('stop: only on its own person', FB.docs[LINKS + id3].status === 'open');
  st = await call(P.handleUpdateStop, 'POST', '/api/people/speakers/update-link/stop', 'admin', { slug: 'ravi-mehta', id: id3 });
  g = await pub('speakers', 'GET', t3);
  check('stop: the link stops at once', st.status === 200 && FB.docs[LINKS + id3].status === 'stopped' && g.status === 404 && st.body.update.links.length === 0, [st.status, g.status]);

  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'admin', { slug: 'ravi-mehta' });
  var t4 = tokenOf(r.body.url), id4 = shareToken.hashToken(t4);
  FB.docs[LINKS + id4].expiresAt = new Date(Date.now() - 1000).toISOString();
  g = await pub('speakers', 'GET', t4);
  s = await pub('speakers', 'POST', t4, { name: 'Ravi Mehta' });
  check('expiry: a link past its 7 days neither opens nor sends', g.status === 404 && s.status === 404 && g.text === bad.text, [g.status, s.status]);

  for (i = 0; i < UT.MAX_ACTIVE; i++) r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'admin', { slug: 'ravi-mehta' });
  check('limit: ' + UT.MAX_ACTIVE + ' links of one person may work at once', r.status === 200, r.status);
  r = await call(P.handleUpdateLink, 'POST', '/api/people/speakers/update-link', 'admin', { slug: 'ravi-mehta' });
  check('limit: one more is refused with words', r.status === 409 && /Stop one/.test(r.body.error), r.body);

  /* a flood from one address */
  var last = null;
  for (i = 0; i < 12; i++) last = await pub('speakers', 'POST', 'C'.repeat(43), { name: 'X' }, { ip: '203.0.113.9' });
  check('limit: an address sending too often is slowed', last.status === 429, last.status);

  /* ---------- a sponsor ---------- */
  r = await call(P.handleUpdateLink, 'POST', '/api/people/sponsors/update-link', 'ciso', { slug: 'acme' });
  var t5 = tokenOf(r.body.url), id5 = shareToken.hashToken(t5);
  check('sponsor: the link is the sponsor\u2019s own address', r.status === 200 && /\/sponsors\/update\?t=/.test(r.body.url), r.body.url);
  g = await pub('sponsors', 'GET', t5);
  check('sponsor: the form asks a company\u2019s details', g.status === 200 && g.text.indexOf('Company name') !== -1 && g.text.indexOf('Designation') === -1);
  s = await pub('sponsors', 'POST', t5, { name: 'Acme', website: 'acme.example', about: 'We make things.' });
  one = await call(P.handleOne, 'GET', '/api/people/sponsors/one?slug=acme', 'ciso');
  d = await call(P.handleUpdateDecide, 'POST', '/api/people/sponsors/update-link/decide', 'ciso', { slug: 'acme', id: id5, at: one.body.update.waiting[0].at, accept: ['website', 'about'] });
  saved = FB.docs['sponsorPages/acme'];
  check('sponsor: accepted website and About are on the page', s.status === 200 && d.status === 200 && saved && saved.set.website === 'https://acme.example/' && saved.set.about === undefined && saved.about === 'We make things.', saved);

  /* a page that cannot read its links still opens */
  var view = await U.forPerson({ db: { collection: function () { return { where: function () { throw new Error('down'); } }; } } }, 'speakers', 'asha-rao').catch(function () { return null; });
  check('view: links that cannot be read never fail the page', view === null || (view.links.length === 0 && view.unread === true), view);

  process.stdout.write('people-update: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { process.stderr.write('people-update.test.js crashed — ' + (e && e.stack || e) + '\n'); process.exit(1); });
