/* node functions/lib/auto-sections.test.js — the sections the event's records bring with them, added by the server
   (a tester's report, 24 Dec 2026: sessions and sponsors typed in Content reached the site only once somebody opened
   the site editor and pressed Save; none of the four IP Event templates had an agenda at all, and a sponsor with no
   logo stood under an empty picture frame):
     1. one copy: templates/_shared/rv-auto-sections.js is the markup, CSS, headings and places the site editor and the
        server both use (editor-template-ui.js no longer has its own);
     2. the server adds a section for every kind with records and no place on the page (lib/site-records.js
        addSections, through renderRecords wherever Content is put on the saved site or a page is saved), its items
        drawn at once, and only once;
     3. where it goes: before the closing call to act, the FAQs, the contacts and the footer; before a real template's
        bottom sections (layout.pinEnd); on an award site's home page;
     4. what it never does: add a section a page shows already (any of the marks rv-data.js writes), one the owner
        deleted (<template data-rv-auto-off>) or hid in the site editor (its saved state), or anything on an imported
        page — and what it says instead, in the check before Publish (notShownItem);
     5. a real template's own look (design.recordSection, its heading font) and an AI-designed site's tokens;
     6. Hindi: the heading in the site's main language, a language's page fills in a heading it has no words for, and
        the agenda's own words (rv-agenda.js, et-runtime.js day tabs);
     7. a sponsor with no logo: its name alone, on every kind of page and in the editor;
     8. the console: nobody is sent to the site editor to add a section any more; and Content › Lists stay out.
   No browser, no network. Exits 1 listing every failure. */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return { error: 'no database in this test' }; } } };
var SR = require('./site-records');
var AS = require('../../templates/_shared/rv-auto-sections.js');
var AG = require('../../templates/_shared/rv-agenda.js');
var SL = require('./site-lang');
var SO = require('./site-outline');
var KIT = require('./api')._testHooks.TOKEN_KIT;

var ROOT = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
function count(text, needle) { return String(text).split(needle).length - 1; }
/* the data-rv-section of every outermost section, in page order */
function order(html) {
  var out = [], re = /<(section|footer|header|nav|div)\b[^>]*?\sdata-rv-section="([^"]+)"/g, m;
  while ((m = re.exec(html))) out.push(m[2]);
  return out;
}
function rows(extra) { return Object.assign({ speakers: [], sessions: [], 'agenda-groups': [], faqs: [], partners: [], contacts: [], gallery: [] }, extra || {}); }
var ONE = {
  speakers: [{ id: 'p1', name: 'Asha Rao', desig: 'CHRO', comp: 'Acme' }],
  sessions: [{ id: 's1', title: 'Opening keynote', start: '09:30', end: '10:15' }],
  partners: [{ id: 'pa1', name: 'Northwind Traders' }],
  gallery: [{ id: 'g1', imageUrl: 'https://img.example/1.jpg', caption: 'Day one' }],
  faqs: [{ id: 'f1', question: 'Is there parking?', answer: 'Yes, at Gate 2.' }],
  contacts: [{ id: 'c1', label: 'For partnerships', name: 'Ravi', email: 'ravi@example.com', phone: '' }]
};
var KIND_ROWS = { speakers: 'speakers', sessions: 'sessions', partners: 'partners', glimpses: 'gallery', faq: 'faqs', contact: 'contacts' };
var EV = { name: 'QA Summit 2027', start: '2027-06-22T09:00', end: '2027-06-23T18:00' };
function page(body) {
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Site</title></head><body style="--theme-color:#123456">' +
    '<nav data-rv-section="nav" data-rv-key="nav"><a href="#register">Register</a></nav>' +
    '<section data-rv-section="hero" data-rv-key="hero" id="hero"><h1>QA Summit 2027</h1></section>' + (body || '') +
    '<footer data-rv-section="footer" data-rv-key="footer" data-rv-et-footer="cio"><p>© 2027</p></footer></body></html>';
}
var GEN = { templateId: 'gen-qa-auto', event: EV };

/* ===================== 1. one copy ===================== */
(function () {
  var ED = read('editor-template-ui.js'), HTML = read('custom_editor.html');
  check('1.1 the editor takes its kinds, sections and places from the shared file', /var AS = window\.RevampAutoSections;\s*\n\s*var AUTO_KINDS = AS\.KINDS;\s*\n\s*var AUTO_SECTIONS = AS\.SECTIONS;/.test(ED) &&
    /AS\.placeFor\(kind, secs\)/.test(ED) && /AS\.rootAttrs\(kind, /.test(ED) && /el\.innerHTML = AS\.inner\(kind, o\);/.test(ED));
  check('1.2 …and keeps no copy of its own (markup, CSS)', ED.indexOf('rva-list{display:grid') === -1 && ED.indexOf('data-rv-repeat-template="speakers"><img class="rva-photo"') === -1);
  check('1.3 the editor loads it before its own code', HTML.indexOf('<script src="templates/_shared/rv-auto-sections.js"></script>') !== -1 &&
    HTML.indexOf('<script src="templates/_shared/rv-auto-sections.js">') < HTML.indexOf('<script src="editor-template-ui.js">'));
  check('1.4 the server uses the same file', /var AS = require\('\.\.\/\.\.\/templates\/_shared\/rv-auto-sections\.js'\)/.test(read('functions/lib/site-records.js')));
  check('1.5 the kinds, in the order they are added', AS.KINDS.join() === 'speakers,sessions,partners,glimpses,faq,contact' && !!AS.SECTIONS.testimonials && AS.KINDS.indexOf('testimonials') === -1);
  /* ES5, as every file the browser loads */
  var esbuild = null;
  try { esbuild = require('esbuild'); } catch (e) { /* checked below */ }
  check('1.6 esbuild is there to check ES5', !!esbuild);
  if (esbuild) {
    var ok = (function () { try { esbuild.transformSync(read('templates/_shared/rv-auto-sections.js'), { loader: 'js', target: 'es5' }); return true; } catch (e) { return String(e.message).split('\n')[0]; } })();
    check('1.7 rv-auto-sections.js is ES5', ok === true, ok);
  }
  var win = {};
  vm.runInNewContext(read('templates/_shared/rv-auto-sections.js'), { self: win });
  check('1.8 in a browser it is window.RevampAutoSections', !!win.RevampAutoSections && win.RevampAutoSections.KINDS.join() === AS.KINDS.join());
})();

/* ===================== 2. the server adds the section, once ===================== */
(function () {
  AS.KINDS.forEach(function (kind) {
    var extra = {}; extra[KIND_ROWS[kind]] = ONE[KIND_ROWS[kind]];
    var r = SR.renderRecords(page(''), rows(extra), GEN);
    var at = r.html.indexOf('<section data-rv-section="auto-' + kind + '"');
    var sec = at === -1 ? '' : r.html.slice(at, r.html.indexOf('</section>', at));
    check('2.' + kind + ' with records and no place for them: the section is added, its record drawn in it',
      r.changed && r.added.join() === kind && at !== -1 && sec.indexOf(' data-rv-auto="' + kind + '"') !== -1 && sec.indexOf('data-rv-id="' + ONE[KIND_ROWS[kind]][0].id + '"') !== -1 &&
      sec.indexOf('<h2 class="rva-title">' + AS.SECTIONS[kind].title + '</h2>') !== -1 && sec.indexOf('<style data-rv-auto-css="">[data-rv-auto="' + kind + '"]{') !== -1, sec.slice(0, 400));
    check('2.' + kind + ' …the editor\'s own markup: the same start tag and heading it writes', AS.sectionHtml(kind, { id: true, key: 'auto-' + kind }).indexOf(r.html.slice(at, r.html.indexOf('>', at) + 1)) === 0);
    var again = SR.renderRecords(r.html, rows(extra), GEN);
    check('2.' + kind + ' …once: drawn again, nothing changes', !again.changed && again.added.length === 0 && again.html === r.html);
  });
  var all = rows(ONE), r = SR.renderRecords(page(''), all, GEN);
  check('2.7 every kind at once: in the order of KINDS, contacts last (before the footer)', order(r.html).join() === 'nav,hero,auto-speakers,auto-sessions,auto-partners,auto-glimpses,auto-faq,auto-contact,footer', order(r.html));
  check('2.8 no records at all: nothing added, nothing changed', !SR.renderRecords(page(''), rows(), GEN).changed);
  check('2.9 an invited speaker is not on the site, so brings no section', SR.renderRecords(page(''), rows({ speakers: [{ id: 'p2', name: 'B', status: 'invited' }] }), GEN).added.length === 0);
  check('2.10 renderRecords without the template and the event (a caller of old) adds nothing', SR.renderRecords(page(''), all).added.length === 0);
  /* the key and the id never clash with what is on the page */
  var taken = page('<section data-rv-section="speakers-x" data-rv-key="auto-sessions" id="sessions"><p>x</p></section>');
  var t = SR.renderRecords(taken, rows({ sessions: ONE.sessions }), GEN);
  check('2.11 a key in use gets a number; an id in use is not given twice', /<section data-rv-section="auto-sessions" data-rv-auto="sessions" data-rv-key="auto-sessions-2">/.test(t.html) && count(t.html, 'id="sessions"') === 1, t.html.slice(0, 600));
  /* what the console's answer and the approver's list say */
  check('2.12 the change reads as a section added and its records (page-diff)', t.added.join() === 'sessions' && t.filled.indexOf('sessions') !== -1, t);
})();

/* ===================== 3. where it goes ===================== */
(function () {
  var FAQ = '<section data-rv-section="faqs" data-rv-key="faqs" id="faqs"><h2>Questions</h2><div class="qa" data-rv-repeat-template="faq"><h3 data-rv-field="t">Q</h3><p data-rv-field="d">A</p></div></section>';
  var CTA = '<section data-rv-section="closing-cta" data-rv-key="closing-cta"><h2>Be there</h2><a href="#register">Register</a></section>';
  var CONTACT = '<section data-rv-section="contact" data-rv-key="contact"><div data-rv-repeat-template="contact"><p data-rv-field="name">N</p></div></section>';
  var ABOUT = '<section data-rv-section="about" data-rv-key="about"><h2>About</h2></section>';
  var p = page(ABOUT + CTA + FAQ + CONTACT);
  var r = SR.renderRecords(p, rows({ sessions: ONE.sessions, partners: ONE.partners, faqs: ONE.faqs, contacts: ONE.contacts }), GEN);
  check('3.1 before the closing call to act, the FAQs and the contacts', order(r.html).join() === 'nav,hero,about,auto-sessions,auto-partners,closing-cta,faqs,contact,footer', order(r.html));
  var f = SR.renderRecords(page(ABOUT + CTA), rows({ faqs: ONE.faqs, contacts: ONE.contacts }), GEN);
  check('3.2 FAQs after the call to act, the contacts after the FAQs, both before the footer', order(f.html).join() === 'nav,hero,about,closing-cta,auto-faq,auto-contact,footer', order(f.html));
  var g = SR.renderRecords(page(ABOUT + '<style>.about{color:red}</style>').replace(/<footer[\s\S]*<\/footer>/, ''), rows({ speakers: ONE.speakers }), GEN);
  check('3.3 no closing section at all: after the last one and the styles that follow it', /<style>\.about\{color:red\}<\/style><section data-rv-section="auto-speakers"/.test(g.html), g.html.slice(-700));
  /* a real template's bottom sections (layout.pinEnd) — tech500: its closing call to act, FAQ, contacts and about */
  var j = JSON.parse(read('templates/tech500/template.json'));
  var body = j.sections.map(function (s) {
    var file = path.join(ROOT, 'templates', 'tech500', 'sections', s.id, 'index.html');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^(\s*(?:<!--[\s\S]*?-->\s*)*)<([a-z]+)/i, function (a, lead, tag) { return lead + '<' + tag + ' data-rv-section="' + s.id + '"'; }) : '';
  }).join('\n');
  var tp = '<!DOCTYPE html><html><head><title>t</title></head><body>\n<header data-rv-section="nav"></header>\n' + body + '\n<footer data-rv-section="footer"></footer></body></html>';
  var t = SR.renderRecords(tp, rows({ sessions: ONE.sessions, partners: ONE.partners }), { templateId: 'tech500', event: EV });
  var o = order(t.html);
  check('3.4 tech500: before its closing call to act (content.map "closing"), FAQ, contacts and about (pinEnd)',
    o.indexOf('auto-sessions') !== -1 && o.indexOf('auto-partners') === o.indexOf('auto-sessions') + 1 && o.indexOf('auto-partners') + 1 === o.indexOf('strategic-influence') &&
    o.indexOf('strategic-influence') < o.indexOf('faq') && o.indexOf('faq') < o.indexOf('contact-us') && o.indexOf('contact-us') < o.indexOf('about-us'), o);
  /* an award site of more than one page (rv-pages.js): its lists go on the home page, which holds its FAQs and contacts */
  var award = page('<section data-rv-section="about-award" data-rv-key="about-award" data-rv-page="about"><h2>About the awards</h2></section>' +
    '<section data-rv-section="categories" data-rv-key="categories" data-rv-page="categories"><h2>Categories</h2></section>' +
    '<section data-rv-section="faqs" data-rv-key="faqs" data-rv-page="faqs"><h2>FAQs</h2></section>' +
    '<section data-rv-section="jury-cta" data-rv-key="jury-cta"><h2>Jury</h2></section>' + FAQ.replace('data-rv-key="faqs"', 'data-rv-key="faqs-home"').replace('data-rv-section="faqs"', 'data-rv-section="faq-home"') + CONTACT)
    .replace('<footer data-rv-section="footer"', '<footer data-rv-section="footer" data-rv-page="*"');
  var a = SR.renderRecords(award, rows({ partners: ONE.partners, gallery: ONE.gallery }), { templateId: 'gen-qa-award', event: EV });
  var ao = order(a.html);
  check('3.5 an award site: on its home page (no data-rv-page), in front of the home page\'s FAQs — never in front of an inner page\'s',
    ao.indexOf('auto-partners') > ao.indexOf('faqs') && ao.indexOf('auto-partners') < ao.indexOf('faq-home') && ao.indexOf('auto-glimpses') === ao.indexOf('auto-partners') + 1 &&
    !/data-rv-section="auto-partners"[^>]*data-rv-page/.test(a.html), ao);
  check('3.6 placeFor: an inner page\'s FAQs are passed over; "*" (every page) is the home page too',
    JSON.stringify(AS.placeFor('sessions', [{ type: 'hero' }, { type: 'faq', page: 'faqs' }, { type: 'footer', page: '*', footer: true }])) === JSON.stringify({ before: 2, page: '' }) &&
    AS.placeFor('contact', [{ type: 'faq', kinds: ['faq'] }, { type: 'x' }]).before === -1 && AS.placeFor('faq', [{ type: 'contact-us' }]).before === 0 &&
    AS.placeFor('speakers', [{ type: 'register-now' }]).before === 0 && AS.placeFor('speakers', [{ type: 'about', end: true }]).before === 0);
})();

/* ===================== 4. what it never does, and what it says instead ===================== */
(function () {
  /* the marks rv-data.js writes for records a page shows already */
  [['a model item', '<div data-rv-repeat-template="speakers"><h3 data-rv-field="n">N</h3></div>'],
   ['a drawn item', '<article data-rv-item="speakers" data-rv-id="p1"><h3>Asha Rao</h3></article>'],
   ['a list', '<div data-rv-list="speakers"></div>'],
   ['a second list of the kind', '<div data-rv-list="speakers:2"></div>'],
   ['a section bound to them', '<div data-rv-bound="speakers"></div>'],
   ['a section added for them', '<div data-rv-auto="speakers"></div>']].forEach(function (c) {
    var r = SR.renderRecords(page('<section data-rv-section="people" data-rv-key="people">' + c[1] + '</section>'), rows({ speakers: ONE.speakers }), GEN);
    check('4.1 a page that shows them already (' + c[0] + '): no section added', r.added.length === 0 && r.html.indexOf('auto-speakers') === -1, r.added);
  });
  check('4.2 "agenda", a real template\'s name for the sessions, counts as them', AS.kindOfMark('data-rv-item', 'agenda') === 'sessions' && AS.kindOfMark('data-rv-repeat-template', 'list:teams') === '' &&
    AS.kindOfMark('data-rv-list', '.faq-item') === '' && AS.kindOfMark('data-rv-field', 'speakers') === '');
  /* deleted in the site editor: the marker it leaves */
  var off = page('<template data-rv-auto-off="sessions"></template>');
  var d = SR.renderRecords(off, rows({ sessions: ONE.sessions, speakers: ONE.speakers }), GEN);
  check('4.3 deleted in the site editor: never added again, and told (why: deleted)', d.added.join() === 'speakers' &&
    JSON.stringify(d.notShown) === JSON.stringify([{ kind: 'sessions', count: 1, why: 'deleted' }]), d);
  /* hidden in the site editor: the page leaves it out, the editor's saved state has it */
  var snap = { nodes: ['<section data-rv-section="hero" data-rv-key="hero"><h1>x</h1></section>',
    '<section class="rv-sec is-hidden-sec" data-rv-section="auto-sessions" data-rv-auto="sessions"><div class="rva-list"><article data-rv-repeat-template="sessions"></article></div></section>',
    '<section class="is-hidden-sec" data-rv-section="people"><div data-rv-item="speakers" data-rv-id="p1"></div></section>'] };
  var hidden = SR.hiddenKinds(snap, 'gen-qa-auto');
  check('4.4 the kinds of the sections hidden in the editor are read from its saved state', hidden.join() === 'sessions,speakers', hidden);
  var tHidden = SR.hiddenKinds({ nodes: ['<section class="is-hidden-sec" data-rv-section="faq"><p>x</p></section>'] }, 'tech500');
  check('4.5 …a real template\'s own section by its content.map', tHidden.join() === 'faq', tHidden);
  check('4.6 …nothing for no state or a broken one', SR.hiddenKinds(null, 'x').length === 0 && SR.hiddenKinds({ nodes: ['<section class="is-hidden-sec"'] }, 'x').length === 0);
  var h = SR.renderRecords(page(''), rows({ sessions: ONE.sessions, partners: ONE.partners }), Object.assign({ hidden: ['sessions'] }, GEN));
  check('4.7 hidden: not added again, and told (why: hidden); the others are', h.added.join() === 'partners' && JSON.stringify(h.notShown) === JSON.stringify([{ kind: 'sessions', count: 1, why: 'hidden' }]), h);
  /* an imported page: one captured block */
  var imp = SR.renderRecords(page(''), rows({ sessions: ONE.sessions }), { templateId: 'imported-x', event: EV });
  check('4.8 an imported site: nothing added, told (why: imported)', !imp.changed && imp.added.length === 0 && imp.notShown[0].why === 'imported', imp);
  /* the check before Publish */
  var item = SR.notShownItem([{ kind: 'sessions', count: 3, why: 'deleted' }, { kind: 'partners', count: 1, why: 'hidden' }]);
  check('4.9 the check before Publish: one line for each, in plain words, never a block', item && item.code === 'records-not-shown' && item.level === 'warn' && item.advisory === true &&
    item.title === 'Some of what is in Content is not on the site' &&
    item.lines[0] === '3 sessions in Content › Agenda: the “Agenda” section was deleted from the site, so they are not on it.' &&
    item.lines[1] === '1 sponsor in Content › Sponsors: the “Partners” section is hidden in the site editor, so it is not on it.' &&
    /show the hidden section, or add the section again from Add section in the site editor, then save/.test(item.hint), item);
  check('4.10 …an imported page is told where it is changed', /change it where it was made and import it again/.test(SR.notShownItem([{ kind: 'faq', count: 2, why: 'imported' }]).hint) && SR.notShownItem([]) === null);
  check('4.11 notShownOn reads it without drawing', JSON.stringify(SR.notShownOn(off, rows({ sessions: ONE.sessions }), GEN)) === JSON.stringify([{ kind: 'sessions', count: 1, why: 'deleted' }]));
  var API = read('functions/lib/api.js');
  check('4.12 the server: Content put on the site, a save and a request for approval all add it, with the hidden kinds',
    /siteRecords\.renderRecords\(page, withTestimonials\(got\[1\], data\), \{ templateId: templateId, event: data, hidden: got\[2\] \}\)/.test(API) &&
    /hidden: siteRecords\.hiddenKinds\(body\.snapshot, templateId\)/.test(API) && /stageContent\(fb, eventId, decoded\)\.then\(function \(\) \{ return loadLiveEvent\(fb, eventId\); \}\)/.test(API) &&
    /answer\.added = drawn\.added \|\| \[\];/.test(API) && /answer\.notShown = drawn\.notShown \|\| \[\];/.test(API));
  check('4.13 …and the check before Publish says what it could not add, as the last line of its advice', /if \(opts\.advisory\) adv = Promise\.all\(\[adv, recordsNotShownItem\(fb, eventId, data, page\)\]\)\.then\(function \(r\) \{/.test(API) &&
    /if \(advice\) advice\.items\.forEach\(function \(x\) \{ if \(x\.level !== 'block'\) items\.push\(x\); \}\);/.test(API));
  /* the outline the console reads */
  var o = SO.outline(page('<template data-rv-auto-off="sessions"></template><template data-rv-auto-off="faq"></template>'), KIT, null);
  check('4.14 the outline names the kinds whose section was deleted (off)', o.off.join() === 'sessions,faq', o.off);
})();

/* ===================== 5. the site's own look ===================== */
(function () {
  ['tech500', 'retail-leadership-summit', 'cx-leaders-forum', 'making-ai-work'].forEach(function (tpl) {
    var j = JSON.parse(read('templates/' + tpl + '/template.json')), look = AS.lookOf(j);
    check('5.' + tpl + ' its look: sections, boxes and headings as its own, its heading font', !!look && look.section === 'mb-medium' && look.wrap === 'container' && look.head === 'page_hdng4' && look.font === j.design.headingFontVar, look);
    var s = AS.sectionHtml('sessions', { look: look, key: 'auto-sessions' });
    check('5.' + tpl + ' …the section carries them, and its heading is the template\'s own type', /^<section data-rv-section="auto-sessions" data-rv-auto="sessions" class="mb-medium" id="sessions" data-rv-key="auto-sessions"><div class="rva-wrap container"><div class="rva-head page_hdng4"><h2 class="rva-title">Agenda<\/h2><\/div>/.test(s) &&
      s.indexOf('.rva-title{font-family') === -1 && s.indexOf('[data-rv-auto="sessions"] .rva-name{font-family:var(' + look.font + ',inherit)}') !== -1, s.slice(0, 400));
  });
  var gen = AS.sectionHtml('sessions', {});
  check('5.1 an AI-designed site: its tokens (background, text, surface, theme colour, fonts)', AS.lookOf(null) === null && /var\(--rv-bg,transparent\)/.test(gen) && /var\(--rv-text,inherit\)/.test(gen) &&
    /var\(--theme-color,#186bf9\)/.test(gen) && /var\(--heading-font-family,inherit\)/.test(gen) && /var\(--body-font-family,inherit\)/.test(gen));
  check('5.2 a look that is not a plain class name or variable is not written', AS.lookOf({ design: { headingFontVar: 'x;}body{', recordSection: { section: '"><script>', wrap: 'container', head: '' } } }).section === '' &&
    AS.lookOf({ design: { headingFontVar: 'x;}body{' } }) === null);
})();

/* ===================== 6. Hindi ===================== */
(function () {
  var r = SR.renderRecords(page(''), rows({ sessions: ONE.sessions, partners: ONE.partners }), { templateId: 'gen-qa-auto', event: Object.assign({ siteLanguageMain: { code: 'hi', name: 'Hindi' } }, EV) });
  check('6.1 a site whose main language is Hindi: the headings in Hindi', r.html.indexOf('<h2 class="rva-title">कार्यसूची</h2>') !== -1 && r.html.indexOf('<h2 class="rva-title">हमारे पार्टनर</h2>') !== -1);
  check('6.2 builtIn: a heading of these in any language, in the language asked; anything else is not one of them', AS.builtIn('Agenda', 'hi') === 'कार्यसूची' && AS.builtIn('कार्यसूची', 'en') === 'Agenda' &&
    AS.builtIn('Agenda', 'en') === '' && AS.builtIn('Our sessions', 'hi') === '' && AS.builtIn('Agenda', 'ta') === '');
  /* a language's page: an English site translated before the section was added */
  var en = SR.renderRecords(page(''), rows({ sessions: ONE.sessions }), GEN).html;
  var out = SL.apply(en, {}, KIT, { lang: 'hi' }).html;
  check('6.3 a Hindi page with no words yet for the added heading shows the product\'s Hindi heading', out.indexOf('>कार्यसूची</h2>') !== -1 && out.indexOf('>Agenda</h2>') === -1);
  var own = SL.apply(en, { Agenda: { t: 'सत्र' } }, KIT, { lang: 'hi' }).html;
  check('6.4 …its dictionary\'s own words win', own.indexOf('>सत्र</h2>') !== -1);
  check('6.5 …and with no language given nothing changes (callers of old)', SL.apply(en, {}, KIT).html.indexOf('>Agenda</h2>') !== -1);
  var LANG = read('functions/lib/api-lang.js');
  check('6.6 the live and the preview language pages pass the language', count(LANG, 'SL.apply(page, r[1].units, H.TOKEN_KIT, { lang: lang })') === 1 && count(LANG, 'SL.apply(page, d.units, H.TOKEN_KIT, { lang: lang })') === 1);
  check('6.7 the agenda\'s own words on a Hindi page', AG.wordsFor('hi').now === 'अभी चल रहा है' && AG.wordsFor('hi').jump === 'अभी वाले सत्र पर जाएँ' && AG.wordsFor('').now === 'Happening now' && AG.wordsFor('ta').all === 'All');
  var RT = read('templates/_shared/et-runtime.js');
  check('6.8 the day tabs say "दिन 1" on a Hindi page', /hi: \{ day: 'दिन', label: 'दिन के अनुसार कार्यसूची' \}/.test(RT) && /top\.textContent = dayWords\(\)\.day \+ ' ' \+ \(i \+ 1\);/.test(RT));
})();

/* ===================== 7. a sponsor with no logo ===================== */
(function () {
  var r = SR.renderRecords(page(''), rows({ partners: [{ id: 'pa1', name: 'Northwind Traders' }, { id: 'pa2', name: 'Contoso', logoUrl: 'https://img.example/contoso.png' }] }), GEN);
  var no = /<div class="rva-logo" data-rv-repeat-template="partners"[^>]*data-rv-id="pa1">([\s\S]*?)<\/div>/.exec(r.html);
  check('7.1 drawn with no logo, its picture has no address (and its name is there)', !!no && /<img data-rv-field="logo" alt="">/.test(no[1]) && /Northwind Traders/.test(no[1]), no && no[1]);
  var css = AS.SECTIONS.partners.css;
  check('7.2 the added Partners section takes no room for it: name alone, in the middle of the card', /\.rva-logo img:not\(\[src\]\),\.rva-logo img\[src=""\]\{display:none\}/.test(css) && /\.rva-logo-link\{display:flex;flex-direction:column;align-items:center;justify-content:center/.test(css));
  var RULE = /\[data-rv-repeat-template="partners"\] img\[data-rv-field="logo"\]:not\(\[src\]\),\s*(?:html\[data-rv-editing\] )?\[data-rv-repeat-template="partners"\] img\[data-rv-field="logo"\]\[src=""\]\s*\{\s*display:\s*none !important;?\s*\}/;
  var BOX = /\[data-rv-repeat-template="partners"\] :has\(> img\[data-rv-field="logo"\]:only-child:not\(\[src\]\)\)\s*\{\s*display:\s*none !important;?\s*\}/;
  check('7.3 every published page (rv-live.css), an AI-designed site (gen-base.css) and the editor (editor-canvas.css): the empty picture and a box with only it take no room',
    RULE.test(read('templates/_shared/rv-live.css')) && BOX.test(read('templates/_shared/rv-live.css')) && RULE.test(read('templates/_shared/gen-base.css')) && BOX.test(read('templates/_shared/gen-base.css')) &&
    RULE.test(read('editor-canvas.css')) && BOX.test(read('editor-canvas.css')));
  check('7.4 the old rule (an invisible picture that keeps its room) is still there for every other picture', /img\[data-rv-field\]:not\(\[src\]\),img\[data-rv-field\]\[src=""\]\{visibility:hidden\}/.test(read('templates/_shared/gen-base.css')));
  var rls = JSON.parse(read('templates/retail-leadership-summit/template.json')).content.map.filter(function (m) { return m.from === 'partners'; })[0];
  check('7.5 retail-leadership-summit keeps its own rule: its picture shown only with a logo, its name only without one', JSON.stringify(rls).indexOf('{"show":"img.brand-img","if":"{logo}"}') !== -1 && JSON.stringify(rls).indexOf('{"show":".brand-name","unless":"{logo}"}') !== -1);
})();

/* ===================== 8. the console, and Content › Lists ===================== */
(function () {
  var NOTES = read('edit-event-site-notes.js'), CON = read('edit-event.html');
  check('8.1 nobody is told to open the site editor and press Save to keep a section', !/Press Save there to keep it/.test(NOTES) && !/press Save there to keep it/.test(NOTES) &&
    !/The site editor adds one when it opens/.test(CON) && !/Open the site editor to add the/.test(CON));
  check('8.2 the console reads the site again once a section was added for a change in Content', /if \(out && out\.added && out\.added\.length\) loadOutline\(\);/.test(CON));
  check('8.3 a kind whose section was taken off in the site editor is said so in the console\'s site bar, with the way back', /var off = \(b\.notShown \|\| \[\]\)\.filter\(/.test(CON) && /is hidden' : ' was deleted'\) \+ ' in the site editor, so they are not on it\. '/.test(CON));
  /* Content › Lists (a list of the event's own) never brings a section: it is made by ETB2B AI with its section, its
     columns are the owner's, and a list with no section is one the owner took off the page */
  check('8.4 Content › Lists stay out of the kinds that bring a section', AS.KINDS.every(function (k) { return k.indexOf('list:') !== 0; }) &&
    SR.renderRecords(page(''), Object.assign(rows(), { lists: [{ id: 'teams', name: 'Teams', fields: [{ key: 'team' }], rows: [{ team: 'Red' }] }] }), GEN).added.length === 0);
})();

if (failures.length) {
  console.error('auto-sections: ' + failures.length + ' of ' + checks + ' checks failed');
  failures.forEach(function (f) { console.error('  ✗ ' + f); });
  process.exit(1);
}
console.log('auto-sections: all ' + checks + ' checks passed');
