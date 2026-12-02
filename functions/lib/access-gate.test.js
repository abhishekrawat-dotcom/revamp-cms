/* node functions/lib/access-gate.test.js — the sign-in gate of every CMS page and /api/* route (lib/access.js gate)
   follows Settings › Access (lib/access-control.js): a blocked company account is sent to sign-in with
   ?denied=blocked, an uninvited Google account with ?denied=1, an invited one is let in, and an API call is
   answered 403 { code: 'no-access' } in words. Without a database (a local server with no credentials) it falls
   back to the rule before Access: company accounts only. Books only (the owner, 30 Nov 2026): every CMS page but
   books.html is a 302 to /books.html, books.html and /api/books/* and GET /api/access/me go through, every other /api/
   route is 403 { code: 'books-only' } "Your access is to Books only.", the public paths stay as for anyone.
   firebase-admin and lib/firebase.js are stand-ins here:
   no network, no real project. Exits 1 on any failure. */
'use strict';

var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 500) : '') + '\n');
}
['log', 'info', 'warn', 'error'].forEach(function (k) { console[k] = function () {}; });

/* tokens: "<name>" is <name>@timesinternet.in, one with an @ is that address, "bad" does not verify */
function verify(t) {
  if (t === 'bad') return Promise.reject(new Error('expired'));
  var email = t.indexOf('@') !== -1 ? t : t + '@timesinternet.in';
  return Promise.resolve({ email: email, uid: 'u', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
}
var fakeAdmin = { apps: [], initializeApp: function (o, name) { var app = { name: name, auth: function () { return { verifyIdToken: verify }; } }; fakeAdmin.apps.push(app); return app; } };
require.cache[require.resolve('firebase-admin')] = { id: require.resolve('firebase-admin'), filename: require.resolve('firebase-admin'), loaded: true, exports: fakeAdmin };

var DOCS = {}, noDb = false;
function snap(p) { var d = DOCS[p]; return { exists: !!d, data: function () { return d ? JSON.parse(JSON.stringify(d)) : undefined; } }; }
var FB = { db: { collection: function (c) { return { doc: function (id) { return { get: function () { return Promise.resolve(snap(c + '/' + id)); } }; } }; } } };
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true,
  exports: { getFirebase: function () { return noDb ? { error: 'no credentials' } : FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
delete process.env.ACCESS_CONFIG_DOC;
var access = require('./access');
var AC = require('./access-control');

function run(url, token, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var headers = {};
    if (token && opts.bearer) headers.authorization = 'Bearer ' + token;
    else if (token) headers.cookie = 'theme=dark; __session=' + encodeURIComponent(token);
    var req = { url: url, method: opts.method || 'GET', headers: headers };
    var res = { headersSent: false, status: 0, headers: {},
      writeHead: function (s, h) { res.status = s; res.headers = h || {}; res.headersSent = true; },
      end: function (b) { resolve({ status: res.status, headers: res.headers, body: b ? String(b) : '', req: req }); } };
    access.gate(req, res, function () { resolve({ next: true, req: req }); });
  });
}

(async function () {
  DOCS['config/access'] = { stored: true, defaultRole: 'editor', members: {
    'sachitanand.rai@timesinternet.in': { role: 'admin', portals: ['*'] }, 'gone@timesinternet.in': { role: 'blocked', portals: ['*'] },
    'guest@gmail.com': { role: 'viewer', portals: ['cio'] },
    'bo@timesinternet.in': { role: 'books', books: 'designer' }, 'bo2@gmail.com': { role: 'books', books: 'content', portals: ['*'] },
    'sp@timesinternet.in': { role: 'editor', portals: ['*'], products: ['speakers'] },
    'so@timesinternet.in': { role: 'viewer', portals: ['*'], products: ['sponsors'], books: 'content' } } };
  AC.forget();
  var r = await run('/Event_Listing.html', 'member');
  check('a company account goes through, with its access on req.user', r.next === true && r.req.user.access.role === 'editor' && r.req.user.access.portals[0] === '*', r);
  r = await run('/Event_Listing.html', 'guest@gmail.com');
  check('an invited Google account goes through, as invited', r.next === true && r.req.user.access.role === 'viewer' && r.req.user.access.portals[0] === 'cio', r);
  r = await run('/Event_Listing.html?x=1', 'gone');
  check('a blocked company account: sent to sign-in with ?denied=blocked, and where it was going', r.status === 302 && r.headers.Location === '/?denied=blocked&next=' + encodeURIComponent('/Event_Listing.html?x=1'), r);
  r = await run('/Event_Listing.html', 'stranger@gmail.com');
  check('an uninvited Google account: ?denied=1', r.status === 302 && /^\/\?denied=1&next=/.test(r.headers.Location), r);
  r = await run('/Event_Listing.html', 'bad');
  check('an expired sign-in: back to sign-in, no denied', r.status === 302 && /^\/\?next=/.test(r.headers.Location), r);
  r = await run('/Event_Listing.html', '');
  check('no sign-in at all: sign-in', r.status === 302 && /^\/\?next=/.test(r.headers.Location), r);
  r = await run('/api/events', 'gone', { bearer: true });
  var body = {}; try { body = JSON.parse(r.body); } catch (e) { /* not JSON */ }
  check('an API call from a blocked account: 403 no-access, in words', r.status === 403 && body.code === 'no-access' && /no longer has access to ETB2B EventSphere/.test(body.error), r);
  r = await run('/api/events', 'stranger@gmail.com', { bearer: true });
  try { body = JSON.parse(r.body); } catch (e) { body = {}; }
  check('…from an uninvited one: 403, told to ask for an invitation', r.status === 403 && /has not been given access/.test(body.error), r);
  r = await run('/api/events', '', { bearer: true });
  check('…signed out: 401', r.status === 401, r);
  r = await run('/e/some-event', '');
  check('a published site stays public', r.next === true);

  /* ---------- Books only ---------- */
  var pages = ['/Event_Listing.html', '/edit-event.html?event=x#content/speakers', '/people.html', '/settings.html', '/create-event.html', '/custom_editor.html?event=x',
    '/marketing.html', '/activity-log.html', '/audience-registrations.html', '/dashboard.html', '/promo-mailer-studio.html', '/ai-report.html', '/preview/some-event',
    '/review.html', '/books.html/../settings.html'];
  var sent = [];
  for (var pg of pages) { r = await run(pg, 'bo'); sent.push(r.status === 302 && r.headers.Location === '/books.html' ? 'books' : pg + ' ' + (r.next ? 'next' : r.status + ' ' + r.headers.Location)); }
  check('Books only: every CMS page (and a preview) is a 302 to /books.html', sent.every(function (x) { return x === 'books'; }), sent);
  r = await run('/Event_Listing.html', 'bo2@gmail.com');
  check('…an invited Google account with Books only too', r.status === 302 && r.headers.Location === '/books.html', r);
  r = await run('/books.html', 'bo');
  check('…books.html goes through, with its access on req.user', r.next === true && r.req.user.access.role === 'books' && r.req.user.access.books === 'designer', r);
  r = await run('/books.html?x=1', 'bo2@gmail.com');
  check('…with a query too', r.next === true, r);
  var through = [];
  for (var ap of ['/api/books/me', '/api/books/list', '/api/books/book?id=x', '/api/books/asset/abc/thumb', '/api/access/me']) {
    var a1 = await run(ap, 'bo', { bearer: true }), a2 = await run(ap, 'bo');
    through.push(a1.next === true && a2.next === true ? 'next' : ap);
  }
  check('…the Books API and GET /api/access/me go through (Bearer or cookie)', through.every(function (x) { return x === 'next'; }), through);
  r = await run('/api/books/book', 'bo', { bearer: true, method: 'PUT' });
  check('…a save of a book goes through', r.next === true, r);
  var refused = [];
  for (var ev of [['GET', '/api/events'], ['GET', '/api/event?eventId=x'], ['PATCH', '/api/event'], ['GET', '/api/people/speakers'], ['GET', '/api/access'], ['POST', '/api/access/member'],
    ['POST', '/api/access/me'], ['POST', '/api/dash-bot'], ['GET', '/api/chat/history?eventId=x'], ['GET', '/api/promo/kit?eventId=x'], ['GET', '/api/event/registrations?eventId=x'],
    ['GET', '/api/settings/approvals'], ['GET', '/api/library/speakers'], ['GET', '/api/et/portals'], ['GET', '/api/me/working-portal'], ['GET', '/api/activity/all'], ['GET', '/api/books'],
    ['GET', '/api/booksx/me'], ['GET', '/api/books/../events'], ['GET', '/api/access/me/../../events']]) {
    r = await run(ev[1], 'bo', { bearer: true, method: ev[0] });
    var bb = {}; try { bb = JSON.parse(r.body); } catch (e) { /* not JSON */ }
    refused.push(r.status === 403 && bb.code === 'books-only' && bb.error === 'Your access is to Books only.' ? 'refused' : ev.join(' ') + ' ' + (r.next ? 'next' : r.status));
  }
  check('…every other /api/ route: 403 books-only, "Your access is to Books only."', refused.every(function (x) { return x === 'refused'; }), refused);
  r = await run('/x/clip.mp4', 'bo');
  check('…a file that is not a page and not public: 404, as for anyone', r.status === 404, r);
  var pub = [];
  for (var pp of ['/', '/index.html', '/auth.js', '/e/some-event', '/s/sometoken', '/speakers/asha-rao', '/sponsors/acme', '/api/public/site-data?eventId=x', '/api/register', '/img/x.png', '/books/app.js']) {
    r = await run(pp, 'bo');
    pub.push(r.next === true && !r.req.user ? 'public' : pp);
  }
  check('…the sign-in page, the app\'s scripts and the public paths: as for anyone (no sign-in read)', pub.every(function (x) { return x === 'public'; }), pub);
  r = await run('/Event_Listing.html', 'member');
  check('people with an events role are not sent to Books', r.next === true && r.req.user.access.role === 'editor', r);
  r = await run('/books.html', 'member');
  check('…and without Books, books.html sends them to their first product, as any product not given (1 Dec 2026)', r.status === 302 && r.headers.Location === '/Event_Listing.html#', r);
  r = await run('/books.html', 'sachitanand.rai@timesinternet.in');
  check('…an admin opens it', r.next === true, r.status);

  /* PRODUCTS (the owner, 1 Dec 2026): a page of a product not given goes to the person's first one; an /api/ call of
     one is 403 no-product in words; Books says it itself */
  var sent = [];
  for (var pg of [['/Event_Listing.html', 'sp', '/people.html?kind=speakers'], ['/edit-event.html?event=x#design', 'sp', '/people.html?kind=speakers'],
    ['/people.html?kind=sponsors', 'sp', '/people.html?kind=speakers'], ['/preview/x', 'sp', '/people.html?kind=speakers'], ['/settings.html', 'so', '/people.html?kind=sponsors'],
    ['/people.html', 'so', '/people.html?kind=sponsors']]) {
    r = await run(pg[0], pg[1]);
    sent.push(r.status === 302 && r.headers.Location === pg[2] + '#' ? 'sent' : pg.join(' ') + ' ' + (r.next ? 'next' : r.status + ' ' + (r.headers && r.headers.Location)));
  }
  check('products: a page of a product not given (Events, the other kind) is a 302 to their first product', sent.every(function (x) { return x === 'sent'; }), sent);
  var own = [];
  for (var pg2 of [['/people.html?kind=speakers', 'sp'], ['/people.html', 'sp'], ['/people.html?kind=sponsors', 'so'], ['/books.html', 'so'], ['/auth.js', 'sp'], ['/edit-event-core.js', 'sp']]) {
    r = await run(pg2[0], pg2[1]);
    own.push(r.next === true ? 'next' : pg2.join(' ') + ' ' + r.status);
  }
  check('…their own pages (Books for someone given it) and the scripts go through', own.every(function (x) { return x === 'next'; }), own);
  r = await run('/books.html', 'sp');
  check('…books.html without Books: to their first product (an empty fragment, so an old #… is not carried over)', r.status === 302 && r.headers.Location === '/people.html?kind=speakers#', r);
  r = await run('/api/books/me', 'sp', { bearer: true });
  check('…Books\' routes go on to Books, which refuses them in its own words', r.next === true, r.status);
  r = await run('/api/events', 'sp', { bearer: true });
  var pb = {}; try { pb = JSON.parse(r.body); } catch (e) { /* not JSON */ }
  check('…an events route: 403 no-product, in words', r.status === 403 && pb.code === 'no-product' && pb.error === 'Your access does not include Events. Ask an admin if you need it.', r);
  r = await run('/api/people/speakers', 'sp', { bearer: true });
  check('…their own product\'s route goes through', r.next === true, r.status);
  r = await run('/Event_Listing.html', 'member');
  check('…a company account not on the list keeps Events, Speakers and Sponsors', r.next === true && r.req.user.access.products.join() === 'events,speakers,sponsors', r.req && r.req.user && r.req.user.access);

  noDb = true; AC.forget();
  r = await run('/Event_Listing.html', 'member');
  check('no database at all: a company account still goes through (the rule before Access)', r.next === true && r.req.user.access.role === 'editor', r);
  r = await run('/Event_Listing.html', 'guest@gmail.com');
  check('…and nobody from outside', r.status === 302 && /denied=1/.test(r.headers.Location), r);
  noDb = false;

  process.stdout.write('access-gate: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
})().catch(function (e) { process.stderr.write('CRASH ' + (e && e.stack || e) + '\n'); process.exit(1); });
