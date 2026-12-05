/* The site editor's pages, made by hand: add, rename and remove a page of a site (editor-pages.js).

   A site is one document holding every page (templates/_shared/rv-pages.js has the contract: the page list in
   <meta name="rv-pages">, data-rv-page on a section, data-rv-page-link on a link). This file is the part of the
   editor that changes that list and what follows from it — the sections of a page, the top bar's link to it — as
   plain functions of a page list or of a document, so they run in a test with nothing of the editor
   (functions/lib/editor-pages.test.js, and in a real Chrome: editor-pages-browser.test.js). The editor's own part —
   the menu beside the page switcher, the dialogs, the undo step — is in editor-template-ui.js ("pages by hand").

   window.RevampEditorPages (module.exports under node) =
     CAP                              how many pages a site may have besides its home page (8)
     cleanName(name)                  a page's name as kept: one line, at most 60 characters
     slugFor(name, taken)             the page's address made from its name, unlike every slug in taken
     add(pages, name)                 -> { pages, page } | { error }       (pages: [{ slug, title, description? }])
     rename(pages, slug, name, opts)  -> { pages, page, was } | { error }  opts.reslug: the address follows the name
     remove(pages, slug)              -> { pages, page } | { error }
     changes(before, after)           -> ['Page added: Travel and stay', 'Page renamed: A to B', 'Page removed: X',
                                          'Pages put in a new order'] — the words the approver and Undo read
     removeWords(title, sections)     what the one confirm says before a page goes
     starterHtml(title, opts)         the inner markup of a new page's first section: its heading and a text block
                                      (opts.back: and a link back to the home page, on a site whose top bar has none)
     On the editor's canvas (editor-canvas.js; the caller records the undo step and shows the page):
     addTo(canvas, name, opts)        -> { page, pages, linked, section } | { error }   opts.siteCss: as createGenericSection
     renameOn(canvas, slug, name, opts)  -> { page, pages, was } | { error }            opts.reslug: as rename
     removeFrom(canvas, slug)         -> { page, pages, sections, linksLeft } | { error }
     state(doc) / setState(doc, json) the page list of a document as one string (the canvas keeps it with a snapshot)
     writeList(doc, pages)            the list written into <head> (no pages: the meta is taken away)
     sectionsOf(doc, slug)            the section roots of one page
     markChrome(doc)                  a site getting its first page: a top bar or footer rv-pages.js would not know
                                      by itself is marked "on every page"; -> how many were marked
     navRoot(doc)                     the top bar
     addNavLink(doc, page)            the top bar's link to a page, after the ones it has; false when the bar has no
                                      link to model it on
     nameNavLinks(doc, slug, was, name)  the link text follows a rename
     removeNavLinks(doc, slug)        the top bar's links to a page go with it; -> how many
     linksTo(doc, slug)               every other link to a page (they are the site check's to report)
     reslug(doc, from, to)            a page's sections and links moved to its new address
   Browser code: ES5 only. */
(function (root, factory) {
  var RP = typeof module === 'object' && module.exports ? require('./templates/_shared/rv-pages.js') : root.RevampPages;
  var api = factory(RP);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RevampEditorPages = api;
})(typeof self !== 'undefined' ? self : this, function (RP) {
  'use strict';

  var CAP = 8;
  var NAME_MAX = 60;

  function squash(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function cleanName(name) { return squash(name).slice(0, NAME_MAX).trim(); }
  function list(pages) { return RP.cleanPages(pages || []); }
  function find(pages, slug) { for (var i = 0; i < pages.length; i++) if (pages[i].slug === slug) return pages[i]; return null; }
  function sameName(a, b) { return squash(a).toLowerCase() === squash(b).toLowerCase(); }

  /* "Travel & Stay — Café" -> "travel-stay-cafe"; a name with no letter or figure of its own -> "page" */
  function slugFor(name, taken) {
    var s = squash(name);
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* an old browser: as typed */ }
    s = s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34).replace(/-+$/, '');
    if (!s) s = 'page';
    if (s === RP.HOME) s = 'home-page';
    var have = {};
    (taken || []).forEach(function (t) { have[String(t && t.slug != null ? t.slug : t)] = 1; });
    var out = s, n = 2;
    while (have[out]) out = s + '-' + (n++);
    return out;
  }

  function add(pages, name) {
    pages = list(pages);
    var title = cleanName(name);
    if (!title) return { error: 'Give the page a name.' };
    if (pages.length >= CAP) return { error: 'This site already has ' + CAP + ' pages besides Home, which is the most a site can have. Remove one to add another.' };
    if (sameName(title, 'Home') || pages.some(function (p) { return sameName(p.title, title); })) return { error: 'This site already has a page called “' + title + '”. Give this one another name.' };
    var page = { slug: slugFor(title, pages), title: title };
    return { pages: pages.concat([page]), page: page };
  }

  function rename(pages, slug, name, opts) {
    pages = list(pages);
    var page = find(pages, slug), title = cleanName(name);
    if (!page) return { error: 'That page is no longer on the site.' };
    if (!title) return { error: 'Give the page a name.' };
    if (sameName(title, 'Home') || pages.some(function (p) { return p !== page && sameName(p.title, title); })) return { error: 'This site already has a page called “' + title + '”. Give this one another name.' };
    var was = { slug: page.slug, title: page.title };
    var next = { slug: page.slug, title: title };
    if (page.description) next.description = page.description;
    if (opts && opts.reslug) next.slug = slugFor(title, pages.filter(function (p) { return p !== page; }));
    return { pages: pages.map(function (p) { return p === page ? next : p; }), page: next, was: was };
  }

  function remove(pages, slug) {
    pages = list(pages);
    if (!slug || slug === RP.HOME) return { error: 'The home page cannot be removed: it is where the site opens.' };
    var page = find(pages, slug);
    if (!page) return { error: 'That page is no longer on the site.' };
    return { pages: pages.filter(function (p) { return p !== page; }), page: page };
  }

  /* What changed between two page lists, a line each. A page whose address moved with its name (one never
     published) is found by its place: one gone and one new, and nothing else. */
  function changes(before, after) {
    var a = list(before), b = list(after), out = [];
    var gone = a.filter(function (p) { return !find(b, p.slug); }), come = b.filter(function (p) { return !find(a, p.slug); });
    if (gone.length === 1 && come.length === 1 && a.indexOf(gone[0]) === b.indexOf(come[0]) && a.length === b.length) {
      out.push('Page renamed: ' + gone[0].title + ' to ' + come[0].title);
      gone = []; come = [];
    }
    come.forEach(function (p) { out.push('Page added: ' + p.title); });
    b.forEach(function (p) { var old = find(a, p.slug); if (old && old.title !== p.title) out.push('Page renamed: ' + old.title + ' to ' + p.title); });
    gone.forEach(function (p) { out.push('Page removed: ' + p.title); });
    var keptA = a.filter(function (p) { return find(b, p.slug); }).map(function (p) { return p.slug; }).join('|');
    var keptB = b.filter(function (p) { return find(a, p.slug); }).map(function (p) { return p.slug; }).join('|');
    if (keptA !== keptB) out.push('Pages put in a new order');
    return out;
  }

  function removeWords(title, sections) {
    var n = +sections || 0;
    return 'The page “' + title + '” and its ' + (n === 1 ? '1 section are' : n + ' sections are') + ' removed. Undo brings them back.';
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function starterHtml(title, opts) {
    return '<h2 data-editable="text">' + esc(cleanName(title)) + '</h2>' +
      '<p data-editable="text">Write what visitors need to know here.</p>' +
      /* a site whose top bar could not be given the link: the page is not a dead end */
      (opts && opts.back ? '<a class="rv-block-button" data-editable="button" data-rv-page-link="home" href="#">Back to the home page</a>' : '');
  }

  /* ---------- the document ---------- */
  function state(doc) {
    var pages = RP.readPages(doc);
    return pages.length ? JSON.stringify(pages) : '';
  }
  function writeList(doc, pages) {
    pages = list(pages);
    var meta = doc.querySelector('meta[name="rv-pages"]');
    /* the other form the contract allows: a hand-made list is kept in the meta, one place only */
    var script = doc.querySelector('script#rv-pages');
    if (script && script.parentNode) script.parentNode.removeChild(script);
    if (!pages.length) { if (meta && meta.parentNode) meta.parentNode.removeChild(meta); return; }
    if (!meta) {
      meta = doc.createElement('meta');
      meta.setAttribute('name', 'rv-pages');
      (doc.head || doc.documentElement).appendChild(meta);
    }
    meta.setAttribute('content', JSON.stringify(pages));
  }
  function setState(doc, json) {
    if (state(doc) === (json || '')) return false;
    writeList(doc, json ? RP.parsePages(json) : []);
    return true;
  }

  function each(nodes, fn) { Array.prototype.forEach.call(nodes, fn); }
  function topSections(doc) {
    return Array.prototype.filter.call(doc.querySelectorAll('[data-rv-section]'), function (s) {
      return !(s.parentElement && s.parentElement.closest('[data-rv-section]'));
    });
  }
  function sectionsOf(doc, slug) {
    return topSections(doc).filter(function (s) { return RP.pageOfElement(s) === slug; });
  }

  var BAR_NAME = /(^|[^a-z])(nav|navbar|navigation|header|menu|top-?bar)([^a-z]|$)/i, FOOT_NAME = /foot/i;
  function sectionWords(sec) { return [sec.getAttribute('data-rv-section'), sec.id, sec.getAttribute('data-sec-name')].join(' '); }
  function markChrome(doc) {
    var secs = topSections(doc), n = 0;
    if (!secs.length) return 0;
    var first = secs[0], last = secs[secs.length - 1];
    if (RP.pageOfElement(first) !== '*' && (BAR_NAME.test(sectionWords(first)) || first.querySelector('nav'))) { first.setAttribute('data-rv-page', '*'); n++; }
    if (last !== first && RP.pageOfElement(last) !== '*' && (FOOT_NAME.test(sectionWords(last)) || last.querySelector('footer'))) { last.setAttribute('data-rv-page', '*'); n++; }
    return n;
  }

  function navRoot(doc) {
    var et = doc.querySelector('[data-rv-etnav]');
    if (et) return et;
    var secs = topSections(doc).filter(function (s) { return RP.pageOfElement(s) === '*'; });
    for (var i = 0; i < secs.length; i++) {
      if (FOOT_NAME.test(sectionWords(secs[i])) || secs[i].tagName === 'FOOTER' || secs[i].hasAttribute('data-rv-et-footer')) continue;
      return secs[i];
    }
    return null;
  }
  function q(s) { return '"' + String(s).replace(/["\\]/g, '\\$&') + '"'; }
  function pageLinksIn(el, slug) { return el ? Array.prototype.slice.call(el.querySelectorAll('[data-rv-page-link=' + q(slug) + ']')) : []; }
  /* the whole of a link's place in a list: its <li> when it is alone in one */
  function itemOf(a) {
    var li = a.parentElement;
    return li && li.tagName === 'LI' && li.children.length === 1 ? li : a;
  }
  function buttonLike(a) {
    return a.hasAttribute('data-register-cta') || a.hasAttribute('data-rv-form') || a.hasAttribute('data-rv-award-cta') ||
      /(^|[\s_-])(btn|button|cta|logo|brand|name)([\s_-]|$)/i.test(a.getAttribute('class') || '') || !!a.querySelector('img, svg, picture');
  }

  function addNavLink(doc, page) {
    var bar = navRoot(doc);
    if (!bar || !page) return false;
    if (pageLinksIn(bar, page.slug).length) return true;
    /* ETB2B's bar: the page's tab, exactly as the server builds it (functions/lib/et-nav.js build) */
    if (bar.hasAttribute('data-rv-etnav') || bar.querySelector('.rv-etnav-bar')) {
      var tabs = bar.querySelector('.rv-etnav-tabs');
      if (!tabs) {
        tabs = doc.createElement('ul');
        tabs.className = 'rv-etnav-tabs';
        var ev = bar.querySelector('.rv-etnav-event'), links = bar.querySelector('.rv-etnav-links'), row = bar.querySelector('.rv-etnav-bar') || bar;
        if (ev && ev.parentNode) ev.parentNode.insertBefore(tabs, ev.nextSibling);
        else if (links && links.parentNode) links.parentNode.insertBefore(tabs, links);
        else row.appendChild(tabs);
      }
      var li = doc.createElement('li'), a = doc.createElement('a');
      a.className = 'rv-etnav-tab';
      a.setAttribute('data-rv-page-link', page.slug);
      a.setAttribute('href', page.slug);
      a.textContent = page.title;
      li.appendChild(a);
      tabs.appendChild(li);
      return true;
    }
    /* another design's bar: a copy of its last link to a page, else of its last link to a section */
    var model = null;
    each(bar.querySelectorAll('a[data-rv-page-link]'), function (x) { if (!buttonLike(x)) model = x; });
    if (!model) each(bar.querySelectorAll('a[href^="#"]'), function (x) { if (!buttonLike(x) && squash(x.textContent)) model = x; });
    if (!model) return false;
    var item = itemOf(model), copy = item.cloneNode(true);
    var link = copy.tagName === 'A' ? copy : copy.querySelector('a');
    [copy, link].forEach(function (n) {
      n.removeAttribute('id');
      n.removeAttribute('data-rv-key');
      ['active', 'is-active', 'current', 'is-current', 'ed-selected'].forEach(function (c) { n.classList.remove(c); });
      if (!n.getAttribute('class')) n.removeAttribute('class');
    });
    link.removeAttribute('aria-current');
    link.removeAttribute('target');
    link.removeAttribute('data-text-original');
    link.setAttribute('data-rv-page-link', page.slug);
    link.setAttribute('href', page.slug);
    link.textContent = page.title;
    /* after the last of the links it stands with */
    var after = item;
    while (after.nextElementSibling && after.nextElementSibling.tagName === item.tagName && !(after.nextElementSibling.tagName === 'A' && buttonLike(after.nextElementSibling))) after = after.nextElementSibling;
    after.parentNode.insertBefore(copy, after.nextSibling);
    return true;
  }

  function nameNavLinks(doc, slug, was, name) {
    var bar = navRoot(doc), n = 0;
    each(doc.querySelectorAll('[data-rv-page-link=' + q(slug) + ']'), function (a) {
      /* the top bar's link always; another link only while it still says the page's old name */
      if (!(bar && bar.contains(a)) && !sameName(a.textContent, was)) return;
      if (a.children.length) return;                  // a button with a picture or an icon in it: its own words
      a.textContent = name;
      n++;
    });
    return n;
  }

  function removeNavLinks(doc, slug) {
    var bar = navRoot(doc), n = 0;
    pageLinksIn(bar, slug).forEach(function (a) {
      var item = itemOf(a), holder = item.parentNode;
      holder.removeChild(item);
      n++;
      if (holder.classList && holder.classList.contains('rv-etnav-tabs') && !holder.children.length && holder.parentNode) holder.parentNode.removeChild(holder);
    });
    return n;
  }

  function linksTo(doc, slug) {
    var bar = navRoot(doc);
    return Array.prototype.filter.call(doc.querySelectorAll('[data-rv-page-link=' + q(slug) + ']'), function (a) { return !(bar && bar.contains(a)); });
  }

  function reslug(doc, from, to) {
    if (from === to) return;
    each(doc.querySelectorAll('[data-rv-page=' + q(from) + ']'), function (s) { s.setAttribute('data-rv-page', to); });
    each(doc.querySelectorAll('[data-rv-page-link=' + q(from) + ']'), function (a) {
      a.setAttribute('data-rv-page-link', to);
      if (a.tagName === 'A') a.setAttribute('href', to);
    });
  }

  /* ---------- on the editor's canvas ---------- */
  function addTo(canvas, name, opts) {
    var doc = canvas.doc, had = RP.readPages(doc), made = add(had, name);
    if (made.error) return made;
    var page = made.page;
    /* the site's first page: a top bar or footer the pages' rule would not know by itself stays on every page */
    if (!had.length) markChrome(doc);
    writeList(doc, made.pages);
    var linked = addNavLink(doc, page), bar = navRoot(doc);
    if (linked && bar && canvas.retag) canvas.retag(bar.closest('[data-rv-section]') || bar);
    if (!linked && canvas.ensureBlockStyle) canvas.ensureBlockStyle();
    /* never blank: one section with the page's name and a text block, after the site's last section of a page
       (so above the footer) */
    var el = canvas.createGenericSection(page.title, starterHtml(page.title, { back: !linked }), opts && opts.siteCss);
    var words = el.querySelector('p[data-editable]');
    if (words) words.setAttribute('data-rv-placeholder', words.textContent);      // a sample until it is written
    var after = null;
    canvas.sections().forEach(function (sec) { if (RP.pageOfElement(sec) !== '*') after = sec; });
    canvas.insertSection(el, after);
    el.setAttribute('data-rv-page', page.slug);
    return { page: page, pages: made.pages, linked: linked, section: el };
  }

  function renameOn(canvas, slug, name, opts) {
    var doc = canvas.doc, done = rename(RP.readPages(doc), slug, name, opts);
    if (done.error) return done;
    writeList(doc, done.pages);
    if (done.page.slug !== slug) reslug(doc, slug, done.page.slug);
    nameNavLinks(doc, done.page.slug, done.was.title, done.page.title);
    return done;
  }

  function removeFrom(canvas, slug) {
    var doc = canvas.doc, done = remove(RP.readPages(doc), slug);
    if (done.error) return done;
    var secs = sectionsOf(doc, slug);
    secs.forEach(function (sec) { canvas.removeSection(sec); });
    removeNavLinks(doc, slug);
    writeList(doc, done.pages);
    return { page: done.page, pages: done.pages, sections: secs.length, linksLeft: linksTo(doc, slug).length };
  }

  return {
    addTo: addTo, renameOn: renameOn, removeFrom: removeFrom,
    CAP: CAP, cleanName: cleanName, slugFor: slugFor, add: add, rename: rename, remove: remove, changes: changes,
    removeWords: removeWords, starterHtml: starterHtml, state: state, setState: setState, writeList: writeList,
    sectionsOf: sectionsOf, markChrome: markChrome, navRoot: navRoot, addNavLink: addNavLink, nameNavLinks: nameNavLinks,
    removeNavLinks: removeNavLinks, linksTo: linksTo, reslug: reslug
  };
});
