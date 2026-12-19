/* ETB2B EventSphere — who may use it, as what, and where. The owner, 10 Nov 2026: "Create a access management
   section for this project where I can give access to other users", and their choices:

     WHO GETS IN   every @timesinternet.in Google account, at the default role (Editor on every portal, as before
                   this existed), and people invited with any other Google account; anyone — colleagues included —
                   can be given another role or blocked.
     ROLES         admin     everything, and managing access
                   approver  approves publishing, deletes events, takes sites offline (this replaces the approvers
                             list of config/approvals: an approver is an Approver or an Admin here)
                   editor    creates and edits events, sites and promotions, and sends them for approval
                   viewer    sees everything it may, changes nothing
                   books     Books only (the owner, 30 Nov 2026: "If I have given access for designer or editor only, the
                             after login screen should be book page directly; no need to showcase the event, speaker,
                             sponsors etc."): opens Books and nothing else — never an event, speaker, sponsor,
                             promotion, registration, setting or ETB2B AI of the events side. Rank 0, below Viewer, so
                             every events route (which needs Viewer or more) refuses it ("Your access is to Books
                             only."); only /api/books/ and GET /api/access/me need less (needFor 'books'). It always
                             has a Books role (Designer or Content editor: setMember refuses it without one); portals
                             and sections do not apply (stored and read as [], so nothing of them is ever theirs). The
                             gate (lib/access.js) sends its pages other than books.html to /books.html and refuses its
                             other /api/ calls; the sign-in page lands it on Books (auth.js landingFor).
     SCOPE         each person works in the ET portals chosen for them; an admin sees every portal
     SECTIONS      (the owner, 17 Nov 2026: "Add option to allocate functions of this platform like I want to share
                   below sections only with the developers") each person opens only the parts of the app chosen for
                   them — the event's own sections (Dashboard … Settings, the rail) and the main pages' functions
                   (Create Event, the speaker & sponsor library, the all-events Activity log, Settings) — all of them
                   unless an admin chooses otherwise; a "Developer" preset holds the owner's list. The server refuses
                   a request for a section someone does not have (sectionsFor), the pages hide it (auth.js).
     BOOKS         (the owner, 26 Nov 2026; docs/bookstudio/PLAN.md) the coffee table book editor has a role of its own,
                   set per person: 'designer' (everything) or 'content' (Content editor: everything except the
                   design), or none. Admins are always Designers; nobody else has Books unless an admin gives it
                   (a company account not on the list has none). lib/api-books.js checks it on every /api/books/
                   route, so those routes need only 'books' here (needFor, rank 0): a Viewer may be a Books Designer,
                   and someone with Books only (ROLES above) gets in there and nowhere else.
     PRODUCTS      (the owner, 1 Dec 2026: "In Access Management, categorised - Events, Sponsors, Speakers, Books as
                   individual products and Whatever product I have selected for a user in the backend that will be only
                   visible on their dashboard and not all") each person is given some of four products: Events (every
                   event, its sites, promotions and reports — the sections above live in it), Speakers and Sponsors (the
                   pages of every ETB2B portal, people.html) and Books (its own role, BOOKS above). Stored as `products`
                   (the first three; Books is the Books role); a member saved before products existed has Events, and
                   Speakers and Sponsors unless their sections left out the old 'Speaker & sponsor library'. A company
                   account not on the list has Events, Speakers and Sponsors, as before; an admin has all four. Someone
                   with Books alone is Books only (role 'books', ROLES above). The server refuses a request of a product
                   someone was not given (productFor: lib/http.js, and the gate in lib/access.js, which sends a page of
                   another product to the person's own first one, landingOf); the pages show only their products.
     FIRST ADMIN   sachitanand.rai@timesinternet.in

   The list lives in ACCESS_DOC (config/access):
     { defaultRole: 'editor' | 'viewer',
       members: { '<email>': { role: admin|approver|editor|viewer|books|blocked, portals: ['*'] | [slug…] ([] for books),
                               sections: ['*'] | [section id…] (SECTIONS; missing = all; [] for books),
                               products: ['*'] | ['events' | 'speakers' | 'sponsors'…] (PRODUCTS; missing = from the
                               sections, as said there; [] for books),
                               books: 'designer' | 'content' | '' (BOOKS; missing = none), name, addedBy, addedAt,
                               updatedBy, updatedAt } },
       updatedAt, updatedBy }
   and every change in its `log` subcollection: { at, by, action, email, before, after }.
   Until the first change is saved the document does not exist, and the list is read as its starting point: the first
   admin, the approvers config/approvals named (as Approvers), every company account an Editor. Nothing is written by
   reading — not by a server starting up, not by a test harness pointed at production.

   Reading is cached for CACHE_MS (and dropped at once by a change made through this server). A read that fails keeps
   the last list that was read; with none, it falls back to the rule before this existed (company accounts as Editors
   on every portal, nobody from outside), so an outage of the database never locks the team out nor lets anyone in.

     readConfig(fb)                     -> Promise<cfg>
     accessOf(cfg, decoded)             -> { email, role, portals, sections, products, books, member } | { denied: 'blocked' | 'outside' | 'signin' }
                                           (books: 'designer' for an admin, the member's own for others, '' for none;
                                           products: every product this person opens, Books included when they have a
                                           Books role; someone left with none is refused as 'blocked')
     productOk(access, id)              -> boolean: may this person open product id (PRODUCTS)
     productFor(method, path)           -> the product an /api/ request belongs to, or null (one's own access)
     productOfPage(path, query)         -> the product a page belongs to ('books' for books.html, the kind for
                                           people.html, 'events' for any other page of the app or a preview), or null
     productOfUrl(url)                  -> the same for an address (ETB2B AI's links)
     landingOf(access)                  -> the first page of this person's first product
     productSentence(id)                -> what a request refused for its product answers
     sectionOk(access, id)              -> boolean: may this person open section id (SECTIONS)
     sectionsFor(method, path)          -> [section id] any one of which a request needs, or null (no section)
     sectionSentence(id)                -> what a request refused for its section answers
     aiRoute(path)                      -> true for the assistant's own routes, which need section 'ai' as well
     sectionOfUrl(url), sectionOfRoute(route), sectionLabel(id) -> the section an address or a console route
                                           belongs to (null for none), and its name (auth.js has the same rules)
     can(access, need)                  -> boolean (need: books < viewer < editor < approver < admin)
     booksOnly(access)                  -> true for someone with Books only (role 'books')
     portalOk(access, portal)           -> boolean
     eventOk(access, eventData)         -> boolean (eventData: the event document, or null for one that does not exist)
     approverEmails(cfg)                -> [email] of Approvers and Admins
     approversWith(cfg, listed)         -> the same, from the starting point made of `listed` (config/approvals'
                                           raw `approvers`, read now) while nothing has been saved
     needFor(method, path)              -> 'books' | 'viewer' | 'editor' | 'admin': what a request needs (VIEWER_WRITES
                                           below; 'books' for /api/books/ and GET /api/access/me only)
     everywhereOnly(path)               -> true for the reports over every portal
     refusedSentence, outsideSentence, everywhereSentence -> what a refused request answers
     publicView(cfg, access)            -> what GET /api/access answers (all of it for an admin, one's own for others)
     setMember(fb, actor, input)        -> Promise<cfg>  (input: { email, role, portals, sections, products, books, name };
                                           sections, products or books left out (or null) keep what the person had;
                                           books '' is none; an admin is always 'designer', a blocked person ''; Books
                                           only needs 'designer' or 'content' (400 'books-needs-role') and keeps no
                                           portals or sections. products lists any of events, speakers, sponsors and
                                           books: Books ticked needs a Books role, Books left out is none; with Books
                                           alone the role is Books only; with nothing, 400 'no-products')
     BOOKS_ROLES                        -> [{ id, label }] the Books roles Settings › Access offers
     removeMember(fb, actor, email)     -> Promise<cfg>
     setDefaultRole(fb, actor, role)    -> Promise<cfg>
     readLog(fb, n)                     -> Promise<[entry]>
     deniedSentence(why)                -> the sentence a refused account is shown */
'use strict';

var ALLOWED_DOMAIN = String(process.env.ALLOWED_EMAIL_DOMAIN || 'timesinternet.in').toLowerCase();
var FIRST_ADMIN = 'sachitanand.rai@timesinternet.in';
var ROLES = ['admin', 'approver', 'editor', 'viewer', 'books'];
var RANK = { books: 0, viewer: 1, editor: 2, approver: 3, admin: 4 };
var DEFAULT_ROLES = ['editor', 'viewer'];
var ALL = '*';
var CACHE_MS = 15000;
var MAX_MEMBERS = 500;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var LABELS = { admin: 'Admin', approver: 'Approver', editor: 'Editor', viewer: 'Viewer', books: 'Books only', blocked: 'No access' };
/* what a refused request of someone with Books only answers, whatever it asked for */
var BOOKS_ONLY_SENTENCE = 'Your access is to Books only.';
/* The parts of the app an admin can give or withhold. 'event' ones are the event rail's items (sidebar.js
   RAIL_SECTIONS, same ids); 'main' ones are the main pages' functions. */
var SECTIONS = [
  { id: 'dashboard', label: 'Dashboard', group: 'event' },
  { id: 'content', label: 'Content', group: 'event' },
  { id: 'speakers', label: 'Speakers', group: 'event' },
  { id: 'agenda', label: 'Agenda', group: 'event' },
  { id: 'sponsors', label: 'Sponsors', group: 'event' },
  { id: 'design', label: 'Site editor', group: 'event' },
  { id: 'payment', label: 'Payment', group: 'event' },
  { id: 'marketing', label: 'Promotions', group: 'event' },
  { id: 'audience', label: 'Reporting', group: 'event' },
  { id: 'activity', label: 'Activity log', group: 'event' },
  { id: 'settings', label: 'Settings', group: 'event' },
  { id: 'create', label: 'Create Event', group: 'main' },
  { id: 'all-activity', label: 'Activity log (all events)', group: 'main' },
  { id: 'app-settings', label: 'Settings (access and approvals)', group: 'main' },
  /* the assistant itself (the owner, 17 Nov 2026: "I want to show AI bot on access based"): its button and panel on
     every page, the editor's "Edit with AI" and "Redesign with AI" (AI_ROUTES) */
  { id: 'ai', label: 'ETB2B AI', group: 'ai' }
];
var SECTION_IDS = SECTIONS.map(function (x) { return x.id; });
/* The products (PRODUCTS above), in the order the pages list them. 'books' is not stored with the others: it is the
   Books role (BOOKS). The speaker and sponsor pages were one section, 'library', before (17 Nov 2026): a member saved
   with sections that left it out has neither (productsOf). */
var PRODUCTS = [
  { id: 'events', label: 'Events', about: 'Every event in their portals: its site, content, promotions and reports. The sections below are the parts of it they open.' },
  { id: 'speakers', label: 'Speakers', about: 'The speaker pages of every ETB2B portal.' },
  { id: 'sponsors', label: 'Sponsors', about: 'The sponsor pages of every ETB2B portal.' },
  { id: 'books', label: 'Books', about: 'Books, the coffee table book editor.' }
];
var PRODUCT_IDS = PRODUCTS.map(function (x) { return x.id; });
var SCOPED = ['events', 'speakers', 'sponsors'];
var OLD_LIBRARY = 'library';
/* where each product starts (landingOf) */
var PRODUCT_HOME = { events: '/Event_Listing.html', speakers: '/people.html?kind=speakers', sponsors: '/people.html?kind=sponsors', books: '/books.html' };
function productLabel(id) { var x = PRODUCTS.filter(function (p) { return p.id === id; })[0]; return x ? x.label : id; }
/* the stored products (events, speakers, sponsors) as given: ['*'] for all three */
function cleanProducts(v) {
  var list = Array.isArray(v) ? v : [v];
  if (list.indexOf(ALL) !== -1) return [ALL];
  var out = SCOPED.filter(function (id) { return list.indexOf(id) !== -1; });
  return out.length === SCOPED.length ? [ALL] : out;
}
/* a member's stored products, from what is stored: an admin or a blocked person ['*'], Books only none; saved before
   products existed: Events, and Speakers and Sponsors unless the sections left out the old library */
function productsOf(role, m) {
  if (role === 'admin' || role === 'blocked') return [ALL];
  if (role === 'books') return [];
  if (m && Array.isArray(m.products)) return cleanProducts(m.products);
  var secs = m && m.sections;
  var lib = secs == null || !Array.isArray(secs) || secs.indexOf(ALL) !== -1 || secs.indexOf(OLD_LIBRARY) !== -1;
  return lib ? [ALL] : ['events'];
}
/* every product someone opens, in PRODUCTS order: the stored ones and Books when they have a Books role */
function productList(stored, books) {
  var all = (stored || []).indexOf(ALL) !== -1;
  return PRODUCT_IDS.filter(function (id) { return id === 'books' ? !!books : all || (stored || []).indexOf(id) !== -1; });
}
/* ready-made choices in Settings › Access (the owner's list for the developers, 17 Nov 2026) */
var PRESETS = [
  { id: 'developer', label: 'Developer', sections: ['dashboard', 'content', 'speakers', 'agenda', 'sponsors', 'design', 'activity', 'settings'] }
];
/* Books (BOOKS above): the roles an admin can give; '' is none */
var BOOKS_NEEDS_ROLE = 'Choose Designer or Content editor for someone with Books only.';
var BOOKS_PICK_ROLE = 'Choose Designer or Content editor for their Books role.';
var BOOKS_ROLES = [{ id: 'designer', label: 'Designer' }, { id: 'content', label: 'Content editor' }];
var BOOKS_IDS = BOOKS_ROLES.map(function (x) { return x.id; });
/* the Books role a member has, from their access role and what is stored: an admin is always a Designer, a blocked
   person never has Books, anything that is not one of BOOKS_ROLES is none */
function booksOf(role, stored) {
  if (role === 'admin') return 'designer';
  if (role === 'blocked') return '';
  return BOOKS_IDS.indexOf(stored) !== -1 ? stored : '';
}
function sectionLabel(id) { var x = SECTIONS.filter(function (s) { return s.id === id; })[0]; return x ? x.label : id; }
function cleanSections(v) {
  if (v == null) return [ALL];
  var list = Array.isArray(v) ? v : [v];
  if (list.indexOf(ALL) !== -1) return [ALL];
  var out = [];
  SECTION_IDS.forEach(function (id) { if (list.indexOf(id) !== -1) out.push(id); });
  return out.length === SECTION_IDS.length ? [ALL] : out;
}

function docPath() { return String(process.env.ACCESS_CONFIG_DOC || 'config/access'); }
function docRef(fb) { var p = docPath().split('/'); return fb.db.collection(p[0]).doc(p[1]); }
function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function cleanEmail(v) { var e = String(v || '').trim().toLowerCase(); return EMAIL_RE.test(e) && e.length <= 200 ? e : ''; }
function isCompany(email) { return String(email || '').slice(-(ALLOWED_DOMAIN.length + 1)) === '@' + ALLOWED_DOMAIN; }
function isPortal(slug) { try { return require('./et-events').isPortal(slug); } catch (e) { return false; } }
function cleanPortals(v) {
  var list = Array.isArray(v) ? v : [v];
  if (list.indexOf(ALL) !== -1) return [ALL];
  var out = [];
  list.forEach(function (p) { p = String(p || '').trim().toLowerCase(); if (isPortal(p) && out.indexOf(p) === -1) out.push(p); });
  return out;
}

/* the list as stored, made safe to read: unknown roles dropped, portals checked, addresses lower case */
function normalise(raw) {
  raw = isObj(raw) ? raw : {};
  var members = {};
  Object.keys(isObj(raw.members) ? raw.members : {}).slice(0, MAX_MEMBERS).forEach(function (k) {
    var e = cleanEmail(k), m = raw.members[k];
    if (!e || !isObj(m)) return;
    var role = ROLES.indexOf(m.role) !== -1 || m.role === 'blocked' ? m.role : '';
    if (!role) return;
    /* Books only: no portals and no sections at all, whatever is stored */
    var none = role === 'books';
    var portals = role === 'admin' || role === 'blocked' ? [ALL] : none ? [] : cleanPortals(m.portals);
    var sections = role === 'admin' || role === 'blocked' ? [ALL] : none ? [] : cleanSections(m.sections);
    members[e] = { role: role, portals: none ? [] : portals.length ? portals : [ALL], sections: none ? [] : sections.length ? sections : [ALL],
      products: productsOf(role, m), books: booksOf(role, m.books), name: String(m.name || '').slice(0, 120),
      addedBy: String(m.addedBy || ''), addedAt: m.addedAt || null, updatedBy: String(m.updatedBy || ''), updatedAt: m.updatedAt || null };
  });
  return { defaultRole: DEFAULT_ROLES.indexOf(raw.defaultRole) !== -1 ? raw.defaultRole : 'editor', members: members,
    updatedAt: raw.updatedAt || null, updatedBy: String(raw.updatedBy || ''), stored: raw.stored === true };
}
/* the starting point while nothing has been saved: the first admin, the approvers config/approvals named */
function startingPoint(approvers) {
  var members = {};
  (Array.isArray(approvers) ? approvers : []).forEach(function (a) {
    var e = cleanEmail(a);
    if (e && e !== FIRST_ADMIN) members[e] = { role: 'approver', portals: [ALL], name: '', addedBy: 'config/approvals', addedAt: null };
  });
  members[FIRST_ADMIN] = { role: 'admin', portals: [ALL], name: '', addedBy: 'the owner\'s choice', addedAt: null };
  return normalise({ defaultRole: 'editor', members: members });
}

/* kept per database handle (fb.db): a test's fake database never sees another's list */
var cache = { db: null, cfg: null, at: 0, good: null };
function forget() { cache.cfg = null; cache.at = 0; }
function readConfig(fb, opts) {
  var now = Date.now();
  if (cache.db !== fb.db) cache = { db: fb.db, cfg: null, at: 0, good: null };
  if (!(opts && opts.fresh) && cache.cfg && now - cache.at < CACHE_MS) return Promise.resolve(cache.cfg);
  return docRef(fb).get().then(function (snap) {
    if (snap.exists) return Object.assign(normalise(snap.data()), { stored: true });
    return fb.db.collection('config').doc('approvals').get().then(function (a) {
      return startingPoint(a.exists ? (a.data() || {}).approvers : []);
    }, function () { return startingPoint([]); });
  }).then(function (cfg) {
    if (cache.db === fb.db) { cache.cfg = cfg; cache.at = Date.now(); cache.good = cfg; }
    return cfg;
  }, function (err) {
    console.error('access: the access list could not be read — ' + (err && err.message) + (cache.good ? '; the last one read is used' : '; company accounts are Editors meanwhile'));
    return cache.good || Object.assign(startingPoint([]), { fallback: true });
  });
}

/* a Google sign-in with a verified address */
function signedIn(decoded) {
  return !!decoded && typeof decoded.email === 'string' && decoded.email_verified === true &&
    !!decoded.firebase && decoded.firebase.sign_in_provider === 'google.com';
}
function accessOf(cfg, decoded) {
  if (!signedIn(decoded)) return { denied: 'signin' };
  var email = decoded.email.toLowerCase(), m = cfg && cfg.members ? cfg.members[email] : null;
  if (m) {
    if (m.role === 'blocked') return { denied: 'blocked' };
    var books = booksOf(m.role, m.books);
    if (m.role === 'books') return { email: email, role: 'books', portals: [], sections: [], products: productList([], books), books: books, member: true };
    var products = productList(m.role === 'admin' ? [ALL] : (m.products || productsOf(m.role, m)), books);
    /* nobody is let in to open nothing (the API never saves that: setMember refuses it) */
    if (!products.length) return { denied: 'blocked' };
    return { email: email, role: m.role, portals: m.role === 'admin' ? [ALL] : m.portals,
      sections: m.role === 'admin' ? [ALL] : (m.sections || [ALL]), products: products, books: books, member: true };
  }
  /* a company account not on the list: the default role, Events, Speakers and Sponsors, and no Books (the owner:
     nobody has Books by default) */
  if (isCompany(email)) return { email: email, role: (cfg && cfg.defaultRole) || 'editor', portals: [ALL], sections: [ALL], products: SCOPED.slice(), books: '', member: false };
  return { denied: 'outside' };
}
/* an unknown role can do nothing, and an unknown need is never met (Books only's rank is 0, so `|| 0` must not be used) */
function rankOf(role) { return Object.prototype.hasOwnProperty.call(RANK, role) ? RANK[role] : -1; }
function can(access, need) {
  if (!access || access.denied) return false;
  var want = Object.prototype.hasOwnProperty.call(RANK, need) ? RANK[need] : 99;
  return rankOf(access.role) >= want;
}
function booksOnly(access) { return !!access && !access.denied && access.role === 'books'; }
function everywhere(access) { return !!access && (access.role === 'admin' || (access.portals || []).indexOf(ALL) !== -1); }
function portalOk(access, portal) { return everywhere(access) || (!!portal && (access.portals || []).indexOf(portal) !== -1); }
/* An event this person may open: any, for someone on every portal; else one in their portals — or one still being
   made (no createdAt yet, or no event at all: Create Event's steps write before the event exists), or one without a
   portal that they made themselves. */
function eventOk(access, ev) {
  /* Books only (or anything below Viewer) opens no event at all */
  if (!can(access, 'viewer')) return false;
  if (everywhere(access)) return true;
  if (!ev || !ev.createdAt) return true;
  if (ev.portal) return portalOk(access, ev.portal);
  return String(ev.createdBy || '').toLowerCase() === String(access.email || '');
}
function sectionOk(access, id) {
  if (!access || access.denied || access.role === 'books') return false;
  if (access.role === 'admin') return true;
  /* the sections are Events' parts: someone without Events opens none of them */
  if (Array.isArray(access.products) && access.products.indexOf('events') === -1) return false;
  var list = access.sections || [ALL];
  return list.indexOf(ALL) !== -1 || list.indexOf(id) !== -1;
}
/* may this person open a product (an access from before products: Events, Speakers and Sponsors, Books by its role) */
function productOk(access, id) {
  if (!access || access.denied) return false;
  if (access.role === 'admin') return true;
  if (id === 'books') return !!access.books;
  if (access.role === 'books') return false;
  return Array.isArray(access.products) ? access.products.indexOf(id) !== -1 : SCOPED.indexOf(id) !== -1;
}
/* the product an /api/ request belongs to: Books' routes, the speaker or the sponsor pages', none for one's own
   access (Settings › Access answers each person their own; its changes need an admin, who has every product), and
   Events for every other route of the app */
function productFor(method, path) {
  path = String(path || '').split('?')[0];
  if (path.indexOf('/api/') !== 0) return null;
  if (path === '/api/access' || path.indexOf('/api/access/') === 0) return null;
  if (path.indexOf('/api/books/') === 0 || path === '/api/books') return 'books';
  if (path === '/api/people/speakers' || path.indexOf('/api/people/speakers/') === 0) return 'speakers';
  if (path === '/api/people/sponsors' || path.indexOf('/api/people/sponsors/') === 0) return 'sponsors';
  return 'events';
}
/* the product a page of the app belongs to: Books, the speaker or sponsor pages (people.html, speakers unless
   ?kind=sponsors), and Events for any other page of the app's own (a top-level .html other than the sign-in page) or
   a preview; null for anything else (a script, a picture, a published site's file) */
function productOfPage(path, query) {
  path = String(path || '');
  if (path.indexOf('/preview/') === 0) return 'events';
  var m = /^\/([^\/]+\.html)$/.exec(path);
  if (!m || m[1] === 'index.html') return null;
  if (m[1] === 'books.html') return 'books';
  if (m[1] === 'people.html') return /(?:^|[?&])kind=sponsors(?:&|$)/.test(String(query || '')) ? 'sponsors' : 'speakers';
  return 'events';
}
function productOfUrl(url) {
  var m = /^(?:[a-z]+:\/\/[^\/]+)?(\/?[^?#]*)(\?[^#]*)?/i.exec(String(url || ''));
  if (!m) return null;
  var path = m[1].charAt(0) === '/' ? m[1] : '/' + m[1];
  return productOfPage(path, (m[2] || '').slice(1));
}
/* the first page of this person's first product (every access let in has one) */
function landingOf(access) {
  var first = PRODUCT_IDS.filter(function (id) { return productOk(access, id); })[0];
  return PRODUCT_HOME[first || 'events'];
}
function productSentence(id) {
  return 'Your access does not include ' + productLabel(id) + '. Ask an admin if you need it.';
}
/* ---------- which section a request belongs to ----------
   A request that changes something belongs to the section whose screen makes it; a few reads carry what only that
   section shows (registrants, promotion audiences, the event's history, the all-events log). Routes several
   sections use (the event's own record, uploads, share links, the site's records, previews) belong to none, so
   every section that needs them keeps working. A list means any one of them will do. */
var WRITE_SECTIONS = {
  '/api/event/speakers': ['speakers'], '/api/event/speaker-groups': ['speakers'], '/api/event/speaker-photos/find': ['speakers'],
  '/api/event/sessions': ['agenda'], '/api/event/agenda-groups': ['agenda'],
  '/api/event/partners': ['sponsors'], '/api/event/partner-tiers': ['sponsors'],
  '/api/event/gallery': ['content'], '/api/event/faqs': ['content'], '/api/event/contacts': ['content'],
  '/api/event/lists': ['content'],
  '/api/event/site': ['design'], '/api/event/theme': ['design'], '/api/event/section-edges': ['design'],
  '/api/event/phone-banner': ['design'], '/api/event/embed-code': ['design'], '/api/event/live-view': ['design'], '/api/chat-edit': ['design'],
  '/api/chat/turn': ['design'], '/api/chat/doc-pictures': ['design'], '/api/redesign-section': ['design'],
  '/api/suggest-design': ['design'], '/api/section-gallery': ['design'], '/api/section-gallery/use': ['design'],
  '/api/event/logo-unit': ['design', 'content'], '/api/event/logo-unit-dark': ['design', 'content'],
  '/api/event/hero-video': ['design', 'content'], '/api/event/hero-video/upload': ['design', 'content'],
  '/api/event/hero-video/check': ['design', 'content'],
  '/api/event/site/repair': ['design', 'dashboard'],
  '/api/event/site/file': ['design'],
  /* an imported design brought in again, and the page from before it put back (lib/api-import.js) */
  '/api/import-lovable/reimport': ['design'], '/api/import-lovable/put-back': ['design'],
  /* a site's languages (lib/api-lang.js; the routes exist only while SITE_LANGUAGES is on): the Site editor's own.
     Deciding a language's approval belongs to no section, as deciding the site's does not */
  '/api/event/site/language': ['design'], '/api/event/site/language/translate': ['design'],
  '/api/event/site/language/remove': ['design'], '/api/event/site/language/request': ['design'],
  '/api/event/forms': ['settings', 'design'], '/api/event/forms/default': ['settings', 'design'], '/api/event/forms/order': ['settings', 'design'],
  '/api/event/seo': ['settings'], '/api/event/seo/write': ['settings'], '/api/event/unpublish': ['settings'],
  '/api/event/promo-templates': ['marketing'], '/api/event/promo-audiences': ['marketing'], '/api/event/leads/bulk': ['marketing'],
  '/api/event/registrations': ['audience'], '/api/event/registrations/status': ['audience'], '/api/event/registrations/export': ['audience'],
  '/api/extract-brief': ['create'], '/api/ingest-source': ['create'], '/api/plan-structure': ['create'],
  '/api/generate-content': ['create'], '/api/generate/cancel': ['create'], '/api/brief-photos': ['create'],
  '/api/me/create-draft': ['create'], '/api/me/create-draft/file': ['create'], '/api/import-lovable': ['create'], '/api/import-design': ['create'],
  '/api/event/clone': ['create'], '/api/event/ai-hero': ['create'],
  /* the event's Speakers and Sponsors read the ETB2B library (edit-event.html) */
  '/api/library/build': ['speakers', 'sponsors'],
  '/api/settings/approvals': ['app-settings']
};
var READ_SECTIONS = {
  '/api/event/registrations': ['audience'], '/api/event/registrations/export': ['audience'],
  '/api/event/registrations/file': ['audience'],   // a file attached to a response (lib/form-files.js)
  '/api/insights': ['audience', 'dashboard'], '/api/event/dashboard-stats': ['dashboard'],
  '/api/event/promo-templates': ['marketing'], '/api/event/promo-audiences': ['marketing'],
  '/api/event/history': ['activity'], '/api/event/seo': ['settings'], '/api/event/seo/previous': ['settings'],
  '/api/activity/all': ['all-activity']
};
function sectionsFor(method, path) {
  method = String(method || 'GET').toUpperCase(); path = String(path || '').split('?')[0];
  var read = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  /* two promotion routes other sections read: the editor's picture copies (promo/image) and Content › Basics'
     details for posts and mailers (promo/details) */
  if (read && path === '/api/promo/image') return ['marketing', 'design'];
  if (read && path === '/api/promo/details') return ['marketing', 'content'];
  if (path.indexOf('/api/promo/') === 0) return ['marketing'];
  if (read) return READ_SECTIONS[path] || null;
  /* POST /api/event makes a new event (Create Event); PATCH and DELETE on it are shared */
  if (path === '/api/event') return method === 'POST' ? ['create'] : null;
  /* the speaker and sponsor pages are products of their own (productFor), not a section */
  if (path.indexOf('/api/people/') === 0) return null;
  return WRITE_SECTIONS[path] || null;
}
/* the section an address belongs to, as the pages see it (auth.js sectionOfUrl, the same rules): a page that is one
   section, or a view of the event console by its route; null for one that is no section's (the console's own
   address, a preview, a live site, the events list) */
var PAGE_SECTION = {
  'custom_editor.html': 'design', 'marketing.html': 'marketing', 'promo-mailer-studio.html': 'marketing',
  'promo-social-studio.html': 'marketing', 'mailer-performance.html': 'marketing',
  'audience-registrations.html': 'audience', 'create-event.html': 'create',
  'activity-log.html': 'all-activity', 'settings.html': 'app-settings'
};
function sectionOfRoute(route) {
  var parts = String(route || '').replace(/^#/, '').split('/'), sec = parts[0], tab = parts[1] || '';
  if (sec === 'content') return { speakers: 'speakers', agenda: 'agenda', sponsors: 'sponsors' }[tab] || 'content';
  if (sec === 'audience') return tab === 'insights' ? 'dashboard' : (tab === 'payments' ? 'payment' : 'audience');
  if (sec === 'settings') return tab === 'history' ? 'activity' : 'settings';
  return { dashboard: 1, design: 1, marketing: 1, activity: 1, payment: 1 }[sec] ? sec : null;
}
function sectionOfUrl(url) {
  var m = /^(?:[a-z]+:\/\/[^\/]+)?\/?([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/i.exec(String(url || ''));
  if (!m) return null;
  var page = m[1].replace(/^.*\//, '');
  if (page === 'edit-event.html') return m[2] ? sectionOfRoute(m[2]) : null;
  return PAGE_SECTION[page] || null;
}
/* the assistant's own routes: they need ETB2B AI as well as whatever section they belong to (the editor's chat and
   its reworks also need the Site editor) */
var AI_ROUTES = {
  '/api/dash-bot': 1, '/api/dash-bot/turn': 1, '/api/dash-bot/history': 1, '/api/chat-edit': 1, '/api/chat/turn': 1,
  '/api/chat/history': 1, '/api/chat/doc-pictures': 1, '/api/ai-habits': 1, '/api/ai-habits/shortcuts': 1,
  '/api/event/live-view': 1, '/api/redesign-section': 1,
  /* "Translate what changed" is ETB2B AI's work (adding a language without it is by hand: api-lang.js handleAdd) */
  '/api/event/site/language/translate': 1
};
function aiRoute(path) { return !!AI_ROUTES[String(path || '').split('?')[0]]; }
function sectionSentence(ids) {
  ids = Array.isArray(ids) ? ids : [ids];
  return 'Your access does not include ' + ids.map(sectionLabel).join(' or ') + '. Ask an admin if you need it.';
}
function approverEmails(cfg) {
  var m = (cfg && cfg.members) || {};
  return Object.keys(m).filter(function (e) { return m[e].role === 'approver' || m[e].role === 'admin'; }).sort();
}
/* The approvers now: the stored list's Approvers and Admins — or, while nothing has been saved, the starting point
   made from config/approvals' `approvers` as they are now (`listed`, that document's raw value). */
function approversWith(cfg, listed) {
  return approverEmails(cfg && cfg.stored ? cfg : startingPoint(listed));
}
function deniedSentence(why) {
  if (why === 'blocked') return 'This account no longer has access to ETB2B EventSphere. Ask an admin if you need it back.';
  if (why === 'outside') return 'This Google account has not been given access to ETB2B EventSphere. Ask an admin to invite you, or sign in with your @' + ALLOWED_DOMAIN + ' account.';
  return 'Sign in with a Google account to use ETB2B EventSphere.';
}

/* ---------- what a request needs ----------
   A request that reads (GET, HEAD) needs Viewer; one that changes something needs Editor — except these, which
   store nothing anyone else sees (ETB2B AI on the dashboard keeps the person's own chat, and their own shortcuts;
   the working portal is the person's own; the mailer and post renders only draw what is saved) — and the access
   list's own changes
   need Admin. Who approves, deletes and takes sites offline is checked where that happens (the approvers are
   the Approvers and Admins here, lib/api.js approvalsConfig). */
var VIEWER_WRITES = {
  'POST /api/dash-bot': 1, 'POST /api/dash-bot/turn': 1, 'POST /api/ai-habits/shortcuts': 1, 'PUT /api/me/working-portal': 1,
  'POST /api/promo/mailer/doc': 1, 'POST /api/promo/mailer/render': 1, 'POST /api/promo/mailer/download': 1,
  'POST /api/promo/mailer/previews': 1, 'POST /api/promo/social/html': 1
};
/* reports over every event and portal: for people who work on every portal */
var EVERYWHERE_ONLY = {
  '/api/events/portal-evidence': 1, '/api/events/portal-backfill': 1, '/api/ai-report': 1, '/api/ai-report/resolve': 1
};
function needFor(method, path) {
  method = String(method || 'GET').toUpperCase(); path = String(path || '').split('?')[0];
  var read = method === 'GET' || method === 'HEAD';
  /* one's own access (auth.js asks it on every page): anyone let in, Books only included */
  if (path === '/api/access/me' && read) return 'books';
  if (path.indexOf('/api/access') === 0) return read ? 'viewer' : 'admin';
  /* Books has a role of its own (BOOKS), which lib/api-books.js checks on every route and refuses without: the
     events role does not decide it, so a Viewer given Books may still save a book, and someone with Books only
     (rank 0) gets in here and nowhere else */
  if (path.indexOf('/api/books/') === 0) return 'books';
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return 'viewer';
  return VIEWER_WRITES[method + ' ' + path] ? 'viewer' : 'editor';
}
function everywhereOnly(path) { return !!EVERYWHERE_ONLY[String(path || '').split('?')[0]]; }
function portalNames(access) {
  var names = require('./et-events').PORTALS || {};
  return (access.portals || []).map(function (p) { return names[p] || p; }).join(', ');
}
/* the sentence a refused request answers with */
function refusedSentence(access, need) {
  if (booksOnly(access)) return BOOKS_ONLY_SENTENCE;
  if (need === 'admin') return 'Only an admin can change who has access. Ask an admin.';
  if (access && access.role === 'viewer') return 'You have view-only access (Viewer), so this can\'t be changed from your account. Ask an admin if you need Editor access.';
  return 'Your access (' + (LABELS[access && access.role] || 'none') + ') does not include this. Ask an admin.';
}
function outsideSentence(access, portal) {
  var names = require('./et-events').PORTALS || {};
  return 'This event is in ' + (names[portal] || 'a portal') + ', which is not one of your portals (' + portalNames(access) + '). Ask an admin if you need it.';
}
function everywhereSentence() { return 'This covers every portal, so it is for people who work on all portals. Ask an admin if you need it.'; }

function publicView(cfg, access) {
  var only = booksOnly(access);
  var you = access && !access.denied ? { email: access.email, role: access.role, label: LABELS[access.role], portals: only ? [] : access.portals,
    sections: access.role === 'admin' ? [ALL] : only ? [] : (access.sections || [ALL]), books: booksOf(access.role, access.books),
    products: PRODUCT_IDS.filter(function (id) { return productOk(access, id); }), member: !!access.member } : null;
  var roles = ROLES.concat('blocked').map(function (r) { return { id: r, label: LABELS[r] }; });
  var admins0 = Object.keys(cfg.members).filter(function (e) { return cfg.members[e].role === 'admin'; }).sort();
  /* Books only: their own access, the Books roles' names and who to ask — nothing of the events side's settings */
  if (only) return { you: you, roles: roles, canManage: false, products: PRODUCTS, booksRoles: BOOKS_ROLES, domain: ALLOWED_DOMAIN, admins: admins0 };
  var out = { you: you, roles: roles, canManage: can(access, 'admin'), defaultRole: cfg.defaultRole,
    sections: SECTIONS, presets: PRESETS, products: PRODUCTS, booksRoles: BOOKS_ROLES,
    domain: ALLOWED_DOMAIN, stored: !!cfg.stored,
    /* who to ask */
    admins: admins0 };
  if (out.canManage) {
    out.members = Object.keys(cfg.members).sort(function (a, b) {
      var ra = rankOf(cfg.members[a].role), rb = rankOf(cfg.members[b].role);
      return ra === rb ? (a < b ? -1 : 1) : rb - ra;
    }).map(function (e) {
      var m = cfg.members[e];
      /* products: every product they open, Books included (the stored list holds the other three) */
      return Object.assign({ email: e, label: LABELS[m.role], company: isCompany(e) }, m,
        { products: m.role === 'blocked' ? [] : productList(m.role === 'admin' ? [ALL] : (m.products || productsOf(m.role, m)), booksOf(m.role, m.books)) });
    });
  }
  return out;
}

/* ---------- changes, by an admin ---------- */
function httpErr(status, message, code) { var e = new Error(message); e.status = status; e.code = code; return e; }
function admins(members) { return Object.keys(members).filter(function (e) { return members[e].role === 'admin'; }); }
/* one change, in a transaction: the list as it stands (or its starting point), the change, the checks, the log */
function change(fb, actor, describe) {
  actor = cleanEmail(actor);
  var ref = docRef(fb), now = new Date().toISOString(), entry = null;
  return fb.db.runTransaction(function (tx) {
    return tx.get(ref).then(function (snap) {
      var startP = snap.exists ? Promise.resolve(normalise(snap.data())) : readConfig(fb, { fresh: true });
      return startP.then(function (cfg) {
        /* never a change on top of the stand-in used while the list cannot be read */
        if (cfg.fallback) throw httpErr(503, 'The access list could not be read just now, so nothing was changed. Please try again.', 'unavailable');
        var who = accessOf(cfg, { email: actor, email_verified: true, firebase: { sign_in_provider: 'google.com' } });
        if (!can(who, 'admin')) throw httpErr(403, 'Only an admin can change who has access.', 'not-admin');
        var next = JSON.parse(JSON.stringify({ defaultRole: cfg.defaultRole, members: cfg.members }));
        entry = describe(next, cfg, now, actor);
        if (!entry) return null;
        if (!admins(next.members).length) throw httpErr(400, 'Someone has to stay an admin: make another person an admin first.', 'last-admin');
        if (Object.keys(next.members).length > MAX_MEMBERS) throw httpErr(400, 'The access list is full (' + MAX_MEMBERS + ' people).', 'too-many');
        tx.set(ref, { defaultRole: next.defaultRole, members: next.members, updatedAt: now, updatedBy: actor, stored: true });
        tx.set(ref.collection('log').doc(), Object.assign({ at: now, by: actor }, entry));
        return null;
      });
    });
  }).then(function () {
    forget();
    if (entry) console.log('access: ' + actor + ' — ' + entry.action + ' ' + (entry.email || '') + ' ' + JSON.stringify(entry.before) + ' -> ' + JSON.stringify(entry.after));
    return readConfig(fb, { fresh: true });
  });
}
function setMember(fb, actor, input) {
  input = isObj(input) ? input : {};
  var email = cleanEmail(input.email);
  if (!email) return Promise.reject(httpErr(400, 'Give a full e-mail address, like name@company.com.', 'bad-email'));
  var role = ROLES.indexOf(input.role) !== -1 || input.role === 'blocked' ? input.role : '';
  if (!role) return Promise.reject(httpErr(400, 'Choose a role: Admin, Approver, Editor, Viewer, Books only or No access.', 'bad-role'));
  var wide = role === 'admin' || role === 'blocked';
  /* products (PRODUCTS): left out (or null) keeps what the person had; else any of events, speakers, sponsors and
     books. An admin has them all and a blocked person none, whatever is sent. */
  var givenProducts = input.products == null ? null : (Array.isArray(input.products) ? input.products : [input.products]).map(String);
  if (givenProducts && givenProducts.some(function (id) { return id !== ALL && PRODUCT_IDS.indexOf(id) === -1; })) {
    return Promise.reject(httpErr(400, 'Choose products from Events, Speakers, Sponsors and Books.', 'bad-products'));
  }
  var wantsBooks = givenProducts && !wide && role !== 'books' ? givenProducts.indexOf('books') !== -1 || givenProducts.indexOf(ALL) !== -1 : null;
  var scopedGiven = wantsBooks !== null ? cleanProducts(givenProducts.filter(function (id) { return id !== 'books'; })) : null;
  /* Books ticked alone is Books only; nothing ticked at all is refused */
  if (scopedGiven && !scopedGiven.length) {
    if (!wantsBooks) return Promise.reject(httpErr(400, 'Choose at least one product for them: Events, Speakers, Sponsors or Books.', 'no-products'));
    role = 'books';
  }
  /* Books only keeps no portals and no sections: whatever is sent for them is not used */
  var none = role === 'books';
  var portals = wide ? [ALL] : none ? [] : cleanPortals(input.portals);
  if (!none && !portals.length) return Promise.reject(httpErr(400, 'Choose the portals this person works in, or All portals.', 'no-portals'));
  var given = none ? [] : input.sections === undefined ? null : (wide ? [ALL] : cleanSections(input.sections));
  if (!none && given && !given.length) return Promise.reject(httpErr(400, 'Choose the sections this person can open, or All sections.', 'no-sections'));
  /* books: left out (or null) keeps what the person had; '' is none; anything else must be one of BOOKS_ROLES; Books
     not ticked among the products is none */
  var givenBooks = input.books == null ? null : input.books;
  if (givenBooks !== null && givenBooks !== '' && BOOKS_IDS.indexOf(givenBooks) === -1) {
    return Promise.reject(httpErr(400, 'Choose a Books role: Designer, Content editor, or none.', 'bad-books'));
  }
  if (wantsBooks === false) givenBooks = '';
  if (none && givenBooks === '') return Promise.reject(httpErr(400, BOOKS_NEEDS_ROLE, 'books-needs-role'));
  if (wantsBooks && givenBooks === '') return Promise.reject(httpErr(400, BOOKS_PICK_ROLE, 'books-needs-role'));
  return change(fb, actor, function (next, cfg, now, by) {
    var before = next.members[email] || null;
    if (email === by && role !== 'admin') throw httpErr(400, 'You can\'t take away your own admin access. Ask another admin.', 'self');
    /* sections left out keep what the person had — none from Books only, which keeps none: then all of them */
    var kept = before && before.role !== 'books' && Array.isArray(before.sections) && before.sections.length ? before.sections : null;
    var sections = wide ? [ALL] : none ? [] : (given || kept || [ALL]);
    var books = booksOf(role, givenBooks !== null ? givenBooks : (before && before.books) || '');
    /* Books only, or Books ticked, without a Books role: refused (books left out and none kept) */
    if (none && !books) throw httpErr(400, BOOKS_NEEDS_ROLE, 'books-needs-role');
    if (wantsBooks && !books) throw httpErr(400, BOOKS_PICK_ROLE, 'books-needs-role');
    /* the other three products: as ticked, else as they were (from Books only or No access: all three, as a new member) */
    var keptProducts = before && before.role !== 'books' && before.role !== 'blocked' ? (before.products || productsOf(before.role, before)) : null;
    var products = wide ? [ALL] : none ? [] : (scopedGiven || keptProducts || [ALL]);
    var m = { role: role, portals: portals, sections: sections, products: products, books: books,
      name: String(input.name != null ? input.name : (before && before.name) || '').trim().slice(0, 120),
      addedBy: before ? before.addedBy : by, addedAt: before ? before.addedAt : now, updatedBy: by, updatedAt: now };
    var beforeProducts = before ? before.products || productsOf(before.role, before) : null;
    if (before && before.role === m.role && JSON.stringify(before.portals) === JSON.stringify(m.portals) &&
      JSON.stringify(before.sections || [ALL]) === JSON.stringify(m.sections) && JSON.stringify(beforeProducts) === JSON.stringify(m.products) &&
      (before.books || '') === m.books && before.name === m.name) return null;
    next.members[email] = m;
    return { action: before ? 'changed' : 'added', email: email,
      before: before ? { role: before.role, portals: before.portals, sections: before.sections || [ALL], products: beforeProducts, books: before.books || '' } : null,
      after: { role: m.role, portals: m.portals, sections: m.sections, products: m.products, books: m.books } };
  });
}
function removeMember(fb, actor, email) {
  email = cleanEmail(email);
  if (!email) return Promise.reject(httpErr(400, 'Give a full e-mail address.', 'bad-email'));
  return change(fb, actor, function (next, cfg, now, by) {
    var before = next.members[email];
    if (!before) return null;
    if (email === by) throw httpErr(400, 'You can\'t remove yourself. Ask another admin.', 'self');
    delete next.members[email];
    return { action: 'removed', email: email, before: { role: before.role, portals: before.portals, products: before.products || productsOf(before.role, before), books: before.books || '' },
      after: isCompany(email) ? { role: next.defaultRole, portals: [ALL], books: '', note: 'company default' } : null };
  });
}
function setDefaultRole(fb, actor, role) {
  if (DEFAULT_ROLES.indexOf(role) === -1) return Promise.reject(httpErr(400, 'Company accounts can be Editors or Viewers by default.', 'bad-role'));
  return change(fb, actor, function (next) {
    if (next.defaultRole === role) return null;
    var before = next.defaultRole;
    next.defaultRole = role;
    return { action: 'default', email: '', before: { role: before }, after: { role: role } };
  });
}
function readLog(fb, n) {
  return docRef(fb).collection('log').orderBy('at', 'desc').limit(n || 20).get().then(function (snap) {
    return snap.docs.map(function (d) { var v = d.data() || {}; return { at: v.at || null, by: v.by || '', action: v.action || '', email: v.email || '', before: v.before || null, after: v.after || null }; });
  }, function () { return []; });
}

module.exports = {
  ALLOWED_DOMAIN: ALLOWED_DOMAIN, FIRST_ADMIN: FIRST_ADMIN, ROLES: ROLES, RANK: RANK, LABELS: LABELS, ALL: ALL, CACHE_MS: CACHE_MS,
  readConfig: readConfig, forget: forget, signedIn: signedIn, accessOf: accessOf, can: can, portalOk: portalOk, eventOk: eventOk, everywhere: everywhere,
  approverEmails: approverEmails, approversWith: approversWith, publicView: publicView, deniedSentence: deniedSentence, isCompany: isCompany,
  needFor: needFor, everywhereOnly: everywhereOnly, refusedSentence: refusedSentence, outsideSentence: outsideSentence,
  booksOnly: booksOnly, BOOKS_ONLY_SENTENCE: BOOKS_ONLY_SENTENCE, BOOKS_NEEDS_ROLE: BOOKS_NEEDS_ROLE,
  everywhereSentence: everywhereSentence, portalNames: portalNames,
  SECTIONS: SECTIONS, SECTION_IDS: SECTION_IDS, PRESETS: PRESETS, sectionOk: sectionOk, sectionsFor: sectionsFor, sectionSentence: sectionSentence,
  sectionLabel: sectionLabel, sectionOfUrl: sectionOfUrl, sectionOfRoute: sectionOfRoute, aiRoute: aiRoute,
  setMember: setMember, removeMember: removeMember, setDefaultRole: setDefaultRole, readLog: readLog,
  BOOKS_ROLES: BOOKS_ROLES, booksOf: booksOf,
  PRODUCTS: PRODUCTS, PRODUCT_IDS: PRODUCT_IDS, productOk: productOk, productFor: productFor, productOfPage: productOfPage,
  productOfUrl: productOfUrl, landingOf: landingOf, productSentence: productSentence, productLabel: productLabel,
  _test: { normalise: normalise, startingPoint: startingPoint, cleanPortals: cleanPortals, cleanSections: cleanSections, docPath: docPath,
    cleanProducts: cleanProducts, productsOf: productsOf }
};
