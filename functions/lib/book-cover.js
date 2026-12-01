/* Books: the softcover cover (docs/bookstudio/BATCH2-PLAN.md): how wide its spine is, where the wrap folds, and moving
   a book saved before the cover existed onto it. ONE copy, used by the server (lib/api-books.js runs migrateBook as it
   puts a stored book together and before it saves one) and by the editor (books-app/: esbuild bundles this file, as it
   does book-rules.js; services/bookCover.ts types it). Plain CommonJS with no dependencies.

     spineWidthMm(pageCount, print)   -> { spineMm, textBlockMm, boardsMm, warning }   the spine from the page count and
                                         the printer's paper caliper, board caliper and glue allowance (it moved here
                                         from books-app's dimensionEngine.ts, which keeps calculateSpineWidthMm)
     coverGeometry(size)              -> the outside wrap's geometry (below): folds, panels, safe zones, hinge, glue
     coverGeometryOf(book)            -> coverGeometry for a book: its page size and bleed, its spine as it is now
     migrateBook(book)                -> book   a stored book in the current format. Phase 0: the seam only, every book
                                         is returned as it is (the same object), so running it once or twice changes
                                         nothing. The cover's own migration (BATCH2-PLAN.md A) fills it in.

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
   would is 0 wide, at its middle). */
'use strict';

/* the defaults where a book's cover does not set its own (BookCover.hingeMm, glueMm): a perfect-bound softcover's hinge
   score and side glue sit about 6 mm from each spine fold */
var DEFAULT_HINGE_MM = 6;
var DEFAULT_GLUE_MM = 6;
/* words keep this far inside the trim when the page size gives no safe area (as preflightEngine.ts's own fallback) */
var DEFAULT_SAFE_MM = 6;
/* spine words keep this far from each fold (1/16 in, the usual printer's rule) */
var DEFAULT_SPINE_SAFE_MM = 1.6;
/* the format a book is stored in once migrateBook has seen it (BookProject.formatVersion; phase 0 never sets it) */
var FORMAT_VERSION = 2;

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

/* the cover's geometry for a book: its page size and bleed, and its spine as it is now (the printer's own width when the
   cover has one, else the one worked out from the inner pages and the print settings) */
function coverGeometryOf(book) {
  book = book || {};
  var dim = book.dimensions || {}, cover = book.cover || {}, pages = Array.isArray(book.pages) ? book.pages : [];
  var override = Number(cover.spineOverrideMm);
  var spine = cover.spineOverrideMm != null && isFinite(override) && override >= 0 ? override : spineWidthMm(pages.length, book.printSettings || {}).spineMm;
  return coverGeometry({
    widthMm: dim.widthMm, heightMm: dim.heightMm, spineMm: spine, bleedMm: dim.bleedMm,
    hingeMm: cover.hingeMm, glueMm: cover.glueMm, safeMm: dim.safeAreaMm
  });
}

/* ---------- moving a stored book onto the current format ---------- */
/* Phase 0 (no behaviour change): the book is returned as it is, the same object. Next (BATCH2-PLAN.md A), only when
   `book.cover === undefined`: the front cover page at index 0 becomes the wrap's front panel, a last back cover page its
   back panel, an inside front cover at index 1 the inside front page, blank pages keep every inner page on its side,
   the manuscript's page links follow, fixed ids; a book without a front cover at index 0 gets cover: null. It must
   never change a book twice, and must take anything (a book that is not an object is returned as it is). */
function migrateBook(book) {
  return book;
}

module.exports = { spineWidthMm: spineWidthMm, coverGeometry: coverGeometry, coverGeometryOf: coverGeometryOf, migrateBook: migrateBook,
  DEFAULT_HINGE_MM: DEFAULT_HINGE_MM, DEFAULT_GLUE_MM: DEFAULT_GLUE_MM, DEFAULT_SAFE_MM: DEFAULT_SAFE_MM, DEFAULT_SPINE_SAFE_MM: DEFAULT_SPINE_SAFE_MM,
  FORMAT_VERSION: FORMAT_VERSION };
