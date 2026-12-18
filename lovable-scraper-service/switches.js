'use strict';
/* What the page's buttons do (server.js settlePage, after the tab lists and before the carousels and the rows).

   A page made with a site builder keeps much of what it does in its script: a year on a timeline shows that
   year's story, an audience button shows what that audience gets, arrows step through cards, a photo opens
   large, "Back to top" goes up, "Replay" plays a drawing again. The capture keeps the markup and drops the
   script, so every button not dealt with already (tab lists that were read whole, rows that open, carousels
   with a strip of their own, the site's menu) is pressed once, in the page, and what it did is written into
   the markup for templates/_shared/et-runtime.js to do again — whatever the site builder, and whatever the
   buttons are marked with (role="tab", aria-pressed, nothing at all):

     - it changed part of its section: the buttons that do so side by side (the years, the audiences, the
       portraits beside a quote) are a set. What differs between them is found by laying the section as each
       button left it side by side: a part whose content differs is put in the page once per button
       (data-rv-tabpanel="<set>:<k>", hidden but for the one on show), a part whose look alone differs carries
       its classes and other attributes per button (data-rv-tab-classes, data-rv-tab-attrs). The buttons are
       marked data-rv-tab="<set>:<k>", as captured tabs are (server.js). A section the page opened with no
       button chosen keeps that as one more panel, shown until a button is pressed. A button that does what one
       of the set's does (the same years listed again for a phone) is that button's twin. A button alone that
       changes its section and changes it back when pressed again ("Show all", "Show less") flips between the
       two (data-rv-tab-step);
     - a previous/next arrow beside such a set steps through it (data-rv-tab-step="<set>:-1" / ":1"); arrows
       with no set beside them are pressed until the section comes back to how it began, and what each press
       showed is a set of its own that only the arrows move (data-rv-tab-stop when a press at the end did
       nothing: the arrows stop at the ends rather than going round);
     - it opened a pop-up (a photo shown large, a video, a card's whole story): the pop-up is copied, hidden,
       next to the button's section (data-rv-dialog="<id>"), the button opens it (data-rv-dialog-open="<id>"),
       its close button (data-rv-dialog-close), the Escape key and a click beside it shut it, and its own
       arrows go to the pop-up of the next or previous button of the same row (data-rv-dialog-step="-1" / "1").
       A pop-up with a box to type in (a chat with the original site's assistant, a form posting to its
       server) cannot work without that server: it is not copied, and its button is marked
       data-rv-dead="popup" for the import to take away and report (functions/lib/api-import.js);
     - it scrolled the page: data-rv-scroll="top", or "#<id>" of the section it went to. A floating button the
       page shows only once it has been scrolled ("Back to top"), not there at the top where the page is read,
       is put in whole, hidden, with data-rv-float (et-runtime.js shows it once the visitor scrolls);
     - it played its section's animations again: data-rv-replay.
   A button that did none of these is left as it is. A button in the site's top bar is only read for a pop-up
   (et-runtime.js already takes its menu buttons to their sections).

   Every press is followed by settle(): the markup is watched until it has been still for a moment, and the
   animations the press started are let run to their end, so what is read is what the visitor ends up seeing.
   Bounded by o.maxButtons and o.deadline: a set not read whole is left as the page showed it.

   The page's own script may draw a section again at any moment, so nothing is written into the page here:
   a section with a set is read as clean copies, the marks are put on a copy, and window.__rvApplySwitches()
   — called by finishPage, in the same step that reads the page — puts the marked copy in the section's place
   and marks the other buttons where they stand. */
async function switchRecorder(o) {
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function now() { return (window.__rvNow || Date.now)(); }
  if (o.budgetMs) o.deadline = Math.min(o.deadline, now() + o.budgetMs);
  function late() { return now() > o.deadline; }
  function arr(l) { return Array.prototype.slice.call(l || []); }
  var vw = window.innerWidth, vh = window.innerHeight;
  var CONTROL = 'button, [role="button"], [role="tab"]';
  var DIALOG = '[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]';
  var TYPED = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable=""], [contenteditable="true"]';

  function shown(el) {
    if (!el || !el.isConnected) return false;
    var cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width > 0 && r.height > 0;
  }
  function labelOf(b) {
    return String(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }
  /* an arrow: "Next", "Previous pillar", "‹" */
  function stepOf(b) {
    var l = labelOf(b);
    if (/^(next|forward)\b/i.test(l) || /^[›>→❯⟩»]$/.test(l)) return 1;
    if (/^(prev|previous)\b/i.test(l) || /^back\b(?!\s+to\b)/i.test(l) || /^[‹<←❮⟨«]$/.test(l)) return -1;
    return 0;
  }
  function closeLike(b) {
    var l = labelOf(b);
    return /\b(close|dismiss)\b/i.test(l) || /^[×✕✖╳]$/.test(l);
  }
  function fixedAround(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true;
    return false;
  }
  /* a button's section: the box whose content it changes, as the visitor sees it */
  function scopeOf(b) {
    var s = b.closest('section, article, footer, aside, [role="region"]') || b.closest('main > *');
    return s && s !== document.body && !fixedAround(s) ? s : null;
  }
  /* the strips server.js's carousel step rebuilds (a holder beside a "Next" button, a few boxes up at most) */
  function carouselBox(b) {
    var box = b.parentElement;
    for (var up = 0; box && up < 4; box = box.parentElement, up++) {
      if (box.querySelector('[role="region"], [aria-roledescription="carousel"]')) return box;
      if (/^(SECTION|ARTICLE|MAIN|BODY)$/.test(box.tagName)) break;
    }
    return null;
  }

  /* ---- the buttons to press ---- */
  var taken = [];
  (window.__rvTabs || []).forEach(function (g) { if (g.list) taken.push(g.list.closest('section, article, [aria-roledescription="carousel"]') || g.list.parentElement); });
  function inBar(b) { var bar = b.closest('header, nav, [role="banner"]'); return !!(bar && !bar.closest('section, article')); }
  function fair(b) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
    if (b.hasAttribute('aria-expanded') || b.hasAttribute('aria-haspopup')) return false;   // rows and menus: other steps
    if (b.closest('form') || b.hasAttribute('data-rv-tab') || b.closest('a[href]')) return false;
    if (b.closest(DIALOG)) return false;
    if (taken.some(function (t) { return t && t.contains(b); })) return false;
    if (b.closest('.pin-spacer')) return false;                                              // a pinned section is written by its pin
    var r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.pointerEvents !== 'none';
  }
  var buttons = [];
  function gather() {
    arr(document.querySelectorAll(CONTROL)).forEach(function (b) {
      if (buttons.indexOf(b) === -1 && fair(b)) buttons.push(b);
    });
  }
  /* at the top, and half way down: a "Back to top" or a floating button shows up only once the page has moved */
  window.scrollTo({ top: 0, behavior: 'instant' });
  gather();
  window.scrollTo({ top: Math.round(document.documentElement.scrollHeight / 2), behavior: 'instant' });
  await wait(500);
  gather();
  window.scrollTo({ top: 0, behavior: 'instant' });
  await wait(200);
  buttons.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
  buttons = buttons.slice(0, o.maxButtons);
  buttons.forEach(function (b, i) { b.setAttribute('data-rv-sw-i', String(i)); });
  var info = buttons.map(function (b) {
    return {
      el: b, scope: scopeOf(b), bar: inBar(b), label: labelOf(b), step: stepOf(b),
      shape: b.tagName + '|' + (b.getAttribute('role') || '') + '|' + b.hasAttribute('aria-pressed') + '|' + b.hasAttribute('aria-selected')
    };
  });
  /* buttons alike near this one (a set to be): its own row, a few boxes up */
  function alike(i) {
    var x = info[i], box = x.el.parentElement;
    for (var up = 0; box && up < 3 && box !== document.body && (!x.scope || x.scope.contains(box)); box = box.parentElement, up++) {
      for (var j = 0; j < info.length; j++) if (j !== i && info[j].shape === x.shape && !info[j].step && box.contains(info[j].el)) return true;
    }
    return false;
  }
  info.forEach(function (x, i) { x.alone = !alike(i); });

  /* the button again, if the page's script drew it anew (by its label, in its section) */
  function live(i) {
    var x = info[i];
    if (x.el.isConnected) return x.el;
    var within = x.scope && x.scope.isConnected ? x.scope : document;
    var again = arr(within.querySelectorAll(CONTROL)).filter(function (b) { return labelOf(b) === x.label; })[0];
    if (again) { again.setAttribute('data-rv-sw-i', String(i)); x.el = again; }
    return again || null;
  }
  function remark() { info.forEach(function (x, i) { var b = live(i); if (b && b.getAttribute('data-rv-sw-i') !== String(i)) b.setAttribute('data-rv-sw-i', String(i)); }); }

  /* big boxes fixed over the window before anything is pressed (a backdrop picture): never taken for a pop-up */
  var standing = arr(document.body.querySelectorAll('*')).filter(function (el) {
    if (getComputedStyle(el).position !== 'fixed' && !el.matches(DIALOG)) return false;
    var r = el.getBoundingClientRect();
    return shown(el) && r.width * r.height >= vw * vh * 0.15;
  });

  /* ---- what a press did ---- */
  /* el pressed, watched from just before (a page's script may change everything before click() returns) */
  async function pressIn(el, scope) {
    var w = watch();
    el.click();
    return settle(scope, w);
  }
  /* the pointer brought onto el (as a mouse does: over, then enter — React's onMouseEnter is read from mouseover),
     and taken off it again */
  function pointerEvents(el, on) {
    var r = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width / 2, 24), clientY: r.top + Math.min(r.height / 2, 24), relatedTarget: null };
    var P = window.PointerEvent || MouseEvent;
    if (on) {
      el.dispatchEvent(new P('pointerover', Object.assign({ pointerType: 'mouse', isPrimary: true }, at)));
      el.dispatchEvent(new P('pointerenter', Object.assign({ pointerType: 'mouse', isPrimary: true }, at, { bubbles: false })));
      el.dispatchEvent(new MouseEvent('mouseover', at));
      el.dispatchEvent(new MouseEvent('mouseenter', Object.assign({}, at, { bubbles: false })));
    } else {
      el.dispatchEvent(new P('pointerout', Object.assign({ pointerType: 'mouse', isPrimary: true }, at)));
      el.dispatchEvent(new P('pointerleave', Object.assign({ pointerType: 'mouse', isPrimary: true }, at, { bubbles: false })));
      el.dispatchEvent(new MouseEvent('mouseout', at));
      el.dispatchEvent(new MouseEvent('mouseleave', Object.assign({}, at, { bubbles: false })));
    }
  }
  async function pointIn(el, scope, on) {
    var w = watch();
    pointerEvents(el, on);
    return settle(scope, w);
  }
  function watch() {
    var w = { t0: performance.now(), any: false, touched: [], from: document.timeline ? document.timeline.currentTime - 20 : 0 };
    w.last = w.t0;
    w.mo = new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'childList') arr(m.addedNodes).forEach(function (n) { if (n.nodeType === 1) w.touched.push(n); });
        else if (m.target.nodeType === 1) w.touched.push(m.target);
        /* a style written every frame (a loop) does not keep this waiting */
        if (!(m.type === 'attributes' && m.attributeName === 'style')) { w.last = performance.now(); w.any = true; }
      });
    });
    w.mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    return w;
  }
  async function settle(scope, w) {
    w = w || watch();
    var t0 = w.t0, from = w.from, touched = w.touched;
    await wait(0);
    for (var round = 0; round < 3; round++) {
      while (performance.now() - t0 < 1500) {
        var t = performance.now();
        if (t - w.last >= 120 && t - t0 >= 150) break;
        await wait(30);
      }
      /* the animations and transitions it started, to their end (not those already on their way) */
      var until = performance.now() + 900, ran = false;
      while (performance.now() < until) {
        var on = (scope && scope.isConnected ? scope.getAnimations({ subtree: true }) : document.getAnimations()).filter(function (a) {
          if (a.playState !== 'running' || !a.effect) return false;
          if (a.startTime !== null && a.startTime < from) return false;
          /* a stylesheet's animation never changes the markup: only a script's (which may take a part away at its end) */
          if ((window.CSSAnimation && a instanceof CSSAnimation) || (window.CSSTransition && a instanceof CSSTransition)) return false;
          var ti = a.effect.getComputedTiming();
          return ti.endTime < Infinity && ti.endTime <= 4000;
        });
        if (!on.length) break;
        ran = true;
        await wait(50);
      }
      if (!ran || performance.now() - w.last >= 120) break;
    }
    w.mo.disconnect();
    return { any: w.any, touched: touched };
  }
  async function stillScroll() {
    var y = window.scrollY, still = 0;
    for (var i = 0; i < 30 && still < 3; i++) { await wait(60); if (window.scrollY === y) still++; else { still = 0; y = window.scrollY; } }
  }
  /* back to y and standing there: a page that eases its own scrolling (Lenis, 18 Dec 2026: making-ai-work's
     menu buttons) goes on to where it was sent unless it has got there first */
  async function backTo(y) {
    for (var k = 0; k < 3; k++) {
      await stillScroll();
      if (Math.abs(window.scrollY - y) <= 2) return;
      window.scrollTo({ top: y, behavior: 'instant' });
    }
    await stillScroll();
  }
  /* a section's markup without what moves by itself (the style of an element that changes with nobody
     pressing anything: a loop, a ticker) or what this capture writes */
  /* a style as the browser writes it back (a script's "transform: x;" and the page's own "transform:x" alike) */
  function tidyStyle(e) { if (e.hasAttribute('style') && e.style) e.setAttribute('style', e.style.cssText); }
  function plain(el) {
    var c = el.cloneNode(true);
    [c].concat(arr(c.querySelectorAll('*'))).forEach(function (e) {
      tidyStyle(e);
      if (e.hasAttribute('data-rv-sw-restless')) e.removeAttribute('style');
      arr(e.attributes).forEach(function (a) { if (/^data-rv-/.test(a.name)) e.removeAttribute(a.name); });
    });
    return c;
  }
  /* what in a section moves by itself, read before anything in it is pressed */
  async function markRestless(scope) {
    var els = [scope].concat(arr(scope.querySelectorAll('*')));
    var first = els.map(function (e) { return e.getAttribute('style'); });
    await wait(300);
    els.forEach(function (e, k) { if (e.isConnected && e.getAttribute('style') !== first[k]) e.setAttribute('data-rv-sw-restless', ''); });
  }
  function sigOf(el) { return el && el.isConnected ? plain(el).innerHTML : ''; }
  function popupIn(touched) {
    for (var i = 0; i < touched.length; i++) {
      var n = touched[i];
      if (!n.isConnected || !n.closest) continue;
      var d = n.closest(DIALOG) || n.querySelector(DIALOG);
      var top = null;
      for (var e = d || n; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') top = e;
      top = top || d;
      if (!top || standing.indexOf(top) !== -1 || !shown(top)) continue;
      /* a section held in place while the page scrolls (a GSAP pin: fixed inside its .pin-spacer) is not a pop-up */
      if (!d && (top.closest('.pin-spacer') || (top.parentElement && /\bpin-spacer\b/.test(String(top.parentElement.className || ''))))) continue;
      var r = top.getBoundingClientRect();
      if (!d && r.width * r.height < vw * vh * 0.15) continue;      // a toast or a floating button, not a pop-up
      return top;
    }
    return null;
  }
  function escape() {
    [document.activeElement || document.body, document].forEach(function (t) {
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
    });
  }
  async function shut(top) {
    var w = watch();
    escape();
    await settle(null, w);
    if (!shown(top)) return true;
    var x = arr(top.querySelectorAll(CONTROL)).filter(closeLike)[0];
    if (x) { await pressIn(x, null); if (!shown(top)) return true; }
    var w2 = watch();
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (type) {
      top.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 4, clientY: 4 }));
    });
    await settle(null, w2);
    return !shown(top);
  }
  function freshAnimations(before, scope) {
    return scope.getAnimations({ subtree: true }).filter(function (a) {
      if (!a.effect) return false;
      var ti = a.effect.getComputedTiming();
      if (!(ti.endTime < Infinity)) return false;
      var was = before.get(a);
      return was === undefined ? a.playState === 'running' || a.playState === 'finished' : (a.currentTime || 0) + 1 < was;
    }).length;
  }
  function bringIntoView(b) {
    if (fixedAround(b)) {
      if (window.scrollY < 300) { window.scrollTo({ top: Math.round(document.documentElement.scrollHeight / 2), behavior: 'instant' }); return true; }
      return false;
    }
    var r = b.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= vh) return false;
    b.scrollIntoView({ block: 'center', behavior: 'instant' });
    return true;
  }

  /* Each section's record: how it opened, and which of its buttons changed it. A section that may hold a set
     (two buttons alike, or an arrow) is copied with its rows' panels (below); one that cannot is copied as it is. */
  var scopes = [];
  function recOf(scope) {
    for (var i = 0; i < scopes.length; i++) if (scopes[i].scope === scope) return scopes[i];
    var mayHold = info.some(function (x) { return x.scope === scope && (x.step || !x.alone); });
    var r = { scope: scope, init: null, initSig: '', found: [], rows: mayHold };
    scopes.push(r);
    return r;
  }

  /* A section as it stands, every closed row's panel put in shut (as server.js does for the page's rows): a
     row's panel the page's script makes only while it is open is copied open and put back closed. */
  async function copyOf(rec) {
    var scope = rec.scope;
    remark();
    var rows = !rec.rows ? [] : arr(scope.querySelectorAll('button[aria-expanded="false"]')).filter(function (b) {
      if (b.hasAttribute('aria-haspopup')) return false;
      var c = b.getAttribute('aria-controls');
      return !(c ? document.getElementById(c) : b.nextElementSibling);
    }).slice(0, 12);
    var adds = [];
    for (var i = 0; i < rows.length && !late(); i++) {
      var b = rows[i];
      if (!b.isConnected) continue;
      var ctrl = b.getAttribute('aria-controls');
      await pressIn(b, scope);
      var panel = ctrl ? document.getElementById(ctrl) : b.nextElementSibling;
      if (b.getAttribute('aria-expanded') === 'true' && panel && panel.previousElementSibling && scope.contains(panel) && !/^(BUTTON|A)$/.test(panel.tagName)) {
        panel.previousElementSibling.setAttribute('data-rv-sw-after', String(i));
        adds.push({ i: i, html: panel.outerHTML });
      }
      if (b.getAttribute('aria-expanded') === 'true') await pressIn(b, scope);
    }
    remark();
    var c = scope.cloneNode(true);
    adds.forEach(function (x) {
      var at = c.querySelector('[data-rv-sw-after="' + x.i + '"]');
      if (!at) return;
      at.insertAdjacentHTML('afterend', x.html);
      var p = at.nextElementSibling;
      p.style.height = '0px'; p.style.opacity = '0'; p.style.overflow = 'hidden';
    });
    [scope, c].forEach(function (root) { arr(root.querySelectorAll('[data-rv-sw-after]')).forEach(function (e) { e.removeAttribute('data-rv-sw-after'); }); });
    return c.outerHTML;
  }

  /* ---- each button pressed once (the arrows wait: what they do depends on where their section is) ---- */
  var dialogs = [];
  for (var i = 0; i < info.length && !late(); i++) {
    var x = info[i];
    if (x.step) continue;
    var b = live(i);
    if (!b || (x.scope && carouselBox(b))) continue;
    if (bringIntoView(b)) await settle(null);
    var rec = x.scope && !x.bar ? recOf(x.scope) : null;
    if (rec && rec.init === null) { await markRestless(rec.scope); rec.init = await copyOf(rec); rec.initSig = sigOf(rec.scope); }
    var beforeSig = rec ? sigOf(rec.scope) : '', beforeHtml = rec && x.alone ? await copyOf(rec) : null, y0 = window.scrollY;
    var anims = new Map();
    if (x.scope) x.scope.getAnimations({ subtree: true }).forEach(function (a) { anims.set(a, a.currentTime || 0); });
    b = live(i);
    if (!b) continue;
    var floatCopy = null;
    if (fixedAround(b)) {
      var fx = b;
      for (var fe = b; fe && fe !== document.body; fe = fe.parentElement) if (getComputedStyle(fe).position === 'fixed') fx = fe;
      floatCopy = fx.cloneNode(true);
    }
    var t1 = now();
    var got = await pressIn(b, x.scope);
    x.ms = now() - t1;
    /* a press that sends the page somewhere is a scroll, never a pop-up (what is held in place on the way is not one) */
    if (Math.abs(window.scrollY - y0) > 2) await stillScroll();
    var top = Math.abs(window.scrollY - y0) > 60 ? null : popupIn(got.touched);
    if (top) {
      var typed = !!top.querySelector(TYPED);
      if (!typed) {
        var copy = top.cloneNode(true);
        arr(copy.querySelectorAll(CONTROL)).forEach(function (c) {
          if (closeLike(c)) c.setAttribute('data-rv-dialog-close', '');
          else if (stepOf(c)) c.setAttribute('data-rv-dialog-step', String(stepOf(c)));
        });
        dialogs.push({ i: i, html: copy.outerHTML });
      }
      x.found = typed ? 'dead' : 'dialog';
      if (!(await shut(top))) { x.stuck = top; break; }     // a pop-up that would not close: the rest is read as it stands
      continue;
    }
    await stillScroll();
    if (x.bar) { if (Math.abs(window.scrollY - y0) > 2) await backTo(y0); continue; }
    if (Math.abs(window.scrollY - y0) > 60) {
      x.found = 'scroll';
      if (window.scrollY < 40) x.to = 'top';
      else {
        var hit = document.elementFromPoint(vw / 2, Math.min(vh - 1, 120));
        var sec = hit && (hit.closest('section[id]') || hit.closest('section, [id]'));
        if (sec && sec !== document.body && sec !== document.documentElement) {
          if (!sec.id) sec.id = 'rv-to-' + i;
          x.to = '#' + sec.id;
        }
      }
      /* a floating button the page shows only once it has been scrolled ("Back to top"): kept whole, for the
         copy of the page to show at the same point (the page is read at the top, where it is not there) */
      if (floatCopy) {
        var fb = floatCopy.getAttribute('data-rv-sw-i') === String(i) ? floatCopy : floatCopy.querySelector('[data-rv-sw-i="' + i + '"]');
        if (fb && x.to) { fb.setAttribute('data-rv-scroll', x.to); x.float = floatCopy.outerHTML; }
      }
      await backTo(y0);
      continue;
    }
    if (rec && sigOf(rec.scope) !== beforeSig) {
      x.found = 'switch';
      x.snap = await copyOf(rec);
      x.sig = sigOf(rec.scope);
      rec.found.push(i);
      /* a button alone: pressed again, does it put the section back? ("Show all" / "Show less") */
      if (x.alone) {
        b = live(i);
        if (b) await pressIn(b, rec.scope);
        if (sigOf(rec.scope) === beforeSig) { x.toggle = true; x.before = beforeHtml; }
      }
      continue;
    }
    if (x.scope && freshAnimations(anims, x.scope) >= 2) { x.found = 'replay'; continue; }
    /* nothing changed: a button of a row already chosen (the year on show) — the section as it is now is
       what it shows, if its row turns out to be a set */
    if (rec && !x.alone) { x.idle = true; x.snap = await copyOf(rec); x.sig = sigOf(rec.scope); }
  }

  /* ---- the sets: buttons that changed the same section, side by side, alike ---- */
  var sets = [];
  scopes.forEach(function (rec) {
    var left = rec.found.slice();
    var idle = info.map(function (y, j) { return j; }).filter(function (j) { return info[j].idle && info[j].scope === rec.scope; });
    while (left.length) {
      var first = left.shift(), group = [first];
      var a = info[first].el;
      for (var up = 0, box = a.parentElement; box && box !== rec.scope.parentElement && up < 5; box = box.parentElement, up++) {
        var mates = left.filter(function (j) { return info[j].shape === info[first].shape && box.contains(info[j].el); });
        if (mates.length) {
          left = left.filter(function (j) { return mates.indexOf(j) === -1; });
          /* the row's chosen button, which changed nothing when pressed */
          var chosen = idle.filter(function (j) { return info[j].shape === info[first].shape && box.contains(info[j].el); });
          idle = idle.filter(function (j) { return chosen.indexOf(j) === -1; });
          chosen.forEach(function (j) { info[j].found = 'switch'; });
          group = group.concat(mates, chosen).sort(function (p, q) { return p - q; });
          break;
        }
      }
      if (group.length === 1 && info[first].toggle) {
        /* a button alone that flips its section: two states, the button steps between them */
        info[first].found = 'step';
        info[first].step = 1;
        sets.push({ rec: rec, members: [], steps: [first], arrows: true, states: [info[first].before, info[first].snap], startK: 0 });
        continue;
      }
      sets.push({ rec: rec, members: group });
    }
  });

  /* ---- what differs between the copies of a section ---- */
  function parse(html) { var t = document.createElement('template'); t.innerHTML = html || ''; return t.content.firstElementChild; }
  function same(list) { for (var k = 1; k < list.length; k++) if (list[k] !== list[0]) return false; return true; }
  function kidsOf(n) { return arr(n.childNodes).filter(function (c) { return c.nodeType === 1 || (c.nodeType === 3 && /\S/.test(c.nodeValue)); }); }
  function shapeOf(ks) { return ks.map(function (c) { return c.nodeType === 1 ? c.tagName : '#'; }).join(','); }
  function bare(n) {
    var c = n.cloneNode(true);
    [c].concat(arr(c.querySelectorAll('*'))).forEach(function (e) {
      tidyStyle(e);
      if (e.hasAttribute('data-rv-sw-restless')) e.removeAttribute('style');
      arr(e.attributes).forEach(function (a) { if (/^data-rv-sw-/.test(a.name)) e.removeAttribute(a.name); });
    });
    return c.outerHTML;
  }
  function pathOf(root, el) {
    var p = [];
    for (; el && el !== root; el = el.parentElement) p.unshift(arr(el.parentElement.children).indexOf(el));
    return el === root ? p : null;
  }
  function atPath(root, p) { var el = root; for (var k = 0; k < p.length && el; k++) el = el.children[p[k]]; return el || null; }
  /* trees: one copy of the section per state. The points where they differ:
       { path, swap: [outerHTML per state] }        a part whose content differs (put in once per state)
       { path: [], inner: [innerHTML per state] }   the section itself, its own children differing
       { path, attrs: { name: [value per state] } } a part whose look alone differs
     holds(node): the node holds the set's own buttons (kept as one, its look changed in place, while it can be) */
  function differences(trees, holds) {
    var out = [];
    (function walk(nodes) {
      if (same(nodes.map(bare))) return;
      var ks = nodes.map(kidsOf);
      var structural = !same(ks.map(shapeOf));
      var text = false, changed = 0;
      if (!structural) ks[0].forEach(function (c, k) {
        var col = ks.map(function (kk) { return kk[k]; });
        if (c.nodeType === 3) { if (!same(col.map(function (t) { return t.nodeValue; }))) text = true; }
        else if (!same(col.map(bare))) changed++;
      });
      var path = pathOf(trees[0], nodes[0]);
      if (path === null) return;
      if (structural || text || (changed >= 2 && !holds(nodes[0]) && path.length)) {
        if (!path.length) out.push({ path: [], inner: nodes.map(function (n) { return n.innerHTML; }) });
        else { out.push({ path: path, swap: nodes.map(function (n) { return n.outerHTML; }) }); return; }
      }
      var names = {}, attrs = {}, n = 0;
      nodes.forEach(function (x) { arr(x.attributes).forEach(function (a) { if (!/^data-rv-/.test(a.name)) names[a.name] = 1; }); });
      Object.keys(names).forEach(function (name) {
        if (name === 'style' && nodes[0].hasAttribute('data-rv-sw-restless')) return;
        var v = nodes.map(function (x) { return x.getAttribute(name); });
        if (name === 'style' && same(nodes.map(function (x) { return x.style ? x.style.cssText : x.getAttribute(name); }))) return;
        if (!same(v)) { attrs[name] = v; n++; }
      });
      if (n) out.push({ path: path, attrs: attrs });
      if (!path.length && (structural || text)) return;
      ks[0].forEach(function (c, k) { if (c.nodeType === 1) walk(ks.map(function (kk) { return kk[k]; })); });
    })(trees);
    return out;
  }
  /* a section's values at a set's points, to tell its states apart (marks and inline styles left out) */
  function keyAt(root, diffs) {
    return diffs.map(function (d) {
      var el = atPath(root, d.path);
      if (!el) return '\u0000';
      if (d.inner) return plain(el).innerHTML;
      if (d.swap) return plain(el).outerHTML;
      return JSON.stringify(Object.keys(d.attrs).map(function (n) { return n === 'style' && el.style ? el.style.cssText : el.getAttribute(n); }));
    }).join('\u0001');
  }
  function holdsFor(g) { return function (n) { return !!(n.matches('[data-rv-tab^="' + g + ':"]') || n.querySelector('[data-rv-tab^="' + g + ':"]')); }; }
  /* which way an arrow goes through its set's states: a set read by pressing an arrow is in that arrow's order
     (forward, whichever way it points), its partner the other way */
  function dirOf(s, j) { return s.dirs && s.dirs[j] != null ? s.dirs[j] : info[j].step; }
  function markIn(root, s) {
    if (!root || !root.querySelectorAll) return;
    s.members.forEach(function (j, kk) {
      arr(root.querySelectorAll('[data-rv-sw-i="' + j + '"]')).forEach(function (e) {
        e.setAttribute('data-rv-tab', s.g + ':' + kk);
        if (s.hover) e.setAttribute('data-rv-tab-hover', String(s.hover));
      });
    });
    Object.keys(s.twins || {}).forEach(function (j) {
      arr(root.querySelectorAll('[data-rv-sw-i="' + j + '"]')).forEach(function (e) { e.setAttribute('data-rv-tab', s.g + ':' + s.twins[j]); });
    });
    (s.steps || []).forEach(function (j) {
      arr(root.querySelectorAll('[data-rv-sw-i="' + j + '"]')).forEach(function (e) {
        e.setAttribute('data-rv-tab-step', s.g + ':' + dirOf(s, j));
        if (s.stop) e.setAttribute('data-rv-tab-stop', '');
      });
    });
    if (root.matches) {
      var own = root.getAttribute('data-rv-sw-i');
      if (own !== null) {
        var kk = s.members.indexOf(+own);
        if (kk !== -1) { root.setAttribute('data-rv-tab', s.g + ':' + kk); if (s.hover) root.setAttribute('data-rv-tab-hover', String(s.hover)); }
        if (s.twins && s.twins[own] != null) root.setAttribute('data-rv-tab', s.g + ':' + s.twins[own]);
        if ((s.steps || []).indexOf(+own) !== -1) root.setAttribute('data-rv-tab-step', s.g + ':' + dirOf(s, +own));
      }
    }
  }
  /* the set's states read side by side: its points and how to tell where it is */
  function study(s) {
    var states = s.arrows ? s.states : s.members.map(function (j) { return info[j].snap; });
    if (states.length < 2 || states.some(function (h) { return !h; })) return false;
    s.trees = states.map(parse);
    if (s.trees.some(function (t) { return !t; })) return false;
    s.trees.forEach(function (t) { markIn(t, s); });
    s.diffs = differences(s.trees, holdsFor(s.g));
    if (!s.diffs.length) return false;
    s.keys = s.trees.map(function (t) { return keyAt(t, s.diffs); });
    return true;
  }
  sets.forEach(function (s, k) { s.g = 'sw' + k; s.ok = study(s); });

  /* ---- buttons that do what a set's button does (a timeline's dots and the list of the same years under it,
     shown on a phone): each pressed right after its twin, it changed nothing — so it is pressed again from
     another state, and kept as that button's twin if it brings the section to the same state ---- */
  for (var ai = 0; ai < info.length && !late(); ai++) {
    var ax = info[ai];
    if (!ax.idle || ax.found) continue;
    var host = null, hostK = -1;
    sets.forEach(function (s) {
      if (host || !s.ok || s.arrows || s.rec.scope !== ax.scope || s.members.indexOf(ai) !== -1) return;
      var k = s.keys.indexOf(keyAt(parse(ax.snap), s.diffs));
      if (k >= 0) { host = s; hostK = k; }
    });
    if (!host) continue;
    var other = host.members[hostK === 0 ? 1 : 0];
    if (other === undefined || !(await press(other))) continue;
    var ab = live(ai);
    if (!ab) continue;
    await pressIn(ab, ax.scope);
    if (liveKey(host) === host.keys[hostK]) {
      host.twins = host.twins || {};
      host.twins[ai] = hostK;
      ax.found = 'switch';
    }
  }

  /* ---- the arrows ---- */
  function depth(el) { var d = 0; for (var e = el; e; e = e.parentElement) d++; return d; }
  function nearestSet(scope, el) {
    var best = null, bestD = -1;
    sets.forEach(function (s) {
      if (!s.ok || s.arrows || s.rec.scope !== scope || s.members.length < 2) return;
      var els = s.members.map(live).filter(Boolean);
      if (els.length < 2) return;
      var box = els[0].parentElement;
      while (box && !els.every(function (e) { return box.contains(e); })) box = box.parentElement;
      for (var up = 0; box && box !== scope && up < 4 && !box.contains(el); up++) box = box.parentElement;
      if (!box || !box.contains(el)) return;
      if (depth(box) > bestD) { bestD = depth(box); best = s; }
    });
    return best;
  }
  /* the state whose points match most (an arrow may leave a mark of its own way: a slide's direction), when
     no state matches whole — and only when one state alone matches most, and more than half its points */
  function closest(keys, key) {
    var exact = keys.indexOf(key);
    if (exact >= 0) return exact;
    var parts = key.split('\u0001'), best = -1, bestN = -1, tie = false;
    keys.forEach(function (k, i) {
      var n = 0, ps = k.split('\u0001');
      ps.forEach(function (p, j) { if (p === parts[j]) n++; });
      if (n > bestN) { bestN = n; best = i; tie = false; } else if (n === bestN) tie = true;
    });
    return !tie && bestN * 2 > parts.length ? best : -1;
  }
  async function press(j) { var b = live(j); if (!b) return false; await pressIn(b, info[j].scope); return true; }
  function liveKey(s) { return s.rec.scope.isConnected ? keyAt(s.rec.scope.cloneNode(true), s.diffs) : ''; }
  var stepped = [];
  for (var si = 0; si < info.length && !late(); si++) {
    var st = info[si];
    if (!st.step || !st.scope || st.bar || st.found || stepped.indexOf(si) !== -1) continue;
    var sb = live(si);
    if (!sb || carouselBox(sb)) continue;
    if (bringIntoView(sb)) await settle(null);
    var set = nearestSet(st.scope, sb);
    if (set) {
      /* from the set's first button, one press: does it land on the next (or the last)? */
      if (!(await press(set.members[0]))) continue;
      await press(si);
      var k = closest(set.keys, liveKey(set)), n = set.members.length;
      st.landed = k + '/' + n;
      stepped.push(si);
      if (k === ((st.step % n) + n) % n) {
        st.found = 'step';
        set.steps = (set.steps || []).concat([si]);
      }
      continue;
    }
    /* arrows with no set beside them: pressed until the section is back where it began */
    var rec2 = recOf(st.scope);
    rec2.rows = true;
    if (rec2.init === null) { await markRestless(rec2.scope); rec2.init = await copyOf(rec2); rec2.initSig = sigOf(rec2.scope); }
    var startSig = sigOf(st.scope), snaps = [{ html: await copyOf(rec2), sig: startSig }], stop = false, back = false;
    for (var p = 0; p < o.maxSteps && !late(); p++) {
      await press(si);
      var s2 = sigOf(st.scope);
      if (s2 === startSig) { back = true; break; }
      if (s2 === snaps[snaps.length - 1].sig) { stop = true; break; }
      if (snaps.some(function (y) { return y.sig === s2; })) break;
      snaps.push({ html: await copyOf(rec2), sig: s2 });
    }
    stepped.push(si);
    if (snaps.length < 2 || !(back || stop)) continue;
    var cycle = { rec: rec2, members: [], arrows: true, stop: stop, states: snaps.map(function (y) { return y.html; }), steps: [si], startK: 0, g: 'sw' + sets.length, dirs: {} };
    cycle.dirs[si] = 1;
    st.found = 'step';
    /* its partner, the other way, in the same box */
    var partner = -1;
    info.forEach(function (y, j) { if (partner < 0 && j !== si && y.scope === st.scope && y.step === -st.step && !y.found && stepped.indexOf(j) === -1) partner = j; });
    if (partner >= 0) { cycle.steps.push(partner); cycle.dirs[partner] = -1; info[partner].found = 'step'; stepped.push(partner); }
    /* back to where it began: on round already, or back down the way it came */
    if (stop) for (var q = 0; q < snaps.length && sigOf(st.scope) !== startSig; q++) { if (partner < 0 || !(await press(partner))) break; }
    cycle.ok = study(cycle);
    sets.push(cycle);
  }

  /* back to how each set opened */
  sets.forEach(function (s3) { if (s3.ok && !s3.arrows) s3.startK = s3.keys.indexOf(keyAt(parse(s3.rec.init), s3.diffs)); });
  for (var r = 0; r < sets.length && !late(); r++) {
    var s3 = sets[r];
    if (!s3.ok || s3.arrows) continue;
    if (s3.startK >= 0 && liveKey(s3) !== s3.keys[s3.startK]) await press(s3.members[s3.startK]);
  }
  /* a set the page also switches as the pointer comes onto a button (a row of cards that opens the one pointed at):
     a button not chosen pointed at — does the set land on it? Then the pointer taken off: does it go back to
     where it was (s.hover = 'back') or stay (1)? Put back to how it opened after */
  for (var h = 0; h < sets.length && !late(); h++) {
    var sh = sets[h];
    if (!sh.ok || sh.arrows || sh.members.length < 2) continue;
    var was = closest(sh.keys, liveKey(sh)), to = was === 0 ? 1 : 0, hb = live(sh.members[to]);
    if (!hb || info[sh.members[to]].bar) continue;
    if (bringIntoView(hb)) await settle(null);
    await pointIn(hb, sh.rec.scope, true);
    var landed = closest(sh.keys, liveKey(sh)) === to;
    hb = live(sh.members[to]) || hb;
    await pointIn(hb, sh.rec.scope, false);
    if (landed) sh.hover = was >= 0 && closest(sh.keys, liveKey(sh)) === was ? 'back' : 1;
    if (sh.startK >= 0 && liveKey(sh) !== sh.keys[sh.startK]) await press(sh.members[sh.startK]);
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
  await backTo(0);

  /* ---- the marked copy of each section that has a set ---- */
  var out = [], claimed = [], dialogN = 0;
  scopes.forEach(function (rec) {
    var mine = sets.filter(function (s) { return s.ok && s.rec === rec; });
    if (!mine.length || !rec.init) return;
    var base = parse(rec.init), done = 0;
    mine.forEach(function (s) {
      markIn(base, s);
      var startK = s.arrows ? 0 : s.startK, states = s.trees.length;
      /* the section as the page opened it, when no button gave that: one more state, after the buttons' */
      if (startK < 0) startK = states;
      var at = s.diffs.map(function (d) { return atPath(base, d.path); });
      if (at.some(function (el, k) { return !el || el.tagName !== atPath(s.trees[0], s.diffs[k].path).tagName; })) return;
      s.diffs.forEach(function (d, k) {
        var el = at[k];
        if (d.attrs) {
          var other = {};
          Object.keys(d.attrs).forEach(function (name) {
            var v = d.attrs[name].slice();
            if (startK === states) v.push(el.getAttribute(name));
            if (name === 'class') el.setAttribute('data-rv-tab-classes', JSON.stringify({ g: s.g, c: v.map(function (c) { return c || ''; }) }));
            else other[name] = v;
          });
          if (Object.keys(other).length) el.setAttribute('data-rv-tab-attrs', JSON.stringify({ g: s.g, a: other }));
          return;
        }
        var parts = (d.inner || d.swap).slice();
        if (startK === states) parts.push(d.inner ? el.innerHTML : el.outerHTML);
        var frag = document.createDocumentFragment();
        parts.forEach(function (h, kk) {
          var t = document.createElement('template');
          /* the section's own children, held in a box that takes no part in its layout */
          t.innerHTML = d.inner ? '<div style="display:contents">' + h + '</div>' : h;
          var c = t.content.firstElementChild;
          if (!c) return;
          markIn(c, s);
          c.setAttribute('data-rv-tabpanel', s.g + ':' + kk);
          /* a copy not on show keeps its ids aside (et-runtime.js gives them to whichever copy is on show) */
          if (kk !== startK) {
            c.setAttribute('hidden', '');
            [c].concat(arr(c.querySelectorAll('[id]'))).forEach(function (e) { if (e.id) { e.setAttribute('data-rv-id', e.id); e.removeAttribute('id'); } });
          }
          frag.appendChild(c);
        });
        if (d.inner) { el.innerHTML = ''; el.appendChild(frag); }
        else el.parentNode.replaceChild(frag, el);
      });
      done++;
    });
    if (!done) return;
    claimed.push(rec.scope);
    out.push({ scope: rec.scope, base: base });
  });

  /* what the other buttons did: marked where they stand, in a section's marked copy or in the page */
  var marks = [];
  info.forEach(function (x, j) {
    if (!x.found || x.found === 'switch' || x.found === 'step') return;
    marks.push({ j: j, found: x.found, to: x.to, float: x.float, dialog: (dialogs.filter(function (d) { return d.i === j; })[0] || {}).html });
  });
  function markOne(el, m, put) {
    if (m.found === 'dead') el.setAttribute('data-rv-dead', 'popup');
    else if (m.found === 'scroll' && m.to) el.setAttribute('data-rv-scroll', m.to);
    else if (m.found === 'replay') el.setAttribute('data-rv-replay', '');
    else if (m.found === 'dialog' && m.dialog) {
      var id = 'rv-d' + (dialogN++);
      el.setAttribute('data-rv-dialog-open', id);
      var wrap = document.createElement('div');
      wrap.setAttribute('data-rv-dialog', id);
      wrap.setAttribute('hidden', '');
      wrap.innerHTML = m.dialog;
      put(wrap);
    }
  }
  out.forEach(function (x) {
    marks.forEach(function (m) {
      var el = x.base.querySelector('[data-rv-sw-i="' + m.j + '"]');
      if (!el) return;
      m.done = true;
      markOne(el, m, function (wrap) { x.base.appendChild(wrap); });
    });
    x.html = x.base.outerHTML;
  });

  window.__rvSwitchScopes = claimed;
  window.__rvApplySwitches = function () {
    out.forEach(function (x) {
      if (!x.scope.isConnected) return;
      var t = document.createElement('template');
      t.innerHTML = x.html;
      x.scope.parentNode.replaceChild(t.content, x.scope);
    });
    marks.forEach(function (m) {
      if (m.done) return;
      var el = live(m.j), scope = info[m.j].scope;
      if (!el && m.float) {
        /* not in the page at the top: put in, hidden until the page is scrolled (et-runtime.js data-rv-float) */
        var ft = document.createElement('template');
        ft.innerHTML = m.float;
        var f = ft.content.firstElementChild;
        if (f) { f.setAttribute('data-rv-float', ''); f.setAttribute('hidden', ''); document.body.appendChild(f); }
        return;
      }
      if (!el) return;
      markOne(el, m, function (wrap) {
        if (scope && scope.isConnected && scope.contains(el)) scope.appendChild(wrap);
        else el.insertAdjacentElement('afterend', wrap);
      });
    });
    /* a pop-up that would not close is not part of the page */
    info.forEach(function (x) { if (x.stuck && x.stuck.isConnected) x.stuck.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rv-sw-i], [data-rv-sw-restless]'), function (e) {
      e.removeAttribute('data-rv-sw-i');
      e.removeAttribute('data-rv-sw-restless');
    });
  };
  var found = {};
  info.forEach(function (x) { if (x.found) found[x.found] = (found[x.found] || 0) + 1; });
  var res = { buttons: info.length, found: found, sets: sets.filter(function (s) { return s.ok; }).length, sections: out.length };
  if (o.debug) res.each = info.map(function (x) { return [x.label.slice(0, 30), x.found || '', x.ms || 0, x.landed || '']; });
  return res;
}

module.exports = { switchRecorder: switchRecorder };
