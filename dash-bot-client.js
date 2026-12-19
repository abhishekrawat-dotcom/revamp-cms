/* dash-bot-client.js — ETB2B AI's "dash brain": the events side of the one assistant, on every page.

   The assistant's shell (etb2b-assistant.js, window.RevampAssistant) mounts the shared chat kit (etb2b-chat.js)
   bottom-right on every page a team member uses and hands this brain the messages it answers: on the events
   dashboard all of them, inside an event every one about that event's numbers, its other pages and promotions (and
   anything about other events, a new event or portals, which it turns away there: owner decision 10), and in the
   site editor those the editor's own ETB2B AI does not take. Each message goes
   to POST /api/dash-bot with where the person is (place: { page, eventId, tab }), what the dashboard's list is
   showing (on the dashboard only), the attachments' thumbnails and words, and does what the answer says at once.
   That is ETB2B AI's "do it, then undo": there is no Apply or Discard step, and everything it changes can be put back.
     filter     (the dashboard only) the list changes (window.RvListing.apply); the panel folds to a one-line peek
                so the list is in view; Undo puts the list back exactly as it was. Another portal's events are
                looked at "for now": the portal the person works in is not moved
     portal     ("switch to ETAuto") on the dashboard its own portal switcher moves (RvListing.setPortal); on any
                other page the person's working portal (RevampPortals.setWorking), so the dashboard and Create
                Event open on it; Undo switches back
     navigate   "Opening … · Stay here" for 1.2 s, then the page opens (through the page's own guard for unsaved
                work, RevampAssistant.leave); Stay here cancels, and Back undoes. Pictures attached inside an
                event go on to its site editor with the words (open.carry), unsent
     create     the details go to Create Event (localStorage, under an id the server made), with the logo and
                brief file attached for its own boxes (IndexedDB), then as navigate
     choose     one button per event; a click runs that event's own action, with no second AI call
     refuse     the fixed sentence, and a link to the manual control where one exists
     undo       ("undo that") the newest list or portal change ETB2B AI made in this tab is put back. In the site
                editor the shell sends a bare "undo that" here, with no AI call, when this brain's change is the
                newest one in the panel (changedAt, undoLocal): "switch to ETAuto", then "undo that", switches back
     handoff    (the site editor only) the message is about the page itself: the shell passes it to the editor's
                own ETB2B AI, once
     records    (inside an event) the speakers or sponsors the person's message or attached document names are added
                to this event's Speakers or Sponsors, under the headings the source uses (made when the event has no
                such heading yet), through the console's own record routes (RevampCore.createSub), in the source's
                order; anyone already on the event is left out, and said. The console's tab is drawn again
                (rv:records-changed). Undo takes off exactly what was added, and a heading it made that is empty
                again; the ids are kept in sessionStorage, so Undo still works after a reload
   There is no action here that deletes, cancels, publishes, approves, sends or pays: those stay manual, and
   nothing in this file could do them.

   LOCKED TO THE EVENT (owner decision 10, 8 Nov 2026): on a page of one event the server keeps every answer on that
   event, and this brain checks again before it does anything (inScope): a page of another event, an all-events
   page, a new event, a filter, a portal switch, a choice or a list naming another event is never opened or shown,
   and the panel says plainly that ETB2B AI works on this event here, with the dashboard one click away.

   Every page it opens is checked again against NAV_OK, one whitelist, right before it is opened. Every name and
   number it shows came from the server; from the page it reads only what the dashboard's list is showing
   (RvListing) and the portal the person works in. The history is the shell's to load: the person's own dashboard
   conversation on pages with no event (GET /api/dash-bot/history, replayed here), the event's own inside an event
   (one conversation with the editor's turns, which the shell reads and hands this brain its own turns of).

   Browser storage (all optional: with storage blocked the bot still answers, Undo lasts until the tab closes)
     sessionStorage  rv.dashBot.undo.<turnId>        the list before a filter (….list for "Show these in the list"),
                                                     or the records a "records" answer added; the newest 15, so Undo
                                                     still works after a reload
     localStorage    revamp.createEvent.prefill.v1.<prefillId>   the Create Event hand-off, read once over there
     (the shell keeps "Back reopens the panel", the files for Create Event and the pictures for the editor)

   ES5 on purpose (var, function, promises): every page serves it as it is, with no build step. */
(function (root) {
  'use strict';

  var doc = root.document;

  /* The only pages ETB2B AI may open, the same list the server builds its links from (functions/lib/dash-bot.js
     urlFor). Anything else, however it got into an answer, is not opened. The events dashboard is how a page locked
     to one event is left (owner decision 10). */
  var NAV_OK = /^\/(?:edit-event\.html\?event=[a-z0-9-]+(?:#(?:content|settings)\/[a-z-]+|#dashboard|#activity|#design\/editor)?|marketing\.html\?event=[a-z0-9-]+&tab=(?:posts|site-posts|mailers)(?:&template=[a-z]+\.[a-z-]+)?(?:&post=[a-z-]+)?(?:&mailer=mailer\.[a-z-]+)?|audience-registrations\.html\?event=[a-z0-9-]+|preview\/[a-z0-9-]+\?draft=1|e\/[a-z0-9-]+|activity-log\.html(?:\?event=[a-z0-9-]+)?|mailer-performance\.html|create-event\.html\?new=1(?:&prefill=[A-Za-z0-9]{10,40})?|Event_Listing\.html)$/;

  /* long enough to read "Opening …" and press Stay here, short enough not to feel like waiting */
  var NAV_DELAY_MS = 1200;
  /* after Stay here, a click on the card's link waits at most this long for its "opened after all" report */
  var LATER_WAIT_MS = 1500;
  /* a page opened with files for it waits at most this long for them to be kept (IndexedDB is usually instant) */
  var FILES_WAIT_MS = 3000;
  var STILL_WORKING_MS = 8000;
  /* the server gives up on the model after 55 s; past this the answer is not coming */
  var GIVE_UP_MS = 90000;
  var MAX_MESSAGE = 4000;
  var KEEP_UNDO = 15;
  var TURN_ID = /^[A-Za-z0-9]{10,40}$/;
  var EVENT_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
  var UNDO_PREFIX = 'rv.dashBot.undo.';
  var DASHBOARD_URL = '/Event_Listing.html';
  /* the stored label of the server's one line for anything beyond the event a page is locked to (lib/dash-bot.js
     scopedRefusal, kept by actionForStore as "Refused: " + what): read back from the history, it gets its Open the
     dashboard again, as the live answer had */
  var SCOPED_REFUSAL_LABEL = 'Refused: other-event';
  var PREFILL_PREFIX = 'revamp.createEvent.prefill.v1.';

  /* Every sentence this brain says on its own. The product is ETB2B EventSphere (owner decision 6) and the
     assistant ETB2B AI; no sentence here names the product's old names. */
  var TEXT = {
    welcome: 'I can start a new event, open any event’s pages, answer questions from your events’ real numbers, and set up promotions. New here? Ask me how anything works, for example “How do I add speakers?”.',
    /* inside an event ETB2B AI works on that event only (owner decision 10): no new event from here */
    welcomeEvent: 'I work on this event only: I can answer questions from its real numbers, open its pages, add its speakers and sponsors from a brochure or your message, and set up its promotions. Other events and new ones are on the events dashboard. Ask me how anything works, too.',
    /* under a how-to answer (NU-007): the whole Getting started guide, the dashboard's Help window */
    openGuide: 'Open Getting started',
    openGuideNewTab: 'Open Getting started (new tab)',
    footNote: 'ETB2B AI opens pages, filters this list, switches its portal and starts drafts. It never deletes, cancels, publishes or approves anything.',
    footNoteElsewhere: 'ETB2B AI opens pages, answers from your events’ real numbers and starts drafts. It never deletes, cancels, publishes or approves anything.',
    footNoteEvent: 'ETB2B AI works on this event only. It never deletes, cancels, publishes or approves anything.',
    /* an answer this page would not act on: about another event than the one the page is locked to */
    otherEvent: 'That was about another event, so I didn’t do it. I work on this event only here: use the events dashboard for other events.',
    openDashboard: 'Open the dashboard',
    tooLong: 'Keep the message under 4,000 characters. For a longer brief, ask me to start a new event from a brief, then paste it on Create Event.',
    tooLongEvent: 'Keep the message under 4,000 characters.',
    session: 'Your session has ended. Sign in again.',
    offline: 'You’re offline. Check your connection and try again.',
    unreachable: 'Could not reach ETB2B AI. Check your connection and try again.',
    slow: 'ETB2B AI is taking too long to answer. Try again.',
    rate: 'That is a lot of messages in a short time. Please wait a few minutes and try again.',
    daily: 'You have used today’s ETB2B AI allowance. It resets at midnight (India time).',
    stillWorking: 'Still working. This can take up to a minute.',
    checking: 'Checking your events…',
    notKept: 'This message wasn’t saved to your history.',
    notShown: 'ETB2B AI answered, but this page could not show the answer. Reload the page to see it in your history.',
    olderUndo: 'This puts the list back as it was before that message, including later changes. Undo?',
    undone: 'Done, the list is back as it was.',
    recordsUndone: 'Done, what ETB2B AI added is taken off this event again.',
    recordsNotAllUndone: 'Some of them could not be taken off. Reload the page and press Undo again, or remove them on the tab.',
    recordsMissing: 'Speakers and sponsors can’t be added from this page. Open the event’s console and ask again.',
    recordsBad: 'ETB2B AI gave a list it could not use. Try again.',
    recordsCheck: 'Taken from the document as ETB2B AI read it: check each name and title on the tab.',
    recordsNoPhotos: 'Photos and logos aren’t taken from documents: add them on each one.',
    portalUndone: 'Done, you are back in the portal you worked in before.',
    nothingToUndo: 'There’s nothing here I can undo. Pages I opened can be left with your browser’s Back button, and a new event I started can be cleared with Undo on the Create Event page.',
    couldNot: 'That could not be done here. ',
    notUndone: 'That could not be undone here. Reload the page to see the whole list.',
    listMissing: 'The events list isn’t ready on this page. Reload it and ask again.',
    listElsewhere: 'The events list is on the events dashboard: ask me there to change it.',
    portalMissing: 'The portal could not be switched from this page. Use the portal switcher on the events dashboard.',
    portalOpens: ': the dashboard and Create Event will open on it.',
    newTab: 'Opened in a new tab.',
    cantTell: 'I couldn’t tell whether that is about this page. Name the part of the page, for example “the hero”.',
    stoppedReplay: 'Stopped — nothing was done.',
    /* a create answer whose own sentence the server could not keep (older turns; the server now sends this itself) */
    creating: 'Starting Create Event with your details.',
    failedBefore: 'That could not be done at the time.',
    filesGo: '{list} {verb} into Create Event’s own {boxes}. Nothing is generated or created until you say so there.',
    logoGoes: 'Your logo “{name}”',
    briefGoes: 'your brief “{name}”',
    briefTextGoes: 'The words of “{name}” are your brief there.',
    picsGo: 'Your {count} goes with you to the site editor, waiting in ETB2B AI’s tray with your words, unsent.',
    picsGoMany: 'Your {count} go with you to the site editor, waiting in ETB2B AI’s tray with your words, unsent.'
  };

  /* the four things ETB2B AI does here; a chip fills the box (the kit selects the first "…") and never sends */
  var SUGGESTIONS = [
    /* the newcomer's question first (NU-007): answered with Getting started's own steps */
    { label: 'How do I create and publish an event?', text: 'How do I create and publish an event?' },
    { label: 'Create an IP event called … on … in …', text: 'Create an IP event called … on … in …' },
    { label: 'Show drafts from last week', text: 'Show drafts from last week' },
    { label: 'Which events go live this month?', text: 'Which events go live this month?' },
    { label: 'Make a save-the-date post and an announcement mailer for …', text: 'Make a save-the-date post and an announcement mailer for …' }
  ];
  var SUGGESTIONS_EVENT = [
    { label: 'How many registrations does this event have?', text: 'How many registrations does this event have?' },
    { label: 'Open this event’s speakers', text: 'Open this event’s speakers' },
    { label: 'Make a save-the-date post for this event', text: 'Make a save-the-date post for this event' },
    { label: 'Open this event’s registrations', text: 'Open this event’s registrations' },
    { label: 'How do I publish this site?', text: 'How do I publish this site?' }
  ];
  /* small chips under the box once the conversation has a turn: they fill it, never send (UX-095) */
  var QUICK = [
    { label: 'Which events go live this month?', text: 'Which events go live this month?' },
    { label: 'Create an IP event called …', text: 'Create an IP event called … on … in …' },
    { label: 'How do I …?', text: 'How do I …?' }
  ];
  var QUICK_EVENT = [
    { label: 'Registrations so far', text: 'How many registrations does this event have?' },
    { label: 'A save-the-date post', text: 'Make a save-the-date post for this event' }
  ];

  var STATUS_WORDS = { draft: 'Draft', upcoming: 'Upcoming', active: 'Active', completed: 'Completed', cancelled: 'Cancelled' };
  var SERVER_SORTS = { start: 1, registrations: 1, visitors: 1 };
  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  /* what a Create Event field is called when the server left it out because the person never typed it */
  var FIELD_WORDS = {
    name: 'the event name', client: 'the client', venue: 'the venue', city: 'the city',
    date: 'the date', start: 'the dates', end: 'the dates', dates: 'the dates', month: 'the month', quarter: 'the quarter', year: 'the year',
    currentUrl: 'this edition’s link', previousUrl: 'the previous edition’s link', portal: 'the portal', category: 'the kind of event',
    heroSubject: 'what the hero picture should show'
  };

  var chat = null;
  var inFlight = null;
  var stopNow = null;        // ends the message being answered, while there is one (the busy strip's Stop)
  var pending = null;        // the page about to open, while its Stay here is offered
  var changes = [];          // ETB2B AI's list and portal changes in this tab, oldest first (by when they were made)
  var turnEvents = {};       // turnId -> the event whose conversation holds it (a report then says so)
  var signingIn = false;

  function now() { return new Date().getTime(); }
  function str(v) { return v == null ? '' : String(v); }
  function isFn(f) { return typeof f === 'function'; }
  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function labelOf(v, fallback) { var s = str(v).replace(/\s+/g, ' ').trim(); return s ? s.slice(0, 160) : fallback; }
  function fill(s, o) { return str(s).replace(/\{([a-z]+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(o, k) ? str(o[k]) : m; }); }
  function joinWords(list) {
    if (list.length < 2) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }
  /* the one assistant around this brain, and where the person is */
  function shell() { var A = root.RevampAssistant; return A && typeof A === 'object' ? A : null; }
  function placeNow() {
    var A = shell(), p = null;
    try { p = A && isFn(A.place) ? A.place() : null; } catch (e) { p = null; }
    p = p && typeof p === 'object' ? p : {};
    return { page: str(p.page) || 'dashboard', eventId: EVENT_ID.test(str(p.eventId)) ? str(p.eventId) : '', tab: str(p.tab) };
  }
  function listing() { var L = root.RvListing; return L && isFn(L.snapshot) ? L : null; }

  /* ---------- browser storage: every access may throw (private windows, blocked site data) ---------- */
  function store(kind) { try { return root[kind] || null; } catch (e) { return null; } }
  function getItem(kind, key) { var s = store(kind); if (!s) return null; try { return s.getItem(key); } catch (e) { return null; } }
  function setItem(kind, key, value) { var s = store(kind); if (!s) return false; try { s.setItem(key, value); return true; } catch (e) { return false; } }
  function removeItem(kind, key) { var s = store(kind); if (!s) return; try { s.removeItem(key); } catch (e) { /* nothing to remove */ } }
  function keysWith(kind, prefix) {
    var s = store(kind), out = [];
    if (!s) return out;
    try {
      for (var i = 0; i < s.length; i++) { var k = s.key(i); if (k && k.indexOf(prefix) === 0) out.push(k); }
    } catch (e) { /* storage went away */ }
    return out;
  }

  /* ---------- the server ---------- */
  /* keepalive: the request outlives this page, for a report sent just as the person leaves it */
  function api(url, method, body, keepalive) {
    var auth = root.RevampAuth;
    if (!auth || typeof auth.authedFetch !== 'function') return Promise.reject({ status: 401 });
    var opts = { method: method, headers: { 'Accept': 'application/json' } };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    if (keepalive) opts.keepalive = true;
    return auth.authedFetch(url, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { /* not JSON: an error page from in front of the API */ }
        return { ok: !!res.ok, status: res.status, body: data };
      });
    });
  }

  /* the window's size, "1440x900", for a QA note about this turn (functions/lib/ai-learn.js): what was on screen;
     '' when the browser does not say */
  function screenNow() {
    var w = 0, h = 0;
    try { w = Math.round(root.innerWidth || 0); h = Math.round(root.innerHeight || 0); } catch (e) { return ''; }
    return w > 0 && h > 0 ? w + 'x' + h : '';
  }
  /* How a turn ended, for the person's history and ETB2B AI's memory: undone, failed, stopped, or done with a
     choice. A turn kept in an event's conversation is reported there (eventId). Resolves once the server has
     answered (or could not be reached), never rejects. */
  function report(turnId, status, note, keepalive) {
    if (!turnId || !TURN_ID.test(turnId)) return Promise.resolve(false);
    var body = { turnId: turnId, status: status };
    if (note) body.note = str(note).slice(0, 300);
    if (turnEvents[turnId]) body.eventId = turnEvents[turnId];
    var size = screenNow();
    if (size) body.screen = size;
    return api('/api/dash-bot/turn', 'POST', body, keepalive).then(function () { return true; },
      function () { return false; /* the history line is a nicety; the page already did it */ });
  }
  /* Which conversation kept a turn, as the server's answer says (scope 'event' with its eventId, or 'global'): on
     an event's page whose event the server could not use (deleted, say), the turn is in the person's own
     conversation and is reported there. An answer from a server from before it said so is taken to be in the
     page's event's conversation. */
  function keepScope(turnId, body, here) {
    var id = here.eventId;
    if (body && body.scope === 'global') id = '';
    else if (body && body.scope === 'event' && EVENT_ID.test(str(body.eventId))) id = str(body.eventId);
    if (id) turnEvents[turnId] = id; else delete turnEvents[turnId];
  }

  function signInSoon() {
    if (signingIn) return;
    signingIn = true;
    setTimeout(function () {
      var auth = root.RevampAuth;
      if (auth && typeof auth.redirectToSignIn === 'function') auth.redirectToSignIn();
    }, 2000);
  }
  /* What the kit shows in the error bubble. retryable false leaves its Try again out, where trying again at
     once cannot help (the day's allowance is used up, the message is too long, the session has ended). */
  function problem(text, retryable) {
    var e = new Error(text);
    if (retryable === false) e.retryable = false;
    return e;
  }
  /* one table of error sentences for both brains: the shell's (etb2b-assistant.js errorFor) */
  function shellError(r) {
    var A = shell();
    if (!A || !isFn(A.errorFor)) return null;
    try { return A.errorFor(r, placeNow()); } catch (e) { return null; }
  }
  function answerError(r) {
    var e = shellError(r) || problem(r.status === 401 ? TEXT.session : 'ETB2B AI could not answer (error ' + r.status + '). Try again.', r.status === 401 ? false : undefined);
    if (r.status === 401) signInSoon();
    return e;
  }
  function networkError(err) {
    if (err && err.dashBotSlow) return problem(TEXT.slow);
    var e = shellError({ network: err });
    if (!e) e = err && (err.status === 401 || err.code === 'revamp/signed-out') ? problem(TEXT.session, false)
      : problem(root.navigator && root.navigator.onLine === false ? TEXT.offline : TEXT.unreachable);
    if (err && (err.status === 401 || err.code === 'revamp/signed-out')) signInSoon();
    return e;
  }

  /* the busy strip, with its Stop while a message is being answered (the kit unlocks the box itself) */
  function busy(on, text, o) {
    if (!chat || typeof chat.setBusy !== 'function') return;
    try { if (o) chat.setBusy(on, text, o); else chat.setBusy(on, text); } catch (e) { /* the strip is cosmetic */ }
  }

  /* the portal the person works in ('' for All portals), for "events in my portal" off the dashboard */
  function workingPortal() {
    var P = root.RevampPortals, w = null;
    try { w = P && isFn(P.cachedWorking) ? P.cachedWorking() : null; } catch (e) { w = null; }
    return typeof w === 'string' && w !== 'all' && /^[a-z0-9]{1,40}$/.test(w) ? w : '';
  }
  /* what the person is looking at, so "these" and "here" mean something. It is only context: the server takes
     no fact from it. Off the dashboard there is no list, only the portal the person works in. */
  function viewNow() {
    var L = listing();
    if (!L) return { working: workingPortal() };
    var s = null;
    try { s = L.snapshot(); } catch (e) { s = null; }
    s = s && typeof s === 'object' ? s : {};
    var sort = s.sort && SERVER_SORTS[s.sort.field] ? { field: s.sort.field, dir: s.sort.dir === 'desc' ? 'desc' : 'asc' } : null;
    return {
      tab: str(s.tab) || 'active',
      specialView: s.specialView || null,
      search: str(s.search).slice(0, 80),
      /* the portal scope the list shows now (a slug, 'none' or '' for every portal), and the portal the person
         works in ('' = All portals). An older page's snapshot has no working portal: its list portal was it. */
      portal: typeof s.portal === 'string' ? s.portal : '',
      working: typeof s.working === 'string' ? (s.working === 'all' ? '' : s.working) : (typeof s.portal === 'string' ? s.portal : ''),
      types: s.filters && Array.isArray(s.filters.types) ? s.filters.types.slice(0, 10) : [],
      mine: s.mine === true,
      created: s.created || null,
      starts: s.starts || null,
      sort: sort,
      shown: typeof s.shown === 'number' ? s.shown : 0
    };
  }

  /* ---------- one message ---------- */
  /* o: { attachments: the chips' records, handedFrom: 'edit' when the editor's ETB2B AI passed it on }.
     Resolves with { kind, turnId } once drawn, { handoff: true } when the editor should answer, or { kind:
     'stopped' } at once when the person pressed Stop: the answer that still arrives is then neither drawn nor
     acted on, and its turn is reported stopped. */
  function send(text, o) {
    o = o || {};
    var message = str(text).trim();
    if (!message) return Promise.resolve();
    if (inFlight) return inFlight;                       // one request at a time (the kit locks its box too)
    /* inside an event no new event is started from here (owner decision 10): the sentence offers none */
    if (message.length > MAX_MESSAGE) return Promise.reject(problem(placeNow().eventId ? TEXT.tooLongEvent : TEXT.tooLong, false));
    stopPending();                                       // typing again means staying here
    var here = placeNow();
    var recs = isArr(o.attachments) ? o.attachments.filter(function (r) { return r && typeof r === 'object'; }) : [];
    var handedFrom = o.handedFrom === 'edit' ? 'edit' : '';
    var body = { message: message, view: viewNow(), place: here };
    var size = screenNow();
    if (size) body.screen = size;
    var A = shell();
    var wired = recs.length && A && isFn(A.wireAttachments) ? A.wireAttachments(recs) : [];
    if (wired.length) body.attachments = wired;
    if (handedFrom) body.handedFrom = handedFrom;
    /* sent by one click (a suggestion or a step of a shortcut, etb2b-ai-habits.js): the server may answer a request
       it knows as "open this page of this event" without asking the model (functions/lib/dash-bot.js knownRequest) */
    if (o.quick === true && !recs.length && !handedFrom && here && here.eventId) body.quick = true;

    var finished = false, stopped = false, resolveOuter = null, rejectOuter = null;
    var stopOpt = { onStop: function () { if (stopNow) stopNow(); } };
    var words = handedFrom ? TEXT.checking : undefined;
    busy(true, words, stopOpt);
    var slowTimer = setTimeout(function () { busy(true, TEXT.stillWorking, stopOpt); }, STILL_WORKING_MS);
    var giveUp = null;
    function settle() { finished = true; clearTimeout(slowTimer); clearTimeout(giveUp); inFlight = null; stopNow = null; busy(false); }
    var outer = new Promise(function (resolve, reject) { resolveOuter = resolve; rejectOuter = reject; });
    stopNow = function () {
      if (finished) return;
      stopped = true;
      settle();
      resolveOuter({ kind: 'stopped' });
    };
    var request = new Promise(function (resolve, reject) {
      giveUp = setTimeout(function () { reject({ dashBotSlow: true }); }, GIVE_UP_MS);
      api('/api/dash-bot', 'POST', body).then(resolve, reject);
    });
    request.then(function (r) {
      if (stopped) {
        /* the person stopped waiting: nothing is drawn or done, and the history says so */
        var late = r && r.body && typeof r.body === 'object' ? r.body : {};
        if (r && r.ok && !late.notKept && TURN_ID.test(str(late.turnId))) {
          keepScope(str(late.turnId), late, here);
          report(str(late.turnId), 'stopped');
        }
        return;
      }
      if (finished) return;
      settle();
      if (!r.ok || !r.body || typeof r.body !== 'object' || r.body.error) { rejectOuter(answerError(r)); return; }
      if (r.body.kind === 'handoff' && !handedFrom) { resolveOuter({ handoff: true, kind: 'handoff' }); return; }
      /* a message handed here is answered here, whatever the model said: draw() says it plainly, once */
      /* notes: what the server says of the answer ("not-found": an event it could not find), so the shell can tell an
         answer that did what was asked from one that could not (etb2b-ai-habits.js offers "Save as shortcut" only then) */
      var result = { kind: r.body.kind === 'handoff' ? 'reply' : str(r.body.kind), turnId: str(r.body.turnId),
        notes: Array.isArray(r.body.notes) ? r.body.notes.filter(function (n) { return typeof n === 'string'; }).slice(0, 20) : [] };
      try { draw(r.body, { recs: recs, place: here, message: message, handedFrom: handedFrom }); } catch (e) {
        /* the server answered (and kept the turn): say so rather than put the question back as if it had not */
        if (root.console && root.console.warn) root.console.warn('[ETB2B AI] could not show an answer: ' + (e && e.message));
        try { chat.ai(TEXT.notShown, { error: true }); } catch (e2) { /* nothing more to try */ }
      }
      resolveOuter(result);
    }, function (err) {
      if (stopped || finished) return;
      settle();
      rejectOuter(networkError(err));
    });
    inFlight = outer;
    return outer;
  }

  function hasFigures(parts, list) {
    for (var i = 0; i < parts.length; i++) if (parts[i] && parts[i].t === 'value') return true;
    if (!list || typeof list !== 'object') return false;
    if (typeof list.count === 'number') return true;
    var items = Array.isArray(list.items) ? list.items : [];
    for (var j = 0; j < items.length; j++) if (items[j] && (items[j].registrations != null || items[j].visitors != null)) return true;
    return false;
  }
  /* "as of 12:05 IST" goes only on an answer that holds figures, so a number is never read as newer than it is */
  function bubbleOpts(parts, list, asOf, at) {
    var o = {};
    if (at) o.at = at;
    if (asOf && hasFigures(parts, list)) o.asOf = asOf;
    return o;
  }
  function partsText(parts) {
    return parts.map(function (p) { return p && typeof p.v === 'string' ? p.v : (p && p.name ? str(p.name) : ''); }).join(' ');
  }

  /* ---------- locked to the event (owner decision 10) ---------- */
  /* The event a page address ETB2B AI may open is about ('' for a page of every event, or the dashboard). */
  var URL_EVENT = /^\/(?:edit-event\.html\?event=|marketing\.html\?event=|audience-registrations\.html\?event=|activity-log\.html\?event=|preview\/|e\/)([a-z0-9][a-z0-9-]{0,79})(?:[?#&]|$)/;
  function urlEvent(url) { var m = URL_EVENT.exec(str(url)); return m ? m[1] : ''; }
  /* On a page of one event, whether an address stays on it: one of that event's own pages, or the dashboard (to
     leave). Off an event every address on the whitelist does. */
  function urlInScope(url, here) {
    if (!here.eventId) return true;
    return str(url) === DASHBOARD_URL || urlEvent(url) === here.eventId;
  }
  /* Whether this page may carry out an action. Inside an event: only a page of that event (or the dashboard), a
     refusal whose link stays there, and Undo; never a new event, a filter or a portal switch. The server already
     refuses all of these; this is the second lock, so a stale or tampered answer still changes nothing elsewhere. */
  function inScope(action, here) {
    if (!here.eventId || !action || typeof action !== 'object') return true;
    if (action.eventId != null && str(action.eventId) !== here.eventId) return false;
    if (action.type === 'navigate') return urlInScope(action.url, here);
    if (action.type === 'refuse') {
      var p = action.pointer && typeof action.pointer === 'object' ? action.pointer : {};
      return p.href == null || urlInScope(p.href, here);
    }
    /* speakers or sponsors are added only to the event this page is of (eventId was checked above) */
    if (action.type === 'records') return str(action.eventId) === here.eventId;
    /* a how-to answer is Getting started's own steps: no event's data, so it is shown on any page (NU-007) */
    if (action.type === 'help') return true;
    return action.type === 'undo';
  }
  /* an answer's own parts, its list and its choices, inside an event: none may link to another event */
  function partsInScope(parts, here) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p && typeof p === 'object' && p.href != null && !urlInScope(p.href, here)) return false;
    }
    return true;
  }
  function listInScope(list, here) {
    var items = list && Array.isArray(list.items) ? list.items : [];
    if (here.eventId && list) return false;              // a list of events is never shown inside an event
    for (var i = 0; i < items.length; i++) if (items[i] && !urlInScope(items[i].href, here)) return false;
    return true;
  }
  /* what the panel says instead of an action it would not carry out: the same plain line, with the dashboard one
     click away, and the turn reported as not done */
  function refuseOther(ctx, bubble) {
    bubble.note(TEXT.otherEvent);
    bubble.link(DASHBOARD_URL, TEXT.openDashboard);
    report(ctx.turnId, 'failed', 'about another event');
    return false;
  }

  function draw(body, extra) {
    extra = extra || {};
    var here = extra.place || placeNow();
    var ctx = {
      turnId: !body.notKept && TURN_ID.test(str(body.turnId)) ? str(body.turnId) : '',
      notes: Array.isArray(body.notes) ? body.notes : [],
      shown: '',
      recs: isArr(extra.recs) ? extra.recs : [],
      place: here,
      message: str(extra.message)
    };
    /* a turn is reported to the conversation that kept it: inside an event, usually that event's */
    if (ctx.turnId) keepScope(ctx.turnId, body, here);
    if (body.kind === 'handoff') {
      /* handed here by the editor and handed back: never a second hop */
      var bh = chat.ai(TEXT.cantTell, {});
      if (body.notKept) bh.note(TEXT.notKept);
      return;
    }
    var action = body.action && typeof body.action === 'object' ? body.action : null;
    if (body.kind === 'undo' || (action && action.type === 'undo')) {
      var undid = undoNewest();
      var b0 = chat.ai(undid ? (undid === 'portal' ? TEXT.portalUndone : undid === 'records' ? TEXT.recordsUndone : TEXT.undone) : TEXT.nothingToUndo, {});
      if (body.notKept) b0.note(TEXT.notKept);
      return;
    }
    var parts = Array.isArray(body.parts) ? body.parts : [];
    var list = body.list && typeof body.list === 'object' ? body.list : null;
    /* inside an event, an answer about another one is neither shown nor carried out (the server never sends one) */
    var choicesNow = body.kind === 'choose' && Array.isArray(body.choices) ? body.choices : [];
    if (here.eventId && (!inScope(action, here) || !partsInScope(parts, here) || !listInScope(list, here) ||
        choicesNow.some(function (c) { return !c || typeof c !== 'object' || !inScope(c.action, here) || (c.eventId != null && str(c.eventId) !== here.eventId); }))) {
      var bo = chat.ai(TEXT.otherEvent, {});
      if (body.notKept) bo.note(TEXT.notKept);
      bo.link(DASHBOARD_URL, TEXT.openDashboard);
      report(ctx.turnId, 'failed', 'about another event');
      return;
    }
    ctx.shown = partsText(parts);
    var startsCreate = body.kind === 'create' && !!action;
    /* a how-to answer's one text is drawn with its structure (a bold title, a numbered list): see drawHelp */
    var isHelp = !!action && action.type === 'help';
    var bubble = chat.ai(isHelp ? helpText(parts) : parts.length ? parts : (list ? 'Here is what I found.' : (startsCreate ? TEXT.creating : '')), bubbleOpts(parts, list, body.asOf));
    if (body.notKept) bubble.note(TEXT.notKept);
    if (list) drawList(bubble, list, ctx);
    if (body.kind === 'choose' && Array.isArray(body.choices) && body.choices.length) { drawChoices(bubble, body.choices, ctx); return; }
    if (action) runAction(action, bubble, ctx, ctx.shown);
  }

  /* the whole action vocabulary of the dash brain */
  function runAction(action, bubble, ctx, shownText) {
    if (!action || typeof action !== 'object') return false;
    if (!inScope(action, ctx.place || placeNow())) return refuseOther(ctx, bubble);
    if (action.type === 'filter') return runFilter(action, bubble, ctx);
    if (action.type === 'portal') return runPortal(action, bubble, ctx);
    if (action.type === 'navigate') return runNavigate(action, bubble, ctx);
    if (action.type === 'create') return runCreate(action, bubble, ctx);
    if (action.type === 'records') return runRecords(action, bubble, ctx);
    if (action.type === 'refuse') { drawRefusal(action, bubble, shownText || ''); return true; }
    if (action.type === 'help') return drawHelp(bubble);
    return false;
  }

  /* ---------- a how-to answer (NU-007, the first-time-user QA) ----------
     The server answers "how do I …?" with one topic of Getting started (help-guide.js), word for word, as one text:
     its title in ** and its steps as "1. " lines, which the kit draws as a bold line and a numbered list (a text part
     would be drawn as plain words, run together). Under it, the whole guide: on the events dashboard its Help window
     opens on Getting started; on any other page the dashboard opens on it in a new tab, so nothing on this page is
     left behind. Customer Care stays the last resort, in the panel's header and in that window. */
  var GUIDE_URL = DASHBOARD_URL + '?help=guide';
  function helpText(parts) {
    return parts.length === 1 && parts[0] && parts[0].t === 'text' ? str(parts[0].v) : partsText(parts);
  }
  function drawHelp(bubble) {
    var L = root.RvListing;
    if (L && typeof L.openHelp === 'function' && placeNow().page === 'dashboard') {
      bubble.button(TEXT.openGuide, function (e) { openHelp(e, 'guide'); });
      return true;
    }
    var a = bubble.link(GUIDE_URL, TEXT.openGuideNewTab);
    if (a && typeof a.setAttribute === 'function') {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    }
    return true;
  }
  function started(ctx) { if (ctx.onStart) { var f = ctx.onStart; ctx.onStart = null; f(); } }
  function failed(bubble, ctx, reason) {
    bubble.note(TEXT.couldNot + reason);
    report(ctx.turnId, 'failed', reason);
    return false;
  }

  /* ---------- list and portal changes, and their Undo ---------- */
  function keep(c) {
    /* made in this tab now, or read back from the history with its own time */
    c.fresh = !c.at;
    c.at = c.at || now();
    c.buttons = [];
    c.undone = false;
    /* one handler per change: the kit ties every Undo bound to it (the card's and the peek's) together, and a
       false from it (the person said no, or the list could not be put back) leaves Undo as it was */
    c.handler = function () { return undoChange(c); };
    /* kept in time order, so "the newest" is the last one even when history replays older ones later */
    var i = changes.length;
    while (i > 0 && changes[i - 1].at > c.at) i--;
    changes.splice(i, 0, c);
    if (c.key) {
      setItem('sessionStorage', UNDO_PREFIX + c.key, JSON.stringify({ at: c.at, kind: c.kind, label: c.label, snap: c.snap }));
      prune();
    }
    return c;
  }
  function prune() {
    var held = keysWith('sessionStorage', UNDO_PREFIX).map(function (k) {
      var at = 0;
      try { at = +JSON.parse(getItem('sessionStorage', k)).at || 0; } catch (e) { at = 0; }
      return { k: k, at: at };
    });
    held.sort(function (a, b) { return b.at - a.at; });
    held.slice(KEEP_UNDO).forEach(function (h) { removeItem('sessionStorage', h.k); });
  }
  function heldSnap(key) {
    if (!key) return null;
    var raw = getItem('sessionStorage', UNDO_PREFIX + key);
    if (!raw) return null;
    try {
      var v = JSON.parse(raw);
      return v && v.snap && typeof v.snap === 'object' ? v : null;
    } catch (e) { return null; }
  }
  function ask(text) {
    if (typeof root.confirm !== 'function') return true;
    try { return !!root.confirm(text); } catch (e) { return true; }
  }
  function spent(c) {
    c.undone = true;
    if (c.key) removeItem('sessionStorage', UNDO_PREFIX + c.key);
    if (chat && typeof chat.markUndone === 'function') {
      try { chat.markUndone(c.handler); } catch (e) { /* the controls stay as they are */ }
    } else {
      c.buttons.forEach(function (el) {
        if (!el) return;
        el.disabled = true;
        try { el.textContent = 'Undone'; } catch (e) { /* a read-only stand-in */ }
      });
    }
    /* a "Show these in the list" change belongs to an answer, which stays answered */
    if (c.kind === 'filter' || c.kind === 'portal' || c.kind === 'records') report(c.turnId, 'undone');
  }
  function undoChange(c) {
    if (!c || c.undone) return false;
    /* added records are taken off on their own: a list or portal change made after them is a different thing */
    if (c.kind === 'records') return undoRecords(c);
    var later = changes.slice(changes.indexOf(c) + 1).filter(function (x) { return !x.undone; });
    if (later.length && !ask(TEXT.olderUndo)) return false;
    /* Off the dashboard the only change is the working portal: going back past it sets it to what it was before
       this change. The browser keeps the choice even when the account could not be told; the card says so. */
    if (c.working != null) {
      var P = root.RevampPortals;
      if (!P || !isFn(P.setWorking)) { if (c.bubble) c.bubble.note(TEXT.portalMissing); return false; }
      var back;
      try { back = Promise.resolve(P.setWorking(c.working)); } catch (e) { back = Promise.reject(e); }
      return back.then(function () { later.concat([c]).forEach(spent); return true; }, function (err) {
        if (c.bubble && err && err.message) c.bubble.note(str(err.message));
        later.concat([c]).forEach(spent);
        return true;
      });
    }
    /* Going back past a portal ETB2B AI switched to switches back too. Only then: a portal the person chose
       themselves on the switcher is theirs, and an Undo of a list change never moves it. */
    var portalToo = later.concat([c]).some(function (x) { return x.kind === 'portal'; });
    var L = root.RvListing, ok = false;
    try { ok = !!(L && typeof L.restore === 'function' && L.restore(c.snap, portalToo ? { portal: true } : undefined) !== false); } catch (e) { ok = false; }
    if (!ok) { if (c.bubble) c.bubble.note(TEXT.notUndone); return false; }
    /* going back past a later change takes that change away too */
    later.concat([c]).forEach(spent);
    return true;
  }
  /* the newest change still standing, if any */
  function newestOpen() {
    for (var i = changes.length - 1; i >= 0; i--) if (!changes[i].undone) return changes[i];
    return null;
  }
  /* When the newest change still standing was made in this tab (0: none, or one read back from the history). The
     shell compares it with the editor's, so a bare "undo that" goes to the brain whose change is the newest. */
  function changedAt() {
    var c = newestOpen();
    return c && c.fresh ? c.at : 0;
  }
  /* "undo that", sent here by the shell with no AI call: the newest change is put back, and the panel says so */
  function undoLocal() {
    var c = newestOpen();
    if (!c) { if (chat) chat.ai(TEXT.nothingToUndo, {}); return Promise.resolve({ ok: false }); }
    var portal = c.working != null, r;
    try { r = undoChange(c); } catch (e) { r = false; }
    return Promise.resolve(r).then(null, function () { return false; }).then(function (ok) {
      ok = ok !== false;
      var rec = c.kind === 'records';
      if (chat) chat.ai(ok ? (portal ? TEXT.portalUndone : rec ? TEXT.recordsUndone : TEXT.undone) : (portal ? TEXT.portalMissing : rec ? TEXT.recordsNotAllUndone : TEXT.notUndone), {});
      return { ok: ok, kind: c.kind };
    });
  }
  /* The Undo of the change one turn of this brain made, still standing in this tab, or null: the very handler its
     own Undo is bound to (etb2b-ai-habits.js puts a shortcut's steps in one list with Undo per step and Undo all, and
     the kit says "Undone" on both together). A page it opened has no Undo: Back is that. */
  function undoHandle(turnId) {
    if (!turnId || !TURN_ID.test(str(turnId))) return null;
    for (var i = changes.length - 1; i >= 0; i--) {
      var c = changes[i];
      if (c.turnId === turnId && !c.undone && c.fresh) return c.handler;
    }
    return null;
  }
  /* -> false, or what was put back ('list' | 'portal') */
  function undoNewest() {
    for (var i = changes.length - 1; i >= 0; i--) {
      if (changes[i].undone) continue;
      var c = changes[i], r = undoChange(c);
      if (r === false) return false;
      return c.working != null ? 'portal' : c.kind === 'records' ? 'records' : 'list';
    }
    return false;
  }
  /* the open panel would cover the very column a filter changed, so it folds to a one-line peek with Undo. The
     label says what happened ("Showing …", "Now working in ETAuto"); the kit puts nothing in front of either
     (etb2b-chat.js fold), on screen or for screen readers */
  function fold(c) {
    if (!chat || typeof chat.fold !== 'function') return;
    try { chat.fold((c.kind === 'portal' ? 'Now ' : 'Showing ') + c.label, c.handler); } catch (e) { /* the card keeps its Undo */ }
  }

  /* ---------- speakers and sponsors (kind "records") ---------- */
  var RECORD_RES = {
    speakers: { groups: 'speaker-groups', items: 'speakers', ref: 'groupId', tab: 'speakers', one: 'speaker', many: 'speakers', heading: 'Speakers', open: 'Open Speakers' },
    sponsors: { groups: 'partner-tiers', items: 'partners', ref: 'tierId', tab: 'sponsors', one: 'sponsor', many: 'sponsors', heading: 'Sponsors', open: 'Open Sponsors' }
  };
  /* a name as compared: case, spacing and punctuation aside */
  function nameKey(s) { return str(s).toLowerCase().replace(/[\s.,;:'"’‘()\-–—]+/g, ' ').replace(/^ +| +$/g, ''); }
  function orderOf(r) { return typeof (r && r.order) === 'number' && isFinite(r.order) ? r.order : 0; }
  /* the console's tab of that event is drawn again (edit-event.html listens) */
  function recordsChanged(eventId, tab) {
    try { doc.dispatchEvent(new root.CustomEvent('rv:records-changed', { detail: { eventId: eventId, tab: tab } })); } catch (e) { /* no console here */ }
  }
  function recordsLine(R, n) { return n + ' ' + (n === 1 ? R.one : R.many); }
  /* The speaker and sponsor library (functions/lib/et-library.js, through RevampCore.searchLibrary): what the source
     did not give — a photo, a designation, a company, a LinkedIn link; a logo, a website — is taken from the one entry
     whose name is the same, word for word (and, for a speaker the source gave a company for, the same company).
     Two such entries, or none, and nothing is taken. Never in the way: a library that cannot answer adds nothing. */
  function sameName(a, b) { return nameKey(a) !== '' && nameKey(a) === nameKey(b); }
  function fromLibrary(R, data, eventId, filled) {
    var C = root.RevampCore;
    if (!C || !isFn(C.searchLibrary)) return Promise.resolve();
    return C.searchLibrary(R.items === 'speakers' ? 'speakers' : 'sponsors', data.name, eventId).then(function (r) {
      var hits = (r && isArr(r.items) ? r.items : []).filter(function (it) { return it && sameName(it.name, data.name); });
      if (R.items === 'speakers' && data.comp) hits = hits.filter(function (it) { return !it.company || sameName(it.company, data.comp); });
      if (hits.length !== 1) return;
      var it = hits[0], took = false;
      function take(k, v) { if (v && !data[k]) { data[k] = v; took = true; } }
      if (R.items === 'speakers') { take('desig', str(it.designation)); take('comp', str(it.company)); take('photoUrl', str(it.photo)); take('li', str(it.linkedin)); }
      else { take('logoUrl', str(it.logo)); take('url', str(it.url).replace(/^https?:\/\//i, '').replace(/\/+$/, '')); }
      if (took) filled.push(data.name);
    }, function () { /* the library is a help, never the reason a record is not added */ });
  }
  /* fn(item, i) for every item, at most n at a time; once stop() says so, no further one is started */
  var RECORDS_AT_ONCE = 4;
  function inTurns(list, n, fn, stop) {
    var next = 0;
    function lane() {
      if (next >= list.length || stop()) return Promise.resolve();
      var i = next++;
      return Promise.resolve(fn(list[i], i)).then(lane);
    }
    var lanes = [];
    for (var j = 0; j < Math.min(n, list.length); j++) lanes.push(lane());
    return Promise.all(lanes);
  }
  function runRecords(action, bubble, ctx) {
    var C = root.RevampCore, R = RECORD_RES[str(action.what)], eventId = str(action.eventId);
    if (!R || !EVENT_ID.test(eventId) || !isArr(action.groups)) return failed(bubble, ctx, TEXT.recordsBad);
    if (eventId !== str(ctx.place && ctx.place.eventId)) return refuseOther(ctx, bubble);
    if (!C || !isFn(C.fetchSub) || !isFn(C.createSub) || !isFn(C.deleteSub)) return failed(bubble, ctx, TEXT.recordsMissing);
    started(ctx);
    var made = { items: [], groups: [] }, added = [], skipped = [], failure = null, filled = [], noPhoto = [];
    Promise.all([C.fetchSub(R.groups, eventId), C.fetchSub(R.items, eventId)]).then(function (got) {
      var groups = (isArr(got[0]) ? got[0] : []).slice().sort(function (a, b) { return orderOf(a) - orderOf(b); });
      var items = isArr(got[1]) ? got[1] : [];
      var have = {};
      items.forEach(function (it) { have[nameKey(it && it.name)] = true; });
      var nextOrder = items.reduce(function (m, it) { return Math.max(m, orderOf(it)); }, 0);
      var groupOrder = groups.reduce(function (m, g) { return Math.max(m, orderOf(g)); }, 0);
      /* the heading's id: one the event has (by name), else made now; no heading: the event's first, else "Speakers" */
      function groupFor(name) {
        var want = str(name) || (groups.length ? '' : R.heading);
        if (!want) return Promise.resolve(groups[0].id);
        var hit = groups.filter(function (g) { return nameKey(g.name) === nameKey(want); })[0];
        if (hit) return Promise.resolve(hit.id);
        groupOrder += 1;
        return C.createSub(R.groups, eventId, { name: want, order: groupOrder }).then(function (r) {
          groups.push({ id: r.id, name: want, order: groupOrder });
          made.groups.push(r.id);
          return r.id;
        });
      }
      var chain = Promise.resolve();
      action.groups.forEach(function (g) {
        chain = chain.then(function () {
          if (failure || !g || typeof g !== 'object') return null;
          var entries = (isArr(g.entries) ? g.entries : []).filter(function (e) {
            var k = nameKey(e && e.name);
            if (!k) return false;
            if (have[k]) { skipped.push(str(e.name)); return false; }
            have[k] = true;
            return true;
          });
          if (!entries.length) return null;
          return groupFor(g.name).then(function (gid) {
            var heading = str(g.name) || R.heading, done = [];
            /* each one's place is given now, in the source's order, so they can go up RECORDS_AT_ONCE at a time */
            var jobs = entries.map(function (e) {
              nextOrder += 1;
              var data = R.items === 'speakers'
                ? { name: str(e.name), desig: str(e.role), comp: str(e.company), status: 'confirmed', weight: 'featured', order: nextOrder,
                    colour: isArr(C.AV) && C.AV.length ? C.AV[Math.floor(Math.random() * C.AV.length)] : '' }
                : { name: str(e.name), status: 'confirmed', weight: 'featured', order: nextOrder };
              if (!data.colour) delete data.colour;
              data[R.ref] = gid;
              return data;
            });
            return inTurns(jobs, RECORDS_AT_ONCE, function (data, i) {
              return fromLibrary(R, data, eventId, filled).then(function () { return C.createSub(R.items, eventId, data); }).then(function (r) {
                made.items.push(r.id);
                if (R.items === 'speakers' && !data.photoUrl) noPhoto.push(data.name);
                done[i] = { name: data.name, heading: heading };
              }, function (err) { failure = failure || err || new Error(''); });
            }, function () { return !!failure; }).then(function () {
              done.forEach(function (d) { if (d) added.push(d); });
            });
          }, function (err) { failure = err || new Error(''); });
        });
      });
      return chain;
    }).then(null, function (err) { failure = err || new Error(''); }).then(function () {
      if (made.items.length || made.groups.length) recordsChanged(eventId, R.tab);
      var reason = failure ? str(failure.message) || 'The server did not take them.' : '';
      if (added.length) {
        /* who went where, under each heading in the order they were added */
        var by = [], at = {};
        added.forEach(function (a) {
          if (!(a.heading in at)) { at[a.heading] = by.length; by.push({ heading: a.heading, names: [] }); }
          by[at[a.heading]].names.push(a.name);
        });
        bubble.note('Added ' + recordsLine(R, added.length) + ': ' + by.map(function (b) { return b.heading + ' — ' + b.names.join(', '); }).join('; ') + '.');
      }
      if (skipped.length) bubble.note('Already on this event, so not added again: ' + skipped.join(', ') + '.');
      if (failure) bubble.note((added.length ? 'The rest could not be added: ' : TEXT.couldNot) + reason);
      if (filled.length) bubble.note('Photos and details filled in from the library (ETB2B’s past events and EventSphere’s own) for ' + filled.join(', ') + ': check they are the same ' + (R.items === 'speakers' ? 'people' : 'companies') + '.');
      if (added.length && action.fromDocument) bubble.note(TEXT.recordsCheck);
      if (added.length) bubble.note(TEXT.recordsNoPhotos);
      if (made.items.length || made.groups.length) {
        var c = keep({ key: ctx.turnId, turnId: ctx.turnId, kind: 'records', label: 'added ' + recordsLine(R, made.items.length), bubble: bubble,
          snap: { eventId: eventId, what: str(action.what), items: made.items.slice(), groups: made.groups.slice() } });
        c.buttons.push(bubble.undo(c.handler));
      }
      var href = str(action.href);
      if (NAV_OK.test(href) && urlEvent(href) === eventId) { try { bubble.link(href, R.open); } catch (e) { /* the note says it */ } }
      /* the brochure they came from can give the photos the library did not (edit-event-speaker-tools.js, on the
         console's pages): every photo is shown there before it is saved */
      var brochure = (isArr(ctx.recs) ? ctx.recs : []).filter(function (r) { return r && r.kind === 'pdf' && typeof r.data === 'string' && r.data; })[0];
      var T = root.EditEventSpeakerTools;
      if (brochure && noPhoto.length && T && isFn(T.photos) && isFn(bubble.button)) {
        try { bubble.button(noPhoto.length === 1 ? 'Take the photo from the brochure' : 'Take their photos from the brochure', function () { T.photos({ pdfData: brochure.data, names: noPhoto.slice() }); }); } catch (e) { /* the tab has Add photos */ }
      }
      report(ctx.turnId, added.length ? 'done' : 'failed', added.length ? 'added ' + recordsLine(R, added.length) + (failure ? '; the rest failed: ' + reason : '') + (skipped.length ? '; ' + skipped.length + ' already there' : '')
        : (failure ? reason : 'all already there'));
    });
    return true;
  }
  /* Undo of a "records" answer: exactly the records it added, then each heading it made that is empty again */
  function undoRecords(c) {
    var C = root.RevampCore, s = c.snap && typeof c.snap === 'object' ? c.snap : {}, R = RECORD_RES[str(s.what)];
    if (!C || !R || !isFn(C.deleteSub) || !EVENT_ID.test(str(s.eventId))) { if (c.bubble) c.bubble.note(TEXT.recordsMissing); return false; }
    var left = [];
    return inTurns(isArr(s.items) ? s.items : [], RECORDS_AT_ONCE, function (id) {
      return C.deleteSub(R.items, s.eventId, id).then(null, function (err) { if (!(err && err.status === 404)) left.push(id); });
    }, function () { return false; }).then(function () {
      var groups = isArr(s.groups) ? s.groups : [];
      if (!groups.length || !isFn(C.fetchSub)) return null;
      return C.fetchSub(R.items, s.eventId).then(function (now) {
        var used = {}, g2 = Promise.resolve();
        (isArr(now) ? now : []).forEach(function (it) { if (it && it[R.ref]) used[it[R.ref]] = true; });
        groups.forEach(function (gid) {
          if (used[gid]) return;
          g2 = g2.then(function () { return C.deleteSub(R.groups, s.eventId, gid).then(null, function () { return null; }); });
        });
        return g2;
      }, function () { return null; });
    }).then(function () {
      recordsChanged(s.eventId, R.tab);
      if (left.length) {
        s.items = left;
        if (c.key) setItem('sessionStorage', UNDO_PREFIX + c.key, JSON.stringify({ at: c.at, kind: c.kind, label: c.label, snap: s }));
        if (c.bubble) c.bubble.note(TEXT.recordsNotAllUndone);
        return false;
      }
      spent(c);
      return true;
    });
  }

  function runFilter(action, bubble, ctx) {
    var L = root.RvListing;
    if (!L || typeof L.apply !== 'function') return failed(bubble, ctx, ctx.place.page === 'dashboard' ? TEXT.listMissing : TEXT.listElsewhere);
    if (!action.patch || typeof action.patch !== 'object') return failed(bubble, ctx, TEXT.listMissing);
    var snap;
    try { snap = L.apply(action.patch); } catch (e) { return failed(bubble, ctx, 'The events list could not be changed. Reload the page and ask again.'); }
    started(ctx);
    var label = labelOf(action.label, 'the events you asked for');
    bubble.note('Showing ' + label + '.');
    if (!snap || typeof snap !== 'object') return true;
    var c = keep({ key: ctx.turnId, turnId: ctx.turnId, kind: 'filter', snap: snap, label: label, bubble: bubble });
    c.buttons.push(bubble.undo(c.handler));
    fold(c);
    return true;
  }

  /* On the dashboard its own portal switcher, moved to the portal asked for (saved for the person, as the switcher
     saves it). Anywhere else the person's working portal, which the dashboard and Create Event open on. The card
     and the peek say where the person now works, with Undo, which switches back. */
  function runPortal(action, bubble, ctx) {
    var L = root.RvListing;
    var to = str(action.portal);
    if (!/^(?:all|[a-z0-9]{1,40})$/.test(to)) return failed(bubble, ctx, L && isFn(L.setPortal) ? TEXT.listMissing : TEXT.portalMissing);
    var name = labelOf(action.label, to === 'all' ? 'All portals' : 'that portal');
    var label = 'working in ' + name;
    var c;
    if (L && isFn(L.setPortal)) {
      var snap = null;
      try { snap = L.setPortal(to); } catch (e) { snap = null; }
      if (!snap || typeof snap !== 'object') return failed(bubble, ctx, 'The dashboard could not be switched to that portal. Reload the page and ask again.');
      started(ctx);
      bubble.note('Now ' + label + '.');
      c = keep({ key: ctx.turnId, turnId: ctx.turnId, kind: 'portal', snap: snap, label: label, bubble: bubble });
    } else {
      var P = root.RevampPortals;
      if (!P || !isFn(P.setWorking)) return failed(bubble, ctx, TEXT.portalMissing);
      var before = null;
      try { before = isFn(P.cachedWorking) ? P.cachedWorking() : null; } catch (e) { before = null; }
      before = typeof before === 'string' && /^(?:all|[a-z0-9]{1,40})$/.test(before) ? before : 'all';
      var set;
      try { set = Promise.resolve(P.setWorking(to)); } catch (e) { set = Promise.reject(e); }
      /* the browser keeps the choice even when the account could not be told: the card says so */
      set.then(null, function (err) { if (err && err.message) bubble.note(str(err.message)); });
      started(ctx);
      bubble.note('Now ' + label + TEXT.portalOpens);
      c = keep({ key: '', turnId: ctx.turnId, kind: 'portal', snap: null, working: before, label: label, bubble: bubble });
    }
    c.buttons.push(bubble.undo(c.handler));
    fold(c);
    return true;
  }

  /* ---------- opening a page: "Opening … · Stay here", then go ---------- */
  function settleNav(p) { p.done = true; clearTimeout(p.timer); if (pending === p) pending = null; }
  /* the kit's cancel() calls Stay here's handler unless told {silent:true}; {text} is what the card then says */
  function stopBar(p, o) {
    if (!p || !p.cd || typeof p.cd.cancel !== 'function') return false;
    try { return p.cd.cancel(o) === true; } catch (e) { return false; }
  }
  function stopPending() {
    var p = pending;
    if (!p || p.done) return;
    stopBar(p);
    if (!p.done) p.stay();
  }
  /* Back (or a reload) to this page reopens the panel: the shell keeps that, one key per page */
  function markReopen() {
    var A = shell();
    if (A && isFn(A.markReopen)) { try { A.markReopen(); } catch (e) { /* a nicety */ } }
  }
  /* the page goes through the shell, which asks the page's own guard (the editor's dialog for unsaved work) */
  function go(url) {
    var A = shell();
    if (A && isFn(A.leave)) { A.leave(url); return; }
    root.location.assign(url);
  }
  /* files kept for the next page (Create Event's boxes, the editor's tray) are written first, a moment at most */
  function goWhenReady(p, url) {
    if (!p.ready) { go(url); return; }
    var gone = false;
    function once() { if (gone) return; gone = true; go(url); }
    setTimeout(once, FILES_WAIT_MS);
    p.ready.then(once, once);
  }
  function leave(p, url) {
    if (p.done) return;
    settleNav(p);
    if (!NAV_OK.test(url) || sectionRefusal(url)) return;       // checked again at the last moment
    markReopen();
    goWhenReady(p, url);
  }
  /* After Stay here the card's link is still there, and following it is opening the page after all. The turn is
     then reported done again (once), so the history and ETB2B AI's memory no longer say "You stayed on this page".
     A plain click waits for that report (LATER_WAIT_MS at most) before it goes, so leaving the page cannot cut the
     report off; a click into a new tab leaves this page here and goes at once. onLater puts back what Stay here
     took away (Create Event's details). */
  function openedLater(p, e, newTab, url, bubble, ctx, onLater) {
    if (onLater) onLater();
    var first = !p.later;
    p.later = true;
    var sent = first ? report(ctx.turnId, 'done', 'opened after staying', !newTab) : Promise.resolve(true);
    if (newTab) { if (first) bubble.note(TEXT.newTab); return; }
    markReopen();
    if (!first || !e || typeof e.preventDefault !== 'function' || !NAV_OK.test(url)) return;   // the browser follows the link
    e.preventDefault();
    var gone = false;
    function goOnce() { if (gone) return; gone = true; goWhenReady(p, url); }
    setTimeout(goOnce, LATER_WAIT_MS);
    sent.then(goOnce, goOnce);
  }
  function countdown(url, linkLabel, barLabel, bubble, ctx, onStay, onLater, ready) {
    stopPending();
    var p = { done: false, stayed: false, later: false, cd: null, timer: null, ready: ready || null };
    p.stay = function () {
      if (p.done) return;
      settleNav(p);
      p.stayed = true;
      if (onStay) onStay();
      report(ctx.turnId, 'undone', 'stayed');
    };
    pending = p;
    /* this timer is set before the kit's own bar of the same length, so it runs first */
    p.timer = setTimeout(function () { leave(p, url); }, NAV_DELAY_MS);
    /* a real link too, so Ctrl/⌘-click or a middle click opens it in a new tab instead */
    var link = null;
    try { link = bubble.link(url, linkLabel); } catch (e) { link = null; }
    p.cd = bubble.countdown(NAV_DELAY_MS, barLabel, p.stay);
    if (link && typeof link.addEventListener === 'function') {
      var onClick = function (e) {
        var newTab = !!(e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1));
        if (p.stayed) { openedLater(p, e, newTab, url, bubble, ctx, onLater); return; }
        if (p.done) return;
        settleNav(p);
        if (!newTab) { markReopen(); return; }            // a plain click: the browser follows the link
        /* the page opened elsewhere: this one stays, and the card says why (it is not a Stay here) */
        if (!stopBar(p, { silent: true, text: TEXT.newTab })) bubble.note(TEXT.newTab);
      };
      link.addEventListener('click', onClick);
      link.addEventListener('auxclick', function (e) { if (e && e.button === 1) onClick(e); });
    }
    return p;
  }
  function pictures(recs) { return (isArr(recs) ? recs : []).filter(function (r) { return r && r.kind === 'image'; }); }
  /* a page of a section this person was not given (Settings › Access sections): never opened nor offered */
  function sectionRefusal(url) {
    var A = window.RevampAuth;
    if (!A || !A.urlOk || A.urlOk(url)) return '';
    return ((A.labelOfUrl ? A.labelOfUrl(url) : A.sectionLabel(A.sectionOfUrl(url))) || 'That part') + ' is not in your access, so ETB2B AI can’t open it for you. Ask an admin if you need it.';
  }
  function runNavigate(action, bubble, ctx) {
    var url = str(action.url);
    if (!NAV_OK.test(url)) return failed(bubble, ctx, 'That isn’t a page ETB2B AI may open.');
    if (sectionRefusal(url)) return failed(bubble, ctx, sectionRefusal(url));
    started(ctx);
    var label = labelOf(action.label, 'the page');
    /* pictures attached inside an event, for its site editor: they go with the words, unsent (the server says
       carry only for the editor of the event the person is in) */
    var ready = null, A = shell();
    var pics = pictures(ctx.recs);
    var target = EVENT_ID.test(str(action.eventId)) ? str(action.eventId) : ctx.place.eventId;
    if (action.carry === true && action.target === 'editor' && pics.length && target && A && isFn(A.carry)) {
      ready = A.carry(target, pics, ctx.message);
      var count = pics.length === 1 ? 'picture' : pics.length + ' pictures';
      bubble.note(fill(pics.length === 1 ? TEXT.picsGo : TEXT.picsGoMany, { count: count }));
    }
    countdown(url, label, 'Opening ' + label + '…', bubble, ctx, null, null, ready);
    return true;
  }

  /* ---------- starting Create Event with the details filled in ---------- */
  function dayText(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(s));
    return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[3]) + ' ' + MONTH_SHORT[+m[2] - 1] + ' ' + m[1] : '';
  }
  function whenOf(b) {
    var mode = str(b.dateMode);
    if ((mode === 'exact' || !mode) && b.start) {
      var s = dayText(b.start), e = b.end && b.end !== b.start ? dayText(b.end) : '';
      return s ? (e ? s + ' – ' + e : s) : '';
    }
    var m = /^(\d{4})-(\d{2})$/.exec(str(b.month));
    if (mode === 'month' && m && +m[2] >= 1 && +m[2] <= 12) return MONTH_LONG[+m[2] - 1] + ' ' + m[1];
    if (mode === 'quarter' && b.quarter) return str(b.quarter) + (b.year ? ' ' + str(b.year) : '');
    if (mode === 'tbd') return 'date to be decided';
    return '';
  }
  function summary(p) {
    var b = p.basics && typeof p.basics === 'object' ? p.basics : {};
    var br = p.brief && typeof p.brief === 'object' ? p.brief : {};
    var bits = [];
    var kind = { IP: 'IP event', Client: 'Client event', Awards: 'Awards' }[p.category];
    if (kind) bits.push(kind);
    if (b.name) bits.push(str(b.name));
    var when = whenOf(b);
    if (when) bits.push(when);
    var place = [b.venue, b.city].filter(function (x) { return !!x; }).map(str).join(', ');
    if (place) bits.push(place);
    if (b.client) bits.push('for ' + str(b.client));
    if (br.text) bits.push('your brief');
    if (br.current || br.previous) bits.push(br.current && br.previous ? 'your two links' : 'your link');
    (isArr(p.files) ? p.files : []).forEach(function (f) { if (f && f.role === 'logo') bits.push('your logo'); else if (f && f.role === 'brief') bits.push('your brief document'); });
    /* made only once the event is created; Create Event shows it with Change and Remove */
    if (p.hero && typeof p.hero === 'object') bits.push('a hero picture once it is created');
    return bits.join(' · ');
  }
  /* which details the server left out because the person never typed them (the "grounding" rule) */
  function dropped(notes, action) {
    var names = [], generic = false;
    function add(f) { var w = FIELD_WORDS[f]; if (w && names.indexOf(w) === -1) names.push(w); }
    (Array.isArray(action.dropped) ? action.dropped : []).forEach(add);
    notes.forEach(function (n) {
      var m = /^not-said[:.]([A-Za-z]+)$/.exec(str(n));
      if (m) add(m[1]);
      else if (n === 'not-said') generic = true;
    });
    if (names.length) return 'I left out ' + joinWords(names) + ': please type ' + (names.length === 1 ? 'it' : 'them') + ' there.';
    if (generic) return 'I left out details you didn’t type yourself: please check them there.';
    return '';
  }
  /* The files the answer gave a role ({ n, role } against the chips sent, numbered from 1), split into what goes to
     Create Event's own boxes (a logo picture, a PDF brief) and why anything else does not. A text brief's words are
     already the prefill's brief (the server put them there). */
  function filesFor(action, recs) {
    var out = { carry: [], notes: [], textBrief: '' };
    var roles = isArr(action.files) ? action.files : (action.prefill && isArr(action.prefill.files) ? action.prefill.files : []);
    var A = shell(), seenRole = {};
    roles.forEach(function (f) {
      if (!f || typeof f !== 'object') return;
      var n = +f.n, role = f.role === 'logo' || f.role === 'brief' ? f.role : '';
      var rec = n >= 1 && n <= recs.length ? recs[n - 1] : null;
      if (!rec || !role || seenRole[role]) return;
      seenRole[role] = true;
      if (role === 'brief' && rec.wire === 'text') { out.textBrief = str(rec.name); return; }
      var why = A && isFn(A.carryCheck) ? A.carryCheck(role, rec) : 'none';
      if (why) { if (why !== 'none') out.notes.push(why); return; }
      out.carry.push({ n: n, role: role, rec: rec });
    });
    return out;
  }
  function filesNote(carryList) {
    var logo = null, brief = null;
    carryList.forEach(function (f) { if (f.role === 'logo') logo = f; else if (f.role === 'brief') brief = f; });
    var bits = [];
    if (logo) bits.push(fill(TEXT.logoGoes, { name: str(logo.rec.name) }));
    if (brief) bits.push(fill(logo ? TEXT.briefGoes : TEXT.briefGoes.charAt(0).toUpperCase() + TEXT.briefGoes.slice(1), { name: str(brief.rec.name) }));
    if (!bits.length) return '';
    var boxes = logo && brief ? 'logo box and Overview document' : logo ? 'logo box' : 'Overview document';
    return fill(TEXT.filesGo, { list: bits.join(' and '), verb: bits.length > 1 ? 'go' : 'goes', boxes: boxes });
  }
  function runCreate(action, bubble, ctx) {
    var id = str(action.prefillId), url = str(action.url);
    if (!TURN_ID.test(id) || url !== '/create-event.html?new=1&prefill=' + id || !NAV_OK.test(url)) {
      return failed(bubble, ctx, 'The details for Create Event did not come through. Ask again.');
    }
    if (sectionRefusal(url)) return failed(bubble, ctx, sectionRefusal(url));
    var prefill = action.prefill && typeof action.prefill === 'object' ? action.prefill : {};
    /* exactly the server's cleaned details, and who they are from; Create Event checks every field again */
    var record = {};
    Object.keys(prefill).forEach(function (k) { if (k !== 'files') record[k] = prefill[k]; });
    record.v = 1;
    record.from = 'etb2b-ai';
    record.at = now();
    record.turnId = ctx.turnId || null;
    record.prefillId = id;
    /* the logo and brief file go to Create Event's own boxes: named here, kept by the shell (IndexedDB) */
    var files = filesFor(action, ctx.recs);
    if (files.carry.length) {
      record.files = files.carry.map(function (f) { return { n: f.n, role: f.role, name: str(f.rec.name), type: str(f.rec.type), size: +f.rec.size || 0 }; });
    }
    var key = PREFILL_PREFIX + id;
    /* written again, with a fresh time, when the card's link is followed after Stay here took it away */
    function put() { record.at = now(); return setItem('localStorage', key, JSON.stringify(record)); }
    if (!put()) {
      return failed(bubble, ctx, 'This browser would not keep the details for Create Event (site storage is blocked).');
    }
    started(ctx);
    var A = shell(), ready = null;
    if (files.carry.length && A && isFn(A.handoffFiles)) ready = A.handoffFiles(id, files.carry);
    /* what was left out, unless the answer already says so (the server writes that sentence itself) */
    var left = dropped(ctx.notes, action);
    if (left && str(ctx.shown).indexOf('I left out') === -1) bubble.note(left);
    var goes = filesNote(files.carry);
    if (goes) bubble.note(goes);
    if (files.textBrief) bubble.note(fill(TEXT.briefTextGoes, { name: files.textBrief }));
    files.notes.forEach(function (n) { bubble.note(n); });
    var what = summary(record);
    countdown(url, labelOf(action.label, 'Create Event, filled in'), what ? 'Opening Create Event with: ' + what + '…' : 'Opening Create Event…',
      bubble, ctx, function () { removeItem('localStorage', key); }, put, ready);
    return true;
  }

  /* ---------- refusals, choices and lists ---------- */
  function drawRefusal(action, bubble, shownText) {
    var p = action.pointer && typeof action.pointer === 'object' ? action.pointer : {};
    var text = typeof p.text === 'string' ? p.text : '';
    if (text && shownText.indexOf(text) === -1) bubble.note(text);
    if (typeof p.href === 'string' && NAV_OK.test(p.href)) bubble.link(p.href, labelOf(p.hrefLabel, 'Open it'));
  }
  function drawChoices(bubble, choices, ctx) {
    var chosen = false;
    bubble.choices(choices.map(function (c) {
      c = c && typeof c === 'object' ? c : {};
      return {
        label: [c.name, c.portal, c.dates, c.statusLabel].filter(function (x) { return !!x; }).map(str).join(' · '),
        onClick: function () {
          if (chosen) return;
          chosen = true;
          var id = str(c.eventId).slice(0, 300);
          /* each choice already holds its own resolved action: no second AI call */
          var ok = runAction(c.action, bubble, { turnId: ctx.turnId, notes: ctx.notes, recs: ctx.recs, place: ctx.place, message: ctx.message,
            onStart: function () { report(ctx.turnId, 'done', id); } }, '');
          if (!ok) { chosen = false; return false; }               // the kit keeps the other choices open
          return true;
        }
      };
    }));
  }
  function fmtCount(n) {
    try { return Number(n).toLocaleString('en-IN'); } catch (e) { return String(n); }
  }
  /* A row's two figures, as the server sends them. The one the list is ranked by leads (the row's value, beside
     the name), and the other follows the dates, so "the most visitors" reads in order and nothing sent is hidden. */
  var LIST_FIGURES = { registrations: 'registration', visitors: 'visitor' };
  function figureText(n, word) {
    if (typeof n === 'number' && isFinite(n)) return fmtCount(n) + ' ' + word + (n === 1 ? '' : 's');
    if (typeof n === 'string' && n) return n + ' ' + word + 's';
    return '';
  }
  /* what the list is ranked by: the server's word when it sends one (list.metric), else its title when that speaks
     of visitors and not of registrations; registrations otherwise */
  function listMetric(list) {
    if (list.metric === 'registrations' || list.metric === 'visitors') return list.metric;
    var title = str(list.title);
    return /visit/i.test(title) && !/registr/i.test(title) ? 'visitors' : 'registrations';
  }
  function kitItem(it, metric, showPortal) {             // metric: 'registrations' or 'visitors' (listMetric)
    it = it && typeof it === 'object' ? it : {};
    var other = metric === 'visitors' ? 'registrations' : 'visitors';
    var lead = figureText(it[metric], LIST_FIGURES[metric]), next = figureText(it[other], LIST_FIGURES[other]);
    return {
      href: str(it.href), name: str(it.name),
      /* a list across all portals names each event's portal ("No portal yet" for none) */
      meta: [showPortal ? str(it.portal) : '', str(it.dates), lead ? next : ''].filter(function (x) { return !!x; }).join(' · '),
      chip: { label: str(it.statusLabel) || STATUS_WORDS[it.status] || '', tone: str(it.status) },
      value: lead || next
    };
  }
  function kitList(list) {
    var items = Array.isArray(list.items) ? list.items : [], metric = listMetric(list);
    return { title: str(list.title), count: typeof list.count === 'number' ? list.count : items.length, more: list.more === true,
      items: items.map(function (it) { return kitItem(it, metric, list.showPortal === true); }) };
  }
  function drawList(bubble, list, ctx) {
    bubble.list(kitList(list));
    /* "Show these in the list" only where the list is: the dashboard */
    var L0 = root.RvListing;
    if (!list.view || typeof list.view !== 'object' || !L0 || typeof L0.apply !== 'function') return;
    var used = false, btn = null;
    btn = bubble.button('Show these in the list', function () {
      if (used) return;
      var L = root.RvListing, snap;
      if (!L || typeof L.apply !== 'function') { bubble.note(TEXT.couldNot + TEXT.listMissing); return; }
      try { snap = L.apply(list.view); } catch (e) { bubble.note(TEXT.couldNot + 'The events list could not be changed.'); return; }
      used = true;
      if (btn) { btn.disabled = true; try { btn.textContent = 'Shown in the list'; } catch (e) { /* stand-in */ } }
      if (!snap || typeof snap !== 'object') return;
      var c = keep({ key: ctx.turnId ? ctx.turnId + '.list' : '', turnId: ctx.turnId, kind: 'list', snap: snap, label: labelOf(list.title, 'these events'), bubble: bubble });
      c.buttons.push(bubble.undo(c.handler));
      fold(c);
    });
  }

  /* ---------- the person's own history, on the first open ---------- */
  /* One turn of this brain, from the person's dashboard conversation or an event's (where the shell hands it the
     turns this brain answered: brain 'dash'). w is the kit's writer for the replay (it keeps a late replay above a
     new question), or the chat itself. */
  function replay(t, w) {
    t = t && typeof t === 'object' ? t : {};
    w = w || chat;
    var at = t.at || null;
    var id = TURN_ID.test(str(t.id)) ? str(t.id) : '';
    var here = placeNow();
    if (id && here.eventId) turnEvents[id] = here.eventId;
    if (t.question) w.user(str(t.question), { at: at });
    var parts = Array.isArray(t.parts) ? t.parts : [];
    var list = t.list && typeof t.list === 'object' && Array.isArray(t.list.items) ? t.list : null;
    var a = t.action && typeof t.action === 'object' ? t.action : null;
    /* a create kept before the server sent its fixed sentence has no words: it gets them, never an empty line */
    var said = parts.length ? parts : (str(t.answer) || (a && a.type === 'create' ? TEXT.creating : ''));
    /* a how-to answer is drawn as it was: the guide's steps as a list, and the way to the whole guide */
    if (a && a.type === 'help' && parts.length) {
      var bh = w.ai(helpText(parts), bubbleOpts(parts, null, '', at));
      drawHelp(bh);
      return true;
    }
    var b = w.ai(said, bubbleOpts(parts, list, t.asOf, at));
    if (list) b.list(kitList(list));
    if (t.status === 'stopped') { b.note(TEXT.stoppedReplay); return true; }
    if (a && (a.type === 'filter' || a.type === 'portal')) {
      var isPortal = a.type === 'portal';
      var label = isPortal ? 'working in ' + labelOf(a.label, 'another portal') : labelOf(a.label, 'a filtered list');
      var did = isPortal ? 'Switched to ' + labelOf(a.label, 'another portal') : 'Showed ' + label;
      if (t.status === 'undone') b.note(did + ', then undone.');
      else if (t.status === 'failed') b.note(TEXT.failedBefore);
      else {
        b.note(did + '.');
        /* Undo comes back only where this tab still holds the list as it was */
        var held = t.status === 'done' ? heldSnap(id) : null;
        if (held) {
          var c = keep({ key: id, turnId: id, kind: a.type, snap: held.snap, label: label, at: +held.at || 1, bubble: b });
          c.buttons.push(b.undo(c.handler));
        }
      }
    } else if (a && (a.type === 'navigate' || a.type === 'create')) {
      if (t.status === 'undone') b.note('You stayed on this page.');
      else if (t.status === 'failed') b.note(TEXT.failedBefore);
      else if (a.type === 'navigate' && NAV_OK.test(str(a.url))) b.link(str(a.url), labelOf(a.label, 'Open it'));
      else if (a.type === 'create') b.note('Opened ' + labelOf(a.label, 'Create Event, filled in') + '.');
    } else if (a && a.type === 'records') {
      var Rr = RECORD_RES[str(a.what)] || RECORD_RES.speakers;
      if (t.status === 'undone') b.note('Added, then undone.');
      else if (t.status === 'failed') b.note(TEXT.failedBefore);
      else if (t.status === 'done') {
        b.note(t.note ? str(t.note).charAt(0).toUpperCase() + str(t.note).slice(1) + '.' : 'Added.');
        /* Undo comes back only where this tab still holds what was added */
        var heldR = heldSnap(id);
        if (heldR && heldR.kind === 'records') {
          var cr = keep({ key: id, turnId: id, kind: 'records', snap: heldR.snap, label: str(heldR.label), at: +heldR.at || 1, bubble: b });
          cr.buttons.push(b.undo(cr.handler));
        }
        if (NAV_OK.test(str(a.url)) && urlEvent(a.url) === here.eventId) b.link(str(a.url), Rr.open);
      }
    } else if (a && a.type === 'refuse' && str(a.label) === SCOPED_REFUSAL_LABEL) {
      b.link(DASHBOARD_URL, TEXT.openDashboard);
    }
    var heldList = id ? heldSnap(id + '.list') : null;
    if (heldList) {
      var cl = keep({ key: id + '.list', turnId: id, kind: 'list', snap: heldList.snap, label: labelOf(heldList.label, 'these events'), at: +heldList.at || 1, bubble: b });
      cl.buttons.push(b.undo(cl.handler));
    }
    return true;
  }
  /* The person's own dashboard conversation (pages with no event). Resolves with how many turns were replayed; a
     failed read rejects, and the kit then says the earlier messages could not be loaded rather than showing an
     empty past. */
  function loadHistory(writer) {
    var w = writer || chat;
    return api('/api/dash-bot/history', 'GET').then(function (r) {
      if (!r.ok || !r.body || !Array.isArray(r.body.turns)) throw new Error('Your earlier messages could not be loaded (' + r.status + ').');
      var turns = r.body.turns;
      if (!turns.length) return 0;
      w.divider('Earlier');
      turns.forEach(function (t) {
        try { replay(t, w); } catch (e) { /* one odd old turn never hides the rest */ }
      });
      w.divider('Now');
      return turns.length;
    });
  }

  /* ---------- what the shell asks of this brain when it mounts the panel ---------- */
  /* "Email Customer Care" in the panel's header opens the dashboard's own help window. On a phone the panel is a
     full-screen sheet, so it steps aside first and the focus comes back to its launcher. Elsewhere the shell
     opens a mail to Customer Care instead. */
  /* view 'guide': Getting started (a how-to answer's "Open Getting started"); otherwise the message to Customer Care */
  function openHelp(arg, view) {
    var L = root.RvListing;
    if (!L || typeof L.openHelp !== 'function') return;
    /* the kit passes its "Email Customer Care" button; an event's target works too */
    var from = arg && typeof arg.focus === 'function' ? arg :
      arg && arg.currentTarget && typeof arg.currentTarget.focus === 'function' ? arg.currentTarget : (doc && doc.activeElement) || null;
    var phone = false;
    try { phone = !!(root.matchMedia && root.matchMedia('(max-width: 600px)').matches); } catch (x) { phone = false; }
    if (phone) {
      try { chat.close(); } catch (x) { /* already closed */ }
      from = (doc && doc.getElementById('dash-chat-launcher')) || from;
    }
    if (view === 'guide') L.openHelp(from, 'guide');
    else L.openHelp(from);
  }
  function help(p) {
    var L = root.RvListing;
    if (p && p.page === 'dashboard' && L && typeof L.openHelp === 'function') return { label: 'Email Customer Care', onClick: function (e) { openHelp(e); } };
    return null;
  }
  function welcome(p) {
    var inEvent = !!(p && p.eventId), dash = !!(p && p.page === 'dashboard');
    return {
      text: inEvent ? TEXT.welcomeEvent : TEXT.welcome,
      suggestions: inEvent ? SUGGESTIONS_EVENT : SUGGESTIONS,
      quickIdeas: inEvent ? QUICK_EVENT : QUICK,
      footNote: dash ? TEXT.footNote : inEvent ? TEXT.footNoteEvent : TEXT.footNoteElsewhere
    };
  }

  var brain = {
    send: send,
    replay: replay,
    loadHistory: loadHistory,
    stop: function () { if (stopNow) stopNow(); },
    welcome: welcome,
    help: help,
    changedAt: changedAt,
    undoLocal: undoLocal,
    undoHandle: undoHandle,
    onMount: function (c) { chat = c || null; }
  };

  root.RevampDashBot = { NAV_OK: NAV_OK, NAV_DELAY_MS: NAV_DELAY_MS, TEXT: TEXT, brain: brain,
    /* pure parts, for functions/lib/dash-bot-client.test.js */
    _scope: { urlEvent: urlEvent, urlInScope: urlInScope, inScope: inScope, DASHBOARD_URL: DASHBOARD_URL } };
  /* the shell usually loads after this file and picks the brain up itself; loaded later, it is told here */
  if (root.RevampAssistant && typeof root.RevampAssistant.registerBrain === 'function') root.RevampAssistant.registerBrain('dash', brain);
})(typeof window !== 'undefined' ? window : this);
