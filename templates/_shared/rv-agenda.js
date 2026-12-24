/* RevampAgenda — the agenda of a published or previewed site, for the visitor (the owner, 5 Dec 2026).

   Nothing here is set up by anyone: it follows from what Content › Agenda holds. It works on the sessions an
   agenda is drawn with where they carry their start — data-rv-start, written by the server and the site editor
   (templates/_shared/rv-records.js markSession) — and does nothing on any other page: a site saved before those
   marks, a real template's own agenda, an imported page. The publish transform loads it only on a page that has
   them (functions/lib/api.js AGENDA_MARK), with rv-agenda.css.

     what it reads, on each session card (an element with data-rv-repeat-template="sessions" or data-rv-item="sessions")
       data-rv-start   "09:30", or "" for a session with no start        (always there: it is how a card is known)
       data-rv-end     "10:15"                                           (an end before the start is the next day)
       data-rv-date    "2027-06-22", the date of the session's day
       data-rv-room    "Hall A"
       data-rv-day     the session's day (the day tabs' own mark, templates/_shared/et-runtime.js sessionDays)
     and of the event, in #rv-site-config: agenda { start, end, tzOffsetMin } — the event's first and last day, for
     sessions whose day has no date, and its time zone as minutes ahead of UTC (India, 330, when it names none).

     what it does
       1. Today's day.   During the event, the day tabs (et-runtime.js makes them when an agenda has more than one
                         day; every day stays in the page) open on the day of today, not on the first.
       2. Now and next.  From the event's first day to the end of its last session, a session that is on says
                         "Happening now" and the one that starts next "Up next", checked again each minute; while a
                         session is on, a "Jump to now" link above the agenda leads to it. Before and after the
                         event nothing is shown.
       3. Rooms.         When the sessions name more than one room: "All" and one chip per room above the agenda.
                         A session with no room (a keynote, a break) shows under every room.

   With no JavaScript the page is the saved page: every day and every session on show. Never while the page is
   being edited (<html data-rv-editing>). Everything it adds is marked data-rv-runtime and is never saved.
   Plain ES5, no dependencies. In Node (the tests) module.exports is { create, … }; in a browser it starts itself
   and window.RevampAgenda is { refresh }. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RevampAgenda = api.create(root).start();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MIN = 60000, DAY = 86400000, INDIA = 330, NO_END_MIN = 60;
  var CARDS = '[data-rv-repeat-template="sessions"][data-rv-start], [data-rv-item="sessions"][data-rv-start]';
  var WORDS = { now: 'Happening now', next: 'Up next', jump: 'Jump to now', all: 'All', rooms: 'Show sessions by room', none: 'No sessions in this room on this day.' };
  /* A site in more than one language (functions/lib/site-lang.js): a language's page says <html data-rv-lang="hi">, and
     these words, which this file writes itself, are then in that language where there is a table for it (as
     rv-after.js's). The main language's page has no such mark and everything is as it was. */
  var WORDS_LANG = {
    hi: { now: 'अभी चल रहा है', next: 'इसके बाद', jump: 'अभी वाले सत्र पर जाएँ', all: 'सभी', rooms: 'कक्ष के अनुसार सत्र दिखाएँ', none: 'इस दिन इस कक्ष में कोई सत्र नहीं है।' }
  };
  function wordsFor(code) {
    var t = code && Object.prototype.hasOwnProperty.call(WORDS_LANG, code) ? WORDS_LANG[code] : null, out = {};
    for (var k in WORDS) if (Object.prototype.hasOwnProperty.call(WORDS, k)) out[k] = t && t[k] ? t[k] : WORDS[k];
    return out;
  }

  /* "2027-06-22" -> the day's number (days since 1 Jan 1970), or null when it is not a real date */
  function dayNumber(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Math.round(t / DAY) : null;
  }
  function isoOfDay(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  /* "09:30" -> minutes into the day, or null */
  function minutesOf(hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    return m && +m[1] <= 23 && +m[2] <= 59 ? +m[1] * 60 + +m[2] : null;
  }
  /* the instant a clock time of a day is, on a clock tz minutes ahead of UTC */
  function instant(day, minutes, tz) { return day * DAY + (minutes - tz) * MIN; }
  /* the date it is at an instant, on that clock */
  function dateAt(ms, tz) { return new Date(ms + tz * MIN).toISOString().slice(0, 10); }
  function tzOf(v) { return typeof v === 'number' && isFinite(v) && Math.abs(v) <= 14 * 60 ? v : INDIA; }
  function roomKey(v) { return String(v || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

  /* When each session runs. sessions: [{ day, date, start, end, room }] in page order (day: its day's key) ->
     [{ from, to }] beside them (null for a session with no date or no start), with the agenda's span:
     { times, first, last } — first, the start of its first day; last, the end of its last session (null, null
     when no session has a date).
       - a session whose day has no date takes the event's: its first day when the agenda has one day; day by day
         from it when the agenda has as many days as the event runs; no date otherwise (and never when another
         day of the agenda does have one);
       - an end at or before the start is the next day's (a late session over midnight);
       - with no end, a session runs until the next one of its day starts (in its room, when both name one), else
         for an hour. */
  function schedule(sessions, opts) {
    opts = opts || {};
    var tz = tzOf(opts.tzOffsetMin), days = [], dayAt = {};
    sessions.forEach(function (s) { var k = String(s.day || ''); if (!(k in dayAt)) { dayAt[k] = days.length; days.push(k); } });
    var dated = sessions.some(function (s) { return dayNumber(s.date) != null; });
    var evStart = dayNumber(opts.start), evEnd = dayNumber(opts.end);
    if (evEnd == null || evEnd < evStart) evEnd = evStart;
    function dayOf(s) {
      var n = dayNumber(s.date);
      if (n != null || dated || evStart == null) return n;
      if (days.length === 1) return evStart;
      return days.length === evEnd - evStart + 1 ? evStart + dayAt[String(s.day || '')] : null;
    }
    var first = null, last = null;
    var rows = sessions.map(function (s) {
      var day = dayOf(s), start = minutesOf(s.start), end = minutesOf(s.end);
      if (day == null) return null;
      var open = instant(day, 0, tz);
      if (first == null || open < first) first = open;
      if (start == null) { if (last == null || open + DAY > last) last = open + DAY; return { day: day, from: null, to: null }; }
      var from = instant(day, start, tz), to = end == null ? null : instant(day, end, tz);
      if (to != null && to <= from) to += DAY;
      return { day: day, from: from, to: to, room: roomKey(s.room), key: String(s.day || '') };
    });
    rows.forEach(function (r) {
      if (!r || r.from == null || r.to != null) return;
      var next = null;
      rows.forEach(function (o) {
        if (!o || o === r || o.from == null || o.key !== r.key || o.day !== r.day || o.from <= r.from) return;
        if (r.room && o.room && r.room !== o.room) return;
        if (next == null || o.from < next) next = o.from;
      });
      r.to = next != null ? next : r.from + NO_END_MIN * MIN;
    });
    rows.forEach(function (r) { if (r && r.to != null && (last == null || r.to > last)) last = r.to; });
    return { times: rows.map(function (r) { return r && r.from != null ? { from: r.from, to: r.to } : null; }), first: first, last: last };
  }

  /* What each session says at an instant: 'now', 'next' or '' — all '' before the agenda's first day and from the
     end of its last session. "Up next" is the session that starts soonest (every one that starts with it). */
  function statesAt(plan, now) {
    var out = plan.times.map(function () { return ''; });
    if (plan.first == null || now < plan.first || now >= plan.last) return out;
    var soonest = null;
    plan.times.forEach(function (t, i) {
      if (!t) return;
      if (t.from <= now && now < t.to) out[i] = 'now';
      else if (t.from > now && (soonest == null || t.from < soonest)) soonest = t.from;
    });
    plan.times.forEach(function (t, i) { if (t && t.from === soonest && !out[i]) out[i] = 'next'; });
    return out;
  }

  /* The rooms the chips offer: each room once, as first written, in page order — [] unless there are two or more */
  function roomsOf(names) {
    var seen = {}, out = [];
    names.forEach(function (n) {
      var k = roomKey(n);
      if (!k || seen[k]) return;
      seen[k] = 1;
      out.push({ key: k, name: String(n).replace(/\s+/g, ' ').trim() });
    });
    return out.length > 1 ? out : [];
  }

  function create(win) {
    var doc = win.document, html = doc.documentElement, agendas = [], timer = null, wired = false;
    var W = wordsFor(html && html.getAttribute ? html.getAttribute('data-rv-lang') : '');

    function editing() { return html.hasAttribute('data-rv-editing'); }
    function each(list, fn) { Array.prototype.forEach.call(list, fn); }
    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      n.setAttribute('data-rv-runtime', '');
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    }
    function eventConfig() {
      var holder = doc.getElementById ? doc.getElementById('rv-site-config') : doc.querySelector('#rv-site-config');
      try { var cfg = holder ? JSON.parse(holder.textContent || '{}') : null; return (cfg && cfg.agenda) || {}; } catch (e) { return {}; }
    }
    function isCard(n) {
      return n.nodeType === 1 && n.hasAttribute('data-rv-start') &&
        (n.getAttribute('data-rv-repeat-template') === 'sessions' || n.getAttribute('data-rv-item') === 'sessions');
    }
    function reducedMotion() { return !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); }

    /* ---------- the agendas on the page: one per list of session cards ---------- */
    function find() {
      var lists = [];
      each(doc.querySelectorAll(CARDS), function (card) {
        var list = card.parentNode;
        if (!list || lists.indexOf(list) !== -1 || (card.closest && card.closest('[data-rv-empty]'))) return;
        lists.push(list);
      });
      lists.forEach(function (list) {
        if (agendas.some(function (a) { return a.list === list; })) return;
        var cards = [];
        each(list.children, function (c) { if (isCard(c)) cards.push(c); });
        var cfg = eventConfig();
        var a = { list: list, cards: cards, room: '', states: cards.map(function () { return ''; }), todayDone: false };
        a.tz = tzOf(cfg.tzOffsetMin);
        a.plan = schedule(cards.map(function (c) {
          return { day: c.getAttribute('data-rv-day') || '', date: c.getAttribute('data-rv-date') || '', start: c.getAttribute('data-rv-start') || '',
            end: c.getAttribute('data-rv-end') || '', room: c.getAttribute('data-rv-room') || '' };
        }), { start: cfg.start, end: cfg.end, tzOffsetMin: a.tz });
        a.rooms = roomsOf(cards.map(function (c) { return c.getAttribute('data-rv-room') || ''; }));
        build(a);
        agendas.push(a);
      });
    }

    /* the row above the agenda: "Jump to now" and the room chips. It goes before the day tabs when the page has
       them (et-runtime.js looks for its tabs right before the list, and must go on finding them there). */
    function dayTabs(a) {
      var prev = a.list.previousElementSibling;
      while (prev && prev.hasAttribute('data-rv-agenda-bar')) prev = prev.previousElementSibling;
      return prev && prev.hasAttribute('data-rv-day-tabs') ? prev : null;
    }
    function build(a) {
      var bar = el('div', 'rv-agenda-bar');
      bar.setAttribute('data-rv-agenda-bar', '');
      bar.setAttribute('hidden', '');
      var jump = el('a', 'rv-agenda-jump', W.jump);
      jump.setAttribute('href', '#');
      jump.setAttribute('data-rv-agenda-jump', '');
      jump.setAttribute('hidden', '');
      jump.addEventListener('click', function (e) { e.preventDefault(); jumpToNow(a); });
      bar.appendChild(jump);
      a.bar = bar; a.jump = jump; a.chips = [];
      if (a.rooms.length) {
        var group = el('div', 'rv-agenda-rooms');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', W.rooms);
        [{ key: '', name: W.all }].concat(a.rooms).forEach(function (room) {
          var b = el('button', 'rv-agenda-chip', room.name);
          b.setAttribute('type', 'button');
          b.setAttribute('data-rv-agenda-room', room.key);
          b.setAttribute('aria-pressed', room.key ? 'false' : 'true');
          b.addEventListener('click', function () { chooseRoom(a, room.key); });
          group.appendChild(b);
          a.chips.push(b);
        });
        bar.appendChild(group);
        bar.removeAttribute('hidden');
        /* said when a room has nothing on the day on show */
        var none = el('p', 'rv-agenda-none', W.none);
        none.setAttribute('data-rv-agenda-none', '');
        none.setAttribute('role', 'status');
        none.setAttribute('hidden', '');
        a.none = none;
        if (a.list.nextSibling) a.list.parentNode.insertBefore(none, a.list.nextSibling); else a.list.parentNode.appendChild(none);
      }
      a.list.parentNode.insertBefore(bar, dayTabs(a) || a.list);
    }

    /* ---------- rooms ---------- */
    function chooseRoom(a, key) {
      a.room = key;
      a.chips.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-rv-agenda-room') === key ? 'true' : 'false'); });
      a.cards.forEach(function (c) {
        var room = roomKey(c.getAttribute('data-rv-room'));
        if (key && room && room !== key) c.setAttribute('data-rv-agenda-out', ''); else c.removeAttribute('data-rv-agenda-out');
      });
      noteEmpty(a);
    }
    function noteEmpty(a) {
      if (!a.none) return;
      var shown = a.cards.some(function (c) { return !c.hasAttribute('hidden') && !c.hasAttribute('data-rv-agenda-out'); });
      if (shown || !a.room) a.none.setAttribute('hidden', ''); else a.none.removeAttribute('hidden');
    }

    /* ---------- the day tabs (et-runtime.js): the day of today, the day of a session ---------- */
    function showDayOf(a, card) {
      var tabs = dayTabs(a), panel = card.getAttribute('data-rv-tabpanel');
      if (!tabs || !panel || !card.hasAttribute('hidden')) return;
      each(tabs.querySelectorAll('[data-rv-tab]'), function (t) { if (t.getAttribute('data-rv-tab') === panel && typeof t.click === 'function') t.click(); });
    }
    /* once, when the page opens: never again, so a day the visitor chose stays chosen */
    function showToday(a, now) {
      if (a.todayDone) return;
      var days = {}, count = 0;
      a.cards.forEach(function (c) { var k = c.getAttribute('data-rv-day') || ''; if (!(k in days)) { days[k] = 1; count++; } });
      if (count < 2) { a.todayDone = true; return; }
      if (!dayTabs(a)) return;                       // the tabs are not made yet: asked again at the next check
      a.todayDone = true;
      var today = dayNumber(dateAt(now, a.tz)), mine = null;
      a.cards.forEach(function (c, i) {
        var t = a.plan.times[i];
        if (mine || !t) return;
        if (dayNumber(dateAt(t.from, a.tz)) === today) mine = c;
      });
      if (mine) showDayOf(a, mine);
    }

    /* ---------- now and next ---------- */
    function titleOf(card) {
      var found = null;
      each(card.querySelectorAll('[data-rv-field="title"]'), function (t) { if (!found && !t.hasAttribute('hidden')) found = t; });
      return found || card;
    }
    function mark(card, state) {
      if ((card.getAttribute('data-rv-agenda-state') || '') === state) return;
      each(card.querySelectorAll('[data-rv-agenda-mark]'), function (m) { if (m.parentNode) m.parentNode.removeChild(m); });
      if (!state) { card.removeAttribute('data-rv-agenda-state'); return; }
      card.setAttribute('data-rv-agenda-state', state);
      var badge = el('span', 'rv-agenda-mark rv-agenda-mark-' + state, W[state]);
      badge.setAttribute('data-rv-agenda-mark', state);
      var holder = titleOf(card);
      holder.insertBefore(badge, holder.firstChild);
    }
    function tick(now) {
      if (editing()) return;
      now = typeof now === 'number' ? now : Date.now();
      var live = false;
      agendas.forEach(function (a) {
        showToday(a, now);
        var states = statesAt(a.plan, now);
        a.cards.forEach(function (c, i) { mark(c, states[i]); });
        a.states = states;
        var on = states.indexOf('now') !== -1;
        if (on) a.jump.removeAttribute('hidden'); else a.jump.setAttribute('hidden', '');
        if (on || a.rooms.length) a.bar.removeAttribute('hidden'); else a.bar.setAttribute('hidden', '');
        if (a.plan.last != null && now < a.plan.last) live = true;
        noteEmpty(a);
      });
      /* nothing left to say once every agenda is over */
      if (!live && timer != null) { win.clearInterval(timer); timer = null; }
    }
    /* to the session that is on: its day, its room (the room chosen when it is on there, else every room) */
    function jumpToNow(a) {
      var target = null;
      a.cards.forEach(function (c, i) { if (a.states[i] === 'now' && (!target || (target.hasAttribute('data-rv-agenda-out') && !c.hasAttribute('data-rv-agenda-out')))) target = c; });
      if (!target) return;
      if (target.hasAttribute('data-rv-agenda-out')) chooseRoom(a, '');
      showDayOf(a, target);
      noteEmpty(a);
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      if (target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      if (target.focus) target.focus({ preventScroll: true });
    }

    function refresh(now) {
      if (editing()) return;
      find();
      if (!agendas.length) return;
      tick(now);
      if (wired) return;
      wired = true;
      /* a day chosen in the tabs: the room's "nothing here" line follows */
      function later() { win.setTimeout(function () { agendas.forEach(noteEmpty); }, 0); }
      doc.addEventListener('click', later);
      doc.addEventListener('keydown', later);
      doc.addEventListener('visibilitychange', function () { if (!doc.hidden) tick(); });
      var ends = agendas.some(function (a) { return a.plan.last != null && (typeof now === 'number' ? now : Date.now()) < a.plan.last; });
      if (ends) timer = win.setInterval(function () { tick(); }, MIN);
    }
    function start() {
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { refresh(); });
      else refresh();
      /* the day tabs are another script's: when it ran after this one, today's day is chosen once it has */
      if (win.addEventListener) win.addEventListener('load', function () { refresh(); });
      return { refresh: refresh };
    }
    return { start: start, refresh: refresh };
  }

  return { create: create, schedule: schedule, statesAt: statesAt, roomsOf: roomsOf, dayNumber: dayNumber, dateAt: dateAt, WORDS: WORDS, WORDS_LANG: WORDS_LANG, wordsFor: wordsFor };
});
