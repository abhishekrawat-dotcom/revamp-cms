/* node functions/lib/editor-pages-browser.test.js — a page added, renamed and removed by hand, on the editor's real
   canvas in a real Chrome (editor-pages.js on editor-canvas.js, with templates/_shared/rv-pages.js):
     1. a site with no pages (the tech500 design): "Travel and stay" makes it home + that page — the list, the page's
        first section, what Undo and Redo do (the canvas's snapshots), the same name refused, a like name given its
        own address, the cap, rename (the address follows only while asked to), remove;
     2. a site that has pages (an award site's shape: ETB2B's top bar with a tab per page): the new page's tab comes
        after the ones there, a rename reaches its tab, remove takes the tab and the sections and counts the links
        left elsewhere, the home page cannot be removed, and the saved snapshot opens again as it was (Save, reload);
     3. the document the editor saves, through the server: each page's title and canonical address, the pages the
        publish records for the sitemap, the site check naming the link a removed page left behind, and the words
        the approver reads.
   It needs Chrome and puppeteer-core (CHROME_PATH / RV_PUPPETEER, else the usual places); without them it says so
   and passes. No network, no Firebase: a small local server answers this repository's own files and one design made
   up here. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), http = require('http');
var ROOT = path.join(__dirname, '..', '..');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function finish() {
  if (failures.length) { console.error('editor-pages-browser: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('editor-pages-browser: all ' + checks + ' checks passed');
  process.exit(0);
}

function driver() {
  var tries = [process.env.RV_PUPPETEER, 'puppeteer-core', path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer-core')].filter(Boolean);
  for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e) { /* next */ } }
  return null;
}
var CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } })[0];
var puppeteer = driver();
if (!puppeteer || !CHROME) { console.log('editor-pages-browser: skipped — no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER)'); process.exit(0); }

/* ---------- a design with pages, as an award site has them: ETB2B's bar with a tab for its page ---------- */
var etNav = require('./et-nav');
var NAV = etNav.sectionFor({ name: 'QA Awards 2027', designPlan: { sections: [{ id: 'about', kind: 'about', title: 'About' }] } },
  { portal: 'etcio', cta: false, tabs: [{ label: 'Categories', page: 'award-category' }] });
var PAGED = {
  'template.json': JSON.stringify({ id: 'qa-paged', name: 'QA Awards 2027', shared: [], fonts: [], body: {},
    layout: { pinStart: ['nav', 'hero'], pinEnd: ['footer'] },
    pages: [{ slug: 'award-category', title: 'Award Categories' }],
    sections: [{ id: 'nav', name: 'Top bar', page: '*' }, { id: 'hero', name: 'Banner' }, { id: 'about', name: 'About' },
      { id: 'award-categories', name: 'Categories', page: 'award-category' }, { id: 'footer', name: 'Footer', page: '*' }] }),
  'sections/nav/index.html': NAV.html, 'sections/nav/style.css': NAV.css,
  'sections/hero/index.html': '<section class="qa-hero" id="hero"><h1>QA Awards 2027</h1><a class="qa-btn" href="award-category" data-rv-page-link="award-category">View Categories</a></section>',
  'sections/hero/style.css': '.qa-hero{padding:40px}',
  'sections/about/index.html': '<section class="qa-about" id="about"><h2>About</h2><p>About the awards.</p></section>', 'sections/about/style.css': '',
  'sections/award-categories/index.html': '<section class="qa-cats" id="award-categories"><h2>Award categories</h2><p>Every category.</p></section>', 'sections/award-categories/style.css': '',
  'sections/footer/index.html': '<footer class="qa-foot" id="footer"><p>Footer</p></footer>', 'sections/footer/style.css': ''
};
var HARNESS = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body>' +
  '<div id="frame" style="width:1200px;height:700px"></div>' +
  '<script src="/templates/_shared/rv-pages.js"></script><script src="/editor-pages.js"></script>' +
  '<script src="/templates/_shared/template-loader.js"></script><script src="/editor-canvas.js"></script></body></html>';
var TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

var server = http.createServer(function (req, res) {
  var url = decodeURIComponent(String(req.url).split('?')[0]);
  function send(code, type, body) { res.writeHead(code, { 'Content-Type': type }); res.end(body); }
  if (url === '/t.html') return send(200, 'text/html', HARNESS);
  if (url.indexOf('/templates/qa-paged/') === 0) {
    var part = url.slice('/templates/qa-paged/'.length);
    return part in PAGED ? send(200, TYPES[path.extname(part)] || 'text/plain', PAGED[part]) : send(404, 'text/plain', 'no');
  }
  var file = path.normalize(path.join(ROOT, url));
  if (file.indexOf(ROOT) !== 0 || /node_modules|\/\./.test(url)) return send(404, 'text/plain', 'no');
  fs.readFile(file, function (err, buf) { return err ? send(404, 'text/plain', 'no') : send(200, TYPES[path.extname(file)] || 'application/octet-stream', buf); });
});

/* ---------- what runs in the page ---------- */
function onePageSite() {
  var EP = window.RevampEditorPages, RP = window.RevampPages, out = {};
  /* the page read again against a snapshot: the stylesheets the canvas adds once and keeps (generic sections, blocks)
     are not part of the question — a step back never took them away */
  function sameSite(canvas, snap) {
    var now = canvas.snapshot();
    now.generic = snap.generic; now.blocks = snap.blocks;
    return canvas.sameSnapshot(now, snap);
  }
  return window.RevampCanvas.mount(document.getElementById('frame'), 'tech500', {}).then(function (canvas) {
    var doc = canvas.doc;
    function list() { return RP.readPages(doc).map(function (p) { return p.slug + ':' + p.title; }).join(','); }
    out.base = canvas.pagesBase();
    var s0 = canvas.snapshot();
    out.s0HasPages = 'pages' in s0;
    out.sections0 = canvas.sections().length;

    var made = EP.addTo(canvas, '  Travel   and stay ', { siteCss: '' });
    var s1 = canvas.snapshot(s0);
    out.added = { slug: made.page && made.page.slug, title: made.page && made.page.title, linked: made.linked, list: list(), snapPages: s1.pages,
      same: canvas.sameSnapshot(s0, s1), sections: canvas.sections().length,
      on: made.section && made.section.getAttribute('data-rv-page'), heading: made.section && made.section.querySelector('h2').textContent,
      text: made.section && !!made.section.querySelector('p[data-rv-placeholder]'), back: made.section && !!made.section.querySelector('a[data-rv-page-link="home"]'),
      pageOf: made.section && RP.pageOfElement(made.section), homeOf: RP.pageOfElement(canvas.sections()[0]) };
    RP.show(doc, 'travel-and-stay', { links: false, editor: true });
    out.added.shown = canvas.sections().filter(function (s) { return doc.defaultView.getComputedStyle(s).display !== 'none'; }).map(function (s) { return s.getAttribute('data-rv-page') || 'home'; }).join(',');
    out.saved1 = canvas.serialize();

    /* Undo, then Redo: the canvas's own restore of the snapshots on either side of the step */
    canvas.restore(s0, {});
    out.undone = { list: list(), sections: canvas.sections().length, same: sameSite(canvas, s0), meta: !!doc.querySelector('meta[name="rv-pages"]') };
    canvas.restore(s1, {});
    out.redone = { list: list(), sections: canvas.sections().length, same: sameSite(canvas, s1) };

    out.again = EP.addTo(canvas, 'travel and STAY', {}).error || '';
    out.home = EP.addTo(canvas, 'Home', {}).error || '';
    out.blank = EP.addTo(canvas, '   ', {}).error || '';
    var like = EP.addTo(canvas, 'Travel & Stay', {});
    out.like = like.page && like.page.slug;

    /* rename: the address stays unless asked (a page never published) */
    var kept = EP.renameOn(canvas, 'travel-and-stay', 'Getting there', {});
    out.renamed = { slug: kept.page && kept.page.slug, list: list(), on: EP.sectionsOf(doc, 'travel-and-stay').length };
    var moved = EP.renameOn(canvas, 'travel-and-stay', 'Hotels nearby', { reslug: true });
    out.reslugged = { slug: moved.page && moved.page.slug, list: list(), on: EP.sectionsOf(doc, 'hotels-nearby').length, old: EP.sectionsOf(doc, 'travel-and-stay').length,
      heading: EP.sectionsOf(doc, 'hotels-nearby')[0] && EP.sectionsOf(doc, 'hotels-nearby')[0].querySelector('h2').textContent };
    out.clash = EP.renameOn(canvas, 'hotels-nearby', 'Travel & Stay', {}).error || '';

    /* the cap */
    var n = 0, last = null;
    while (n < 12) { last = EP.addTo(canvas, 'Extra page ' + (n + 1), {}); if (last.error) break; n++; }
    out.cap = { pages: RP.readPages(doc).length, error: last && last.error };

    /* remove */
    var before = canvas.sections().length, gone = EP.removeFrom(canvas, 'hotels-nearby');
    out.removed = { sections: gone.sections, left: before - canvas.sections().length, list: list(), links: gone.linksLeft };
    out.noHome = EP.removeFrom(canvas, 'home').error || '';
    out.noSuch = EP.removeFrom(canvas, 'nope').error || '';
    return out;
  });
}

function pagedSite() {
  var EP = window.RevampEditorPages, RP = window.RevampPages, out = {};
  function sameSite(canvas, snap) {
    var now = canvas.snapshot();
    now.generic = snap.generic; now.blocks = snap.blocks;
    return canvas.sameSnapshot(now, snap);
  }
  var frame = document.getElementById('frame');
  frame.innerHTML = '';
  return window.RevampCanvas.mount(frame, 'qa-paged', {}).then(function (canvas) {
    var doc = canvas.doc;
    function list() { return RP.readPages(doc).map(function (p) { return p.slug + ':' + p.title; }).join(','); }
    function tabs() { return Array.prototype.map.call(doc.querySelectorAll('.rv-etnav-tabs a'), function (a) { return a.getAttribute('data-rv-page-link') + '=' + a.textContent + '@' + a.getAttribute('href'); }).join(','); }
    out.base = canvas.pagesBase();
    var s0 = canvas.snapshot();
    out.s0HasPages = 'pages' in s0;
    out.saved0 = canvas.serialize();
    out.tabs0 = tabs();

    var made = EP.addTo(canvas, 'Travel and stay', {});
    var s1 = canvas.snapshot(s0);
    out.added = { slug: made.page && made.page.slug, linked: made.linked, list: list(), tabs: tabs(), snapPages: s1.pages, back: !!made.section.querySelector('a[data-rv-page-link="home"]'),
      beforeFooter: !!(made.section.compareDocumentPosition(doc.querySelector('[data-rv-section="footer"]')) & 4),
      nav: RP.pageOfElement(doc.querySelector('[data-rv-etnav]')), sectionOn: made.section.getAttribute('data-rv-page') };
    out.saved1 = canvas.serialize();
    out.snap1 = JSON.stringify(s1);

    canvas.restore(s0, {});
    out.undone = { list: list(), tabs: tabs(), same: sameSite(canvas, s0), has: 'pages' in canvas.snapshot() };
    canvas.restore(s1, {});
    out.redone = { list: list(), tabs: tabs() };

    /* a rename reaches the tab (a generated page's address always stays) */
    var named = EP.renameOn(canvas, 'award-category', 'All categories', {});
    out.renamed = { slug: named.page && named.page.slug, list: list(), tabs: tabs(), button: doc.querySelector('.qa-btn').textContent };

    /* a button elsewhere that leads to the page, then the page is removed */
    var btn = doc.createElement('a');
    btn.className = 'qa-btn-2';
    btn.setAttribute('data-rv-page-link', 'travel-and-stay');
    btn.setAttribute('href', 'travel-and-stay');
    btn.textContent = 'Plan your travel';
    doc.querySelector('.qa-about').appendChild(btn);
    var s2 = canvas.snapshot(s1);
    var gone = EP.removeFrom(canvas, 'travel-and-stay');
    var s3 = canvas.snapshot(s2);
    out.removed = { sections: gone.sections, links: gone.linksLeft, list: list(), tabs: tabs(), left: EP.sectionsOf(doc, 'travel-and-stay').length, snapPages: s3.pages };
    out.saved3 = canvas.serialize();
    canvas.restore(s2, {});
    out.back = { list: list(), tabs: tabs(), sections: EP.sectionsOf(doc, 'travel-and-stay').length };
    out.noHome = EP.removeFrom(canvas, 'home').error || '';

    /* the award's own page removed too: the bar's tab list goes when it is empty */
    canvas.restore(s3, {});
    EP.removeFrom(canvas, 'award-category');
    out.none = { list: list(), tabs: !!doc.querySelector('.rv-etnav-tabs'), snap: canvas.snapshot().pages };

    /* Save and reload: the design mounted afresh, then the saved snapshot put on it */
    frame.innerHTML = '';
    return window.RevampCanvas.mount(frame, 'qa-paged', {}).then(function (again) {
      var before = RP.readPages(again.doc).length;
      again.restore(JSON.parse(out.snap1), {});
      out.reopened = { before: before, list: RP.readPages(again.doc).map(function (p) { return p.slug + ':' + p.title; }).join(','),
        tabs: Array.prototype.map.call(again.doc.querySelectorAll('.rv-etnav-tabs a'), function (a) { return a.getAttribute('data-rv-page-link'); }).join(','),
        sections: EP.sectionsOf(again.doc, 'travel-and-stay').length, same: sameSite(again, JSON.parse(out.snap1)), html: again.serialize() };
      return out;
    });
  });
}

/* ---------- the saved document, through the server ---------- */
function serverChecks(paged) {
  var api = require('./api'), hooks = api._testHooks, KIT = hooks.TOKEN_KIT;
  var SP = require('./site-pages'), SC = require('./site-checks'), PD = require('./page-diff');
  var ev = { name: 'QA Awards 2027', createdAt: '2026-01-01T00:00:00Z' };
  var saved = paged.saved1;
  check('3 the saved document holds the list: the design\'s page and the new one', SP.readPages(saved, KIT).map(function (p) { return p.slug; }).join(',') === 'award-category,travel-and-stay', SP.readPages(saved, KIT));
  check('3 and says nothing of which page the editor showed', !/<html[^>]*data-rv-current-page/.test(saved) && saved.indexOf('rv-pages-css') === -1);
  var live = hooks.publishTransform(saved, { eventId: 'qa-awards', event: ev, mode: 'live', publicBase: 'https://cms.example' });
  check('3 published: the tab carries the page\'s live address', /data-rv-page-link="travel-and-stay" href="\/e\/qa-awards\/travel-and-stay"/.test(live), (live.match(/<a[^>]*travel-and-stay[^>]*>/) || [''])[0]);
  var one = hooks.selectSitePage(live, 'travel-and-stay');
  check('3 /e/<id>/travel-and-stay is that page, with its title', one.found && /<html[^>]*data-rv-current-page="travel-and-stay"/.test(one.html) && /<title>Travel and stay \| [^<]+<\/title>/.test(one.html), (one.html.match(/<title>[^<]*<\/title>/) || [''])[0]);
  var canon = (one.html.match(/<link rel="canonical"[^>]*>/) || [''])[0];
  check('3 and its own canonical address', /href="https:\/\/cms\.example\/e\/qa-awards\/travel-and-stay"/.test(canon), canon);
  check('3 the home page keeps the site\'s own title and address', !/travel-and-stay"/.test((live.match(/<link rel="canonical"[^>]*>/) || [''])[0]) && !/<title>Travel and stay/.test(live));
  var recorded = hooks.publishedPagesOf(live);
  check('3 the publish records it for the sitemap', Array.isArray(recorded) && recorded.some(function (p) { return p.slug === 'travel-and-stay' && p.title === 'Travel and stay'; }), recorded);
  check('3 no link of the saved site leads to a page it does not have', SC.pageLinks(saved, KIT, SP.readPages(saved, KIT)).length === 0);

  check('3 the site opened again and saved again holds the same pages', SP.readPages(paged.reopened.html, KIT).map(function (p) { return p.slug; }).join(',') === 'award-category,travel-and-stay' &&
    hooks.selectSitePage(hooks.publishTransform(paged.reopened.html, { eventId: 'qa-awards', event: ev, mode: 'live', publicBase: 'https://cms.example' }), 'travel-and-stay').found === true);

  var after = paged.saved3, dead = SC.pageLinks(after, KIT, SP.readPages(after, KIT));
  check('3 after the page is removed, the site check names the link left behind', dead.length === 1 && dead[0].page === 'travel-and-stay' && /Plan your travel/.test(dead[0].label), dead);
  check('3 and the removed page has no address any more', hooks.selectSitePage(hooks.publishTransform(after, { eventId: 'qa-awards', event: ev, mode: 'live', publicBase: 'https://cms.example' }), 'travel-and-stay').found === false);

  var added = PD.diffPages(paged.saved0, saved);
  check('3 the approver reads "Page added: Travel and stay"', added.some(function (i) { return i.type === 'page' && i.name === 'Page added: Travel and stay'; }), added.map(function (i) { return i.type + ' ' + i.name; }));
  check('3 first in the list, and counted in the summary', added[0].type === 'page' && /1 page change/.test(PD.summarise(added)), PD.summarise(added));
  var later = PD.diffPages(saved, after).filter(function (i) { return i.type === 'page'; }).map(function (i) { return i.name; });
  check('3 and a rename and a removal, each in its words', later.indexOf('Page renamed: Award Categories to All categories') !== -1 && later.indexOf('Page removed: Travel and stay') !== -1, later);
}

server.listen(0, '127.0.0.1', function () {
  var origin = 'http://127.0.0.1:' + server.address().port, browser;
  puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] }).then(function (b) {
    browser = b;
    return browser.newPage();
  }).then(function (page) {
    var errors = [];
    page.on('pageerror', function (e) { errors.push(String(e && e.message)); });
    return page.setViewport({ width: 1300, height: 800 }).then(function () { return page.goto(origin + '/t.html', { waitUntil: 'load' }); })
      .then(function () { return page.evaluate(onePageSite); })
      .then(function (a) {
        check('1 the design came with no pages, and its snapshot says nothing of pages', a.base === '' && a.s0HasPages === false, a.base);
        check('1 "Travel and stay": its name tidied, its address made from it', a.added.slug === 'travel-and-stay' && a.added.title === 'Travel and stay', a.added);
        check('1 the site is home + this page', a.added.list === 'travel-and-stay:Travel and stay' && a.added.homeOf === 'home', a.added);
        check('1 the page opens with one section: its name as the heading and a text block marked as a sample', a.added.sections === a.sections0 + 1 && a.added.on === 'travel-and-stay' && a.added.pageOf === 'travel-and-stay' && a.added.heading === 'Travel and stay' && a.added.text, a.added);
        check('1 a design with no top bar: no link could be added, so the page has the way back home', a.added.linked === false && a.added.back === true, a.added);
        check('1 shown, the page is its own section only', a.added.shown === 'travel-and-stay', a.added.shown);
        check('1 the step is an undo step: the snapshot holds the list and differs', a.added.same === false && /travel-and-stay/.test(a.added.snapPages || ''), a.added.snapPages);
        check('1 Undo: no list, no section, the page as it was', a.undone.list === '' && a.undone.meta === false && a.undone.sections === a.sections0 && a.undone.same === true, a.undone);
        check('1 Redo: both back', a.redone.list === 'travel-and-stay:Travel and stay' && a.redone.sections === a.sections0 + 1 && a.redone.same === true, a.redone);
        check('1 the same name again is refused in plain words', /already has a page called/.test(a.again) && /already has a page called/.test(a.home) && /Give the page a name/.test(a.blank), [a.again, a.home, a.blank]);
        check('1 a like name gets an address of its own', a.like === 'travel-and-stay-2', a.like);
        check('1 rename: the name changes, the address stays', a.renamed.slug === 'travel-and-stay' && /^travel-and-stay:Getting there,/.test(a.renamed.list) && a.renamed.on === 1, a.renamed);
        check('1 a page never published: the address follows the name, and its section with it', a.reslugged.slug === 'hotels-nearby' && a.reslugged.on === 1 && a.reslugged.old === 0 && /^hotels-nearby:Hotels nearby,/.test(a.reslugged.list), a.reslugged);
        check('1 a rename to another page\'s name is refused', /already has a page called/.test(a.clash), a.clash);
        check('1 the cap: 8 pages besides Home, said plainly', a.cap.pages === 8 && /already has 8 pages besides Home/.test(a.cap.error || ''), a.cap);
        check('1 remove: the page and its section go', a.removed.sections === 1 && a.removed.left === 1 && a.removed.list.indexOf('hotels-nearby') === -1 && a.removed.links === 0, a.removed);
        check('1 the home page cannot be removed', /home page cannot be removed/.test(a.noHome) && /no longer on the site/.test(a.noSuch), [a.noHome, a.noSuch]);
        return page.evaluate(pagedSite);
      }).then(function (b) {
        check('2 the design\'s own page list is the base, and its snapshot says nothing of pages', /award-category/.test(b.base) && b.s0HasPages === false && b.tabs0 === 'award-category=Categories@award-category', [b.base, b.tabs0]);
        check('2 the new page\'s tab comes after the ones there, as the server writes one', b.added.linked === true && b.added.tabs === 'award-category=Categories@award-category,travel-and-stay=Travel and stay@travel-and-stay' && b.added.back === false, b.added);
        check('2 the list has both; the bar stays on every page; the section is above the footer', b.added.list === 'award-category:Award Categories,travel-and-stay:Travel and stay' && b.added.nav === '*' && b.added.beforeFooter && b.added.sectionOn === 'travel-and-stay', b.added);
        check('2 Undo: the design\'s list, its one tab, and a snapshot with no pages of its own', b.undone.list === 'award-category:Award Categories' && b.undone.tabs === b.tabs0 && b.undone.same === true && b.undone.has === false, b.undone);
        check('2 Redo: the page and its tab back', b.redone.list === b.added.list && b.redone.tabs === b.added.tabs, b.redone);
        check('2 rename: the tab says the new name, the address stays, a button with its own words keeps them', b.renamed.slug === 'award-category' && /^award-category=All categories@award-category,/.test(b.renamed.tabs) && b.renamed.button === 'View Categories', b.renamed);
        check('2 remove: its section and its tab go, the link elsewhere is counted', b.removed.sections === 1 && b.removed.left === 0 && b.removed.links === 1 && b.removed.tabs === 'award-category=All categories@award-category' && b.removed.list === 'award-category:All categories', b.removed);
        check('2 Undo brings the page, its section and its tab back', /travel-and-stay/.test(b.back.list) && /travel-and-stay/.test(b.back.tabs) && b.back.sections === 1, b.back);
        check('2 the home page cannot be removed', /home page cannot be removed/.test(b.noHome), b.noHome);
        check('2 every page removed: no list, no empty row of tabs, and the snapshot says "none"', b.none.list === '' && b.none.tabs === false && b.none.snap === '', b.none);
        check('2 Save and reload: the saved snapshot on the design mounted afresh is the same site', b.reopened.before === 1 && b.reopened.list === b.added.list && b.reopened.tabs === 'award-category,travel-and-stay' && b.reopened.sections === 1 && b.reopened.same === true, [b.reopened.before, b.reopened.list, b.reopened.tabs, b.reopened.sections, b.reopened.same]);
        serverChecks(b);
        check('0 no script error on the page', errors.length === 0, errors);
      });
  }).then(function () { return browser.close(); }, function (err) {
    check('the run finished', false, err && (err.stack || err.message));
    return browser ? browser.close() : null;
  }).then(function () { server.close(); finish(); });
});
