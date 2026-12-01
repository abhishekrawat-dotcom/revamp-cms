/* Books: the softcover cover (docs/bookstudio/BATCH2-PLAN.md A): how wide its spine is, where the wrap folds, how the
   cover's frames move when the spine changes, and moving a book saved before the cover existed onto it. ONE copy, used
   by the server (lib/api-books.js runs migrateBook as it puts a stored book together and before it saves one;
   lib/book-rules.js runs it on both sides of a comparison) and by the editor (books-app/: esbuild bundles this file, as
   it does book-rules.js; services/bookCover.ts types it). Plain CommonJS with no dependencies.

     spineWidthMm(pageCount, print)   -> { spineMm, textBlockMm, boardsMm, warning }   the spine from the page count and
                                         the printer's paper caliper, board caliper and glue allowance (it moved here
                                         from books-app's dimensionEngine.ts, which keeps calculateSpineWidthMm)
     spineOf(book)                    -> mm   the spine as it is now: the cover's printer's width when it has one, else
                                         the one worked out from the inner pages and the print settings (never stored)
     coverGeometry(size)              -> the outside wrap's geometry (below): folds, panels, safe zones, hinge, glue
     coverGeometryOf(book)            -> coverGeometry for a book: its page size and bleed, its spine as it is now
     placeCoverFrames(els, W, from, to) -> els   the outside wrap's frames, laid out for a `from` mm spine, moved to a
                                         `to` mm one: each frame edge moves with its panel (back 0, spine half the
                                         change, front the whole change), so a photo across the wrap stretches and a
                                         spine title stays centred; a turned frame moves its centre, never its size.
                                         The same list when the spine is the same.
     migrateBook(book)                -> book   a stored book in the current format (below)
     newCover(book)                   -> BookCover   an empty softcover for a book (the Designer's "Add a cover")
     clipAtFold(el, fold, side, reach) -> el   a back ('back') or front ('front') panel's photo or shape that runs up to
                                         reach mm past its spine fold, clipped at the fold (the same object otherwise)
     COVER_PAGE_IDS, BLANK_PAGE_IDS   the fixed ids a new cover's pages and a migrated book's blank pages are given

   coverGeometry: every position in mm, x from the back panel's trim-left (the outside wrap reads back | spine | front),
   y from the top trim, as the editor keeps a page's frames.
     size: { widthMm W, heightMm H, spineMm S, bleedMm b, hingeMm?, glueMm?, safeMm?, spineSafeMm? }
     -> {
       widthMm 2W+S, heightMm H, spineMm S, bleedMm b,
       trim  { x, y, w, h }  the wrap's trim (0, 0, 2W+S, H)       bleed { x, y, w, h }  the trim and b all round
       folds [W, W+S]        the two spine folds, left to right
       panels { back, spine, front }                               each { x, y, w, h }: back 0..W, spine W..W+S,
                                                                   front W+S..2W+S
       inside { insideFront, spine, insideBack }                   the inside wrap, printed on the sheet's other side
                                                                   and seen from inside: the inside front cover is on
                                                                   the left (0..W), the inside back on the right
       hingeMm h, hinges [W−h, W+S+h]                              the hinge score lines on the back and front panels
       hinge { back, front }                                       the strips between each hinge score and its fold
       glueMm g, glue { x: W−g, y: 0, w: S+2g, h: H }              where the inside of the cover is glued to the pages
                                                                   (the same place on both sides of the sheet)
       safeMm, spineSafeMm, safe { back, spine, front }            where words are safe: inside the trim by safeMm,
                                                                   clear of the hinge on the spine side, and on the
                                                                   spine clear of each fold by spineSafeMm
     }
   A size that is not a number counts as 0 (a negative one too); a zone never has a negative width or height (one that
   would is 0 wide, at its middle).

   migrateBook (the owner, 30 Nov 2026: existing books get a blank page 1 in the old front cover's place, plus a blank
   at the end when needed, so every inner page keeps its side). Only a book whose `cover` is undefined is moved; it
   never changes a book twice, and takes anything (a book that is not an object is returned as it is):
     - pages[0] with role front_cover becomes the outside wrap's front panel (x += W + S), keeping its id; a photo or
       shape that ran into its left bleed is clipped at the fold (clipAtFold), as is one of the back cover that ran into
       its right bleed: on the wrap that edge is the spine; a blank page 1
       (BLANK_PAGE_IDS.frontCover) takes its place;
     - an inside_front_cover page at index 1 becomes the cover's inside front page, keeping its id; a blank page takes
       its place too;
     - a last page with role back_cover becomes the back panel (x as it was; a frame id the front already uses gets
       "_back"; a background unlike the front's becomes a "Back cover background" frame under it), and an
       inside_back_cover page just before it the inside back page; when the inner pages would then be odd, a blank page
       (BLANK_PAGE_IDS.backCover) takes the back cover's place;
     - every other page keeps its index, side, folio and id, untouched; the manuscript's page links follow the pages
       that moved; layoutSpineMm is the spine of the inner pages as they now are;
     - a book with no front cover at index 0 gets cover: null (a Designer can add one), its pages as they were;
     - formatVersion becomes FORMAT_VERSION.
   Anything that is not a book (not an object with a pages list) is returned as it is. */
'use strict';

/* the defaults where a book's cover does not set its own (BookCover.hingeMm, glueMm): a perfect-bound softcover's hinge
   score and side glue sit about 6 mm from each spine fold */
var DEFAULT_HINGE_MM = 6;
var DEFAULT_GLUE_MM = 6;
/* words keep this far inside the trim when the page size gives no safe area (as preflightEngine.ts's own fallback) */
var DEFAULT_SAFE_MM = 6;
/* spine words keep this far from each fold (1/16 in, the usual printer's rule) */
var DEFAULT_SPINE_SAFE_MM = 1.6;
/* the format a book is stored in once migrateBook has seen it (BookProject.formatVersion) */
var FORMAT_VERSION = 2;
/* the ids a new cover's pages get (newCover), and the blank pages a migrated book gets in its covers' places; one that
   the book already uses gets "_2", "_3"… */
var COVER_PAGE_IDS = { outside: 'cover_outside', insideFront: 'cover_inside_front', insideBack: 'cover_inside_back' };
var BLANK_PAGE_IDS = { frontCover: 'page_blank_front_cover', insideFrontCover: 'page_blank_inside_front_cover', backCover: 'page_blank_back_cover' };
/* a frame edge this close to a fold counts as on it */
var EDGE_MM = 0.01;

/* ---------- the spine ---------- */
/* Calculates the spine width strictly from the page count, the printer-supplied paper caliper (mm per sheet of 2
   pages), the hardcover board caliper (if casebound) and the printer's adhesive and fold allowance. Moved unchanged
   from books-app/src/engines/dimensionEngine.ts (functions/lib/books-seams.test.js holds the old one beside it). */
function spineWidthMm(pageCount, print) {
  var leafCount = Math.ceil(Math.max(2, pageCount) / 2);
  var textBlockMm = leafCount * Math.max(0.05, print.paperCaliperMm);
  var boardsMm =
    print.bindingType === 'smyth_hardcover' || print.bindingType === 'layflat'
      ? Math.max(0, print.coverBoardCaliperMm) * 2
      : 0;
  var spineMm =
    print.bindingType === 'saddle_stitch'
      ? 0
      : Number((textBlockMm + boardsMm + Math.max(0, print.printerToleranceMm)).toFixed(2));

  var warning;
  if (print.bindingType === 'saddle_stitch' && pageCount > 64) {
    warning = 'Saddle stitching typically requires ≤ 64 pages and multiples of 4.';
  } else if (print.bindingType === 'saddle_stitch' && pageCount % 4 !== 0) {
    warning = 'Saddle stitching requires total page count to be a multiple of 4.';
  } else if (print.bindingType === 'smyth_hardcover' && pageCount % 8 !== 0) {
    warning = 'Smyth-sewn signatures print most economically in multiples of 8 or 16 pages.';
  }

  return { spineMm: spineMm, textBlockMm: Number(textBlockMm.toFixed(2)), boardsMm: Number(boardsMm.toFixed(2)), warning: warning };
}

/* ---------- the wrap's geometry ---------- */
function size(v, dflt) {
  var n = Number(v);
  if (v === undefined || v === null || v === '' || !isFinite(n)) n = dflt === undefined ? 0 : dflt;
  return n > 0 ? n : 0;
}
function rect(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }
/* a zone from x0 to x1 and y0 to y1; one that would be negative is 0 wide (or high), at its middle */
function zone(x0, x1, y0, y1) {
  if (x1 < x0) { x0 = x1 = (x0 + x1) / 2; }
  if (y1 < y0) { y0 = y1 = (y0 + y1) / 2; }
  return rect(x0, y0, x1 - x0, y1 - y0);
}

function coverGeometry(sz) {
  sz = sz || {};
  var W = size(sz.widthMm), H = size(sz.heightMm), S = size(sz.spineMm), b = size(sz.bleedMm);
  var h = size(sz.hingeMm, DEFAULT_HINGE_MM), g = size(sz.glueMm, DEFAULT_GLUE_MM);
  var safe = size(sz.safeMm, DEFAULT_SAFE_MM), spineSafe = size(sz.spineSafeMm, DEFAULT_SPINE_SAFE_MM);
  var front0 = W + S, total = 2 * W + S;
  /* the front and back keep words clear of the hinge on their spine side (and never nearer the fold than safeMm) */
  var spineSide = Math.max(h, safe);
  return {
    widthMm: total,
    heightMm: H,
    spineMm: S,
    bleedMm: b,
    trim: rect(0, 0, total, H),
    bleed: rect(-b, -b, total + 2 * b, H + 2 * b),
    folds: [W, W + S],
    panels: {
      back: rect(0, 0, W, H),
      spine: rect(W, 0, S, H),
      front: rect(front0, 0, W, H)
    },
    inside: {
      insideFront: rect(0, 0, W, H),
      spine: rect(W, 0, S, H),
      insideBack: rect(front0, 0, W, H)
    },
    hingeMm: h,
    hinges: [W - h, W + S + h],
    hinge: {
      back: zone(W - h, W, 0, H),
      front: zone(front0, front0 + h, 0, H)
    },
    glueMm: g,
    glue: zone(W - g, W + S + g, 0, H),
    safeMm: safe,
    spineSafeMm: spineSafe,
    safe: {
      back: zone(safe, W - spineSide, safe, H - safe),
      spine: zone(W + spineSafe, W + S - spineSafe, safe, H - safe),
      front: zone(front0 + spineSide, total - safe, safe, H - safe)
    }
  };
}

/* the spine as it is now: the printer's own width when the cover has one, else the one worked out from the inner pages
   and the print settings (0 when they can't give one) */
function spineOf(book) {
  book = book || {};
  var cover = isObj(book.cover) ? book.cover : {}, pages = Array.isArray(book.pages) ? book.pages : [];
  var override = Number(cover.spineOverrideMm);
  if (cover.spineOverrideMm != null && cover.spineOverrideMm !== '' && isFinite(override) && override >= 0) return override;
  var s = spineWidthMm(pages.length, isObj(book.printSettings) ? book.printSettings : {}).spineMm;
  return isFinite(s) && s > 0 ? s : 0;
}

/* the cover's geometry for a book: its page size and bleed, and its spine as it is now */
function coverGeometryOf(book) {
  book = book || {};
  var dim = book.dimensions || {}, cover = isObj(book.cover) ? book.cover : {};
  return coverGeometry({
    widthMm: dim.widthMm, heightMm: dim.heightMm, spineMm: spineOf(book), bleedMm: dim.bleedMm,
    hingeMm: cover.hingeMm, glueMm: cover.glueMm, safeMm: dim.safeAreaMm
  });
}

/* ---------- the cover's frames and the spine ---------- */
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
/* positions are kept to a ten-thousandth of a millimetre (no floating-point dust in a stored book) */
function round(v) { return Math.round(v * 1e4) / 1e4; }
/* how far a point at x (laid out for a `from` mm spine) moves when the spine changes by d: with its panel */
function spineShift(x, W, from, d) {
  if (x <= W + EDGE_MM) return 0;
  if (x >= W + from - EDGE_MM) return d;
  return d / 2;
}
function placeCoverFrames(elements, widthMm, fromSpineMm, toSpineMm) {
  var list = Array.isArray(elements) ? elements : [];
  var W = num(widthMm), from = Math.max(0, num(fromSpineMm)), to = Math.max(0, num(toSpineMm)), d = to - from;
  if (Math.abs(d) < 1e-9) return list;
  return list.map(function (el) {
    if (!isObj(el)) return el;
    var x = Number(el.xMm), w = Number(el.widthMm), h = Number(el.heightMm), r = Number(el.rotation) || 0;
    if (!isFinite(x) || !isFinite(w)) return el;
    var turned = Math.abs(((r % 180) + 180) % 180) > 1e-6;
    if (!turned) {
      var x0 = x + spineShift(x, W, from, d), x1 = x + w + spineShift(x + w, W, from, d);
      if (x0 === x && x1 === x + w) return el;
      return Object.assign({}, el, { xMm: round(x0), widthMm: round(Math.max(0, x1 - x0)) });
    }
    var rad = r * Math.PI / 180, half = (Math.abs(w * Math.cos(rad)) + Math.abs((isFinite(h) ? h : 0) * Math.sin(rad))) / 2, cx = x + w / 2;
    var s = (spineShift(cx - half, W, from, d) + spineShift(cx + half, W, from, d)) / 2;
    return s ? Object.assign({}, el, { xMm: round(x + s) }) : el;
  });
}

/* A photo or shape of the back or front panel that runs a little way past its spine fold (minor gaps, 1 Dec 2026): on
   the single cover page it was made on, that edge was the page's bleed; on the wrap it prints on the spine. Clipped at
   the fold: the back panel's right edge, or the front panel's left edge, moved to the fold (the photo keeps its fit and
   focal point, so it loses only the strip that was bleed). Only an upright frame centred on its panel, of a photo or a
   shape, reaching no more than reachMm (+ 0.5 mm) past the fold; anything else (words, a turned frame, a photo meant to
   run across the wrap) is returned as it is, the same object. */
var CLIP_TYPES = { image: 1, shape: 1 };
function clipAtFold(el, fold, side, reachMm) {
  if (!isObj(el) || !CLIP_TYPES[el.type]) return el;
  var r = Number(el.rotation) || 0;
  if (Math.abs(((r % 180) + 180) % 180) > 1e-6) return el;
  var x = Number(el.xMm), w = Number(el.widthMm);
  if (!isFinite(x) || !isFinite(w) || w <= 0) return el;
  var x1 = x + w, cx = x + w / 2, reach = Math.max(0, num(reachMm)) + 0.5;
  if (side === 'front') {
    if (!(cx > fold && x < fold - EDGE_MM && fold - x <= reach)) return el;
    return Object.assign({}, el, { xMm: round(fold), widthMm: round(x1 - fold) });
  }
  if (!(cx < fold && x1 > fold + EDGE_MM && x1 - fold <= reach)) return el;
  return Object.assign({}, el, { widthMm: round(fold - x) });
}

/* ---------- a new cover ---------- */
function freeIdIn(taken) {
  return function (base) { var id = base, n = 2; while (taken[id]) id = base + '_' + n++; taken[id] = 1; return id; };
}
function pageIdsOf(book) {
  var taken = {};
  (Array.isArray(book.pages) ? book.pages : []).forEach(function (p) { if (isObj(p) && p.id != null) taken[p.id] = 1; });
  return taken;
}
function paperOf(book) {
  var c = book && book.designSystem && book.designSystem.colors;
  return (c && typeof c.paper === 'string' && c.paper) || '#FFFFFF';
}
/* an empty softcover for the book as it is: its outside wrap only (the inside of the cover unprinted), laid out for its
   spine as it is now */
function newCover(book) {
  book = isObj(book) ? book : {};
  var id = freeIdIn(pageIdsOf(book))(COVER_PAGE_IDS.outside);
  return { kind: 'softcover', outside: { id: id, orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: paperOf(book), elements: [] },
    layoutSpineMm: spineOf(Object.assign({}, book, { cover: null })) };
}

/* ---------- moving a stored book onto the current format ---------- */
function blankPage(id, index, paper) {
  return { id: id, orderIndex: index, label: 'Blank', role: 'blank', backgroundColor: paper, elements: [] };
}
function byZ(a, b) { return num(a.zIndex) - num(b.zIndex); }
function migrateBook(book) {
  if (!isObj(book) || !Array.isArray(book.pages)) return book;
  if (book.cover !== undefined) return book.formatVersion === FORMAT_VERSION ? book : Object.assign({}, book, { formatVersion: FORMAT_VERSION });
  var pages = Array.isArray(book.pages) ? book.pages : [];
  var fc = pages[0];
  if (!isObj(fc) || fc.role !== 'front_cover') return Object.assign({}, book, { cover: null, formatVersion: FORMAT_VERSION });

  var dim = isObj(book.dimensions) ? book.dimensions : {};
  var W = size(dim.widthMm), H = size(dim.heightMm), b = size(dim.bleedMm), paper = paperOf(book);
  var freeId = freeIdIn(pageIdsOf(book));
  var last = pages.length - 1;
  var ifc = last >= 1 && isObj(pages[1]) && pages[1].role === 'inside_front_cover' ? pages[1] : null;
  var firstKept = ifc ? 2 : 1;
  var bc = last >= firstKept && isObj(pages[last]) && pages[last].role === 'back_cover' ? pages[last] : null;
  var ibc = bc && last - 1 >= firstKept && isObj(pages[last - 1]) && pages[last - 1].role === 'inside_back_cover' ? pages[last - 1] : null;

  /* the inner pages: every page keeps its index; the covers' places are blank pages */
  var inner = pages.slice(0, bc ? (ibc ? last - 1 : last) : pages.length);
  inner[0] = blankPage(freeId(BLANK_PAGE_IDS.frontCover), 0, paper);
  if (ifc) inner[1] = blankPage(freeId(BLANK_PAGE_IDS.insideFrontCover), 1, paper);
  if (bc && inner.length % 2 === 1) inner.push(blankPage(freeId(BLANK_PAGE_IDS.backCover), inner.length, paper));
  var S = spineOf({ pages: inner, printSettings: book.printSettings });

  /* the outside wrap: the back cover's frames on the back panel as they were, the front cover's on the front panel */
  var frontEls = (Array.isArray(fc.elements) ? fc.elements : []).filter(isObj);
  var backEls = bc ? (Array.isArray(bc.elements) ? bc.elements : []).filter(isObj) : [];
  var used = {}, frontGroups = {}, renamed = {};
  frontEls.forEach(function (el) { used[el.id] = 1; if (el.groupId) frontGroups[el.groupId] = 1; });
  var uniqueId = freeIdIn(used);
  var back = backEls.slice().sort(byZ).map(function (el) {
    var c = Object.assign({}, el);
    if (used[el.id]) { c.id = uniqueId(el.id + '_back'); renamed[el.id] = c.id; } else used[el.id] = 1;
    if (c.groupId && frontGroups[c.groupId]) c.groupId = c.groupId + '_back';
    /* the back cover's bleed on its right edge is the spine on the wrap */
    return clipAtFold(c, W, 'back', b);
  });
  var under = [];
  if (bc && String(bc.backgroundColor || '').toLowerCase() !== String(fc.backgroundColor || '').toLowerCase() && bc.backgroundColor) {
    under.push({ id: uniqueId('cover_back_background'), name: 'Back cover background', type: 'shape', xMm: -b, yMm: -b, widthMm: W + b, heightMm: H + 2 * b,
      rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 0,
      shape: { shapeKind: 'rectangle', fill: bc.backgroundColor, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 } });
  }
  /* the front cover's bleed on its left edge is the spine on the wrap */
  var front = frontEls.slice().sort(byZ).map(function (el) { return clipAtFold(Object.assign({}, el, { xMm: round(num(el.xMm) + W + S) }), W + S, 'front', b); });
  var elements = under.concat(back, front).map(function (el, i) { return el.zIndex === i + 1 ? el : Object.assign({}, el, { zIndex: i + 1 }); });

  var cover = { kind: 'softcover',
    outside: { id: fc.id, orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: fc.backgroundColor || paper, elements: elements },
    layoutSpineMm: S };
  if (ifc) cover.insideFront = ifc;
  if (ibc) cover.insideBack = ibc;

  var out = Object.assign({}, book, { pages: inner, cover: cover, formatVersion: FORMAT_VERSION });
  if (Array.isArray(book.contentSections) && bc) {
    out.contentSections = book.contentSections.map(function (s) {
      if (!isObj(s) || s.assignedPageId !== bc.id) return s;
      var n = Object.assign({}, s, { assignedPageId: fc.id });
      if (s.assignedElementId && renamed[s.assignedElementId]) n.assignedElementId = renamed[s.assignedElementId];
      return n;
    });
  }
  return out;
}

module.exports = { spineWidthMm: spineWidthMm, spineOf: spineOf, coverGeometry: coverGeometry, coverGeometryOf: coverGeometryOf,
  placeCoverFrames: placeCoverFrames, migrateBook: migrateBook, newCover: newCover, clipAtFold: clipAtFold,
  DEFAULT_HINGE_MM: DEFAULT_HINGE_MM, DEFAULT_GLUE_MM: DEFAULT_GLUE_MM, DEFAULT_SAFE_MM: DEFAULT_SAFE_MM, DEFAULT_SPINE_SAFE_MM: DEFAULT_SPINE_SAFE_MM,
  FORMAT_VERSION: FORMAT_VERSION, COVER_PAGE_IDS: COVER_PAGE_IDS, BLANK_PAGE_IDS: BLANK_PAGE_IDS };
