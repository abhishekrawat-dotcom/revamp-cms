/* The sections the event's records bring with them: ONE copy of their markup, their CSS, their names and headings,
   and of where on the page each one goes. Shared by the site editor (editor-template-ui.js: ensureAutoSections as a
   page opens, Add section) and the server (functions/lib/site-records.js addSections, wherever Content is put on the
   saved site or a page is saved), so a section looks the same whoever added it and the two can never drift apart.

   WHY (a tester's report, 24 Dec 2026). Sessions and sponsors typed in Content reached the site only once somebody
   opened the site editor and pressed Save: the editor was the only one that added a section for a kind of record
   the page had no place for, and the event console told people to go and do that. None of the four IP Event
   templates (tech500, retail-leadership-summit, cx-leaders-forum "Warm retreat", making-ai-work) has an agenda of
   its own, so an event on one of them showed no sessions at all until then. Now the server adds the section itself.

     KINDS                 the kinds whose records bring a section, in the order they are added (testimonials,
                           "What people say", is added by hand only: Add section)
     SECTIONS[kind]        { name: as the editor lists it, title: its heading, resource: the console resource
                           (GET /api/event/<resource>) its records are read from, item: the one model item of its list
                           (the data-rv-repeat-template convention every AI-designed list uses, so the server and the
                           editor draw it), css: its own rules, before they are tied to the section }
     MAP_FROM[kind], kindOfMap(from)   the names a real template's content.map gives a kind's section ("agenda")
     MARKS, kindOfMark(name, value)    the marks an element carries for the records it shows (data-rv-auto,
                           data-rv-repeat-template, data-rv-item, data-rv-bound, data-rv-list: rv-data.js) -> the kind
                           the mark is for, '' for none of these kinds: a page with such a mark shows the kind already
     titleOf(kind, lang)   the heading a visitor reads, in the site's main language ('hi' …; anything else: English)
     builtIn(text, lang)   one of these headings (in any language here) in `lang`, '' when it is not one of them: what a
                           language's page shows for it while its dictionary has no words of its own for it
                           (functions/lib/site-lang.js apply)
     lookOf(template)      a real template's template.json -> its look, so the section looks like the template's own:
                           { font: the variable its headings read (design.headingFontVar), section: the class its
                           sections carry, wrap: the class of their inner box, head: the class their heading sits in
                           (design.recordSection: { section, wrap, head })}. An AI-designed site has no such file: its
                           tokens (--rv-bg, --rv-text, --rv-surface, --theme-color, --heading-font-family …) are what
                           the CSS reads anyway.
     css(kind, look)       its CSS, every rule tied to the section ([data-rv-auto="<kind>"] …), so its class names
                           mean nothing anywhere else on the page
     inner(kind, o)        what goes inside the section: its heading, its list with the model item, its CSS
                           o: { lang, look }
     rootAttrs(kind, o)    the section's own attributes, in order: [[name, value]] — o: { id: false when the page has an
                           element with that id already, page: the site page it is on ('' for the home page) }
     sectionHtml(kind, o)  the whole section as a saved page has it (the browser's own way of writing it), o: as
                           inner's and rootAttrs', and key: its data-rv-key
     placeFor(kind, secs)  where it goes — secs: the page's sections in order, [{ type (data-rv-section), kinds (the
                           kinds of record it shows, and a real template's content.map names for it), page
                           (data-rv-page), end (the template keeps it at the bottom: layout.pinEnd), footer }]
                           -> { before: the index of the section it goes in front of, -1 for after the last one, page }
                           A section goes before the ones that close the page: the closing call to act, the FAQs, the
                           contacts and the footer (FAQs before contacts, contacts before the footer), on the home
                           page, which is where an award site keeps its partners, its FAQs and its contacts.

   A plain script, ES5, no dependencies: window.RevampAutoSections in a browser, module.exports in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RevampAutoSections = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KINDS = ['speakers', 'sessions', 'partners', 'glimpses', 'faq', 'contact'];
  var SECTIONS = {
    speakers: { name: 'Speakers', title: 'Speakers', resource: 'speakers',
      item: '<article class="rva-card" data-rv-repeat-template="speakers"><img class="rva-photo" data-rv-field="photo" alt=""><h3 class="rva-name" data-rv-field="n">Speaker name</h3><p class="rva-line" data-rv-field="r">Designation</p><p class="rva-line rva-strong" data-rv-field="c">Company</p></article>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:28px}.rva-card{text-align:center}.rva-photo{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:14px;background:var(--rv-surface,#eef0f3);display:block;margin:0 0 14px}.rva-name{font-size:20px;line-height:1.25;margin:0 0 4px}.rva-line{font-size:15px;line-height:1.45;margin:0;opacity:.8}.rva-strong{font-weight:600;opacity:1}' },
    sessions: { name: 'Agenda', title: 'Agenda', resource: 'sessions',
      item: '<article class="rva-row" data-rv-repeat-template="sessions"><div class="rva-time" data-rv-field="time">Time</div><div class="rva-what"><h3 class="rva-name" data-rv-field="title">Session title</h3><p class="rva-line" data-rv-field="desc">What this session covers.</p><p class="rva-line rva-strong" data-rv-field="speakers">Speakers</p><p class="rva-line" data-rv-field="room">Room</p></div></article>',
      css: '.rva-list{display:flex;flex-direction:column}.rva-row{display:grid;grid-template-columns:190px 1fr;gap:24px;padding:22px 0;border-top:1px solid rgba(128,128,128,.3)}.rva-row:last-child{border-bottom:1px solid rgba(128,128,128,.3)}.rva-time{font-size:16px;font-weight:700;letter-spacing:.04em;color:var(--theme-color,#186bf9)}.rva-name{font-size:21px;line-height:1.25;margin:0 0 6px}.rva-line{font-size:16px;line-height:1.55;margin:0 0 4px;opacity:.82}.rva-strong{font-weight:600;opacity:1}@media (max-width:720px){.rva-row{grid-template-columns:1fr;gap:6px}}' },
    /* a sponsor with no logo shows its name alone: the empty picture takes no room (it used to keep its 76px) */
    partners: { name: 'Partners', title: 'Our Partners', resource: 'partners',
      item: '<div class="rva-logo" data-rv-repeat-template="partners"><a class="rva-logo-link" data-rv-field="url"><img data-rv-field="logo" alt=""><span class="rva-line" data-rv-field="name">Partner name</span></a></div>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:22px}.rva-logo{background:#fff;border:1px solid rgba(128,128,128,.28);border-radius:12px;padding:22px 18px}.rva-logo-link{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;height:100%;text-decoration:none;color:#16181d}.rva-logo img{width:100%;height:76px;object-fit:contain}.rva-logo img:not([src]),.rva-logo img[src=""]{display:none}.rva-line{font-size:14px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin:0;text-align:center}' },
    glimpses: { name: 'Gallery', title: 'Glimpses', resource: 'gallery',
      item: '<figure class="rva-shot" data-rv-repeat-template="glimpses"><img data-rv-field="imageUrl" alt=""><figcaption class="rva-line" data-rv-field="caption">Caption</figcaption></figure>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:18px}.rva-shot{margin:0}.rva-shot img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;display:block;background:var(--rv-surface,#eef0f3)}.rva-line{font-size:14px;line-height:1.45;margin:8px 0 0;opacity:.8}' },
    faq: { name: 'FAQs', title: 'Frequently Asked Questions', resource: 'faqs',
      item: '<div class="rva-qa" data-rv-repeat-template="faq"><h3 class="rva-name" data-rv-field="t">Question goes here</h3><p class="rva-line" data-rv-field="d">Answer goes here.</p></div>',
      css: '.rva-list{display:flex;flex-direction:column;max-width:860px}.rva-qa{padding:22px 0;border-top:1px solid rgba(128,128,128,.3)}.rva-qa:last-child{border-bottom:1px solid rgba(128,128,128,.3)}.rva-name{font-size:20px;line-height:1.3;margin:0 0 8px}.rva-line{font-size:17px;line-height:1.65;margin:0;opacity:.85}' },
    contact: { name: 'Contact', title: 'Contact Us', resource: 'contacts',
      item: '<div class="rva-contact" data-rv-repeat-template="contact"><p class="rva-label" data-rv-field="label">For queries</p><h3 class="rva-name" data-rv-field="name">Contact name</h3><p class="rva-line" data-rv-field="email">name@example.com</p><p class="rva-line" data-rv-field="phone">+00 00000 00000</p></div>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:22px}.rva-contact{background:var(--rv-surface,#f5f6f8);border-radius:12px;padding:24px}.rva-label{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--theme-color,#186bf9);margin:0 0 8px}.rva-name{font-size:20px;line-height:1.25;margin:0 0 8px}.rva-line{font-size:16px;line-height:1.5;margin:0}' },
    /* "What people say" (the owner, 5 Dec 2026): the event's testimonials (Content › Testimonials — the one list search
       engines are given too), as cards, one to three across. Not in KINDS: it is added by hand, once, from Add section
       (editor-template-ui.js insertSection, spec.records), never by the records themselves. Each card is a figure: the
       words in a blockquote, who said them in its caption (photo, name, role, company — what the record does not have
       is left out). */
    testimonials: { name: 'What people say', title: 'What people say', resource: 'testimonials',
      item: '<figure class="rva-say" data-rv-repeat-template="testimonials"><blockquote class="rva-quote"><p data-rv-field="text">What they said about the event, in their own words.</p></blockquote>' +
        '<figcaption class="rva-who"><img class="rva-face" data-rv-field="photo" alt=""><span class="rva-by"><span class="rva-name" data-rv-field="name">Name</span>' +
        '<span class="rva-line" data-rv-field="role">Role</span><span class="rva-line rva-strong" data-rv-field="company">Company</span></span></figcaption></figure>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),420px));justify-content:center;gap:24px;align-items:stretch}' +
        '.rva-say{margin:0;display:flex;flex-direction:column;justify-content:space-between;gap:22px;padding:28px;border-radius:var(--rv-radius,14px);background:var(--rv-surface,#f5f6f8);border-top:3px solid var(--theme-color,#186bf9);box-sizing:border-box;min-width:0}' +
        '.rva-quote{margin:0;padding:0;border:0;background:none;font-size:18px;line-height:1.6;font-style:normal;quotes:"\\201C" "\\201D";overflow-wrap:anywhere}' +
        '.rva-quote p{margin:0}.rva-quote p::before{content:open-quote}.rva-quote p::after{content:close-quote}' +
        '.rva-who{display:flex;align-items:center;gap:12px;min-width:0}.rva-face{width:48px;height:48px;border-radius:50%;object-fit:cover;flex:0 0 auto}.rva-face:not([src]){display:none}' +
        '.rva-by{display:flex;flex-direction:column;min-width:0}.rva-name{font-size:16px;line-height:1.3;font-weight:700}.rva-line{font-size:14px;line-height:1.45;opacity:.8}.rva-strong{font-weight:600;opacity:1}' +
        '@media (max-width:720px){.rva-say{padding:22px}.rva-quote{font-size:17px}}' }
  };

  /* a real template's content.map names a kind's section by these (its "from"): a page with that section shows the
     kind, and needs no section added for it */
  var MAP_FROM = { speakers: ['speakers'], sessions: ['agenda', 'sessions'], partners: ['partners'], glimpses: ['glimpses'], faq: ['faq'], contact: ['contact'] };
  function kindOfMap(from) {
    for (var k in MAP_FROM) if (own(MAP_FROM, k) && MAP_FROM[k].indexOf(String(from)) !== -1) return k;
    return '';
  }

  /* the kind of record a mark is for: a model or drawn item, a section bound to the kind, the list holding them
     ("speakers", "faq:2", a content.map name such as "agenda"); '' for any other (a list of the event's own,
     "list:teams"; a content.map rule's selector) */
  var MARKS = ['data-rv-auto', 'data-rv-repeat-template', 'data-rv-item', 'data-rv-bound', 'data-rv-list'];
  function kindOfMark(name, value) {
    if (MARKS.indexOf(name) === -1) return '';
    var v = String(value == null ? '' : value).split(':')[0];
    var k = kindOfMap(v) || v;
    return KINDS.indexOf(k) !== -1 || k === 'testimonials' ? k : '';
  }

  /* ---------- the heading a visitor reads ----------
     In the site's main language. A site with more languages (functions/lib/site-lang.js) shows each language's page
     from its own dictionary; until that has words for a heading added here, builtIn gives the page these. */
  var TITLES = {
    hi: { speakers: 'वक्ता', sessions: 'कार्यसूची', partners: 'हमारे पार्टनर', glimpses: 'झलकियाँ', faq: 'अक्सर पूछे जाने वाले प्रश्न',
      contact: 'संपर्क करें', testimonials: 'लोग क्या कहते हैं' }
  };
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function langCode(lang) { return String(lang == null ? '' : lang).toLowerCase(); }
  function titleOf(kind, lang) {
    var t = TITLES[langCode(lang)];
    if (t && own(t, kind)) return t[kind];
    return own(SECTIONS, kind) ? SECTIONS[kind].title : '';
  }
  function builtIn(text, lang) {
    var want = TITLES[langCode(lang)], s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!s) return '';
    var langs = ['en'].concat(Object.keys(TITLES));
    for (var k in SECTIONS) {
      if (!own(SECTIONS, k)) continue;
      for (var i = 0; i < langs.length; i++) {
        if (titleOf(k, langs[i]) !== s) continue;
        var to = want && own(want, k) ? want[k] : (langCode(lang) === 'en' ? SECTIONS[k].title : '');
        return to && to !== s ? to : '';
      }
    }
    return '';
  }

  /* ---------- the site's own look ---------- */
  var CLASS_RE = /^[A-Za-z_][\w-]{0,60}(?: [A-Za-z_][\w-]{0,60}){0,3}$/;
  var VAR_RE = /^--[A-Za-z0-9_-]{1,60}$/;
  function cls(v) { v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return CLASS_RE.test(v) ? v : ''; }
  function lookOf(template) {
    var d = template && template.design && typeof template.design === 'object' ? template.design : null;
    if (!d) return null;
    var rs = d.recordSection && typeof d.recordSection === 'object' ? d.recordSection : {};
    var look = { font: VAR_RE.test(String(d.headingFontVar || '')) ? String(d.headingFontVar) : '', section: cls(rs.section), wrap: cls(rs.wrap), head: cls(rs.head) };
    return look.font || look.section || look.wrap || look.head ? look : null;
  }

  /* ---------- the section ---------- */
  function scope(kind) { return '[data-rv-auto="' + kind + '"]'; }
  function css(kind, look) {
    var spec = SECTIONS[kind], at = scope(kind), font = 'var(' + ((look && look.font) || '--heading-font-family') + ',inherit)';
    if (!spec) return '';
    /* a template's heading (look.head) keeps the template's own type: only the room under it is the section's */
    var head = look && look.head ? '.rva-head{margin:0 0 36px}.rva-head .rva-title{margin:0}'
      : '.rva-title{font-family:' + font + ';font-size:clamp(28px,3vw,38px);line-height:1.1;margin:0 0 36px}';
    var rules = '.rva-wrap{max-width:1200px;margin:0 auto}' + head + '.rva-name{font-family:' + font + '}' + spec.css;
    /* a template's sections keep their own room between them (look.section: its margin class, its box's sides) */
    var pad = look && look.section ? '0' : 'clamp(56px,8vw,112px) 24px';
    return at + '{padding:' + pad + ';background:var(--rv-bg,transparent);color:var(--rv-text,inherit);font-family:var(--body-font-family,inherit)}' +
      rules.replace(/(^|[{}])\s*([^{}@]+)\{/g, function (all, lead, sel) {
        return lead + sel.split(',').map(function (x) { return at + ' ' + x.trim(); }).join(',') + '{';
      });
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }
  function inner(kind, o) {
    o = o || {};
    var spec = SECTIONS[kind], look = o.look || null;
    if (!spec) return '';
    var title = '<h2 class="rva-title">' + esc(titleOf(kind, o.lang)) + '</h2>';
    if (look && look.head) title = '<div class="rva-head ' + look.head + '">' + title + '</div>';
    return '<div class="rva-wrap' + (look && look.wrap ? ' ' + look.wrap : '') + '">' + title + '<div class="rva-list">' + spec.item + '</div></div>' +
      '<style data-rv-auto-css="">' + css(kind, look) + '</style>';
  }
  function rootAttrs(kind, o) {
    o = o || {};
    var out = [['data-rv-section', 'auto-' + kind], ['data-rv-auto', kind]];
    if (o.look && o.look.section) out.push(['class', o.look.section]);
    if (o.id !== false) out.push(['id', kind]);
    if (o.page && o.page !== 'home') out.push(['data-rv-page', String(o.page)]);
    return out;
  }
  function sectionHtml(kind, o) {
    o = o || {};
    if (!SECTIONS[kind]) return '';
    var attrs = rootAttrs(kind, o).concat([['data-rv-key', o.key || 'auto-' + kind]]);
    return '<section' + attrs.map(function (a) { return ' ' + a[0] + '="' + escAttr(a[1]) + '"'; }).join('') + '>' + inner(kind, o) + '</section>';
  }

  /* ---------- where it goes ---------- */
  var CLOSING_CTA = /(^|-)(closing|cta|register|registration)($|-)/;
  function shows(s, kind) { return !!s && Array.isArray(s.kinds) && s.kinds.indexOf(kind) !== -1; }
  function isFooter(s) { return !!s && (s.footer === true || s.type === 'footer' || s.end === true); }
  function isContact(s) { return shows(s, 'contact') || /(^|-)contact(s)?($|-|_)|^contact/.test(String(s.type || '')); }
  function isFaq(s) { return shows(s, 'faq') || /(^|-|_)faqs?($|-|_)/.test(String(s.type || '')); }
  function isClosingCta(s) { return shows(s, 'closing') || CLOSING_CTA.test(String(s.type || '')); }
  /* the sections a new one of this kind goes in front of */
  function closes(kind, s) {
    if (isFooter(s)) return true;
    if (kind === 'contact') return false;
    if (isContact(s)) return true;
    if (kind === 'faq') return false;
    return isFaq(s) || isClosingCta(s);
  }
  function onHome(s) { var p = String((s && s.page) || ''); return !p || p === 'home' || p === '*'; }
  function placeFor(kind, secs) {
    secs = Array.isArray(secs) ? secs : [];
    for (var i = 0; i < secs.length; i++) {
      if (!onHome(secs[i])) continue;
      if (closes(kind, secs[i])) return { before: i, page: '' };
    }
    return { before: -1, page: '' };
  }

  return { KINDS: KINDS, SECTIONS: SECTIONS, MAP_FROM: MAP_FROM, kindOfMap: kindOfMap, MARKS: MARKS, kindOfMark: kindOfMark, TITLES: TITLES, titleOf: titleOf, builtIn: builtIn, lookOf: lookOf,
    css: css, inner: inner, rootAttrs: rootAttrs, sectionHtml: sectionHtml, placeFor: placeFor };
});
