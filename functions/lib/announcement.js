/* The announcement bar: one line above the top bar of every page of an event's site — "Venue changed", "Last 50
   seats", "Agenda is live" (the owner, 5 Dec 2026).

   WHAT IS STORED (events/<id>.settings.announcement, typed in the console's Basics; clean below):
     text   one line, at most 120 characters, plain words (never HTML: it is escaped wherever it is drawn);
            '' = no bar
     link   '' (none) | 'register' (opens the registration form) | a web address (http/https)
     until  '' | 'YYYY-MM-DD': the last day it shows, in the event's time zone (India time, as every event date:
            site-seo.js EVENT_TZ). The console offers the event's last day.

   HOW IT REACHES THE SITE. As a change in Basics or Content does (lib/api.js stageContent): it is drawn into the
   saved site at once — a <template data-rv-announce> at the end of <body>, which no browser shows and the site
   editor keeps — as a version of its own on the staged copy, and goes live with the next approval or publish, like
   any edit. The approver's list names it ("Announcement: Venue changed to…", page-diff.js). Nothing here goes round
   approval.
   On the way to a visitor (lib/api.js publishTransform) a page that carries one, not yet past its last day, gets the
   bar itself as the first thing in <body> — above the top bar, which is not touched — with its few rules and the
   tiny runtime (templates/_shared/rv-announce.js: closing it for the visit, and hiding it once its last day is
   over on a page published before then). A page with no announcement gets nothing: not a byte differs.

     MAX_TEXT                         120
     clean(v)                         -> { value: { text, link, until } } | { error, field }
     of(event)                        -> { text, link, until, ends } | null   the announcement the event has ('' text: null)
     endsAt(until)                    -> ISO instant the last day ends (India time) | ''
     defaultUntil(event)              -> 'YYYY-MM-DD' | ''   the event's last day (its end, else its start)
     draw(html, event)                -> { html, changed }   the saved page with the event's announcement (or without one)
     read(html)                       -> { text, link, until, ends } | null   what a page carries
     live(a, now)                     -> true while it shows (no last day, or not past it)
     colours(themeColor)              -> { bg, fg }   the brand colour as a ground, and words that read on it (AA)
     bar(a, opts)                     -> { html, css, script } | null   opts: { themeColor, now }
     item(beforeHtml, afterHtml)      -> the change as the approver's list has it | null
     words(a)                         -> "Venue changed to…" as a list names it
   No network, no Firebase: see announcement.test.js. */
'use strict';

var rvTheme = require('../../templates/_shared/rv-theme.js');

var MAX_TEXT = 120, MAX_LINK = 500;
var EVENT_TZ = '+05:30';
var DEFAULT_THEME = '#186bf9';
var MARK = /<template\b[^>]*\sdata-rv-announce(?:=""|\b)[^>]*>([\s\S]*?)<\/template>\n?/i;

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function line(v) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
function unesc(s) { return String(s).replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
/* the letters a person counts (an emoji or an accented letter is one) */
function count(s) { return Array.from(String(s)).length; }
function validDay(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function validLink(v) { return v === '' || v === 'register' || (/^https?:\/\/[^\s"'<>\\]+$/i.test(v) && v.length <= MAX_LINK); }

function clean(v) {
  if (v == null) return { value: { text: '', link: '', until: '' } };
  if (!isObj(v)) return { error: 'The announcement must be an object.', field: 'settings.announcement' };
  var bad = Object.keys(v).filter(function (k) { return ['text', 'link', 'until'].indexOf(k) === -1; })[0];
  if (bad) return { error: '"settings.announcement.' + bad + '" is not a setting.', field: 'settings.announcement' };
  if (v.text != null && typeof v.text !== 'string') return { error: 'The announcement is a line of text.', field: 'settings.announcement.text' };
  var text = line(v.text);
  if (count(text) > MAX_TEXT) return { error: 'The announcement can have up to ' + MAX_TEXT + ' characters (now ' + count(text) + ').', field: 'settings.announcement.text' };
  if (!text) return { value: { text: '', link: '', until: '' } };
  if (v.link != null && typeof v.link !== 'string') return { error: 'The announcement’s link is a web address, or the registration form.', field: 'settings.announcement.link' };
  var link = String(v.link || '').trim();
  /* an address typed without its start ("etcio.com/agenda") is that address */
  if (link && link !== 'register' && !/^[a-z][a-z0-9+.-]*:/i.test(link) && /^[^\s/]+\.[^\s/]+/.test(link)) link = 'https://' + link;
  if (!validLink(link)) return { error: 'The announcement’s link must be a web address (https://…), or the registration form.', field: 'settings.announcement.link' };
  var until = v.until == null ? '' : String(v.until).trim();
  if (until && !validDay(until)) return { error: '“Show until” must be a date.', field: 'settings.announcement.until' };
  return { value: { text: text, link: link, until: until } };
}

/* the last moment of that day in the event's time zone, as an instant */
function endsAt(until) {
  if (!validDay(until)) return '';
  return new Date(Date.parse(until + 'T00:00:00' + EVENT_TZ) + 24 * 60 * 60 * 1000).toISOString();
}
function defaultUntil(event) {
  var e = event || {}, day = [e.end, e.start].map(function (v) { return String(v || '').slice(0, 10); }).filter(validDay)[0];
  return day || '';
}
function of(event) {
  var a = event && event.settings && event.settings.announcement;
  if (!isObj(a)) return null;
  var text = line(a.text);
  if (!text) return null;
  text = Array.from(text).slice(0, MAX_TEXT).join('');
  var link = validLink(String(a.link || '')) ? String(a.link || '') : '', until = validDay(a.until) ? a.until : '';
  return { text: text, link: link, until: until, ends: endsAt(until) };
}
function live(a, now) {
  if (!a || !a.text) return false;
  if (!a.ends) return true;
  var t = Date.parse(a.ends);
  return !isFinite(t) || (now == null ? Date.now() : +now) < t;
}

/* ---------- on the saved page ---------- */
function mark(a) {
  return '<template data-rv-announce=""' + (a.until ? ' data-rv-until="' + escAttr(a.until) + '"' : '') + (a.ends ? ' data-rv-ends="' + escAttr(a.ends) + '"' : '') +
    (a.link ? ' data-rv-link="' + escAttr(a.link) + '"' : '') + '>' + esc(a.text) + '</template>';
}
function attrIn(tag, name) {
  var m = new RegExp('\\s' + name + '="([^"]*)"', 'i').exec(tag);
  return m ? unesc(m[1]) : '';
}
function read(html) {
  html = String(html || '');
  if (html.indexOf('data-rv-announce') === -1) return null;
  var m = MARK.exec(html);
  if (!m) return null;
  var tag = m[0].slice(0, m[0].indexOf('>') + 1);
  var text = line(unesc(m[1].replace(/<[^>]*>/g, ' ')));
  if (!text) return null;
  var link = attrIn(tag, 'data-rv-link'), until = attrIn(tag, 'data-rv-until');
  if (!validLink(link)) link = '';
  if (!validDay(until)) until = '';
  return { text: Array.from(text).slice(0, MAX_TEXT).join(''), link: link, until: until, ends: endsAt(until) };
}
/* The saved page with the event's announcement as it is now: written, rewritten or taken away. A page that already
   says it, or has none and needs none, is handed back as it came (changed false). */
function draw(html, event) {
  html = String(html || '');
  var a = of(event), has = html.indexOf('data-rv-announce') !== -1 ? MARK.exec(html) : null;
  if (!a) {
    if (!has) return { html: html, changed: false };
    return { html: html.slice(0, has.index) + html.slice(has.index + has[0].length), changed: true };
  }
  var text = mark(a) + '\n';
  if (has) {
    if (has[0] === text) return { html: html, changed: false };
    return { html: html.slice(0, has.index) + text + html.slice(has.index + has[0].length), changed: true };
  }
  var at = html.toLowerCase().lastIndexOf('</body>');
  if (at === -1) return { html: html, changed: false };          // not a whole page: nowhere to keep it
  return { html: html.slice(0, at) + text + html.slice(at), changed: true };
}

/* ---------- on the way to a visitor ---------- */
/* The brand colour as the bar's ground, and its words: the theme's own pair (rv-theme.js fillFor, inkOn — what a
   brand-coloured button uses), which always reads at 4.5:1 or better. */
function colours(themeColor) {
  var bg = rvTheme.fillFor(rvTheme.hex(themeColor, DEFAULT_THEME)) || DEFAULT_THEME;
  return { bg: bg, fg: rvTheme.inkOn(bg) };
}
/* one small sheet, tied to the bar: the page's own rules are not touched, the top bar least of all */
var CSS = '.rv-announce{position:relative;z-index:5;display:flex;align-items:flex-start;justify-content:center;gap:8px;box-sizing:border-box;width:100%;margin:0;padding:10px 16px;' +
  'font:600 15px/1.45 var(--body-font-family,Inter,Arial,sans-serif);text-align:center;letter-spacing:0}' +
  '.rv-announce[hidden]{display:none}' +
  '.rv-announce-text{flex:0 1 auto;min-width:0;margin:0;padding:0;font:inherit;color:inherit;overflow-wrap:anywhere}' +
  '.rv-announce-text a{color:inherit;text-decoration:underline;text-underline-offset:3px}' +
  '.rv-announce-text a:hover{text-decoration-thickness:2px}' +
  '.rv-announce a:focus-visible,.rv-announce-x:focus-visible{outline:2px solid currentColor;outline-offset:2px}' +
  '.rv-announce-x{flex:0 0 auto;display:grid;place-items:center;width:24px;height:24px;margin:-1px -6px 0 0;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;font:400 20px/1 Arial,sans-serif;cursor:pointer}' +
  '.rv-announce-x[hidden]{display:none}' +
  '.rv-announce-x:hover{background:color-mix(in srgb,currentColor 16%,transparent)}' +
  '@media (max-width:640px){.rv-announce{padding:9px 12px;font-size:14px;text-align:left;justify-content:space-between}}' +
  '@media print{.rv-announce-x{display:none}}';
var SCRIPT_TAG = '<script src="/templates/_shared/rv-announce.js" data-rv-runtime></script>';
/* what tells one announcement from the next, so closing one does not close the one that follows it */
function keyOf(a) {
  var s = a.text + '|' + a.link + '|' + a.until, h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function bar(a, opts) {
  opts = opts || {};
  if (!live(a, opts.now)) return null;
  var c = colours(opts.themeColor);
  /* the two colours themselves, worked out here from the page's brand colour: whatever else the page's sheets say,
     the words read on the ground */
  var style = 'background:' + c.bg + ';color:' + c.fg;
  var words = esc(a.text);
  if (a.link === 'register') words = '<a href="#register" data-register-cta="">' + words + '</a>';
  else if (a.link) words = '<a href="' + escAttr(a.link) + '" target="_blank" rel="noopener">' + words + '</a>';
  var html = '<div class="rv-announce" data-rv-announce-bar="' + keyOf(a) + '" data-rv-runtime role="status"' + (a.ends ? ' data-rv-ends="' + escAttr(a.ends) + '"' : '') +
    ' style="' + style + '"><p class="rv-announce-text">' + words + '</p>' +
    '<button type="button" class="rv-announce-x" aria-label="Close this announcement" hidden>&times;</button></div>';
  return { html: html, css: '<style id="rv-announce-css" data-rv-runtime>' + CSS + '</style>', script: SCRIPT_TAG };
}

/* ---------- for the approver ---------- */
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function dayWords(day) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || ''); return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; }
function words(a) { return a ? a.text : ''; }
function lines(a) {
  if (!a) return '';
  var out = [a.text];
  if (a.link) out.push('Link: ' + (a.link === 'register' ? 'opens the registration form' : a.link));
  out.push(a.until ? 'Shows until ' + dayWords(a.until) : 'Shows until it is taken down');
  return out.join('\n');
}
function item(beforeHtml, afterHtml) {
  var a = read(beforeHtml), b = read(afterHtml);
  if (lines(a) === lines(b)) return null;
  return { section: '', name: b ? 'Announcement: ' + b.text : 'Announcement taken down', type: 'announcement', before: lines(a), after: lines(b),
    note: !b ? 'The bar above the top bar goes.' : !a ? 'A new bar above the top bar, on every page.' : '' };
}

module.exports = { MAX_TEXT: MAX_TEXT, EVENT_TZ: EVENT_TZ, clean: clean, of: of, endsAt: endsAt, defaultUntil: defaultUntil, draw: draw, read: read, live: live,
  colours: colours, bar: bar, item: item, words: words, lines: lines, keyOf: keyOf, CSS: CSS };
