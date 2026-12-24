/* node functions/lib/site-agenda.test.js — the agenda of a site, for its visitors (templates/_shared/rv-agenda.js):
     1. when a session runs, and what it says at a given minute: "Happening now", "Up next", nothing before and after
        the event; over midnight; on India time and on another clock; a day with no date; a session with no end;
     2. the rooms the chips offer (only with two or more);
     3. the draw (lib/site-records.js renderRecords, the translators the editor shares): a new draw writes each
        session's start, end, date and room; an agenda nobody changed makes no new version for them; a page that
        has them follows every change of them;
     4. the page: the runtime on a drawn page, on the server's small DOM with a clock of the test's — one day (no
        day is chosen), three days (today's tab during the event), now and next minute by minute, "Jump to now",
        the room chips, nothing while editing, and with no JavaScript everything on show;
     5. the publish transform loads the runtime and its stylesheet only on a page that carries the marks;
     6. the four real templates, and a site saved before the marks, are left exactly as they are.
   No browser, no network. Exits 1 listing every failure. */
'use strict';

var fs = require('fs');
var path = require('path');
var { parseDocument } = require('htmlparser2');
var miniDom = require('./mini-dom');
var SR = require('./site-records');
var RR = require('../../templates/_shared/rv-records.js');
var AG = require('../../templates/_shared/rv-agenda.js');

var ROOT = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
function count(text, needle) { return String(text).split(needle).length - 1; }
function ist(day, hhmm) { return Date.parse(day + 'T' + hhmm + ':00+05:30'); }

/* ===================== 1. when a session runs ===================== */
(function () {
  var one = [{ day: 'd1', date: '2027-06-22', start: '09:30', end: '10:15' }, { day: 'd1', date: '2027-06-22', start: '10:15', end: '11:00' },
    { day: 'd1', date: '2027-06-22', start: '23:30', end: '00:30' }];
  var p = AG.schedule(one, {});
  check('1.1 India time unless the event names another clock: 09:30 is 04:00 UTC', p.times[0].from === Date.parse('2027-06-22T04:00:00Z') && p.times[0].to === Date.parse('2027-06-22T04:45:00Z'), p);
  check('1.2 the agenda runs from the start of its first day to the end of its last session', p.first === ist('2027-06-22', '00:00') && p.last === ist('2027-06-23', '00:30'), p);
  check('1.3 an end before the start is the next day (a late session over midnight)', p.times[2].to === ist('2027-06-23', '00:30'));
  check('1.4 during a session: it is on, the one after it is next', AG.statesAt(p, ist('2027-06-22', '09:40')).join() === 'now,next,');
  check('1.5 the minute a session ends, the next one is on (never two for a handover)', AG.statesAt(p, ist('2027-06-22', '10:15')).join() === ',now,next');
  check('1.6 the morning of the event, before the first session: it is up next', AG.statesAt(p, ist('2027-06-22', '07:00')).join() === 'next,,');
  check('1.7 between sessions: nothing is on, the next one is named', AG.statesAt(p, ist('2027-06-22', '15:00')).join() === ',,next');
  check('1.8 past midnight the late session is still on', AG.statesAt(p, ist('2027-06-23', '00:10')).join() === ',,now');
  check('1.9 the day before the event: nothing', AG.statesAt(p, ist('2027-06-21', '23:59')).join() === ',,');
  check('1.10 once the last session has ended: nothing', AG.statesAt(p, ist('2027-06-23', '00:30')).join() === ',,' && AG.statesAt(p, ist('2027-07-01', '09:40')).join() === ',,');

  var dubai = AG.schedule(one, { tzOffsetMin: 240 });
  check('1.11 an event on another clock (UTC+4): 09:30 there is 05:30 UTC', dubai.times[0].from === Date.parse('2027-06-22T05:30:00Z') &&
    AG.statesAt(dubai, Date.parse('2027-06-22T05:40:00Z'))[0] === 'now' && AG.statesAt(p, Date.parse('2027-06-22T05:40:00Z'))[0] === '');
  check('1.12 a visitor\'s own clock plays no part: the same instant gives the same answer', AG.statesAt(p, Date.parse('2027-06-22T04:10:00Z'))[0] === 'now');
  check('1.13 an offset that is no offset is India', AG.schedule(one, { tzOffsetMin: 'x' }).times[0].from === p.times[0].from && AG.schedule(one, { tzOffsetMin: 5000 }).times[0].from === p.times[0].from);

  var noEnd = AG.schedule([{ day: 'd1', date: '2027-06-22', start: '09:00', end: '', room: 'Hall A' }, { day: 'd1', date: '2027-06-22', start: '09:20', end: '', room: 'Hall B' },
    { day: 'd1', date: '2027-06-22', start: '11:00', end: '', room: 'Hall A' }, { day: 'd1', date: '2027-06-22', start: '', end: '' }], {});
  check('1.14 no end: until the next session of its room starts, else for an hour; no start: no time at all',
    noEnd.times[0].to === ist('2027-06-22', '11:00') && noEnd.times[1].to === ist('2027-06-22', '10:20') && noEnd.times[2].to === ist('2027-06-22', '12:00') && noEnd.times[3] === null, noEnd);
  var twoNext = AG.statesAt(noEnd, ist('2027-06-22', '08:00'));
  check('1.15 one session is up next (the soonest), not every later one', twoNext.join() === 'next,,,');
  var parallel = AG.schedule([{ day: 'd1', date: '2027-06-22', start: '09:00', end: '10:00', room: 'A' }, { day: 'd1', date: '2027-06-22', start: '09:00', end: '10:00', room: 'B' }], {});
  check('1.16 sessions that start together are all up next, and all on', AG.statesAt(parallel, ist('2027-06-22', '08:00')).join() === 'next,next' && AG.statesAt(parallel, ist('2027-06-22', '09:30')).join() === 'now,now');

  /* a day with no date */
  var undated = [{ day: '', date: '', start: '09:30', end: '10:15' }];
  check('1.17 no day and no event date: nothing can be said, at any time', AG.schedule(undated, {}).first === null && AG.statesAt(AG.schedule(undated, {}), ist('2027-06-22', '09:40'))[0] === '');
  check('1.18 one day with no date falls on the event\'s first day', AG.statesAt(AG.schedule(undated, { start: '2027-06-22', end: '2027-06-23' }), ist('2027-06-22', '09:40'))[0] === 'now');
  var twoDays = [{ day: 'a', date: '', start: '09:30', end: '10:15' }, { day: 'b', date: '', start: '09:30', end: '10:15' }];
  var span = AG.schedule(twoDays, { start: '2027-06-22', end: '2027-06-23' });
  check('1.19 as many undated days as the event runs: day by day from its first', AG.statesAt(span, ist('2027-06-23', '09:40')).join() === ',now' && AG.statesAt(span, ist('2027-06-22', '09:40')).join() === 'now,next');
  check('1.20 …but not when the count does not match, or when another day has a date', AG.schedule(twoDays, { start: '2027-06-22', end: '2027-06-24' }).first === null &&
    AG.schedule([twoDays[0], { day: 'b', date: '2027-06-23', start: '09:30', end: '10:15' }], { start: '2027-06-22', end: '2027-06-23' }).times[0] === null);
  check('1.21 a date that is no date is no date', AG.dayNumber('2027-02-30') === null && AG.dayNumber('22 June 2027') === null && AG.dayNumber('2028-02-29') !== null);
  check('1.22 the date it is in India: 18:30 UTC is already the next day', AG.dateAt(Date.parse('2027-06-22T18:29:00Z'), 330) === '2027-06-22' && AG.dateAt(Date.parse('2027-06-22T18:30:00Z'), 330) === '2027-06-23');
})();

/* ===================== 2. rooms ===================== */
(function () {
  check('2.1 no room, or one room: no chips', AG.roomsOf(['', '', '']).length === 0 && AG.roomsOf(['Hall A', 'hall a ', '']).length === 0);
  var two = AG.roomsOf(['Hall A', '', 'Hall B', 'HALL  A', 'Hall B']);
  check('2.2 two rooms or more: each once, as first written, in page order', two.length === 2 && two[0].name === 'Hall A' && two[1].name === 'Hall B', two);
})();

/* ===================== 3. the draw ===================== */
var SESSION_MODEL = '<article class="row" data-rv-repeat-template="sessions"><div class="time" data-rv-field="time">00:00 AM – 00:00 AM</div><h3 data-rv-field="title">Session title goes here</h3>' +
  '<p class="meta"><span data-rv-field="speakers">Speaker names</span></p></article>';
function sitePage(sessions, tabs) {
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Site</title></head><body style="--theme-color:#123456">' +
    '<nav data-rv-section="nav" data-rv-key="nav"><a href="#agenda">Agenda</a></nav>' +
    '<section data-rv-section="agenda" data-rv-key="agenda" id="agenda"><h2>Agenda</h2>' + (tabs || '') + '<div class="timeline">' + (sessions || SESSION_MODEL) + '</div></section>' +
    '<footer data-rv-section="footer" data-rv-key="footer"><p>© 2027</p></footer></body></html>';
}
function rows(sessions, days) { return { speakers: [], sessions: sessions, 'agenda-groups': days || [], faqs: [], partners: [], contacts: [], gallery: [] }; }
var DAYS3 = [{ id: 'd1', name: 'Day 1', date: '2027-06-22', order: 0 }, { id: 'd2', name: 'Day 2', date: '2027-06-23', order: 1 }, { id: 'd3', name: 'Day 3', date: '2027-06-24', order: 2 }];
var THREE = [
  { id: 's1', title: 'Opening keynote', start: '09:30', end: '10:15', groupId: 'd1', room: '' },
  { id: 's2', title: 'Cloud at scale', start: '10:30', end: '11:15', groupId: 'd1', room: 'Hall A' },
  { id: 's3', title: 'Security clinic', start: '10:30', end: '11:15', groupId: 'd1', room: 'Hall B' },
  { id: 's4', title: 'Day two keynote', start: '09:30', end: '10:15', groupId: 'd2', room: 'Hall A' },
  { id: 's5', title: 'Data workshop', start: '10:30', end: '12:00', groupId: 'd2', room: 'Hall B' },
  { id: 's6', title: 'Closing party', start: '22:00', end: '01:00', groupId: 'd3', room: 'Hall A' }
];
var drawn = SR.renderRecords(sitePage(), rows(THREE, DAYS3));
(function () {
  var cards = drawn.html.match(/<article[^>]*>/g) || [];
  check('3.1 a new draw writes each session\'s start, end, date and room, after the marks a card always had', cards.length === 6 &&
    cards[1] === '<article class="row" data-rv-repeat-template="sessions" data-rv-day="d1" data-rv-day-name="Day 1" data-rv-day-date="22 June 2027" data-rv-filled="" data-rv-id="s2" data-rv-start="10:30" data-rv-end="11:15" data-rv-date="2027-06-22" data-rv-room="Hall A">', cards[1]);
  check('3.2 a session with no room carries no room', /data-rv-id="s1" data-rv-start="09:30" data-rv-end="10:15" data-rv-date="2027-06-22">/.test(cards[0]), cards[0]);
  var short = RR.translate.sessions([{ id: 'x', title: 'T', start: '9:30', end: '9:75', groupId: 'd1' }], DAYS3, [])[0];
  check('3.2b "9:30" is written "09:30"; an end that is no time of day is none', short.startAt === '09:30' && short.endAt === '' && short.dayIso === '2027-06-22', short);
  check('3.3 the same records drawn again change nothing', SR.renderRecords(drawn.html, rows(THREE, DAYS3)).changed === false);

  /* a page saved before the marks: the same cards without them */
  var old = drawn.html.replace(/ data-rv-(start|end|date|room)="[^"]*"/g, '');
  check('3.4 (the page of before: no card carries a mark)', old.indexOf('data-rv-start') === -1 && old !== drawn.html);
  var kept = SR.renderRecords(old, rows(THREE, DAYS3));
  check('3.5 an agenda nobody changed makes no new version for the marks alone', kept.changed === false && kept.html === old);
  var moved = THREE.map(function (s) { return s.id === 's2' ? Object.assign({}, s, { start: '10:45' }) : s; });
  var after = SR.renderRecords(old, rows(moved, DAYS3));
  check('3.6 its next change brings the marks, on every session of the list', after.changed && count(after.html, 'data-rv-start="') === 6 && after.html.indexOf('data-rv-id="s2" data-rv-start="10:45"') !== -1);

  /* a page that has the marks follows every change of them, shown in a field of the design or not */
  var reroomed = THREE.map(function (s) { return s.id === 's2' ? Object.assign({}, s, { room: 'Hall C' }) : s; });
  var r = SR.renderRecords(drawn.html, rows(reroomed, DAYS3));
  check('3.7 a room changed (this design shows no room): the mark follows', r.changed && r.html.indexOf('data-rv-id="s2" data-rv-start="10:30" data-rv-end="11:15" data-rv-date="2027-06-22" data-rv-room="Hall C"') !== -1);
  var noRoom = THREE.map(function (s) { return s.id === 's2' ? Object.assign({}, s, { room: '' }) : s; });
  var r2 = SR.renderRecords(drawn.html, rows(noRoom, DAYS3));
  check('3.8 a room taken away: its mark goes', r2.changed && /data-rv-id="s2" data-rv-start="10:30" data-rv-end="11:15" data-rv-date="2027-06-22">/.test(r2.html));
  var bad = SR.renderRecords(sitePage(), rows([{ id: 'x', title: 'Lunch', start: 'noon', end: '25:00', groupId: 'nope', room: '  ' }], DAYS3));
  check('3.9 a start that is no time of day, a day that is none: the card is marked with nothing to read', /data-rv-id="x" data-rv-start="">/.test(bad.html), bad.html.match(/<article[^>]*>/));
  check('3.10 the rest of the page keeps its bytes', drawn.html.indexOf('<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Site</title></head><body style="--theme-color:#123456"><nav data-rv-section="nav" data-rv-key="nav"><a href="#agenda">Agenda</a></nav>') === 0);

  /* the editor draws with the same rule */
  var ui = read('editor-template-ui.js');
  check('3.11 the site editor writes the marks with the server\'s own rule (rv-records.js markSession)',
    /if \(kind === 'sessions' && RevampRecords\.markSession\) \{\s*RevampRecords\.markSession\(item, function \(name, value\) \{ clone\.setAttribute\(name, value\); \}, function \(name\) \{ clone\.removeAttribute\(name\); \}\);/.test(ui) &&
    /RR\.markSession\(item, function \(name, value\) \{ clone\.attribs\[name\] = value; \}, function \(name\) \{ delete clone\.attribs\[name\]; \}\)/.test(read('functions/lib/site-records.js')));
  var seen = /var SEEN_PARTS = '([^']*)';[\s\S]*?function pageSeen\(root\) \{[\s\S]*?\n  \}/.exec(ui);
  check('3.12 …and they are no part of what a visitor sees there: opening a site makes no update for them', !!seen && !/data-rv-(start|end|date|room)\b/.test(seen[0]), seen && seen[0].slice(0, 200));
  var got = {};
  RR.markSession({ startAt: '09:30', endAt: '', dayIso: '2027-06-22', room: ' Hall  A ' }, function (n, v) { got[n] = v; }, function (n) { got[n] = null; });
  check('3.13 markSession: the start always, the others only when there are any; a room\'s spaces tidied',
    JSON.stringify(got) === JSON.stringify({ 'data-rv-start': '09:30', 'data-rv-end': null, 'data-rv-date': '2027-06-22', 'data-rv-room': 'Hall A' }), got);
})();

/* ===================== 4. the page ===================== */
/* The server's small DOM with what a runtime needs on top: listeners, click, focus. */
function pageOf(html, now) {
  var doc = miniDom.wrapDocument(parseDocument(html, { lowerCaseTags: false, lowerCaseAttributeNames: false }));
  var El = Object.getPrototypeOf(doc.createElement('i')), log = { focused: null, scrolled: null, timers: [], cleared: 0 };
  var listeners = new WeakMap(), docListeners = {};
  if (!El.addEventListener) {
    El.addEventListener = function (type, fn) { var all = this.__ls || (this.__ls = {}); (all[type] || (all[type] = [])).push(fn); };
    El.click = function () {
      var e = { type: 'click', target: this, button: 0, defaultPrevented: false, preventDefault: function () { e.defaultPrevented = true; } };
      for (var n = this; n && n.nodeType === 1; n = n.parentElement) ((n.__ls && n.__ls.click) || []).slice().forEach(function (fn) { fn.call(n, e); });
      ((this.ownerDocument.__ls && this.ownerDocument.__ls.click) || []).slice().forEach(function (fn) { fn(e); });
    };
    El.focus = function () { this.ownerDocument.__log.focused = this; };
    El.scrollIntoView = function (o) { this.ownerDocument.__log.scrolled = { el: this, how: o }; };
  }
  doc.__log = log;
  doc.addEventListener = function (type, fn) { var all = doc.__ls || (doc.__ls = {}); (all[type] || (all[type] = [])).push(fn); };
  doc.readyState = 'complete';
  if (!doc.getElementById) doc.getElementById = function (id) { return doc.querySelector('#' + id); };
  var win = { document: doc, setTimeout: function (fn) { fn(); return 1; }, setInterval: function (fn, ms) { log.timers.push({ fn: fn, ms: ms }); return log.timers.length; },
    clearInterval: function () { log.cleared++; }, addEventListener: function () {}, matchMedia: function () { return { matches: log.reduced === true }; } };
  var agenda = AG.create(win);
  void listeners; void docListeners;
  return { doc: doc, win: win, log: log, agenda: agenda, refresh: function (t) { agenda.refresh(t == null ? now : t); },
    cards: function () { return doc.querySelectorAll('[data-rv-repeat-template="sessions"]'); },
    state: function () { return Array.prototype.map.call(doc.querySelectorAll('[data-rv-repeat-template="sessions"]'), function (c) { return c.getAttribute('data-rv-agenda-state') || '-'; }).join(' '); },
    shown: function () { return Array.prototype.filter.call(doc.querySelectorAll('[data-rv-repeat-template="sessions"]'), function (c) { return !c.hasAttribute('hidden') && !c.hasAttribute('data-rv-agenda-out'); })
      .map(function (c) { return c.getAttribute('data-rv-id'); }).join(' '); } };
}
/* the day tabs as the page's own runtime makes them (templates/_shared/et-runtime.js sessionDays and selectTab): a
   row right before the list, one tab per day, every session its day's panel, the first day on show */
function withDayTabs(p) {
  var doc = p.doc, list = doc.querySelector('.timeline'), cards = p.cards(), seen = {}, days = [];
  Array.prototype.forEach.call(cards, function (c) { var k = c.getAttribute('data-rv-day') || ''; if (seen[k] == null) { seen[k] = days.length; days.push(k); } });
  var bar = doc.createElement('div');
  bar.setAttribute('data-rv-day-tabs', ''); bar.setAttribute('data-rv-runtime', ''); bar.setAttribute('role', 'tablist');
  function select(i) {
    Array.prototype.forEach.call(bar.children, function (b, j) { b.setAttribute('aria-selected', i === j ? 'true' : 'false'); });
    Array.prototype.forEach.call(cards, function (c) { if (c.getAttribute('data-rv-tabpanel') === 'session-days-0:' + i) c.removeAttribute('hidden'); else c.setAttribute('hidden', ''); });
  }
  days.forEach(function (d, i) {
    var b = doc.createElement('button');
    b.setAttribute('role', 'tab'); b.setAttribute('data-rv-tab', 'session-days-0:' + i);
    b.addEventListener('click', function () { select(i); });
    bar.appendChild(b);
  });
  Array.prototype.forEach.call(cards, function (c) { c.setAttribute('data-rv-tabpanel', 'session-days-0:' + seen[c.getAttribute('data-rv-day') || '']); });
  list.parentNode.insertBefore(bar, list);
  select(0);
  p.tabs = function () { return Array.prototype.map.call(bar.children, function (b) { return b.getAttribute('aria-selected') === 'true' ? 'on' : 'off'; }).join(' '); };
  p.tab = function (i) { bar.children[i].click(); };
  return p;
}
function config(agenda) { return '<script id="rv-site-config" type="application/json">' + JSON.stringify({ eventId: 'e', mode: 'live', agenda: agenda || {} }) + '</script></body>'; }

(function () {
  /* ---- one day, one room ---- */
  var oneDay = SR.renderRecords(sitePage(), rows([
    { id: 'a', title: 'Opening keynote', start: '09:30', end: '10:15', groupId: 'd1', room: 'Hall A' },
    { id: 'b', title: 'Fireside chat', start: '10:15', end: '11:00', groupId: 'd1', room: 'Hall A' }], [DAYS3[0]])).html.replace('</body>', config());
  var p = pageOf(oneDay, ist('2027-06-21', '12:00'));
  var before = p.doc.querySelector('#agenda').outerHTML;
  p.refresh();
  var bar = p.doc.querySelector('[data-rv-agenda-bar]');
  check('4.1 one day, one room, the day before the event: nothing is shown (the row is there, hidden, marked as the runtime\'s)', !!bar && bar.hasAttribute('hidden') && bar.hasAttribute('data-rv-runtime') &&
    !p.doc.querySelector('[data-rv-agenda-room]') && !p.doc.querySelector('[data-rv-agenda-mark]') && p.state() === '- -' && !p.doc.querySelector('[role="tablist"]'), p.doc.querySelector('#agenda').outerHTML);
  check('4.2 …and the sessions themselves are untouched', p.doc.querySelector('.timeline').outerHTML === /<div class="timeline">[\s\S]*?<\/div>(?=<\/section>)/.exec(before)[0]);
  check('4.3 a check each minute is set, while the event is still to come', p.log.timers.length === 1 && p.log.timers[0].ms === 60000);

  p.refresh(ist('2027-06-22', '09:40'));
  var jump = p.doc.querySelector('[data-rv-agenda-jump]');
  check('4.4 during the first session: "Happening now" on it, "Up next" on the second, "Jump to now" above the agenda', p.state() === 'now next' && !bar.hasAttribute('hidden') && !jump.hasAttribute('hidden') &&
    jump.textContent === 'Jump to now' && bar.nextElementSibling === p.doc.querySelector('.timeline'), p.doc.querySelector('#agenda').outerHTML);
  var marks = p.doc.querySelectorAll('[data-rv-agenda-mark]');
  check('4.5 the marks sit in the sessions\' own titles, in plain words, and are the runtime\'s (never saved)', marks.length === 2 && marks[0].textContent === 'Happening now' && marks[1].textContent === 'Up next' &&
    marks[0].parentElement.getAttribute('data-rv-field') === 'title' && marks[0].hasAttribute('data-rv-runtime') && marks[0].parentElement.textContent === 'Happening nowOpening keynote');
  p.refresh(ist('2027-06-22', '09:41'));
  check('4.6 a minute later, nothing having changed: one mark each, not two', p.doc.querySelectorAll('[data-rv-agenda-mark]').length === 2 && p.doc.querySelectorAll('[data-rv-agenda-bar]').length === 1);
  p.refresh(ist('2027-06-22', '10:20'));
  check('4.7 the next session is on: the marks move', p.state() === '- now' && p.doc.querySelectorAll('[data-rv-agenda-mark]').length === 1 && p.cards()[0].querySelector('h3').textContent === 'Opening keynote');
  jump.click();
  check('4.8 "Jump to now" brings the session that is on into view and gives it the keyboard', p.log.scrolled && p.log.scrolled.el === p.cards()[1] && p.log.scrolled.how.behavior === 'smooth' && p.log.scrolled.how.block === 'center' && p.log.focused === p.cards()[1] && p.cards()[1].getAttribute('tabindex') === '-1');
  p.log.reduced = true; jump.click();
  check('4.9 …with no gliding for a visitor who asked for less motion', p.log.scrolled.how.behavior === 'auto');
  p.refresh(ist('2027-06-22', '11:00'));
  check('4.10 after the last session: nothing is shown, and the minute check stops', p.state() === '- -' && bar.hasAttribute('hidden') && jump.hasAttribute('hidden') && !p.doc.querySelector('[data-rv-agenda-mark]') && p.log.cleared === 1);
  check('4.11 the session titles are as they were', p.cards()[0].querySelector('h3').textContent === 'Opening keynote' && p.cards()[1].querySelector('h3').textContent === 'Fireside chat');

  /* ---- three days, two rooms ---- */
  var page3 = drawn.html.replace('</body>', config());
  var q = withDayTabs(pageOf(page3, ist('2027-06-23', '09:40')));
  check('4.12 (three days: the day tabs open on the first day)', q.tabs() === 'on off off' && q.shown() === 's1 s2 s3');
  q.refresh();
  check('4.13 during the event the day of today is chosen: day two', q.tabs() === 'off on off' && q.shown() === 's4 s5', q.tabs() + ' / ' + q.shown());
  check('4.14 now and next on day two', q.state() === '- - - now next -');
  q.tab(0);
  q.refresh(ist('2027-06-23', '09:41'));
  check('4.15 a day the visitor chose stays chosen at the next check', q.tabs() === 'on off off' && q.shown() === 's1 s2 s3');
  var qbar = q.doc.querySelector('[data-rv-agenda-bar]');
  check('4.16 the row goes before the day tabs, which stay right before the list (the page\'s own runtime finds them there)',
    qbar.nextElementSibling.hasAttribute('data-rv-day-tabs') && qbar.nextElementSibling.nextElementSibling === q.doc.querySelector('.timeline'));
  q.doc.querySelector('[data-rv-agenda-jump]').click();
  check('4.17 "Jump to now" from another day opens the day of the session that is on', q.tabs() === 'off on off' && q.log.focused && q.log.focused.getAttribute('data-rv-id') === 's4');

  /* rooms */
  var chips = q.doc.querySelectorAll('[data-rv-agenda-room]');
  check('4.18 two rooms: "All" first, then each room, as buttons that say which is chosen', chips.length === 3 && Array.prototype.map.call(chips, function (c) { return c.textContent + ':' + c.getAttribute('aria-pressed'); }).join() === 'All:true,Hall A:false,Hall B:false' &&
    chips[0].tagName === 'BUTTON' && chips[0].getAttribute('type') === 'button' && chips[0].parentElement.getAttribute('role') === 'group' && !!chips[0].parentElement.getAttribute('aria-label'));
  q.tab(0);
  chips[2].click();
  check('4.19 a room chosen: its sessions, and the ones with no room (a keynote is for everyone)', q.shown() === 's1 s3' && chips[2].getAttribute('aria-pressed') === 'true' && chips[0].getAttribute('aria-pressed') === 'false');
  q.tab(1);
  check('4.20 the room stays chosen on another day', q.shown() === 's5');
  q.doc.querySelector('[data-rv-agenda-jump]').click();
  check('4.21 "Jump to now" to a session in another room shows every room again', q.shown() === 's4 s5' && chips[0].getAttribute('aria-pressed') === 'true' && q.log.focused.getAttribute('data-rv-id') === 's4');
  chips[2].click(); q.tab(2);
  var none = q.doc.querySelector('[data-rv-agenda-none]');
  check('4.22 a room with nothing on the day on show says so', q.shown() === '' && none && !none.hasAttribute('hidden') && none.textContent === 'No sessions in this room on this day.' && none.getAttribute('role') === 'status');
  chips[0].click();
  check('4.23 "All" brings every session of the day back', q.shown() === 's6' && none.hasAttribute('hidden'));

  /* before and after, three days */
  var early = withDayTabs(pageOf(page3, ist('2027-06-20', '09:40')));
  early.refresh();
  check('4.24 before the event: the first day, no mark, no "Jump to now"; the room chips are there (they do not depend on the time)', early.tabs() === 'on off off' && early.state() === '- - - - - -' &&
    early.doc.querySelector('[data-rv-agenda-jump]').hasAttribute('hidden') && early.doc.querySelectorAll('[data-rv-agenda-room]').length === 3 && !early.doc.querySelector('[data-rv-agenda-bar]').hasAttribute('hidden'));
  var late = withDayTabs(pageOf(page3, ist('2027-06-25', '01:00')));
  late.refresh();
  check('4.25 after the event (the party over at 1 am): the first day, no mark, no minute check', late.tabs() === 'on off off' && late.state() === '- - - - - -' && late.log.timers.length === 0);
  var party = withDayTabs(pageOf(page3, ist('2027-06-25', '00:30')));
  party.refresh();
  check('4.26 past midnight of the last day the party is still on', party.state() === '- - - - - now');
  var night = withDayTabs(pageOf(page3, ist('2027-06-22', '23:00')));
  night.refresh();
  check('4.27 the night between two days: today is still day one, and tomorrow\'s first session is up next', night.tabs() === 'on off off' && night.state() === '- - - next - -');

  /* the tabs made after this runtime ran */
  var lateTabs = pageOf(page3, ist('2027-06-24', '22:30'));
  lateTabs.refresh();
  withDayTabs(lateTabs);
  check('4.28 (the day tabs made after the runtime ran: the first day, for now)', lateTabs.tabs() === 'on off off');
  lateTabs.refresh();
  check('4.29 …today is chosen at the next check', lateTabs.tabs() === 'off off on' && lateTabs.shown() === 's6');

  /* an event on another clock, named in the page's config */
  var other = pageOf(oneDay.replace('"agenda":{}', '"agenda":{"tzOffsetMin":240}'), Date.parse('2027-06-22T05:40:00Z'));
  other.refresh();
  var india = pageOf(oneDay, Date.parse('2027-06-22T05:40:00Z'));
  india.refresh();
  check('4.30 the event\'s own clock is read from the page (UTC+4: 09:40 there); on India time the same instant is 11:10, after both sessions', other.state() === 'now next' && india.state() === '- -');

  /* a day with no date takes the event's */
  var plain = SR.renderRecords(sitePage(), rows([{ id: 'a', title: 'Opening keynote', start: '09:30', end: '10:15', room: '' }])).html;
  var dated = pageOf(plain.replace('</body>', config({ start: '2027-06-22', end: '2027-06-22' })), ist('2027-06-22', '09:40'));
  dated.refresh();
  var undated = pageOf(plain.replace('</body>', config()), ist('2027-06-22', '09:40'));
  undated.refresh();
  check('4.31 sessions with no day: the event\'s own date (from the page\'s config); none known, nothing said', dated.state() === 'now' && undated.state() === '-');

  /* editing, and a page with nothing to read */
  var editing = pageOf(page3.replace('<html lang="en">', '<html lang="en" data-rv-editing="">'), ist('2027-06-23', '09:40'));
  var wasEditing = editing.doc.querySelector('body').outerHTML;
  editing.refresh();
  check('4.32 while the page is being edited: nothing at all', editing.doc.querySelector('body').outerHTML === wasEditing);
  var oldPage = pageOf(drawn.html.replace(/ data-rv-(start|end|date|room)="[^"]*"/g, '').replace('</body>', config()), ist('2027-06-23', '09:40'));
  var wasOld = oldPage.doc.querySelector('body').outerHTML;
  oldPage.refresh();
  check('4.33 a page saved before the marks: nothing at all, no timer', oldPage.doc.querySelector('body').outerHTML === wasOld && oldPage.log.timers.length === 0);
  var emptied = pageOf(drawn.html.replace('<div class="timeline">', '<div class="timeline" data-rv-empty="sessions">').replace('</body>', config()), ist('2027-06-23', '09:40'));
  var wasEmptied = emptied.doc.querySelector('body').outerHTML;
  emptied.refresh();
  check('4.34 an agenda the page hides as empty (its old cards kept inside): nothing at all', emptied.doc.querySelector('body').outerHTML === wasEmptied);

  /* no JavaScript */
  var css = read('templates/_shared/rv-agenda.css'), live = read('templates/_shared/rv-live.css');
  check('4.35 with no JavaScript every day and every session is on show: the drawn page hides none, and nothing in the stylesheets hides a session by its marks',
    !/<article[^>]*\shidden/.test(drawn.html) && drawn.html.indexOf('data-rv-agenda') === -1 && drawn.html.indexOf('data-rv-tabpanel') === -1 &&
    !/data-rv-(start|end|date|room|day)\b/.test(css) && !/data-rv-(start|end|date|room)\b/.test(live));
  check('4.36 the stylesheet: the site\'s own colours, 44 px targets, chips that scroll sideways, less motion when asked',
    /var\(--rv-theme-fill, var\(--theme-color/.test(css) && /var\(--rv-on-theme/.test(css) && /currentColor/.test(css) && /min-height: 44px/.test(css) && /overflow-x: auto/.test(css) &&
    /@media \(prefers-reduced-motion: reduce\)[^}]*\{[^}]*animation: none/.test(css) && /\[data-rv-agenda-out\] \{ display: none !important; \}/.test(css));

  /* the source runs on every visitor's browser */
  var code = read('templates/_shared/rv-agenda.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  check('4.37 plain ES5: no arrows, let, const, class or template strings', !/=>/.test(code) && !/\b(let|const|class)\s/.test(code) && code.indexOf('`') === -1);
  check('4.38 the words are plain and in sentence case; none says "ET" alone or "Revamp"', Object.keys(AG.WORDS).every(function (k) { var w = AG.WORDS[k]; return /^[A-Z][a-z]/.test(w) && !/\bET\b|Revamp/.test(w) && w.slice(1) === w.slice(1).toLowerCase(); }), AG.WORDS);
})();

/* ===================== 5. the publish transform ===================== */
var FB = { db: {}, bucket: {}, auth: {} };
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
var hooks = require('./api')._testHooks;
(function () {
  var EVENT = { name: 'Big Summit 2027', start: '2027-06-22T09:00', end: '2027-06-24T18:00' };
  var out = hooks.publishTransform(drawn.html, { eventId: 'qa-agenda', event: EVENT, mode: 'live', templateId: 'gen-qa-agenda' });
  check('5.1 a page whose sessions carry their start gets the runtime and its stylesheet, once each', count(out, '<script src="/templates/_shared/rv-agenda.js" data-rv-runtime></script>') === 1 &&
    count(out, '<link rel="stylesheet" href="/templates/_shared/rv-agenda.css" data-rv-runtime>') === 1 && out.indexOf('rv-agenda.css') < out.indexOf('</head>') && out.indexOf('rv-agenda.js') > out.indexOf('rv-site-config'));
  var cfg = JSON.parse(/<script id="rv-site-config"[^>]*>([\s\S]*?)<\/script>/.exec(out)[1]);
  check('5.2 …and the event\'s first and last day in its config; no time zone, so India', JSON.stringify(cfg.agenda) === JSON.stringify({ start: '2027-06-22', end: '2027-06-24' }), cfg.agenda);
  check('5.3 the sessions\' marks are kept as drawn', count(out, 'data-rv-start="') === 6 && out.indexOf('data-rv-room="Hall A"') !== -1 && out.indexOf('data-rv-date="2027-06-22"') !== -1);
  check('5.4 running it again changes nothing', hooks.publishTransform(out, { eventId: 'qa-agenda', event: EVENT, mode: 'live', templateId: 'gen-qa-agenda' }) === out);
  var tz = JSON.parse(/<script id="rv-site-config"[^>]*>([\s\S]*?)<\/script>/.exec(hooks.publishTransform(drawn.html, { eventId: 'qa-agenda', event: { name: 'X', start: '2027-06-22', tzOffsetMin: 240 }, mode: 'preview', templateId: 'gen-qa-agenda' }))[1]);
  check('5.5 an event that names its own clock: it is passed on; one day when it has no end', JSON.stringify(tz.agenda) === JSON.stringify({ start: '2027-06-22', tzOffsetMin: 240 }), tz.agenda);
  var old = drawn.html.replace(/ data-rv-(start|end|date|room)="[^"]*"/g, '');
  var plain = hooks.publishTransform(old, { eventId: 'qa-agenda', event: EVENT, mode: 'live', templateId: 'gen-qa-agenda' });
  check('5.6 a page saved before the marks gets neither file, and nothing in its config', plain.indexOf('rv-agenda') === -1 && !('agenda' in JSON.parse(/<script id="rv-site-config"[^>]*>([\s\S]*?)<\/script>/.exec(plain)[1])));
  check('5.7 both files are in the repository, where a web server may send them', fs.existsSync(path.join(ROOT, 'templates/_shared/rv-agenda.js')) && fs.existsSync(path.join(ROOT, 'templates/_shared/rv-agenda.css')) &&
    require('./access').isServableFile('templates/_shared/rv-agenda.js') && require('./access').isServableFile('templates/_shared/rv-agenda.css'));
})();

/* ===================== 6. the four real templates ===================== */
/* every closing section of the page (FAQs, contact, about, the footer) comes after the place at */
function closesAfter(html, at) {
  var re = /<(section|footer)\b[^>]*data-rv-section="([^"]+)"/g, m, ok = true;
  while ((m = re.exec(html))) {
    if (m[1] === 'footer' || /(^|-)(faqs?|contact|contact-us|about-us|footer)($|-)/.test(m[2])) { if (m.index < at && !/^auto-/.test(m[2])) ok = false; }
  }
  return ok;
}
(function () {
  var REAL = ['tech500', 'retail-leadership-summit', 'cx-leaders-forum', 'making-ai-work'];
  var EV = { name: 'QA Summit 2027', start: '2027-06-22T09:00', end: '2027-06-24T18:00', venue: 'Grand Hyatt', city: 'Mumbai' };
  REAL.forEach(function (tpl) {
    var j = JSON.parse(read('templates/' + tpl + '/template.json'));
    var body = j.sections.map(function (s) {
      var f = path.join(ROOT, 'templates', tpl, 'sections', s.id, 'index.html');
      if (!fs.existsSync(f)) return '';
      return fs.readFileSync(f, 'utf8').replace(/^(\s*(?:<!--[\s\S]*?-->\s*)*)<([a-z]+)/i, function (a, lead, tag) { return lead + '<' + tag + ' data-rv-section="' + s.id + '"'; });
    }).join('\n');
    var page = '<!DOCTYPE html><html><head><title>t</title></head><body>\n<header data-rv-section="nav"></header>\n' + body + '\n<footer data-rv-section="footer"></footer></body></html>';
    /* none of the four has an agenda of its own: with no sessions in Content none is added, and nothing is marked */
    var bare = SR.renderRecords(page, rows([], []), { templateId: tpl, event: EV });
    check('6.' + tpl + ' with no sessions: no Agenda section is added, and its own sections carry none of the marks',
      bare.added.length === 0 && bare.html.indexOf('data-rv-auto="sessions"') === -1 && bare.html.indexOf('data-rv-start') === -1 && bare.html.indexOf('data-rv-room') === -1 && bare.html.indexOf('data-rv-agenda') === -1);
    var bareOut = hooks.publishTransform(bare.html, { eventId: 'qa-real', event: EV, mode: 'live', templateId: tpl });
    check('6.' + tpl + ' …its published page loads no agenda runtime', bareOut.indexOf('rv-agenda') === -1 && bareOut.indexOf('"agenda":{') === -1);
    var p = pageOf(bare.html.replace('</body>', config({ start: '2027-06-22', end: '2027-06-24' })), ist('2027-06-23', '09:40'));
    var was = p.doc.querySelector('body').outerHTML;
    p.refresh();
    check('6.' + tpl + ' …and the runtime, were it there, leaves the page as it is', p.doc.querySelector('body').outerHTML === was && p.log.timers.length === 0);
    /* the tester's report (24 Dec 2026): with sessions in Content the server adds the editor's own “Agenda” section
       (site-records.js addSections, rv-auto-sections.js), drawn as that template draws its sections, and it is an
       ordinary list: it gets the marks, and the published page the agenda runtime */
    var r = SR.renderRecords(page, rows(THREE, DAYS3), { templateId: tpl, event: EV });
    var look = j.design.recordSection;
    var at = r.html.indexOf('data-rv-auto="sessions"'), sec = at === -1 ? '' : r.html.slice(r.html.lastIndexOf('<section', at), r.html.indexOf('</section>', at));
    check('6.' + tpl + ' with sessions: the server adds the Agenda section for them by itself', r.added.join() === 'sessions' && at !== -1 &&
      /^<section data-rv-section="auto-sessions" data-rv-auto="sessions" class="mb-medium" id="sessions" data-rv-key="auto-sessions">/.test(sec), sec.slice(0, 200));
    check('6.' + tpl + ' …in the template\'s own look: its section, box and heading classes, its heading font', !!look && look.section === 'mb-medium' && look.wrap === 'container' && look.head === 'page_hdng4' &&
      sec.indexOf('<div class="rva-wrap container"><div class="rva-head page_hdng4"><h2 class="rva-title">Agenda</h2></div>') !== -1 &&
      sec.indexOf('var(' + j.design.headingFontVar + ',') !== -1, sec.slice(0, 600));
    check('6.' + tpl + ' …before the closing sections (FAQs, contact, the footer)', SR.notShownOn && closesAfter(r.html, at), r.html.slice(at - 200, at + 50));
    check('6.' + tpl + ' …it carries the marks, and its own sections still none', count(r.html, 'data-rv-start="') === 6 &&
      r.html.replace(sec, '').indexOf('data-rv-start') === -1);
    var out = hooks.publishTransform(r.html, { eventId: 'qa-real', event: EV, mode: 'live', templateId: tpl });
    check('6.' + tpl + ' …its published page loads the agenda runtime', out.indexOf('rv-agenda') !== -1);
    check('6.' + tpl + ' …once: drawn again, nothing changes', !SR.renderRecords(r.html, rows(THREE, DAYS3), { templateId: tpl, event: EV }).changed);
  });
})();

if (failures.length) {
  console.error('site-agenda: ' + failures.length + ' of ' + checks + ' checks failed');
  failures.forEach(function (f) { console.error('  ✗ ' + f); });
  process.exit(1);
}
console.log('site-agenda: all ' + checks + ' checks passed');
