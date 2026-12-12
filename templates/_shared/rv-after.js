/* RevampAfter — after the event, the site switches by itself.

   Once an event is over, its site stops asking people to register. Nobody edits anything: the page does it where
   it is viewed, from what the publish wrote on <html> (functions/lib/site-after.js):

     data-rv-after="auto"                           this site switches by itself ("off", or no attribute: never)
     data-rv-after-end="2026-12-05T18:00:00+05:30"  the moment the event is over, with its time zone
     data-rv-after-date="5 December 2026"           the day(s) it took place, in the event's own zone, as words

   The moment carries its own offset, so a visitor anywhere gets the same answer; the day in words was worked out
   by the server on the event's clock and is shown as written (never on the visitor's clock).

   Before that moment (before the event and during it) nothing here does anything at all. From that moment on,
   on a published page and on a preview (never in the editor, where the page keeps its own words):

     Registration buttons   every button that asks for a seat — [data-rv-form] / [data-register-cta] and links to
                            #register or #rv-form-<id>, whose form counts as a registration, or a request for an
                            invitation — says "See highlights" and goes to the gallery when the site has one with
                            pictures; without one it is hidden. A partner enquiry, a nomination request, a form
                            that is not a registration and an award site's own button ([data-rv-award-cta], which
                            follows the award's dates) are left exactly as they are.
     The registration form  no longer opens: the forms runtime (rv-forms.js) asks refuse() first. A direct link
                            (#register) says "Registration is closed: this event has ended." with the way to the
                            contact section when there is one. A registration form drawn in the page is replaced
                            by the same words.
     One slim line          under the top bar: "This event took place on <date>." and "See highlights" when
                            there is a gallery. It can be dismissed, and stays dismissed for the visit.
     What only made sense   a countdown ([data-rv-countdown]) and a line marked as urgency ([data-rv-urgency]) are
     before                 hidden (rv-after.css). Nothing is guessed from a text's words.

   The gallery is the event's own: the Gallery section ([data-rv-auto="glimpses"]), a list of its Gallery records
   ([data-rv-item="glimpses"]), an element marked data-rv-lightbox, or a section named gallery / glimpses / moments /
   highlights / photos — with at least one picture, and not the previous edition's glimpses (those are another
   year's). Photos added in Content › Gallery after the event show the buttons again, with no publish.

   Nothing here is ever saved: pages are only saved from the editor's canvas, where this file does nothing. With
   no JavaScript the page is as it was published.

   API: window.RevampAfter (and module.exports, for node tests)
     read(html)  -> { auto, endMs, date }       what <html> says
     endedAt(now: Date | ms, html) -> bool      whether a site that switches by itself is over at that moment
     apply(doc, now) -> bool                    puts the page in its state for `now` (the runtime calls it itself)
     refuse(formId, opener) -> bool             true when that form must not open (it has said why, unless a
                                                button's own state already does); rv-forms.js calls it
     seatAsk(el) -> bool                        whether a button asks for a seat at the event
     WORDS
   Plain ES5, no dependencies. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root && typeof root === 'object' && root.document) {
    if (root.__rvAfter) return;
    root.__rvAfter = true;
    root.RevampAfter = api;
    api._start(root);
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var VERSION = 1;
  var WORDS = {
    highlights: 'See highlights',
    took: 'This event took place on ',
    ended: 'This event has ended.',
    closed: 'Registration is closed: this event has ended.',
    contact: 'Contact the team',
    dismiss: 'Dismiss',
    tookEnd: '.'
  };
  /* A site in more than one language (functions/lib/site-lang.js): a language's page says <html data-rv-lang="hi">,
     and these sentences, which this file writes itself, are then in that language where there is a table for it.
     The main language's page has no such mark and everything is as it was. The date is the event's own words. */
  var WORDS_LANG = {
    hi: {
      highlights: 'झलकियाँ देखें',
      took: 'यह आयोजन इस तारीख़ को हुआ: ',
      ended: 'यह आयोजन समाप्त हो चुका है।',
      closed: 'पंजीकरण बंद है: यह आयोजन समाप्त हो चुका है।',
      contact: 'टीम से संपर्क करें',
      dismiss: 'बंद करें',
      tookEnd: '।'
    }
  };
  (function () {
    try {
      var h = typeof document !== 'undefined' && document.documentElement, code = h && h.getAttribute ? h.getAttribute('data-rv-lang') : '';
      var t = code && Object.prototype.hasOwnProperty.call(WORDS_LANG, code) ? WORDS_LANG[code] : null;
      if (t) for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k) && Object.prototype.hasOwnProperty.call(WORDS, k)) WORDS[k] = t[k];
    } catch (e) { /* the main language's words */ }
  })();
  var CTA = '[data-rv-form], [data-register-cta], a[href="#register"], a[href^="#rv-form-"]';
  var EMBED = '[data-rv-form-embed]';
  var FORM_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
  var NAMED_GALLERY = /glimps|galler|moments|highlights|photos?\b|snapshots/i;
  var NOT_GALLERY = /previous|prev-|past|last-|speaker|sponsor|partner|logo|video|award|jury|testimonial|hero|banner|nav|footer|team|people/i;
  var NOT_SHOWN = '[hidden], [data-rv-empty], [data-rv-hidden-empty], [data-rv-video-off], template';

  function str(v) { return v == null ? '' : String(v); }
  function attr(el, name) { return el && el.getAttribute ? str(el.getAttribute(name)).trim() : ''; }
  function each(list, fn) { Array.prototype.forEach.call(list || [], fn); }
  function setOrDrop(el, name, value) {
    if (value == null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  /* ---------- what <html> says ---------- */
  function read(html) {
    var end = attr(html, 'data-rv-after-end');
    /* a full moment with its zone, as the server writes it; anything else is no moment */
    var ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(end) ? Date.parse(end) : NaN;
    return { auto: attr(html, 'data-rv-after') === 'auto', endMs: ms, date: attr(html, 'data-rv-after-date').replace(/\s+/g, ' ').slice(0, 80) };
  }
  function endedAt(now, html) {
    var r = read(html), t = now instanceof Date ? now.getTime() : Number(now);
    return r.auto && isFinite(r.endMs) && isFinite(t) && t >= r.endMs;
  }

  /* ---------- the page ---------- */
  var win = null, doc = null, html = null, observer = null, timer = null, pending = null;
  var dismissed = false, closedShown = false, started = false;

  function editing() {
    return !!html && (html.hasAttribute('data-rv-editing') || html.hasAttribute('data-rv-editor-mode'));
  }
  function over(now) { return !!html && !editing() && endedAt(now || new Date(), html); }
  function eventId() {
    return doc && doc.body ? attr(doc.body, 'data-rv-event-id') : '';
  }
  function storeKey() { return 'rv.after.x.' + eventId(); }
  function wasDismissed() {
    if (dismissed) return true;
    try { return !!win && !!win.sessionStorage && win.sessionStorage.getItem(storeKey()) === '1'; } catch (e) { return false; }
  }

  /* the event's forms as the page has them: the forms runtime's (fresh from the server), else the block the publish wrote */
  function definitions() {
    try {
      var live = win && win.RevampForms && win.RevampForms.definitions ? win.RevampForms.definitions() : null;
      if (live && live.forms) return live;
    } catch (e) { /* theirs */ }
    try {
      var node = doc.getElementById('rv-forms');
      var p = node ? JSON.parse(node.textContent || 'null') : null;
      return p && p.forms && p.forms.length != null ? p : null;
    } catch (e2) { return null; }
  }
  /* whether the form with that id ('' = the event's default form) counts as a registration. A form that is not
     there any more opens the default form (rv-forms.js open), so it is judged as that one. With no definitions on
     the page only the default form is taken to be a registration: nothing is guessed about a form by its name. */
  function formCounts(id) {
    var defs = definitions();
    if (!defs) return !id || id === 'register';
    var found = null, first = null, def = null;
    each(defs.forms, function (f) {
      if (!f) return;
      if (!first) first = f;
      if (f.id === id) found = f;
      if (f.id === defs.defaultFormId) def = f;
    });
    var form = found || def || first;
    return !!form && form.counts === true;
  }
  /* the form a link's address names: '' for #register, the id for #rv-form-<id>, null for anything else */
  function hashFormId(href) {
    var h = str(href);
    if (h === '#register') return '';
    var m = /^#rv-form-(.+)$/.exec(h);
    return m && FORM_ID_RE.test(m[1]) ? m[1] : null;
  }
  function seatAskOf(formId, source) {
    source = str(source).trim().toLowerCase();
    if (source) return source === 'ceremony-invitation';     // a partner enquiry or a nomination request is not a seat
    return formCounts(str(formId).trim());
  }
  function seatAsk(el) {
    if (!el || !el.closest) return false;
    if (el.closest('[data-rv-award-cta], [data-rv-form-root], [data-rv-after-bar], [data-rv-after-note], template')) return false;
    var id = attr(el, 'data-rv-form');
    if (!id && !el.hasAttribute('data-register-cta')) {
      /* the address it was published with (a button already switched carries the gallery's) */
      var fromHref = hashFormId(el.__rvAfter ? str(el.__rvAfter.href) : attr(el, 'href'));
      if (fromHref == null) return false;
      id = fromHref;
    }
    return seatAskOf(id, attr(el, 'data-rv-form-source'));
  }

  /* ---------- the gallery, and the contact section ---------- */
  function shown(el) { return !!el && !(el.closest && el.closest(NOT_SHOWN)); }
  function hasPicture(box) {
    var found = false;
    each(box.querySelectorAll('img'), function (img) {
      if (found || !shown(img)) return;
      /* a picture loaded late keeps a placeholder in src (data:) and its address in data-src */
      var src = attr(img, 'src');
      if (!src || /^data:/i.test(src)) src = attr(img, 'data-src');
      if (src && !/^data:/i.test(src)) found = true;
    });
    return found;
  }
  function sectionOf(el) { return (el.closest && el.closest('[data-rv-section], section')) || el; }
  function nameOf(sec) { return attr(sec, 'data-rv-section') + ' ' + str(sec.id); }
  /* an id to go to: the element's own, else one given here (on the page as it is viewed, never saved) */
  function idOf(el, fallback) {
    if (el.id) return el.id;
    var id = fallback, n = 1;
    while (doc.getElementById(id)) id = fallback + '-' + (++n);
    el.id = id;
    return id;
  }
  function gallery() {
    var boxes = [];
    function add(b) { if (b && boxes.indexOf(b) === -1) boxes.push(b); }
    each(doc.querySelectorAll('[data-rv-auto="glimpses"], [data-rv-lightbox]'), add);
    each(doc.querySelectorAll('[data-rv-item="glimpses"]'), function (item) { add(item.parentElement); });
    each(doc.querySelectorAll('[data-rv-section]'), function (sec) {
      if (NAMED_GALLERY.test(nameOf(sec)) && !NOT_GALLERY.test(nameOf(sec))) add(sec);
    });
    for (var i = 0; i < boxes.length; i++) {
      var sec = sectionOf(boxes[i]);
      if (/previous|prev-|past|last-/i.test(nameOf(sec))) continue;      // another year's photos are not this event's highlights
      if (shown(boxes[i]) && hasPicture(boxes[i])) return sec;
    }
    return null;
  }
  function contact() {
    var el = doc.getElementById('contact') || doc.querySelector('[data-rv-section="contact"], [data-rv-auto="contact"], [data-rv-section="contact-us"]');
    if (!el || !shown(el)) return null;
    return sectionOf(el);
  }

  function reduced() {
    try { return !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function goTo(hash) {
    try { if (win.RevampSections && win.RevampSections.goTo && win.RevampSections.goTo(hash)) return; } catch (e) { /* theirs */ }
    var el = doc.getElementById(hash.slice(1));
    if (el && el.scrollIntoView && (!el.getClientRects || el.getClientRects().length)) el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
    else win.location.hash = hash;
  }

  /* ---------- a button's words (an icon beside them stays) ---------- */
  function textNodes(el) {
    var out = [];
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (/\S/.test(c.nodeValue || '')) out.push(c); }
        else if (c.nodeType === 1 && !/^(svg|script|style|template)$/i.test(c.nodeName)) walk(c);
      }
    }(el));
    return out;
  }
  function setWords(el, words) {
    var nodes = textNodes(el);
    if (!nodes.length) {
      if (!el.firstElementChild) el.textContent = words;
      else el.appendChild(doc.createTextNode(words));
      return;
    }
    var lead = /^\s*/.exec(nodes[0].nodeValue)[0], trail = /\s*$/.exec(nodes[0].nodeValue)[0];
    var want = lead + words + trail;
    if (nodes[0].nodeValue !== want) nodes[0].nodeValue = want;
    for (var i = 1; i < nodes.length; i++) if (nodes[i].nodeValue !== '') nodes[i].nodeValue = '';
  }

  /* ---------- the buttons ---------- */
  function applyButtons(target) {
    each(doc.querySelectorAll(CTA + ', [data-rv-after-cta]'), function (el) {
      if (!seatAsk(el)) {
        /* a form the page has only now learnt is not a registration: back as it was */
        if (el.hasAttribute('data-rv-after-cta')) restore(el);
        return;
      }
      var isLink = str(el.tagName).toUpperCase() === 'A';
      if (!el.__rvAfter) {
        el.__rvAfter = { words: textNodes(el).map(function (n) { return [n, n.nodeValue]; }), href: el.hasAttribute('href') ? el.getAttribute('href') : null,
          label: el.hasAttribute('aria-label') ? el.getAttribute('aria-label') : null, target: el.hasAttribute('target') ? el.getAttribute('target') : null,
          hidden: el.hasAttribute('hidden') };
      }
      if (target) {
        setWords(el, WORDS.highlights);
        if (el.__rvAfter.label != null) setOrDrop(el, 'aria-label', WORDS.highlights);
        if (isLink) { setOrDrop(el, 'href', '#' + target); setOrDrop(el, 'target', null); }
        setOrDrop(el, 'data-rv-after-go', '#' + target);
        setOrDrop(el, 'data-rv-after-cta', 'highlights');
        if (!el.__rvAfter.hidden) setOrDrop(el, 'hidden', null);
      } else {
        setOrDrop(el, 'data-rv-after-go', null);
        setOrDrop(el, 'data-rv-after-cta', 'hidden');
        setOrDrop(el, 'hidden', '');
      }
    });
  }
  function restore(el) {
    var o = el.__rvAfter;
    if (o) {
      o.words.forEach(function (w) { if (w[0].nodeValue !== w[1]) w[0].nodeValue = w[1]; });
      setOrDrop(el, 'href', o.href); setOrDrop(el, 'aria-label', o.label); setOrDrop(el, 'target', o.target);
      setOrDrop(el, 'hidden', o.hidden ? '' : null);
    }
    setOrDrop(el, 'data-rv-after-go', null);
    setOrDrop(el, 'data-rv-after-cta', null);
    el.__rvAfter = null;
  }

  /* ---------- small parts ---------- */
  function make(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function goLink(cls, words, id) {
    var a = make('a', cls, words);
    a.setAttribute('href', '#' + id);
    a.setAttribute('data-rv-after-go', '#' + id);
    return a;
  }

  /* a registration form drawn in the page: the closed words in its place */
  function applyEmbeds(contactId) {
    each(doc.querySelectorAll(EMBED), function (box) {
      var seat = seatAskOf(attr(box, 'data-rv-form-embed'), attr(box, 'data-rv-form-source'));
      var note = null;
      each(box.children, function (c) { if (c.hasAttribute && c.hasAttribute('data-rv-after-note')) note = c; });
      if (!seat) {
        if (note) box.removeChild(note);
        setOrDrop(box, 'data-rv-after-closed', null);
        return;
      }
      setOrDrop(box, 'data-rv-after-closed', '');
      var want = contactId || '';
      if (note && attr(note, 'data-rv-after-note') === want) return;
      if (note) box.removeChild(note);
      note = make('p', 'rv-after-note');
      note.setAttribute('data-rv-after-note', want);
      note.appendChild(make('span', '', WORDS.closed));
      if (contactId) { note.appendChild(doc.createTextNode(' ')); note.appendChild(goLink('rv-after-link', WORDS.contact, contactId)); }
      box.appendChild(note);
    });
  }

  /* ---------- the line under the top bar ---------- */
  function topBar() {
    return doc.querySelector('header[data-rv-etnav], [data-rv-etnav], [data-rv-section="nav"], [data-rv-section="header"]') ||
      doc.querySelector('body > header, body > nav');
  }
  function barNode() { return doc.querySelector('[data-rv-after-bar]'); }
  function applyBar(galleryId, contactId, date) {
    var bar = barNode();
    var mode = closedShown ? 'closed' : 'took';
    if (mode === 'took' && wasDismissed()) { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); return; }
    var sig = [mode, date, galleryId || '', mode === 'closed' ? contactId || '' : ''].join('|');
    if (bar && attr(bar, 'data-rv-after-bar') === sig) return;
    var fresh = make('div', 'rv-after-bar');
    fresh.setAttribute('data-rv-after-bar', sig);
    fresh.setAttribute('role', 'region');
    fresh.setAttribute('aria-label', WORDS.ended);
    var inner = make('div', 'rv-after-in');
    var text = make('p', 'rv-after-text', mode === 'closed' ? WORDS.closed : date ? WORDS.took + date + WORDS.tookEnd : WORDS.ended);
    text.setAttribute('role', 'status');
    inner.appendChild(text);
    if (mode === 'closed' && contactId) inner.appendChild(goLink('rv-after-link', WORDS.contact, contactId));
    if (galleryId) inner.appendChild(goLink('rv-after-link', WORDS.highlights, galleryId));
    var x = make('button', 'rv-after-x', '×');
    x.setAttribute('type', 'button');
    x.setAttribute('aria-label', WORDS.dismiss);
    x.setAttribute('data-rv-after-x', '');
    inner.appendChild(x);
    fresh.appendChild(inner);
    if (bar && bar.parentNode) { bar.parentNode.replaceChild(fresh, bar); return; }
    var top = topBar(), fixed = false;
    try {
      var pos = top && win.getComputedStyle ? win.getComputedStyle(top).position : '';
      fixed = pos === 'fixed' || pos === 'absolute';
      /* a top bar that lies over the page: the line starts below it */
      if (fixed && top.offsetHeight) fresh.style.paddingTop = top.offsetHeight + 'px';
    } catch (e) { /* not laid out */ }
    if (top && top.parentNode && !fixed) top.parentNode.insertBefore(fresh, top.nextSibling);
    else doc.body.insertBefore(fresh, doc.body.firstChild);
  }

  /* ---------- the page's state for `now` ---------- */
  function clear() {
    setOrDrop(html, 'data-rv-after-state', null);
    each(doc.querySelectorAll('[data-rv-after-cta]'), restore);
    each(doc.querySelectorAll('[data-rv-after-note], [data-rv-after-bar]'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    each(doc.querySelectorAll('[data-rv-after-closed]'), function (n) { n.removeAttribute('data-rv-after-closed'); });
  }
  function apply(d, now) {
    if (d && d !== doc) { doc = d; html = d.documentElement; }
    if (!doc || !html || !doc.body) return false;
    var is = over(now);
    if (!is) {
      if (html.hasAttribute('data-rv-after-state')) clear();
    } else {
      var g = gallery(), c = contact();
      var gid = g ? idOf(g, 'rv-highlights') : '', cid = c ? idOf(c, 'rv-contact') : '';
      setOrDrop(html, 'data-rv-after-state', 'ended');
      applyButtons(gid);
      applyEmbeds(cid);
      applyBar(gid, cid, read(html).date);
    }
    /* what this pass changed is not news to it */
    if (observer && observer.takeRecords) observer.takeRecords();
    return is;
  }
  function later() {
    if (pending) return;
    pending = (win.setTimeout || setTimeout)(function () { pending = null; apply(doc, new Date()); }, 80);
  }

  /* The forms runtime asks before it opens a form (rv-forms.js openModal): true when it must not. A button that
     already shows its state needs no more said; a direct link (#register) or anything else is told in the line. */
  function refuse(formId, opener) {
    if (!started || !over(new Date())) return false;
    var source = opener && opener.getAttribute ? attr(opener, 'data-rv-form-source') : '';
    if (opener && opener.closest && opener.closest('[data-rv-award-cta]')) return false;
    if (!seatAskOf(formId, source)) return false;
    if (opener && opener.getAttribute && attr(opener, 'data-rv-after-cta') === 'highlights') { goTo(attr(opener, 'data-rv-after-go')); return true; }
    sayClosed();
    return true;
  }
  function sayClosed() {
    closedShown = true;
    apply(doc, new Date());
    var bar = barNode();
    if (!bar) return;
    /* the address no longer names the form, so the same link says it again */
    try {
      if (hashFormId(win.location.hash) != null && win.history && win.history.replaceState) win.history.replaceState(win.history.state, '', win.location.pathname + win.location.search);
    } catch (e) { /* a page without an address of its own */ }
    try {
      if (bar.scrollIntoView) bar.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
      bar.setAttribute('tabindex', '-1');
      bar.focus({ preventScroll: true });
    } catch (e2) { /* not focusable here */ }
  }
  function dismiss() {
    dismissed = true; closedShown = false;
    try { win.sessionStorage.setItem(storeKey(), '1'); } catch (e) { /* kept for this page only */ }
    var bar = barNode();
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    if (observer && observer.takeRecords) observer.takeRecords();
  }

  /* On the window, in the capture phase: before the forms runtime (which listens on the document) sees the click. */
  function onClick(e) {
    if (!started || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    if (!t || !t.closest) return;
    if (t.closest('[data-rv-after-x]')) { e.preventDefault(); dismiss(); return; }
    if (!over(new Date())) return;
    var el = t.closest('[data-rv-after-go]');
    if (!el) return;
    /* a link goes where its address says, as every other link of the page does (the site's own runtime scrolls
       there, or changes page first); a button that is not a link is taken there from here */
    if (str(el.tagName).toUpperCase() === 'A' && el.hasAttribute('href') && !el.closest('[data-rv-after-bar], [data-rv-after-note]')) return;
    e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    e.stopPropagation();
    goTo(attr(el, 'data-rv-after-go'));
  }
  function onKey(e) {
    if (!started || (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar')) return;
    var t = e.target;
    if (!t || !t.matches || t.tagName === 'A' || t.tagName === 'BUTTON' || !t.matches('[data-rv-after-cta="highlights"]') || !over(new Date())) return;
    e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    e.stopPropagation();
    goTo(attr(t, 'data-rv-after-go'));
  }

  function start(w) {
    win = w; doc = w.document; html = doc && doc.documentElement;
    if (!doc || !html) return;
    /* a page that does not switch by itself (published before this existed, or switched off): nothing at all */
    if (!read(html).auto) return;
    var go = function () {
      if (!doc.body || started) return;
      started = true;
      apply(doc, new Date());
      if (w.MutationObserver) {
        /* records drawn into the page (photos added to the Gallery), a form drawn again, the editor switched on */
        observer = new w.MutationObserver(function () { if (over(new Date()) || html.hasAttribute('data-rv-after-state')) later(); });
        observer.observe(doc.body, { childList: true, subtree: true });
        observer.observe(html, { attributes: true, attributeFilter: ['data-rv-editing', 'data-rv-editor-mode', 'data-rv-after', 'data-rv-after-end'] });
      }
      /* the event ends while the page is open; the forms arrive from the server */
      timer = (w.setInterval || setInterval)(function () { apply(doc, new Date()); }, 30000);
      if (w.addEventListener) w.addEventListener('load', function () { apply(doc, new Date()); });
    };
    w.addEventListener('click', onClick, true);
    w.addEventListener('keydown', onKey, true);
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go);
    else go();
  }

  return {
    version: VERSION,
    WORDS: WORDS,
    read: read,
    endedAt: endedAt,
    apply: apply,
    refuse: refuse,
    seatAsk: seatAsk,
    _start: start,
    _dismiss: dismiss
  };
}));
