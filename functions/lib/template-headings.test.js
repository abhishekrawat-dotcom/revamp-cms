/* node functions/lib/template-headings.test.js — a heading another event's design left on a page, naming that event or
   its audience, holds the version back (lib/template-headings.js; the tester's report of 24 Dec 2026: a site went live
   still headed "Quotes from CX Leaders", the CX Leaders Forum design's own heading, and was only warned that the
   section had nothing but its heading). Learned from every real template and from the template gallery, whatever the
   site's design; a heading every site has never counts, nor a word of this event's own. Through the site check
   (api.js siteCheckOf) it is a 'block' worded as the other blocks are, a 'warn' when the live page shows it already.
   No network: Firebase is an in-memory stand-in. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path');
var TH = require('./template-headings');
var SC = require('./site-checks');
var api = require('./api');
var kit = api._testHooks.TOKEN_KIT;

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
var ROOT = path.join(__dirname, '..', '..');
function section(id, sec) { return fs.readFileSync(path.join(ROOT, 'templates', id, 'sections', sec, 'index.html'), 'utf8'); }
function page(body, gen) { return '<!DOCTYPE html><html><head><title>x</title></head><body' + (gen ? ' class="rv-generated" data-rv-template-id="gen-x"' : '') + '>' + body + '</body></html>'; }
function sec(id, inner) { return '<section data-rv-section="' + id + '" data-rv-key="' + id + '" id="' + id + '">' + inner + '</section>'; }
function texts(hits) { return hits.map(function (h) { return h.text; }); }

/* ---------- 1. the words that name an event ---------- */
ok(JSON.stringify(TH.namingWords('CX Leaders Forum')) === '["cx"]', '1.1 "CX Leaders Forum" is named by cx', TH.namingWords('CX Leaders Forum'));
ok(JSON.stringify(TH.namingWords('Retail Leadership Summit')) === '["retail"]', '1.2 "Retail Leadership Summit" by retail', TH.namingWords('Retail Leadership Summit'));
ok(JSON.stringify(TH.namingWords('TECH500 tech500')) === '["tech500"]' && JSON.stringify(TH.namingWords('Making AI Work')) === '["ai"]', '1.3 TECH500 by tech500, Making AI Work by ai');
ok(JSON.stringify(TH.namingWords('ETCISO Secufest 2027 — The Annual Summit')) === '["etciso","secufest"]', '1.4 a year and the words every event shares name nothing', TH.namingWords('ETCISO Secufest 2027 — The Annual Summit'));
ok(TH.namingWords('Speakers Conclave').length === 0 && TH.namingWords('About Us').length === 0, '1.5 a name made of section words names nothing');

/* ---------- 2. what the real templates teach ---------- */
var known = TH.learnTemplates(kit);
var quotes = known['quotes from cx leaders'] || [];
ok(quotes.length === 1 && quotes[0].template === 'cx-leaders-forum' && quotes[0].from === 'CX Leaders Forum' && quotes[0].sample === false,
  '2.1 the CX Leaders Forum design\'s "Quotes from CX Leaders" (not marked as a sample) is known', quotes);
ok(!!known['factoids of the retail industry'] && !!known['retail revolution resilience'], '2.2 the Retail design\'s headings naming retail are known, a part of one too');
['speakers', 'faqs', 'gallery', 'who should attend', 'contact us', 'frequently asked questions', 'key discussion points', 'why join us', 'our speakers', 'about etretail', 'about etcio']
  .forEach(function (k) { ok(!known[k], '2.3 a heading every site has is never kept: "' + k + '"'); });
ok(Object.keys(known).every(function (k) { return known[k].every(function (e) { return e.words.some(function (w) { return k.split(' ').indexOf(w) !== -1; }); }); }), '2.4 every heading kept has a word naming its event');

/* ---------- 3. on a page ---------- */
var CFO = { name: 'ETCFO Finance Leaders Summit 2027', portal: 'cfo', site: { templateId: 'gen-x' } };
function find(html, ev, known2) {
  ev = ev || CFO;
  return TH.findIn(html, Object.assign({}, kit, { names: { testimonials: 'What Leaders Say' } }), known2 || known, { own: TH.ownWords(ev), templateId: (ev.site && ev.site.templateId) || '', eventId: ev.id || 'qa-heads' });
}
var LEFT = page(sec('testimonials', '<div class="page_hdng4"><h2>Quotes from CX Leaders</h2></div><p>Our delegates speak.</p>'), true);
var hits = find(LEFT);
ok(hits.length === 1 && hits[0].text === 'Quotes from CX Leaders' && hits[0].sections[0] === 'What Leaders Say' && hits[0].places[0].key === 'testimonials' && hits[0].from[0] === 'CX Leaders Forum',
  '3.1 the tester\'s heading on an AI-designed site of another event is found, with its section and where it came from', hits);
ok(find(page(sec('q', '<h2>QUOTES  from&nbsp;CX leaders!</h2>'))).length === 1, '3.2 case, spacing and punctuation aside');
ok(find(page(sec('q', '<h2>Quotes from CX leaders across India</h2>'))).length === 0, '3.3 a heading of the owner\'s own that only shares the phrase is theirs');
ok(find(LEFT, { name: 'ETBrandEquity CX Awards 2027', site: { templateId: 'gen-x' } }).length === 0, '3.4 a CX event may say CX: a word of the event\'s own never counts');
ok(find(LEFT, { name: 'Brand Summit', description: 'Where India\'s customer experience (CX) chiefs meet.', site: { templateId: 'gen-x' } }).length === 0, '3.5 …nor one its description says');
var GENERIC = ['Speakers', 'Agenda', 'Partners', 'Sponsors', 'FAQs', 'Frequently Asked Questions', 'Contact Us', 'Gallery', 'About Us', 'About the event', 'Who Should Attend', 'Key Discussion Points', 'Why Join Us', 'Our Speakers', 'Overview'];
ok(find(page(GENERIC.map(function (g, i) { return sec('s' + i, '<h2>' + g + '</h2>'); }).join('')), { name: '' }).length === 0, '3.6 headings every site has never count, even for an event with no words of its own');
var RETAIL_LEFT = page(sec('factoids', '<h2>Factoids of the Retail Industry</h2>') + sec('overview', '<h2><span>About ETCFO Finance Leaders Summit 2027</span>Retail. Revolution. Resilience.</h2>'));
ok(JSON.stringify(texts(find(RETAIL_LEFT))) === '["Factoids of the Retail Industry","About ETCFO Finance Leaders Summit 2027 Retail. Revolution. Resilience."]',
  '3.7 the Retail design\'s heading, and the part of one left beside the event\'s own words, on another event\'s site', texts(find(RETAIL_LEFT)));
ok(find(RETAIL_LEFT, { name: 'Phygital Summit 2027', portal: 'retail', site: { templateId: 'retail-leadership-summit' } }).length === 0, '3.8 an ETRetail event (its portal) keeps them: retail is its own');
ok(find(RETAIL_LEFT, { name: 'India Retailers Meet', site: { templateId: 'gen-x' } }).length === 0, '3.9 "retailers" in its name makes retail its own');
var STACK = page(sec('pillars', section('cx-leaders-forum', 'pillars')));
ok(find(STACK, { name: 'ETCFO Meet', site: { templateId: 'cx-leaders-forum' } }).length === 0, '3.10 on a site of the same design, a heading it marks as a sample is left to the samples\' check');
ok(JSON.stringify(texts(find(STACK))) === '["The CX Investment Stack Is Getting Bigger"]', '3.11 on another design it counts', texts(find(STACK)));
var HIDDEN = page('<header data-rv-section="nav" data-rv-etnav><h2>Quotes from CX Leaders</h2></header>' + sec('a', '<h2 hidden>Quotes from CX Leaders</h2>') + sec('b', '<template><h2>Quotes from CX Leaders</h2></template>'));
ok(find(HIDDEN).length === 0, '3.12 a heading no visitor reads, or one in ETB2B\'s own bar, is not one');
var TWICE = page(sec('a', '<h2>Quotes from CX Leaders</h2>') + sec('b', '<h3>Quotes from CX Leaders</h3>'));
ok(find(TWICE).length === 1 && find(TWICE)[0].count === 2 && find(TWICE)[0].places.length === 2, '3.13 the same heading twice is one finding, with both places');

/* ---------- 4. the template gallery ---------- */
var gallery = TH.learnGallery([
  { html: sec('why-g1', '<h2>Why attend Secufest</h2><h3>Speakers</h3>'), fromEvent: { id: 'ciso-secufest-2027', name: 'ETCISO Secufest 2027' } },
  { html: sec('x', '<h2>Speakers Conclave highlights</h2>'), fromEvent: { id: 'sc', name: 'Speakers Conclave' } },
  { html: '<p>not a section', fromEvent: null }
], kit);
ok(Object.keys(gallery).join('|') === 'why attend secufest', '4.1 the gallery teaches a heading naming the event it was saved from, and nothing every site has', Object.keys(gallery));
var both = TH._test.merge(known, gallery);
var G = page(sec('why-g1abc', '<h2>Why attend Secufest</h2>'));
ok(JSON.stringify(find(G, CFO, both).map(function (h) { return h.from; })) === '[["ETCISO Secufest 2027"]]', '4.2 on another event\'s site it counts, from that event', find(G, CFO, both));
ok(find(G, { id: 'ciso-secufest-2027', name: 'Something else', site: { templateId: 'gen-x' } }, both).length === 0, '4.3 on the site it was saved from it is that event\'s own');

/* ---------- 5. find(): the gallery read through Firebase, and what the live page shows already ---------- */
function fakeFb(docs) {
  var reads = 0;
  return { reads: function () { return reads; }, db: { collection: function (name) {
    var q = { select: function () { return q; }, limit: function () { return q; }, get: function () {
      reads++;
      if (name !== (process.env.SECTION_GALLERY_COL || 'sectionGallery')) return Promise.resolve({ docs: [] });
      return docs === 'fail' ? Promise.reject(new Error('unavailable')) : Promise.resolve({ docs: docs.map(function (d) { return { data: function () { return d; } }; }) });
    } };
    return q;
  } } };
}
var quiet = console.error;
(async function () {
  console.error = function () {};
  var fb = fakeFb([{ html: sec('why', '<h2>Why attend Secufest</h2>'), fromEvent: { id: 'ciso-secufest-2027', name: 'ETCISO Secufest 2027' } }]);
  TH._test.forgetGallery();
  var out = await TH.find(fb, { event: CFO, eventId: 'qa-heads', kit: kit, page: page(sec('a', '<h2>Why attend Secufest</h2>') + sec('b', '<h2>Quotes from CX Leaders</h2>')), livePage: page(sec('b', '<h2>Quotes from CX Leaders</h2>')) });
  ok(JSON.stringify(texts(out.hits)) === '["Why attend Secufest","Quotes from CX Leaders"]', '5.1 the gallery\'s headings and the templates\' are both found', texts(out.hits));
  ok(out.onLive(out.hits[1]) === true && out.onLive(out.hits[0]) === false, '5.2 onLive: the live page shows the one already, not the other');
  await TH.find(fb, { event: CFO, eventId: 'qa-heads', kit: kit, page: page('') });
  ok(fb.reads() === 1, '5.3 the gallery is read once in a while, not on every check', fb.reads());
  TH._test.forgetGallery();
  out = await TH.find(fakeFb('fail'), { event: CFO, eventId: 'qa-heads', kit: kit, page: LEFT, livePage: null });
  ok(out.hits.length === 1 && out.onLive(out.hits[0]) === false, '5.4 a gallery that cannot be read: the templates\' headings are still found');
  TH._test.forgetGallery();
  out = await TH.find(null, { event: CFO, eventId: 'qa-heads', kit: kit, page: LEFT });
  ok(out.hits.length === 1, '5.5 without Firebase, the templates\' headings are found');

  /* ---------- 6. through the site check ---------- */
  /* the tester's site: the CX design's quotes section with its quotes gone and its heading left */
  var check = await api._testHooks.siteCheckOf(null, 'qa-heads', { name: CFO.name, portal: 'cfo', site: { templateId: 'cx-leaders-forum' } }, page(sec('leaders', '<div class="container"><div class="page_hdng4"><h2>Quotes from CX Leaders</h2></div></div>')), {});
  var item = check.items.filter(function (x) { return x.code === 'other-event-headings'; })[0];
  ok(item && item.level === 'block' && check.blocking === true && item.title === 'A heading written for another event is still on the page', '6.1 it holds the version back', check.items.map(function (x) { return x.code + ':' + x.level; }));
  ok(item && item.lines[0] === '“Quotes from CX Leaders” — Quotes From CX Leaders', '6.2 it says the heading and the section, as the site editor names it', item && item.lines);
  ok(item && /made for “CX Leaders Forum”/.test(item.hint) && /Write this event’s own heading in its place in the site editor, or take the section out, then save\./.test(item.hint), '6.3 and what to do, in plain words', item && item.hint);
  ok(item && item.fix && item.fix.length === 1 && /leaders/.test(JSON.stringify(item.fix[0])), '6.4 with the way to that section in the site editor', item && item.fix);
  var err = api._testHooks.siteCheckError(check, 'owner');
  ok(err && err.status === 409 && /^This site cannot go live yet: a heading written for another event is still on the page \(“Quotes from CX Leaders”\)\./.test(err.message), '6.5 the refusal before publishing names it', err && err.message);
  var again = await api._testHooks.siteCheckOf(null, 'qa-heads', { name: CFO.name, published: true, publishedVersion: 3, site: { templateId: 'gen-x' } }, LEFT, { livePage: LEFT });
  var warn = again.items.filter(function (x) { return x.code === 'other-event-headings'; })[0];
  ok(warn && warn.level === 'warn' && warn.alreadyLive === true && !again.items.some(function (x) { return x.code === 'other-event-headings' && x.level === 'block'; }), '6.6 shown on the live site already: said, but it does not hold the next version back', again.items.map(function (x) { return x.code + ':' + x.level; }));
  var fine = await api._testHooks.siteCheckOf(null, 'qa-heads', { name: 'ETBrandEquity CX Awards 2027', site: { templateId: 'cx-leaders-forum' } }, page(sec('leaders', section('cx-leaders-forum', 'leaders'))), {});
  ok(!fine.items.some(function (x) { return x.code === 'other-event-headings'; }), '6.7 a CX event keeps the CX design\'s heading', fine.items.map(function (x) { return x.code; }));

  console.error = quiet;
  if (failures.length) { console.log('template-headings: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('template-headings: all ' + checks + ' checks passed');
  process.exit(0);
})().catch(function (e) { console.error = quiet; console.log('template-headings: the checks did not run — ' + (e && e.stack)); process.exit(1); });
