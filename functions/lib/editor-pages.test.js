/* node functions/lib/editor-pages.test.js — pages added, renamed and removed by hand in the site editor, the part
   that needs no browser (editor-pages.js; the canvas and the document itself: editor-pages-browser.test.js):
     1. the page list: a page's address made from its name, unlike every other; the same name refused; the cap;
        rename (the address stays unless the page was never published); remove; the home page stays;
     2. the words: the one confirm before a page goes, what Undo and Redo say (the editor's own stepWhat, run as it
        is), and what the approver reads (lib/page-diff.js, review.html);
     3. a saved document with a page made by hand, through the server: every page's title, canonical address and
        sitemap entry, and the link a removed page leaves behind in the check before publishing;
     4. the top bar built again by the server (lib/api.js etChromeFor) links the pages the site has: a hand-made
        page after the generated ones, a removed one gone, and a site nobody changed the pages of as before;
     5. the editor's wiring, read from its source: the menu's three lines, the page's scripts, the snapshot.
   No network, no Firebase. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }

var EP = require('../../editor-pages.js');
var RP = require('../../templates/_shared/rv-pages.js');

/* ---------- 1. the page list ---------- */
var a = EP.add([], '  Travel   and stay ');
check('1 a page on a site with none: its name tidied, its address from the name', a.page && a.page.slug === 'travel-and-stay' && a.page.title === 'Travel and stay' && a.pages.length === 1, a);
check('1 an address is plain letters, figures and hyphens', EP.slugFor('Café & Bar — Näher!', []) === 'cafe-and-bar-naher' && EP.slugFor('हिंदी', []) === 'page' && EP.slugFor('Home', []) === 'home-page' && EP.slugFor('  ', []) === 'page',
  [EP.slugFor('Café & Bar — Näher!', []), EP.slugFor('हिंदी', []), EP.slugFor('Home', [])]);
check('1 a long name still gives an address the pages\' rule takes', RP.SLUG_RE.test(EP.slugFor(new Array(30).join('very long name '), [{ slug: 'x' }])) && RP.SLUG_RE.test(EP.slugFor('a', ['a', 'a-2'])) && EP.slugFor('a', ['a', 'a-2']) === 'a-3');
var b = EP.add(a.pages, 'Travel & Stay');
check('1 a like name gets its own address', b.page && b.page.slug === 'travel-and-stay-2' && b.pages.length === 2, b);
check('1 the same name is refused, whatever its capitals', /already has a page called “travel AND stay”/.test(EP.add(a.pages, 'travel AND stay').error || ''), EP.add(a.pages, 'travel AND stay'));
check('1 "Home" is taken, and a blank name is asked for', /already has a page called/.test(EP.add([], 'home').error || '') && EP.add([], '   ').error === 'Give the page a name.');
var award = [{ slug: 'award-category', title: 'Award Categories' }, { slug: 'award-guidelines', title: 'Guidelines' }, { slug: 'award-judging-criteria', title: 'Judging Criteria' },
  { slug: 'award-jury', title: 'Jury' }, { slug: 'award-faq', title: 'FAQs', description: 'Every question.' }, { slug: 'award-tnc', title: 'Terms and Conditions' }];
var c = EP.add(award, 'Travel and stay');
check('1 on an award site the new page comes after its six', c.pages.length === 7 && c.pages[6].slug === 'travel-and-stay' && c.pages[4].description === 'Every question.', c.pages);
var full = EP.add(EP.add(c.pages, 'Venue').pages, 'One more');
check('1 the cap is 8 pages besides Home, said plainly', EP.CAP === 8 && EP.add(c.pages, 'Venue').pages.length === 8 && /already has 8 pages besides Home, which is the most a site can have\. Remove one to add another\./.test(full.error || ''), full);
check('1 a name is one line of at most 60 characters', EP.cleanName(new Array(40).join('ab ')).length <= 60 && EP.cleanName(' a\n b ') === 'a b');

var r = EP.rename(c.pages, 'travel-and-stay', 'Getting there');
check('1 rename: the name changes, the address stays', r.page.slug === 'travel-and-stay' && r.page.title === 'Getting there' && r.was.title === 'Travel and stay' && r.pages.length === 7, r);
var r2 = EP.rename(c.pages, 'travel-and-stay', 'Getting there', { reslug: true });
check('1 a page never published: its address follows its name', r2.page.slug === 'getting-there' && r2.pages[6].slug === 'getting-there', r2.page);
check('1 a page keeps its description through a rename', EP.rename(c.pages, 'award-faq', 'Questions').page.description === 'Every question.');
check('1 a rename to a name another page has is refused; to its own name in other capitals is not', /already has a page called/.test(EP.rename(c.pages, 'travel-and-stay', 'jury').error || '') && !EP.rename(c.pages, 'travel-and-stay', 'TRAVEL and stay').error);
check('1 a page that is gone cannot be renamed', /no longer on the site/.test(EP.rename(c.pages, 'nope', 'X').error || ''));

var gone = EP.remove(c.pages, 'travel-and-stay');
check('1 remove: that page goes, the others stay in order', gone.page.title === 'Travel and stay' && gone.pages.map(function (p) { return p.slug; }).join() === award.map(function (p) { return p.slug; }).join(), gone.pages);
check('1 the home page cannot be removed', EP.remove(c.pages, 'home').error === 'The home page cannot be removed: it is where the site opens.' && !!EP.remove(c.pages, '').error && /no longer on the site/.test(EP.remove(c.pages, 'nope').error));

/* ---------- 2. the words ---------- */
check('2 the one confirm names what goes', EP.removeWords('Travel and stay', 3) === 'The page “Travel and stay” and its 3 sections are removed. Undo brings them back.' &&
  EP.removeWords('Jury', 1) === 'The page “Jury” and its 1 section are removed. Undo brings them back.', EP.removeWords('Jury', 1));
check('2 a new page opens with its name and a text block', /<h2 data-editable="text">Travel &amp; stay<\/h2><p data-editable="text">[^<]+<\/p>$/.test(EP.starterHtml('Travel & stay')) &&
  /data-rv-page-link="home"[^>]*>Back to the home page<\/a>$/.test(EP.starterHtml('X', { back: true })), EP.starterHtml('Travel & stay'));
check('2 changes(): added, renamed, removed, each in its words', EP.changes(award, c.pages).join('|') === 'Page added: Travel and stay' &&
  EP.changes(c.pages, r.pages).join('|') === 'Page renamed: Travel and stay to Getting there' && EP.changes(c.pages, r2.pages).join('|') === 'Page renamed: Travel and stay to Getting there' &&
  EP.changes(c.pages, award).join('|') === 'Page removed: Travel and stay' && EP.changes(award, award).length === 0 && EP.changes([], []).length === 0,
  [EP.changes(award, c.pages), EP.changes(c.pages, r.pages), EP.changes(c.pages, r2.pages), EP.changes(c.pages, award)]);
check('2 several at once, and another order', EP.changes(award, [award[1], award[0]].concat(award.slice(3), [{ slug: 'x', title: 'X' }])).join('|') === 'Page added: X|Page removed: Judging Criteria|Pages put in a new order',
  EP.changes(award, [award[1], award[0]].concat(award.slice(3), [{ slug: 'x', title: 'X' }])));

/* what Undo and Redo say: the editor's own block, run as it is */
var UI = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
var ctx = vm.createContext({});
vm.runInContext(UI.slice(UI.indexOf('/* editorPolish:begin'), UI.indexOf('/* editorPolish:end */')), ctx);
var P = ctx.editorPolish;
function snap(pages, nodes) { var s = { v: 1, html: '', body: '', design: '', generic: false, blocks: false, nodes: nodes || ['<section data-rv-section="hero" data-rv-key="hero" data-sec-name="Banner"></section>'] }; if (pages !== undefined) s.pages = pages; return s; }
var base = JSON.stringify(award), withPage = JSON.stringify(c.pages);
check('2 Undo after "Add a page" names the page (a site with none)', P.stepWhat(snap(), snap(JSON.stringify(a.pages), ['<section data-rv-section="hero" data-rv-key="hero"></section>', '<section data-rv-section="generic" data-rv-key="g1" data-sec-name="Travel and stay"></section>']), '') === 'the page “Travel and stay” added',
  P.stepWhat(snap(), snap(JSON.stringify(a.pages)), ''));
check('2 …and on an award site, whose own pages are the base', P.stepWhat(snap(), snap(withPage), base) === 'the page “Travel and stay” added' && P.stepWhat(snap(withPage), snap(), base) === 'the page “Travel and stay” removed',
  [P.stepWhat(snap(), snap(withPage), base), P.stepWhat(snap(withPage), snap(), base)]);
check('2 a rename, with or without a new address', P.stepWhat(snap(withPage), snap(JSON.stringify(r.pages)), base) === 'the page “Travel and stay” renamed “Getting there”' &&
  P.stepWhat(snap(withPage), snap(JSON.stringify(r2.pages)), base) === 'the page “Travel and stay” renamed “Getting there”', P.stepWhat(snap(withPage), snap(JSON.stringify(r2.pages)), base));
check('2 the last page removed: the snapshot says "none"', P.stepWhat(snap(JSON.stringify(a.pages)), snap(''), '') === 'the page “Travel and stay” removed');
check('2 a step that changed no page is named as before', P.stepWhat(snap(), snap(), base) === 'the last change' && P.stepWhat(snap(withPage), snap(withPage), base) === 'the last change' && P.stepWhat(snap(), snap(undefined, []), '') === '“Banner” deleted',
  P.stepWhat(snap(), snap(undefined, []), ''));

/* ---------- 3. a saved document, through the server ---------- */
var api = require('./api'), hooks = api._testHooks, KIT = hooks.TOKEN_KIT;
var SP = require('./site-pages'), SC = require('./site-checks'), PD = require('./page-diff');
function saved(pages, body) {
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>CIO Summit 2027</title>\n' +
    (pages.length ? '<meta name="rv-pages" content="' + JSON.stringify(pages).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">\n' : '') +
    '</head>\n<body data-rv-template-id="gen-cio-summit" data-rv-event-id="cio-summit">\n<div id="content">\n' + body + '</div>\n</body>\n</html>\n';
}
var NAV0 = '<header data-rv-section="nav" data-rv-key="nav" class="rv-etnav" id="nav" data-rv-etnav><div class="rv-etnav-bar"><div class="rv-etnav-event"><a class="rv-etnav-name" href="#hero">CIO Summit 2027</a></div></div></header>\n';
var NAV1 = NAV0.replace('</div></div></header>', '</div><ul class="rv-etnav-tabs"><li><a class="rv-etnav-tab" data-rv-page-link="travel-and-stay" href="travel-and-stay">Travel and stay</a></li></ul></div></header>');
var HERO = '<section data-rv-section="hero" id="hero" data-rv-key="hero"><h1>CIO Summit 2027</h1><a class="btn" data-rv-page-link="travel-and-stay" href="travel-and-stay">Plan your travel</a></section>\n';
var TRAVEL = '<section class="rv-generic" data-rv-section="generic" id="rv-section-1" data-rv-key="generic-1" data-sec-name="Travel and stay" data-rv-page="travel-and-stay"><h2>Travel and stay</h2><p>How to reach the venue.</p></section>\n';
var FOOT = '<footer data-rv-section="footer" data-rv-key="footer" data-rv-et-footer="b2b"><p>Footer</p></footer>\n';
var ONE = saved([], NAV0 + HERO.replace(/<a class="btn"[\s\S]*?<\/a>/, '') + FOOT);
var TWO = saved(a.pages, NAV1 + HERO + TRAVEL + FOOT);
var AFTER = saved([], NAV0 + HERO + FOOT);                     // the page removed, the banner's button left behind

var ev = { name: 'CIO Summit 2027', createdAt: '2026-01-01T00:00:00Z' };
var live = hooks.publishTransform(TWO, { eventId: 'cio-summit', event: ev, mode: 'live', publicBase: 'https://cms.example' });
check('3 published: the rule that shows one page, the pages\' runtime, the links\' live addresses', live.indexOf('<style id="rv-pages-css" data-rv-runtime>') !== -1 && live.indexOf('/templates/_shared/rv-pages.js') !== -1 &&
  /class="rv-etnav-tab" data-rv-page-link="travel-and-stay" href="\/e\/cio-summit\/travel-and-stay"/.test(live), (live.match(/<a class="rv-etnav-tab"[^>]*>/) || [''])[0]);
var one = hooks.selectSitePage(live, 'travel-and-stay');
check('3 the page\'s address serves it under its own title', one.found && /<html[^>]*data-rv-current-page="travel-and-stay"/.test(one.html) && /<title>Travel and stay \| [^<]*CIO Summit 2027[^<]*<\/title>/.test(one.html), (one.html.match(/<title>[^<]*<\/title>/) || [''])[0]);
check('3 with its own canonical address', /<link rel="canonical" href="https:\/\/cms\.example\/e\/cio-summit\/travel-and-stay"/.test(one.html), (one.html.match(/<link rel="canonical"[^>]*>/) || [''])[0]);
check('3 the home page is as before: no page picked, the site\'s own canonical', !/<html[^>]*data-rv-current-page/.test(live) && /<link rel="canonical" href="https:\/\/cms\.example\/e\/cio-summit"/.test(live));
var rec = hooks.publishedPagesOf(live);
check('3 the publish records the page for the sitemap (/e/<id>/<slug>)', Array.isArray(rec) && rec.length === 1 && rec[0].slug === 'travel-and-stay' && rec[0].title === 'Travel and stay', rec);
check('3 a site with no page added is published as it always was: nothing of pages', hooks.publishTransform(ONE, { eventId: 'cio-summit', event: ev, mode: 'live', publicBase: 'https://cms.example' }).indexOf('rv-pages') === -1 && !Array.isArray(hooks.publishedPagesOf(ONE)));
check('3 the check before publishing: no dead link while the page is there', SC.pageLinks(TWO, KIT, SP.readPages(TWO, KIT)).length === 0);
var dead = SC.pageLinks(AFTER, KIT, SP.readPages(AFTER, KIT));
check('3 …and the banner\'s button is named once its page is removed', dead.length === 1 && dead[0].page === 'travel-and-stay' && dead[0].label === 'Plan your travel', dead);
check('3 a removed page\'s address is no page', hooks.selectSitePage(hooks.publishTransform(AFTER, { eventId: 'cio-summit', event: ev, mode: 'live', publicBase: 'https://cms.example' }), 'travel-and-stay').found === false);

/* the approver's list (review.html prints each item's name under the badge "Pages") */
var added = PD.diffPages(ONE, TWO);
check('3 the approver reads "Page added: Travel and stay", first', added[0] && added[0].type === 'page' && added[0].name === 'Page added: Travel and stay' && added[0].section === '', added.map(function (i) { return i.type + ':' + i.name; }));
check('3 its section is listed too, and the summary counts the page', added.some(function (i) { return i.type === 'added' && /Travel and stay/.test(i.name); }) && /1 page change/.test(PD.summarise(added)), PD.summarise(added));
check('3 "Page removed: …" and "Page renamed: … to …"', PD.diffPages(TWO, AFTER)[0].name === 'Page removed: Travel and stay' &&
  PD.diffPages(TWO, saved(r.pages.slice(6), NAV1 + HERO + TRAVEL + FOOT)).some(function (i) { return i.type === 'page' && i.name === 'Page renamed: Travel and stay to Getting there'; }), PD.diffPages(TWO, AFTER).map(function (i) { return i.name; }));
check('3 a site whose pages did not change lists no page change', PD.diffPages(TWO, TWO).length === 0 && PD.diffPages(ONE, ONE).length === 0 && PD.summarise(PD.listed(added)).indexOf('1 page change') !== -1);
var REVIEW = fs.readFileSync(path.join(ROOT, 'review.html'), 'utf8');
check('3 review.html has the badge for it', /page:'Pages'/.test(REVIEW));

/* ---------- 4. the top bar built again by the server ---------- */
function fakeFb() {
  function col() { var q = { get: function () { return Promise.resolve({ docs: [], empty: true, size: 0, forEach: function () {} }); }, orderBy: function () { return q; }, limit: function () { return q; }, doc: function () { return docRef(); } }; return q; }
  function docRef() { return { collection: col, get: function () { return Promise.resolve({ exists: false, data: function () { return undefined; } }); } }; }
  return { db: { collection: col } };
}
var EVENT = { name: 'CIO Summit 2027', start: '2027-02-10T09:00', city: 'Mumbai', category: 'ip', portal: 'etcio',
  designPlan: { design: { mode: 'light', themeColor: '#186bf9' }, sections: [{ id: 'hero', name: 'Banner', kind: 'hero' }] } };
function tabsOf(html) { return (html.match(/<a class="rv-etnav-tab[^>]*>[^<]*<\/a>/g) || []).map(function (t) { return /data-rv-page-link="([^"]*)"/.exec(t)[1] + '=' + t.replace(/<[^>]*>/g, ''); }).join(','); }
var noEvents = function () { return Promise.resolve([]); };
var AWARD_EVENT = Object.assign({}, EVENT, { category: 'awards', generatedPages: award });
var pending = [
  hooks.etChromeFor(fakeFb(), 'cio-summit', EVENT, ONE, noEvents).then(function (built) {
    check('4 a site with no pages: the bar has no page links, and its button', tabsOf(built.nav.html) === '' && /rv-etnav-cta/.test(built.nav.html), tabsOf(built.nav.html));
  }),
  hooks.etChromeFor(fakeFb(), 'cio-summit', EVENT, TWO, noEvents).then(function (built) {
    check('4 a page added by hand: the bar links it, as the editor wrote it, and keeps its button', tabsOf(built.nav.html) === 'travel-and-stay=Travel and stay' && /rv-etnav-cta/.test(built.nav.html) &&
      built.nav.html.indexOf('<li><a class="rv-etnav-tab" data-rv-page-link="travel-and-stay" href="travel-and-stay">Travel and stay</a></li>') !== -1, built.nav.html.slice(0, 900));
  }),
  hooks.etChromeFor(fakeFb(), 'cio-summit', AWARD_EVENT, saved(award, NAV0 + HERO + FOOT), noEvents).then(function (built) {
    check('4 an award site nobody changed the pages of: its six short labels, as before', tabsOf(built.nav.html) === 'award-category=Categories,award-guidelines=Guidelines,award-judging-criteria=Judging Criteria,award-jury=Jury,award-faq=FAQs,award-tnc=T&amp;C' && !/rv-etnav-cta/.test(built.nav.html), tabsOf(built.nav.html));
  }),
  hooks.etChromeFor(fakeFb(), 'cio-summit', AWARD_EVENT, saved(EP.rename(EP.remove(c.pages, 'award-jury').pages, 'award-faq', 'Questions').pages, NAV0 + HERO + FOOT), noEvents).then(function (built) {
    check('4 an award site with a page added, one removed and one renamed: the bar follows the site', tabsOf(built.nav.html) === 'award-category=Categories,award-guidelines=Guidelines,award-judging-criteria=Judging Criteria,award-faq=Questions,award-tnc=T&amp;C,travel-and-stay=Travel and stay', tabsOf(built.nav.html));
  })
];

/* ---------- 5. the editor's wiring ---------- */
var EDITOR = fs.readFileSync(path.join(ROOT, 'custom_editor.html'), 'utf8');
var CANVAS = fs.readFileSync(path.join(ROOT, 'editor-canvas.js'), 'utf8');
check('5 the editor loads the pages kit after the pages\' rule and before the canvas', EDITOR.indexOf('<script src="templates/_shared/rv-pages.js"></script>') !== -1 &&
  EDITOR.indexOf('<script src="templates/_shared/rv-pages.js"></script>') < EDITOR.indexOf('<script src="editor-pages.js"></script>') && EDITOR.indexOf('<script src="editor-pages.js"></script>') < EDITOR.indexOf('<script src="editor-canvas.js"></script>'));
check('5 the three lines are in the page switcher\'s own list, the last two only on a page that is not Home', /title: '\+ Add a page…'/.test(UI) && /if \(shown && currentPage !== 'home'\) want\.push\(\{ slug: '__rename', title: 'Rename this page…' \}, \{ slug: '__remove', title: 'Remove this page…' \}\)/.test(UI) &&
  /var PAGE_ACTS = \{ __add: askAddPage, __rename: askRenamePage, __remove: askRemovePage \};/.test(UI));
check('5 an imported page has no pages by hand; a design without the kit neither', /function canEditPages\(\) \{\s*return !!\(canvas && !remounting && pagesLib\(\) && pagesKit\(\) && typeof canvas\.pagesBase === 'function' && !\/\^imported-\/\.test\(templateId \|\| ''\)\);/.test(UI));
check('5 each of the three is recorded as one step, and waits for ETB2B AI', (UI.match(/function (addPage|renamePage|removePage)\([^)]*\) \{\s*var no = pageReady\(\);/g) || []).length === 3 && /if \(aiWorking\) \{ busyToast\(\); return \{ error: 'busy' \}; \}/.test(UI));
check('5 remove asks once, in the kit\'s words, and offers Undo', /bodyHtml: '<p>' \+ escHtml\(K\.removeWords\(page\.title, n\)\) \+ '<\/p>'/.test(UI) && /offerUndo\('Page “' \+ done\.page\.title \+ '” removed\.'/.test(UI));
check('5 an address follows a rename only for a page made here and never published', /reslug: madeByHand\(slug\) && !wasPublished\(slug\)/.test(UI));
check('5 a snapshot holds the list only while it differs from the design\'s own', /if \(pagesNow !== pagesBase\) snap\.pages = pagesNow;/.test(CANVAS) && /if \(a && b && pagesOf\(a\) !== pagesOf\(b\)\) return false;/.test(CANVAS) && /if \(EP\) EP\.setState\(doc, pagesOf\(snap\)\);/.test(CANVAS));
check('5 a link can be pointed at a page, and stops being a page link when pointed elsewhere', /<option value="page">Another page of this site<\/option>/.test(UI) && /if \(dest\.page\) a\.setAttribute\('data-rv-page-link', dest\.page\); else a\.removeAttribute\('data-rv-page-link'\);/.test(UI));
check('5 the kit is a file the server sends', require('./access').isServableFile('editor-pages.js') === true);

Promise.all(pending).then(function () {
  if (failures.length) { console.error('editor-pages: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('editor-pages: all ' + checks + ' checks passed');
  process.exit(0);
}, function (err) { console.error('editor-pages: the run failed\n' + (err && err.stack)); process.exit(1); });
