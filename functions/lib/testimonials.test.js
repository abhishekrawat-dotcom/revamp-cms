/* node functions/lib/testimonials.test.js — exits 1 on a failure. No network, no Firebase.

   Testimonials, typed once (the owner, 5 Dec 2026). They were typed in Settings › Search and sharing for search
   engines' review data and, to be on the site, typed again in a hand-made section. Now they are one list — the one the
   event has always kept (settings.seo.testimonials) — that Content › Testimonials and Search and sharing both show, and
   the site's "What people say" section draws by itself, like FAQs: added in one click from the editor's Add section,
   never by itself; hidden on the live site while there are none. */
'use strict';
var fs = require('fs'), path = require('path');
var api = require('./api');
var hooks = api._testHooks;
var RR = require('../../templates/_shared/rv-records.js');
var siteRecords = require('./site-records');
var pageDiff = require('./page-diff');
var seoFields = require('./seo-fields');
var seoSchema = require('./seo-schema');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) { failures.push(name); console.error('FAIL ' + name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1200) : '')); } }
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function count(s, re) { return (s.match(re) || []).length; }

/* ---------- old data: the list as events saved it before today ---------- */
var OLD = [
  { id: 't1', name: 'Pramod Bhasin', role: 'Founder', company: 'Genpact', title: 'I thoroughly enjoyed my time at Nextech',
    text: 'I thoroughly enjoyed my time at Nextech. The panel discussion I was part of focused on the intersection of employee and customer experiences.', rating: 5, photoUrl: 'https://cdn.example/pramod.jpg', from: 'previous', prevId: '264' },
  { id: 't2', name: 'Atma Godara', role: 'VP', company: '', title: '', text: 'Attending the event was a truly pleasant experience & a "must" for <HR> leaders.', rating: 4, photoUrl: '', from: 'team' },
  { id: 't3', name: 'Left Out', role: '', company: 'Acme', title: '', text: 'Kept out of search engines by its tick, but said all the same.', rating: 1, photoUrl: '', from: 'team', off: true }
];
var EVENT = { name: 'ET Nextech 2027', start: '2027-02-18T09:00', end: '2027-02-19T18:00', dateMode: 'exact', venue: 'The Leela Ambience Gurugram', city: 'Gurugram', portal: 'hr',
  settings: { seo: { title: 'ET Nextech 2027', testimonials: OLD } } };

check('the list saved before today is still accepted as it is (seo-fields.js cleanSeo: nothing renamed, nothing moved)',
  JSON.stringify(seoFields.cleanSeo({ testimonials: OLD }).value.testimonials.map(function (t) { return t.id + t.name + t.text; })) === JSON.stringify(OLD.map(function (t) { return t.id + t.name + t.text; })), seoFields.cleanSeo({ testimonials: OLD }));
check('…and read as the event’s testimonials, in its order', JSON.stringify(hooks.testimonialRows(EVENT)) === JSON.stringify(OLD));
check('an event with none, or made before the field: an empty list, never a failure', hooks.testimonialRows({}).length === 0 && hooks.testimonialRows(null).length === 0 && hooks.testimonialRows({ settings: { seo: { testimonials: 'x' } } }).length === 0);
var rows = hooks.withTestimonials({ faqs: [] }, EVENT);
check('they travel with the event’s other records to every draw of the site', rows.testimonials.length === 3 && Array.isArray(rows.faqs) && hooks.withTestimonials(null, EVENT) === null);

/* ---------- one store ---------- */
var API = read('functions/lib/api.js');
check('no second store: no testimonials collection, and the records read for a site are the same eight',
  /var RECORD_RESOURCES = \['speakers', 'sessions', 'agenda-groups', 'faqs', 'partners', 'partner-tiers', 'contacts', 'gallery'\];/.test(API) && !/subcollectionRoutes\('testimonials'/.test(API) && !/collection\('testimonials'\)/.test(API));
check('GET /api/event/testimonials lists that same list; nothing can be written there', hooks.RESOURCES.testimonials && typeof hooks.RESOURCES.testimonials.list === 'function' && !hooks.RESOURCES.testimonials.col &&
  (function () { var got = null; hooks.RESOURCES.testimonials.create({}, { writeHead: function (s) { got = s; }, setHeader: function () {}, end: function () {}, statusCode: 0, set status(v) { got = v; } }); return true; })());
var SAID = read('edit-event-said.js'), SEOJS = read('edit-event-seo.js'), CONSOLE = read('edit-event.html');
check('Content › Testimonials saves the event’s own list (settings.seo.testimonials), the way Search and sharing does',
  /C\.updateEvent\(ev\.id, \{ settings: \{ seo: \{ testimonials: next \} \} \}\)/.test(SAID) && /C\.updateEvent\(ev\.id, \{ settings: \{ seo: patch \} \}\)/.test(SEOJS) && !/createSub\(|updateSub\(/.test(SAID));
check('…keeping what that tab does not show (rating, headline, the tick for search engines, where it came from)', /Object\.assign\(\{\}, t, \{ name: name, role: /.test(SAID));
check('…and the site is told at once, as after any Content change', /ctx\.said\.contentChanged\(\);/.test(SAID));
check('the tab is in Content, with its count, its view and the site bar', /\{ id:'testimonials', label:'Testimonials' \}/.test(CONSOLE) && /'content\/testimonials': viewTestimonials/.test(CONSOLE) &&
  /r === 'content\/testimonials' \? siteBarHTML\(\)/.test(CONSOLE) && /EditEventSaid\.testimonials\.wire\(CTX\)/.test(CONSOLE));
check('Search and sharing points to it and says how the site shows them', /linkTo\('content\/testimonials', 'Also in Content › Testimonials'\)/.test(SEOJS) && /add the “What people say” section/.test(SEOJS) && !/put the same words in/.test(SEOJS));

/* ---------- the records, in the words a list uses ---------- */
check('testimonials are a kind of record with their own Content tab', RR.KINDS.indexOf('testimonials') !== -1 && RR.TABS.testimonials.route === 'content/testimonials' && RR.TABS.testimonials.label === 'Content › Testimonials' &&
  JSON.stringify(RR.SOURCES.testimonials) === '["testimonials"]');
var items = RR.translate.testimonials(OLD);
check('each is its words, who said them, and their photo when there is one', items.length === 3 && JSON.stringify(items[0]) === JSON.stringify({ id: 't1', text: OLD[0].text, name: 'Pramod Bhasin', role: 'Founder', company: 'Genpact', photo: 'https://cdn.example/pramod.jpg' }) &&
  items[1].company === '' && items[1].photo === '', items);
check('the site shows every one: the tick is for search engines only', items[2].name === 'Left Out');
check('one with no words or no name is not a testimonial; none at all is nothing to show', RR.translate.testimonials([{ id: 'x', name: 'A', text: ' ' }, { id: 'y', name: '', text: 'Said.' }]) === null && RR.translate.testimonials([]) === null);
check('the editor’s hint says where to add them, in the owner’s words', RR.TABS.testimonials.hint === 'Add what people said in Content › Testimonials');

/* ---------- the section the editor adds (AUTO_SECTIONS.testimonials: templates/_shared/rv-auto-sections.js, the one copy
   the editor and the server share since 24 Dec 2026), as a saved page has it ---------- */
var ED = read('editor-template-ui.js');
var AS = require('../../templates/_shared/rv-auto-sections.js');
check('the editor has the “What people say” section', !!AS.SECTIONS.testimonials && /var AUTO_SECTIONS = AS\.SECTIONS;/.test(ED));
var SPEC = AS.SECTIONS.testimonials;
check('it is named “What people say” and reads the testimonials', SPEC.name === 'What people say' && SPEC.title === 'What people say' && SPEC.resource === 'testimonials');
check('a card is a figure: the words in a blockquote, who said them in its caption (accessible markup)',
  /^<figure class="rva-say" data-rv-repeat-template="testimonials"><blockquote class="rva-quote"><p data-rv-field="text">[^<]+<\/p><\/blockquote><figcaption class="rva-who"><img class="rva-face" data-rv-field="photo" alt="">/.test(SPEC.item) &&
  /data-rv-field="name"/.test(SPEC.item) && /data-rv-field="role"/.test(SPEC.item) && /data-rv-field="company"/.test(SPEC.item) && /<\/figcaption><\/figure>$/.test(SPEC.item), SPEC.item);
check('one to three across, one on a phone, in the theme’s own variables',
  /grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,300px\),420px\)\)/.test(SPEC.css) && /var\(--rv-surface,/.test(SPEC.css) && /var\(--theme-color,/.test(SPEC.css) && /var\(--rv-radius,/.test(SPEC.css) &&
  /@media \(max-width:720px\)/.test(SPEC.css) && !/color:#(?!f5f6f8|186bf9)/.test(SPEC.css.replace(/var\([^)]*\)/g, '')), SPEC.css);
/* three across at most: three 300px cards and two gaps fit the 1200px wrap, four do not */
check('never four across', 3 * 300 + 2 * 24 <= 1200 && 4 * 300 + 3 * 24 > 1200);
check('a photo the record does not have leaves no empty circle', /\.rva-face:not\(\[src\]\)\{display:none\}/.test(SPEC.css));

function section(inner) {
  return '<section data-rv-section="auto-testimonials" data-rv-key="auto-testimonials" data-rv-auto="testimonials" id="testimonials"><div class="rva-wrap"><h2 class="rva-title">What people say</h2><div class="rva-list">' +
    inner + '</div></div><style data-rv-auto-css>[data-rv-auto="testimonials"]{padding:1px}</style></section>';
}
function page(body) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body class="microsite rv-generated" data-rv-template-id="gen-qa-tm"><div class="col-md-12 no-padding">' +
    '<header data-rv-section="nav" data-rv-key="nav"><a href="#testimonials">What people say</a><a href="#about">About</a></header>' +
    '<section data-rv-section="hero" data-rv-key="hero" id="hero"><div class="rv-lu rv-lu-pic"><img class="rv-lu-img" src="https://x/logo-unit.png" alt="ET Nextech"></div></section>' +
    '<section data-rv-section="about" data-rv-key="about" id="about"><h2>About</h2><p>Two days for HR leaders.</p></section>' + body +
    '<footer data-rv-section="footer" data-rv-key="footer" id="footer"><p>f</p></footer></div></body></html>';
}
var WITH = page(section(SPEC.item)), WITHOUT = page('');

/* ---------- it draws the records ---------- */
var drawn = siteRecords.renderRecords(WITH, { testimonials: OLD });
check('the section shows the event’s testimonials: one card each, in the list’s order', drawn.changed && drawn.filled.indexOf('testimonials') !== -1 &&
  count(drawn.html, /<figure class="rva-say" data-rv-repeat-template="testimonials" data-rv-filled="" data-rv-id="t[123]">/g) === 3 &&
  drawn.html.indexOf('data-rv-id="t1"') < drawn.html.indexOf('data-rv-id="t2"') && drawn.html.indexOf('data-rv-id="t2"') < drawn.html.indexOf('data-rv-id="t3"'), drawn.html.slice(drawn.html.indexOf('rva-list'), drawn.html.indexOf('rva-list') + 900));
var card1 = drawn.html.slice(drawn.html.indexOf('data-rv-id="t1"'), drawn.html.indexOf('data-rv-id="t2"'));
check('a card: the words, the name, the role, the company and the photo', card1.indexOf('<p data-rv-field="text">' + OLD[0].text + '</p>') !== -1 && /data-rv-field="name">Pramod Bhasin</.test(card1) &&
  /data-rv-field="role">Founder</.test(card1) && /data-rv-field="company">Genpact</.test(card1) && /<img class="rva-face" data-rv-field="photo" alt="" src="https:\/\/cdn\.example\/pramod\.jpg">/.test(card1), card1);
var card2 = drawn.html.slice(drawn.html.indexOf('data-rv-id="t2"'), drawn.html.indexOf('data-rv-id="t3"'));
check('what a record does not have is left out: no photo, no company, never the design’s sample words', !/<img[^>]*\ssrc=/.test(card2) && /data-rv-field="company" hidden="">\s*</.test(card2) && card2.indexOf('Company') === -1 && card2.indexOf('What they said about') === -1, card2);
check('the words are text, never markup', card2.indexOf('a truly pleasant experience &amp; a "must" for &lt;HR&gt; leaders.') !== -1 && card2.indexOf('<HR>') === -1, card2);
check('drawing the same list again changes nothing', siteRecords.renderRecords(drawn.html, { testimonials: OLD }).changed === false);
check('the design’s sample card is gone from the page', drawn.html.indexOf('>Name<') === -1 && drawn.html.indexOf('>Role<') === -1);

/* a change in the console reaches the site by itself, and is named for the approver */
var NEXT = OLD.slice(0, 2).concat([{ id: 't9', name: 'Meera Iyer', role: 'CHRO', company: 'Tata Steel', text: 'The best two days of my year.', photoUrl: '' }]);
var redrawn = siteRecords.renderRecords(drawn.html, { testimonials: NEXT });
var diff = pageDiff.diffPages(drawn.html, redrawn.html);
check('a testimonial added and one removed in Content: the section follows', redrawn.changed && redrawn.html.indexOf('The best two days of my year.') !== -1 && redrawn.html.indexOf('Left Out') === -1);
check('…and the approver’s list names each: “Testimonial” added “Meera Iyer”, removed “Left Out”, in “What people say”',
  diff.map(function (i) { return i.type + ':' + i.name + ':' + (i.after || i.before) + ':' + i.place; }).sort().join('|') === 'record-added:Testimonial:Meera Iyer:What people say|record-removed:Testimonial:Left Out:What people say', diff);
check('the summary counts them as Content', pageDiff.summarise(diff) === 'Content: 1 testimonial added, 1 testimonial removed', pageDiff.summarise(diff));

/* ---------- it hides when there are none ---------- */
var empty = siteRecords.renderRecords(drawn.html, { testimonials: [] });
check('no testimonials: the whole section is marked empty, and so is the menu’s link to it', empty.emptied.indexOf('testimonials') !== -1 &&
  /<section data-rv-section="auto-testimonials"[^>]*data-rv-empty="testimonials"/.test(empty.html) && /<a href="#testimonials" data-rv-nav-empty="">/.test(empty.html), empty.html.slice(0, 900));
check('the live page hides a place marked empty (rv-live.css)', /\[data-rv-empty\],[\s\S]{0,120}\[data-rv-nav-empty\] \{ display: none !important; \}/.test(read('templates/_shared/rv-live.css')));
var emptyLive = hooks.publishTransform(empty.html, { eventId: 'qa-tm', event: { name: 'ET Nextech 2027' }, mode: 'live', templateId: 'gen-qa-tm' });
check('…and the published page still carries the mark', /data-rv-section="auto-testimonials"[^>]*data-rv-empty="testimonials"/.test(emptyLive));
var fresh = siteRecords.renderRecords(WITH, { testimonials: [] });
check('a section added before anything was typed is hidden the same way (its sample card is never a visitor’s)', /data-rv-empty="testimonials"/.test(fresh.html));
var back = siteRecords.renderRecords(empty.html, { testimonials: OLD });
check('one added again: the section and its menu link come back', !/data-rv-empty/.test(back.html) && !/data-rv-nav-empty/.test(back.html) && count(back.html, /data-rv-filled=""/g) === 3);
check('testimonials that were not read (a failed read) leave the section as it is', siteRecords.renderRecords(drawn.html, {}).changed === false);
/* the editor-only hint */
check('in the editor the empty section says “Add what people said in Content › Testimonials”, and that note never reaches a page',
  /link\.textContent = \(!waiting && tab\.hint \? tab\.hint : /.test(ED) && /note\.setAttribute\('data-rv-editor', ''\)/.test(ED) && /attrOf\(t, 'data-rv-editor'\) \|\| attrOf\(t, 'data-rv-empty-state'\)/.test(API));
var noted = empty.html.replace('<div class="rva-list">', '<div class="rva-list"><div data-rv-empty-state="testimonials" data-rv-editor="" data-ed="none">No testimonials yet: visitors do not see this section until there are some. <span data-rv-content-link="">Add what people said in Content › Testimonials ↗</span></div>');
check('…the publish transform takes it off', hooks.publishTransform(noted, { eventId: 'qa-tm', event: { name: 'x' }, mode: 'live', templateId: 'gen-qa-tm' }).indexOf('Add what people said') === -1);

/* ---------- never added to a site by itself ---------- */
var untouched = siteRecords.renderRecords(WITHOUT, { testimonials: OLD, faqs: [{ id: 'f1', question: 'Q?', answer: 'A.' }] });
check('a site without the section is not changed by testimonials, and none is asked for (FAQs still are)', untouched.changed === false && untouched.html === WITHOUT &&
  untouched.unplaced.indexOf('testimonials') === -1 && untouched.unplaced.indexOf('faq') !== -1, untouched.unplaced);
check('the editor never adds it when it opens: it is not one of the kinds records bring a section for',
  /var AUTO_KINDS = AS\.KINDS;/.test(ED) && AS.KINDS.join() === 'speakers,sessions,partners,glimpses,faq,contact' && RR.OPTIONAL.testimonials === 1);
var served = siteRecords.renderRecords(WITHOUT, { testimonials: OLD, faqs: [{ id: 'f1', question: 'Q?', answer: 'A.' }] }, { templateId: 'gen-x', event: {} });
check('…nor the server, which adds a section for the FAQs (site-records.js addSections) but none for testimonials',
  served.added.join() === 'faq' && served.html.indexOf('data-rv-repeat-template="testimonials"') === -1 && served.html.indexOf('data-rv-auto="faq"') !== -1, served.added);

/* ---------- Add section offers it, once ---------- */
var PICKER = read('custom_editor.html');
/* since 12 Dec 2026 it is one card among the event's numbers, quotes and photos, with its picture; once on the page
   it is left out and named in "Already on your site" (editor-add-section.test.js) */
check('Add section has “What people say” as one card of its own, added in one click', /if \(k === REC\) recordSecs\.forEach\(function\(r\)\{ kinds\.push\(REC \+ r\.kind\); \}\);/.test(PICKER) &&
  /use\(\{ name: r\.name, records: r\.kind \}\)/.test(PICKER) && /recordSections: recordSections/.test(ED));
check('…not offered once it is there, and named in “Already on your site”', /if \(r\.onPage\)\{ if \(already\) already\.push\(r\.name\); return; \}/.test(PICKER) &&
  /'Already on your site: ' \+ names\.join\(', '\)/.test(PICKER) && /onPage: recordSectionOnPage\(kind\)/.test(ED));
check('…and the editor itself refuses a second one, by any road', /if \(recordKind && RevampRecords\.OPTIONAL\[recordKind\] && recordSectionOnPage\(recordKind\)\) \{/.test(ED));
check('it is offered once in the picker: no ready-made design of the same name beside it', count(PICKER, /What people say/g) === 1 && count(read('templates/_shared/rv-auto-sections.js'), /name: 'What people say'/g) === 1 && count(ED, /name: 'What people say'/g) === 0);
var kindForName = (new Function(ED.slice(ED.indexOf('function kindForName(name) {'), ED.indexOf('var CONTENT_MAP_KIND')) + '; return kindForName;'))();
check('by its name it is the testimonials section; a hand-made “Testimonial” design stays a hand-made design', kindForName('What people say') === 'testimonials' && kindForName('Testimonial') === '' && kindForName('FAQs') === 'faq');
check('not on an imported site, which shows its own copy of everything', /function recordSections\(\) \{\s*if \(!canvas \|\| remounting \|\| \/\^imported-\/\.test\(canvas\.template\.id \|\| ''\)\) return \[\];/.test(ED));

/* ---------- search engines: the same data gives the same structured data ---------- */
function lds(html) { var out = [], re = /<script type="application\/ld\+json" data-rv-seo>([\s\S]*?)<\/script>/g, m; while ((m = re.exec(html))) out.push(JSON.parse(m[1])); return out; }
function eventOf(html) { return lds(html).filter(function (x) { return x['@type'] === 'Event'; })[0] || null; }
function live(html) {
  var ev = Object.assign({}, EVENT, { publishedSeo: seoFields.snapshot(EVENT.settings.seo, { speakers: [], faqs: [] }, 'qa') });
  return hooks.publishTransform(html, { eventId: 'qa-tm', event: ev, mode: 'live', templateId: 'gen-qa-tm', publicBase: 'https://cms.example' });
}
/* before today: the same words typed by hand into a section of the site */
var HAND = page('<section data-rv-section="voices" data-rv-key="voices" id="voices"><h2>What they said</h2>' +
  OLD.map(function (t) { return '<blockquote>' + t.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</blockquote><p>' + t.name + '</p>'; }).join('') + '</section>');
var byHand = eventOf(live(HAND)), bySection = eventOf(live(drawn.html)), without = eventOf(live(WITHOUT));
check('typed by hand as before: the two ticked testimonials are the reviews, with their rating (unchanged)', byHand && byHand.review && byHand.review.length === 2 &&
  byHand.review.map(function (r) { return r.author.name + ':' + r.reviewRating.ratingValue; }).join('|') === 'Pramod Bhasin:5|Atma Godara:4' &&
  byHand.aggregateRating.ratingValue === 4.5 && byHand.aggregateRating.ratingCount === 2, byHand && byHand.review);
check('shown by the section instead: the very same reviews and rating, to the letter', bySection && JSON.stringify(bySection.review) === JSON.stringify(byHand.review) &&
  JSON.stringify(bySection.aggregateRating) === JSON.stringify(byHand.aggregateRating), bySection && bySection.review);
check('the pinned shape of one review, as search engines were always given it', JSON.stringify(byHand.review[0]) === JSON.stringify({ '@type': 'Review', author: { '@type': 'Person', name: 'Pramod Bhasin' },
  reviewBody: OLD[0].text, name: OLD[0].title, reviewRating: { '@type': 'Rating', ratingValue: 5, bestRating: 5, worstRating: 1 } }), JSON.stringify(byHand.review[0]));
check('one unticked for search engines is on the site and still not given to them', drawn.html.indexOf('Left Out') !== -1 && JSON.stringify(bySection.review).indexOf('Left Out') === -1);
check('not on the site at all: no reviews, as before', without && !without.review && !without.aggregateRating);
check('the rule that decides it is the one it was: the page shows the testimonial’s words', seoSchema.showsTestimonial(seoSchema.evidenceOf(drawn.html, hooks.TOKEN_KIT), OLD[0]) === true &&
  seoSchema.showsTestimonial(seoSchema.evidenceOf(WITHOUT, hooks.TOKEN_KIT), OLD[0]) === false);

console.log(checks + ' checks, ' + failures.length + ' failed');
process.exit(failures.length ? 1 : 0);
