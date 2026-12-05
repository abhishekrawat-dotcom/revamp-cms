/* window.RevampPictureTools (ES5; loaded before editor-template-ui.js) — two of the site editor's picture tools.

   1. THIS EVENT'S PICTURES. The picture dialog (Replace image, Add a picture, Background picture) shows first the
      pictures the event already has — uploaded to it before, its gallery (Content › Gallery), its banner pictures —
      so a picture is reused in two clicks (Replace image, then the picture) instead of found on the computer and
      uploaded again. Upload and the web address stay below it exactly as they were. The list is the server's
      (GET /api/event/pictures, functions/lib/event-pictures.js): newest first, at most 60, each with a name. The
      small copies are loaded as they scroll into view. An event with no pictures shows nothing new.

   2. MOVE A PICTURE IN ITS FRAME. A picture its frame crops (object-fit: cover — most banner, card and people
      pictures) is dragged inside the frame to choose the part that shows: "Move in frame" in the picture's toolbar,
      or a double-click on the picture. It sets object-position in percent on the picture's own style (as the logo's
      alignment does), so it holds at every screen width. A light grid shows while dragging; the arrow keys nudge by
      1% (Shift: 10%); Enter or a click outside ends it; Escape puts it back. It is ONE undo step. A picture that is
      not cropped has nothing to move, and is not offered the tool. No zoom and no shapes: fewer controls.

     RevampPictureTools.overflow(natW, natH, boxW, boxH)  -> { x, y }: how many px of the picture the frame cuts off
     RevampPictureTools.parsePosition(text)               -> { x, y } in percent (50/50 when it says nothing readable)
     RevampPictureTools.dragPosition(start, dx, dy, over) -> { x, y }: start moved by dx/dy px of the frame, 0–100
     RevampPictureTools.nudgePosition(pos, key, big, over)-> { x, y }: one press of an arrow key
     RevampPictureTools.positionCss(pos)                  -> "32.5% 71%"
     RevampPictureTools.canMove(img, win)                 -> true for an <img> its frame crops
     RevampPictureTools.startMove(o)                      the tool; o: { img, canvas, busy(), onDone(changed), onBusy() }
                                                          -> true when it started
     RevampPictureTools.moving()                          -> true while a picture is being moved
     RevampPictureTools.load(eventId, authedFetch)        -> Promise<[{ url, thumb, name, alt, from }]> (never rejects)
     RevampPictureTools.forget(eventId)                   a picture was just uploaded: the list is asked again
     RevampPictureTools.stripHtml()                       the dialog's part, hidden until it has pictures
     RevampPictureTools.fill(holder, list, onPick)        -> how many tiles; onPick(picture) on a click */
(function (root) {
  'use strict';

  /* ---------- the percent maths (functions/lib/editor-picture-tools.test.js) ---------- */

  var MIN_OVERFLOW = 2;     // px: less than this is rounding, not a crop

  /* object-fit: cover scales the picture until it covers the frame on both axes: what sticks out, per axis */
  function overflow(natW, natH, boxW, boxH) {
    natW = +natW; natH = +natH; boxW = +boxW; boxH = +boxH;
    if (!(natW > 0 && natH > 0 && boxW > 0 && boxH > 0)) return { x: 0, y: 0 };
    var scale = Math.max(boxW / natW, boxH / natH);
    var x = natW * scale - boxW, y = natH * scale - boxH;
    return { x: x >= MIN_OVERFLOW ? x : 0, y: y >= MIN_OVERFLOW ? y : 0 };
  }
  function clamp(n) { return Math.max(0, Math.min(100, n)); }
  function round1(n) { return Math.round(n * 10) / 10; }

  var WORDS = { left: 0, top: 0, center: 50, right: 100, bottom: 100 };
  /* "50% 50%", "left center", "top", "30% bottom" -> percent on each axis; anything else on an axis: the middle */
  function parsePosition(text) {
    var parts = String(text == null ? '' : text).trim().toLowerCase().split(/\s+/).filter(Boolean);
    var x = null, y = null;
    function num(p) { var m = /^(-?\d+(?:\.\d+)?)%$/.exec(p); return m ? clamp(parseFloat(m[1])) : null; }
    if (parts.length === 1) {
      if (parts[0] === 'top' || parts[0] === 'bottom') y = WORDS[parts[0]];
      else if (WORDS.hasOwnProperty(parts[0])) x = WORDS[parts[0]];
      else x = num(parts[0]);
    } else if (parts.length >= 2) {
      var a = parts[0], b = parts[1];
      /* "top left" is the same as "left top" */
      if (a === 'top' || a === 'bottom' || b === 'left' || b === 'right') { var t = a; a = b; b = t; }
      x = WORDS.hasOwnProperty(a) && a !== 'top' && a !== 'bottom' ? WORDS[a] : num(a);
      y = WORDS.hasOwnProperty(b) && b !== 'left' && b !== 'right' ? WORDS[b] : num(b);
    }
    return { x: x == null ? 50 : x, y: y == null ? 50 : y };
  }

  /* The picture follows the pointer: dragged right by dx px it moves right by dx px. At X% the picture's left edge
     sits at -over.x * X / 100, so moving it right LOWERS the percent. An axis with nothing cut off does not move. */
  function dragPosition(start, dx, dy, over) {
    var x = start.x, y = start.y;
    if (over && over.x > 0) x = clamp(start.x - (dx / over.x) * 100);
    if (over && over.y > 0) y = clamp(start.y - (dy / over.y) * 100);
    return { x: round1(x), y: round1(y) };
  }
  /* an arrow key moves the picture its own way by 1% (10% with Shift), as dragging would */
  function nudgePosition(pos, key, big, over) {
    var by = big ? 10 : 1, x = pos.x, y = pos.y;
    if (over && over.x > 0) { if (key === 'ArrowLeft') x += by; else if (key === 'ArrowRight') x -= by; }
    if (over && over.y > 0) { if (key === 'ArrowUp') y += by; else if (key === 'ArrowDown') y -= by; }
    return { x: round1(clamp(x)), y: round1(clamp(y)) };
  }
  function positionCss(pos) { return round1(clamp(pos.x)) + '% ' + round1(clamp(pos.y)) + '%'; }

  /* ---------- the picture on the page ---------- */

  /* the box object-fit fills: the picture's own, without its border and padding */
  function contentBox(img, win) {
    var cs = win.getComputedStyle(img);
    function px(v) { return parseFloat(v) || 0; }
    return {
      w: img.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight),
      h: img.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom),
      fit: cs.objectFit, position: cs.objectPosition
    };
  }
  function overflowOf(img, win) {
    var box = contentBox(img, win);
    return overflow(img.naturalWidth, img.naturalHeight, box.w, box.h);
  }
  function canMove(img, win) {
    if (!img || img.tagName !== 'IMG' || !img.isConnected || !img.naturalWidth || !win) return false;
    var box;
    try { box = contentBox(img, win); } catch (e) { return false; }
    if (box.fit !== 'cover') return false;
    var over = overflow(img.naturalWidth, img.naturalHeight, box.w, box.h);
    return over.x > 0 || over.y > 0;
  }

  /* ---------- moving it ---------- */

  var movingNow = null;
  function moving() { return !!movingNow; }

  function startMove(o) {
    var img = o && o.img, canvas = o && o.canvas;
    if (movingNow || !img || !canvas || !canvas.win || !canMove(img, canvas.win)) return false;
    if (o.busy && o.busy()) { if (o.onBusy) o.onBusy(); return false; }
    var doc = root.document, win = canvas.win;
    var keptStyle = img.getAttribute('style');
    var over = overflowOf(img, win);
    var start = parsePosition(win.getComputedStyle(img).objectPosition), pos = { x: start.x, y: start.y };
    var drag = null, ended = false;

    var shield = doc.createElement('div');
    shield.className = 'tpl-pf-shield';
    shield.setAttribute('data-rv-editor', '');
    var box = doc.createElement('div');
    box.className = 'tpl-pf-box';
    box.innerHTML = '<span class="tpl-pf-grid" aria-hidden="true"></span>';
    var hint = doc.createElement('div');
    hint.className = 'tpl-pf-hint';
    hint.setAttribute('role', 'status');
    hint.textContent = 'Drag the picture to choose what shows. Enter when done, Esc to put it back.';
    shield.appendChild(box);
    shield.appendChild(hint);
    doc.body.appendChild(shield);
    movingNow = img;

    function rectNow() { return canvas.screenRect(img); }
    function scaleNow() { var own = img.getBoundingClientRect(), r = rectNow(); return own.width ? r.width / own.width : 1; }
    function place() {
      var r = rectNow();
      box.style.left = Math.round(r.left) + 'px'; box.style.top = Math.round(r.top) + 'px';
      box.style.width = Math.round(r.width) + 'px'; box.style.height = Math.round(r.height) + 'px';
      var below = r.bottom + 10, vh = root.innerHeight || doc.documentElement.clientHeight;
      hint.style.left = Math.max(8, Math.round(r.left)) + 'px';
      hint.style.top = Math.round(below + 34 > vh ? Math.max(8, r.top + 10) : below) + 'px';
    }
    function show() { img.style.objectPosition = positionCss(pos); }
    function inside(ev) { var r = rectNow(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; }

    function down(ev) {
      if (ev.button !== 0) return;
      ev.preventDefault(); ev.stopPropagation();
      if (!inside(ev)) { end(false); return; }             // a click outside the picture ends it, and keeps the move
      over = overflowOf(img, win);
      drag = { x: ev.clientX, y: ev.clientY, from: { x: pos.x, y: pos.y }, scale: scaleNow() || 1 };
      shield.classList.add('is-dragging');
    }
    function move(ev) {
      if (!drag) return;
      ev.preventDefault();
      pos = dragPosition(drag.from, (ev.clientX - drag.x) / drag.scale, (ev.clientY - drag.y) / drag.scale, over);
      show();
    }
    function up() { if (!drag) return; drag = null; shield.classList.remove('is-dragging'); }
    function key(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(true); return; }
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); end(false); return; }
      if (/^Arrow(Left|Right|Up|Down)$/.test(ev.key)) {
        ev.preventDefault(); ev.stopPropagation();
        over = overflowOf(img, win);
        pos = nudgePosition(pos, ev.key, ev.shiftKey, over);
        show();
        return;
      }
      /* Undo while moving puts the picture back; any other shortcut (Save) or Tab ends the move first, keeping it */
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === 'z') { ev.preventDefault(); ev.stopPropagation(); end(true); return; }
      if (ev.ctrlKey || ev.metaKey || ev.key === 'Tab') { end(false); return; }
      if (ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); }
    }
    function away() { end(false); }
    function end(putBack) {
      if (ended) return;
      ended = true; drag = null; movingNow = null;
      doc.removeEventListener('mousemove', move, true);
      doc.removeEventListener('mouseup', up, true);
      doc.removeEventListener('keydown', key, true);
      try { canvas.doc.removeEventListener('keydown', key, true); } catch (e) { /* the canvas was replaced */ }
      root.removeEventListener('blur', away);
      root.removeEventListener('resize', away);
      shield.remove();
      var changed = !putBack && (pos.x !== start.x || pos.y !== start.y) && img.isConnected;
      /* ETB2B AI began changing the page meanwhile: the move is put back, never mixed into its step */
      var busy = changed && o.busy && o.busy();
      if (!changed || busy) {
        if (img.isConnected) { if (keptStyle == null) img.removeAttribute('style'); else img.setAttribute('style', keptStyle); }
        changed = false;
      }
      if (busy && o.onBusy) o.onBusy();
      if (o.onDone) o.onDone(changed);
    }

    shield.addEventListener('mousedown', down);
    shield.addEventListener('wheel', function (ev) { ev.preventDefault(); }, { passive: false });
    doc.addEventListener('mousemove', move, true);
    doc.addEventListener('mouseup', up, true);
    doc.addEventListener('keydown', key, true);
    canvas.doc.addEventListener('keydown', key, true);
    root.addEventListener('blur', away);
    root.addEventListener('resize', away);
    place();
    return true;
  }

  /* ---------- this event's pictures ---------- */

  var KEEP_MS = 60000, kept = {};
  function forget(eventId) { delete kept[eventId]; }
  /* never rejects: a list that cannot be read leaves the dialog as it always was */
  function load(eventId, authedFetch) {
    if (!eventId || typeof authedFetch !== 'function') return Promise.resolve([]);
    var hit = kept[eventId];
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.list;
    var list = Promise.resolve().then(function () {
      return authedFetch('/api/event/pictures?eventId=' + encodeURIComponent(eventId));
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('not listed');
      return res.json();
    }).then(function (body) {
      return (body && Array.isArray(body.pictures) ? body.pictures : []).filter(function (p) {
        return p && typeof p.url === 'string' && /^https?:\/\//i.test(p.url);
      }).slice(0, 60);
    }).then(null, function () { delete kept[eventId]; return []; });
    kept[eventId] = { at: Date.now(), list: list };
    return list;
  }

  function stripHtml() {
    return '<div id="rv-pic-mine" class="rv-pic-mine" hidden>' +
      '<p class="rv-pic-mine-title" id="rv-pic-mine-title">This event’s pictures</p>' +
      '<div class="rv-pic-grid" role="list" aria-labelledby="rv-pic-mine-title"></div>' +
      '<p class="rv-pic-mine-or">Or use another picture</p>' +
      '</div>';
  }

  /* one tile per picture: a button (so the keyboard reaches it) holding the small copy, loaded as it comes into view */
  function fill(holder, list, onPick) {
    var grid = holder && holder.querySelector('.rv-pic-grid'), doc = holder && holder.ownerDocument;
    if (!grid || !doc) return 0;
    grid.innerHTML = '';
    var made = 0;
    (list || []).forEach(function (p) {
      if (!p || !p.url) return;
      var name = String(p.name || 'Picture'), from = String(p.from || '');
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'rv-pic-tile';
      b.setAttribute('role', 'listitem');
      b.title = name + (from && name.indexOf(from) !== 0 ? ' (' + from + ')' : '');
      b.setAttribute('aria-label', 'Use this picture: ' + name);
      var im = doc.createElement('img');
      im.setAttribute('loading', 'lazy');
      im.setAttribute('decoding', 'async');
      im.setAttribute('alt', name);
      im.width = 96; im.height = 72;
      /* the small copy could not be loaded: the picture itself; that one too: it is not offered */
      im.addEventListener('error', function () {
        if (im.getAttribute('src') !== p.url) { im.setAttribute('src', p.url); return; }
        b.remove();
        if (!grid.children.length) holder.hidden = true;
      });
      im.setAttribute('src', p.thumb || p.url);
      b.appendChild(im);
      b.addEventListener('click', function () { onPick(p); });
      grid.appendChild(b);
      made++;
    });
    holder.hidden = !made;
    return made;
  }

  root.RevampPictureTools = {
    overflow: overflow, parsePosition: parsePosition, dragPosition: dragPosition, nudgePosition: nudgePosition, positionCss: positionCss,
    canMove: canMove, startMove: startMove, moving: moving,
    load: load, forget: forget, stripHtml: stripHtml, fill: fill
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RevampPictureTools;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
