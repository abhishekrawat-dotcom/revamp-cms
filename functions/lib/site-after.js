/* site-after.js — "after the event, the site switches by itself": the server's half.

   Once an event is over, its site stops asking people to register: the buttons lead to the highlights, a slim line
   says when the event took place, and registration is closed. The page does that itself where it is viewed
   (templates/_shared/rv-after.js), from what this file writes on <html> when the site is published:

     data-rv-after="auto"                     the site switches by itself ("off": the event's switch is off, nothing changes)
     data-rv-after-end="2026-12-05T18:00:00+05:30"   the moment the event is over, with its time zone
     data-rv-after-date="5 December 2026"     the day(s) it took place, in the event's own time zone, as words

   A publish writes them (functions/lib/api.js liveWithShareCard). Every live site carries them as it is served
   (served): the dates follow the event as it is at that moment, so an event moved to another day never switches on
   the day it was first planned for, and the switch in Settings › Registration forms ("After the event, switch the
   site by itself", settings.registration.afterEvent, on unless turned off) reaches the live site without a publish.
   A site published before this existed (5 Dec 2026) has no marker in its stored page: it is given the marker, the
   runtime and its stylesheet on its way out, as a publish would write them today, so it switches too — nobody has
   to publish it again. Its stored page is never changed.

   When is an event over (endOf)
     - its end, when that carries a time somebody chose: on the quarter hour and not midnight (site-seo.js chosenTime:
       the date fields used to make up a time when only a date was picked, "10:41", and nobody's site may switch at
       a made-up minute of its own day);
     - otherwise the end of the day it ends on; with no end, the end of the day it starts on (event-lifecycle.js);
     - an event with no exact date (dateMode other than "exact") or no date at all is never over.
   Time zones: a date typed with no zone is India's clock (+05:30: site-seo.js EVENT_TZ, event-lifecycle.js with
   tzOffsetMin 330). A date that names its own offset ("2027-03-10T18:00:00+04:00", an event abroad) is that
   moment, and "the day it ends on" and the words of its date are that offset's; a stamp in UTC ("…Z") is its
   moment, shown on India's clock.

   The server's refusal (refusal): POST /api/register for a form that counts as a registration, or a request for an
   invitation, once the event is over — for any published event whose switch is on, whenever its site was
   published (its live page switches by itself, as above). A partner enquiry, a nomination request and a form that
   is not a registration are taken as before. */
'use strict';

var IST_MIN = 330;
var MIN = 60000, DAY = 86400000;
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var ENDED_MESSAGE = 'Registration is closed: this event has ended.';
var ATTRS = ['data-rv-after', 'data-rv-after-end', 'data-rv-after-date'];
/* bumped whenever templates/_shared/rv-after.js or rv-after.css changes (static files are cached under one name) */
var RUNTIME_V = 2;   // 2: its sentences in Hindi on a Hindi page (a site in more than one language)
var SCRIPT_TAG = '<script src="/templates/_shared/rv-after.js?v=' + RUNTIME_V + '" data-rv-runtime></script>';
var STYLE_TAG = '<link rel="stylesheet" href="/templates/_shared/rv-after.css?v=' + RUNTIME_V + '" data-rv-runtime>';

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function pad(n) { return (n < 10 ? '0' : '') + n; }

/* A stored start or end -> { wall: that clock read as if it were UTC (ms), off: its offset in minutes,
   timed: it carries a time, chosen: a time somebody picked } or null */
var STAMP = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
function parse(v) {
  var m = typeof v === 'string' ? STAMP.exec(v.trim()) : null;
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3], timed = m[4] != null, h = timed ? +m[4] : 0, mi = timed ? +m[5] : 0, s = m[6] ? +m[6] : 0;
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return null;
  var wall = Date.UTC(y, mo - 1, d, h, mi, s);
  if (new Date(wall).getUTCDate() !== d) return null;                  // 31 February
  var off = IST_MIN;
  if (m[7] && m[7] !== 'Z') {
    var z = /^([+-])(\d{2}):?(\d{2})$/.exec(m[7]);
    off = (z[1] === '-' ? -1 : 1) * (+z[2] * 60 + +z[3]);
    if (Math.abs(off) > 14 * 60) return null;
  } else if (m[7] === 'Z') {
    wall += IST_MIN * MIN;                                             // its moment, on India's clock
  }
  var w = new Date(wall);
  return { wall: wall, off: off, timed: timed, chosen: timed && w.getUTCMinutes() % 15 === 0 && !(w.getUTCHours() === 0 && w.getUTCMinutes() === 0) };
}
function dayOf(wall) { return Math.floor(wall / DAY) * DAY; }
function words(wall) { var d = new Date(wall); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
/* "5 December 2026", "3–5 December 2026", "30 November – 2 December 2026", "30 December 2026 – 2 January 2027" */
function dateWords(fromWall, toWall) {
  var a = new Date(fromWall), b = new Date(toWall);
  if (dayOf(fromWall) >= dayOf(toWall)) return words(toWall);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return words(fromWall) + ' – ' + words(toWall);
  if (a.getUTCMonth() !== b.getUTCMonth()) return a.getUTCDate() + ' ' + MONTHS[a.getUTCMonth()] + ' – ' + words(toWall);
  return a.getUTCDate() + '–' + words(toWall);
}
function iso(wall, off) {
  var d = new Date(wall), o = Math.abs(off);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' +
    pad(d.getUTCSeconds()) + (off < 0 ? '-' : '+') + pad(Math.floor(o / 60)) + ':' + pad(o % 60);
}

/* When the event is over -> { ms: that moment, iso: it with the event's offset, date: the day(s) in words } or null */
function endOf(event) {
  event = event || {};
  var mode = typeof event.dateMode === 'string' ? event.dateMode.trim() : '';
  if (mode && mode !== 'exact') return null;
  var start = parse(event.start), end = parse(event.end);
  /* an end before the day it starts on is a slip of the date field, not an end (site-seo.js drops it too) */
  if (start && end && end.wall - end.off * MIN < dayOf(start.wall) - start.off * MIN) end = null;
  var last = end || start;
  if (!last) return null;
  var wall = end && end.chosen ? end.wall : dayOf(last.wall) + DAY;
  /* an end time at or before the start (10:00 to 09:00) is no end time: the day's end */
  if (end && end.chosen && start && end.wall - end.off * MIN <= start.wall - start.off * MIN) wall = dayOf(end.wall) + DAY;
  /* the first day in words is read on the clock the last day is written in */
  var from = start ? start.wall + (last.off - start.off) * MIN : last.wall;
  return { ms: wall - last.off * MIN, iso: iso(wall, last.off), date: dateWords(from, last.wall) };
}
function ended(event, nowMs) {
  var e = endOf(event);
  return !!e && (typeof nowMs === 'number' ? nowMs : Date.now()) >= e.ms;
}
/* the event's switch: on unless somebody turned it off (settings.registration.afterEvent === false) */
function enabled(event) {
  var r = event && isObj(event.settings) && isObj(event.settings.registration) ? event.settings.registration : {};
  return r.afterEvent !== false;
}

/* what <html> carries: { name: value | null (left out) } */
function htmlAttrs(event) {
  var on = enabled(event), e = on ? endOf(event) : null;
  return { 'data-rv-after': on ? 'auto' : 'off', 'data-rv-after-end': e ? e.iso : null, 'data-rv-after-date': e ? e.date : null };
}
function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

/* A stored live page on its way to a visitor: the marker and the dates as the event has them now. A page without
   the marker (published before this existed) is given it here (unmarked). */
var HTML_TAG = /<html\b[^>]*>/i;
var MARKED = /\sdata-rv-after=("[^"]*"|'[^']*')/i;
function served(html, event) {
  if (typeof html !== 'string') return html;
  var m = HTML_TAG.exec(html);
  if (!m) return html;
  if (!MARKED.test(m[0])) return unmarked(html, m, event);
  var add = attrText(event), first = true;
  /* in the place the publish wrote them, so a page whose event has not changed comes back as it is */
  var tag = m[0].replace(/\sdata-rv-after(?:-end|-date)?=(?:"[^"]*"|'[^']*')/gi, function () { var put = first ? add : ''; first = false; return put; });
  return tag === m[0] ? html : html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
}
/* ' data-rv-after="auto" data-rv-after-end="…" data-rv-after-date="…"': what <html> carries, written out */
function attrText(event) {
  var attrs = htmlAttrs(event), add = '';
  ATTRS.forEach(function (name) { if (attrs[name] != null) add += ' ' + name + '="' + escAttr(attrs[name]) + '"'; });
  return add;
}
/* A live page published before this existed: the marker and the dates on <html>, the stylesheet before </head> and
   the runtime just before the forms runtime (which asks it before a form opens, so it must be there first), as a
   publish writes them today. Only while the switch is on and the event has an end: otherwise there is nothing to
   switch, and the page comes back byte for byte — a site whose switch is off stays exactly as it was published. */
var FORMS_SCRIPT = /<script\b[^>]*\ssrc\s*=\s*["'][^"']*\/templates\/_shared\/rv-forms\.js[^>]*>/i;
function unmarked(html, m, event) {
  var attrs = htmlAttrs(event);
  if (attrs['data-rv-after'] !== 'auto' || !attrs['data-rv-after-end']) return html;
  var tag = m[0].replace(/\s*\/?>$/, function (end) { return attrText(event) + end; });
  var out = html.slice(0, m.index) + tag + html.slice(m.index + m[0].length);
  if (out.indexOf('/templates/_shared/rv-after.css') === -1) {
    var head = out.search(/<\/head\s*>/i);
    /* a page with no </head>: right after <html>, where a browser still takes it as the page's own */
    var at = head !== -1 ? head : m.index + tag.length;
    out = out.slice(0, at) + STYLE_TAG + out.slice(at);
  }
  if (out.indexOf('/templates/_shared/rv-after.js') === -1) {
    var forms = FORMS_SCRIPT.exec(out), body = out.toLowerCase().lastIndexOf('</body');
    if (forms) out = out.slice(0, forms.index) + SCRIPT_TAG + '\n' + out.slice(forms.index);
    else if (body !== -1) out = out.slice(0, body) + SCRIPT_TAG + '\n' + out.slice(body);
    else out += SCRIPT_TAG + '\n';
  }
  return out;
}
/* what of the event the served page depends on (the page cache's key): the switch, the end and the day in words —
   for a page published with the marker and for one given it as it is served alike */
function cacheKey(event) {
  var a = htmlAttrs(event);
  return a['data-rv-after'] + '~' + (a['data-rv-after-end'] || '') + '~' + (a['data-rv-after-date'] || '');
}

/* POST /api/register: the words a visitor is refused with, or '' when the response is taken.
   ask: { counts: the form counts as a registration, enquiry: '' | 'partner' | 'nominate' | 'ceremony' }
   Any published event, whenever its site was published: its live page has switched by itself (served), so the
   server closes the same door. publishedAfter (written with each publish since 5 Dec 2026) is no longer asked:
   while it was, a site published before that date went on taking registrations after its event. */
function refusal(event, ask, nowMs) {
  event = event || {}; ask = ask || {};
  if (event.published !== true || !enabled(event)) return '';
  var seat = ask.enquiry ? ask.enquiry === 'ceremony' : ask.counts === true;
  return seat && ended(event, nowMs) ? ENDED_MESSAGE : '';
}

module.exports = {
  endOf: endOf, ended: ended, enabled: enabled, htmlAttrs: htmlAttrs, served: served, cacheKey: cacheKey, refusal: refusal,
  ENDED_MESSAGE: ENDED_MESSAGE, ATTRS: ATTRS, SCRIPT_TAG: SCRIPT_TAG, STYLE_TAG: STYLE_TAG, RUNTIME_V: RUNTIME_V, IST_MIN: IST_MIN,
  _parse: parse, _dateWords: dateWords
};
