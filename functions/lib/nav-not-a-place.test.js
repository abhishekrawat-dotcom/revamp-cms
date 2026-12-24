/* node functions/lib/nav-not-a-place.test.js — no internal names in a site's top bar (the tester's report of 24 Dec
   2026: the bar of the live CISO Secufest 2027 said "Closing cta", and every standard site made since 23 Dec "Closing
   Call to Act"). A closing call to act and a strip of figures are no places to go to: the bar built by the server
   (et-nav.js linksOf), the site editor adding links as sections are added (rv-nav-follow.js) and an already published
   page as it is served (site-a11y.js pagePass; et-runtime.js navPlan is checked in editor-polish.test.js) leave them
   out. The standard closing section is called "Closing banner"; an advanced site's sections keep the plan's names
   (own-sections.test.js), and a section with none is linked by its heading before its id. No network, no Firebase.
   Exits 1 listing every failure. */
'use strict';
var etNav = require('./et-nav');
var follow = require('../../templates/_shared/rv-nav-follow.js');
var hooks = require('./api')._testHooks;

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function ids(list) { return list.map(function (l) { return l.id; }).join(','); }

/* ---------- 1. the rule ---------- */
['closing-cta', 'closing', 'cta', 'cta-band', 'join-cta', 'take-your-seat', 'call-to-action', 'closing-cta-g4x2a', 'closing-cta-2',
  'by-the-numbers', 'stats', 'stats-3', 'key-stats', 'key-numbers', 'numbers', 'figures', 'in-figures', 'at-a-glance', 'statistics'].forEach(function (id) {
  ok(etNav.NOT_A_PLACE.test(id) && etNav.noLink(id), '1.1 "' + id + '" is no place to go to');
});
['overview', 'speakers', 'speaker-lineup', 'agenda', 'sponsors', 'faqs', 'contact-us', 'why-join-us', 'who-should-attend', 'about-vertical',
  'past-edition-glimpses', 'what-awaits', 'key-discussion-points', 'statement', 'factory-tour', 'ecstatic', 'castle', 'teams', 'order-of-play', 'prize-pool'].forEach(function (id) {
  ok(!etNav.noLink(id), '1.2 "' + id + '" is a place to go to');
});
ok(etNav.noLink('nav') && etNav.noLink('hero') && etNav.noLink('footer') && etNav.noLink('award-band') && !etNav.NOT_A_PLACE.test('footer'),
  '1.3 the bar, the banner, the footer and an award\'s band are never linked either, but a link the owner put to the footer is not taken from a page');

var RUNTIME = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'templates', '_shared', 'et-runtime.js'), 'utf8');
var copy = /var notAPlace = (\/.*\/);/.exec(RUNTIME);
ok(copy && copy[1] === String(etNav.NOT_A_PLACE) && etNav.NOT_A_PLACE === follow.NOT_A_PLACE, '1.4 the live bar\'s copy of the rule (et-runtime.js) is the same rule', copy && copy[1]);

/* ---------- 2. the bar the server builds ---------- */
var plan = [{ id: 'overview', name: 'Overview' }, { id: 'by-the-numbers', name: 'By the Numbers' }, { id: 'speakers', name: 'Speakers' },
  { id: 'closing-cta', name: 'Closing banner' }, { id: 'cta-band', name: '' }, { id: 'faqs', name: 'FAQs' }];
var links = etNav.linksOf(plan, 'ciso');
ok(ids(links) === 'overview,speakers,faqs', '2.1 no link to the closing call to act or the figures', links);
var gen = hooks.sanitizeDesignPlanSections({ sections: [{ id: 'overview', kind: 'custom' }, { id: 'by-the-numbers', kind: 'custom' }, { id: 'speakers', kind: 'speakers' }, { id: 'faqs', kind: 'faq' }] }, 'standard');
var closing = gen.filter(function (s) { return s.id === 'closing-cta'; })[0];
ok(closing && closing.name === 'Closing banner', '2.2 a standard site\'s closing section is called "Closing banner", plain words an editor knows', closing);
ok(!gen.some(function (s) { return /call to act/i.test(s.name); }), '2.3 "Closing Call to Act" is not a name any more');
var bar = etNav.sectionFor({ name: 'ETCISO Secufest 2027', start: '2027-02-05', designPlan: { sections: gen } }, { order: gen.map(function (s) { return s.id; }), portal: 'ciso', cta: false });
ok(bar.html.indexOf('href="#closing-cta"') === -1 && bar.html.indexOf('href="#by-the-numbers"') === -1 && bar.html.indexOf('href="#speakers"') !== -1 && !/Closing (?:cta|Call to Act|banner)/i.test(bar.html),
  '2.4 the stored bar of a standard site links neither, and no internal name is in it', bar.html.slice(0, 600));

/* ---------- 3. the words of a link: its name, else its heading, else its id ---------- */
ok(etNav.labelOf({ id: 'speaker-lineup', name: '', heading: 'Who is on stage' }) === 'Who is on stage', '3.1 a section with no name is linked by its heading');
ok(etNav.labelOf({ id: 'speaker-lineup', name: 'Speakers', heading: 'Who is on stage' }) === 'Speakers', '3.2 its name comes first');
ok(etNav.labelOf({ id: 'speaker-lineup' }) === 'Speaker lineup', '3.3 with neither, its id in words, as before');
var heads = etNav.headingsOf([{ id: 'speaker-lineup', html: '<section class="s"><style>h2{}</style><p class="kicker">Lineup</p><h2>Who is <em>on</em> stage&nbsp;</h2></section>' }, { id: 'x', html: '<div>none</div>' }]);
ok(JSON.stringify(heads) === '{"speaker-lineup":"Who is on stage"}', '3.4 the headings of generated sections, as words', heads);
var fromPage = etNav.headingsOf('<section data-rv-section="agenda" data-rv-key="agenda" id="agenda"><h2>The day, hour by hour</h2></section>');
ok(fromPage.agenda === 'The day, hour by hour', '3.5 and those of a saved page', fromPage);
var named = etNav.sectionFor({ name: 'X 2027', designPlan: { sections: [{ id: 'speaker-lineup', name: '', kind: 'speakers' }, { id: 'agenda', name: 'Agenda', kind: 'sessions' }] } },
  { order: ['speaker-lineup', 'agenda'], portal: '', cta: false, headings: { 'speaker-lineup': 'Who is on stage', agenda: 'The day' } });
ok(/<a href="#speaker-lineup">Who is on stage<\/a>/.test(named.html) && /<a href="#agenda">Agenda<\/a>/.test(named.html), '3.6 sectionFor links a section by its heading when the plan has no name for it', named.html.slice(0, 800));

/* ---------- 4. the site editor, as sections are added ---------- */
function sec(id, heading) { return '<section data-rv-section="' + id + '" data-rv-key="' + id + '" id="' + id + '"><h2>' + heading + '</h2></section>'; }
var PAGE0 = '<header data-rv-section="nav" data-rv-key="nav"><ul class="rv-etnav-list"><li><a href="#overview">Overview</a></li></ul></header>' + sec('hero', 'X') + sec('overview', 'Overview') + sec('footer', 'F');
var LINKS = [{ href: '#overview', text: 'Overview' }];
var before = follow.readSections(PAGE0);
var added = follow.plan(before, follow.readSections(PAGE0.replace(sec('footer', 'F'), sec('closing-cta', 'Be in the room') + sec('by-the-numbers', 'In numbers') + sec('speakers', 'Speakers') + sec('footer', 'F'))), LINKS);
ok(JSON.stringify(added.add.map(function (a) { return a.anchor; })) === '["speakers"]', '4.1 a closing call to act or a strip of figures added in the editor gets no link; a section of speakers does', added);

/* ---------- 5. a page published before: its bar as it is served ---------- */
var BAR = '<header class="rv-etnav" id="nav" data-rv-etnav data-rv-section="nav"><div class="rv-etnav-bar"><nav class="rv-etnav-links" aria-label="Sections"><ul class="rv-etnav-list">' +
  '<li><a href="#overview">Overview</a></li><li><a href="#by-the-numbers">By the numbers</a></li><li><a href="#speakers">Speakers</a></li>' +
  '<li><a href="#closing-cta">Closing cta</a></li><li><a href="#closing-cta" data-rv-form="register">Register</a></li><li><a href="#footer">Contact</a></li></ul></nav>' +
  '<a class="rv-etnav-cta" href="#closing-cta">Register</a></div></header>';
var PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>ETCISO Secufest 2027</title></head><body class="rv-generated" data-rv-template-id="gen-qa-nav">' + BAR +
  sec('hero', 'ETCISO Secufest 2027') + sec('overview', 'Overview') + sec('by-the-numbers', 'In numbers') + sec('speakers', 'Speakers') + sec('closing-cta', 'Be in the room') + '</body></html>';
var served = hooks.sitePagePass(PAGE, { mode: 'live', event: { name: 'ETCISO Secufest 2027', portal: 'ciso' }, templateId: 'gen-qa-nav' });
ok(served.indexOf('Closing cta') === -1 && served.indexOf('>By the numbers<') === -1, '5.1 the live bar no longer offers "Closing cta" or the figures', served.slice(served.indexOf('<ul class="rv-etnav-list">'), served.indexOf('</ul>') + 5));
ok(served.indexOf('<li><a href="#overview">Overview</a></li><li><a href="#speakers">Speakers</a></li><li><a href="#closing-cta" data-rv-form="register">Register</a></li><li><a href="#footer">Contact</a></li></ul>') !== -1,
  '5.2 every other link stays, in its order: one the owner pointed at a form, and one to the footer', served.slice(served.indexOf('<ul class="rv-etnav-list">'), served.indexOf('</ul>') + 5));
ok(served.indexOf('<a class="rv-etnav-cta" href="#closing-cta">Register</a>') !== -1 && served.indexOf('data-rv-section="closing-cta"') !== -1, '5.3 the bar\'s main button and the closing section itself are untouched');
ok(hooks.sitePagePass(served, { mode: 'live', event: { name: 'ETCISO Secufest 2027', portal: 'ciso' }, templateId: 'gen-qa-nav' }) === served, '5.4 served again, the page comes out the same');
var other = '<!DOCTYPE html><html><head><title>x</title></head><body><ul class="menu"><li><a href="#closing-cta">Closing</a></li></ul></body></html>';
ok(hooks.sitePagePass(other, { mode: 'live', event: { name: 'X' }, templateId: 'cx-leaders-forum' }).indexOf('<li><a href="#closing-cta">Closing</a></li>') !== -1, '5.5 a list that is not ETB2B\'s top bar is left alone');

if (failures.length) { console.log('nav-not-a-place: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('nav-not-a-place: all ' + checks + ' checks passed');
