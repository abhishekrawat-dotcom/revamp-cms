/* node functions/lib/site-speakers.test.js — a long list of speakers: the first 12, "View all" and a search.
     - the mark (data-rv-many="speakers") is written where the page is drawn, by the server (site-records.js) and by
       the rule the editor runs (rv-draw.js markMany), only over 12 people, and never makes a version of its own;
     - the publish transform loads the runtime and its styles only on a page that has such a list;
     - the runtime (templates/_shared/rv-speakers.js, in a small DOM): 12 untouched; 13 and 60 with and without
       groups; search by name, company, case and accents; nobody found; clear; View all / Show fewer; without
       scripts every speaker is in the page; nothing hidden in the editor.
   No network, no Firebase. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path');
var siteRecords = require('./site-records');
var pageDiff = require('./page-diff');
var miniDom = require('./mini-dom');
var browser = require('./mini-browser');
var RR = require('../../templates/_shared/rv-records.js');
var RD = require('../../templates/_shared/rv-draw.js');
var { parseDocument } = require('htmlparser2');
var hooks = require('./api')._testHooks;

var ROOT = path.join(__dirname, '..', '..');
var RUNTIME = path.join(ROOT, 'templates', '_shared', 'rv-speakers.js');
var failures = [], checks = 0;
function check(name, ok, detail) {
  checks++;
  if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''));
}
function count(text, needle) { return String(text).split(needle).length - 1; }

/* ---------- pages ---------- */
var NAMES = ['José Álvarez', 'Asha Rao', 'Vikram Mehta', 'Zoë Müller', 'Priya Nair', 'Anil Kapoor', 'Meera Iyer', 'Rohan Das'];
var COMPANIES = ['Infosys', 'Tata Steel', 'Wipro', 'HDFC Bank', 'Zomato'];
function speakerRows(n) {
  var rows = [];
  for (var i = 0; i < n; i++) {
    rows.push({ id: 's' + i, order: i, name: i < NAMES.length ? NAMES[i] : 'Speaker ' + i, desig: i % 2 ? 'Chief Technology Officer' : 'Director',
      comp: COMPANIES[i % COMPANIES.length], photoUrl: '', bio: 'Bio of ' + i });
  }
  return rows;
}
var MODEL = '<article class="rva-card" data-rv-repeat-template="speakers"><img class="rva-photo" data-rv-field="photo" alt=""><h3 data-rv-field="n">Speaker name</h3>' +
  '<p data-rv-field="r">Designation</p><p data-rv-field="c">Company</p></article>';
function savedPage(list) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body data-rv-event-id="qa-speakers" class="rv-generated">' +
    '<section id="hero" data-rv-section="hero"><h1>Summit</h1><a href="#" data-register-cta>Register</a></section>' +
    '<section id="speakers" data-rv-section="auto-speakers" data-rv-auto="speakers"><h2>Speakers</h2><div class="rva-list">' + (list || MODEL) + '</div></section>' +
    '</body></html>';
}
function drawn(n) {
  return siteRecords.renderRecords(savedPage(), { speakers: speakerRows(n), sessions: [], 'agenda-groups': [] }).html;
}
function cardsOf(doc) { return doc.querySelectorAll('[data-rv-repeat-template="speakers"], [data-rv-item="speakers"]'); }
function shownOf(doc) { return cardsOf(doc).filter(function (c) { return !c.hasAttribute('data-rv-sp-off'); }); }
function nameOf(card) { var n = card.querySelector('[data-rv-field="n"], h5'); return n ? n.textContent : card.textContent; }

/* ---------- the rule ---------- */
check('the rule is 12: more than 12 people is a long list', RR.MANY && RR.MANY.over === 12 && RR.MANY.attr === 'data-rv-many' && RR.MANY.kind === 'speakers', RR.MANY);

/* ---------- the server's draw ---------- */
var p12 = drawn(12), p13 = drawn(13), p60 = drawn(60);
check('12 speakers: every one drawn, and no mark', count(p12, 'data-rv-filled') === 12 && p12.indexOf('data-rv-many') === -1);
check('13 speakers: the list is marked, once', count(p13, 'data-rv-filled') === 13 && count(p13, '<div class="rva-list" data-rv-many="speakers">') === 1 && count(p13, 'data-rv-many') === 1, p13.slice(0, 500));
check('60 speakers: the list is marked, once', count(p60, 'data-rv-filled') === 60 && count(p60, 'data-rv-many="speakers"') === 1);
check('drawing the same records again changes nothing', siteRecords.renderRecords(p60, { speakers: speakerRows(60), sessions: [], 'agenda-groups': [] }).html === p60);
check('markMany on a marked page gives the same bytes', siteRecords.markMany(p60) === p60 && siteRecords.markMany(p12) === p12);

/* a page saved before the mark existed: the mark alone is no version */
var before = p60.replace(' data-rv-many="speakers"', '');
var again = siteRecords.renderRecords(before, { speakers: speakerRows(60), sessions: [], 'agenda-groups': [] });
check('a page saved before the mark gets it on the next draw', again.changed === true && again.html === p60);
check('...and the mark alone is nothing a visitor sees: no new version (page-diff)', pageDiff.diffPages(before, again.html).length === 0, pageDiff.diffPages(before, again.html));
check('the mark is all that differs', again.html.length - before.length === ' data-rv-many="speakers"'.length);

/* speakers taken away: the mark goes */
var fewer = siteRecords.renderRecords(p60, { speakers: speakerRows(9), sessions: [], 'agenda-groups': [] }).html;
check('down to 9 speakers: the mark is taken away', count(fewer, 'data-rv-filled') === 9 && fewer.indexOf('data-rv-many') === -1);
/* an Invited speaker is not on the site, so does not count */
var rows14 = speakerRows(14); rows14[0].status = 'invited'; rows14[1].status = 'tentative';
check('only the speakers on the site count (12 confirmed of 14: no mark)', siteRecords.renderRecords(savedPage(), { speakers: rows14, sessions: [], 'agenda-groups': [] }).html.indexOf('data-rv-many') === -1);

/* ---------- the editor's rule is the same one ---------- */
function domOf(html) { return miniDom.wrapDocument(parseDocument(html, { lowerCaseTags: false, lowerCaseAttributeNames: false })); }
var edDoc = domOf(before);
var edChanged = RD.markMany(edDoc);
check('the editor\'s draw (RevampDraw.markMany) marks the same element', edChanged.length === 1 && edChanged[0].getAttribute('class') === 'rva-list' && edChanged[0].getAttribute('data-rv-many') === 'speakers');
check('...and a second run changes nothing', RD.markMany(edDoc).length === 0);
check('...12 or fewer: nothing', RD.markMany(domOf(p12)).length === 0);
var EDITOR = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
check('the editor runs it with every draw of the records, and says what a visitor gets',
  /if \(noteManySpeakers\(\)\) changed = true;/.test(EDITOR) && /RevampDraw\.markMany\(canvas\.doc\)/.test(EDITOR) && EDITOR.indexOf("'Visitors see the first 12 with View all and a search'") !== -1);
check('the editor\'s note is its own (never saved) and has no text in the page',
  /note\.setAttribute\('data-rv-many-note', MANY_NOTE\);\s*note\.setAttribute\('data-rv-editor', ''\);/.test(EDITOR) &&
  /\[data-rv-many-note\]::before\{ content:attr\(data-rv-many-note\)/.test(fs.readFileSync(path.join(ROOT, 'editor-canvas.css'), 'utf8')));

/* a real template's cards, a list that slides, cards in groups */
function itemCards(n, extra) { var s = ''; for (var i = 0; i < n; i++) s += '<div class="speaker-card" data-rv-item="speakers"' + (extra || '') + '><h5>Person ' + i + '</h5><span>Role, Company ' + (i % 3) + '</span></div>'; return s; }
var real = siteRecords.markMany('<html><body><section data-rv-section="speakers"><div class="row" data-rv-list="speakers">' + itemCards(20) + '<template data-rv-pristine="speakers">' + itemCards(30) + '</template></div></section></body></html>');
check('a real template\'s list (data-rv-item) is marked; its model cards kept in a <template> do not count', count(real, '<div class="row" data-rv-list="speakers" data-rv-many="speakers">') === 1 && count(real, 'data-rv-many') === 1);
check('...and 12 real cards with 30 model cards in the <template>: no mark',
  siteRecords.markMany('<html><body><section data-rv-section="speakers"><div class="row">' + itemCards(12) + '<template data-rv-pristine="speakers">' + itemCards(30) + '</template></div></section></body></html>').indexOf('data-rv-many') === -1);
var slides = '<html><body><section data-rv-section="s"><div data-rv-carousel><div class="track" data-rv-carousel-track>' + itemCards(30) + '</div></div></section></body></html>';
check('a list that slides (a carousel) is left alone', siteRecords.markMany(slides) === slides);
function groupBlock(name, n, from) {
  var s = '<div class="grp" data-rv-speaker-group><h3>' + name + '</h3><div class="grid">';
  for (var i = 0; i < n; i++) s += '<article data-rv-item="speakers"><h5>' + name + ' person ' + (from + i) + '</h5><span>Company ' + name + '</span></article>';
  return s + '</div></div>';
}
function groupedPage(sizes) {
  var from = 0, blocks = sizes.map(function (n, i) { var b = groupBlock(['Keynote', 'Panel', 'Jury'][i], n, from); from += n; return b; }).join('');
  return siteRecords.markMany('<!DOCTYPE html><html><head></head><body><section data-rv-section="speakers"><div class="groups">' + blocks + '</div></section></body></html>');
}
var g60 = groupedPage([20, 20, 20]);
check('cards kept in groups are one list: the groups\' parent is marked', count(g60, '<div class="groups" data-rv-many="speakers">') === 1 && count(g60, 'data-rv-many') === 1);
check('groups of 4, 4 and 4: 12 in all, no mark', groupedPage([4, 4, 4]).indexOf('data-rv-many') === -1);

/* ---------- the publish transform ---------- */
function publish(html, mode, extra) {
  return hooks.publishTransform(html, Object.assign({ eventId: 'qa-speakers', event: { name: 'Summit' }, mode: mode || 'live', templateId: 'gen-qa', publicBase: 'https://sites.example', year: 2026 }, extra || {}));
}
var live12 = publish(p12), live13 = publish(p13), live60 = publish(p60);
check('12 speakers: the published page carries nothing of this (no runtime, no styles, no mark)', !/rv-speakers|data-rv-many/.test(live12));
check('13 speakers: the runtime and its styles, once each', count(live13, '/templates/_shared/rv-speakers.js') === 1 && count(live13, '/templates/_shared/rv-speakers.css') === 1 && count(live13, 'data-rv-many="speakers"') === 1);
check('...the styles in <head>, the runtime after the pop-ups\' at the end of <body>',
  live13.indexOf('rv-speakers.css') < live13.indexOf('</head>') && live13.indexOf('rv-speakers.js') > live13.indexOf('rv-popups.js') && live13.indexOf('rv-speakers.js') < live13.indexOf('</body>'));
check('a second run of the transform leaves the same bytes', publish(live13) === live13 && publish(live60) === live60 && publish(live12) === live12);
check('a page saved before the mark: the transform marks it, so it needs no new save', publish(before) === live60);
check('the preview has it too', count(publish(p60, 'preview'), 'rv-speakers.js') === 1);
check('without scripts every speaker is in the page, none hidden: 60 cards, each with its name',
  count(live60, 'data-rv-filled') === 60 && live60.indexOf('data-rv-sp-off') === -1 && !/<article[^>]*\shidden/.test(live60) && live60.indexOf('Speaker 59') !== -1 && live60.indexOf('José Álvarez') !== -1);
check('the two files are ones the web server sends', require('./access').isServableFile('templates/_shared/rv-speakers.js') && require('./access').isServableFile('templates/_shared/rv-speakers.css'));

/* ---------- the runtime ---------- */
var SRC = fs.readFileSync(RUNTIME, 'utf8');
var code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
check('plain ES5: no arrows, let/const/class or template strings', !/=>/.test(code) && !/\b(let|const|class)\s/.test(code) && code.indexOf('`') === -1);
function visit(html) { return browser.open(html).run(RUNTIME); }
function parts(doc) {
  return { bar: doc.querySelector('.rv-sp-bar'), input: doc.querySelector('.rv-sp-input'), clear: doc.querySelector('.rv-sp-clear'), status: doc.querySelector('.rv-sp-count'),
    none: doc.querySelector('.rv-sp-none'), more: doc.querySelector('.rv-sp-more'), toggle: doc.querySelector('.rv-sp-toggle') };
}

/* 12: untouched, even if the page carried the mark */
var forced = live12.replace('<div class="rva-list">', '<div class="rva-list" data-rv-many="speakers">');
var v12 = browser.open(forced), was = v12.html();
v12.run(RUNTIME);
check('12 speakers: the runtime changes nothing at all, even on a marked list', v12.html() === was && forced !== live12);

/* 13 */
var v13 = visit(live13), d13 = v13.document, u13 = parts(d13);
check('13 speakers: the first 12 show, in the event\'s order, and one waits',
  shownOf(d13).length === 12 && cardsOf(d13).length === 13 && shownOf(d13).map(nameOf).slice(0, 3).join('|') === 'José Álvarez|Asha Rao|Vikram Mehta' && cardsOf(d13)[12].hasAttribute('hidden'));
check('...the button says "View all 13 speakers", closed', u13.toggle && u13.toggle.textContent === 'View all 13 speakers' && u13.toggle.getAttribute('aria-expanded') === 'false' && u13.toggle.getAttribute('type') !== 'submit');
check('...the count is said to a screen reader: "12 of 13 speakers"', u13.status.getAttribute('aria-live') === 'polite' && u13.status.getAttribute('role') === 'status' && u13.status.textContent === '12 of 13 speakers');
check('...the search box: its words, a label, and what it searches',
  u13.input.getAttribute('placeholder') === 'Search speakers by name or company' && d13.querySelector('label[for="' + u13.input.id + '"]').textContent === 'Search speakers by name or company' &&
  u13.bar.getAttribute('role') === 'search' && u13.input.getAttribute('aria-controls') === d13.querySelector('[data-rv-many]').id);
check('...the search box is above the list, the button under it', u13.bar.nextElementSibling === d13.querySelector('[data-rv-many]') && d13.querySelector('[data-rv-many]').nextElementSibling === u13.none && u13.none.nextElementSibling === u13.more);
check('nothing takes the focus as the page opens', v13.active() === null);

/* 60: View all, Show fewer */
var v60 = visit(live60), d60 = v60.document, u60 = parts(d60);
check('60 speakers: 12 show, the button says "View all 60 speakers"', shownOf(d60).length === 12 && u60.toggle.textContent === 'View all 60 speakers');
v60.click(u60.toggle);
check('View all: all 60 show in place, the button becomes "Show fewer"', shownOf(d60).length === 60 && u60.toggle.textContent === 'Show fewer' && u60.toggle.getAttribute('aria-expanded') === 'true' && !cardsOf(d60).some(function (c) { return c.hasAttribute('hidden'); }));
check('...the focus moves to the first speaker just shown (the 13th)', v60.active() === cardsOf(d60)[12] && cardsOf(d60)[12].getAttribute('tabindex') === '-1');
check('...and the count says "60 speakers"', u60.status.textContent === '60 speakers');
v60.click(u60.toggle);
check('Show fewer: the first 12 again', shownOf(d60).length === 12 && u60.toggle.textContent === 'View all 60 speakers' && u60.toggle.getAttribute('aria-expanded') === 'false' && u60.status.textContent === '12 of 60 speakers');

/* search */
v60.type(u60.input, 'JOSE');
check('search finds a name whatever the case and the accents ("JOSE" finds José Álvarez)', shownOf(d60).length === 1 && nameOf(shownOf(d60)[0]) === 'José Álvarez' && u60.status.textContent === '1 speaker');
check('...while searching there is no "View all", and the clear button is there', u60.more.hasAttribute('hidden') && !u60.clear.hasAttribute('hidden') && u60.clear.getAttribute('aria-label') === 'Clear search');
v60.type(u60.input, 'zoe muller');
check('..."zoe muller" finds Zoë Müller', shownOf(d60).length === 1 && nameOf(shownOf(d60)[0]) === 'Zoë Müller');
v60.type(u60.input, 'infosys');
check('search by company looks through all 60, not only the 12 shown (12 at Infosys)', shownOf(d60).length === 12 && u60.status.textContent === '12 speakers' && shownOf(d60).some(function (c) { return nameOf(c) === 'Speaker 55'; }),
  shownOf(d60).map(nameOf));
v60.type(u60.input, '  tata   STEEL ');
check('...extra spaces and capitals do not matter', shownOf(d60).length === 12 && shownOf(d60).every(function (c) { return c.querySelector('[data-rv-field="c"]').textContent === 'Tata Steel'; }));
v60.type(u60.input, 'speaker 4 wipro');
check('...several words must all be found (name and company)', shownOf(d60).map(nameOf).join('|') === 'Speaker 42|Speaker 47', shownOf(d60).map(nameOf));
v60.type(u60.input, 'xyz');
check('nobody found: "No speakers match “xyz”." with a way to clear, and the count says 0', shownOf(d60).length === 0 && !u60.none.hasAttribute('hidden') && /^No speakers match “xyz”\. Clear search$/.test(u60.none.textContent) && u60.status.textContent === '0 speakers', u60.none.textContent);
v60.click(u60.none.querySelector('button'));
check('clear (under the list): the first 12 are back, the box is empty and holds the focus', shownOf(d60).length === 12 && u60.input.value === '' && u60.none.hasAttribute('hidden') && u60.clear.hasAttribute('hidden') && !u60.more.hasAttribute('hidden') && v60.active() === u60.input);
v60.type(u60.input, 'asha');
v60.click(u60.clear);
check('clear (in the box) does the same', shownOf(d60).length === 12 && u60.input.value === '' && u60.status.textContent === '12 of 60 speakers');
v60.type(u60.input, 'asha');
check('Escape in the box clears the search', v60.key(u60.input, 'Escape') === true && shownOf(d60).length === 12 && u60.input.value === '');
check('...and with nothing typed Escape is left to the page', v60.key(u60.input, 'Escape') === false);
v60.click(u60.toggle);
v60.type(u60.input, 'priya');
v60.click(u60.clear);
check('a search made with everyone open goes back to everyone', shownOf(d60).length === 60 && u60.toggle.textContent === 'Show fewer');
check('a speaker\'s profile kept for the pop-up is never searched (bio words find nobody)', (function () { v60.type(u60.input, 'bio of'); var n = shownOf(d60).length; v60.type(u60.input, ''); return n === 0; })());
check('the runtime is set up once: running it again adds nothing', (function () { v60.window.RevampSpeakers.init(d60); return d60.querySelectorAll('.rv-sp-bar').length === 1 && d60.querySelectorAll('.rv-sp-toggle').length === 1; })());

/* groups */
var vg = visit(publish(g60)), dg = vg.document, ug = parts(dg);
var shownG = shownOf(dg).map(nameOf);
check('60 in three groups: the first row (4) of each group, 12 in all',
  shownG.length === 12 && shownG.join('|') === [0, 1, 2, 3].map(function (i) { return 'Keynote person ' + i; }).concat([20, 21, 22, 23].map(function (i) { return 'Panel person ' + i; }), [40, 41, 42, 43].map(function (i) { return 'Jury person ' + i; })).join('|'), shownG);
check('...one search box and one button for the whole list', dg.querySelectorAll('.rv-sp-bar').length === 1 && ug.toggle.textContent === 'View all 60 speakers');
vg.type(ug.input, 'panel person 2');
var groupsShown = dg.querySelectorAll('[data-rv-speaker-group]').filter(function (g) { return !g.hasAttribute('data-rv-sp-off'); });
check('...a search hides a group nobody was found in, heading and all', shownOf(dg).length === 11 && groupsShown.length === 1 && groupsShown[0].querySelector('h3').textContent === 'Panel', shownOf(dg).map(nameOf));
vg.click(ug.clear); vg.click(ug.toggle);
check('...View all opens every group', shownOf(dg).length === 60 && dg.querySelectorAll('[data-rv-speaker-group]').every(function (g) { return !g.hasAttribute('data-rv-sp-off'); }));
var vu = visit(publish(groupedPage([2, 30, 5]))), du = vu.document;
check('uneven groups (2, 30, 5): 2 + 4 + 4, then 2 more of the long one: 12 in all, no group left out',
  shownOf(du).length === 12 && shownOf(du).filter(function (c) { return /^Keynote/.test(nameOf(c)); }).length === 2 && shownOf(du).filter(function (c) { return /^Panel/.test(nameOf(c)); }).length === 6 &&
  shownOf(du).filter(function (c) { return /^Jury/.test(nameOf(c)); }).length === 4, shownOf(du).map(nameOf));
check('13 without groups in a real template (data-rv-item): 12 and "View all 13 speakers"', (function () {
  var v = visit(publish(siteRecords.markMany('<!DOCTYPE html><html><head></head><body><section data-rv-section="speakers"><div class="row">' + itemCards(13) + '</div></section></body></html>'), 'live', { templateId: 'cx-leaders-forum' }));
  var ok = shownOf(v.document).length === 12 && parts(v.document).toggle.textContent === 'View all 13 speakers';
  v.type(parts(v.document).input, 'person 7');
  return ok && shownOf(v.document).length === 1 && nameOf(shownOf(v.document)[0]) === 'Person 7';
})());

/* an awards site: its people are the jury */
var va = visit(publish(p13, 'live', { event: { name: 'Awards', category: 'awards' } })), ua = parts(va.document);
check('an awards site says "jury members"', ua.toggle.textContent === 'View all 13 jury members' && ua.input.getAttribute('placeholder') === 'Search the jury by name or company');

/* the editor: nothing hidden */
var ve = visit(publish(p60, 'preview', { liveView: true })), de = ve.document;
check('in the site editor\'s live view everyone shows, with a note that is the editor\'s own',
  de.documentElement.hasAttribute('data-rv-editor-mode') && shownOf(de).length === 60 && !de.querySelector('.rv-sp-bar') && !de.querySelector('.rv-sp-toggle') &&
  de.querySelector('.rv-sp-note[data-rv-editor]').textContent === 'Visitors see the first 12 with View all and a search.');

/* the styles */
var CSS = fs.readFileSync(path.join(ROOT, 'templates', '_shared', 'rv-speakers.css'), 'utf8');
check('styles: a hidden card is hidden whatever the design says, targets are 44 px or more, colours follow the section, motion only when welcome',
  /\[data-rv-sp-off\]\s*\{\s*display:\s*none\s*!important/.test(CSS) && /\.rv-sp-toggle\s*\{[^}]*min-height:\s*48px/.test(CSS) && /\.rv-sp-clear\s*\{[^}]*width:\s*44px;\s*height:\s*44px/.test(CSS) &&
  /\.rv-sp-input\s*\{[^}]*min-height:\s*48px/.test(CSS) && /currentColor/.test(CSS) && /prefers-reduced-motion:\s*no-preference/.test(CSS) && !/transition/.test(CSS.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\}\s*\}/, '')));

if (failures.length) {
  console.error(failures.length + ' of ' + checks + ' checks FAILED:\n');
  failures.forEach(function (f) { console.error('  - ' + f + '\n'); });
  process.exit(1);
}
console.log('site-speakers: all ' + checks + ' checks passed');
process.exit(0);
