// node functions/lib/create-event-review-dates.test.js — two things Create Event showed that the made site did not
// match (tester's report, 24 Dec 2026):
//   1. the summary before Create read back only an event's start ("18 Feb 2027, 10:00am") and a longer event's dates
//      with no times: it now reads back when the event starts AND ends, each with its time, on the template path and
//      on the brief path (which said no date at all) — while the banner's own date line (eventDateLabel) is unchanged;
//   2. the gallery showed a design with its template's own two banner buttons ("Express Interest", "Join As a
//      Partner") where a site made from it has "Register now" and no second button: the gallery now runs the
//      design's own rules for those two buttons with the draft's words, for every one of the four ETB2B designs.
// The page runs in a vm over a fake DOM (fixtures/create-event-page.js). No network, no Firebase, no browser, no AI.
// Exits 1 on failure.
'use strict';
var F = require('./fixtures/create-event-page');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }
var SRC = F.SRC;
var p = F.load();
var review = p.ce('reviewDateLabel'), banner = p.ce('eventDateLabel');

/* ---------- 1. the summary's date: start and end ---------- */
var ONE = { dateMode: 'exact', start: '2027-02-18T10:00', end: '2027-02-18T18:00' };
var TWO = { dateMode: 'exact', start: '2027-02-18T10:00', end: '2027-02-19T18:00' };
check('1 a one-day event: its day, then when it starts and ends', review(ONE) === '18 Feb 2027, 10:00am – 6:00pm', review(ONE));
check('1 a longer event: when it starts and when it ends, each with its day', review(TWO) === '18 Feb 2027, 10:00am – 19 Feb 2027, 6:00pm', review(TWO));
check('1 across a year: both years', review({ dateMode: 'exact', start: '2026-12-31T19:30', end: '2027-01-01T01:15' }) === '31 Dec 2026, 7:30pm – 1 Jan 2027, 1:15am');
check('1 no end given: the start alone', review({ dateMode: 'exact', start: '2027-02-18T10:00', end: '' }) === '18 Feb 2027, 10:00am');
check('1 noon and midnight read as people say them', review({ dateMode: 'exact', start: '2027-02-18T12:00', end: '2027-02-18T23:59' }) === '18 Feb 2027, 12:00pm – 11:59pm');
check('1 no start yet: said so', review({ dateMode: 'exact', start: '', end: '' }) === 'Date not picked yet');
check('1 a month, a quarter, "to be announced" read as the site prints them',
  review({ dateMode: 'month', month: '2027-02' }) === 'February 2027' && review({ dateMode: 'quarter', quarter: 'Q1', year: '2027' }) === 'Q1 2027' &&
  review({ dateMode: 'tbd', dateNote: '' }) === 'Date to be announced', [review({ dateMode: 'month', month: '2027-02' }), review({ dateMode: 'quarter', quarter: 'Q1', year: '2027' })]);
check('1 the banner\'s date line is as it was (eventDateLabel feeds event.dateLabel)', banner(ONE) === '18 Feb 2027, 10:00am' && banner(TWO) === '18 Feb 2027 – 19 Feb 2027', [banner(ONE), banner(TWO)]);
check('1 the template path\'s summary uses it', /reviewRow\('Date', reviewDateLabel\(b\)\)/.test(SRC) && !/reviewRow\('Date', eventDateLabel\(b\)\)/.test(SRC));

/* the brief path's summary ("Generate your site?") now says the date too */
var S = p.ce('S');
S.basics.dateMode = 'exact'; S.basics.start = TWO.start; S.basics.end = TWO.end; S.basics.slug = 'qa-review-dates';
var items = p.ce('briefReview(false)').items;
check('1 the brief path\'s summary says when the event starts and ends', items.indexOf('Date: 18 Feb 2027, 10:00am – 19 Feb 2027, 6:00pm.') !== -1, items);
S.basics.dateMode = 'none';
check('1 …and nothing when the event has no date', !p.ce('briefReview(false)').items.some(function (t) { return /^Date:/.test(t); }));

/* ---------- 2. the gallery's banner buttons are the made site's ---------- */
var rulesOf = p.ce('bannerButtonRules');
['tech500', 'retail-leadership-summit', 'cx-leaders-forum', 'making-ai-work'].forEach(function (id) {
  var map = JSON.parse(F.read('templates/' + id + '/template.json')).content.map;
  var got = rulesOf(map);
  var rules = got.length === 1 ? got[0].fill : [];
  check('2 ' + id + ': the gallery runs only the design\'s two banner-button rules, from its hero entry',
    got.length === 1 && got[0].from === 'hero' && rules.length === 2 &&
    rules.some(function (r) { return r.value === '{hero.cta1}' && r.empty === 'keep'; }) && rules.some(function (r) { return r.value === '{hero.cta2}' && /^remove/.test(r.empty); }), got);
});
check('2 a design with no such buttons: nothing is run', rulesOf([{ from: 'hero', section: 'x', fill: [{ text: 'h1', value: '{hero.title}' }] }, { from: 'event', section: 'y', fill: [] }]).length === 0 && rulesOf(null).length === 0);

var filled = [];
p.ctx.RevampFill = { fill: function (doc, map, content) { filled.push({ doc: doc, map: map, content: JSON.parse(JSON.stringify(content)) }); return {}; } };
var doc = {}, cxMap = JSON.parse(F.read('templates/cx-leaders-forum/template.json')).content.map;
p.ce('showSiteButtons')({ doc: doc, template: { content: { map: cxMap } } });
check('2 a new draft: "Register now" and no second button (the made site\'s), on the gallery\'s page',
  filled.length === 1 && filled[0].doc === doc && filled[0].content.hero.cta1 === 'Register now' && filled[0].content.hero.cta2 === '' && Object.keys(filled[0].content).join() === 'hero', filled);
var seedHero = p.ce('seed')('hero');
check('2 the words are a new draft\'s own (seed), not written twice', seedHero.cta1 === 'Register now' && seedHero.cta2 === '');
p.ce('heroData = function(){ return { cta1: "Book your seat", cta2: "Partner with us" }; }');
p.ce('showSiteButtons')({ doc: doc, template: { content: { map: cxMap } } });
check('2 a draft with its own button words: the gallery shows those', filled.length === 2 && filled[1].content.hero.cta1 === 'Book your seat' && filled[1].content.hero.cta2 === 'Partner with us', filled[1]);
check('2 the gallery shows them each time a design is shown (after its sections are switched as the draft has them)',
  /applyExclusionsToCanvas\(canvas, t\.id\);\s*showSiteButtons\(canvas\);/.test(SRC));

if (failed) { console.error('create-event-review-dates: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
console.log('create-event-review-dates: all ' + passed + ' checks passed');
