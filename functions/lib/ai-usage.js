/* API usage (the owner, 15 Dec 2026: "can you create an API usage section which will record my API consumption in
   realtime. this section will be only visible on sachitanand.rai@timesinternet.in"): what the AI calls written down by
   lib/ai-ledger.js add up to, for api-usage.html, which asks again every few seconds while it is open.

     GET /api/ai-usage?period=today|7d|30d|month|all[&v=<the last answer's v>]
       -> 200 { v, now, today, period: { id, label, from, to }, todayTotals, monthTotals, totals, chart: { unit, bars },
                byStep, byEvent, byPerson, byModel, feed (the newest 50 calls, newest first), recordedSince, empty }
          or 200 { unchanged: true, v, now } when nothing has changed since the answer that had `v`
     isViewer(decoded)   -> true only for the one person who may see any of it (below)
     handle(req, res)    the route (lib/api.js)
     STEP_LABELS         the steps (the calls' route labels) in words

   WHO. One person: VIEWER, the owner's address, set from access-control.js FIRST_ADMIN (the same person, one place to
   change it; a test pins it). Signed in with Google, the address verified, and let in by the access list (an admin can
   still block anyone). Decided here, on the server, on every request, and fail closed: anyone else, a sign-in that
   cannot be checked, a server without its database, gets exactly what an address that does not exist answers — 404
   { error: 'No such endpoint: GET /api/ai-usage' } — never a hint that it exists (someone with Books only gets the 403
   'books-only' every address that is not Books' gives them, one that does not exist included). The page (lib/web-server.js)
   and its link (GET /api/access/me says you.aiUsage: true to this person only; Event_Listing.html) follow this rule.
   LOCAL TEST OVERRIDE: AI_USAGE_LOCAL_VIEWER=<address> lets that one address in as well, ONLY where K_SERVICE is unset
   (a computer: tools/serve.js, the QA harness). On Cloud Run (App Hosting sets K_SERVICE) it is ignored.

   READS, kept bounded however much is recorded (designed for 50,000 calls a month):
     - the calls of today and the 30 days before are held in this server process: read once, then on every ask only the
       ones newer than the newest held (a minute's overlap catches a write that landed after a later one; ids are never
       counted twice). Asked again within 2 seconds (two tabs), nothing is read. Read again in full every 6 hours, and
       let go after 30 minutes nobody asked;
     - a month that has ended is added up once and kept (aiCallMonths/<YYYY-MM>, a JSON string), so "All recorded" reads
       one document a month, never every call again. Kept only once the month has been over 10 minutes;
       tools/ai-usage-backfill.js removes the months it adds calls to, so they are added up again;
     - event names: only the events shown, only their name field, kept 30 minutes. */
'use strict';

var H = require('./http');
var AC = require('./access-control');
var session = require('./access');
var ledger = require('./ai-ledger');

var VIEWER = String(AC.FIRST_ADMIN).toLowerCase();
var IST_MS = 330 * 60000, DAY_MS = 86400000;
var HORIZON_DAYS = 30;
var OVERLAP_MS = 60 * 1000;
var PAGE = 2000, MAX_PAGES = 100;
var FULL_EVERY_MS = 6 * 3600 * 1000;
var IDLE_MS = 30 * 60 * 1000;
var THROTTLE_MS = 2000;
var FEED = 50, ROWS = 100, NAME_LOOKUPS = 150;
var NAMES_MS = 30 * 60 * 1000;
var MONTH_SETTLE_MS = 10 * 60 * 1000;
var SUMMARY_VERSION = 1;
var CHART_DAYS = 92;
var PERIODS = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', month: 'This month', all: 'All recorded' };

/* the steps, in the words people know them by (the event console's AI usage panel has the first of these) */
var STEP_LABELS = {
  'extract-brief': 'Reading the brief', 'ingest-source': 'Reading reference pages', 'plan-structure': 'Designing the site',
  'generate-content': 'Writing the sections', 'pictures': 'Pictures', 'logo-unit': 'Reading the logo',
  'redesign-section': 'Redesign with AI', 'chat-edit': 'ETB2B AI in the site editor', 'suggest-design': 'Design suggestions',
  'promo-write': 'Promotions copy', 'promo-edit': 'ETB2B AI in posts and mailers', 'promo-ai-fast': 'Mailer studio: quick AI',
  'promo-ai-deep': 'Mailer studio: enhance whole mailer', 'seo-write': 'Search & sharing (SEO)', 'dash-bot': 'ETB2B AI on the dashboard',
  'chat-picture': 'Pictures from ETB2B AI', 'picture-check': 'Checking a picture', 'picture-brief': 'Planning a picture',
  'picture-critic': 'Reviewing a picture', 'picture-edit': 'Editing a picture', 'ai-hero': 'First banner picture',
  'phone-banner': 'Banner for phones', 'share-still': 'Sharing picture', 'deck-photos': 'Reading presentation photos',
  'photo-find': 'Finding speaker photos', 'people-about': 'Speaker and sponsor write-ups', 'people-common': 'Speaker and sponsor FAQs',
  'site-heading': 'Fixing repeated headings', 'site-translate': 'Translating the site', 'event-description': 'Event description',
  'books-analyze': 'Books: reading a reference book', 'books-typography': 'Books: font pairings', 'books-assistant': 'Books: editorial assistant',
  'books-recommend': 'Books: template picks', 'books-publication': 'Books: publication template', 'books-infographic': 'Books: infographic',
  'books-auto-flow': 'Books: Auto-Flow', 'books-auto-flow-text': 'Books: Auto-Flow (rewriting)', 'books-edit-text': 'Books: Edit with AI',
  'books-suggest-layouts': 'Books: layout suggestions'
};
var MODEL_LABELS = { 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5' };

var clock = { now: function () { return Date.now(); } };
function iso(ms) { return new Date(ms).toISOString(); }
function istDayOf(ms) { return new Date(ms + IST_MS).toISOString().slice(0, 10); }
function dayStartIso(day) { return new Date(Date.parse(day + 'T00:00:00Z') - IST_MS).toISOString(); }
function dayAdd(day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10); }
function nextMonth(key) { var y = +key.slice(0, 4), m = +key.slice(5, 7); return m === 12 ? (y + 1) + '-01' : y + '-' + (m < 9 ? '0' : '') + (m + 1); }
function round6(n) { return Math.round((+n || 0) * 1e6) / 1e6; }
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

/* ---------- who ---------- */
function localViewer() {
  if (process.env.K_SERVICE) return '';
  return String(process.env.AI_USAGE_LOCAL_VIEWER || '').trim().toLowerCase();
}
function isViewer(decoded) {
  if (!AC.signedIn(decoded)) return false;
  if (decoded.access && decoded.access.denied) return false;
  var email = String(decoded.email).trim().toLowerCase();
  if (email === VIEWER) return true;
  var local = localViewer();
  return !!local && email === local;
}

/* ---------- adding up ---------- */
function bucket() { return { calls: 0, failed: 0, usd: 0, unpriced: 0, claudeCalls: 0, geminiCalls: 0, claudeIn: 0, claudeOut: 0, geminiIn: 0, geminiOut: 0, pictures: 0 }; }
function addTo(b, d) {
  b.calls++;
  if (!d.ok) b.failed++;
  if (d.provider === 'claude') {
    b.claudeCalls++; b.claudeIn += d.inputTokens; b.claudeOut += d.outputTokens;
    if (typeof d.usd === 'number') b.usd += d.usd; else b.unpriced++;
  } else {
    b.geminiCalls++; b.geminiIn += d.inputTokens; b.geminiOut += d.outputTokens; b.pictures += d.pictures;
  }
}
function mergeBucket(b, o) { Object.keys(b).forEach(function (k) { b[k] += +(o && o[k]) || 0; }); }
var MAPS = ['byDay', 'byRoute', 'byEvent', 'byUser', 'byModel'];
function emptyAgg() {
  var a = { totals: bucket(), where: { live: 0, local: 0, log: 0 } };
  MAPS.forEach(function (m) { a[m] = Object.create(null); });
  return a;
}
function modelKey(d) { return d.provider + '|' + (d.model || '?' + d.kind); }
function aggregate(docs) {
  var a = emptyAgg();
  docs.forEach(function (d) {
    addTo(a.totals, d);
    [['byDay', d.day], ['byRoute', d.route], ['byEvent', d.eventId], ['byUser', d.user], ['byModel', modelKey(d)]].forEach(function (p) {
      addTo(a[p[0]][p[1]] || (a[p[0]][p[1]] = bucket()), d);
    });
    a.where[d.where] = (a.where[d.where] || 0) + 1;
  });
  return a;
}
function mergeAgg(a, o) {
  if (!o) return a;
  mergeBucket(a.totals, o.totals);
  MAPS.forEach(function (m) {
    Object.keys(o[m] || {}).forEach(function (k) { mergeBucket(a[m][k] || (a[m][k] = bucket()), o[m][k]); });
  });
  Object.keys(o.where || {}).forEach(function (k) { a.where[k] = (a.where[k] || 0) + (+o.where[k] || 0); });
  return a;
}

/* ---------- reading ---------- */
function compact(id, d) {
  var code = String(d.code || 'ok');
  return {
    id: id, at: ledger.isoOf(d.at), day: String(d.day || ledger.istDay(d.at)), provider: d.provider === 'gemini' ? 'gemini' : 'claude',
    model: String(d.model || ''), kind: d.kind === 'image' ? 'image' : 'json', route: String(d.route || ''), eventId: String(d.eventId || ''),
    user: String(d.user || ''), inputTokens: +d.inputTokens || 0, outputTokens: +d.outputTokens || 0, pictures: +d.pictures || 0,
    usd: typeof d.usd === 'number' && isFinite(d.usd) ? d.usd : null, ms: +d.ms || 0,
    ok: d.ok === true || (d.ok == null && code === 'ok'), code: code, where: d.where === 'live' || d.where === 'log' ? d.where : 'local'
  };
}
function byAt(x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); }
/* the calls with fromIso <= at (< toIso), oldest first, a page at a time */
function readRange(db, col, fromIso, toIso) {
  var out = [], pages = 0;
  function page(after) {
    var q = db.collection(col).where('at', '>=', fromIso);
    if (toIso) q = q.where('at', '<', toIso);
    q = q.orderBy('at');
    if (after) q = q.startAfter(after);
    return q.limit(PAGE).get().then(function (snap) {
      snap.docs.forEach(function (s) { out.push(compact(s.id, s.data() || {})); });
      pages++;
      if (snap.docs.length === PAGE && pages < MAX_PAGES) return page(snap.docs[snap.docs.length - 1]);
      return out;
    });
  }
  return page(null);
}
function firstAt(db, col) {
  return db.collection(col).orderBy('at').limit(1).get().then(function (snap) {
    var s = snap.docs[0];
    return s ? ledger.isoOf((s.data() || {}).at) || null : null;
  });
}

/* the last 31 days, held here (READS above) */
var cache = null, releaseTimer = null;
function release() { cache = null; months = null; names = null; }
function keepAlive() {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(release, IDLE_MS);
  if (releaseTimer && typeof releaseTimer.unref === 'function') releaseTimer.unref();
}
function refresh(db, nowMs) {
  var col = ledger.callsCol();
  if (!cache || cache.db !== db || cache.col !== col) {
    cache = { db: db, col: col, fromIso: '', docs: [], byId: Object.create(null), loadedAt: 0, checkedAt: 0, usedAt: 0, firstAt: null, pending: null };
  }
  var c = cache;
  if (c.pending) return c.pending;
  var horizon = dayStartIso(dayAdd(istDayOf(nowMs), -HORIZON_DAYS));
  var full = !c.loadedAt || nowMs - c.loadedAt > FULL_EVERY_MS || nowMs - c.usedAt > IDLE_MS;
  c.usedAt = nowMs;
  keepAlive();
  if (!full && nowMs - c.checkedAt < THROTTLE_MS) return Promise.resolve(c);
  var newest = c.docs.length ? c.docs[c.docs.length - 1].at : '';
  var since = full || !newest ? horizon : iso(Math.max(Date.parse(newest) - OVERLAP_MS, Date.parse(horizon)));
  var p = Promise.all([readRange(db, col, since, ''), full ? firstAt(db, col) : Promise.resolve(c.firstAt)]).then(function (got) {
    if (full) { c.docs = []; c.byId = Object.create(null); c.fromIso = horizon; c.loadedAt = nowMs; c.firstAt = got[1]; }
    var added = false;
    got[0].forEach(function (d) {
      if (!d.at || own(c.byId, d.id)) return;
      c.byId[d.id] = d; c.docs.push(d); added = true;
    });
    if (added) c.docs.sort(byAt);
    /* the window moves on with the days */
    if (horizon > c.fromIso) {
      var cut = 0;
      while (cut < c.docs.length && c.docs[cut].at < horizon) { delete c.byId[c.docs[cut].id]; cut++; }
      if (cut) c.docs = c.docs.slice(cut);
      c.fromIso = horizon;
    }
    if (c.docs.length && (!c.firstAt || c.docs[0].at < c.firstAt)) c.firstAt = c.docs[0].at;
    c.checkedAt = nowMs;
    c.pending = null;
    return c;
  }, function (err) { c.pending = null; throw err; });
  c.pending = p;
  return p;
}

/* a month that has ended, added up once (READS above) */
var months = null;
function monthAgg(db, key, nowMs) {
  var col = ledger.monthsCol();
  if (!months || months.db !== db || months.col !== col) months = { db: db, col: col, map: Object.create(null) };
  var M = months, hit = M.map[key];
  if (hit && nowMs < hit.until) return Promise.resolve(hit.agg);
  var startIso = dayStartIso(key + '-01'), endIso = dayStartIso(nextMonth(key) + '-01');
  var settleAt = Date.parse(endIso) + MONTH_SETTLE_MS, settled = nowMs >= settleAt;
  var ref = db.collection(col).doc(key);
  return ref.get().then(function (snap) {
    var v = snap && snap.exists ? (snap.data() || {}) : null;
    if (v && v.v === SUMMARY_VERSION && typeof v.data === 'string' && String(v.computedAt || '') >= iso(Date.parse(endIso) + MONTH_SETTLE_MS)) {
      try { var kept = mergeAgg(emptyAgg(), JSON.parse(v.data)); M.map[key] = { agg: kept, until: nowMs + FULL_EVERY_MS }; return kept; } catch (e) { /* added up again below */ }
    }
    return readRange(db, ledger.callsCol(), startIso, endIso).then(function (list) {
      var agg = aggregate(list);
      /* a month only just over is held here until it has settled, then added up once more and kept */
      M.map[key] = { agg: agg, until: settled ? nowMs + FULL_EVERY_MS : settleAt };
      if (settled) {
        Promise.resolve().then(function () {
          return ref.set({ v: SUMMARY_VERSION, month: key, from: startIso, to: endIso, calls: agg.totals.calls, computedAt: iso(nowMs), data: JSON.stringify(agg) });
        }).catch(function (err) { console.error('ai-usage: the total of ' + key + ' could not be kept — ' + (err && err.message)); });
      }
      return agg;
    });
  });
}
function closedMonths(firstDay, thisMonth) {
  var out = [];
  if (!firstDay) return out;
  for (var k = firstDay.slice(0, 7); k < thisMonth && out.length < 600; k = nextMonth(k)) out.push(k);
  return out;
}

/* event names, only the ones shown (READS above) */
var names = null;
var EVENT_ID = /^[A-Za-z0-9_-]{1,120}$/;
function eventNames(db, ids, nowMs) {
  if (!names || names.db !== db) names = { db: db, map: Object.create(null) };
  var N = names;
  function lookup(id) { return N.map[id] ? N.map[id].name : ''; }
  var want = ids.filter(function (id) { return EVENT_ID.test(id) && !(N.map[id] && nowMs - N.map[id].at < NAMES_MS); }).slice(0, NAME_LOOKUPS);
  if (!want.length) return Promise.resolve(lookup);
  var refs = want.map(function (id) { return db.collection('events').doc(id); });
  var read = typeof db.getAll === 'function' ? db.getAll.apply(db, refs.concat([{ fieldMask: ['name'] }]))
    : Promise.all(refs.map(function (r) { return r.get(); }));
  return Promise.resolve(read).then(function (snaps) {
    (snaps || []).forEach(function (s, i) {
      var d = s && s.exists ? (s.data() || {}) : {};
      N.map[want[i]] = { name: String(d.name || '').slice(0, 160), at: nowMs };
    });
    return lookup;
  }, function (err) {
    console.error('ai-usage: event names could not be read — ' + (err && err.message));
    return lookup;
  });
}

/* ---------- the answer ---------- */
function totalsOut(b) {
  b = b || bucket();
  return {
    calls: b.calls, failed: b.failed, usd: round6(b.usd), unpriced: b.unpriced, pictures: b.pictures,
    inputTokens: b.claudeIn + b.geminiIn, outputTokens: b.claudeOut + b.geminiOut,
    claude: { calls: b.claudeCalls, usd: round6(b.usd), inputTokens: b.claudeIn, outputTokens: b.claudeOut, unpriced: b.unpriced },
    gemini: { calls: b.geminiCalls, inputTokens: b.geminiIn, outputTokens: b.geminiOut, pictures: b.pictures }
  };
}
function rowOut(id, b, extra) {
  return Object.assign({ id: id, calls: b.calls, failed: b.failed, usd: round6(b.usd), unpriced: b.unpriced, claudeCalls: b.claudeCalls,
    geminiCalls: b.geminiCalls, inputTokens: b.claudeIn + b.geminiIn, outputTokens: b.claudeOut + b.geminiOut, pictures: b.pictures }, extra || {});
}
function biggestFirst(x, y) { return (y.usd - x.usd) || (y.calls - x.calls) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); }
function rowsOf(map, extraOf) {
  var all = Object.keys(map).map(function (k) { return rowOut(k, map[k], extraOf ? extraOf(k) : null); }).sort(biggestFirst);
  return { rows: all.slice(0, ROWS), more: Math.max(0, all.length - ROWS) };
}
function stepLabel(route) { return own(STEP_LABELS, route) ? STEP_LABELS[route] : route; }
function modelOf(key) {
  var bar = key.indexOf('|'), provider = key.slice(0, bar), model = key.slice(bar + 1);
  if (model.charAt(0) === '?') {
    return { provider: provider, model: '', label: (provider === 'gemini' ? 'Gemini' : 'Claude') + (model === '?image' ? ' pictures' : ' words') + ' (model not in the log)' };
  }
  return { provider: provider, model: model, label: MODEL_LABELS[model] || model };
}
function periodOf(v) { return own(PERIODS, v) ? v : 'today'; }
function rangeOf(period, today, firstDay) {
  if (period === '7d') return { from: dayAdd(today, -6), to: today };
  if (period === '30d') return { from: dayAdd(today, -29), to: today };
  if (period === 'month') return { from: today.slice(0, 8) + '01', to: today };
  if (period === 'all') return { from: firstDay && firstDay < today ? firstDay : today, to: today };
  return { from: today, to: today };
}
/* the bars: one a day, or one a month for a long range */
function chartOf(agg, from, to) {
  var days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  if (days <= CHART_DAYS) {
    var bars = [];
    for (var d = from; d <= to; d = dayAdd(d, 1)) bars.push(rowOut(d, agg.byDay[d] || bucket()));
    return { unit: 'day', bars: bars };
  }
  var byMonth = Object.create(null);
  Object.keys(agg.byDay).forEach(function (day) { mergeBucket(byMonth[day.slice(0, 7)] || (byMonth[day.slice(0, 7)] = bucket()), agg.byDay[day]); });
  var out = [];
  for (var k = from.slice(0, 7); k <= to.slice(0, 7); k = nextMonth(k)) out.push(rowOut(k, byMonth[k] || bucket()));
  return { unit: 'month', bars: out };
}

function report(db, q, nowMs) {
  var period = periodOf(q.get('period'));
  return refresh(db, nowMs).then(function (c) {
    var today = istDayOf(nowMs), thisMonth = today.slice(0, 7), monthFrom = thisMonth + '-01';
    var firstDay = c.firstAt ? ledger.istDay(c.firstAt) : '';
    var newest = c.docs.length ? c.docs[c.docs.length - 1] : null;
    var v = [c.docs.length, newest ? newest.id : '', c.firstAt || '', today, period].join('|');
    if (q.get('v') === v) return { unchanged: true, v: v, now: iso(nowMs) };
    var range = rangeOf(period, today, firstDay);
    var todayAgg = aggregate(c.docs.filter(function (d) { return d.day === today; }));
    var thisMonthAgg = aggregate(c.docs.filter(function (d) { return d.day >= monthFrom && d.day <= today; }));
    var chosen = period === 'all'
      ? Promise.all(closedMonths(firstDay, thisMonth).map(function (k) { return monthAgg(db, k, nowMs); })).then(function (list) {
        var a = mergeAgg(emptyAgg(), thisMonthAgg);
        list.forEach(function (x) { mergeAgg(a, x); });
        return a;
      })
      : Promise.resolve(aggregate(c.docs.filter(function (d) { return d.day >= range.from && d.day <= range.to; })));
    return chosen.then(function (agg) {
      var feed = c.docs.slice(-FEED).reverse();
      var events = rowsOf(agg.byEvent);
      var ids = events.rows.map(function (r) { return r.id; }).concat(feed.map(function (d) { return d.eventId; }))
        .filter(function (id, i, a) { return id && a.indexOf(id) === i; });
      return eventNames(db, ids, nowMs).then(function (nameOf) {
        events.rows.forEach(function (r) { r.name = r.id ? nameOf(r.id) : ''; });
        var steps = rowsOf(agg.byRoute, function (k) { return { label: stepLabel(k) }; });
        var people = rowsOf(agg.byUser);
        var models = rowsOf(agg.byModel, modelOf);
        return {
          v: v, now: iso(nowMs), today: today,
          period: { id: period, label: PERIODS[period], from: range.from, to: range.to },
          empty: !c.firstAt && !c.docs.length,
          recordedSince: c.firstAt || null,
          todayTotals: totalsOut(todayAgg.totals), monthTotals: totalsOut(thisMonthAgg.totals), totals: totalsOut(agg.totals),
          where: agg.where,
          chart: chartOf(agg, range.from, range.to),
          byStep: steps.rows, byEvent: events.rows, byPerson: people.rows, byModel: models.rows,
          more: { steps: steps.more, events: events.more, people: people.more, models: models.more },
          feed: feed.map(function (d) {
            var m = modelOf(modelKey(d));
            return { id: d.id, at: d.at, user: d.user, eventId: d.eventId, eventName: d.eventId ? nameOf(d.eventId) : '', route: d.route,
              step: stepLabel(d.route), provider: d.provider, model: d.model, modelLabel: m.label, kind: d.kind,
              inputTokens: d.inputTokens, outputTokens: d.outputTokens, pictures: d.pictures, usd: d.usd,
              ok: d.ok, code: d.code, where: d.where, ms: d.ms };
          })
        };
      });
    });
  });
}

/* ---------- the route ---------- */
function firebase() {
  try { var fb = require('./firebase').getFirebase(); return fb && !fb.error && fb.db && fb.auth ? fb : null; } catch (e) { return null; }
}
/* -> Promise<decoded, with .access> for a sign-in the access list lets in, or null for anything else */
function callerOf(fb, token) {
  return session.verifySession(fb.auth, token).then(function (decoded) {
    return AC.readConfig(fb).then(function (cfg) {
      var access = AC.accessOf(cfg, decoded);
      if (access.denied) return null;
      decoded.access = access;
      return decoded;
    });
  }).catch(function () { return null; });
}
function handle(req, res) {
  var path = String(req.url || '').split('?')[0];
  function absent() { H.sendJson(res, 404, { error: 'No such endpoint: ' + req.method + ' ' + path }); }
  var token = req.method === 'GET' ? (H.bearerToken(req) || H.sessionCookieToken(req)) : '';
  if (!token) return absent();
  var fb = firebase();
  if (!fb) return absent();
  callerOf(fb, token).then(function (decoded) {
    /* someone with Books only is refused here as by every route that is not Books' (http.js checkCaller), and as the
       gate refuses them any /api/ address at all, one that does not exist included (lib/access.js toBooks) */
    if (decoded && AC.booksOnly(decoded.access)) {
      return H.sendJson(res, 403, { error: AC.refusedSentence(decoded.access, 'viewer'), code: 'books-only', role: decoded.access.role });
    }
    if (!decoded || !isViewer(decoded)) return absent();
    var q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
    return report(fb.db, q, clock.now()).then(function (out) { H.sendJson(res, 200, out); }, function (err) {
      console.error('ai-usage: the usage could not be read — ' + (err && err.stack || err));
      H.sendJson(res, 500, { error: 'The usage could not be read just now. The page tries again by itself.', code: 'unavailable' });
    });
  }).catch(function (err) {
    console.error('ai-usage: ' + (err && err.stack || err));
    if (!res.headersSent) absent();
  });
}

module.exports = {
  handle: handle, isViewer: isViewer, VIEWER: VIEWER, STEP_LABELS: STEP_LABELS, PERIODS: PERIODS,
  _test: {
    aggregate: aggregate, mergeAgg: mergeAgg, emptyAgg: emptyAgg, report: report, refresh: refresh, monthAgg: monthAgg, rangeOf: rangeOf,
    closedMonths: closedMonths, dayStartIso: dayStartIso, istDayOf: istDayOf, release: release,
    setClock: function (fn) { clock.now = fn || function () { return Date.now(); }; },
    cache: function () { return cache; },
    CONST: { OVERLAP_MS: OVERLAP_MS, THROTTLE_MS: THROTTLE_MS, FULL_EVERY_MS: FULL_EVERY_MS, HORIZON_DAYS: HORIZON_DAYS, FEED: FEED, MONTH_SETTLE_MS: MONTH_SETTLE_MS }
  }
};
