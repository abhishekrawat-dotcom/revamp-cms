/* "Does the copy look like the original?" — the check run after every Lovable import (the owner, 16 Dec 2026: "Do
   I need to report the issues for each lovable import, can't it be fixed for each import globally?"). The original
   Lovable page and our copy of it are opened side by side, at a computer's size (1440 × 900) and a phone's
   (390 × 844), and compared the way a person compared them by hand for making-ai-work: how long and how wide each
   page is, its headings (the same words, in the same order, at the same places, drawn as wide), its buttons and
   links, its pictures (and the ones that do not load), its fonts, the errors the page reports, and screens of it
   taken while scrolling down both pages the way a visitor does — where the original shows something and the copy
   an empty screen (a section held while the page scrolls that did not play), or where the two plainly differ —
   and what its buttons do, pressed on both pages (a button that does something on the original and nothing in the
   copy). Every difference is said in words a non-technical person reads at a glance, with the matching pair of screens.

   Used in two places, with the same code:
     - lovable-scraper-service/server.js  POST /compare (headless Chrome on Cloud Run, behind the address guard);
     - tools/check-import.js              any imported event, from this machine's Chrome (read-only).

   What does not count (both pages are treated alike): Lovable's own "Edit with Lovable" badge, this app's preview
   ribbon, "Edit with AI" button and cookie notice, and what moves by itself or is someone else's (a <canvas> — the
   drifting dots of a background —, a film, an embedded frame): their area is left out of the comparison of screens.
   Small differences of a few pixels, a few percent of height or width, are within the tolerances below.

   runLookCheck(browser, opts) -> Promise<result>
     opts: { original: url, copy: { url } | { html, at: the address the page is shown at (its own links resolve
             there) }, sizes (default SIZES), deadlineAt (ms epoch: the walk is shortened to fit), hidden: link
             labels the import took out on purpose (its report already says so), log(text) }
     result: { version, same, title, differences: [{ code, sizes, words, shots: [{ size, k, original, copy }] }],
               numbers: { <size>: { original: {...}, copy: {...}, stops, blankStops, differentStops } }, ms,
               partial: true when time ran out before every size was walked }
   The pure parts (compareSize, finish, words…) are exported for the tests (functions/lib/look-check.test.js). */
'use strict';

var VERSION = 4;   // 2: each page in a window of its own (shownPage), 16 Dec 2026; 3: buttons pressed (pressButtons), 18 Dec 2026; 4: stretches between headings (gap), 18 Dec 2026
var SIZES = [
  { name: 'computer', width: 1440, height: 900, mobile: false, maxStops: 14 },
  { name: 'phone', width: 390, height: 844, mobile: true, maxStops: 16 }
];
var PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
var GRID = { cols: 72, rows: 45 };                // a screen, read as 72 × 45 cells (20 px on a computer)
var THUMB_W = { computer: 360, phone: 150 };      // the small pictures of a difference
var MAX_SHOT_PAIRS = 10;                          // pictures kept for the whole result
var PRESS_MS = 10000, PRESS_MAX = 30, PRESS_PER_SECTION = 3;   // the buttons pressed: time a size, how many, per section

/* The tolerances: below each, a difference is not one */
var TOL = {
  heightPx: 220, heightShare: 0.05,               // a page longer or shorter by more than both
  gapPx: 90, gapShare: 0.08,                      // the stretch between two headings (or the last and the end): longer or shorter by more than both
  widthPx: 6,                                     // wider than the screen by more: it scrolls sideways
  headingWidth: 0.035,                            // large headings wider (or narrower) by more than 3.5% (median)
  largeHeadingPx: 28,                             // what a "large" heading is
  blankDeviation: 0.004,                          // a screen with fewer cells than this off its main colour is empty
  contentDeviation: 0.03,                         // …and one with more than this shows something
  cellOff: 14,                                    // a cell this far (0–255) from the screen's main colour is "something"
  cellChanged: 42,                                // a cell this far from the original's same cell has changed
  changedShare: 0.32,                             // a screen with more of its cells changed looks different
  minScreensDifferent: 2,                         // fewer screens looking different is not reported
  usableShare: 0.3                                // a screen with less left once moving parts are left out is skipped
};

/* ---------------------------------------------------------------- in the page ---------------------------------- */

/* Hides what never counts and marks it (data-rv-look-noise), on both pages alike. Runs in the page. */
function hideNoise() {
  var css = '#lovable-badge,[data-rv-preview-ribbon],[data-rv-preview-edit],.rv-preview-edit,.rv-ck,[data-rv-theme-switcher]' +
    '{visibility:hidden!important}' +
    /* a page that scrolls smoothly on its own (scroll-behavior: smooth) would still be on its way when its screen is taken */
    'html,body{scroll-behavior:auto!important}';
  if (!document.getElementById('rv-look-noise')) {
    var st = document.createElement('style');
    st.id = 'rv-look-noise';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  var marked = 0;
  Array.prototype.forEach.call(document.querySelectorAll('#lovable-badge,[data-rv-preview-ribbon],[data-rv-preview-edit],.rv-ck,.rv-ck-embed,a[href*="lovable.dev"]'), function (el) {
    var fixed = false;
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) { if (getComputedStyle(e).position === 'fixed') { fixed = true; break; } }
    if (el.id === 'lovable-badge' || fixed || el.matches('[data-rv-preview-ribbon],[data-rv-preview-edit],.rv-ck,.rv-ck-embed')) {
      el.setAttribute('data-rv-look-noise', '');
      marked++;
    }
  });
  return marked;
}

/* What the page is: its size, headings (with where they are and how wide their words are drawn), buttons and links,
   pictures, fonts. Measured at the top of the page with every transform taken off for the moment of measuring
   (what moves in is often still shifted or scaled at its start), so both pages are measured as laid out. Runs in
   the page. */
function pageFacts() {
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function noise(el) { return !!(el.closest && el.closest('[data-rv-look-noise]')); }
  function shown(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var c = getComputedStyle(el);
    return c.display !== 'none' && c.visibility !== 'hidden';
  }
  var still = document.createElement('style');
  still.textContent = '*,*::before,*::after{transform:none!important;translate:none!important;scale:none!important;rotate:none!important;transition:none!important;animation-play-state:paused!important}';
  document.documentElement.appendChild(still);
  var out = { width: 0, height: 0, viewport: window.innerWidth, headings: [], links: [], pictures: 0, broken: [], canvases: 0, fonts: [], fontFiles: {} };
  try {
    var de = document.documentElement, b = document.body;
    out.width = Math.max(de.scrollWidth, b ? b.scrollWidth : 0);
    out.height = Math.max(de.scrollHeight, b ? b.scrollHeight : 0);
    var y0 = window.scrollY || 0;
    Array.prototype.forEach.call(document.querySelectorAll('h1,h2,h3'), function (h) {
      if (noise(h) || !shown(h)) return;
      var text = clean(h.innerText || h.textContent);
      if (!text) return;
      var r = h.getBoundingClientRect(), c = getComputedStyle(h), drawn = 0;
      var walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), n;
      while ((n = walk.nextNode())) {
        if (!/\S/.test(n.nodeValue)) continue;
        var rg = document.createRange();
        rg.selectNodeContents(n);
        var rs = rg.getClientRects();
        for (var i = 0; i < rs.length; i++) drawn += rs[i].width;
      }
      out.headings.push({ tag: h.tagName.toLowerCase(), text: text.slice(0, 120), y: Math.round(r.top + y0), size: parseFloat(c.fontSize) || 0,
        family: clean(String(c.fontFamily || '').split(',')[0]).replace(/^["']|["']$/g, ''), weight: c.fontWeight, drawn: Math.round(drawn) });
    });
    var seen = 0;
    Array.prototype.forEach.call(document.querySelectorAll('a,button'), function (a) {
      if (seen >= 250 || noise(a) || !shown(a)) return;
      var t = clean(a.innerText || a.textContent || a.getAttribute('aria-label'));
      if (!t || t.length > 80) return;
      /* what it is: a button (or a link that leads nowhere else), a link to a place on this page, or one to another
         page or site — which the import leads to this site's own pages or hides, as its report says */
      var href = a.tagName === 'A' ? String(a.getAttribute('href') || '') : '', kind = 'button';
      if (href && !/^javascript:/i.test(href)) {
        kind = 'away';
        try {
          var to = new URL(href, location.href);
          if (/^#/.test(href) || (to.origin === location.origin && to.pathname === location.pathname)) kind = 'here';
        } catch (e) { /* not an address */ }
      }
      out.links.push({ t: t, k: kind });
      seen++;
    });
    Array.prototype.forEach.call(document.images, function (img) {
      if (noise(img) || !shown(img)) return;
      if (img.complete && img.naturalWidth === 0 && (img.currentSrc || img.src)) out.broken.push(String(img.currentSrc || img.src).split('?')[0].slice(-80));
      else out.pictures++;
    });
    out.canvases = document.querySelectorAll('canvas').length;
    var fam = {};
    if (document.fonts && document.fonts.forEach) {
      document.fonts.forEach(function (f) {
        var name = clean(f.family).replace(/^["']|["']$/g, '');
        if (!name) return;
        var e = fam[name] || (fam[name] = { family: name, faces: 0, loaded: 0, variable: false });
        e.faces++;
        if (f.status === 'loaded') e.loaded++;
        if (/\d\s+\d/.test(String(f.weight || ''))) e.variable = true;
      });
    }
    out.fonts = Object.keys(fam).map(function (k) { return fam[k]; });
    try {
      (performance.getEntriesByType('resource') || []).forEach(function (e) {
        var m = /\.(woff2|woff|ttf|otf)(?:$|[?#])/i.exec(String(e.name || ''));
        if (m) { var ext = m[1].toLowerCase(); out.fontFiles[ext] = (out.fontFiles[ext] || 0) + 1; }
      });
    } catch (e) { /* no timing here */ }
  } finally {
    still.remove();
  }
  return out;
}

/* Where, on the screen as it is now, something is that does not count (moving or someone else's): canvases, films,
   embedded frames and what hideNoise marked. Runs in the page. -> [[x, y, w, h]] */
function noiseRects() {
  var vw = window.innerWidth, vh = window.innerHeight, out = [];
  Array.prototype.forEach.call(document.querySelectorAll('canvas,video,iframe,[data-rv-look-noise]'), function (el) {
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return;
    if (getComputedStyle(el).visibility === 'hidden' && !el.hasAttribute('data-rv-look-noise')) return;
    out.push([Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]);
  });
  return out.slice(0, 60);
}

/* Scrolls to y in small steps, the way a visitor's wheel does, so what plays on scrolling plays. Runs in the page. */
function glideTo(y, steps, stepMs) {
  return new Promise(function (resolve) {
    var from = window.scrollY || 0, i = 0;
    (function next() {
      i++;
      window.scrollTo(0, Math.round(from + (y - from) * i / steps));
      if (i >= steps) return resolve(window.scrollY || 0);
      setTimeout(next, stepMs);
    })();
  });
}

/* In a blank page of the same browser: a screen read as a grid of cells (its colours), and its small picture.
   Runs in that page. -> { rgb: [r,g,b,…] (cols × rows), thumb: data URL | '' } */
function readScreen(dataUrl, cols, rows, thumbW) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = cols; c.height = rows;
      var x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, cols, rows);
      var d = x.getImageData(0, 0, cols, rows).data, rgb = new Array(cols * rows * 3);
      for (var i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
      var thumb = '';
      if (thumbW) {
        var t = document.createElement('canvas');
        t.width = thumbW; t.height = Math.round(img.height * thumbW / img.width);
        var tx = t.getContext('2d');
        tx.imageSmoothingEnabled = true;
        tx.imageSmoothingQuality = 'high';
        tx.drawImage(img, 0, 0, t.width, t.height);
        thumb = t.toDataURL('image/jpeg', 0.72);
      }
      resolve({ rgb: rgb, thumb: thumb });
    };
    img.onerror = function () { reject(new Error('the screen could not be read')); };
    img.src = dataUrl;
  });
}

/* Presses the page's buttons, a few in each section, and says for each whether pressing it did something a visitor
   sees: the words, the parts shown or chosen, or where things stand changed in its section, a pop-up opened, or the
   page scrolled (18 Dec 2026: CIO Annual Conclave's copy was "Looks the same" while its year buttons, arrows,
   quote buttons and photo pop-ups did nothing — still screens never press anything). Buttons that send a form, or
   whose words say they buy, book, sign up or send, are left alone; a pop-up opened is closed again, a menu opened is
   closed again. Within budgetMs. Runs in the page. -> { pressed: [{ l: label, did: '' | 'changed' | 'popup' |
   'scroll' }], more: true when buttons were left unpressed } */
function pressButtons(maxButtons, perSection, budgetMs) {
  var until = Date.now() + budgetMs;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function shown(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden],[data-rv-look-noise]');
  }
  function label(el) { return (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function popups() {
    return Array.prototype.filter.call(document.querySelectorAll('[role=dialog],[role=alertdialog],[aria-modal=true],dialog[open],[data-rv-dialog]:not([hidden])'), shown);
  }
  function boxOf(el) { return el.closest('section,article,footer,aside,header,nav,[role=region]') || document.body; }
  /* what a visitor sees of a section: its words, which of its parts are shown, chosen or styled, where they stand */
  function look(box) {
    var parts = [box.innerText], all = box.querySelectorAll('*'), b = box.getBoundingClientRect(), placed = 0;
    for (var i = 0; i < all.length && i < 3000; i++) {
      var e = all[i];
      parts.push((e.getAttribute('class') || '') + (e.hidden ? '#' : '') + (e.getAttribute('aria-selected') || '') + (e.getAttribute('aria-pressed') || '') + (e.getAttribute('aria-expanded') || '') + (e.getAttribute('data-state') || ''));
      if (placed < 80 && /^(IMG|H[1-6]|P|LI|FIGURE|BLOCKQUOTE)$/.test(e.tagName)) {
        var r = e.getBoundingClientRect();
        if (r.width && r.height) { placed++; parts.push(Math.round((r.left - b.left) / 24) + ',' + Math.round((r.top - b.top) / 24) + (getComputedStyle(e).opacity < 0.2 ? 'o' : '')); }
      }
    }
    return parts.join('|');
  }
  function quiet(minMs, capMs) {
    return new Promise(function (resolve) {
      var start = Date.now(), last = start, mo = new MutationObserver(function () { last = Date.now(); });
      mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      (function tick() {
        var t = Date.now();
        if ((t - start >= minMs && t - last >= 150) || t - start >= capMs) { mo.disconnect(); return resolve(); }
        setTimeout(tick, 50);
      })();
    });
  }
  var RISKY = /\b(submit|send|register|sign ?up|subscribe|buy|pay|book|checkout|log ?in|sign ?in|apply|download|delete|remove)\b/i;
  var all = Array.prototype.filter.call(document.querySelectorAll('button'), function (el) {
    return shown(el) && !el.disabled && !el.closest('form') && (el.getAttribute('type') || '').toLowerCase() !== 'submit' && label(el) && !RISKY.test(label(el));
  });
  var seen = {}, perBox = new Map(), picked = [];
  all.forEach(function (el) {
    var l = label(el), box = boxOf(el), n = perBox.get(box) || 0;
    if (seen[l] || n >= perSection) return;
    seen[l] = 1; perBox.set(box, n + 1); picked.push(l);
  });
  var more = picked.length > maxButtons;
  picked = picked.slice(0, maxButtons);
  var out = [];
  return (async function () {
    for (var i = 0; i < picked.length; i++) {
      if (Date.now() > until - 1200) { more = true; break; }
      var l = picked[i], el = Array.prototype.filter.call(document.querySelectorAll('button'), function (b) { return shown(b) && label(b) === l; })[0];
      if (!el) continue;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      await wait(120);
      var box = boxOf(el), before = look(box), open0 = popups().length, y0 = window.scrollY;
      try { el.click(); } catch (e) { continue; }
      await quiet(250, 1000);
      var opened = popups().length > open0, moved = Math.abs(window.scrollY - y0) > 60;
      var did = opened ? 'popup' : moved ? 'scroll' : (box.isConnected && look(box) !== before) || !box.isConnected ? 'changed' : '';
      out.push({ l: l, did: did });
      /* put back: a pop-up closed, a menu shut */
      if (opened) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        await quiet(150, 600);
        popups().forEach(function (p) {
          var x = Array.prototype.filter.call(p.querySelectorAll('button'), function (b) { return shown(b) && (/^(close|dismiss|×|✕|x)$/i.test(label(b)) || /close/i.test(b.getAttribute('aria-label') || '')); })[0];
          if (x) x.click();
        });
        await quiet(150, 600);
      } else if (did && (el.getAttribute('aria-expanded') === 'true' || /menu|navigation/i.test(l))) {
        try { el.click(); } catch (e) { /* as it is */ }
        await quiet(150, 600);
      }
    }
    window.scrollTo(0, 0);
    return { pressed: out, more: more };
  })();
}

/* ---------------------------------------------------------------- pure parts ----------------------------------- */

function norm(s) {
  return String(s || '').toLowerCase().replace(/[‘’“”"'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function quote(s, max) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  max = max || 48;
  return '“' + (s.length > max ? s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : s) + '”';
}
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function median(list) {
  if (!list.length) return 0;
  var s = list.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function listWords(items, max) {
  max = max || 3;
  var shown = items.slice(0, max).map(function (t) { return quote(t); });
  return shown.join(', ') + (items.length > max ? ' and ' + (items.length - max) + ' more' : '');
}

/* The headings of both pages paired in order (the longest run of the same words in the same order).
   -> { pairs: [[i, j]], missing: [i] (the original's, not in the copy at all), moved: [i] (in both, out of order),
        extra: [j] } */
function matchHeadings(a, b) {
  var A = a.map(function (h) { return norm(h.text); }), B = b.map(function (h) { return norm(h.text); });
  var n = A.length, m = B.length, L = [];
  for (var i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
  for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) L[i][j] = A[i] && A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  var pairs = [], inPair = {}, inPairB = {};
  for (i = 0, j = 0; i < n && j < m;) {
    if (A[i] && A[i] === B[j]) { pairs.push([i, j]); inPair[i] = 1; inPairB[j] = 1; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  var inB = {};
  B.forEach(function (t) { inB[t] = (inB[t] || 0) + 1; });
  var missing = [], moved = [], extra = [];
  A.forEach(function (t, k) { if (!t || inPair[k]) return; if (inB[t]) moved.push(k); else missing.push(k); });
  var inA = {};
  A.forEach(function (t) { inA[t] = 1; });
  B.forEach(function (t, k) { if (t && !inPairB[k] && !inA[t]) extra.push(k); });
  return { pairs: pairs, missing: missing, moved: moved, extra: extra };
}

/* Where a place of the original is on the copy: from the headings both have, in order (the page between two of them
   is stretched evenly), with the two pages' tops and ends. -> map(y) */
function placeMap(orig, copy, pairs) {
  var pts = [[0, 0]];
  pairs.forEach(function (p) {
    var yo = orig.headings[p[0]].y, yc = copy.headings[p[1]].y, last = pts[pts.length - 1];
    if (yo > last[0] && yc >= last[1]) pts.push([yo, yc]);
  });
  var endO = Math.max(orig.height, 1), endC = Math.max(copy.height, 1), tail = pts[pts.length - 1];
  if (endO > tail[0]) pts.push([endO, Math.max(endC, tail[1])]);
  return function (y) {
    for (var i = 1; i < pts.length; i++) {
      if (y <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i], f = (y - a[0]) / Math.max(1, b[0] - a[0]);
        return Math.round(a[1] + f * (b[1] - a[1]));
      }
    }
    return Math.round(y - endO + endC);
  };
}

/* Where to stop on the original: from the top, about one screen apart, to the end; fewer, further apart, on a
   very long page. -> [y] */
function stopsFor(height, vh, maxStops) {
  var end = Math.max(0, height - vh);
  if (end <= 0) return [0];
  var n = Math.min(maxStops, Math.max(2, Math.ceil(end / (vh * 0.9)) + 1));
  var out = [];
  for (var k = 0; k < n; k++) out.push(Math.round(k * end / (n - 1)));
  return out;
}

/* The cells covered by the rectangles (screen pixels) of a screen vw × vh read as cols × rows. -> { index: 1 } */
function maskCells(rects, vw, vh, cols, rows) {
  var out = {};
  (rects || []).forEach(function (r) {
    var x0 = Math.max(0, Math.floor(r[0] / vw * cols)), x1 = Math.min(cols - 1, Math.floor((r[0] + r[2] - 1) / vw * cols));
    var y0 = Math.max(0, Math.floor(r[1] / vh * rows)), y1 = Math.min(rows - 1, Math.floor((r[1] + r[3] - 1) / vh * rows));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) out[y * cols + x] = 1;
  });
  return out;
}

/* How much a screen shows: the share of its cells (those not masked) that are off the screen's main colour.
   -> { share, usable } (usable: the share of cells counted) */
function screenContent(rgb, mask, cells) {
  var lum = [], idx = [];
  for (var i = 0; i < cells; i++) {
    if (mask && mask[i]) continue;
    lum.push(0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);
    idx.push(i);
  }
  if (!lum.length) return { share: 0, usable: 0 };
  /* the main colour: the most common luminance, in steps of 8 */
  var hist = {}, best = 0, mode = 0;
  lum.forEach(function (v) { var k = Math.round(v / 8); hist[k] = (hist[k] || 0) + 1; if (hist[k] > best) { best = hist[k]; mode = k * 8; } });
  var off = 0;
  lum.forEach(function (v) { if (Math.abs(v - mode) > TOL.cellOff) off++; });
  return { share: off / lum.length, usable: lum.length / cells };
}

/* How different two screens are: the share of the cells (masked on neither) whose colour moved far. */
function screenChange(a, b, mask, cells) {
  var n = 0, changed = 0;
  for (var i = 0; i < cells; i++) {
    if (mask && mask[i]) continue;
    var d = Math.max(Math.abs(a[i * 3] - b[i * 3]), Math.abs(a[i * 3 + 1] - b[i * 3 + 1]), Math.abs(a[i * 3 + 2] - b[i * 3 + 2]));
    n++;
    if (d > TOL.cellChanged) changed++;
  }
  return n ? changed / n : 0;
}

/* The original's section seen at a place: the heading nearest above the middle of the screen. */
function sectionAt(headings, y, vh) {
  var mid = y + vh / 2, best = null;
  (headings || []).forEach(function (h) { if (h.y <= mid + vh * 0.25 && (!best || h.y >= best.y)) best = h; });
  return best ? best.text : '';
}

/* Where on the page most of a difference of length comes from: the shortest stretch between two headings both pages
   have (or the top, or the end) over which the copy gains (or loses) at least 60% of it. Pure.
   -> null | { from: heading | null (the top), to: heading | null (the end), next: true when the two are neighbours } */
function heightSpan(o, c, pairs, dh) {
  var pts = [{ y: 0, d: 0, h: null, i: -1 }];
  pairs.forEach(function (p, i) { pts.push({ y: o.headings[p[0]].y, d: c.headings[p[1]].y - o.headings[p[0]].y, h: o.headings[p[0]], i: i }); });
  pts.push({ y: o.height, d: dh, h: null, i: pairs.length });
  var best = null;
  for (var a = 0; a < pts.length; a++) {
    for (var b = a + 1; b < pts.length; b++) {
      var gain = pts[b].d - pts[a].d;
      if (gain * dh <= 0 || Math.abs(gain) < Math.abs(dh) * 0.6) continue;
      var len = pts[b].y - pts[a].y;
      if (!best || len < best.len) best = { len: len, from: pts[a].h, to: pts[b].h, next: pts[b].i - pts[a].i === 1 };
    }
  }
  return best && (best.from || best.to) ? { from: best.from, to: best.to, next: best.next } : null;
}

function labelOf(l) { return typeof l === 'string' ? l : (l && l.t) || ''; }
function countLabels(list) {
  var out = {};
  (list || []).forEach(function (l) { var k = norm(labelOf(l)); if (k) out[k] = (out[k] || 0) + 1; });
  return out;
}

/* The differences of one size. side: { facts, errors: [text], stops: [{ y, rgb, rects }] } for each page; size as
   in SIZES; opts.hidden: labels the import took out on purpose. Pure.
   -> { differences: [{ code, key, size, words, stops: [k] }], numbers } */
/* a length in plain words, counted in screens of this size (most people reading it are not technical: no pixels)
   -> 'a little' | 'about 1 screen' | 'about 2.5 screens' */
function screensOf(px, screenHeight) {
  var n = Math.round(px / Math.max(1, screenHeight) * 2) / 2;
  if (n < 1) return 'a little';
  return 'about ' + n + (n === 1 ? ' screen' : ' screens');
}

function compareSize(orig, copy, size, opts) {
  opts = opts || {};
  var o = orig.facts, c = copy.facts, out = [], where = size.name === 'phone' ? 'On a phone' : 'On a computer';
  var cols = GRID.cols, rows = GRID.rows, cells = cols * rows;
  var numbers = {
    original: { height: o.height, width: o.width, headings: o.headings.length, links: o.links.length, pictures: o.pictures, broken: o.broken.length, fonts: o.fonts, fontFiles: o.fontFiles, errors: (orig.errors || []).length },
    copy: { height: c.height, width: c.width, headings: c.headings.length, links: c.links.length, pictures: c.pictures, broken: c.broken.length, fonts: c.fonts, fontFiles: c.fontFiles, errors: (copy.errors || []).length },
    stops: 0, blankStops: [], differentStops: []
  };
  function add(code, key, words, stops, extra) {
    var d = { code: code, key: key, size: size.name, words: words, stops: stops || [] };
    if (extra) d.numbers = extra;
    out.push(d);
  }

  /* wider than the screen: the page scrolls sideways */
  var vw = size.width;
  if (c.width > vw + TOL.widthPx && o.width <= vw + TOL.widthPx) {
    add('sideways', 'sideways:' + size.name, where + ' the page is wider than the screen, so it scrolls sideways.', [0], { copyWidth: c.width, screen: vw });
  }

  /* the headings */
  var m = matchHeadings(o.headings, c.headings);
  /* where each heading both pages have is on each: [original y, copy y, its first words] */
  numbers.places = m.pairs.slice(0, 40).map(function (p) { return [o.headings[p[0]].y, c.headings[p[1]].y, o.headings[p[0]].text.slice(0, 32)]; });
  if (m.missing.length) {
    var gone = m.missing.map(function (i) { return o.headings[i].text; });
    add('headings-missing', 'headings-missing',
      (gone.length === 1 ? 'A heading of the original is missing: ' : gone.length + ' headings of the original are missing: ') + listWords(gone) + '.', []);
  }
  if (m.moved.length) {
    var moved = m.moved.map(function (i) { return o.headings[i].text; });
    add('headings-order', 'headings-order',
      (moved.length === 1 ? 'A heading comes at another place than in the original: ' : moved.length + ' headings come in another order than in the original: ') + listWords(moved) + '.', []);
  }

  /* the length of the page, and where the difference comes from */
  var dh = c.height - o.height;
  if (Math.abs(dh) > TOL.heightPx && Math.abs(dh) > o.height * TOL.heightShare) {
    var span = heightSpan(o, c, m.pairs, dh), why = '', at = [];
    var near = function (y) {
      var best = -1;
      (orig.stops || []).forEach(function (s, k) { if (best === -1 || Math.abs(s.y - y) < Math.abs(orig.stops[best].y - y)) best = k; });
      return best;
    };
    if (span) {
      if (!span.from) why = ', most of it before the ' + quote(span.to.text) + ' section';
      else if (!span.to) why = ', most of it after the ' + quote(span.from.text) + ' section, near the end';
      else if (span.next) why = ', most of it just before the ' + quote(span.to.text) + ' section';
      else why = ', most of it between the ' + quote(span.from.text) + ' and ' + quote(span.to.text) + ' sections';
      at = [near(((span.from ? span.from.y : 0) + (span.to ? span.to.y : o.height)) / 2 - size.height / 2)];
    }
    add('height', 'height:' + size.name, where + ' the page is ' + screensOf(Math.abs(dh), size.height) + ' ' + (dh > 0 ? 'longer' : 'shorter') + ' than the original' + why + '.',
      at.filter(function (k) { return k >= 0; }), { original: o.height, copy: c.height });
  } else {
    /* a stretch between two headings both pages have (or from the last to the end) that grew or shrank: a closed
       answer showing a line of itself, words left showing, a block missing — too little for the page's length to
       tell (CIO Annual Conclave 2027's answers, 18 Dec 2026: 144 px on a page of 15,000) */
    var marks = m.pairs.filter(function (p) { return o.headings[p[0]].y >= 0 && c.headings[p[1]].y >= 0; })
      .map(function (p) { return { o: o.headings[p[0]].y, c: c.headings[p[1]].y, text: o.headings[p[0]].text }; });
    marks.push({ o: o.height, c: c.height, text: null });
    var gaps = [];
    for (var gi = 1; gi < marks.length; gi++) {
      var a0 = marks[gi - 1], b0 = marks[gi], lenO = b0.o - a0.o, lenC = b0.c - a0.c;
      if (lenO <= 0 || lenC <= 0) continue;
      var dd = lenC - lenO;
      if (Math.abs(dd) > TOL.gapPx && Math.abs(dd) > lenO * TOL.gapShare) gaps.push({ from: a0, to: b0, dd: dd });
    }
    gaps.sort(function (x, y) { return Math.abs(y.dd) - Math.abs(x.dd); });
    if (gaps.length) {
      var g0 = gaps[0], stopAt = -1;
      (orig.stops || []).forEach(function (st, k) { if (stopAt === -1 || Math.abs(st.y - g0.from.o) < Math.abs(orig.stops[stopAt].y - g0.from.o)) stopAt = k; });
      var place = function (g) { return g.to.text ? 'between the ' + quote(g.from.text) + ' and ' + quote(g.to.text) + ' sections' : 'after the ' + quote(g.from.text) + ' section (to the end)'; };
      add('gap', 'gap:' + size.name, where + ', the copy has ' + gaps.slice(0, 3).map(function (g) {
        return Math.abs(Math.round(g.dd)) + ' px ' + (g.dd > 0 ? 'more' : 'less') + ' ' + place(g);
      }).join('; ') + ' than the original' + (g0.dd > 0 ? ' (something shows that the original keeps hidden, or space it does not have)' : ' (something of the original is missing there)') + '.',
        stopAt >= 0 ? [stopAt] : [], { gaps: gaps.slice(0, 3).map(function (g) { return [g.from.text, g.to.text, Math.round(g.dd)]; }) });
    }
  }

  /* the fonts: a font the original shows that does not load here; large headings drawn wider or narrower */
  var loadedC = {};
  c.fonts.forEach(function (f) { if (f.loaded) loadedC[norm(f.family)] = f; });
  var usedO = {};
  o.headings.forEach(function (h) { usedO[norm(h.family)] = h.family; });
  var notLoaded = o.fonts.filter(function (f) { return f.loaded && usedO[norm(f.family)] && !loadedC[norm(f.family)]; }).map(function (f) { return f.family; });
  if (notLoaded.length) {
    add('font-missing', 'font-missing:' + notLoaded.map(norm).join('|'), (notLoaded.length === 1 ? 'The font ' + quote(notLoaded[0]) + ' does not load, so another one shows.' : 'The fonts ' + listWords(notLoaded) + ' do not load, so others show.'), []);
  }
  var missingSet = {};
  notLoaded.forEach(function (f) { missingSet[norm(f)] = 1; });
  var ratios = [], otherFamily = null, ratioSample = null;
  m.pairs.forEach(function (p) {
    var ho = o.headings[p[0]], hc = c.headings[p[1]];
    if (ho.size < TOL.largeHeadingPx || !ho.drawn || !hc.drawn) return;
    if (norm(ho.family) !== norm(hc.family)) { if (!otherFamily) otherFamily = { original: ho.family, copy: hc.family }; return; }
    if (Math.abs(ho.size - hc.size) > 0.5) return;            // a heading set at another size is a layout matter, not the font's
    if (missingSet[norm(ho.family)]) return;                  // drawn in a stand-in font: the missing font is the difference, said above
    ratios.push(hc.drawn / ho.drawn);
    if (!ratioSample) ratioSample = ho.text;
  });
  if (otherFamily && !notLoaded.length) {
    add('font-other', 'font-other:' + norm(otherFamily.original), 'Large headings use another font: ' + quote(otherFamily.copy) + ' in place of the original’s ' + quote(otherFamily.original) + '.', []);
  }
  var r = median(ratios);
  if (ratios.length >= 2 && Math.abs(r - 1) > TOL.headingWidth) {
    var pct = Math.round(Math.abs(r - 1) * 100);
    var famO = {}, famC = {};
    o.fonts.forEach(function (f) { famO[norm(f.family)] = f; });
    c.fonts.forEach(function (f) { famC[norm(f.family)] = f; });
    add('font-wider', 'font-wider', 'Large headings use ' + (r > 1 ? 'a heavier, wider' : 'a lighter, narrower') + ' version of the font: they are drawn about ' + pct + '% ' + (r > 1 ? 'wider' : 'narrower') + ' than in the original.', [],
      { ratio: Math.round(r * 1000) / 1000, headings: ratios.length, originalFiles: o.fontFiles, copyFiles: c.fontFiles });
  }

  /* buttons and links */
  /* the original's buttons and links to places on its own page; its links to other pages and sites are the import's
     to lead to this site's pages or hide (its report says which), so they are not counted here */
  var mine = (o.links || []).filter(function (l) { return typeof l === 'string' || l.k !== 'away'; });
  var lo = countLabels(mine), lc = countLabels(c.links), hidden = countLabels(opts.hidden || []), lost = [];
  Object.keys(lo).forEach(function (k) {
    if (hidden[k] || /edit with lovable|lovable/.test(k)) return;
    if (!lc[k]) lost.push(labelOf(mine.filter(function (l) { return norm(labelOf(l)) === k; })[0]));
  });
  if (lost.length) {
    add('links-missing', 'links-missing',
      (lost.length === 1 ? 'A button or link of the original is missing: ' : lost.length + ' buttons or links of the original are missing: ') + listWords(lost) + '.', []);
  }

  /* buttons pressed on both pages (pressButtons): one that does something on the original and nothing in the copy.
     A button the copy does not have is not one of these (links-missing says it, or the import took it out on
     purpose and its report says so). */
  if (orig.pressed && copy.pressed) {
    var inCopy = {}, works = 0, dead = [];
    copy.pressed.forEach(function (p) { inCopy[norm(p.l)] = p.did; });
    orig.pressed.forEach(function (p) {
      var k = norm(p.l);
      if (!p.did || !(k in inCopy)) return;
      if (inCopy[k]) works++; else dead.push(p.l);
    });
    numbers.buttons = { pressed: orig.pressed.length, work: works, dead: dead.length };
    if (dead.length) {
      add('buttons', 'buttons:' + size.name, where + ', ' + (dead.length === 1 ? 'a button does nothing in the copy that does something on the original: ' :
        dead.length + ' of ' + (works + dead.length) + ' buttons do nothing in the copy that do something on the original: ') + listWords(dead) + '.', []);
    }
  }

  /* pictures */
  if (c.broken.length > o.broken.length) {
    var nb = c.broken.length - o.broken.length;
    add('pictures-broken', 'pictures-broken:' + size.name, where + ' ' + plural(nb, 'picture does', 'pictures do') + ' not load.', [], { files: c.broken.slice(0, 6) });
  }
  var fewer = o.pictures - c.pictures;
  if (fewer > Math.max(1, Math.round(o.pictures * 0.1))) {
    add('pictures-missing', 'pictures-missing:' + size.name, where + ' ' + plural(fewer, 'picture', 'pictures') + ' of the original ' + (fewer === 1 ? 'is' : 'are') + ' missing (' + c.pictures + ' of ' + o.pictures + ' show).', []);
  }

  /* errors the page reports while it runs (the copy's own; the original's are not ours to mend) */
  var errs = (copy.errors || []).filter(function (e) { return (orig.errors || []).indexOf(e) === -1; });
  if (errs.length) add('errors', 'errors', 'The page reports ' + plural(errs.length, 'error', 'errors') + ' while it runs.', [], { errors: errs.slice(0, 5) });

  /* the screens, walked down both pages at matching places */
  var n = Math.min(orig.stops.length, copy.stops.length), blank = [], different = [];
  numbers.stops = n;
  for (var k = 0; k < n; k++) {
    var so = orig.stops[k], sc = copy.stops[k];
    if (!so.rgb || !sc.rgb) continue;
    var mask = maskCells((so.rects || []).concat(sc.rects || []), size.width, size.height, cols, rows);
    var co = screenContent(so.rgb, mask, cells), cc = screenContent(sc.rgb, mask, cells);
    if (co.usable < TOL.usableShare) continue;
    if (co.share > TOL.contentDeviation && cc.share < TOL.blankDeviation) { blank.push(k); continue; }
    /* a screen the original shows nearly empty (what comes in there has not come in yet) is not one the copy gets wrong */
    if (co.share < TOL.blankDeviation * 3) continue;
    if (screenChange(so.rgb, sc.rgb, mask, cells) > TOL.changedShare) different.push(k);
  }
  numbers.blankStops = blank;
  numbers.differentStops = different;
  /* blank screens, in runs: each run named by the original's section there */
  var runs = [];
  blank.forEach(function (k) { var last = runs[runs.length - 1]; if (last && k - last[last.length - 1] <= 1) last.push(k); else runs.push([k]); });
  runs.forEach(function (run) {
    var name = sectionAt(o.headings, orig.stops[run[0]].y, size.height);
    add('blank', 'blank:' + size.name + ':' + run[0], where + ', ' + (run.length === 1 ? 'a screen is' : run.length + ' screens are') + ' blank where the original shows ' +
      (name ? 'the ' + quote(name) + ' section' : 'something') + '.', run.slice(0, 2));
  });
  if (different.length >= TOL.minScreensDifferent) {
    var names = [];
    different.forEach(function (k) { var t = sectionAt(o.headings, orig.stops[k].y, size.height); if (t && names.indexOf(t) === -1) names.push(t); });
    add('looks', 'looks:' + size.name, where + ', ' + different.length + ' of ' + n + ' screens look different from the original' + (names.length ? ' (around ' + listWords(names, 2) + ')' : '') + '.', different.slice(0, 2));
  }
  return { differences: out, numbers: numbers };
}

/* The differences of every size as one list: the same difference seen at both sizes said once ("on a computer and a
   phone" is then left out of words that say neither). -> { same, title, differences } */
function finish(perSize) {
  var byKey = {}, list = [];
  perSize.forEach(function (s) {
    s.differences.forEach(function (d) {
      var key = d.key;
      if (byKey[key]) { byKey[key].sizes.push(d.size); byKey[key].stopsBySize[d.size] = d.stops; return; }
      var e = { code: d.code, key: key, sizes: [d.size], words: d.words, stopsBySize: {}, numbers: d.numbers };
      e.stopsBySize[d.size] = d.stops;
      byKey[key] = e;
      list.push(e);
    });
  });
  list.forEach(function (e) {
    if (e.sizes.length > 1) e.words = e.words.replace(/^On a (computer|phone)[ ,]+/, function () { return ''; }).replace(/^./, function (ch) { return ch.toUpperCase(); });
  });
  /* the most telling first */
  var ORDER = ['blank', 'buttons', 'sideways', 'headings-missing', 'font-missing', 'font-other', 'font-wider', 'height', 'gap', 'pictures-broken', 'pictures-missing', 'links-missing', 'headings-order', 'looks', 'errors'];
  list.sort(function (a, b) { return ORDER.indexOf(a.code) - ORDER.indexOf(b.code); });
  return { same: !list.length, title: list.length ? plural(list.length, 'difference', 'differences') + ' found' : 'Looks the same as the original', differences: list };
}

/* ---------------------------------------------------------------- the run -------------------------------------- */

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* A page set to a size, opened at an address — or, for our copy handed over as markup, at the address it is shown at,
   answered with that markup while every other request goes out as usual. Collects the page's own errors. */
async function openSide(page, side, size, timeoutMs, log) {
  var errors = [];
  page.on('pageerror', function (e) { if (errors.length < 20) errors.push(String((e && e.message) || e).split('\n')[0].slice(0, 160)); });
  await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: 1, isMobile: !!size.mobile, hasTouch: !!size.mobile });
  if (size.mobile) await page.setUserAgent(PHONE_UA);
  var url = side.url || side.at, opened = false;
  /* Once open, the page stays: a script of the page that sends it elsewhere (or reloads it) is stopped, so both
     pages are walked as they were opened. Our copy is answered with its markup at its address. */
  await page.setRequestInterception(true);
  page.on('request', function (req) {
    if (req.interceptResolutionState && req.interceptResolutionState().action === 'already-handled') return;
    var main = req.isNavigationRequest() && req.frame() === page.mainFrame();
    if (main && opened) {
      if (log) log('a page tried to go to ' + req.url().slice(0, 120) + ': stopped');
      return req.abort('aborted');
    }
    if (main && side.html != null && req.url().split('#')[0] === url.split('#')[0]) {
      return req.respond({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'Cache-Control': 'no-store' }, body: side.html });
    }
    req.continue();
  });
  try { await page.goto(url, { waitUntil: 'networkidle2', timeout: timeoutMs }); }
  catch (e) { /* a page that never goes quiet is checked as it stands */ }
  opened = true;
  await sleep(2500);
  try { await page.evaluate(hideNoise); } catch (e) { /* a page with no body yet */ }
  return errors;
}

/* Down the whole page and back, quickly, so what loads or plays on the way has (pictures, sections that come in);
   then what the page is. */
async function survey(page, size) {
  var h = await page.evaluate(function () { return document.documentElement.scrollHeight; });
  for (var y = 0; y < h; y += Math.round(size.height * 0.8)) {
    await page.evaluate(function (y) { window.scrollTo(0, y); }, y);
    await sleep(90);
  }
  await page.evaluate(function () { window.scrollTo(0, document.documentElement.scrollHeight); });
  await sleep(500);
  await page.evaluate(function () { window.scrollTo(0, 0); });
  await sleep(700);
  try { await page.evaluate(hideNoise); } catch (e) { /* as it was */ }
  return page.evaluate(pageFacts);
}

async function walk(page, ys, deadlineAt) {
  var stops = [];
  await page.evaluate(function () { window.scrollTo(0, 0); });
  await sleep(300);
  for (var k = 0; k < ys.length; k++) {
    if (deadlineAt && Date.now() > deadlineAt) break;
    await page.evaluate(glideTo, ys[k], 8, 45);
    /* a page that eases its own scrolling (a smooth-scroll script) is waited for, up to a second and a half, until
       it stands where it was sent */
    var at = -1;
    for (var w = 0; w < 6; w++) {
      await sleep(w ? 250 : 400);
      var now = await page.evaluate(function () { return Math.round(window.scrollY || 0); });
      if (Math.abs(now - ys[k]) <= 2 || now === at) { at = now; break; }
      at = now;
    }
    await sleep(800);   // what comes in as it is scrolled to has come in (most take half a second to a second)
    var rects = await page.evaluate(noiseRects);
    var shot = await page.screenshot({ type: 'jpeg', quality: 70, encoding: 'base64' });
    stops.push({ y: ys[k], at: at, shot: 'data:image/jpeg;base64,' + shot, rects: rects });
  }
  return stops;
}

/* Each page in a window of its own, never in a tab behind another. A tab behind another is hidden, and Chrome does
   not draw a hidden page: its requestAnimationFrame never runs, so the page's own script stands still wherever it
   waits for a frame. The original's did, ours did not (it sets its lengths at once): GSAP never gave the original
   making-ai-work's last held section its length, so the original was measured 1.5 screens shorter than a visitor
   sees it, and framer-motion's entrances stood where they start, so the original's cards were caught still sliding
   in, or not yet there, on screens of cio-awards and trendies-award (16 Dec 2026). The two pages are walked at the
   same time, so both must be shown at once: a window each. A puppeteer that cannot open a window gives a tab. */
/* pressButtons in a page, at most until untilMs; null when the page could not be pressed (it is then not compared) */
async function pressAll(page, untilMs, log) {
  var budget = untilMs - Date.now();
  if (budget < 2000) return null;
  try {
    await page.evaluate(function () { window.scrollTo(0, 0); });
    return await Promise.race([
      page.evaluate(pressButtons, PRESS_MAX, PRESS_PER_SECTION, budget - 500),
      sleep(budget + 1500).then(function () { return null; })
    ]);
  } catch (e) {
    if (log) log('the buttons could not be pressed (' + String((e && e.message) || e).slice(0, 120) + ')');
    return null;
  }
}

async function shownPage(browser) {
  try { return await browser.newPage({ type: 'window' }); } catch (e) { return browser.newPage(); }
}
function visibility(page) {
  return page.evaluate(function () { return document.visibilityState; }).catch(function () { return 'unknown'; });
}

async function runLookCheck(browser, opts) {
  opts = opts || {};
  var started = Date.now(), log = opts.log || function () {};
  var deadlineAt = opts.deadlineAt || (started + 100000);
  var sizes = opts.sizes || SIZES;
  var pages = [await shownPage(browser), await shownPage(browser), await shownPage(browser)];
  var lab = pages[2], perSize = [], numbers = {}, shots = {}, partial = false, failedSizes = null;
  try {
    await lab.setContent('<!DOCTYPE html><html><body></body></html>');
    for (var s = 0; s < sizes.length; s++) {
      var size = sizes[s];
      /* each size needs about a third of a minute; one that would not fit is left out, and the result says so */
      if (Date.now() > deadlineAt - 25000) { partial = true; break; }
      var po = pages[0], pc = pages[1];
      if (s > 0 || !po || !pc) {
        /* a fresh window for each size: a page laid out for one screen is opened again at the next */
        await Promise.all([po && po.close().catch(function () {}), pc && pc.close().catch(function () {})]);
        po = pages[0] = await shownPage(browser);
        pc = pages[1] = await shownPage(browser);
      }
      try {
        var navMs = Math.max(8000, Math.min(30000, deadlineAt - Date.now() - 40000));
        var errs = await Promise.all([openSide(po, { url: opts.original }, size, navMs, log), openSide(pc, opts.copy, size, navMs, log)]);
        var shown = await Promise.all([visibility(po), visibility(pc)]);
        if (shown[0] !== 'visible' || shown[1] !== 'visible') log(size.name + ': a page is not shown (original ' + shown[0] + ', copy ' + shown[1] + '): its own motion may stand still');
        var facts = await Promise.all([survey(po, size), survey(pc, size)]);
        var m = matchHeadings(facts[0].headings, facts[1].headings);
        var map = placeMap(facts[0], facts[1], m.pairs);
        var ysO = stopsFor(facts[0].height, size.height, size.maxStops);
        var ysC = ysO.map(function (y) { return Math.max(0, Math.min(Math.max(0, facts[1].height - size.height), map(y))); });
        var walkUntil = deadlineAt - (s < sizes.length - 1 ? 30000 : 6000);
        var walked = await Promise.all([walk(po, ysO, walkUntil), walk(pc, ysC, walkUntil)]);
        if (walked[0].length < ysO.length) partial = true;
        /* the buttons, pressed on both pages at once: about ten seconds a size, the walk of the next size kept first */
        var pressUntil = Math.min(Date.now() + PRESS_MS, deadlineAt - (s < sizes.length - 1 ? 50000 : 3000));
        var pressed = pressUntil - Date.now() > 3000 ? await Promise.all([pressAll(po, pressUntil, log), pressAll(pc, pressUntil, log)]) : [null, null];
        for (var side = 0; side < 2; side++) {
          for (var k = 0; k < walked[side].length; k++) {
            var st = walked[side][k];
            var read = await lab.evaluate(readScreen, st.shot, GRID.cols, GRID.rows, 0);
            st.rgb = read.rgb;
          }
        }
        var o = { facts: facts[0], errors: errs[0], stops: walked[0], pressed: pressed[0] && pressed[0].pressed },
          c = { facts: facts[1], errors: errs[1], stops: walked[1], pressed: pressed[1] && pressed[1].pressed };
        var res = compareSize(o, c, size, { hidden: opts.hidden });
        perSize.push(res);
        if (shown[0] !== 'visible' || shown[1] !== 'visible') res.numbers.notShown = shown;
        if (pressed[0] && pressed[0].more) res.numbers.buttonsLeft = true;
        numbers[size.name] = res.numbers;
        shots[size.name] = { original: walked[0], copy: walked[1] };
        log(size.name + ': ' + res.differences.length + ' differences, ' + res.numbers.stops + ' screens, ' + Math.round((Date.now() - started) / 1000) + ' s');
      } catch (err) {
        /* a tab that crashed or was taken away: this size is left out, the result says it is partial, the next size
           gets fresh tabs */
        log(size.name + ': could not be compared (' + String((err && err.message) || err).slice(0, 160) + ')');
        partial = true;
        (failedSizes = failedSizes || []).push(size.name);
        pages[0] = pages[1] = null;
        try { await po.close(); } catch (e) { /* gone */ }
        try { await pc.close(); } catch (e) { /* gone */ }
      }
    }
    if (!perSize.length) throw new Error('the pages could not be compared' + (failedSizes ? ' (' + failedSizes.join(', ') + ')' : ''));
    var result = finish(perSize);
    /* the pairs of small pictures: the screens each difference names (a difference that names none gets the first
       screen of its size when it is about the page as a whole, e.g. sideways scrolling) */
    var kept = 0;
    for (var d = 0; d < result.differences.length; d++) {
      var diff = result.differences[d];
      diff.shots = [];
      for (var z = 0; z < diff.sizes.length && kept < MAX_SHOT_PAIRS; z++) {
        var sz = diff.sizes[z], ks = diff.stopsBySize[sz] || [], pair = shots[sz];
        if (!pair) continue;
        for (var q = 0; q < ks.length && kept < MAX_SHOT_PAIRS; q++) {
          var kk = ks[q];
          if (!pair.original[kk] || !pair.copy[kk]) continue;
          var ta = await lab.evaluate(readScreen, pair.original[kk].shot, 1, 1, THUMB_W[sz] || 200);
          var tb = await lab.evaluate(readScreen, pair.copy[kk].shot, 1, 1, THUMB_W[sz] || 200);
          diff.shots.push({ size: sz, k: kk, original: ta.thumb, copy: tb.thumb });
          kept++;
        }
        if (z === 0 && diff.sizes.length > 1 && diff.shots.length) break;   // one size's pictures say it
      }
      delete diff.stopsBySize;
      delete diff.key;
    }
    /* every pair of screens, small (tools/check-import.js --out: for a person going through a page by eye) */
    if (opts.allScreens) {
      result.screens = {};
      for (var sn in shots) {
        result.screens[sn] = [];
        for (var i = 0; i < Math.min(shots[sn].original.length, shots[sn].copy.length); i++) {
          var a = await lab.evaluate(readScreen, shots[sn].original[i].shot, 1, 1, THUMB_W[sn] || 200);
          var b = await lab.evaluate(readScreen, shots[sn].copy[i].shot, 1, 1, THUMB_W[sn] || 200);
          result.screens[sn].push({ k: i, original: a.thumb, copy: b.thumb });
        }
      }
    }
    result.version = VERSION;
    result.numbers = numbers;
    result.ms = Date.now() - started;
    if (partial) result.partial = true;
    if (failedSizes) result.notCompared = failedSizes;
    return result;
  } finally {
    for (var p = 0; p < pages.length; p++) { try { if (pages[p]) await pages[p].close(); } catch (e) { /* gone */ } }
  }
}

module.exports = {
  screensOf: screensOf,
  VERSION: VERSION, SIZES: SIZES, GRID: GRID, TOL: TOL, PHONE_UA: PHONE_UA,
  runLookCheck: runLookCheck,
  /* in the page */
  hideNoise: hideNoise, pageFacts: pageFacts, noiseRects: noiseRects, readScreen: readScreen, pressButtons: pressButtons,
  /* pure (functions/lib/look-check.test.js) */
  norm: norm, matchHeadings: matchHeadings, placeMap: placeMap, stopsFor: stopsFor, maskCells: maskCells,
  screenContent: screenContent, screenChange: screenChange, sectionAt: sectionAt, heightSpan: heightSpan, compareSize: compareSize, finish: finish
};
