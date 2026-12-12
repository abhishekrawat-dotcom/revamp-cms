/* The cookie notice of a published site, and the keeper of what waits for the visitor's answer.

   On a page only when the publish transform found something that sets cookies to measure or follow visitors
   (functions/lib/site-cookies.js: an analytics or advertising tag, a pixel, an embedded map) — most sites have none,
   and never load this file. What was found is held back in the page's own HTML, so nothing of it can load first:

     <script type="text/plain" data-rv-consent="measure" [data-rv-consent-src] [data-rv-consent-type]>   a tag
     <script type="text/plain" data-rv-js-held data-rv-consent="measure">   a section's own script that loads a tag
     <img | iframe data-rv-consent="measure" data-rv-consent-src>            a pixel
     <iframe data-rv-consent="embed" data-rv-consent-src>                    a map

   The notice, at the foot of the page:  "This site uses cookies to measure visits.  [Accept] [No thanks]"  with a
   link to the privacy policy (data-rv-privacy on this file's own tag; data-rv-cookies names what the page holds:
   "measure", "embed" or both).
     Accept      everything held back is let go, in the page's order, now and on every later visit;
     No thanks   nothing is; a map keeps its own "Show the map" button, which shows that one map.
   The answer is remembered for six months, per site, in the browser (localStorage "rv.cookies.<event id>":
   { v: 'yes' | 'no', t: when }); where the browser keeps nothing, it is asked on each page. Not a pop-up: the page
   stays in use, the focus is never taken or held, and on a phone it sits above a button fixed to the foot of the
   screen (a registration bar) instead of over it. In the site editor it does nothing at all.

   Plain ES5, no dependencies. window.RevampCookies = { answer() -> 'yes' | 'no' | '', accept(), decline(), reset() }. */
(function () {
  'use strict';
  var w = window, d = document;
  var SIX_MONTHS = 183 * 24 * 60 * 60 * 1000;
  var me = d.currentScript;
  var purposes = String((me && me.getAttribute('data-rv-cookies')) || 'measure').split(/\s+/);
  var privacy = (me && me.getAttribute('data-rv-privacy')) || '';
  if (!/^https?:\/\//i.test(privacy)) privacy = '';
  var root = d.documentElement;
  if (root.hasAttribute('data-rv-editing') || root.hasAttribute('data-rv-editor-mode')) return;

  function each(list, fn) { Array.prototype.forEach.call(list || [], fn); }
  function eventId() {
    var id = d.body && d.body.getAttribute('data-rv-event-id');
    return id && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : 'site';
  }
  function key() { return 'rv.cookies.' + eventId(); }
  var memory = '';
  function read() {
    try {
      var raw = w.localStorage.getItem(key());
      if (!raw) return memory;
      var v = JSON.parse(raw);
      if (!v || (v.v !== 'yes' && v.v !== 'no') || !(+v.t > 0) || Date.now() - v.t > SIX_MONTHS || v.t - Date.now() > 60000) {
        w.localStorage.removeItem(key());          // too old, or not ours: asked again
        return memory;
      }
      return v.v;
    } catch (e) { return memory; }
  }
  function write(v) {
    memory = v;
    try {
      if (v) w.localStorage.setItem(key(), JSON.stringify({ v: v, t: Date.now() }));
      else w.localStorage.removeItem(key());
    } catch (e) { /* a browser that keeps nothing: the answer holds for this page */ }
  }

  /* ---- what waits ---- */
  function runScript(old) {
    if (old.hasAttribute('data-rv-js-held')) {
      /* a section's own script, as et-runtime.js runs it */
      var section = old.closest('[data-rv-section]') || old.parentElement;
      old.removeAttribute('data-rv-consent');
      try { new Function('section', old.textContent).call(section, section); }
      catch (err) { if (w.console) w.console.error('[revamp] section script failed:', err); }
      return;
    }
    var s = d.createElement('script');
    each(old.attributes, function (a) {
      if (a.name === 'type' || a.name.indexOf('data-rv-consent') === 0) return;
      s.setAttribute(a.name, a.value);
    });
    var type = old.getAttribute('data-rv-consent-type');
    if (type) s.type = type;
    var src = old.getAttribute('data-rv-consent-src');
    if (src) { s.async = false; s.src = src; }      // in the page's order, as written
    else s.text = old.textContent;
    old.parentNode.replaceChild(s, old);
  }
  function loadEmbed(frame) {
    var src = frame.getAttribute('data-rv-consent-src');
    if (!src) return;
    frame.removeAttribute('data-rv-consent-src');
    frame.removeAttribute('data-rv-consent');
    frame.hidden = false;
    frame.setAttribute('src', src);
    var ask = frame.previousElementSibling;
    if (ask && ask.hasAttribute('data-rv-ck-embed')) ask.parentNode.removeChild(ask);
  }
  function release() {
    root.setAttribute('data-rv-cookies', 'yes');
    each(d.querySelectorAll('script[data-rv-consent]'), runScript);
    each(d.querySelectorAll('img[data-rv-consent-src], iframe[data-rv-consent-src]'), loadEmbed);
  }
  /* a map that waits says so where it stands, with its own way in */
  function embedButtons() {
    each(d.querySelectorAll('iframe[data-rv-consent="embed"][data-rv-consent-src]'), function (frame) {
      var before = frame.previousElementSibling;
      if (before && before.hasAttribute('data-rv-ck-embed')) return;
      var box = d.createElement('div');
      box.className = 'rv-ck-embed';
      box.setAttribute('data-rv-ck-embed', '');
      var b = d.createElement('button');
      b.type = 'button'; b.className = 'rv-ck-btn rv-ck-yes'; b.textContent = 'Show the map';
      var note = d.createElement('p');
      note.textContent = 'The map comes from Google, which uses cookies.';
      box.appendChild(b); box.appendChild(note);
      b.addEventListener('click', function () { loadEmbed(frame); });
      frame.hidden = true;
      frame.parentNode.insertBefore(box, frame);
    });
  }

  /* ---- the notice ---- */
  var CSS = [
    '.rv-ck{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147482000;box-sizing:border-box;max-width:720px;margin:0 auto;padding:14px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;',
    'font:400 15px/1.5 var(--body-font-family,Inter,Arial,sans-serif);text-align:left;color:var(--rv-text,#191b1f);background:var(--rv-surface,#fff);border:1px solid rgba(128,128,128,.45);border-radius:var(--rv-radius,12px);box-shadow:0 8px 30px rgba(0,0,0,.22)}',
    '.rv-ck[hidden]{display:none}',
    '.rv-ck-text{flex:1 1 260px;margin:0;font:inherit;color:inherit}',
    '.rv-ck-text a{color:inherit;text-decoration:underline;text-underline-offset:3px;white-space:nowrap;display:inline-block;padding:10px 0;margin:-10px 0}',
    '.rv-ck-btns{display:flex;gap:10px;flex:0 0 auto}',
    '.rv-ck-btn{box-sizing:border-box;min-width:104px;min-height:44px;margin:0;padding:10px 18px;font:600 15px/1.2 var(--body-font-family,Inter,Arial,sans-serif);border-radius:var(--rv-radius,10px);border:1.5px solid var(--rv-text,#191b1f);cursor:pointer}',
    '.rv-ck-yes{background:var(--rv-text,#191b1f);color:var(--rv-surface,#fff)}',
    '.rv-ck-no{background:transparent;color:var(--rv-text,#191b1f)}',
    '.rv-ck-btn:focus-visible,.rv-ck-text a:focus-visible{outline:3px solid var(--theme-color,#2563eb);outline-offset:2px}',
    '.rv-ck-embed{box-sizing:border-box;min-height:160px;padding:24px 16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;border:1px dashed rgba(128,128,128,.6);border-radius:var(--rv-radius,12px);color:inherit}',
    '.rv-ck-embed p{margin:0;font:400 14px/1.5 var(--body-font-family,Inter,Arial,sans-serif);color:inherit;opacity:.85}',
    '@media (prefers-color-scheme:dark){.rv-ck{color:var(--rv-text,#f4f5f7);background:var(--rv-surface,#1c1e22)}.rv-ck-btn{border-color:var(--rv-text,#f4f5f7)}.rv-ck-yes{background:var(--rv-text,#f4f5f7);color:var(--rv-surface,#1c1e22)}.rv-ck-no{color:var(--rv-text,#f4f5f7)}}',
    '@media (max-width:560px){.rv-ck{left:8px;right:8px;bottom:8px;padding:12px;gap:8px}.rv-ck-text{flex-basis:100%;font-size:14px}.rv-ck-btns{flex:1 1 100%}.rv-ck-btn{flex:1 1 0}}',
    '@media print{.rv-ck{display:none}}'
  ].join('');
  var box = null;
  function words() {
    var measure = purposes.indexOf('measure') !== -1, embed = purposes.indexOf('embed') !== -1;
    return 'This site uses cookies to ' + (measure && embed ? 'measure visits and show a map' : embed ? 'show a map' : 'measure visits') + '.';
  }
  /* what is fixed to the foot of the screen under the notice: a registration bar, the preview's ribbon */
  function footClearance() {
    var need = 0, vh = w.innerHeight || root.clientHeight || 0;
    function fixedAncestor(n) {
      for (; n && n !== d.body && n.nodeType === 1; n = n.parentElement) {
        var pos = w.getComputedStyle(n).position;
        if (pos === 'fixed' || pos === 'sticky') return n;
      }
      return null;
    }
    var seen = [];
    each(d.querySelectorAll('[data-register-cta], a[data-rv-form], button[data-rv-form], [data-rv-preview-ribbon]'), function (n, i) {
      if (i > 60) return;
      var bar = n.hasAttribute('data-rv-preview-ribbon') ? n : fixedAncestor(n);
      if (!bar || seen.indexOf(bar) !== -1 || (box && box.contains(bar))) return;
      seen.push(bar);
      var r = bar.getBoundingClientRect();
      /* at the foot, and a bar (not a whole panel): the notice sits on top of it */
      if (r.height > 0 && r.height < vh * 0.4 && r.bottom >= vh - 4 && r.top > vh * 0.5) need = Math.max(need, vh - r.top);
    });
    return need;
  }
  var placing = false;
  function place() {
    if (!box || box.hidden || placing) return;
    placing = true;
    (w.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
      placing = false;
      if (!box || box.hidden) return;
      var gap = w.innerWidth && w.innerWidth <= 560 ? 8 : 16, up = 0;
      try { up = footClearance(); } catch (e) { up = 0; }
      box.style.bottom = (gap + up) + 'px';
      /* the end of the page can still be reached under the notice */
      d.body.style.paddingBottom = (box.offsetHeight + gap * 2 + up) + 'px';
    });
  }
  function hide() {
    if (!box) return;
    box.hidden = true;
    d.body.style.paddingBottom = '';
    w.removeEventListener('resize', place);
    w.removeEventListener('scroll', place);
  }
  function showNotice() {
    if (box) { box.hidden = false; place(); return; }
    var style = d.createElement('style');
    style.setAttribute('data-rv-ck-style', '');
    style.textContent = CSS;
    (d.head || root).appendChild(style);
    box = d.createElement('div');
    box.className = 'rv-ck';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Cookies on this site');
    box.setAttribute('data-rv-ck', '');
    var p = d.createElement('p');
    p.className = 'rv-ck-text';
    p.appendChild(d.createTextNode(words() + ' '));
    if (privacy) {
      var a = d.createElement('a');
      a.href = privacy; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Privacy policy';
      p.appendChild(a);
    }
    var btns = d.createElement('div');
    btns.className = 'rv-ck-btns';
    var yes = d.createElement('button'), no = d.createElement('button');
    yes.type = no.type = 'button';
    yes.className = 'rv-ck-btn rv-ck-yes'; yes.textContent = 'Accept';
    no.className = 'rv-ck-btn rv-ck-no'; no.textContent = 'No thanks';
    yes.addEventListener('click', accept);
    no.addEventListener('click', decline);
    btns.appendChild(yes); btns.appendChild(no);
    box.appendChild(p); box.appendChild(btns);
    /* first in the page, so the keyboard and a screen reader meet it first; the focus is left where it is */
    d.body.insertBefore(box, d.body.firstChild);
    w.addEventListener('resize', place);
    w.addEventListener('scroll', place, { passive: true });
    place();
  }

  function accept() { write('yes'); hide(); release(); }
  function decline() { write('no'); root.setAttribute('data-rv-cookies', 'no'); hide(); }
  function start() {
    if (!d.body) return;
    var v = read();
    if (v === 'yes') { release(); return; }
    /* a style for the map's own button, also when the notice is not shown again */
    embedButtons();
    if (v === 'no') {
      root.setAttribute('data-rv-cookies', 'no');
      if (d.querySelector('[data-rv-ck-embed]') && !d.querySelector('style[data-rv-ck-style]')) {
        var st = d.createElement('style');
        st.setAttribute('data-rv-ck-style', ''); st.textContent = CSS;
        (d.head || root).appendChild(st);
      }
      return;
    }
    showNotice();
  }

  w.RevampCookies = {
    answer: read, accept: accept, decline: decline,
    /* asks again (a "Cookie choices" link, should a site want one) */
    reset: function () { write(''); root.removeAttribute('data-rv-cookies'); showNotice(); }
  };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
})();
