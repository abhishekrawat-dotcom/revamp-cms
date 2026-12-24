/* Site-side runtime shared by every ET template. It ships inside exported sites too, so nothing editor-only lives here.

   RevampSections.register(type, init)
     Per-section behaviour. init(sectionEl) runs once for every element carrying data-rv-section="<type>",
     including copies the editor adds later (it calls RevampSections.init(el) on them).

   RevampSections.widget(name, init)
     The same, for behaviour several templates share (templates/_shared/widgets/<name>/script.js, named by
     template.json → sections[].widget). The loader puts the script on the page once for each section that uses
     it and says which (<script data-rv-script="<section id>">); init runs for the sections of that id.

   RevampSections.accordion(section, { item, trigger, panel, openClass })
     Items that open on a click on their trigger — one at a time, a click inside an open panel does not close
     it. item / trigger / panel are selectors (trigger and panel inside an item); the open item gets openClass
     ("active" unless given) and its trigger aria-expanded="true". A trigger that is a <button> makes the item
     work from the keyboard. While editing, a click changes nothing here: the editor opens an item itself, in a
     way that is not saved with the page.

   Scroll reveal
     Stands in for ET's jQuery "CSS3 Animate It" (etb2b-ms-animate.js). When an .animatedParent scrolls into view
     its .animated children get .go — et-animate.css keeps them at opacity 0 until then. Without .animateOnce they
     reset when scrolled away again, as ET's does. ET's delay-1s/delay-2s classes have no CSS behind them, so they
     are ignored here as well.
     That hidden start only holds under <html class="rv-anim">, which this script sets as it runs (never while
     editing): a page whose script did not load or run shows all its content, still. The served page's stand-in
     (functions/lib/delivery.js RUNTIME_STUB) sets it already in <head>, so nothing shows and then hides while this
     file loads, and takes it off again if this file never arrives; a section copied onto another website gets it
     from its common script (editor-dev-export.js embedLoader). For visitors who asked for no motion
     (prefers-reduced-motion) et-animate.css shows every block at once, still.

   Section links
     RevampSections.resolveHash(name) -> the element a link to "#<name>" means, or null: the element with that id,
     else the section with that data-rv-section, else — for the kinds of content an event has — the section that
     shows it (data-rv-bound / data-rv-auto), under either of its usual names: speakers, agenda | sessions,
     partners | sponsors, gallery | glimpses, faq | faqs, contact | contacts | contact-us. A section that is hidden
     does not count, so a link to content the event does not have goes nowhere instead of to a gap.
     RevampSections.goTo(name) scrolls there (true when it did). Clicks on such links, the address's own #… on
     arrival and later changes of it all go through it. An imported page keeps its own ids and its own way of
     scrolling and is left alone, and nothing scrolls while editing.

   Imported pages
     A page imported from another site builder (.rv-imported) arrives without that site's scripts, and with
     them went whatever revealed its content on scroll: the content would stay at opacity 0 for good. So, in
     the editor as on the live page, the end state the site's own CSS gives under prefers-reduced-motion is
     applied to everyone, and any content still invisible after that is shown (class rv-shown). Closed menus,
     overlays and dialogs — positioned out of the flow — are not touched.
     What that site's scripts did for the visitor is given back here, from the markup alone:
       · an intro curtain caught mid-play — an empty, opaque layer fixed over the whole window — is taken
         away (rv-gone), and a full-window backdrop picture a script had not yet faded in is shown;
       · a top bar the scripts would have revealed is shown (rv-bar) and gets the page's own background once
         the visitor has scrolled (rv-bar-solid), so its links stay readable over the content;
       · menu buttons that are not links go to their section: by the section's id where the label names it,
         else in page order when there are as many buttons as sections; the brand button goes to the top;
       · a button with aria-expanded opens and closes its panel — the one it names (aria-controls, the nearest
         of that id), else the one after it — one at a time per list, looking as it did open on the original
         page (data-rv-open-class / -text) and turning "Read more" into "Read less";
       · tab sets captured with every tab's panel (lovable-scraper-service: data-rv-tab, data-rv-tabpanel,
         data-rv-tab-classes, data-rv-tab-only) switch on a click and the arrow keys, and one that moved on by
         itself (data-rv-tab-auto) does so here too, pausing while pointed at or focused;
       · a top bar whose look changed once the visitor scrolled takes that look past the first few pixels
         (data-rv-scrolled-class); a clear bar imported before that was read gets the page's background
         (rv-bar-clear);
       · carousel arrows in a section's heading drive the row beside them; a measured summary height
         (style="height:25px" over a line-clamped text) is let go; a sign-up button with no link ("Apply to
         join", "Request an invite") opens the event's form (data-register-cta, rv-forms.js);
       · a "menu" button on a narrow window opens the bar's own links as a list (never while editing);
       · the site builder's "Edit with …" badge is removed;
       · the page's own motion, recorded at import (lovable-scraper-service motionRecorder: data-rv-motion), is
         played again — entrances as the page opens or as each element comes into view (held at their start
         until then), loops, and motion tied to the scroll. The markup carries every element as its entrance
         ends, so the editor, a visitor who asked for no motion and a browser without the script see the page
         complete; the published page holds those elements back until this script has taken them over
         (api.js MOTION_HOLD), and lets them go after a few seconds if it never does;
       · a section the original pinned while the visitor scrolled (data-rv-pin) is held at the top of the window
         for as long as the original held it, what is in it moving with the scroll as it did — only where the
         original pins it (from its width up, never for a visitor who asked for less motion, never while
         editing); elsewhere it is the plain section (playPins below).
     Content still caught at the start of a reveal — a word of a heading parked below its frame, a picture
     behind a shut curtain — is shown as it ends (an import made before motion was recorded has no
     data-rv-motion to play).

   Easing in (data-rv-reveal)
     A block marked data-rv-reveal (or ="left", "right", "zoom", "fade") eases into view the first time it is
     scrolled to; marked siblings follow one another by a short delay. The hiding is only switched on by this
     script (<html class="rv-motion">), so a page whose script did not run shows everything; nothing is hidden
     while editing or for visitors who asked for no motion. The rules are in gen-base.css.

   Carousels
     A row with more items than fit: the wrapper carries data-rv-carousel and the element holding the items
     data-rv-carousel-track (the wrapper itself when there is none). The track scrolls sideways by its own CSS
     (overflow-x:auto, scroll-snap); this adds a previous and a next button, drag-free keyboard use (the
     buttons are real buttons) and, with data-rv-carousel="auto", a step every few seconds that pauses while
     the visitor points at or focuses the row, or while a pop-up is open (<html data-rv-modal>, rv-popups.js),
     and never runs for visitors who asked for no motion. The
     buttons are made on the live page each time and are never part of the saved site. While editing there
     are no buttons and nothing moves: the row is a strip the editor scrolls and edits item by item.

   The ET event bar (data-rv-etnav, built by functions/lib/et-nav.js)
     At the top of the page it is a full-width bar in the page's flow with a second row of section links; once
     the visitor scrolls past it, it floats at the top centre as a rounded bar (rv-etnav--float) — on a phone a
     compact bar across the top — holding the event's name, its date and place and the links. Links that do not
     fit go under a "More" button, the ones a visitor needs least first (the gallery, the past agenda and
     sponsors, resources, FAQs, about…); a link to a section that is not on the page, or not shown, is left
     out, and so is one that repeats a page tab of the site's own (an award site's Jury and FAQs: the page is
     linked, once). The link of the section being read is marked (is-active). The menu button opens every link
     and the main action in a panel — a site with pages lists them under "Pages", apart from the sections under
     "On this page" — closed by Escape, its close button or a click beside it. The More list, the panel
     and these classes are made on the live page only and never saved; while editing the bar stays as it is
     saved, in its top state and in the page's flow, with every link on view.

   Editing
     The editor sets data-rv-editing on <html> before this runs. Reveal is then left to the editor's canvas CSS
     (everything shown, no animation), so no .go classes end up in the saved page; sections check
     RevampSections.editing() to hold back motion of their own (e.g. the banner video).

   Which editor mode a page is in — THE signal for runtime code (data-rv-editor-mode on <html>)
     The site editor has two modes, and a page can be shown in it two ways:
       "manual"  the editor's canvas ("Edit myself"): the page is being edited in place. It always carries
                 data-rv-editing as well. Nothing may move, open or rewrite the DOM: no carousel steps, no
                 reveal, no pop-up (speaker card, glimpse lightbox), no scrolling nav behaviour, no section
                 script. Anything such code added would be saved with the page.
       "ai"      the editor's live view ("Edit with AI"): a throw-away copy of the page as it looks on the
                 draft preview (/preview/<id>?draft=1), rebuilt after every change. It does NOT carry
                 data-rv-editing, so everything runs exactly as on the preview: carousels, reveals, nav,
                 pop-ups. It must still never take the editor anywhere: the editor stops links to other
                 pages and form posts itself, and code here should not store anything (it is a preview).
       absent    a published or previewed page.
     RevampSections.editorMode() -> "manual" | "ai" | "" reads it; RevampSections.editing() stays true only
     for "manual" (and for any page with data-rv-editing). New behaviour that must not fire while editing
     checks editing() — that is all it needs; editorMode() is for code that has to tell the live view from a
     real visitor's page. The attribute never reaches a saved or published page (editor-canvas.js serialize(),
     lib/api.js EDITOR_ONLY_ATTRS). */
(function () {
  'use strict';

  var registry = {};
  var observer = null;

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  function editing() { return document.documentElement.hasAttribute('data-rv-editing'); }
  /* see "Which editor mode a page is in" above */
  function editorMode() {
    var m = document.documentElement.getAttribute('data-rv-editor-mode');
    return m === 'manual' || m === 'ai' ? m : (editing() ? 'manual' : '');
  }

  function initSection(el) {
    var fn = registry[el.getAttribute('data-rv-section')];
    if (!fn || el.__rvInit) return;
    el.__rvInit = true;
    try { fn(el); } catch (err) { console.error('[revamp] section init failed:', el.getAttribute('data-rv-section'), err); }
  }

  /* the scroll reveal's hidden start holds from here on (see "Scroll reveal" above) */
  if (!editing()) document.documentElement.classList.add('rv-anim');

  function setGo(parent, on) {
    each(parent.querySelectorAll('.animated'), function (a) { a.classList.toggle('go', on); });
  }

  function reveal(root) {
    root = root || document;
    if (editing()) return;
    var parents = root.querySelectorAll('.animatedParent');
    if (!observer) { each(parents, function (p) { setGo(p, true); }); return; }
    each(parents, function (p) { observer.observe(p); });
  }

  /* ---------- imported pages ---------- */
  var SHOWN_CSS = [
    '.rv-imported .rv-shown{opacity:1!important;transform:none!important;filter:none!important;visibility:visible!important;animation:none!important}',
    '.rv-imported .rv-gone{display:none!important}',
    '.rv-imported .rv-open{clip-path:none!important}',
    /* in the editor a jump to a section lands at once: a page that scrolls smoothly would still be on its way
       when the editor measures where things are */
    'html[data-rv-editing]{scroll-behavior:auto!important}',
    /* the wrappers an imported page's sections each carry a copy of (import-split.js) add nothing of their
       own: no height, no spacing, no flex share, no drawn layer — only what they pass on to what is inside */
    '.rv-imported [data-rv-wrap]{min-height:0!important;height:auto!important;flex:none!important;padding-top:0!important;padding-bottom:0!important;margin-top:0!important;margin-bottom:0!important}',
    '.rv-imported [data-rv-wrap]::before,.rv-imported [data-rv-wrap]::after{content:none!important}',
    '.rv-imported .rv-bar{opacity:1!important;visibility:visible!important;pointer-events:auto!important}',
    '.rv-imported .rv-bar.rv-bar-solid,.rv-imported .rv-bar-clear.rv-bar-solid{background:var(--rv-bar-bg,#fff)!important;box-shadow:0 1px 0 rgba(128,128,128,.25)}',
    /* the panels of a tab set not chosen (lovable-scraper-service) stay out of sight whatever their classes say */
    /* a row's panel shut by height (et-runtime.js toggleRow, lovable-scraper-service's copies) takes no room at all */
    '.rv-imported [style*="height: 0px"][style*="opacity: 0"]{padding-top:0!important;padding-bottom:0!important;margin-top:0!important;margin-bottom:0!important;border-top-width:0!important;border-bottom-width:0!important}',
    '.rv-imported [data-rv-tabpanel][hidden],.rv-imported [data-rv-tab-only][hidden],.rv-imported [data-rv-dialog][hidden],.rv-imported [data-rv-float][hidden]{display:none!important}',
    /* a button whose pop-up needed the original site's server (a chat, a form): the import takes it away; never shown */
    '.rv-imported [data-rv-dead]{display:none!important}',
    '.rv-imported [data-rv-dialog]:not([hidden]){position:fixed;inset:0;z-index:2147483000}',
    '.rv-imported .rv-menu{position:absolute;left:0;right:0;top:100%;display:flex;flex-direction:column;align-items:flex-start;gap:20px;padding:20px 24px 28px;background:var(--rv-bar-bg,#fff);max-height:calc(100vh - 100%);max-height:calc(100dvh - 100%);overflow:auto;box-shadow:0 14px 24px rgba(0,0,0,.14)}',
    '.rv-imported .rv-menu > *{text-align:left}'
  ].join('\n');
  var MEDIA = 'img, picture, video, svg, canvas, iframe';

  /* An element marked with one of the classes above (cls), and what that class's rule sets given back to the rule
     where the element's own style says !important — as a section copied onto another website writes every style
     (editor-dev-export.js), where it would otherwise keep a picture at its own opacity: 0 for good. On a page of
     ours an element's own style is never important, so nothing but the class changes there. */
  var MARKED = { 'rv-shown': ['opacity', 'transform', 'filter', 'visibility', 'animation'], 'rv-gone': ['display'], 'rv-open': ['clip-path'], 'rv-bar': ['opacity', 'visibility', 'pointer-events'] };
  function settle(el, cls) {
    el.classList.add(cls);
    (MARKED[cls] || []).forEach(function (p) {
      var v = el.style.getPropertyValue(p);
      if (v && el.style.getPropertyPriority(p) === 'important') el.style.setProperty(p, v);
    });
  }

  /* The rules a site keeps for visitors who asked for no motion, where they undo a hidden starting state.
     Rules that only stop an animation are left where they are: a ticker or a glow goes on running. So is a rule for
     what the page keeps moving for ever (loopsOf): birds crossing a banner, set to stand still at 80% for those
     visitors, stood still for everyone at the edge they start from (B2B Marketing Unplugged, 17 Dec 2026). */
  function endStates(rules, inReduced, out, loops) {
    each(rules, function (r) {
      var reduced = inReduced || (!!r.conditionText && /prefers-reduced-motion/.test(r.conditionText) && /reduce/.test(r.conditionText));
      if (r.cssRules && r.type !== 1) { endStates(r.cssRules, reduced, out, loops); return; }
      if (reduced && r.style && (r.style.opacity || r.style.visibility) && !stopsALoop(r.selectorText, loops)) out.push(r.cssText);
    });
    return out;
  }
  /* the selectors of the page's own rules (not its no-motion ones) that set an animation going for ever */
  var LOOPING = /(?:^|[;\s])animation(?:-iteration-count)?\s*:[^;]*\binfinite\b/;
  function loopsOf(rules, inReduced, out) {
    each(rules, function (r) {
      var reduced = inReduced || (!!r.conditionText && /prefers-reduced-motion/.test(r.conditionText) && /reduce/.test(r.conditionText));
      if (r.cssRules && r.type !== 1) { loopsOf(r.cssRules, reduced, out); return; }
      if (!reduced && r.selectorText && r.style && LOOPING.test(r.style.cssText)) out.push(r.selectorText);
    });
    return out;
  }
  /* an element of the page the rule is for that loops: by one of those rules, or by its own style */
  function stopsALoop(selector, loops) {
    if (!selector) return false;
    var els;
    try { els = document.querySelectorAll(selector); } catch (err) { return false; }
    return Array.prototype.some.call(els, function (el) {
      if (!el.closest || !el.closest('.rv-imported')) return false;
      if (/\binfinite\b/.test(el.style.animationIterationCount || '') || /\binfinite\b/.test(el.style.animation || '')) return true;
      return loops.some(function (sel) { try { return el.matches(sel); } catch (err) { return false; } });
    });
  }

  function settledCss() {
    var out = [SHOWN_CSS], loops = [];
    each(document.querySelectorAll('style[data-rv-imported-css]'), function (st) {
      try { loopsOf(st.sheet.cssRules, false, loops); } catch (err) { /* a sheet that cannot be read adds nothing */ }
    });
    each(document.querySelectorAll('style[data-rv-imported-css]'), function (st) {
      try { endStates(st.sheet.cssRules, false, out, loops); } catch (err) { /* a sheet that cannot be read adds nothing */ }
    });
    out.push(pinEditorCss());
    return out.join('\n');
  }

  /* The editor's narrower views (a phone) of a section the original pinned only from a width up (data-rv-pin w,
     playPins below): the markup holds it as a wide window shows it (panels yet to come covered), the page there
     unpinned shows what moves in it as the original stacks it — so does the editor, by these rules alone (nothing
     in the page is changed while editing). Its place and size are left as written. */
  function pinEditorCss() {
    var widths = {};
    each(document.querySelectorAll('[data-rv-pin]'), function (sp) {
      var cfg;
      try { cfg = JSON.parse(sp.getAttribute('data-rv-pin')); } catch (err) { return; }
      if (cfg && cfg.w > 0 && cfg.w < 100000) widths[Math.round(cfg.w)] = 1;
    });
    return Object.keys(widths).map(function (w) {
      var pin = 'html[data-rv-editing] [data-rv-pin*=\'"w":' + w + '}\'] ';
      return '@media (max-width: ' + (w - 0.02) + 'px){' +
        pin + '[data-rv-motion*=\'"opacity":[[\']{opacity:1!important}' +
        pin + '[data-rv-motion*=\'"clip-path":[[\']{clip-path:none!important}' +
        pin + '[data-rv-motion*=\'"filter":[[\']{filter:none!important}}';
    }).join('\n');
  }

  function hasContent(el) {
    return !!(el.textContent || '').trim() || el.matches(MEDIA) || !!el.querySelector(MEDIA);
  }

  function shownOnHover(el) {
    return /(hover|focus)[^\s:]*:(opacity|visible)/.test(el.getAttribute('class') || '');
  }

  function moving(el) {
    return !!el.getAnimations && el.getAnimations().some(function (a) { return a.playState === 'running' || a.pending; });
  }

  function alpha(color) {
    if (!color || color === 'transparent') return 0;
    var m = /^rgba?\(([^)]+)\)$/.exec(color);
    if (m) { var p = m[1].split(/[\s,\/]+/); return p.length > 3 ? parseFloat(p[3]) : 1; }
    m = /\/\s*([\d.]+%?)\s*\)$/.exec(color);          // oklch(… / a), color(… / a)
    if (!m) return 1;
    return /%$/.test(m[1]) ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
  }

  function fillsWindow(el) {
    var r = el.getBoundingClientRect();
    return r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.9;
  }

  /* the site's bar across the top of the window, left invisible because a script was to reveal it */
  function topBar(el, cs) {
    if (cs.position !== 'fixed' || !el.matches('header, nav, [role="banner"], [role="navigation"]')) return false;
    var r = el.getBoundingClientRect();
    return r.top <= 1 && r.height > 0 && r.height < window.innerHeight / 2 && hasContent(el);
  }

  /* a picture behind a whole screen of the page that a script had not yet faded in when the page was captured */
  function backdrop(el, cs) {
    if (cs.position !== 'absolute' || !/opacity/.test(el.getAttribute('style') || '')) return false;
    if ((el.textContent || '').trim() || !(el.matches(MEDIA) || el.querySelector(MEDIA))) return false;
    var r = el.getBoundingClientRect();
    return r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.6;
  }

  function overlap(lo, hi, from, to) { return Math.max(0, Math.min(hi, to) - Math.max(lo, from)); }

  /* A line of text a script was to slide into its clipped frame: still parked outside it, so nothing shows —
     or, tilted as it waits (a word of a heading set to rise into place), only a corner of it. Something that
     fits its frame and has more than a tenth of itself cut off by it is parked; the middle of its drawn box is
     where the slide has put it, whatever the tilt. */
  function slidOut(el, cs) {
    if (cs.position !== 'static' && cs.position !== 'relative') return false;
    if (!/translate/.test(el.getAttribute('style') || '') || !hasContent(el) || moving(el)) return false;
    var frame = el.parentElement, fs = frame && getComputedStyle(frame);
    if (!fs || !/hidden|clip/.test(fs.overflowX + ' ' + fs.overflowY)) return false;
    var a = el.getBoundingClientRect(), b = frame.getBoundingClientRect();
    if (a.top >= b.bottom - 1 || a.bottom <= b.top + 1 || a.left >= b.right - 1 || a.right <= b.left + 1) return true;
    var w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0) || w > frame.clientWidth + 1 || h > frame.clientHeight + 1) return false;
    var cx = (a.left + a.right) / 2, cy = (a.top + a.bottom) / 2;
    return overlap(cy - h / 2, cy + h / 2, b.top, b.bottom) < h * 0.9 || overlap(cx - w / 2, cx + w / 2, b.left, b.right) < w * 0.9;
  }

  function lengthIn(v, size) {
    var m = /^(-?[\d.]+)(px|%)?$/.exec(v);
    if (!m) return NaN;
    return m[2] === '%' ? parseFloat(m[1]) / 100 * size : parseFloat(m[1]);
  }

  /* a clip-path that leaves nothing of the box: an inset closed from both sides, a shape of no area, a circle
     or ellipse of no size */
  function closedClip(value, w, h) {
    var m = /^(inset|polygon|circle|ellipse)\((.*)\)$/.exec(String(value || '').trim());
    if (!m) return false;
    var args = m[2].trim();
    if (m[1] === 'inset') {
      var v = args.split(/\s+round\s+/)[0].trim().split(/\s+/);
      var t = lengthIn(v[0], h), r = lengthIn(v[1] || v[0], w), bt = lengthIn(v[2] || v[0], h), l = lengthIn(v[3] || v[1] || v[0], w);
      return t + bt >= h - 0.5 || l + r >= w - 0.5;
    }
    if (m[1] === 'polygon') {
      var pts = args.replace(/^(nonzero|evenodd)\s*,/, '').split(',').map(function (p) {
        var xy = p.trim().split(/\s+/);
        return [lengthIn(xy[0], w), lengthIn(xy[1], h)];
      });
      var area = 0;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], q = pts[(i + 1) % pts.length];
        area += p[0] * q[1] - q[0] * p[1];
      }
      return Math.abs(area / 2) < 1;
    }
    var radii = args.split(/\s+at\s+/)[0].trim().split(/\s+/);
    return radii.some(function (rd) { return lengthIn(rd, Math.min(w, h)) === 0; });
  }

  /* A picture a script was to draw its curtain back from as the visitor scrolled to it, caught with the
     curtain still shut (the capture's scroll back to the top closes it again). Only a curtain that is all
     its frame holds, or one in the flow of the page: a shut layer over other content may be meant to open
     on hover only, and opening it for good would hide what it lies over. */
  function openCurtains(root) {
    each(root.querySelectorAll('[style*="clip-path"]'), function (el) {
      if (el.hasAttribute('data-rv-motion')) return;
      var w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !h || !hasContent(el) || moving(el)) return;
      var cs = getComputedStyle(el);
      if (!closedClip(cs.clipPath, w, h)) return;
      if (cs.position === 'absolute' || cs.position === 'fixed') {
        var others = Array.prototype.some.call(el.parentElement ? el.parentElement.children : [], function (s) {
          return s !== el && !/^(STYLE|SCRIPT|TEMPLATE)$/.test(s.tagName) && hasContent(s);
        });
        if (others) return;
      }
      settle(el, 'rv-open');
    });
  }

  /* An intro curtain caught mid-play: nothing in it to read or look at, opaque, fixed over the whole window
     and above the page. With its script gone it would never lift. */
  function liftCurtains(root) {
    each(root.querySelectorAll('div, span, section, aside'), function (el) {
      if (el.classList.contains('rv-gone')) return;
      var cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility !== 'visible' || parseFloat(cs.opacity) < 0.5) return;
      if (alpha(cs.backgroundColor) < 0.9 || !(parseInt(cs.zIndex, 10) > 0) || !fillsWindow(el)) return;
      if ((el.textContent || '').trim() || el.querySelector(MEDIA + ', a, button, input, form')) return;
      settle(el, 'rv-gone');
    });
  }

  function removeBadges(root) {
    each(root.querySelectorAll('#lovable-badge, a[href*="utm_source=lovable-badge"]'), function (el) {
      var badge = el.closest('#lovable-badge') || el;
      if (badge.parentNode) badge.parentNode.removeChild(badge);
    });
  }

  /* ----- behaviour for an imported page ----- */
  function words(text) { return String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }

  function bars(root) { return root.querySelectorAll('header, nav'); }

  function inBar(el) { return !!el.closest('header, nav, .rv-menu'); }

  /* the sections a menu can go to: the page's own named blocks, in page order */
  function namedBlocks(root) {
    var out = [];
    each(root.querySelectorAll('section[id], div[id], footer[id], article[id], main[id]'), function (el) {
      if (inBar(el) || /^(top|root|app|__next)$/i.test(el.id) || el.offsetHeight < 80) return;
      if (out.some(function (o) { return o.contains(el); })) return;      // a named block inside a named block
      out.push(el);
    });
    return out;
  }

  function menuButtons(root) {
    var out = [];
    each(root.querySelectorAll('nav button, nav a:not([href]), nav [role="link"]:not([href])'), function (b) {
      if (b.closest('.rv-menu') || b.hasAttribute('aria-expanded') || b.hasAttribute('aria-haspopup')) return;
      if ((b.textContent || '').trim()) out.push(b);
    });
    return out;
  }

  function targetFor(root, btn) {
    if (btn.__rvCopyOf) btn = btn.__rvCopyOf;
    var buttons = menuButtons(root), blocks = namedBlocks(root);
    var i = buttons.indexOf(btn);
    if (i === -1) {                                   // the brand button of the bar: back to the top
      var bar = btn.closest('header');
      if (!bar || btn.closest('nav') || btn.hasAttribute('aria-label') || !(btn.textContent || '').trim()) return null;
      return bar.querySelector('button, a') === btn ? (document.getElementById('top') || root) : null;
    }
    var taken = [], byName = buttons.map(function (b) {
      var w = words(b.textContent), hit = null;
      blocks.forEach(function (bl) {
        var idw = words(bl.id);
        if (!hit && taken.indexOf(bl) === -1 && idw.length && idw.every(function (x) { return w.indexOf(x) !== -1; })) hit = bl;
      });
      if (hit) taken.push(hit);
      return hit;
    });
    if (byName[i]) return byName[i];
    return buttons.length === blocks.length ? blocks[i] : null;
  }

  function barHeight(root) {
    var h = 0;
    each(bars(root), function (b) {
      var cs = getComputedStyle(b);
      if ((cs.position === 'fixed' || cs.position === 'sticky') && cs.display !== 'none') h = Math.max(h, b.getBoundingClientRect().height);
    });
    return h < window.innerHeight / 2 ? h : 0;
  }

  function scrollToBlock(root, el) {
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var top = el === root ? 0 : Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - (el.id === 'top' ? 0 : barHeight(root)));
    window.scrollTo({ top: top, behavior: still ? 'auto' : 'smooth' });
  }

  /* The panel a row's button opens: the one it names (aria-controls) — the nearest element with that id, since
     a captured tab set can hold the same ids once per tab — else the element after it. */
  function panelOf(btn) {
    var id = btn.getAttribute('aria-controls');
    if (id) {
      var sel = '[id="' + id.replace(/["\\]/g, '\\$&') + '"]';
      for (var a = btn.parentElement; a; a = a.parentElement) {
        var p = a.querySelector(sel);
        if (p && p !== btn && !p.contains(btn)) return p;
      }
    }
    var next = btn.nextElementSibling;
    if (next && !/^(BUTTON|A)$/.test(next.tagName)) return next;
    /* a row whose whole face is the button, its text that opens inside it as a grid row of no height (ETDavos
       Immersions' "Davos ET Immersions Experience": number, title, arrow and the opening text in one button) */
    return btn.querySelector('[class*="grid-rows-[0fr]"], [class*="grid-rows-[1fr]"]');
  }

  /* the row: the closest element holding both the button and its panel */
  function rowOf(btn, panel) {
    var r = btn.parentElement;
    while (r && !r.contains(panel)) r = r.parentElement;
    return r;
  }

  var MORE_LESS = /\b(Read|Show|See|View)( |\u00a0)(more|less)\b/i;
  /* "Read more" becomes "Read less" while its panel is open, and back */
  function moreLess(btn, open) {
    var walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, null), n;
    while ((n = walker.nextNode())) {
      if (!MORE_LESS.test(n.nodeValue)) continue;
      n.nodeValue = n.nodeValue.replace(MORE_LESS, function (all, verb, sp, w) {
        var to = open ? 'less' : 'more';
        return verb + sp + (w.charAt(0) === w.charAt(0).toUpperCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to);
      });
      return;
    }
  }

  function setPanel(p, on) {
    p.removeAttribute('hidden');
    /* a panel its classes keep closed as a grid row of no height (grid-rows-[0fr] opacity-0): opened by giving
       it its full row; closed by handing it back to its classes (which may open it on hover) */
    var cls = p.getAttribute('class') || '';
    if (/(^|\s)grid-rows-\[0fr\](\s|$)/.test(cls)) {
      p.style.gridTemplateRows = on ? '1fr' : '';
      p.style.opacity = on ? '1' : '';
      return;
    }
    /* one its classes keep open (the row open as the page came): closed as a grid row of no height */
    if (/(^|\s)grid-rows-\[1fr\](\s|$)/.test(cls)) {
      p.style.gridTemplateRows = on ? '' : '0fr';
      p.style.opacity = on ? '' : '0';
      return;
    }
    p.style.height = on ? 'auto' : '0px';
    p.style.opacity = on ? '1' : '0';
    p.style.overflow = 'hidden';
    /* closed with its padding too: a text's own padding at no height still shows a line of it */
    p.style.paddingTop = on ? '' : '0px';
    p.style.paddingBottom = on ? '' : '0px';
  }
  /* rows the page came with closed at no height (lovable-scraper-service): their padding taken away as well, and a
     "shown" mark a page saved before kept on their text dropped (FAQ of CIO Annual Conclave 2027, 18 Dec 2026) */
  function closedRows(root) {
    each(root.querySelectorAll('button[aria-expanded="false"]'), function (b) {
      var p = panelOf(b);
      if (!p || !p.style || p.style.height !== '0px') return;
      p.style.paddingTop = '0px';
      p.style.paddingBottom = '0px';
      p.classList.remove('rv-shown');
    });
  }

  /* The look of an open row, learned from the page as it came, when the capture recorded none (data-rv-open-class):
     the row open then and a closed one, element by element (the same elements in the same order), differ by the
     classes that make a row look open — its number and title coloured, its arrow shown, a bar beside it drawn, its
     text's grid row opened. Swapping them lets the page's own transitions play (ETDavos Immersions, 20 Nov 2026:
     "if you refer to the lovable there will be a accordian", "No animation is imported"). Learned once per list,
     before its first change; null when there is nothing to learn (no row open, or rows built differently). */
  function ownClasses(el) { return (el.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !/^rv-/.test(c); }); }
  function rowEls(row) { return [row].concat(Array.prototype.slice.call(row.querySelectorAll('*'))); }
  function learnLooks(list, rows) {
    if (list.__rvLooks !== undefined) return list.__rvLooks;
    var open = rows.filter(function (r) { return r.b.getAttribute('aria-expanded') === 'true'; })[0];
    var shut = rows.filter(function (r) { return r.b.getAttribute('aria-expanded') !== 'true'; })[0];
    var looks = null;
    if (open && shut && !rows.some(function (r) { return r.b.querySelector('[data-rv-open-class], [data-rv-open-text]') || r.b.hasAttribute('data-rv-open-class'); })) {
      var eo = rowEls(rowOf(open.b, open.p)), es = rowEls(rowOf(shut.b, shut.p));
      if (eo.length === es.length && eo.every(function (e, i) { return e.tagName === es[i].tagName; })) {
        looks = eo.map(function (e, i) {
          var a = ownClasses(e), z = ownClasses(es[i]);
          return { on: a.filter(function (c) { return z.indexOf(c) === -1; }), off: z.filter(function (c) { return a.indexOf(c) === -1; }) };
        });
        if (!looks.some(function (l) { return l.on.length || l.off.length; })) looks = null;
      }
    }
    /* a closed row's text marked shown before (rv-shown, kept in a page saved from the editor) would open without
       fading in: its classes say how it looks from now on */
    if (looks) rows.forEach(function (r) { if (r.p) r.p.classList.remove('rv-shown'); });
    list.__rvLooks = looks;
    return looks;
  }
  /* -> true when the row took the learned look (its panel opened or closed by its classes too) */
  function lookRow(looks, row, panel, on) {
    var els = rowEls(row);
    if (!looks || els.length !== looks.length) return false;
    els.forEach(function (e, i) {
      var l = looks[i];
      (on ? l.off : l.on).forEach(function (c) { e.classList.remove(c); });
      (on ? l.on : l.off).forEach(function (c) { e.classList.add(c); });
    });
    var pi = els.indexOf(panel);
    if (pi === -1 || !(looks[pi].on.length || looks[pi].off.length)) return false;
    panel.removeAttribute('hidden');
    panel.style.gridTemplateRows = ''; panel.style.opacity = ''; panel.style.height = ''; panel.style.overflow = '';
    panel.style.paddingTop = ''; panel.style.paddingBottom = '';
    panel.classList.remove('rv-shown');
    return true;
  }
  /* A picture beside the list that shows the open row's own picture (the same file), and words beside it that are
     the open row's title: they follow the row that opens, the picture fading across. Learned with the looks. */
  function learnPicture(list, rows) {
    if (list.__rvPic !== undefined) return list.__rvPic;
    var pic = null, open = rows.filter(function (r) { return r.b.getAttribute('aria-expanded') === 'true'; })[0];
    var sec = list.closest('section, [data-rv-section]') || list.parentElement;
    if (open && sec) {
      var row = rowOf(open.b, open.p), mine = Array.prototype.slice.call(row.querySelectorAll('img'));
      var srcs = mine.map(function (im) { return im.getAttribute('src'); });
      Array.prototype.forEach.call(sec.querySelectorAll('img'), function (im) {
        if (pic || list.contains(im)) return;
        var k = srcs.indexOf(im.getAttribute('src'));
        if (k !== -1) pic = { img: im, k: k, words: [] };
      });
      if (pic) {
        var leaves = rowEls(row).filter(function (e) { return !e.children.length && (e.textContent || '').trim().length >= 3; });
        Array.prototype.forEach.call(sec.querySelectorAll('*'), function (e) {
          if (e.children.length || list.contains(e)) return;
          var t = (e.textContent || '').trim();
          if (t.length < 3) return;
          var at = -1;
          leaves.forEach(function (l, i) { if (at === -1 && (l.textContent || '').trim() === t) at = rowEls(row).indexOf(l); });
          if (at !== -1) pic.words.push({ el: e, at: at });
        });
      }
    }
    list.__rvPic = pic;
    return pic;
  }
  function showPicture(pic, row) {
    if (!pic) return;
    var imgs = row.querySelectorAll('img'), from = imgs[pic.k], els = rowEls(row);
    pic.words.forEach(function (w) { var s = els[w.at]; if (s && !s.children.length) w.el.textContent = s.textContent; });
    if (!from || from.getAttribute('src') === pic.img.getAttribute('src')) return;
    var im = pic.img, was = im.__rvWasOpacity !== undefined ? im.__rvWasOpacity : (im.__rvWasOpacity = im.style.opacity);
    var turn = (im.__rvTurn || 0) + 1;
    im.__rvTurn = turn;
    im.style.transition = 'opacity 0.25s ease';
    im.style.opacity = '0';
    setTimeout(function () {
      if (im.__rvTurn !== turn) return;
      /* the row picture's own copies (a WebP srcset, lib/pictures.js) come with it: the browser takes srcset first */
      ['srcset', 'sizes'].forEach(function (k) { if (from.hasAttribute(k)) im.setAttribute(k, from.getAttribute(k)); else im.removeAttribute(k); });
      im.setAttribute('src', from.getAttribute('src'));
      if (from.getAttribute('alt') != null) im.setAttribute('alt', from.getAttribute('alt'));
      var back = function () { if (im.__rvTurn === turn) im.style.opacity = was; };
      if (im.complete) back(); else { im.addEventListener('load', back, { once: true }); setTimeout(back, 1200); }
    }, 250);
  }

  /* a button with aria-expanded and the panel it opens; one open at a time among the rows of its list */
  function toggleRow(root, btn) {
    var panel = panelOf(btn);
    if (!panel) return false;
    var row = rowOf(btn, panel), list = row && row.parentElement;
    var rows = [];
    each((list || root).querySelectorAll('button[aria-expanded]'), function (b) {
      var p = b === btn ? panel : panelOf(b), r = p && rowOf(b, p);
      if (r && r.parentElement === list) rows.push({ b: b, p: p });
    });
    if (!rows.some(function (r) { return r.b === btn; })) rows.push({ b: btn, p: panel });
    var turn = null;                                   // the class that turns the open row's sign (+ to ×, chevron down to up)
    rows.forEach(function (r) {
      if (turn || r.b.getAttribute('aria-expanded') !== 'true') return;
      each(r.b.querySelectorAll('[class*="rotate-"]'), function (x) {
        var m = /(?:^|\s)(-?rotate-\[?[\w.]+\]?)(?:\s|$)/.exec(x.getAttribute('class') || '');
        if (m && !turn) turn = m[1];
      });
    });
    if (list) { if (turn) list.__rvTurn = turn; else turn = list.__rvTurn; }
    var learned = list ? learnLooks(list, rows) : null, pic = list ? learnPicture(list, rows) : null;
    var open = btn.getAttribute('aria-expanded') !== 'true';
    /* rows a picture follows always have one open, as on the original page: the open row stays open */
    if (!open && pic) return true;
    rows.forEach(function (r) {
      var b = r.b, on = b === btn ? open : false;
      if (b !== btn && b.getAttribute('aria-expanded') !== 'true') return;    // a closed row stays as it is
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
      var row = rowOf(b, r.p);
      if (learned && row && lookRow(learned, row, r.p, on)) {               // the page's own open look, and its transitions
        moreLess(b, on);
        if (on) showPicture(pic, row);
        return;
      }
      setPanel(r.p, on);
      moreLess(b, on);
      if (on && row) showPicture(pic, row);
      /* the look the button had open on the original page (data-rv-open-class, lovable-scraper-service) */
      var looks = [b].concat(Array.prototype.slice.call(b.querySelectorAll('[data-rv-open-class], [data-rv-open-text]'))).filter(function (x) {
        return x.hasAttribute('data-rv-open-class') || x.hasAttribute('data-rv-open-text');
      });
      looks.forEach(function (x) {
        if (x.hasAttribute('data-rv-open-class')) {
          if (x.__rvShut === undefined) x.__rvShut = (x.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !/^rv-/.test(c); }).join(' ');
          swapClass(x, on ? x.getAttribute('data-rv-open-class') : x.__rvShut);
        }
        if (x.hasAttribute('data-rv-open-text') && !x.children.length) {
          if (x.__rvShutText === undefined) x.__rvShutText = x.textContent;
          x.textContent = on ? x.getAttribute('data-rv-open-text') : x.__rvShutText;
        }
      });
      var sign = b.querySelector('[aria-hidden="true"]:last-child') || b.lastElementChild;
      if (turn && sign && !looks.length) sign.classList.toggle(turn, on);
    });
    return true;
  }

  /* ----- tab sets captured with every tab's panel (lovable-scraper-service): data-rv-tab="<set>:<k>" on each
     tab, data-rv-tabpanel="<set>:<k>" on what tab k shows, data-rv-tab-classes='{"g":"<set>","c":[…]}' on an
     element whose classes change with the tab, data-rv-tab-auto="<ms>" on a set that moves on by itself.
     The other buttons of an imported page read the same way (lovable-scraper-service switches.js: a row of years,
     of audiences, the portraits beside a quote — any buttons, whatever they are marked with) add:
     data-rv-tab-attrs='{"g":"<set>","a":{"<name>":[…]}}' on an element whose other attributes change with the
     button (null: none), data-rv-tab-step="<set>:<±1>" on an arrow that steps through the set (data-rv-tab-stop:
     it stops at the ends), and a set whose page opened with no button chosen has one more panel than buttons,
     shown until one is pressed. The same button can stand once in each panel copy: every copy is kept alike. */
  function tabKey(v) {
    v = String(v || '');
    var i = v.lastIndexOf(':');
    return { g: v.slice(0, i), k: +v.slice(i + 1) };
  }

  /* the classes this script adds (rv-…) are kept when an element takes another tab's classes */
  function swapClass(el, cls) {
    var own = (el.getAttribute('class') || '').split(/\s+/).filter(function (c) { return /^rv-/.test(c); });
    el.setAttribute('class', [String(cls || '')].concat(own).join(' ').trim());
  }

  function tabsOfSet(root, g) {
    var out = [];
    each(root.querySelectorAll('[data-rv-tab]'), function (t) { if (tabKey(t.getAttribute('data-rv-tab')).g === g) out.push(t); });
    return out;
  }
  function inHiddenPanel(el) { var p = el.closest('[data-rv-tabpanel][hidden]'); return !!p; }
  /* the set's tabs as the visitor has them: one per button, the copy in a panel on show */
  function shownTabs(root, g) {
    var by = {};
    tabsOfSet(root, g).forEach(function (t) {
      var k = tabKey(t.getAttribute('data-rv-tab')).k;
      if (!by[k] || (inHiddenPanel(by[k]) && !inHiddenPanel(t))) by[k] = t;
    });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return by[k]; });
  }
  function specOf(el, attr) {
    try { return JSON.parse(el.getAttribute(attr)); } catch (err) { return null; }   // not ours
  }

  /* how many states a set has, and which is on show (-1: none yet known) */
  function setSize(root, g) {
    var n = 0;
    each(root.querySelectorAll('[data-rv-tab],[data-rv-tabpanel]'), function (el) {
      var v = el.getAttribute(el.hasAttribute('data-rv-tab') ? 'data-rv-tab' : 'data-rv-tabpanel'), key = tabKey(v);
      if (key.g === g) n = Math.max(n, key.k + 1);
    });
    /* a set whose states differ only in looks (a strip the arrows slide: its place) */
    each(root.querySelectorAll('[data-rv-tab-classes],[data-rv-tab-attrs]'), function (el) {
      var c = specOf(el, 'data-rv-tab-classes'), a = specOf(el, 'data-rv-tab-attrs');
      if (c && String(c.g) === g && c.c) n = Math.max(n, c.c.length);
      if (a && String(a.g) === g && a.a) Object.keys(a.a).forEach(function (name) { if (a.a[name]) n = Math.max(n, a.a[name].length); });
    });
    return n;
  }
  function tabNow(root, g) {
    root.__rvTabNow = root.__rvTabNow || {};
    if (root.__rvTabNow[g] != null) return root.__rvTabNow[g];
    var k = -1;
    tabsOfSet(root, g).forEach(function (t) { if (k < 0 && t.getAttribute('aria-selected') === 'true' && !inHiddenPanel(t)) k = tabKey(t.getAttribute('data-rv-tab')).k; });
    if (k < 0) each(root.querySelectorAll('[data-rv-tabpanel]'), function (p) {
      var pk = tabKey(p.getAttribute('data-rv-tabpanel'));
      if (k < 0 && pk.g === g && !p.hasAttribute('hidden')) k = pk.k;
    });
    /* a set only arrows move opens on its first state */
    if (k < 0 && !tabsOfSet(root, g).length) k = 0;
    return k;
  }

  /* a set of an imported page's own buttons (switches.js), as against tabs */
  function plainSet(g) { return /^sw\d+$/.test(g); }

  function selectState(root, g, k) {
    var idHolder = null, shown = [], chosen = null;
    root.__rvTabNow = root.__rvTabNow || {};
    root.__rvTabNow[g] = k;
    var panels = [];
    each(root.querySelectorAll('[data-rv-tabpanel]'), function (p) { if (tabKey(p.getAttribute('data-rv-tabpanel')).g === g) panels.push(p); });
    panels.forEach(function (p) {
      if (tabKey(p.getAttribute('data-rv-tabpanel')).k === k) return;
      p.setAttribute('hidden', '');
      if (p.id && !idHolder) idHolder = p;
      /* a copy put away keeps its ids aside (switches.js), for the copy on show */
      if (plainSet(g)) each([p].concat(Array.prototype.slice.call(p.querySelectorAll('[id]'))), function (e) { if (e.id) { e.setAttribute('data-rv-id', e.id); e.removeAttribute('id'); } });
    });
    panels.forEach(function (p) {
      if (tabKey(p.getAttribute('data-rv-tabpanel')).k !== k) return;
      p.removeAttribute('hidden');
      shown.push(p);
      each([p].concat(Array.prototype.slice.call(p.querySelectorAll('[data-rv-id]'))), function (e) { if (e.hasAttribute('data-rv-id')) { e.id = e.getAttribute('data-rv-id'); e.removeAttribute('data-rv-id'); } });
    });
    var plain = plainSet(g);
    tabsOfSet(root, g).forEach(function (t) {
      var on = tabKey(t.getAttribute('data-rv-tab')).k === k, tab = !plain || t.getAttribute('role') === 'tab';
      if (on && !inHiddenPanel(t)) chosen = t;
      /* a tab is chosen with aria-selected and reached by the arrow keys; a plain button of an imported page keeps
         the attributes its page gave it (data-rv-tab-attrs, below) and its place in the Tab order */
      if (tab || t.hasAttribute('aria-selected')) t.setAttribute('aria-selected', on ? 'true' : 'false');
      if (tab) t.setAttribute('tabindex', on ? '0' : '-1');
    });
    /* the panel the tabs name by id (aria-controls) is the one on show */
    if (chosen && idHolder && shown.length === 1 && !shown[0].id && idHolder.id === chosen.getAttribute('aria-controls')) {
      shown[0].id = idHolder.id;
      idHolder.removeAttribute('id');
    }
    each(root.querySelectorAll('[data-rv-tab-classes]'), function (el) {
      var spec = specOf(el, 'data-rv-tab-classes');
      if (!spec || String(spec.g) !== g || !spec.c || typeof spec.c[k] !== 'string') return;
      swapClass(el, spec.c[k]);
    });
    each(root.querySelectorAll('[data-rv-tab-attrs]'), function (el) {
      var spec = specOf(el, 'data-rv-tab-attrs');
      if (!spec || String(spec.g) !== g || !spec.a) return;
      Object.keys(spec.a).forEach(function (name) {
        var v = spec.a[name];
        if (!v || !(k < v.length) || /^on/i.test(name) || /^(src|href|srcset|action|formaction)$/i.test(name) && v[k] && /^\s*javascript:/i.test(v[k])) return;
        if (v[k] === null) el.removeAttribute(name); else el.setAttribute(name, v[k]);
      });
    });
    /* what only some tabs have (the chosen tab's progress bar) */
    each(root.querySelectorAll('[data-rv-tab-only]'), function (el) {
      var spec = specOf(el, 'data-rv-tab-only');
      if (!spec || String(spec.g) !== g || !spec.k || !spec.k.indexOf) return;
      if (spec.k.indexOf(k) !== -1) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
    });
    return chosen;
  }
  function selectTab(root, tab, focus) {
    var key = tabKey(tab.getAttribute('data-rv-tab'));
    var chosen = selectState(root, key.g, key.k);
    if (focus) (chosen || tab).focus();
  }
  /* an arrow: the next (or previous) state, round the ends unless the set stops there */
  function stepSet(root, arrow) {
    var key = tabKey(arrow.getAttribute('data-rv-tab-step')), g = key.g, by = key.k > 0 ? 1 : -1;
    var n = setSize(root, g), tabs = shownTabs(root, g).length, now = tabNow(root, g);
    /* the set's own states: its buttons' (one more panel than buttons is how the page opened, never stepped back to) */
    var count = tabs || n;
    if (count < 2) return;
    var to;
    if (now < 0 || now >= count) to = by > 0 ? 0 : count - 1;
    else if (arrow.hasAttribute('data-rv-tab-stop')) to = Math.max(0, Math.min(count - 1, now + by));
    else to = (now + by + count) % count;
    if (to !== now) selectState(root, g, to);
  }

  function stillWanted() { return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /* A set the original switched as the pointer came onto a button (data-rv-tab-hover, lovable-scraper-service/
     switches.js — the five challenge cards of CIO Annual Conclave 2027 opening the one pointed at): the same here,
     on a device that points. ="back": the set goes back to how it opened as the pointer leaves its buttons. A
     press still chooses, as on a phone. */
  function hoverSets(root) {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    var opened = {}, backs = {};
    each(root.querySelectorAll('[data-rv-tab-hover]'), function (t) {
      var g = tabKey(t.getAttribute('data-rv-tab')).g;
      if (!(g in opened)) opened[g] = tabNow(root, g);
      t.addEventListener('mouseenter', function () {
        if (editing() || inHiddenPanel(t)) return;
        clearTimeout(backs[g]);
        if (tabNow(root, g) !== tabKey(t.getAttribute('data-rv-tab')).k) selectTab(root, t, false);
      });
      if (t.getAttribute('data-rv-tab-hover') !== 'back') return;
      t.addEventListener('mouseleave', function () {
        clearTimeout(backs[g]);
        backs[g] = setTimeout(function () {
          /* a set whose buttons are drawn again for each state: still on one of them is still on the set */
          if (tabsOfSet(root, g).some(function (x) { return !inHiddenPanel(x) && x.matches(':hover'); })) return;
          if (opened[g] >= 0 && tabNow(root, g) !== opened[g]) selectState(root, g, opened[g]);
        }, 120);
      });
    });
  }

  function tabSets(root) {
    if (editing() || root.__rvTabs) return;
    root.__rvTabs = true;
    each(root.querySelectorAll('[data-rv-tab]'), function (t) { t.__rvTabbed = true; });   // init() wires only tabs no set has
    /* a set with a tab chosen opens on it; one with none opens as its page was captured */
    var sets = {};
    each(root.querySelectorAll('[data-rv-tab]'), function (t) {
      var g = tabKey(t.getAttribute('data-rv-tab')).g;
      if (!(g in sets)) sets[g] = null;
      if (!sets[g] && t.getAttribute('aria-selected') === 'true' && !inHiddenPanel(t)) sets[g] = t;
    });
    Object.keys(sets).forEach(function (g) {
      if (sets[g]) selectTab(root, sets[g], false);
      else if (!plainSet(g)) selectTab(root, tabsOfSet(root, g)[0], false);
    });
    hoverSets(root);
    root.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || editing()) return;
      var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
      var arrow = t && t.closest ? t.closest('[data-rv-tab-step]') : null;
      if (arrow && root.contains(arrow)) {
        e.preventDefault();
        stepSet(root, arrow);
        return;
      }
      var tab = t && t.closest ? t.closest('[data-rv-tab]') : null;
      if (!tab || !root.contains(tab)) return;
      e.preventDefault();
      selectTab(root, tab, false);
      if (tab.__rvRestart) tab.__rvRestart();
    });
    root.addEventListener('keydown', function (e) {
      var tab = e.target && e.target.closest ? e.target.closest('[data-rv-tab]') : null;
      if (!tab || editing() || (plainSet(tabKey(tab.getAttribute('data-rv-tab')).g) && tab.getAttribute('role') !== 'tab')) return;
      var all = shownTabs(root, tabKey(tab.getAttribute('data-rv-tab')).g), i = all.indexOf(tab), to = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (i + 1) % all.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (i - 1 + all.length) % all.length;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = all.length - 1;
      if (to < 0) return;
      e.preventDefault();
      selectTab(root, all[to], true);
      if (all[to].__rvRestart) all[to].__rvRestart();
    });
    /* a set that moved on by itself does so here too: never while the visitor points at it or is in it, while a
       pop-up is open, while the page is not on show, or for visitors who asked for no motion */
    each(root.querySelectorAll('[data-rv-tab-auto]'), function (list) {
      var ms = parseInt(list.getAttribute('data-rv-tab-auto'), 10);
      var first = list.querySelector('[data-rv-tab]');
      if (!(ms >= 2000) || !first || !stillWanted()) return;
      var g = tabKey(first.getAttribute('data-rv-tab')).g;
      var area = list.closest('section, article, [aria-roledescription="carousel"]') || list.parentElement;
      var held = false, timer = null;
      area.addEventListener('mouseenter', function () { held = true; });
      area.addEventListener('mouseleave', function () { held = false; });
      function step() {
        if (held || document.hidden || area.contains(document.activeElement) || document.documentElement.hasAttribute('data-rv-modal') || editing()) return;
        var all = shownTabs(root, g), i = -1;
        all.forEach(function (t, j) { if (t.getAttribute('aria-selected') === 'true') i = j; });
        if (all.length > 1) selectTab(root, all[(i + 1) % all.length], false);
      }
      function restart() { clearInterval(timer); timer = setInterval(step, ms); }
      tabsOfSet(root, g).forEach(function (t) { t.__rvRestart = restart; });
      restart();
    });
  }

  /* ----- the other things an imported page's buttons did (lovable-scraper-service switches.js) -----
     data-rv-dialog-open="<id>" opens the pop-up copied beside it (data-rv-dialog="<id>", hidden): it is put at
     the end of the page while open (a box around it that moves would carry it away), its close button
     (data-rv-dialog-close), Escape and a click beside it shut it, and its arrows (data-rv-dialog-step) go to the
     pop-up of the next or previous button of the same row; data-rv-scroll="top|#id" scrolls there;
     data-rv-replay plays its section's animations again; data-rv-float (a floating "Back to top") shows once the
     page is scrolled. */
  var openPop = null;
  function popRow(opener) {
    var box = opener.closest('section, article, [data-rv-wrap]') || opener.parentElement;
    return Array.prototype.filter.call(box.querySelectorAll('[data-rv-dialog-open]'), function (b) { return !inHiddenPanel(b); });
  }
  function closePop() {
    if (!openPop) return;
    var p = openPop;
    openPop = null;
    p.pop.setAttribute('hidden', '');
    document.documentElement.removeAttribute('data-rv-modal');
    if (p.opener && p.opener.isConnected && p.opener.focus) p.opener.focus({ preventScroll: true });
  }
  function showPop(root, opener) {
    var id = opener.getAttribute('data-rv-dialog-open'), pop = null;
    each(root.querySelectorAll('[data-rv-dialog]'), function (d) { if (!pop && d.getAttribute('data-rv-dialog') === id) pop = d; });
    if (!pop) return false;
    closePop();
    if (pop.parentNode !== root) root.appendChild(pop);
    pop.removeAttribute('hidden');
    document.documentElement.setAttribute('data-rv-modal', '');
    openPop = { pop: pop, opener: opener, root: root };
    var first = pop.querySelector('[data-rv-dialog-close], button, [href], [tabindex]:not([tabindex="-1"])');
    if (first && first.focus) first.focus({ preventScroll: true });
    return true;
  }
  function replay(btn) {
    var box = btn.closest('section, article, [data-rv-wrap]') || btn.parentElement;
    if (!box || !box.getAnimations) return;
    box.getAnimations({ subtree: true }).forEach(function (a) {
      var t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      if (!t || !(t.endTime < Infinity)) return;
      try { a.cancel(); a.play(); } catch (err) { /* an animation the browser will not restart */ }
    });
  }
  function pressedButtons(root) {
    if (editing() || root.__rvPressed) return;
    root.__rvPressed = true;
    root.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || editing()) return;
      var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
      if (!t || !t.closest) return;
      if (openPop && openPop.pop.contains(t)) {
        var x = t.closest('[data-rv-dialog-close]'), step = t.closest('[data-rv-dialog-step]');
        if (x) { e.preventDefault(); closePop(); return; }
        if (step) {
          e.preventDefault();
          var row = popRow(openPop.opener), i = row.indexOf(openPop.opener), by = +step.getAttribute('data-rv-dialog-step') > 0 ? 1 : -1;
          if (i >= 0 && row.length > 1) showPop(root, row[(i + by + row.length) % row.length]);
          return;
        }
        /* a click beside the pop-up: on its backdrop, not on what is in it */
        var inner = openPop.pop.firstElementChild;
        if (t === openPop.pop || (t === inner && inner && inner.children.length)) { e.preventDefault(); closePop(); }
        return;
      }
      var opener = t.closest('[data-rv-dialog-open]');
      if (opener && root.contains(opener)) { if (showPop(root, opener)) e.preventDefault(); return; }
      var to = t.closest('[data-rv-scroll]');
      if (to && root.contains(to)) {
        var v = to.getAttribute('data-rv-scroll'), target = v === 'top' ? root : (/^#[\w-]+$/.test(v) ? document.getElementById(v.slice(1)) : null);
        if (target) { e.preventDefault(); if (v === 'top') window.scrollTo({ top: 0, behavior: stillWanted() ? 'smooth' : 'auto' }); else scrollToBlock(root, target); }
        return;
      }
      var again = t.closest('[data-rv-replay]');
      if (again && root.contains(again)) { e.preventDefault(); replay(again); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openPop && openPop.root === root) closePop(); });
    /* a floating button its page showed once scrolled ("Back to top"): the same here, past most of a window */
    var floats = root.querySelectorAll('[data-rv-float]');
    if (!floats.length) return;
    function place() {
      var on = window.pageYOffset > window.innerHeight * 0.6;
      each(floats, function (f) { if (on) f.removeAttribute('hidden'); else f.setAttribute('hidden', ''); });
    }
    window.addEventListener('scroll', place, { passive: true });
    place();
  }

  /* A summary whose height the page's script measured and wrote on it (style="height:25px", for its text at
     the width it was captured at) and that shows a few lines at most (line-clamp): it takes its own height, or
     its text is cut on a narrower screen. */
  function freeMeasured(root) {
    if (editing()) return;
    each(root.querySelectorAll('[style*="height"][class*="transition-[height]"]'), function (el) {
      if (!/(^|;)\s*height\s*:\s*[\d.]+px/.test(el.getAttribute('style') || '')) return;
      var only = el.children.length === 1 ? el.firstElementChild : null;
      if (only && /(^|\s)line-clamp-\d/.test(only.getAttribute('class') || '')) el.style.height = 'auto';
    });
  }

  /* A button the page's script opened a sign-up form with — no link, nothing else of ours on it — and named
     like one: it opens the event's own form (data-register-cta, rv-forms.js) */
  var SIGNUP = /^(apply( now| to join| here)?|register( now| here)?|request (an |your )?invit(e|ation)|book (now|your (seat|place|spot))|reserve (your )?(seat|place|spot)|express (your )?interest|sign up|enrol+( now)?)\b/i;
  function signUpButtons(root) {
    if (editing()) return;
    each(root.querySelectorAll('button'), function (b) {
      if (b.hasAttribute('aria-expanded') || b.hasAttribute('aria-controls') || b.hasAttribute('aria-haspopup') || b.hasAttribute('role') ||
          b.hasAttribute('data-rv-form') || b.hasAttribute('data-register-cta') || b.getAttribute('type') === 'submit' ||
          b.closest('form, [data-rv-form-root], [data-rv-carousel]')) return;
      var text = (b.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length <= 40 && SIGNUP.test(text)) b.setAttribute('data-register-cta', '');
    });
  }

  function closeMenu(root) {
    each(root.querySelectorAll('.rv-menu'), function (m) {
      var bar = m.parentNode;
      bar.removeChild(m);
      if (bar.__rvSolid) bar.__rvSolid();
    });
  }

  /* what the phone menu lists: the bar's buttons that lead to sections, else its own links (a page whose menu
     is plain links, hidden on a phone behind the menu button) */
  function menuItems(root, bar) {
    var items = menuButtons(root);
    if (items.length) return items;
    var out = [], seen = {};
    each(bar.querySelectorAll('nav a[href]'), function (a) {
      var text = (a.textContent || '').replace(/\s+/g, ' ').trim(), key = a.getAttribute('href') + '|' + text;
      if (!text || a.closest('.rv-menu') || seen[key]) return;
      seen[key] = true;
      out.push(a);
    });
    return out;
  }

  function toggleMenu(root, btn) {
    var bar = btn.closest('header, nav');
    if (!bar) return false;
    if (bar.querySelector('.rv-menu')) { closeMenu(root); return true; }
    var items = menuItems(root, bar.closest('header') || bar);
    if (!items.length) return false;
    var menu = document.createElement('div');
    menu.className = 'rv-menu';
    items.forEach(function (b) {
      var copy = b.cloneNode(true);
      copy.__rvCopyOf = b;
      menu.appendChild(copy);
    });
    if (getComputedStyle(bar).position === 'static') bar.style.position = 'relative';
    bar.appendChild(menu);
    bar.classList.add('rv-bar-solid');
    return true;
  }

  function pageBackground(el) {
    for (; el; el = el.parentElement) {
      var bg = getComputedStyle(el).backgroundColor;
      if (alpha(bg) >= 0.9) return bg;
    }
    return '#fff';
  }

  /* a bar with no background of its own gets the page's once the visitor has scrolled */
  function watchBars(root) {
    root.style.setProperty('--rv-bar-bg', pageBackground(root));
    if (editing()) return;
    each(root.querySelectorAll('.rv-bar, .rv-bar-clear'), function (bar) {
      if (bar.__rvSolid) return;
      var clear = alpha(getComputedStyle(bar).backgroundColor) < 0.1;
      bar.__rvSolid = function () {
        bar.classList.toggle('rv-bar-solid', !!bar.querySelector('.rv-menu') || (clear && window.pageYOffset > 24));
      };
      window.addEventListener('scroll', bar.__rvSolid, { passive: true });
      bar.__rvSolid();
    });
  }

  /* The top bar's look once the visitor has scrolled, as the page's script gave it (data-rv-scrolled-class,
     read by lovable-scraper-service with the page scrolled): every element of the bar whose classes changed
     takes them past the first few pixels, and its first classes again at the top. */
  function scrolledBars(root) {
    if (editing() || root.__rvScrolled) return;
    var els = root.querySelectorAll('[data-rv-scrolled-class]');
    if (!els.length) return;
    root.__rvScrolled = true;
    each(els, function (el) {
      el.__rvTopClass = (el.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !/^rv-/.test(c); }).join(' ');
    });
    var was = null;
    function sync() {
      var on = window.pageYOffset > 24;
      if (on === was) return;
      was = on;
      each(els, function (el) { swapClass(el, on ? el.getAttribute('data-rv-scrolled-class') : el.__rvTopClass); });
    }
    window.addEventListener('scroll', sync, { passive: true });
    sync();
  }

  /* A top bar on show, fixed over the page with no background of its own, imported before its scrolled look
     was read: it gets the page's background once the visitor has scrolled (rv-bar-clear, watchBars), so its
     links are not drawn over the content. */
  function clearBars(root) {
    if (editing() || root.querySelector('[data-rv-scrolled-class]')) return;
    each(root.querySelectorAll('header, nav, [role="banner"]'), function (h) {
      var top = null;
      for (var el = h; el && el !== root; el = el.parentElement) {
        var p = getComputedStyle(el).position;
        if (p === 'fixed' || p === 'sticky') top = el;
      }
      if (!top || top.classList.contains('rv-bar') || top.classList.contains('rv-bar-clear')) return;
      var cs = getComputedStyle(top), r = top.getBoundingClientRect();
      if (r.top > 1 || !r.height || r.height >= window.innerHeight / 2 || cs.visibility !== 'visible' || cs.opacity === '0' || !hasContent(top)) return;
      if (alpha(cs.backgroundColor) >= 0.1 || alpha(getComputedStyle(h).backgroundColor) >= 0.1) return;
      top.classList.add('rv-bar-clear');
    });
  }

  function behave(root) {
    if (root.__rvBehaves) return;
    root.__rvBehaves = true;
    root.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || editing()) return;
      var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
      /* a link of the bar's own, from the menu opened on a phone: it goes where it goes, and the menu shuts */
      if (t && t.closest && t.closest('.rv-menu a[href]')) { setTimeout(function () { closeMenu(root); }, 0); return; }
      var btn = t && t.closest ? t.closest('button, [role="button"], [role="link"], a:not([href])') : null;
      if (!btn || !root.contains(btn)) return;
      /* the bar's menu button, unless the menu it names came with the page (then it opens like any row) */
      if (inBar(btn) && /menu/i.test(btn.getAttribute('aria-label') || btn.textContent || '') && !(btn.getAttribute('aria-controls') && panelOf(btn))) {
        if (toggleMenu(root, btn)) {
          e.preventDefault();
          if (btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', btn.closest('header, nav').querySelector('.rv-menu') ? 'true' : 'false');
        }
        return;
      }
      if (btn.hasAttribute('aria-expanded')) { if (toggleRow(root, btn)) e.preventDefault(); return; }
      if (!inBar(btn)) return;
      var to = targetFor(root, btn);
      if (!to) return;
      e.preventDefault();
      closeMenu(root);
      scrollToBlock(root, to);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(root); });
  }

  /* Shows what is still invisible in the normal flow. An invisible element that is positioned out of the flow
     is a closed menu or overlay: it and everything in it stay as they are — except the site's top bar and
     a whole-screen backdrop picture (topBar, backdrop above). */
  function showStuck(el, parentHidden) {
    each(el.children, function (c) {
      if (/^(STYLE|SCRIPT|TEMPLATE)$/.test(c.tagName) || c.hasAttribute('hidden')) return;
      /* what screen readers pass over stays as it is — save the words of a heading split up for its motion,
         which the heading's own label reads out but the eye still needs */
      if (c.getAttribute('aria-hidden') === 'true') {
        if (!parentHidden) each([c].concat(Array.prototype.slice.call(c.children)), function (w) {
          if (!w.hasAttribute('data-rv-motion') && slidOut(w, getComputedStyle(w))) settle(w, 'rv-shown');
        });
        return;
      }
      /* a row's text closed by its grid row (grid-rows-[0fr] opacity-0) is a closed panel, not content stuck unseen:
         left as it is, so it fades in as it opens (toggleRow) */
      if (/(^|\s)grid-rows-\[0fr\](\s|$)/.test(c.getAttribute('class') || '')) return;
      /* what a button of a set shows in each of its states (a closed card's words faded out while another is
         chosen: CIO Annual Conclave's five challenges, 18 Dec 2026) and a row's text closed at no height are the
         page's own choice too */
      if (c.matches('[data-rv-tab], [aria-pressed], [role="tab"]') || (c.style && c.style.height === '0px')) return;
      var cs = getComputedStyle(c);
      if (cs.display === 'none') return;
      var hidden = cs.visibility !== 'visible';
      /* held at the start of its own motion (playMotion), which ends where the markup has it */
      if (c.hasAttribute('data-rv-motion') || c.hasAttribute('data-rv-class-in')) { showStuck(c, hidden); return; }
      if (cs.opacity === '0' || (hidden && !parentHidden)) {
        if (cs.position === 'absolute' || cs.position === 'fixed') {
          if (topBar(c, cs)) settle(c, 'rv-bar');
          else if (backdrop(c, cs)) settle(c, 'rv-shown');
          else return;
          hidden = false;
        } else if (hasContent(c) && !shownOnHover(c) && !moving(c)) { settle(c, 'rv-shown'); hidden = false; }
      } else if (slidOut(c, cs)) settle(c, 'rv-shown');
      showStuck(c, hidden);
    });
  }

  /* ---------- imported pages: the original's motion (data-rv-motion) ----------
     { on: 'load' | 'view', v: { m: margin, t: share, u: levels up }, a: [entrance], l: [loop],
       s: { property: [[place, value], …] } }, an entrance or loop being { k: keyframes, d: ms, w: delay ms,
     e: easing, i: times or 'inf', r: direction }; v says what the original page watched to set a "view" entrance
     off — the element itself or the container u levels up — and how far into the window. A motion tied to the
     scroll is told by how far the page has scrolled past the element's top, in pixels — measured on its place in
     the page, whatever its motion does to it (lovable-scraper-service measures it the same way). */
  var motionStarted = false;
  var NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

  function placeInWindow(el) {
    var top = 0;
    for (var e = el; e; e = e.offsetParent) top += e.offsetTop || 0;
    return window.pageYOffset - top;
  }

  /* between two values of the same shape, number by number; else the nearer one */
  function between(a, b, t) {
    var na = String(a).match(NUMBER) || [], nb = String(b).match(NUMBER) || [];
    if (na.length !== nb.length || String(a).replace(NUMBER, '#') !== String(b).replace(NUMBER, '#')) return t < 0.5 ? a : b;
    var i = 0;
    return String(b).replace(NUMBER, function () {
      var x = parseFloat(na[i]), y = parseFloat(nb[i]);
      i++;
      return String(Math.round((x + (y - x) * t) * 10000) / 10000);
    });
  }

  function valueAt(samples, p) {
    if (!samples || !samples.length) return null;
    if (p <= samples[0][0]) return samples[0][1];
    for (var i = 1; i < samples.length; i++) {
      if (p <= samples[i][0]) {
        var a = samples[i - 1], b = samples[i];
        return between(a[1], b[1], b[0] === a[0] ? 1 : (p - a[0]) / (b[0] - a[0]));
      }
    }
    return samples[samples.length - 1][1];
  }

  function motionRun(el, x, times) {
    var opts = { duration: x.d || 0, delay: x.w || 0, easing: x.e || 'linear', fill: times === 1 ? 'both' : 'none', iterations: times, direction: x.r || 'normal' };
    var a = null;
    try { a = el.animate(x.k, opts); } catch (err) {
      /* an easing this browser does not know: the same motion, eased its own way */
      try {
        opts.easing = 'ease-out';
        a = el.animate(x.k.map(function (f) { var o = {}; for (var k in f) if (k !== 'easing') o[k] = f[k]; return o; }), opts);
      } catch (err2) { return null; }
    }
    a.pause();
    return a;
  }

  function runOnce(a) {
    a.play();
    a.finished.then(function () { a.cancel(); }, function () { /* cancelled */ });
  }

  /* what is watched for coming into view: an element held outside a frame that clips it (a word below its line)
     never meets the window itself, so its frame is watched instead */
  function watchedFor(el) {
    var p = el.parentElement;
    if (!p) return el;
    var cs = getComputedStyle(p);
    if (!/hidden|clip/.test(cs.overflowX + ' ' + cs.overflowY)) return el;
    var a = el.getBoundingClientRect(), b = p.getBoundingClientRect();
    var w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 1 && h > 1 ? el : p;
  }

  /* one watcher per margin and share an element must come into view by (as the original page watched it:
     m.v, { m: margin, t: share }); without a record of it, a little way into the window */
  var motionWatchers = {};
  function motionWatcher(how) {
    var margin = how && typeof how.m === 'string' && how.m ? how.m : '0px 0px -8% 0px';
    var share = how && how.t > 0 && how.t <= 1 ? how.t : 0;
    var key = margin + '|' + share;
    if (motionWatchers[key]) return motionWatchers[key];
    var io;
    try {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting || en.intersectionRatio < share) return;
          io.unobserve(en.target);
          (en.target.__rvMotionWaiting || []).forEach(runOnce);
          en.target.__rvMotionWaiting = null;
        });
      }, { rootMargin: margin, threshold: share });
    } catch (err) { return how ? motionWatcher(null) : null; }   // a margin this browser cannot read
    return (motionWatchers[key] = io);
  }

  /* one watcher per margin and share, for what starts as it comes into view (m.v as the copier read it: the
     container the page watched, up u levels) */
  var viewWatchers = {};
  function whenInView(el, how, go) {
    var by = el;
    if (how && how.u > 0) for (var up = 0; up < how.u && by.parentElement; up++) by = by.parentElement;
    var margin = how && typeof how.m === 'string' && how.m ? how.m : '0px 0px -8% 0px';
    var share = how && how.t > 0 && how.t <= 1 && by.offsetHeight * how.t <= window.innerHeight * 0.8 ? how.t : 0;
    var key = margin + '|' + share, io = viewWatchers[key];
    if (!io) {
      try {
        io = viewWatchers[key] = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting || en.intersectionRatio < share) return;
            io.unobserve(en.target);
            (en.target.__rvInView || []).forEach(function (f) { f(); });
            en.target.__rvInView = null;
          });
        }, { rootMargin: margin, threshold: share });
      } catch (err) { if (how) return whenInView(el, null, go); go(); return; }
    }
    by.__rvInView = (by.__rvInView || []).concat([go]);
    io.observe(by);
  }

  /* A number the original counted up as it came into view (data-rv-count, lovable-scraper-service: { d: ms, f: where
     it began, v: where it was watched from }) — CIO Annual Conclave's "58%" rising from 0 — counted again, eased out
     as it was; the page keeps the number as it ends (the editor, a search engine, a visitor who asked for less
     motion). Its words around it, and the way it is written (1,200 / 1,20,000 / 4.5), stay as they are. */
  var pendingCounts = [];
  function countUps(root) {
    each(root.querySelectorAll('[data-rv-count]'), function (el) {
      var spec;
      try { spec = JSON.parse(el.getAttribute('data-rv-count')); } catch (err) { return; }
      if (!spec || typeof spec !== 'object') return;
      var node = null, walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (!node && walker.nextNode()) if (/\d/.test(walker.currentNode.nodeValue)) node = walker.currentNode;
      if (!node) return;
      var text = node.nodeValue, m = /\d[\d,]*(?:\.\d+)?/.exec(text);
      if (!m) return;
      var raw = m[0], to = parseFloat(raw.replace(/,/g, '')), from = +spec.f || 0;
      if (!(to > from)) return;
      var dec = (raw.split('.')[1] || '').length, grouped = raw.indexOf(',') !== -1, local = /\d,\d\d,\d{3}/.test(raw) ? 'en-IN' : 'en-US';
      var ms = Math.max(200, Math.min(+spec.d || 1200, 6000));
      function show(v) {
        var n = v.toFixed(dec);
        if (grouped) { var parts = n.split('.'); n = Number(parts[0]).toLocaleString(local) + (parts[1] ? '.' + parts[1] : ''); }
        node.nodeValue = text.slice(0, m.index) + n + text.slice(m.index + raw.length);
      }
      function done() { node.nodeValue = text; }
      show(from);
      pendingCounts.push(done);
      whenInView(el, spec.v && typeof spec.v === 'object' ? spec.v : null, function () {
        var t0 = null;
        function step(now) {
          if (t0 === null) t0 = now;
          var p = Math.min(1, (now - t0) / ms);
          if (p < 1) { show(from + (to - from) * (1 - Math.pow(1 - p, 3))); requestAnimationFrame(step); } else done();
        }
        requestAnimationFrame(step);
      });
    });
  }

  /* A block the original brought in by giving it a class as it came into view (data-rv-class-in = { c: the classes,
     v: where it was watched from } — CIO Annual Conclave's .reveal-block given "is-visible", its stylesheet fading
     it up): the classes taken away now, with no transition, and given back as it comes into view, so the page's
     own transition plays. The markup keeps them (the editor, a search engine, no script). */
  var pendingClasses = [];
  function classReveals(root) {
    var held = [];
    each(root.querySelectorAll('[data-rv-class-in]'), function (el) {
      var spec;
      try { spec = JSON.parse(el.getAttribute('data-rv-class-in')); } catch (err) { return; }
      var cls = spec && typeof spec.c === 'string' ? spec.c.split(/\s+/).filter(Boolean) : [];
      if (!cls.length || !cls.every(function (c) { return el.classList.contains(c); })) return;
      var tr = el.style.transition;
      el.style.transition = 'none';
      cls.forEach(function (c) { el.classList.remove(c); });
      held.push([el, tr]);
      function back() { cls.forEach(function (c) { el.classList.add(c); }); }
      pendingClasses.push(back);
      whenInView(el, spec.v && typeof spec.v === 'object' ? spec.v : null, back);
    });
    if (!held.length) return;
    void root.offsetHeight;   // taken away as they are, before their transitions come back
    held.forEach(function (h) { h[0].style.transition = h[1]; });
  }

  function playMotion(root, runs) {
    var tied = [], waiting = [];
    var watch = 'IntersectionObserver' in window;
    /* the root's own motion too: a section copied onto another website is its own root (editor-dev-export.js) —
       a page of ours is one wrapper that has none */
    var els = Array.prototype.slice.call(root.querySelectorAll('[data-rv-motion]'));
    if (root.hasAttribute('data-rv-motion')) els.unshift(root);
    each(els, function (el) {
      var m;
      try { m = JSON.parse(el.getAttribute('data-rv-motion')); } catch (err) { return; }
      if (!m || typeof m !== 'object') return;
      var held = (m.a || []).map(function (x) { return x && x.k ? motionRun(el, x, 1) : null; }).filter(Boolean);
      (m.l || []).forEach(function (x) {
        var a = x && x.k ? motionRun(el, x, x.i === 'inf' ? Infinity : (+x.i || 1)) : null;
        if (a) a.play();
      });
      if (held.length) {
        runs.push.apply(runs, held);
        if (m.on !== 'view' || !watch) held.forEach(runOnce);
        else waiting.push({ el: el, held: held, how: m.v && typeof m.v === 'object' ? m.v : null });
      }
      if (m.s && typeof m.s === 'object') { el.__rvMotionTied = m.s; tied.push(el); }
    });
    /* read once every element is held at its start: the container the page watched, the element itself, or —
       with no record of either — the element, or its frame when it is held outside it */
    waiting.forEach(function (x) {
      var by = x.el, how = x.how;
      if (how && how.u > 0) for (var up = 0; up < how.u && by.parentElement; up++) by = by.parentElement;
      else if (!how) by = watchedFor(x.el);
      /* a share of something taller than the window can hold (a section grown long on a phone) would never
         come: it starts on its first pixel instead */
      if (how && how.t > 0 && by.offsetHeight * how.t > window.innerHeight * 0.8) how = { m: how.m, t: 0 };
      var io = motionWatcher(how);
      if (!io) { x.held.forEach(runOnce); return; }
      by.__rvMotionWaiting = (by.__rvMotionWaiting || []).concat(x.held);
      io.observe(by);
    });
    if (!tied.length) return;
    var queued = false;
    function draw() {
      queued = false;
      /* every place read before any value is written: one layout per frame */
      var at = tied.map(placeInWindow);
      tied.forEach(function (el, i) {
        for (var k in el.__rvMotionTied) {
          var v = valueAt(el.__rvMotionTied[k], at[i]);
          if (v != null) el.style.setProperty(k, v);
        }
      });
    }
    function ask() { if (!queued) { queued = true; requestAnimationFrame(draw); } }
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    draw();
  }

  /* ---------- imported pages: sections the original pinned (data-rv-pin) ----------
     A section the original held still in the window for a stretch of the scroll (GSAP ScrollTrigger's pin) while
     what is in it moved with the scroll: panels taking turns, a row of cards sliding sideways, a picture growing to
     fill the window. lovable-scraper-service recorded it: on the pin's wrapper (.pin-spacer), data-rv-pin =
     { d: how long it holds, in thousandths of the unit — the window's height, or its width with u: "w"; t: how far
     down the window it holds, in thousandths of its height; c: the unit as captured, px; w: the narrowest window
     it was pinned at (none: every width) }, and on each element in it that moves, in data-rv-motion, p: { property:
     [[place, value], …] }, pt: [[place, words], …], pc: [[place, classes], …], a place being how far the scroll is
     past the pin's start, in thousandths of the unit.
     The markup has the wrapper laying nothing out (display: contents) and what moves at its first state: so the
     section reads complete in the editor, with no script, on a window narrower than w and for a visitor who asked
     for less motion (the original does not pin for them either) — there what moves is let go to the page's own
     CSS: its place and size as the page lays it out, shown (opacity, clip-path, filter) as at its end.
     Where it pins, the wrapper is given the section's height and the hold, the section sticks at the top of the
     window (position: sticky — a box around it that clips with overflow: hidden is made to clip with
     overflow: clip instead, which does not stop it sticking), and what moves is drawn at each scroll. A browser
     where it does not stick after all gets the unpinned page, never an empty stretch. */
  var PIN_SHOWN = { opacity: 1, 'clip-path': 1, filter: 1 };
  var PIN_PX = /(-?(?:\d+\.?\d*|\.\d+))px/g;

  function pinScaled(v, k) {
    return k === 1 ? v : String(v).replace(PIN_PX, function (all, n) { return Math.round(parseFloat(n) * k * 100) / 100 + 'px'; });
  }
  function pinStep(steps, q) {
    var v = steps[0][1];
    for (var i = 1; i < steps.length && steps[i][0] <= q; i++) v = steps[i][1];
    return v;
  }
  function pinMoving(el) {
    var out = [];
    each([el].concat(Array.prototype.slice.call(el.querySelectorAll('[data-rv-motion]'))), function (e) {
      var m;
      try { m = JSON.parse(e.getAttribute('data-rv-motion')); } catch (err) { return; }
      if (m && typeof m === 'object' && (m.p || m.pt || m.pc)) out.push({ el: e, m: m });
    });
    return out;
  }
  /* the boxes around a pinned section that clip with overflow: hidden (which would stop it sticking): made to clip
     with overflow: clip; a box that really scrolls is left, and the section not pinned */
  function pinUnclip(x) {
    x.unclipped = [];
    var html = getComputedStyle(document.documentElement);
    var bodyIsWindow = html.overflowX === 'visible' && html.overflowY === 'visible';   // the body's overflow is the window's then
    for (var a = x.sp.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      if (a === document.body && bodyIsWindow) break;
      var cs = getComputedStyle(a), ox = cs.overflowX, oy = cs.overflowY;
      if (!/hidden|auto|scroll/.test(ox + ' ' + oy)) continue;
      /* auto beside hidden was written visible (CSS turns it to auto) — unless the box does scroll that way */
      var nx = ox === 'hidden' ? 'clip' : ox === 'auto' && oy === 'hidden' && a.scrollWidth <= a.clientWidth + 1 ? 'visible' : ox;
      var ny = oy === 'hidden' ? 'clip' : oy === 'auto' && ox === 'hidden' && a.scrollHeight <= a.clientHeight + 1 ? 'visible' : oy;
      if (/auto|scroll/.test(nx + ' ' + ny) || !pinClipWorks()) { pinReclip(x); return false; }
      x.unclipped.push([a, a.style.overflowX, a.style.overflowY]);
      a.style.overflowX = nx;
      a.style.overflowY = ny;
    }
    return true;
  }
  function pinReclip(x) {
    (x.unclipped || []).forEach(function (u) { u[0].style.overflowX = u[1]; u[0].style.overflowY = u[2]; });
    x.unclipped = [];
  }
  var pinClip = null;
  function pinClipWorks() {
    if (pinClip === null) pinClip = !!(window.CSS && CSS.supports && CSS.supports('overflow-x', 'clip'));
    return pinClip;
  }

  function playPins(root, still) {
    var pins = [];
    each(root.querySelectorAll('[data-rv-pin]'), function (sp) {
      var cfg;
      try { cfg = JSON.parse(sp.getAttribute('data-rv-pin')); } catch (err) { return; }
      var el = sp.firstElementChild;
      if (!cfg || typeof cfg !== 'object' || !(cfg.d > 0) || !el) return;
      pins.push({
        sp: sp, el: el, cfg: cfg, moving: pinMoving(el), on: null, last: null,
        mq: cfg.w > 0 && window.matchMedia ? window.matchMedia('(min-width: ' + cfg.w + 'px)') : null
      });
    });
    if (!pins.length) return;
    var vw = -1, vh = 0;

    function off(x) {
      x.sp.style.height = '';
      x.sp.style.display = 'contents';
      x.el.style.position = '';
      x.el.style.top = '';
      pinReclip(x);
      x.moving.forEach(function (t) {
        var p = t.m.p || {};
        for (var k in p) {
          if (PIN_SHOWN[k]) t.el.style.setProperty(k, p[k][p[k].length - 1][1]);
          else t.el.style.removeProperty(k);
        }
      });
      x.last = null;
    }
    function layout() {
      /* a phone's bar coming and going changes the window's height a little as the visitor scrolls: the hold
         keeps its length then */
      if (window.innerWidth !== vw || Math.abs(window.innerHeight - vh) > vh * 0.2) { vw = window.innerWidth; vh = window.innerHeight; }
      pins.forEach(function (x) {
        var on = !still && !x.broken && (!x.mq || x.mq.matches);
        if (on && x.on !== true && !pinUnclip(x)) { on = false; x.broken = true; }
        if (!on) { if (x.on !== false) off(x); x.on = false; return; }
        x.on = true;
        x.unit = x.cfg.u === 'w' ? vw : vh;
        x.len = x.cfg.d / 1000 * x.unit;
        x.k = x.cfg.c > 0 ? x.unit / x.cfg.c : 1;
        x.top = Math.round((x.cfg.t || 0) / 1000 * vh);
        x.sp.style.display = 'block';
        x.el.style.position = 'sticky';
        x.el.style.top = x.top + 'px';
        x.sp.style.height = Math.round(x.el.offsetHeight + x.len) + 'px';
        x.last = null;
      });
      draw();
    }
    var queued = false;
    function draw() {
      queued = false;
      var y = window.pageYOffset;
      /* every place read before anything is written: one layout per frame */
      var at = pins.map(function (x) { return x.on ? [x.sp.getBoundingClientRect().top + y, x.el.getBoundingClientRect().top] : null; });
      var again = false;
      pins.forEach(function (x, i) {
        if (!x.on) return;
        var into = y - (at[i][0] - x.top);
        /* held where it should be: else this browser does not keep it, and the page is shown unpinned */
        if (into > 8 && into < x.len - 8 && Math.abs(at[i][1] - x.top) > 3) { x.broken = true; again = true; return; }
        var q = Math.round(into / x.unit * 1000);
        if (q === x.last) return;
        x.last = q;
        x.moving.forEach(function (t) {
          var m = t.m;
          for (var k in m.p) {
            var v = valueAt(m.p[k], q);
            /* important: the rules the page keeps for visitors who asked for no motion, applied here to show what an
               import caught hidden (settledCss), would otherwise hold it at its end */
            if (v != null) t.el.style.setProperty(k, pinScaled(v, x.k), 'important');
          }
          if (m.pt && !t.el.children.length) {
            var words = pinStep(m.pt, q);
            if (t.el.textContent !== words) t.el.textContent = words;
          }
          if (m.pc) {
            var cls = pinStep(m.pc, q);
            if (ownClasses(t.el).join(' ') !== cls.split(/\s+/).filter(Boolean).join(' ')) swapClass(t.el, cls);
          }
        });
      });
      if (again) layout();
    }
    function ask() { if (!queued) { queued = true; requestAnimationFrame(draw); } }
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', layout);
    pins.forEach(function (x) {
      if (x.mq && x.mq.addEventListener) x.mq.addEventListener('change', layout);
      /* pictures and fonts arriving change the section's height, and with it the wrapper's */
      if (window.ResizeObserver) new ResizeObserver(function () {
        if (x.on && Math.abs(x.sp.offsetHeight - x.el.offsetHeight - x.len) > 1) x.sp.style.height = Math.round(x.el.offsetHeight + x.len) + 'px';
      }).observe(x.el);
    });
    layout();
  }

  /* Plays the motion of every imported page here, once for each. Never while editing: the editor shows each element
     as its motion ends, and does not mark the page as started (that mark would be saved with it). A page of ours has
     one imported part; another website with sections copied from one has a part per section, and may put one in
     after the rest (editor-dev-export.js): each plays when it comes. */
  var motionRuns = [], motionPrint = false;
  function startMotion() {
    if (editing()) return;
    var roots = Array.prototype.filter.call(document.querySelectorAll('.rv-imported'), function (r) {
      return !r.__rvMotion && !(r.parentElement && r.parentElement.closest('.rv-imported'));
    });
    if (!roots.length) return;
    each(roots, function (r) { r.__rvMotion = true; });
    var still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var allowed = !!Element.prototype.animate && !still;
    var runs = [];
    var watch = 'IntersectionObserver' in window;
    if (allowed) each(roots, function (root) { playMotion(root, runs); });
    if (!still && watch) each(roots, function (root) { countUps(root); classReveals(root); });
    each(roots, function (root) { playPins(root, still); });
    /* a printed page shows everything as it ends */
    if (!motionPrint && (runs.length || pendingCounts.length || pendingClasses.length)) {
      motionPrint = true;
      window.addEventListener('beforeprint', function () {
        motionRuns.forEach(function (a) { try { if (a.playState !== 'idle') a.finish(); } catch (err) { /* already done */ } });
        pendingCounts.concat(pendingClasses).forEach(function (f) { f(); });
      });
    }
    motionRuns.push.apply(motionRuns, runs);
    if (motionStarted) return;
    motionStarted = true;
    /* the hold the page was served with (api.js MOTION_HOLD) ends in the same step as the motion's own begins */
    document.documentElement.setAttribute('data-rv-motion-ready', '');
  }

  function settleImported() {
    var roots = document.querySelectorAll('.rv-imported');
    if (!roots.length) return;
    startMotion();
    var st = document.querySelector('style[data-rv-settled]');
    if (!st) {
      st = document.createElement('style');
      st.setAttribute('data-rv-settled', '');
      document.head.appendChild(st);
    }
    var css = settledCss();
    if (st.textContent !== css) st.textContent = css;
    // once the rules above have applied and the page's own entrance animations have started
    setTimeout(function () {
      each(roots, function (root) {
        if (!root.isConnected) return;
        removeBadges(root);
        liftCurtains(root);
        closedRows(root);
        showStuck(root, false);
        openCurtains(root);
        scrolledBars(root);
        clearBars(root);
        watchBars(root);
        tabSets(root);
        pressedButtons(root);
        freeMeasured(root);
        signUpButtons(root);
        behave(root);
      });
    }, 60);
  }

  /* ---------- section links ---------- */
  var KIND_NAMES = {
    speakers: ['speakers'], sessions: ['agenda', 'sessions'], partners: ['partners', 'sponsors'],
    glimpses: ['gallery', 'glimpses'], faq: ['faq', 'faqs'], contact: ['contact', 'contacts', 'contact-us']
  };

  function onPage(el) {
    return !!el && !el.hasAttribute('data-rv-empty') && el.getClientRects().length > 0;
  }

  function firstOnPage(selector) {
    var found = null;
    each(document.querySelectorAll(selector), function (el) { if (!found && onPage(el)) found = el; });
    return found;
  }

  function named(name) {
    var byId = document.getElementById(name);
    if (onPage(byId)) return byId;
    return firstOnPage('[data-rv-section="' + name.replace(/["\\]/g, '\\$&') + '"]');
  }

  function resolveHash(hash) {
    var name = String(hash || '').replace(/^#/, '');
    try { name = decodeURIComponent(name); } catch (err) { /* not encoded: taken as written */ }
    if (!name) return null;
    var el = named(name);
    if (el) return el;
    var kind = null;
    Object.keys(KIND_NAMES).forEach(function (k) { if (KIND_NAMES[k].indexOf(name.toLowerCase()) !== -1) kind = k; });
    if (!kind) return null;
    el = firstOnPage('[data-rv-bound="' + kind + '"], [data-rv-auto="' + kind + '"]');
    KIND_NAMES[kind].forEach(function (other) { if (!el) el = named(other); });
    return el;
  }

  /* how much of the top of the window a bar of the site's own covers, for scroll-margin-top (et-platform.css) */
  function measureTopBar() {
    var h = 0, el = document.elementFromPoint(Math.floor(window.innerWidth / 2), 1);
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      var pos = getComputedStyle(el).position;
      if (pos === 'fixed' || pos === 'sticky') {
        var r = el.getBoundingClientRect();
        if (r.top <= 1 && r.bottom < window.innerHeight / 2) h = Math.max(h, r.bottom);
      }
    }
    /* the ET event bar floats over the top of the page as soon as the visitor has scrolled */
    if (document.querySelector('.rv-etnav--live')) h = Math.max(h, window.innerWidth > NAV_PHONE_PX ? 72 : 60);
    document.documentElement.style.setProperty('--rv-top-bar', Math.round(h) + 'px');
  }

  function goTo(hash, instant) {
    if (editing()) return false;
    var el = resolveHash(hash);
    if (!el) return false;
    measureTopBar();
    var still = instant || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    return true;
  }

  function ownLink(e) {
    var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    var a = t && t.closest ? t.closest('a[href^="#"]') : null;
    /* a button that opens a form (data-register-cta: the default form; data-rv-form: the form it names) is
       rv-forms.js's to handle — it opens the form in a pop-up — never a jump to a part of the page */
    if (!a || a.closest('.rv-imported') || a.hasAttribute('data-register-cta') || a.hasAttribute('data-rv-form')) return null;
    return a.getAttribute('href').length > 1 ? a : null;
  }

  /* The "Skip to main content" link (site-a11y.js) moves the keyboard as well as the view, so the next Tab goes
     on inside the main content. The scroll is done here, not by the browser, so the browser does not move the
     focus by itself: the link kept it, and Tab walked the whole top bar again. */
  function focusTarget(hash) {
    var el = resolveHash(hash);
    if (!el) return;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: true }); } catch (err) { el.focus(); }
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || editing()) return;
    var a = ownLink(e);
    if (!a || !goTo(a.getAttribute('href'))) return;
    e.preventDefault();
    try { history.replaceState(null, '', a.getAttribute('href')); } catch (err) { /* a page without an address of its own */ }
    if (a.classList.contains('rv-skip')) focusTarget(a.getAttribute('href'));
  });

  window.addEventListener('hashchange', function () { goTo(location.hash); });

  /* On arrival the browser has already gone to an element with that id; this covers the names it cannot know
     and, once pictures have set the page's final height, puts the visitor back where the link pointed —
     unless they have started to move about by themselves. */
  function arrive() {
    if (!location.hash || document.querySelector('.rv-imported')) return;
    var touched = false;
    function touch() { touched = true; }
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (type) { window.addEventListener(type, touch, { passive: true, once: true }); });
    goTo(location.hash, true);
    if (document.readyState !== 'complete') window.addEventListener('load', function () { if (!touched) goTo(location.hash, true); });
  }

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) setGo(e.target, true);
        else if (!e.target.classList.contains('animateOnce')) setGo(e.target, false);
      });
    });
  }

  function register(type, init) {
    registry[type] = init;
    each(document.querySelectorAll('[data-rv-section="' + type + '"]'), initSection);
  }

  function accordion(section, opts) {
    var openClass = opts.openClass || 'active';
    function setOpen(item, open) {
      item.classList.toggle(openClass, open);
      var trigger = opts.trigger && item.querySelector(opts.trigger);
      if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    section.addEventListener('click', function (event) {
      if (editing()) return;
      var item = event.target.closest(opts.item);
      if (!item || !section.contains(item) || (opts.panel && event.target.closest(opts.panel))) return;
      var isOpen = item.classList.contains(openClass);
      each(section.querySelectorAll(opts.item), function (other) { if (other !== item) setOpen(other, false); });
      setOpen(item, !isOpen);
    });
  }

  /* ---------- easing in ---------- */
  var revealWatch = null;

  function easeIn(root) {
    if (editing() || !('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var marked = [];
    if (root && root.nodeType === 1 && root.hasAttribute('data-rv-reveal')) marked.push(root);
    each((root && root.querySelectorAll ? root : document).querySelectorAll('[data-rv-reveal]'), function (el) { marked.push(el); });
    if (!marked.length) return;
    if (!revealWatch) {
      revealWatch = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('rv-in');
          revealWatch.unobserve(e.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      document.documentElement.classList.add('rv-motion');
    }
    marked.forEach(function (el) {
      if (el.__rvReveal) return;
      el.__rvReveal = true;
      // marked siblings follow one another
      var nth = 0;
      for (var p = el.previousElementSibling; p && nth < 5; p = p.previousElementSibling) if (p.hasAttribute('data-rv-reveal')) nth++;
      if (nth) el.style.setProperty('--rv-delay', (nth * 90) + 'ms');
      revealWatch.observe(el);
    });
  }

  /* records arriving after the page (speakers, partners…) are eased in like what was there from the start */
  function watchForReveals() {
    if (editing() || !('MutationObserver' in window) || !document.body) return;
    new MutationObserver(function (changes) {
      changes.forEach(function (c) { each(c.addedNodes, function (n) { if (n.nodeType === 1) easeIn(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- headings that fit ----------
     On an AI-designed site (body.rv-generated) a heading whose longest word is wider than its place — a web
     address set in capitals, a long surname on a speaker's card, on a 360px phone — is set smaller until it fits,
     down to 60% of its size (never under 16px), and only then allowed to break inside the word. Its size comes
     back whenever the window is wide enough again. Only on the live page and the preview: never while editing, so
     a size set here is never saved with the page. */
  /* ---------- one text's own size, on a phone ----------
     A size the site editor gave one text ("Aa") was written as plain pixels, the same on every screen: 52px at a
     desk was 52px on a 390px phone. The editor now writes it so that a phone shows it at 9% of the screen's width at
     most (templates/_shared/rv-type.js phoneSafeSize, which this value is); a page saved or published before that is
     put right here as it opens. Only the editor's own sizes (pixels, marked important, on the element), over 22px;
     wider than a phone nothing changes. Never while editing: the editor does it itself, as a step it saves. */
  var PHONE_SIZE = 'max(22px, 9vw, (100vw - 640px) * 100)';
  function phoneSafeSizes() {
    if (editing()) return;
    each(document.querySelectorAll('[data-rv-section] [style*="font-size"]'), function (el) {
      if (el.style.getPropertyPriority('font-size') !== 'important') return;
      var m = /^(\d+(?:\.\d+)?)px$/.exec(String(el.style.getPropertyValue('font-size')).trim());
      if (!m || +m[1] <= 22) return;
      el.style.setProperty('font-size', 'min(' + Math.round(+m[1]) + 'px, ' + PHONE_SIZE + ')', 'important');
    });
  }

  var fitTimer = 0;
  var FIT_HEADINGS = '[data-rv-section] h1, [data-rv-section] h2, [data-rv-section] h3, [data-rv-section] h4';
  /* a big numeral of a band of numbers ("300+", "₹50,000 Cr"): fitted the same way, never broken */
  var FIT_NUMERALS = '[data-rv-section] [class*="num"], [data-rv-section] [class*="stat"], [data-rv-section] [class*="count"], [data-rv-section] [class*="figure"], [data-rv-section] [class*="metric"]';
  function fitHeading(h, heading) {
    if (!Object.prototype.hasOwnProperty.call(h, '__rvFitFrom')) h.__rvFitFrom = h.style.fontSize;
    if (h.__rvFitted) { h.style.fontSize = h.__rvFitFrom; h.style.overflowWrap = ''; h.__rvFitted = false; }
    var box = h.parentElement, hs = getComputedStyle(h);
    if (!box || !h.offsetWidth || hs.display === 'inline') return;
    /* a decorative figure placed out of the flow (a large "2026" behind a section) is meant to be cut off */
    if (hs.position === 'absolute' || hs.position === 'fixed' || h.closest('[aria-hidden="true"]')) return;
    /* measured with the word whole: the page's stylesheet lets a heading break inside a word (et-platform.css), which
       is the last resort here too, after smaller type. While it is measured the heading may not break. */
    h.style.overflowWrap = 'normal';
    var bs = getComputedStyle(box);
    var room = box.clientWidth - (parseFloat(bs.paddingLeft) || 0) - (parseFloat(bs.paddingRight) || 0);
    function over() { return h.scrollWidth > h.clientWidth + 1 || (room > 0 && h.offsetWidth > room + 1); }
    if (!over()) { h.style.overflowWrap = ''; return; }
    var size = parseFloat(getComputedStyle(h).fontSize), floor = Math.max(16, size * 0.6);
    h.__rvFitted = true;
    while (over() && size - 1 >= floor) { size -= 1; h.style.fontSize = size + 'px'; }
    if (!over()) { h.style.overflowWrap = ''; return; }
    /* smaller type did not help (the box itself is too wide): its own size back; a heading may then break */
    h.style.fontSize = h.__rvFitFrom;
    h.style.overflowWrap = heading ? 'anywhere' : '';
  }
  function fitHeadings() {
    if (editing() || !document.body || !document.body.classList.contains('rv-generated')) return;
    each(document.querySelectorAll(FIT_HEADINGS), function (h) { fitHeading(h, true); });
    each(document.querySelectorAll(FIT_NUMERALS), function (n) { if (!n.children.length && !/^H[1-6]$/.test(n.tagName)) fitHeading(n, false); });
  }
  function watchHeadings() {
    if (editing() || !document.body || !document.body.classList.contains('rv-generated')) return;
    fitHeadings();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitHeadings);
    window.addEventListener('load', fitHeadings);
    window.addEventListener('resize', function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitHeadings, 150); });
    /* records filled in after the page (speakers' names) */
    setTimeout(fitHeadings, 1500);
  }

  /* ---------- a section's own script ----------
     What was written under JS in the editor's developer zone is kept in the section as
     <script type="text/plain" data-rv-js>: text, so nothing runs it by accident. On the live page it is run
     here, once, with `section` as the section's element. Never while editing: the editor shows the page as
     it is saved, not as a script left it. A script that throws is reported and leaves the rest alone. */
  function sectionScripts(root) {
    if (editing()) return;
    each((root && root.querySelectorAll ? root : document).querySelectorAll('script[data-rv-js]'), function (holder) {
      if (holder.__rvRan) return;
      holder.__rvRan = true;
      var section = holder.closest('[data-rv-section]') || holder.parentElement;
      try { new Function('section', holder.textContent).call(section, section); }
      catch (err) { console.error('[revamp] section script failed:', section && section.getAttribute && section.getAttribute('data-rv-section'), err); }
    });
  }

  /* ---------- carousels ---------- */
  var CAROUSEL_STEP_MS = 4500;

  /* The rules a carousel needs travel with this script, because an imported page loads no stylesheet of
     ours. In the editor the strip wraps instead of scrolling, so every slide can be seen and edited. */
  var CAROUSEL_CSS = [
    /* a track marked "own" is an imported region that already scrolls its row by its own CSS: left as it is */
    '[data-rv-carousel-track]:not([data-rv-carousel-track="own"]){display:flex;gap:24px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}',
    '[data-rv-carousel-track]:not([data-rv-carousel-track="own"])::-webkit-scrollbar{display:none}',
    '[data-rv-carousel-track]:not([data-rv-carousel-track="own"]) > *{flex:0 0 auto;scroll-snap-align:start}',
    '.rv-carousel-btn{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:44px;height:44px;padding:0;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:var(--rv-surface,#fff);color:var(--rv-text,#111);box-shadow:0 4px 16px rgba(0,0,0,.18)}',
    '.rv-carousel-btn[hidden]{display:none}',
    '[data-rv-carousel] button:disabled{opacity:.35;cursor:default}',
    '.rv-carousel-prev{left:8px}',
    '.rv-carousel-next{right:8px}',
    /* wider screens: the buttons stand in a gutter on each side of the row, never over its cards */
    '@media (min-width:641px){[data-rv-carousel]:has(> .rv-carousel-btn:not([hidden])){padding-left:60px;padding-right:60px}' +
      '[data-rv-carousel] > .rv-carousel-prev{left:0}[data-rv-carousel] > .rv-carousel-next{right:0}}',
    /* on a phone the buttons would sit over the photos and names of the cards: they go under the row, side by side */
    '@media (max-width:640px){[data-rv-carousel]:has(> .rv-carousel-btn:not([hidden])){padding-bottom:60px}' +
      '[data-rv-carousel] > .rv-carousel-btn{top:auto;bottom:0;transform:none}' +
      '[data-rv-carousel] > .rv-carousel-prev{left:calc(50% - 52px)}[data-rv-carousel] > .rv-carousel-next{right:calc(50% - 52px)}}',
    'html[data-rv-editing] [data-rv-carousel-track]:not([data-rv-carousel-track="own"]){flex-wrap:wrap!important;overflow:visible!important;height:auto!important}',
    'html[data-rv-editing] [data-rv-carousel] :has(> [data-rv-carousel-track]:not([data-rv-carousel-track="own"])){height:auto!important;overflow:visible!important}'
  ].join('\n');
  function carouselCss() {
    /* a page saved from the editor carries the copy this script wrote then: it is brought up to date, so a
       change to these rules reaches pages saved before it */
    var had = document.querySelector('style[data-rv-carousel-css]');
    if (had) { if (had.textContent !== CAROUSEL_CSS) had.textContent = CAROUSEL_CSS; return; }
    if (!document.head) return;
    var st = document.createElement('style');
    st.setAttribute('data-rv-carousel-css', '');
    st.textContent = CAROUSEL_CSS;
    document.head.appendChild(st);
  }

  /* An imported page's own carousel — a previous and a next button beside a region holding one row of cards —
     moved its cards by script. It becomes one of ours: the row is the track, its buttons are the buttons.
     (lovable-scraper-service marks these when it captures a page, with every card in the row; this covers
     pages imported before it did.) */
  function adoptImportedCarousels(root) {
    each(root.querySelectorAll('.rv-imported button[aria-label]'), function (next) {
      /* not the site's own bar (a section's heading, <header> inside the section, is no bar) */
      var bar = next.closest('header, nav');
      if (!/^next\b/i.test(next.getAttribute('aria-label')) || (bar && !bar.closest('section, article'))) return;
      /* the row is beside the buttons, or a few boxes up from them (buttons in the section's heading) */
      var box = next.parentElement, holder = null;
      for (var up = 0; box && up < 4; box = box.parentElement, up++) {
        if (box.querySelector('[data-rv-carousel-track]')) return;
        holder = box.querySelector('[role="region"], [aria-roledescription="carousel"]');
        if (holder || /^(SECTION|ARTICLE|MAIN|BODY)$/.test(box.tagName)) break;
      }
      if (!holder) return;
      var row = holder && (holder.querySelector('[data-carousel-layer]') || holder.firstElementChild);
      if (!row || row.children.length < 2) return;
      var first = row.firstElementChild.getBoundingClientRect().width;
      if (!first) return;
      if (/auto|scroll/.test(getComputedStyle(holder).overflowX)) {
        holder.setAttribute('data-rv-carousel-track', 'own');  // the region already scrolls its row sideways: it is the track
      } else {
        var gap = parseFloat(getComputedStyle(row).columnGap) || 16;
        each(row.children, function (card) { card.style.flex = '0 0 ' + Math.round(first) + 'px'; card.style.scrollSnapAlign = 'start'; });
        row.style.cssText = 'display:flex;gap:' + gap + 'px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;width:100%';
        row.setAttribute('data-rv-carousel-track', '');
      }
      box.setAttribute('data-rv-carousel', '');
      next.setAttribute('data-rv-carousel-next', '');
      each(box.querySelectorAll('button[aria-label]'), function (b) { if (/^previous\b/i.test(b.getAttribute('aria-label'))) b.setAttribute('data-rv-carousel-prev', ''); });
    });
  }

  function carousel(box) {
    if (box.__rvCarousel || editing()) return;
    var track = box.querySelector('[data-rv-carousel-track]') || box;
    box.__rvCarousel = true;
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';

    function step() {
      var item = track.firstElementChild, row = track;
      /* a track holding one row wider than itself (an imported region that scrolls): a step is one card of it */
      if (item && item.firstElementChild && item.children.length > 1 && item.getBoundingClientRect().width > track.clientWidth + 2) { row = item; item = item.firstElementChild; }
      return item ? item.getBoundingClientRect().width + (parseFloat(getComputedStyle(row).columnGap) || 0) : track.clientWidth;
    }
    function atEnd() { return track.scrollLeft + track.clientWidth >= track.scrollWidth - 2; }
    function go(dir, wrap) {
      if (dir > 0 && atEnd()) { if (wrap) track.scrollTo({ left: 0, behavior: 'smooth' }); return; }
      track.scrollBy({ left: dir * step(), behavior: 'smooth' });
    }
    function button(dir) {
      // the page's own button where it has one
      var own = box.querySelector(dir < 0 ? '[data-rv-carousel-prev]' : '[data-rv-carousel-next]');
      if (own) { own.addEventListener('click', function (e) { e.preventDefault(); go(dir, false); }); return own; }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rv-carousel-btn rv-carousel-' + (dir < 0 ? 'prev' : 'next');
      b.setAttribute('aria-label', dir < 0 ? 'Previous' : 'Next');
      b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7') + '"/></svg>';
      b.addEventListener('click', function () { go(dir, false); });
      box.appendChild(b);
      return b;
    }
    var prev = button(-1), next = button(1);
    /* Whole cards only: a row of equal cards wider than its room is narrowed to the cards that fit in full and
       centred, so no card shows cut in half at the edge (a cut picture or a clipped label reads as broken). */
    function whole() {
      if (track === box || track.getAttribute('data-rv-carousel-track') === 'own') return;
      track.style.maxWidth = ''; track.style.marginLeft = ''; track.style.marginRight = '';
      var kids = track.children, w = kids.length && kids[0].getBoundingClientRect().width;
      if (!w || track.scrollWidth <= track.clientWidth + 2) return;
      for (var i = 1; i < kids.length; i++) if (Math.abs(kids[i].getBoundingClientRect().width - w) > 1) return;
      var cs = getComputedStyle(track), gap = parseFloat(cs.columnGap) || 0;
      var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      var room = track.clientWidth - pad, n = Math.floor((room + gap) / (w + gap));
      if (n < 1) return;
      track.style.maxWidth = Math.ceil(n * w + (n - 1) * gap + pad) + 'px';
      track.style.marginLeft = 'auto'; track.style.marginRight = 'auto';
      /* cards sized by the row (a phone's "one card and the edge of the next", which says "swipe") keep it */
      if (Math.abs(kids[0].getBoundingClientRect().width - w) > 1) { track.style.maxWidth = ''; track.style.marginLeft = ''; track.style.marginRight = ''; }
    }
    function sync() {
      var fits = track.scrollWidth <= track.clientWidth + 2;
      if (prev.classList.contains('rv-carousel-btn')) prev.hidden = fits;
      if (next.classList.contains('rv-carousel-btn')) next.hidden = fits;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = atEnd();
    }
    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', function () { whole(); sync(); });
    if ('MutationObserver' in window) new MutationObserver(function () { whole(); sync(); }).observe(track, { childList: true });   // records arriving
    whole();
    sync();
    window.addEventListener('load', function () { whole(); sync(); });   // pictures that set a card's width

    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (box.getAttribute('data-rv-carousel') === 'auto' && !still) {
      var held = false;
      ['mouseenter', 'focusin', 'touchstart'].forEach(function (t) { box.addEventListener(t, function () { held = true; }, { passive: true }); });
      ['mouseleave', 'focusout'].forEach(function (t) { box.addEventListener(t, function () { held = false; }); });
      setInterval(function () {
        if (held || document.hidden || !box.isConnected || track.scrollWidth <= track.clientWidth + 2) return;
        if (document.documentElement.hasAttribute('data-rv-modal')) return;   // a pop-up is open (rv-popups.js)
        var r = box.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) return;          // not on screen: nothing to show moving
        go(1, true);
      }, CAROUSEL_STEP_MS);
    }
  }

  function carousels(root) {
    adoptImportedCarousels(root && root.querySelectorAll ? root : document);
    if (document.querySelector('[data-rv-carousel]')) carouselCss();
    if (editing()) return;
    each((root || document).querySelectorAll('[data-rv-carousel]'), carousel);
    if (root && root.matches && root.matches('[data-rv-carousel]')) carousel(root);
  }

  /* ---------- the ET event bar ---------- */
  var NAV_PHONE_PX = 860;              // at and below this width the bar is the phone's (et-nav.js's @media)
  var NAV_FLOAT_MAX = 6;               // links on view in the floating bar, at most; the rest are under "More"
  /* the links that go under "More" first: what a visitor deciding to come needs least */
  var NAV_DROP = [/^#previous-(agenda|sponsors)\b/i, /glimps|gallery|photo/i, /resource|download/i, /faq/i, /about/i,
    /who|audience/i, /theme|topic|discussion|track/i, /partner|sponsor/i, /why|join/i];
  var CHEVRON = '<svg width="10" height="7" viewBox="0 0 10 7" fill="none" aria-hidden="true"><path d="M1 1.5l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* the site's page list (rv-pages.js reads the same): [{ slug, title }] */
  function pagesOf() {
    var meta = document.querySelector('meta[name="rv-pages"]'), box = document.getElementById('rv-pages');
    var text = meta ? meta.getAttribute('content') : box ? box.textContent : '';
    try { var list = JSON.parse(text || '[]'); return Object.prototype.toString.call(list) === '[object Array]' ? list : []; } catch (e) { return []; }
  }

  function navLinkOf(li) { return li.querySelector('a[href^="#"]'); }
  function navHidden(el) { return !el || el.hidden || el.hasAttribute('data-rv-nav-empty') || el.style.display === 'none'; }
  function navWords(t) { return String(t || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, ''); }

  /* Which links of an ET bar a visitor gets, and in what order, read from the page without changing anything:
       targets  [{ href, el, li }]  the links to a section that is on the page and shown, in the order of those
                                    sections on the page (the owner may have moved a section)
       forms    [li]                the links the owner pointed at a form (rv-forms.js opens it in a pop-up): they go
                                    to no section and are kept, after the others, in their own order
       left     [li]                the links left out: one that repeats a page tab of the site's own, one to a
                                    section that is not on the page or not shown, or one to a section the bar never
                                    links (a closing call to act, a strip of figures)
     A link hidden itself (rv-data.js's data-rv-nav-empty) is in none of the three. The bar's own layout() below
     uses this, and so does the site editor, read-only (RevampSections.navPlan, editor-template-ui.js previewNav),
     so the menu on its canvas shows what visitors will get. shown(el), when given, says whether a section a link
     goes to is shown: the editor passes its own rule, because a section it hides is still on its canvas. */
  function navPlan(root, shown) {
    var plan = { targets: [], forms: [], left: [] };
    /* the sections that are no place to go to: a closing call to act, a strip of figures (functions/lib/et-nav.js
       NOT_A_PLACE, the same rule) */
    var notAPlace = /(?:^|-)(?:closing|take-your-seat|call-to-action|cta)(?:-|$)|(?:^|-)(?:numbers|stats|statistics)(?:-|$)|^(?:in-)?figures$|^at-a-glance$/;
    var list = root && root.querySelector('.rv-etnav-list');
    if (!list) return plan;
    /* A section link that goes where one of the site's own pages goes (an award site's Jury, FAQs and Award
       Categories are each a page tab and a home section): the page is the fuller one, so the section's link is not
       offered as well — "Jury" and "FAQs" were each twice in the phone's menu. The same rule as et-nav.js
       repeatsPage, for a bar built before it: the tab's words, the page's title or its slug as the section's id. */
    var tabs = Array.prototype.slice.call(root.querySelectorAll('.rv-etnav-tab[data-rv-page-link]'));
    var pageWords = {};
    tabs.forEach(function (a) { pageWords[navWords(a.textContent)] = 1; pageWords['#' + a.getAttribute('data-rv-page-link')] = 1; });
    if (tabs.length) pagesOf().forEach(function (p) { if (p && typeof p.title === 'string' && p.title) pageWords[navWords(p.title)] = 1; });
    function repeatsPage(li) {
      var a = navLinkOf(li);
      return !!a && tabs.length > 0 && (pageWords[navWords(a.textContent)] === 1 || pageWords[a.getAttribute('href')] === 1);
    }
    /* the section a link goes to, when it is on the page and shown (rv-data.js hides an empty one, and its links) */
    function targetOf(li) {
      var a = navLinkOf(li);
      if (!a || a.getAttribute('href').length < 2 || navHidden(li) || navHidden(a)) return null;
      var el = resolveHash(a.getAttribute('href'));
      if (!el) return null;
      return (shown ? shown(el) : !el.hidden && getComputedStyle(el).display !== 'none') ? el : null;
    }
    each(list.children, function (li) {
      if (repeatsPage(li)) { plan.left.push(li); return; }
      var a = navLinkOf(li);
      if (a && a.hasAttribute('data-rv-form') && !navHidden(li) && !navHidden(a)) { plan.forms.push(li); return; }
      /* a closing call to act or a strip of figures is no place to go: a bar built before et-nav.js left them out
         ("Closing cta") gets no link to them either */
      if (a && notAPlace.test(a.getAttribute('href').slice(1).toLowerCase())) { if (!navHidden(li)) plan.left.push(li); return; }
      var el = targetOf(li);
      if (el) plan.targets.push({ href: a.getAttribute('href'), el: el, li: li });
      else if (!navHidden(li)) plan.left.push(li);
    });
    plan.targets.sort(function (a, b) { return a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1; });
    return plan;
  }

  function etNav(root) {
    if (root.__rvNav || editing()) return;
    var bar = root.querySelector('.rv-etnav-bar');
    if (!bar) return;
    root.__rvNav = true;
    bar.classList.add('rv-etnav--live');            // on the bar: a section's CSS reaches its root only by the classes it was saved with
    var list = root.querySelector('.rv-etnav-list');
    var burger = root.querySelector('[data-rv-etnav-burger]');
    var floating = false, open = null, queued = false, active = null, targets = [], formItems = [];
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* "More", beside the list */
    var more = null, moreBtn = null, moreList = null;
    if (list) {
      more = document.createElement('div');
      more.className = 'rv-etnav-more';
      more.hidden = true;
      more.innerHTML = '<button type="button" class="rv-etnav-more-btn" aria-expanded="false" aria-haspopup="true">More ' + CHEVRON + '</button><ul class="rv-etnav-more-list" hidden></ul>';
      list.parentNode.insertBefore(more, list.nextSibling);
      moreBtn = more.firstChild; moreList = more.lastChild;
      moreBtn.addEventListener('click', function (e) { e.stopPropagation(); setMore(moreList.hidden); });
      moreList.addEventListener('click', function (e) { if (e.target.closest('a')) setMore(false); });
      document.addEventListener('click', function (e) { if (!more.contains(e.target)) setMore(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !moreList.hidden) { setMore(false); moreBtn.focus(); } });
    }
    function setMore(show) {
      if (!more) return;
      moreList.hidden = !show;
      moreBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
    }

    function items() { return list ? Array.prototype.slice.call(list.children) : []; }
    var linkOf = navLinkOf;
    function rank(li) {
      var a = linkOf(li), key = a ? a.getAttribute('href') + ' ' + a.textContent : '';
      for (var r = 0; r < NAV_DROP.length; r++) if (NAV_DROP[r].test(key)) return r;
      return NAV_DROP.length;
    }

    /* Which links are on view: as many as fit (in the floating bar NAV_FLOAT_MAX at most), the ones that
       matter least going first; the rest are under More. A link to nothing on the page is left out. */
    function layout() {
      queued = false;
      if (!list) return;
      var lis = items();
      lis.forEach(function (li) { li.classList.remove('is-over'); });
      setMore(false);
      more.hidden = true;
      /* a link to nothing on the page, or one that repeats a page tab, is left out (navPlan) */
      var plan = navPlan(root);
      plan.left.forEach(function (li) { li.classList.add('is-over'); });
      targets = plan.targets;
      formItems = plan.forms;
      /* the links in the order of their sections on the page (the owner may have moved a section); links to
         forms after them, in their own order */
      targets.forEach(function (t, i) { t.li.style.order = i; });
      formItems.forEach(function (li, i) { li.style.order = targets.length + i; });
      var live = targets.map(function (t) { return t.li; }).concat(formItems);
      var over = [];
      var max = floating ? NAV_FLOAT_MAX : Infinity;
      /* on a phone the row is not shown: its links are in the menu */
      if ((list.offsetWidth || list.offsetHeight) && (list.scrollWidth > list.clientWidth + 1 || live.length > max)) {
        more.hidden = false;
        var room = list.clientWidth, used = 0, keep = [];
        var widths = live.map(function (li) { return li.offsetWidth; });
        live.map(function (li, i) { return { li: li, i: i, r: rank(li) }; })
          .sort(function (a, b) { return b.r - a.r || a.i - b.i; })
          .forEach(function (x) { if (keep.length < max && used + widths[x.i] <= room) { keep.push(x.li); used += widths[x.i]; } });
        over = live.filter(function (li) { return keep.indexOf(li) === -1; });
        over.forEach(function (li) { li.classList.add('is-over'); });
        more.hidden = !over.length;
      }
      moreList.innerHTML = '';
      over.forEach(function (li) {
        var a = linkOf(li), item = document.createElement('li'), copy = document.createElement('a');
        copy.setAttribute('href', a.getAttribute('href'));
        copyFormMarks(a, copy);
        copy.textContent = a.textContent;
        item.appendChild(copy);
        moreList.appendChild(item);
      });
      active = undefined;
      mark();
    }
    /* a copy of a link (More, the phone menu) opens the same form as the link (rv-forms.js reads these) */
    function copyFormMarks(from, to) {
      ['data-rv-form', 'data-register-cta'].forEach(function (k) { if (from.hasAttribute(k)) to.setAttribute(k, from.getAttribute(k)); });
    }
    function relayout() { if (!queued) { queued = true; requestAnimationFrame(layout); } }

    /* the section being read: the last one whose top has come up under the bar */
    function mark() {
      var line = (floating ? bar.getBoundingClientRect().bottom : 0) + Math.min(160, window.innerHeight * 0.3);
      var atEnd = window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2, best = null;
      targets.forEach(function (t) {
        var top = t.el.getBoundingClientRect().top;
        if (top <= line || (atEnd && top < window.innerHeight)) best = t.href;
      });
      if (best === active) return;
      active = best;
      each(root.querySelectorAll('.rv-etnav-list a[href^="#"], .rv-etnav-more-list a, .rv-etnav-drawer a[href^="#"]'), function (a) {
        a.classList.toggle('is-active', !!best && a.getAttribute('href') === best);
      });
      if (moreBtn) moreBtn.classList.toggle('is-active', !!moreList.querySelector('a.is-active'));
    }

    /* the two states: in the flow at the top, floating once the visitor has scrolled past it. While it floats
       its place in the flow is kept at the height it had (so the page does not jump); back in the flow it takes
       its own height again — measured afresh each time, never a height kept from before a resize or a font */
    function hold(on) {
      if (on) root.style.setProperty('--rv-etnav-h', root.offsetHeight + 'px');
      else root.style.removeProperty('--rv-etnav-h');
    }
    function onScroll() {
      var end = root.getBoundingClientRect().top + window.pageYOffset + root.offsetHeight, y = window.pageYOffset;
      var want = floating ? y > end - 24 : y > end + 24;
      if (want !== floating) {
        if (want) hold(true);
        floating = want;
        bar.classList.toggle('rv-etnav--float', floating);
        if (!floating) hold(false);
        layout();
      } else {
        mark();
      }
    }
    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; onScroll(); });
    }, { passive: true });
    window.addEventListener('resize', relayout);
    /* records arriving later (rv-data.js) show or hide sections, and the links to them */
    if ('MutationObserver' in window && document.body) {
      new MutationObserver(function (changes) {
        if (changes.some(function (c) { return !root.contains(c.target) || (list && list.contains(c.target)); })) relayout();
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'data-rv-nav-empty'] });
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
    window.addEventListener('load', relayout);

    /* the menu panel: every link and the main action */
    function closeMenu() {
      if (!open) return;
      var was = open;
      open = null;
      was.scrim.remove(); was.panel.remove();
      document.documentElement.style.overflow = was.overflow;
      document.removeEventListener('keydown', was.key);
      if (burger) { burger.setAttribute('aria-expanded', 'false'); if (was.refocus) burger.focus({ preventScroll: true }); }
    }
    function openMenu() {
      if (open) { closeMenu(); return; }
      var scrim = document.createElement('div'), panel = document.createElement('div');
      scrim.className = 'rv-etnav-scrim';
      panel.className = 'rv-etnav-drawer';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', 'Menu');
      var head = document.createElement('div'), close = document.createElement('button');
      head.className = 'rv-etnav-drawer-head';
      var logo = root.querySelector('.rv-etnav-logo img');
      if (logo) head.appendChild(logo.cloneNode(false));
      close.type = 'button'; close.className = 'rv-etnav-close'; close.setAttribute('aria-label', 'Close menu'); close.textContent = '×';
      head.appendChild(close);
      panel.appendChild(head);
      var tabLinks = Array.prototype.slice.call(root.querySelectorAll('.rv-etnav-tab'));
      /* the tabs that are pages of this site; a tab that goes elsewhere (another site) is no page of it */
      var pageLinks = tabLinks.filter(function (a) { return a.hasAttribute('data-rv-page-link'); });
      var otherTabs = tabLinks.filter(function (a) { return !a.hasAttribute('data-rv-page-link'); });
      var sectionLinks = targets.map(function (t) { return linkOf(t.li); }).concat(formItems.map(linkOf));
      /* a site with pages lists them apart from the sections of the page in view, each under a small heading;
         the other tabs come first, under none, as they stand first in the bar */
      var grouped = pageLinks.length > 0 && sectionLinks.length > 0;
      function groupHead(text) {
        var h = document.createElement('p');
        h.className = 'rv-etnav-drawer-group';
        h.textContent = text;
        h.setAttribute('style', 'margin:12px 10px 2px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--rv-muted,currentColor)');
        panel.appendChild(h);
      }
      var links = grouped ? otherTabs.concat(pageLinks, sectionLinks) : tabLinks.concat(sectionLinks);
      links.forEach(function (a, n) {
        if (grouped && n === otherTabs.length) groupHead('Pages');
        if (grouped && n === otherTabs.length + pageLinks.length) groupHead('On this page');
        var copy = document.createElement('a');
        copy.className = 'rv-etnav-drawer-link' + (a.getAttribute('href') === active ? ' is-active' : '');
        copy.setAttribute('href', a.getAttribute('href'));
        copyFormMarks(a, copy);
        if (a.getAttribute('target')) { copy.setAttribute('target', a.getAttribute('target')); copy.setAttribute('rel', 'noopener'); }
        copy.textContent = a.textContent;
        panel.appendChild(copy);
      });
      var cta = bar.querySelector('.rv-etnav-cta');
      if (cta) panel.appendChild(cta.cloneNode(true));
      /* a link closes the panel first, so that the page can scroll to where it goes */
      panel.addEventListener('click', function (e) {
        if (e.target === close) closeMenu();
        else if (e.target.closest('a')) { open.refocus = false; closeMenu(); }
      });
      scrim.addEventListener('click', closeMenu);
      var key = function (e) {
        if (e.key === 'Escape') { closeMenu(); return; }
        if (e.key !== 'Tab') return;
        var stops = panel.querySelectorAll('a[href], button');
        var first = stops[0], last = stops[stops.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener('keydown', key);
      if (still) { scrim.style.animation = 'none'; panel.style.animation = 'none'; }
      root.appendChild(scrim);
      root.appendChild(panel);
      open = { scrim: scrim, panel: panel, key: key, overflow: document.documentElement.style.overflow, refocus: true };
      document.documentElement.style.overflow = 'hidden';
      if (burger) burger.setAttribute('aria-expanded', 'true');
      close.focus({ preventScroll: true });
    }
    if (burger) burger.addEventListener('click', function (e) { e.preventDefault(); openMenu(); });

    /* the portal's logo in the version drawn for the ground it stands on (a page saved in another theme than
       the one the bar was built for still shows the right one) */
    each(bar.querySelectorAll('img[data-rv-on-light][data-rv-on-dark]'), function (img) {
      var lum = 1;
      for (var e = img; e && e.nodeType === 1; e = e.parentElement) {
        var m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(getComputedStyle(e).backgroundColor || '');
        if (m && (m[4] == null || +m[4] > 0.5)) { lum = (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255; break; }
      }
      var want = img.getAttribute(lum < 0.45 ? 'data-rv-on-dark' : 'data-rv-on-light');
      if (want && img.getAttribute('src') !== want) img.setAttribute('src', want);
    });

    layout();
    onScroll();
  }

  function etNavs(root) {
    if (editing()) return;
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('[data-rv-etnav]')) etNav(scope);
    each(scope.querySelectorAll('[data-rv-etnav]'), etNav);
  }

  /* A served page loads this file with `defer` (functions/lib/delivery.js): until it arrives a stand-in
     keeps each section's register/widget call as [section type, init]. They are taken over here. */
  var waiting = window.RevampSections && window.RevampSections.q;
  window.RevampSections = {
    register: register,
    widget: function (name, init) {
      var script = document.currentScript;
      var type = script && script.getAttribute('data-rv-script');
      if (type) register(type, init);
      else console.error('[revamp] widget "' + name + '" was loaded without a section to run on.');
    },
    accordion: accordion,
    init: function (el) {
      initSection(el);
      reveal(el);
      sectionScripts(el);
      easeIn(el);
      carousels(el);
      etNavs(el);
      if (el.matches('.rv-imported') || el.querySelector('.rv-imported')) { settleImported(); return; }
      /* a section that comes after the page has started (one copied onto another website and put in later — the
         site editor's Developer zone › Copy for another website): its agenda by day and its tab sets, as start()
         gives the page's own. Both are no-ops while editing, and for what start() already did. */
      sessionDays();
      if (Array.prototype.some.call(el.querySelectorAll('[data-rv-tab]'), function (t) { return !t.__rvTabbed; })) tabSets(el);
    },
    reveal: reveal,
    editing: editing,
    editorMode: editorMode,
    resolveHash: resolveHash,
    /* the ET bar's links a visitor gets, read-only: the site editor's canvas menu follows it (navPlan above) */
    navPlan: navPlan,
    goTo: goTo
  };

  if (waiting && waiting.splice) waiting.splice(0).forEach(function (call) { register(call[0], call[1]); });

  /* This edition's agenda (sessions from the event's records, drawn by rv-data.js) one day at a time, when it has
     more than one day (the owner, 23 Oct 2026: "in case of multiple days' agenda it should be displayed on tab basis
     by day/dates, not one after another"): a row of day tabs — "Day 1" over its date — goes before the list, and
     every session carries its day's panel mark, so the tab sets below show one day. Never while editing, where every
     session stays in reach; the row is the runtime's (data-rv-runtime) and is never saved. */
  /* the day tabs' words, in the language of a language's page (<html data-rv-lang>: functions/lib/site-lang.js) */
  var DAY_WORDS = { '': { day: 'Day', label: 'Agenda by day' }, hi: { day: 'दिन', label: 'दिन के अनुसार कार्यसूची' } };
  function dayWords() {
    var code = (document.documentElement.getAttribute('data-rv-lang') || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(DAY_WORDS, code) ? DAY_WORDS[code] : DAY_WORDS[''];
  }
  function sessionDays() {
    if (editing()) return;
    var lists = [];
    each(document.querySelectorAll('[data-rv-item="sessions"][data-rv-day], [data-rv-repeat-template="sessions"][data-rv-day]'), function (card) {
      if (lists.indexOf(card.parentNode) === -1) lists.push(card.parentNode);
    });
    lists.forEach(function (list, li) {
      var cards = [], days = [], seen = {};
      each(list.children, function (c) { if (c.getAttribute && c.hasAttribute('data-rv-day') && (c.getAttribute('data-rv-item') === 'sessions' || c.getAttribute('data-rv-repeat-template') === 'sessions')) cards.push(c); });
      cards.forEach(function (c) {
        var k = c.getAttribute('data-rv-day') || '';
        if (seen[k] == null) { seen[k] = days.length; days.push({ name: c.getAttribute('data-rv-day-name') || '', date: c.getAttribute('data-rv-day-date') || '' }); }
      });
      if (days.length < 2 || (list.previousElementSibling && list.previousElementSibling.hasAttribute('data-rv-day-tabs'))) return;
      var set = 'session-days-' + li;
      var bar = document.createElement('div');
      bar.setAttribute('data-rv-day-tabs', '');
      bar.setAttribute('data-rv-runtime', '');
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', dayWords().label);
      bar.className = 'rv-day-tabs';
      days.forEach(function (d, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'rv-day-tab';
        b.setAttribute('role', 'tab');
        b.setAttribute('data-rv-tab', set + ':' + i);
        b.setAttribute('aria-selected', i ? 'false' : 'true');
        var top = document.createElement('span'); top.className = 'rv-day-tab-n'; top.textContent = dayWords().day + ' ' + (i + 1); b.appendChild(top);
        var sub = d.date || (d.name && !/^day\s*\d+$/i.test(d.name) ? d.name : '');
        if (sub) { var sp = document.createElement('span'); sp.className = 'rv-day-tab-d'; sp.textContent = sub; b.appendChild(sp); }
        bar.appendChild(b);
      });
      cards.forEach(function (c) { c.setAttribute('data-rv-tabpanel', set + ':' + seen[c.getAttribute('data-rv-day') || '']); });
      list.parentNode.insertBefore(bar, list);
    });
    if (lists.length && !document.getElementById('rv-day-tabs-css')) {
      var st = document.createElement('style');
      st.id = 'rv-day-tabs-css';
      st.setAttribute('data-rv-runtime', '');
      /* a section's own CSS (display:grid on its rows) must not keep another day's sessions on show */
      st.textContent = '[data-rv-tabpanel][hidden]{display:none!important}' +
        '.rv-day-tabs{display:flex;justify-content:center;gap:10px;margin:0 auto 24px;overflow-x:auto;padding:2px 2px 6px;scrollbar-width:none}' +
        '.rv-day-tabs::-webkit-scrollbar{display:none}' +
        '.rv-day-tab{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:120px;padding:11px 18px;border:1.5px solid color-mix(in srgb,var(--rv-text,#111) 22%,transparent);border-radius:var(--rv-radius,12px);background:var(--rv-surface,#f4f5f7);color:var(--rv-text,#111);font:inherit;cursor:pointer}' +
        '.rv-day-tab:focus-visible{outline:2px solid var(--theme-color,#186bf9);outline-offset:2px}' +
        '.rv-day-tab[aria-selected="true"]{background:var(--rv-theme-fill,var(--theme-color,#186bf9));border-color:var(--rv-theme-fill,var(--theme-color,#186bf9));color:var(--rv-on-theme,#fff)}' +
        '.rv-day-tab-n{font-family:var(--heading-font-family,inherit);font-weight:700;letter-spacing:.04em;text-transform:uppercase}.rv-day-tab-d{font-size:.85em;opacity:.85}' +
        '@media (max-width:820px){.rv-day-tabs{justify-content:flex-start}}';
      document.head.appendChild(st);
    }
  }

  /* A section whose only list is empty leaves the page with the menu's links to it, as one without any records
     does (the owner, UX-147: AutoTech's empty agenda still showed its heading, three day chips and a Register
     button over nothing). The editor marks such a section when the site is saved (editor-template-ui.js markEmpty)
     and the server when Content changes (functions/lib/site-records.js); a page saved under the earlier rule, which
     kept a section on show for its Register button, is put right here, by the same rule: the rest of the section
     is a heading and a line or two, and it holds no form other than a Register button the page has elsewhere.
     Never while editing: the editor shows the place with its notice instead. */
  function textLength(el) {
    var text = '';
    (function walk(node) {
      if (node.nodeType === 3) { text += node.nodeValue; return; }
      if (node.nodeType !== 1 || /^(STYLE|SCRIPT|TEMPLATE|NOSCRIPT)$/.test(node.tagName)) return;
      for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
    })(el);
    return text.replace(/\s+/g, ' ').trim().length;
  }
  function holdsForm(el) {
    return Array.prototype.some.call(el.querySelectorAll('a[data-rv-form], a[data-register-cta], [data-rv-form-embed]'), function (n) {
      if (!n.hasAttribute('data-register-cta')) return true;
      return !Array.prototype.some.call(document.querySelectorAll('a[data-register-cta]'), function (o) { return !el.contains(o) && !o.closest('[data-rv-empty]'); });
    });
  }
  function emptySections() {
    if (editing()) return;
    each(document.querySelectorAll('[data-rv-empty]'), function (list) {
      var sec = list.hasAttribute('data-rv-section') ? null : list.closest('[data-rv-section]');
      if (!sec || sec.hasAttribute('data-rv-empty') || /^(nav|footer|hero)$/.test(sec.getAttribute('data-rv-section'))) return;
      /* every list of records in it is empty */
      if (Array.prototype.some.call(sec.querySelectorAll('[data-rv-repeat-template], [data-rv-item]'), function (it) { return !it.closest('[data-rv-empty]'); })) return;
      if (textLength(sec) - textLength(list) > 600 || holdsForm(sec)) return;
      sec.setAttribute('data-rv-empty', list.getAttribute('data-rv-empty'));
      if (!sec.id) return;
      each(document.querySelectorAll('a[href="#' + sec.id + '"]'), function (a) {
        if (!a.hasAttribute('data-register-cta') && !a.hasAttribute('data-rv-form') && a.closest('[data-rv-section="nav"], [data-rv-section="footer"]')) a.setAttribute('data-rv-nav-empty', '');
      });
    });
  }

  /* An agenda's day chips drawn by its design (plain words, not buttons) never look like a chosen tab: they
     choose nothing. The real day tabs are the page's own (sessionDays), built from the sessions' days. */
  function plainDayChips() {
    if (editing()) return;
    each(document.querySelectorAll('[data-rv-repeat-template="sessions"], [data-rv-item="sessions"]'), function (item) {
      var sec = item.closest('[data-rv-section]');
      if (!sec || sec.hasAttribute('data-rv-plain-chips')) return;
      sec.setAttribute('data-rv-plain-chips', '');
      each(sec.querySelectorAll('span[class], li[class]'), function (el) {
        if (el.closest('[data-rv-repeat-template], [data-rv-item], a, button, [role="tab"], [role="tablist"], [data-rv-carousel], [data-rv-carousel-track]')) return;
        var on = Array.prototype.filter.call(el.classList, function (c) { return /^(is-)?(on|active|selected|current)$|[-_](on|active|selected|current)$/i.test(c); });
        var base = Array.prototype.filter.call(el.classList, function (c) { return on.indexOf(c) === -1; });
        if (!on.length || !base.length || !el.parentElement) return;
        var like = Array.prototype.filter.call(el.parentElement.children, function (c) { return c !== el && c.tagName === el.tagName && base.every(function (b) { return c.classList.contains(b); }); });
        if (like.length < 1 || like.some(function (c) { return on.some(function (o) { return c.classList.contains(o); }); })) return;
        on.forEach(function (c) { el.classList.remove(c); });
      });
    });
  }

  /* Tab sets on a page of our own making (an agenda by day: prev-sections.js, sessionDays) — imported pages start
     theirs in settleImported, so a page that has an imported part is left to it */
  function ownTabs() { if (!document.querySelector('.rv-imported') && document.querySelector('[data-rv-tab]')) tabSets(document); }

  /* A <details> whose summary says "Read more" (an AI-designed overview's own toggle) says "Read less" while it is
     open, and "Read more" again when it is closed — it went on saying "Read more" over the text it had opened.
     The words only change on the visitor's page: never while editing, where they would be saved. */
  function detailsMoreLess() {
    if (editing()) return;
    document.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d || d.tagName !== 'DETAILS' || editing()) return;
      var sum = d.firstElementChild;
      if (sum && sum.tagName === 'SUMMARY') moreLess(sum, d.open);
    }, true);
  }
  function start() { reveal(); settleImported(); emptySections(); plainDayChips(); sessionDays(); ownTabs(); carousels(); etNavs(document); easeIn(document); watchForReveals(); sectionScripts(document); phoneSafeSizes(); watchHeadings(); detailsMoreLess(); arrive(); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
