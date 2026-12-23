// node functions/lib/section-order.test.js — this edition's sponsors straight after the hero, and the top
// bar's links in the page's order.
const so = require('./section-order');

var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail ? ' — ' + detail : '')); }
function ids(list) { return list.map(function (s) { return s.id; }).join(','); }

/* brand-world-summit-2026's plan as stored */
var BWS = [
  { id: 'overview', kind: 'custom' }, { id: 'sponsors', kind: 'partners' }, { id: 'key-discussion-points', kind: 'custom' },
  { id: 'agenda', kind: 'sessions' }, { id: 'resources', kind: 'custom' }, { id: 'why-join-us', kind: 'custom' },
  { id: 'who-should-attend', kind: 'custom' }, { id: 'faqs', kind: 'faq' },
  { id: 'previous-speakers', kind: 'custom', prebuilt: 'speakers' }, { id: 'previous-agenda', kind: 'custom', prebuilt: 'agenda' },
  { id: 'previous-sponsors', kind: 'custom', prebuilt: 'sponsors' }, { id: 'previous-glimpses', kind: 'custom', prebuilt: 'glimpses' },
  { id: 'contact-us', kind: 'contact' }, { id: 'about-vertical', kind: 'custom' }
];

/* ---- the plan ---- */
var moved = so.sponsorsFirst(BWS);
check('sponsors, then the previous edition\'s sponsors, move to the top of the plan', ids(moved) === 'sponsors,previous-sponsors,overview,key-discussion-points,agenda,resources,why-join-us,who-should-attend,faqs,previous-speakers,previous-agenda,previous-glimpses,contact-us,about-vertical', ids(moved));
check('the plan given is not changed', ids(BWS).indexOf('overview,sponsors') === 0);
check('the same objects, none lost or added', moved.length === BWS.length && BWS.every(function (s) { return moved.indexOf(s) !== -1; }));
check('applying the rule twice changes nothing', ids(so.sponsorsFirst(moved)) === ids(moved));
check('already first: unchanged', ids(so.sponsorsFirst([{ id: 'sponsors', kind: 'partners' }, { id: 'overview' }])) === 'sponsors,overview');

var noSponsors = BWS.filter(function (s) { return s.id !== 'sponsors'; });
check('no sponsors section of this edition: the previous edition\'s sponsors open the page alone', ids(so.sponsorsFirst(noSponsors)) === 'previous-sponsors,' + ids(noSponsors.filter(function (s) { return s.id !== 'previous-sponsors'; })), ids(so.sponsorsFirst(noSponsors)));
var noneAtAll = noSponsors.filter(function (s) { return s.id !== 'previous-sponsors'; });
check('no sponsors of either edition: nothing moves', ids(so.sponsorsFirst(noneAtAll)) === ids(noneAtAll));
check('the previous edition\'s sponsors are found by prebuilt, and by id on a stored page', so.previousSponsorsId(BWS) === 'previous-sponsors' && so.previousSponsorsId([{ id: 'previous-sponsors', kind: 'custom' }]) === 'previous-sponsors' && so.previousSponsorsId([{ id: 'sponsors', kind: 'partners' }]) === '');
check('only the other sections keep their order', ids(moved.filter(function (s) { return !/sponsors/.test(s.id); })) === ids(BWS.filter(function (s) { return !/sponsors/.test(s.id); })));
check('previous-sponsors is never taken for this edition\'s', so.sponsorsId(noSponsors) === '');
check('a prebuilt section of kind partners is not taken either', so.sponsorsId([{ id: 'x', kind: 'partners', prebuilt: 'sponsors' }]) === '');
check('past-partners by name is not taken', so.sponsorsId([{ id: 'past-partners', kind: 'custom' }]) === '');
check('"become a partner" is a call to action, not the list', so.sponsorsId([{ id: 'become-a-partner', kind: 'custom' }, { id: 'partnership-opportunities', kind: 'custom' }]) === '');
check('a "partners" kind under any id is the list', so.sponsorsId([{ id: 'overview' }, { id: 'in-good-company', kind: 'partners' }]) === 'in-good-company');
check('a custom section named partners is the list', so.sponsorsId([{ id: 'overview' }, { id: 'our-partners', kind: 'custom' }]) === 'our-partners');
check('sponsors-and-partners by name', so.sponsorsId([{ id: 'sponsors-and-partners', kind: 'custom' }]) === 'sponsors-and-partners');
check('the kind wins over a name further up', so.sponsorsId([{ id: 'partners', kind: 'custom' }, { id: 'ecosystem', kind: 'partners' }]) === 'ecosystem');
check('only the first sponsors section moves', ids(so.sponsorsFirst([{ id: 'a' }, { id: 's1', kind: 'partners' }, { id: 's2', kind: 'partners' }])) === 's1,a,s2');
check('nothing given: an empty list', so.sponsorsFirst(undefined).length === 0 && so.sponsorsId(null) === '');

/* ---- the page ---- */
var page = ['nav', 'hero'].concat(BWS.map(function (s) { return s.id; })).concat(['footer']).map(function (id) {
  var p = BWS.filter(function (s) { return s.id === id; })[0];
  return { id: id, kind: p ? (p.prebuilt ? 'custom' : p.kind) : id, html: '<section id="' + id + '"></section>' };
});
var pageMoved = so.sponsorsAfterHero(page, BWS);
check('on the page, sponsors then the previous edition\'s right after the hero', ids(pageMoved) === 'nav,hero,sponsors,previous-sponsors,overview,key-discussion-points,agenda,resources,why-join-us,who-should-attend,faqs,previous-speakers,previous-agenda,previous-glimpses,contact-us,about-vertical,footer', ids(pageMoved));
check('page: idempotent', ids(so.sponsorsAfterHero(pageMoved, BWS)) === ids(pageMoved));
check('page: found without the plan too (stored sections carry no prebuilt flag)', ids(so.sponsorsAfterHero(page)) === ids(pageMoved), ids(so.sponsorsAfterHero(page)));
var pageNone = page.filter(function (s) { return !/sponsors/.test(s.id); });
check('page: no sponsors of either edition, nothing moves', ids(so.sponsorsAfterHero(pageNone, noneAtAll)) === ids(pageNone));
check('page: the previous edition\'s alone come under the hero', ids(so.sponsorsAfterHero(page.filter(function (s) { return s.id !== 'sponsors'; }), noSponsors)).indexOf('nav,hero,previous-sponsors,overview,') === 0);
check('page with no hero: after the nav', ids(so.sponsorsAfterHero([{ id: 'nav' }, { id: 'overview' }, { id: 'sponsors', kind: 'partners' }, { id: 'footer' }])) === 'nav,sponsors,overview,footer');
check('page with neither: first', ids(so.sponsorsAfterHero([{ id: 'overview' }, { id: 'sponsors', kind: 'partners' }])) === 'sponsors,overview');
check('sponsors above the hero come down under it', ids(so.sponsorsAfterHero([{ id: 'nav' }, { id: 'sponsors', kind: 'partners' }, { id: 'hero' }, { id: 'overview' }])) === 'nav,hero,sponsors,overview');
check('the plan names a sponsors section the page lacks: the page\'s own is used', ids(so.sponsorsAfterHero([{ id: 'hero' }, { id: 'overview' }, { id: 'partners', kind: 'partners' }], [{ id: 'sponsors', kind: 'partners' }])) === 'hero,partners,overview');

/* ---- the top bar ---- */
var NAV = '<nav id="nav" class="nav-root" aria-label="Main"><div class="nav-inner"><a href="#hero" data-rv-et-logo-link style="display:inline-block"><img data-rv-et-logo src="/x.svg" alt="ET"></a><div class="nav-logo-space" aria-hidden="true"></div><ul class="nav-links"><li><a class="nav-link" href="#overview">Overview</a></li><li><a class="nav-link" href="#agenda">Agenda</a></li><li><a class="nav-link" href="#why-join-us">Why Attend</a></li><li><a class="nav-link" href="#sponsors">Partners</a></li><li><a class="nav-link" href="#contact-us">Contact</a></li></ul><a class="nav-btn" href="#why-join-us">Register Now</a></div></nav>';
var navOut = so.orderNavLinks(NAV, ids(pageMoved).split(','));
function hrefs(html) { return (html.match(/href="#[^"]*"/g) || []).map(function (h) { return h.slice(7, -1); }).join(','); }
check('nav links follow the page: Partners first', hrefs(navOut) === 'hero,sponsors,overview,agenda,why-join-us,contact-us,why-join-us', hrefs(navOut));
check('nav: only the order changed (same length, same items)', navOut.length === NAV.length && navOut.indexOf('<li><a class="nav-link" href="#sponsors">Partners</a></li><li><a class="nav-link" href="#overview">Overview</a></li>') !== -1);
check('nav: the logo link and the button stay where they were', navOut.indexOf('<a href="#hero" data-rv-et-logo-link') === NAV.indexOf('<a href="#hero" data-rv-et-logo-link') && /<\/ul><a class="nav-btn" href="#why-join-us">Register Now<\/a><\/div><\/nav>$/.test(navOut));
check('nav: idempotent', so.orderNavLinks(navOut, ids(pageMoved).split(',')) === navOut);
check('nav: in order already, unchanged', so.orderNavLinks(NAV, ['nav', 'hero', 'overview', 'agenda', 'why-join-us', 'sponsors', 'contact-us', 'footer']) === NAV);

var TWO_ROWS = '<nav id="nav"><div class="bar">\n  <a href="#overview">Overview</a>\n  <a href="#sponsors">Sponsors</a>\n  <a href="https://example.com/past">Past</a>\n  <a href="#agenda">Agenda</a>\n</div><details><summary>Menu</summary><ul>\n<li><a href="#agenda">Agenda</a></li>\n<li class="m"><a href="#sponsors">Sponsors</a></li>\n</ul></details></nav>';
var two = so.orderNavLinks(TWO_ROWS, ['nav', 'hero', 'sponsors', 'overview', 'agenda', 'footer']);
check('nav: each row (bar, mobile menu) is ordered on its own', hrefs(two) === 'sponsors,overview,agenda,sponsors,agenda', hrefs(two));
check('nav: a link elsewhere keeps its place in the row', two.indexOf('Overview</a>\n  <a href="https://example.com/past">Past</a>\n  <a href="#agenda">') !== -1);
check('nav: the white space between links is kept', /\n  <a href="#sponsors">Sponsors<\/a>\n  <a href="#overview">Overview<\/a>\n  <a href="https:/.test(two));
check('nav: a link to a section the page does not have stays put', hrefs(so.orderNavLinks('<a href="#agenda">A</a><a href="#nowhere">N</a><a href="#sponsors">S</a>', ['sponsors', 'agenda'])) === 'sponsors,nowhere,agenda');
check('nav: a Register button among the links is not moved', hrefs(so.orderNavLinks('<a href="#overview">Overview</a><a href="#contact-us">Register</a><a href="#sponsors">Sponsors</a>', ['sponsors', 'overview', 'contact-us'])) === 'sponsors,contact-us,overview');
check('nav: nothing to order', so.orderNavLinks('', ['a']) === '' && so.orderNavLinks('<nav></nav>', []) === '<nav></nav>');


/* a dropdown in the bar: its <li> holds a link and a nested list; it is never cut in two or merged with another */
var DD = '<ul><li><a href="#agenda">Agenda</a></li><li class="dd"><a href="#overview">About</a><ul><li><a href="#faqs">FAQ</a></li></ul></li><li><a href="#sponsors">Partners</a></li></ul>';
var ddOut = so.orderNavLinks(DD, ['hero', 'sponsors', 'overview', 'agenda', 'faqs']);
check('nav: a dropdown keeps its nesting', (ddOut.match(/<ul>/g) || []).length === 2 && ddOut.indexOf('<a href="#overview">About</a><ul><li><a href="#faqs">FAQ</a></li></ul></li>') !== -1, ddOut);
/* page-sized nav input with no closing tags stays fast (no backtracking blow-up) */
var big = new Array(4000).join('<li><a href="#x">x ') + '<a href="#a">a</a><a href="#b">b</a>';
var t0 = Date.now(); so.orderNavLinks(big, ['b', 'a']);
check('nav: an unclosed 100 KB bar is read in well under a second', Date.now() - t0 < 1000, (Date.now() - t0) + ' ms');

/* ---- the top bar follows the sections: added, deleted, renamed (rv-nav-follow.js) ---- */
function sec(id, name, heading, extra) { return '<section data-rv-section="' + id + '" data-rv-key="' + id + '" id="' + id + '"' + (name ? ' data-sec-name="' + name + '"' : '') + (extra || '') + '><div><h2>' + (heading || name || id) + '</h2><p>x</p></div></section>'; }
var PAGE0 = '<header data-rv-section="nav" data-rv-key="nav"><ul class="rv-etnav-list"><li><a href="#overview">Overview</a></li><li><a href="#agenda">Agenda</a></li></ul></header>' +
  sec('hero', 'Hero') + sec('overview', 'Overview') + sec('agenda', 'Agenda') + '<style data-rv-style="x">h2{}</style>' + sec('footer', 'Footer');
var before = so.readSections(PAGE0);
check('readSections: the top-level sections in order, with their names and headings', before.map(function (x) { return x.key + ':' + x.heading; }).join(',') === 'nav:,hero:Hero,overview:Overview,agenda:Agenda,footer:Footer', JSON.stringify(before));
var LINKS = [{ href: '#overview', text: 'Overview' }, { href: '#agenda', text: 'Agenda' }, { href: 'https://example.com/past', text: 'Past' }, { href: '#register', text: 'Register', form: true }];
var p1 = so.followPlan(before, so.readSections(PAGE0.replace(sec('agenda', 'Agenda'), sec('speakers', 'Speakers') + sec('agenda', 'Agenda'))), LINKS);
check('a section added: a link to it, in front of the next section\'s link', JSON.stringify(p1) === JSON.stringify({ drop: [], rename: [], add: [{ anchor: 'speakers', label: 'Speakers', before: 1 }] }), JSON.stringify(p1));
var p2 = so.followPlan(before, so.readSections(PAGE0.replace(sec('agenda', 'Agenda'), '')), LINKS);
check('a section deleted: its link goes; the owner\'s link elsewhere and the form link stay', JSON.stringify(p2) === JSON.stringify({ drop: [1], rename: [], add: [] }), JSON.stringify(p2));
var p3 = so.followPlan(before, so.readSections(PAGE0.replace(sec('agenda', 'Agenda'), sec('agenda', 'Agenda', 'Programme &amp; timings'))), LINKS);
check('a heading changed: the link that read it reads the new words', JSON.stringify(p3.rename) === JSON.stringify([{ i: 1, text: 'Programme & timings' }]), JSON.stringify(p3));
var p4 = so.followPlan(before, so.readSections(PAGE0.replace(sec('agenda', 'Agenda'), sec('agenda', 'Schedule'))), [{ href: '#overview', text: 'Overview' }, { href: '#agenda', text: 'Our day' }]);
check('a link the owner renamed by hand keeps its words', p4.rename.length === 0 && p4.drop.length === 0, JSON.stringify(p4));
var p5 = so.followPlan(before, so.readSections(PAGE0.replace(sec('footer', 'Footer'), sec('travel', 'Travel', '', ' data-rv-page="travel"') + sec('award-band', 'Band') + sec('footer', 'Footer'))), LINKS);
check('no link for a section on another page, nor for a kind that has none', p5.add.length === 0, JSON.stringify(p5));
var p6 = so.followPlan(before, so.readSections(PAGE0.replace(sec('agenda', 'Agenda'), sec('agenda', 'Agenda') + sec('agenda-g1x2', 'Agenda'))), LINKS);
check('a copy of a section, whose words the bar has already, gets no second link', p6.add.length === 0, JSON.stringify(p6));
check('a bar with no section links gets none added', so.followPlan(before, so.readSections(PAGE0 + sec('speakers', 'Speakers')), [{ href: 'https://example.com', text: 'Home' }]).add.length === 0);
check('nothing changed: nothing to do', JSON.stringify(so.followPlan(before, so.readSections(PAGE0), LINKS)) === JSON.stringify({ drop: [], rename: [], add: [] }));

/* ---- as the server reads a stored site (api.js) ---- */
var hooks = require('./api')._testHooks;
var stored = page.map(function (s) { return { id: s.id, kind: s.kind }; });
check('the editor\'s template lists sponsors after the hero for a plan stored in the old order', hooks.generatedPageIds({ sections: BWS }, stored).join(',') === ids(pageMoved), hooks.generatedPageIds({ sections: BWS }, stored).join(','));
check('a section the site lacks is left out, nothing else moves', hooks.generatedPageIds({ sections: BWS }, stored.filter(function (s) { return s.id !== 'agenda'; })).join(',') === ids(pageMoved.filter(function (s) { return s.id !== 'agenda'; })));
/* a standard plan as the model may write it: the server adds the overview first; the rule then puts sponsors above it */
var std = hooks.sanitizeDesignPlanSections({ sections: [{ id: 'agenda' }, { id: 'sponsors' }, { id: 'faqs' }] }, 'standard');
check('a standard plan: overview put first by the sanitiser, sponsors first by the rule', ids(so.sponsorsFirst(std)) === 'sponsors,overview,agenda,closing-cta,faqs', ids(so.sponsorsFirst(std)));

console.log('section-order: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
