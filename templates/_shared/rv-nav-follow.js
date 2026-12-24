/* The top bar follows the sections (19 Dec 2026). The bar of an AI-designed site is built with a link to every
   section (functions/lib/et-nav.js linksOf); once the site is open in the editor, a section added, deleted or
   renamed left the bar as it was saved: a new section had no link, a renamed one kept its old words, a deleted
   one kept a link to nothing (the live page hides that one, et-runtime.js navPlan, but the saved bar still held it).
   Now, as each change is recorded, the bar's links follow:
     - a section deleted: its link leaves the bar (a link to one of the site's pages, to another site or to a form
       is never a section's and stays)
     - a section added on the home page: a link, unless the bar has one to it already or sections of its kind have
       none (the top bar, the banner, the footer, an award's band of category names, a closing call to act, a strip of
       figures: et-nav.js linksOf); the live bar puts the links that do not fit under "More", as it does for the ones
       the site was built with
     - a section renamed, or its heading changed: a link still reading the old words reads the new ones; a link
       the owner renamed by hand (it reads anything else) keeps its words
   Used by the site editor (editor-template-ui.js followSectionsInBar) and by the server (functions/lib/
   section-order.js syncNavLinks, the same rule on a page's HTML).

     readSections(html)            -> [{ key, anchor, name, heading, page }] the top-level sections of a page (or a
                                      snapshot's nodes, joined), in order
     sectionInfo(attrs, heading)   -> one such entry: attrs { 'data-rv-section', 'data-rv-key', id, 'data-sec-name',
                                      'data-rv-page' }, heading: its first heading's text
     plan(before, after, links)    -> { drop: [link index], rename: [{ i, text }], add: [{ anchor, label, before }] }
                                      links: the bar's links [{ href, text, form }] in order; add.before: the index
                                      of the link the new one goes in front of, -1 at the end of the section links
     labelOf(section)              -> the words of a section's link (et-nav.js labelOf, without the portal's name)
     NO_LINK, NOT_A_PLACE          -> the ids of the sections the bar never links; of those that are no place to go to */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RevampNavFollow = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* The sections the bar never links (functions/lib/et-nav.js linksOf reads this rule from here): the top bar, the
     banner, the footer, an award's band of category names — and two that are no places to go to (NOT_A_PLACE): a
     closing call to act, the main buttons over the key visual at the end of the page ("Closing cta" stood in the bar,
     the tester's report of 24 Dec 2026), and a strip of figures (by-the-numbers). et-runtime.js navPlan has a copy of
     NOT_A_PLACE (it runs on live pages without this file; nav-not-a-place.test.js keeps the two the same). */
  var NOT_A_PLACE = /(?:^|-)(?:closing|take-your-seat|call-to-action|cta)(?:-|$)|(?:^|-)(?:numbers|stats|statistics)(?:-|$)|^(?:in-)?figures$|^at-a-glance$/;
  var NO_LINK = new RegExp('^(?:nav|hero|footer|award-band)$|' + NOT_A_PLACE.source);
  var ANCHOR = /^[A-Za-z][\w-]*$/;

  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function decode(s) {
    return String(s || '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, function (all, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&');
  }
  function attrOf(tag, name) {
    var m = new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(tag);
    return m ? decode(m[2] != null ? m[2] : m[3]) : null;
  }

  function sectionInfo(attrs, heading) {
    attrs = attrs || {};
    var id = clean(attrs['data-rv-section']);
    return {
      key: clean(attrs['data-rv-key']) || id,
      anchor: clean(attrs.id) || id,
      name: clean(attrs['data-sec-name']),
      heading: clean(heading).slice(0, 120),
      page: attrs['data-rv-page'] == null ? '' : clean(attrs['data-rv-page']),
      id: id
    };
  }

  /* the top-level sections: an element carrying data-rv-section that no other one holds. Read by its tags, so a
     page's HTML and the editor's snapshot (its nodes joined) are read the same way. */
  function readSections(html) {
    html = String(html || '');
    var out = [], re = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g, m, stack = [], open = null;
    var VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
    while ((m = re.exec(html))) {
      var closing = m[1] === '/', name = m[2].toLowerCase(), tag = m[0];
      if (name === 'script' || name === 'style' || name === 'template') {
        if (!closing) { var end = html.indexOf('</' + name, re.lastIndex); if (end !== -1) re.lastIndex = end; }
        continue;
      }
      if (closing) {
        while (stack.length && stack[stack.length - 1] !== name) stack.pop();
        if (stack.length) stack.pop();
        if (open && stack.length < open.depth) {
          var inner = html.slice(open.from, m.index);
          var h = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/i.exec(inner);
          out.push(sectionInfo(open.attrs, h ? decode(h[2].replace(/<[^>]+>/g, ' ')) : ''));
          open = null;
        }
        continue;
      }
      if (VOID.test(name) || /\/\s*>$/.test(tag)) continue;
      stack.push(name);
      if (!open && attrOf(tag, 'data-rv-section') != null) {
        var attrs = {};
        ['data-rv-section', 'data-rv-key', 'id', 'data-sec-name', 'data-rv-page'].forEach(function (a) { var v = attrOf(tag, a); if (v != null) attrs[a] = v; });
        open = { depth: stack.length, from: re.lastIndex, attrs: attrs };
      }
    }
    return out;
  }

  function labelOf(s) {
    var name = clean(s && (s.name || s.heading)) || String((s && s.id) || '').replace(/-/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
    var m = /^previous edition\s+(.+)$/i.exec(name);
    if (m) name = 'Past ' + m[1];
    return name.slice(0, 40);
  }
  function words(s) { return clean(s).toLowerCase(); }
  function hrefAnchor(href) { var m = /^#([^#]+)$/.exec(String(href || '')); return m ? m[1] : null; }
  /* a section a visitor can be sent to from the home page's bar */
  function linkable(s) { return !!s && ANCHOR.test(s.anchor) && !NO_LINK.test(s.id || s.anchor) && (s.page === '' || s.page === 'home'); }

  function plan(before, after, links) {
    before = before || []; after = after || []; links = links || [];
    var out = { drop: [], rename: [], add: [] };
    var was = {}, now = {}, anchorsNow = {};
    before.forEach(function (s) { if (s.key && !was[s.key]) was[s.key] = s; });
    after.forEach(function (s) { if (s.key && !now[s.key]) now[s.key] = s; anchorsNow[s.anchor] = true; });
    var linkAt = {};
    links.forEach(function (l, i) { var a = hrefAnchor(l.href); if (a && !l.form && !(a in linkAt)) linkAt[a] = i; });

    /* deleted: the link to it goes, when nothing on the page is still called by its address */
    before.forEach(function (s) {
      if (now[s.key] || anchorsNow[s.anchor] || !(s.anchor in linkAt)) return;
      links.forEach(function (l, i) { if (!l.form && hrefAnchor(l.href) === s.anchor && out.drop.indexOf(i) === -1) out.drop.push(i); });
    });
    /* renamed: a link still reading the section's old words takes the new ones */
    after.forEach(function (s) {
      var old = was[s.key];
      if (!old || !(s.anchor in linkAt)) return;
      var nameChanged = old.name !== s.name && s.name, headingChanged = old.heading !== s.heading && s.heading;
      if (!nameChanged && !headingChanged) return;
      links.forEach(function (l, i) {
        if (l.form || hrefAnchor(l.href) !== s.anchor) return;
        var text = words(l.text), to = '';
        if (nameChanged && text && (text === words(old.name) || text === words(labelOf(old)))) to = labelOf({ name: s.name, id: s.id });
        else if (headingChanged && text && (text === words(old.heading) || text === words(old.heading.slice(0, 40)))) to = labelOf({ name: s.heading, id: s.id });
        if (to && to !== clean(l.text)) out.rename.push({ i: i, text: to });
      });
    });
    /* added: a link, in the order of the page, in front of the link of the first section below it that has one */
    /* only into a bar that links to sections; a copy of a section, whose words a link has already, gets none */
    var texts = links.map(function (l) { return words(l.text); });
    if (links.some(function (l) { return hrefAnchor(l.href) && !l.form; })) {
      after.forEach(function (s, at) {
        if (was[s.key] || !linkable(s) || s.anchor in linkAt) return;
        if (out.add.some(function (a) { return a.anchor === s.anchor; }) || texts.indexOf(words(labelOf(s))) !== -1) return;
        var front = -1;
        for (var j = at + 1; j < after.length && front === -1; j++) if (after[j].anchor in linkAt) front = linkAt[after[j].anchor];
        out.add.push({ anchor: s.anchor, label: labelOf(s), before: front });
      });
    }
    return out;
  }

  return { readSections: readSections, sectionInfo: sectionInfo, plan: plan, labelOf: labelOf, NO_LINK: NO_LINK, NOT_A_PLACE: NOT_A_PLACE };
});
