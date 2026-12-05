/* RevampBlocks — the four blocks of the site editor's "Add element" menu that do something on the page:
   a countdown to the event, a video, a map of the venue and share buttons. One copy of their markup and rules, read
   by the editor (custom_editor.html, editor-template-ui.js addBlock), by the drawing of Basics into a saved site
   (rv-draw.js drawFacts, in the editor and on the server) and by the page itself (published, previewed, and the
   editor's canvas). Their looks are rv-blocks.css.

   ---------------------------------------------------------------------------------------------------------
   The markup (written by the editor; every piece passes functions/lib/sanitize.js as it is written here)
   ---------------------------------------------------------------------------------------------------------
     <div class="rv-block-countdown" data-rv-block="countdown" data-rv-countdown="2027-02-18T09:30" role="timer">
       <span class="rv-cd-unit"><span class="rv-cd-num" data-rv-cd="days"></span><span class="rv-cd-word" …>days</span></span>
       … hours, minutes
     </div>
       data-rv-countdown   the event's start as Basics hold it ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM", India time);
                           "" while Basics have no fixed start. Written when the block is added and again whenever
                           Basics are drawn into the site (drawBasics).
     <div class="rv-block-video" data-rv-block="video" data-rv-video="<the link that was pasted>">
       <iframe src="https://www.youtube-nocookie.com/embed/<id>" …></iframe>      (or player.vimeo.com/video/<id>)
     </div>
     <div class="rv-block-map" data-rv-block="map" data-rv-map="<venue, city>">
       <div class="rv-map-frame"><iframe src="https://www.google.com/maps?q=…&output=embed" …></iframe></div>
       <a class="rv-map-link" href="https://www.google.com/maps/dir/?api=1&destination=…">Get directions</a>
     </div>
     <div class="rv-block-share" data-rv-block="share" role="group" aria-label="Share this page">
       <a class="rv-share-btn" data-rv-share="linkedin|x|whatsapp" …> … <button data-rv-share="copy" …>
     </div>
   A video with no link and a map with no venue are an empty <div>: nothing for a visitor.

   ---------------------------------------------------------------------------------------------------------
   On a page (published, previewed, the editor's "Edit with AI" view)
   ---------------------------------------------------------------------------------------------------------
     countdown   days, hours and minutes to the start, counted again every second; shown once it has numbers
                 (data-rv-on). With no start, or once the event has started, it is hidden.
     share       each link gets its address from the page's own address when the page opens (its canonical link,
                 else where the visitor is); "Copy link" copies it and says so.
   In the editor's canvas (html[data-rv-editing]) nothing in the page is changed, so nothing of this is ever
   saved and the page never reads as changed: a stylesheet marked data-rv-editor shows the countdown's numbers of
   the moment, and rv-blocks.css says what a block is waiting for ("Add the event date in Basics").

   API: window.RevampBlocks (module.exports in Node). A plain script, ES5. A page that only wants the functions
   loads it with data-rv-lib on its <script>, and nothing starts. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.RevampBlocks = api;
  var me = root.document && root.document.currentScript;
  if (root.document && !(me && me.hasAttribute('data-rv-lib'))) api._start(root);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var IST_MINUTES = 330;                                   // India time is UTC+5:30, all year
  var SANDBOX = 'allow-scripts allow-same-origin allow-presentation';     // what sanitize.js gives every frame
  var VIDEO_WRONG = 'That is not a YouTube or Vimeo link. Open the video, copy its link from the address bar and paste it here.';
  var HINTS = {
    countdown: 'Add the event date in Basics',
    started: 'The event has started, so visitors no longer see this countdown',
    video: 'Select this block, then paste a YouTube or Vimeo link',
    map: 'Add the venue in Basics'
  };

  function str(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function enc(s) { return encodeURIComponent(String(s == null ? '' : s)); }
  function qsa(node, sel) { return Array.prototype.slice.call(node.querySelectorAll(sel)); }

  /* ---------- countdown ---------- */
  /* "2027-02-18" or "2027-02-18T09:30[:00]" -> its parts, or null for anything that is not a real date */
  function startParts(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    var p = { y: +m[1], m: +m[2], d: +m[3], h: m[4] == null ? 0 : +m[4], min: m[5] == null ? 0 : +m[5], timed: m[4] != null };
    if (p.m < 1 || p.m > 12 || p.d < 1 || p.h > 23 || p.min > 59) return null;
    if (p.d > new Date(Date.UTC(p.y, p.m, 0)).getUTCDate()) return null;          // 31 June, 30 February
    return p;
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  /* what the block keeps of the event's start: "" when Basics have no fixed one ("March 2027", "to be announced") */
  function startOf(ev) {
    var p = startParts(ev && ev.start);
    if (!p) return '';
    return p.y + '-' + two(p.m) + '-' + two(p.d) + (p.timed ? 'T' + two(p.h) + ':' + two(p.min) : '');
  }
  /* the moment the event starts, in India: a date without a time is the start of that day */
  function startMs(v) {
    var p = startParts(v);
    return p ? Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - IST_MINUTES * 60000 : null;
  }
  /* -> { state: 'none' } without a start, { state: 'started' } from the start on, else
        { state: 'before', days, hours, minutes }: whole minutes still to go, the one under way counted (so the last
        minute reads "1 minute", never three noughts) */
  function countdown(start, now) {
    var at = startMs(start);
    if (at == null) return { state: 'none' };
    var left = at - (now instanceof Date ? now.getTime() : +now);
    if (!(left > 0)) return { state: 'started' };
    var mins = Math.ceil(left / 60000);
    return { state: 'before', days: Math.floor(mins / 1440), hours: Math.floor((mins % 1440) / 60), minutes: mins % 60 };
  }
  var UNITS = [['days', 'day'], ['hours', 'hour'], ['minutes', 'minute']];
  function countdownWords(c) {
    return UNITS.map(function (u) { return c[u[0]] + ' ' + (c[u[0]] === 1 ? u[1] : u[0]); }).join(', ') + ' until the event starts';
  }
  function countdownHtml(start) {
    return '<div class="rv-block-countdown" data-rv-block="countdown" data-rv-countdown="' + esc(startOf({ start: start })) + '" role="timer">' +
      UNITS.map(function (u) {
        return '<span class="rv-cd-unit"><span class="rv-cd-num" data-rv-cd="' + u[0] + '"></span><span class="rv-cd-word" data-rv-cd-word="' + u[0] + '">' + u[0] + '</span></span>';
      }).join('') + '</div>';
  }

  /* ---------- video ----------
     parse: the one reading of a video link the product has (editor-fill.js RevampFill.videoInfo), handed in so this
     file needs no copy of it. -> { kind: 'youtube' | 'vimeo', id, src } or null for anything else (a file's
     address too: this block shows a YouTube or Vimeo player). YouTube plays from youtube-nocookie.com, which sets
     no cookie until the visitor presses play. */
  function videoPlayer(link, parse) {
    var v = typeof parse === 'function' ? parse(str(link)) : null;
    if (!v || !/^[\w-]+$/.test(String(v.id || ''))) return null;
    if (v.kind === 'youtube') return { kind: 'youtube', id: v.id, src: 'https://www.youtube-nocookie.com/embed/' + v.id };
    if (v.kind === 'vimeo') return { kind: 'vimeo', id: v.id, src: 'https://player.vimeo.com/video/' + v.id + '?dnt=1' };
    return null;
  }
  function videoInner(player) {
    return player ? '<iframe src="' + esc(player.src) + '" title="Video" loading="lazy" allowfullscreen sandbox="' + SANDBOX + '"></iframe>' : '';
  }
  function videoHtml(link, parse) {
    var player = videoPlayer(link, parse);
    return '<div class="rv-block-video" data-rv-block="video" data-rv-video="' + (player ? esc(str(link)) : '') + '">' + videoInner(player) + '</div>';
  }

  /* ---------- venue map ---------- */
  /* the venue and the city as one place to look up ("Grand Hyatt, Mumbai"; the city once when the venue names it) */
  function placeOf(ev) {
    ev = ev || {};
    var venue = str(ev.venue), city = str(ev.city);
    if (venue && city && venue.toLowerCase().indexOf(city.toLowerCase()) !== -1) return venue;
    return [venue, city].filter(Boolean).join(', ');
  }
  /* Google Maps' plain embed and directions addresses: no key, the place as a query */
  function mapUrl(place) { return 'https://www.google.com/maps?q=' + enc(str(place)) + '&output=embed'; }
  function directionsUrl(place) { return 'https://www.google.com/maps/dir/?api=1&destination=' + enc(str(place)); }
  function mapInner(place) {
    place = str(place);
    if (!place) return '';
    return '<div class="rv-map-frame"><iframe src="' + esc(mapUrl(place)) + '" title="' + esc('Map of ' + place) + '" loading="lazy" sandbox="' + SANDBOX + '"></iframe></div>' +
      '<a class="rv-map-link" href="' + esc(directionsUrl(place)) + '" target="_blank" rel="noopener noreferrer">Get directions</a>';
  }
  function mapHtml(place) {
    place = str(place);
    return '<div class="rv-block-map" data-rv-block="map" data-rv-map="' + esc(place) + '">' + mapInner(place) + '</div>';
  }

  /* ---------- share ---------- */
  var SHARE = [
    { to: 'linkedin', word: 'LinkedIn', label: 'Share on LinkedIn', base: 'https://www.linkedin.com/sharing/share-offsite/' },
    { to: 'x', word: 'X', label: 'Share on X', base: 'https://x.com/intent/tweet' },
    { to: 'whatsapp', word: 'WhatsApp', label: 'Share on WhatsApp', base: 'https://wa.me/' }
  ];
  /* where each button leads for this page: the address, and its title where the network shows words */
  function shareUrls(url, title) {
    url = str(url); title = str(title);
    return {
      linkedin: SHARE[0].base + '?url=' + enc(url),
      x: SHARE[1].base + '?url=' + enc(url) + (title ? '&text=' + enc(title) : ''),
      whatsapp: SHARE[2].base + '?text=' + enc(title ? title + ' ' + url : url)
    };
  }
  function shareHtml() {
    return '<div class="rv-block-share" data-rv-block="share" role="group" aria-label="Share this page">' +
      SHARE.map(function (s) {
        return '<a class="rv-share-btn" data-rv-share="' + s.to + '" href="' + s.base + '" target="_blank" rel="noopener noreferrer" aria-label="' + s.label + '">' +
          '<span class="rv-share-ic" aria-hidden="true"></span><span class="rv-share-word">' + s.word + '</span></a>';
      }).join('') +
      '<button class="rv-share-btn" type="button" data-rv-share="copy" aria-label="Copy link">' +
      '<span class="rv-share-ic" aria-hidden="true"></span><span class="rv-share-word" data-rv-share-said aria-live="polite">Copy link</span></button></div>';
  }

  /* ---------- one block's markup, as the editor adds it ----------
     opts: { event } the event as Basics hold it (countdown, map); { link, parse } a video's link and its reader */
  function html(kind, opts) {
    opts = opts || {};
    if (kind === 'countdown') return countdownHtml(opts.event && opts.event.start);
    if (kind === 'video') return videoHtml(opts.link, opts.parse);
    if (kind === 'map') return mapHtml(placeOf(opts.event));
    if (kind === 'share') return shareHtml();
    return '';
  }

  /* ---------- Basics drawn into a saved site (rv-draw.js drawFacts: the editor as it opens, the server on every
     save and every change of Basics) ----------
     Every countdown takes the start Basics hold now, every map the venue. watch(el), when given, is told of each
     block before it is changed. -> how many blocks changed */
  function drawBasics(doc, ev, watch) {
    if (!doc || !ev || typeof ev !== 'object') return 0;
    var changed = 0;
    var start = startOf(ev), place = placeOf(ev);
    qsa(doc, '[data-rv-block="countdown"]').forEach(function (el) {
      if ((el.getAttribute('data-rv-countdown') || '') === start) return;
      if (watch) watch(el);
      el.setAttribute('data-rv-countdown', start);
      changed++;
    });
    qsa(doc, '[data-rv-block="map"]').forEach(function (el) {
      if ((el.getAttribute('data-rv-map') || '') === place && (!place || el.querySelector('iframe'))) return;
      if (watch) watch(el);
      el.setAttribute('data-rv-map', place);
      el.innerHTML = mapInner(place);
      changed++;
    });
    return changed;
  }

  /* ---------- the page ---------- */
  var win = null, doc = null, root = null;
  function editing() { return !!root && root.hasAttribute('data-rv-editing'); }

  /* a visitor's page: the numbers, written into the block; hidden with no start and once the event has started */
  function paintCountdowns(now) {
    qsa(doc, '[data-rv-block="countdown"]').forEach(function (el) {
      var c = countdown(el.getAttribute('data-rv-countdown'), now);
      if (c.state !== 'before') {
        if (el.hasAttribute('data-rv-on')) el.removeAttribute('data-rv-on');
        if (!el.hidden) el.hidden = true;
        return;
      }
      UNITS.forEach(function (u) {
        var num = el.querySelector('[data-rv-cd="' + u[0] + '"]'), word = el.querySelector('[data-rv-cd-word="' + u[0] + '"]');
        var n = String(c[u[0]]), w = c[u[0]] === 1 ? u[1] : u[0];
        if (num && num.textContent !== n) num.textContent = n;
        if (word && word.textContent !== w) word.textContent = w;
      });
      var words = countdownWords(c);
      if (el.getAttribute('aria-label') !== words) el.setAttribute('aria-label', words);
      if (el.hidden) el.hidden = false;
      if (!el.hasAttribute('data-rv-on')) el.setAttribute('data-rv-on', '');
    });
  }

  /* the editor's canvas: the numbers of the moment from a stylesheet of the editor's own, the page left as saved */
  function cssString(s) { return '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/\n/g, ' ') + '"'; }
  function editorCss(d, now) {
    var seen = {}, out = [];
    qsa(d, '[data-rv-block="countdown"]').forEach(function (el) {
      var v = el.getAttribute('data-rv-countdown') || '';
      if (!v || seen[v] || !/^[\dT:-]+$/.test(v)) return;
      seen[v] = 1;
      var c = countdown(v, now), at = 'html[data-rv-editing] [data-rv-block="countdown"][data-rv-countdown="' + v + '"]';
      if (c.state === 'before') {
        UNITS.forEach(function (u) {
          out.push(at + ' [data-rv-cd="' + u[0] + '"]::before{content:' + cssString(c[u[0]]) + '}');
        });
      } else if (c.state === 'started') {
        out.push(at + ' .rv-cd-unit{display:none}');
        out.push(at + '::after{content:' + cssString(HINTS.started) + '}');
      }
    });
    return out.join('\n');
  }
  function paintEditor(now) {
    if (!doc.head) return;
    var st = doc.querySelector('style[data-rv-blocks-editor]');
    var css = editorCss(doc, now);
    if (!st) {
      if (!css) return;
      st = doc.createElement('style');
      st.setAttribute('data-rv-editor', '');            // never part of a saved or published page
      st.setAttribute('data-rv-blocks-editor', '');
      doc.head.appendChild(st);
    }
    if (st.textContent !== css) st.textContent = css;
  }

  /* the page's own address: the one it names as its own (a published page's canonical link), else where the
     visitor is, without the part after # */
  function pageAddress(d, loc) {
    var link = d.querySelector('link[rel="canonical"]'), href = link ? str(link.getAttribute('href')) : '';
    if (/^https?:\/\//i.test(href)) return href;
    return String((loc && loc.href) || '').replace(/#.*$/, '');
  }
  function pageTitle(d) {
    var og = d.querySelector('meta[property="og:title"]');
    return str((og && og.getAttribute('content')) || d.title).replace(/^Preview\s+·\s+/, '');
  }
  function paintShare() {
    var urls = null;
    qsa(doc, '[data-rv-block="share"] a[data-rv-share]').forEach(function (a) {
      if (!urls) urls = shareUrls(pageAddress(doc, win.location), pageTitle(doc));
      var href = urls[a.getAttribute('data-rv-share')];
      if (href && a.getAttribute('href') !== href) a.setAttribute('href', href);
    });
  }
  function copyText(text) {
    try {
      if (win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText) {
        return win.navigator.clipboard.writeText(text).then(function () { return true; }, function () { return oldCopy(text); });
      }
    } catch (e) { /* the older way below */ }
    return Promise.resolve(oldCopy(text));
  }
  function oldCopy(text) {
    var box = doc.createElement('textarea'), ok = false;
    box.value = text;
    box.setAttribute('readonly', '');
    box.setAttribute('style', 'position:fixed;top:0;left:0;opacity:0');
    doc.body.appendChild(box);
    try { box.select(); ok = doc.execCommand('copy'); } catch (e) { ok = false; }
    doc.body.removeChild(box);
    return ok;
  }
  function onClick(e) {
    var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    var btn = t && t.closest ? t.closest('[data-rv-block="share"] [data-rv-share="copy"]') : null;
    if (!btn || editing()) return;
    e.preventDefault();
    var url = pageAddress(doc, win.location), said = btn.querySelector('[data-rv-share-said]') || btn;
    copyText(url).then(function (ok) {
      if (!ok) { win.prompt('Copy this link', url); return; }
      said.textContent = 'Link copied';
      clearTimeout(btn.__rvSaid);
      btn.__rvSaid = setTimeout(function () { said.textContent = 'Copy link'; }, 2500);
    });
  }

  function refresh() {
    var now = new Date();
    if (editing()) { paintEditor(now); return; }
    paintCountdowns(now);
    paintShare();
  }
  function start(w) {
    win = w; doc = w.document; root = doc && doc.documentElement;
    if (!doc || !root) return;
    var go = function () {
      if (!doc.body) return;
      refresh();
      /* a block added, taken away or given another date (the editor; a page that changes in place) */
      if (w.MutationObserver) {
        var pending = null;
        new w.MutationObserver(function () { clearTimeout(pending); pending = setTimeout(refresh, 40); })
          .observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-rv-countdown'] });
        new w.MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ['data-rv-editing'] });
      }
      setInterval(function () { if (editing()) paintEditor(new Date()); else paintCountdowns(new Date()); }, 1000);
    };
    doc.addEventListener('click', onClick);
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go);
    else go();
  }

  return {
    KINDS: ['countdown', 'video', 'map', 'share'],
    HINTS: HINTS, VIDEO_WRONG: VIDEO_WRONG,
    html: html, videoInner: videoInner,
    startOf: startOf, startMs: startMs, countdown: countdown, countdownWords: countdownWords,
    videoPlayer: videoPlayer,
    placeOf: placeOf, mapUrl: mapUrl, directionsUrl: directionsUrl,
    shareUrls: shareUrls, pageAddress: pageAddress,
    drawBasics: drawBasics,
    _editorCss: editorCss,
    _start: start
  };
});
