// node functions/lib/books-reference.test.js — Books Phase 6, matching a reference design (books-app/src/engines/
// designSystemApply.ts), bundled in memory with the editor's esbuild and run here. It checks that an approved reference
// design put onto an open book: maps every old palette colour to its new one on every kind of element (text, shape fill
// and stroke, page and master backgrounds, an infographic's colours); maps each role's font with sizes, weights and
// line spacing kept; never changes a word, a photo or chart data (the shared rules, lib/book-rules.js, see only design
// changes); leaves an unticked part as it is; changes nothing for an empty reference; and moves frames with the book's
// own resize strategy only when margins or the page size are ticked.
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var rules = require('./book-rules');

function load(rel) {
  var file = path.join(APP, 'src', rel);
  var out = esbuild.buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic',
    logLevel: 'silent', external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'] });
  var m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(out.outputFiles[0].text, file);
  return m.exports;
}
var D = load('engines/designSystemApply.ts');
function clone(x) { return JSON.parse(JSON.stringify(x)); }

/* ---------- a small book with every kind of element ---------- */
var OLD = { paper: '#FBF9F5', surface: '#EFECE4', ink: '#1C1917', mutedInk: '#6B665F', primaryAccent: '#A67C46', secondaryAccent: '#3D4C52' };
var NEW = { paper: '#FFFFFF', surface: '#F0F4F8', ink: '#0A1F33', mutedInk: '#4A5B6C', primaryAccent: '#D94F3D', secondaryAccent: '#1E7F6E' };
function style(font, size, color, extra) {
  return Object.assign({ fontFamily: font, fontSizePt: size, fontWeight: 500, color: color, lineHeight: 1.35, letterSpacingEm: 0.01, textAlign: 'left',
    verticalAlign: 'top', paragraphSpacingMm: 3, columns: 1, columnGapMm: 5, insetMm: 0 }, extra || {});
}
function el(id, type, extra) {
  return Object.assign({ id: id, name: id, type: type, xMm: 20, yMm: 30, widthMm: 120, heightMm: 40, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 2 }, extra || {});
}
function makeBook() {
  var master = { id: 'mp1', name: 'A — Text page', role: 'editorial_text', description: '', backgroundColor: '#fbf9f5', elements: [
    el('m_hdr', 'header', { textRole: 'running_head', text: 'THE BOOK', textStyle: style('Plus Jakarta Sans', 8.5, '#6b665f') }),
    el('m_folio', 'pageNumber', { text: '1', textStyle: style('JetBrains Mono', 8, '#6B665F') }),
    el('m_rule', 'line', { shape: { shapeKind: 'rule', fill: 'transparent', stroke: '#A67C46', strokeWidthMm: 0.3, cornerRadiusMm: 0 } }),
  ] };
  return {
    id: 'b1', name: 'Test book', subtitle: 'A subtitle', category: 'Monograph', status: 'draft', unit: 'mm', coverThumbnail: '/p/cover.jpg',
    dimensions: { widthMm: 240, heightMm: 300, orientation: 'portrait', rotation: 0, margins: { top: 20, bottom: 22, inner: 24, outer: 18 }, gutterMm: 12,
      bleedMm: 3, safeAreaMm: 6, columns: 2, columnGapMm: 6, baselineGridMm: 4, spreadMode: 'facing' },
    designSystem: {
      name: 'DS', approved: true, sourceTemplateName: 'Old template',
      colors: Object.assign({}, OLD, { palette: ['#FBF9F5', '#1C1917', '#A67C46', '#8C2F39', '#C8B88A'] }),
      typography: { primaryFont: 'Playfair Display', secondaryFont: 'Lora', displayFont: 'Playfair Display', headingFont: 'Playfair Display', bodyFont: 'Lora',
        captionFont: 'Plus Jakarta Sans', quoteFont: 'Cormorant Garamond', numericalFont: 'JetBrains Mono',
        scale: { displayPt: 38, headingPt: 22, subheadingPt: 14, bodyPt: 10.5, captionPt: 8.5, quotePt: 17, folioPt: 8.5 }, minApprovedBodyPt: 8.5 },
      spacing: { baselineMm: 4, paragraphGapMm: 4, sectionGapMm: 10, imageCaptionGapMm: 3 },
      grid: { columns: 2, gutterMm: 6, margins: { top: 20, bottom: 22, inner: 24, outer: 18 } },
    },
    masterPages: [master],
    chapters: [{ id: 'ch1', number: 1, title: 'One', orderIndex: 0 }],
    contentSections: [{ id: 's1', title: 'Opening', kind: 'body', body: 'Some words', orderIndex: 0 }],
    imageAssets: [{ id: 'a1', name: 'cover', url: '/p/cover.jpg', widthPx: 2000, heightPx: 1500, mimeType: 'image/jpeg', category: 'x', tags: [], uploadedAt: '1' }],
    printSettings: { bindingType: 'smyth_hardcover', targetDpi: 300 }, customDimensionPresets: [], templateReport: null,
    createdAt: '1', updatedAt: '1',
    pages: [
      { id: 'p1', orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: '#1C1917', elements: [
        el('p1_img', 'image', { xMm: -3, yMm: -3, widthMm: 246, heightMm: 190, image: { src: '/p/cover.jpg', assetId: 'a1', alt: 'Cover', fit: 'cover', zoom: 1.2, focalX: 40, focalY: 60,
          naturalWidth: 2000, naturalHeight: 1500, captionText: 'The courtyard', grayscale: 0 } }),
        el('p1_title', 'text', { textRole: 'display', text: 'The Quiet Courtyard', textStyle: style('Playfair Display', 38, '#FBF9F5') }),
        el('p1_sub', 'text', { textRole: 'caption', text: 'A subtitle line', textStyle: style('Plus Jakarta Sans', 9.5, '#efece4', { textTransform: 'uppercase' }) }),
      ] },
      { id: 'p2', orderIndex: 1, label: 'Essay', role: 'editorial_text', chapterId: 'ch1', masterPageId: 'mp1', backgroundColor: '#FBF9F5', elements: [
        el('p2_hdr', 'header', { masterElementId: 'm_hdr', textRole: 'running_head', text: 'THE BOOK', textStyle: style('Plus Jakarta Sans', 8.5, '#6B665F') }),
        el('p2_head', 'text', { textRole: 'heading', text: 'Light and Stone', textStyle: style('Playfair Display', 22, '#1C1917', { fontWeight: 600 }) }),
        el('p2_sub', 'text', { textRole: 'subheading', text: 'A smaller heading', textStyle: style('Playfair Display', 14, '#A67C46') }),
        el('p2_body', 'text', { textRole: 'body', contentSectionId: 's1', text: 'Morning light falls across the floor.', textStyle: style('Lora', 10.5, '#1C1917', { lineHeight: 1.55 }) }),
        el('p2_quote', 'text', { textRole: 'quote', text: 'A house remembers.', textStyle: style('Cormorant Garamond', 17, '#3D4C52', { fontStyle: 'italic' }) }),
        el('p2_odd', 'text', { textRole: 'body', text: 'A one-off font.', textStyle: style('Courier Prime', 10, '#123456') }),
        el('p2_box', 'shape', { shape: { shapeKind: 'rectangle', fill: '#EFECE4', stroke: '#8C2F39', strokeWidthMm: 0.5, cornerRadiusMm: 2 } }),
        el('p2_deco', 'decorative', { shape: { shapeKind: 'ornament', fill: '#C8B88A', stroke: 'none', strokeWidthMm: 0, cornerRadiusMm: 0 } }),
        el('p2_folio', 'pageNumber', { masterElementId: 'm_folio', text: '2', textStyle: style('JetBrains Mono', 8, '#6B665F') }),
      ] },
      { id: 'p3', orderIndex: 2, label: 'Chart', role: 'infographic', backgroundColor: '#EFECE4', elements: [
        el('p3_chart', 'infographic', { infographic: { templateId: 't1', variant: 'horizontal_bars', title: 'Visitors', subtitle: 'By year', categoryLabel: 'Data',
          sourceNote: 'Source: the museum', fontFamily: 'Plus Jakarta Sans', backgroundColor: '#FBF9F5', textColor: '#1C1917', accentColor: '#A67C46',
          secondaryColor: '#3D4C52', showLegend: true, showValues: true,
          items: [{ id: 'i1', label: '2024', value: 10, color: '#A67C46' }, { id: 'i2', label: '2025', value: 14 }] } }),
        el('p3_cap', 'text', { textRole: 'caption', text: 'Visitors each year', textStyle: style('Plus Jakarta Sans', 8.5, '#6B665F') }),
      ] },
      { id: 'p4', orderIndex: 3, label: 'Fold-out', role: 'custom', backgroundColor: '#FBF9F5',
        dimensionsOverride: { widthMm: 480, heightMm: 300, orientation: 'landscape', rotation: 0, margins: { top: 20, bottom: 22, inner: 24, outer: 18 }, gutterMm: 12,
          bleedMm: 3, safeAreaMm: 6, columns: 2, columnGapMm: 6, baselineGridMm: 4, spreadMode: 'facing' },
        elements: [el('p4_txt', 'text', { textRole: 'body', text: 'Wide page words', textStyle: style('Lora', 10.5, '#1C1917') })] },
    ],
  };
}
function makeReport() {
  return {
    id: 'rpt_1', analyzedAt: '2026-11-30T00:00:00Z', sourceFiles: ['ref-spread-1.jpg', 'ref-spread-2.pdf'], sourceFormat: 'mixed',
    summary: 'A cool, modern report design.',
    pageSize: { widthMm: 210, heightMm: 297, orientation: 'portrait', recommendedPreset: 'A4 Portrait' },
    colourPalette: Object.assign({}, NEW, { swatches: ['#FFFFFF', '#0A1F33', '#D94F3D', '#6A1B9A', '#F2C14E'] }),
    typography: { displayFont: 'Fraunces', headingFont: 'Fraunces', bodyFont: 'Source Serif 4', captionFont: 'Inter', quoteFont: 'Libre Caslon Text',
      numericalFont: 'IBM Plex Mono', displaySizePt: 44, headingSizePt: 26, bodySizePt: 11, captionSizePt: 9, notes: '' },
    gridSystem: { columns: 3, columnGapMm: 5, baselineMm: 4.5, margins: { top: 18, bottom: 20, inner: 22, outer: 16 } },
    pageLayoutCategories: [], imagePlacementPatterns: [], textHierarchy: [], decorativePatterns: [], chapterOpeningStyle: '', masterPageRecommendations: [],
    approved: false,
  };
}
function allEls(book) {
  var out = [];
  (book.pages || []).forEach(function (p) { (p.elements || []).forEach(function (e) { out.push({ where: p.id, el: e }); }); });
  (book.masterPages || []).forEach(function (m) { (m.elements || []).forEach(function (e) { out.push({ where: m.id, el: e }); }); });
  return out;
}
function findEl(book, id) { var hit = allEls(book).filter(function (x) { return x.el.id === id; })[0]; return hit && hit.el; }
function page(book, id) { return book.pages.filter(function (p) { return p.id === id; })[0]; }
/* the content of a book as lib/book-rules.js names it: what a match must never change */
function only(o, keys) { var out = {}; keys.forEach(function (k) { if (o && Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k]; }); return out; }
function contentOf(book) {
  var b = only(book, rules.CONTENT_BOOK_KEYS.filter(function (k) { return k !== 'pages' && k !== 'updatedAt'; }));
  b.pages = (book.pages || []).map(function (p) {
    var pc = only(p, rules.CONTENT_PAGE_KEYS.filter(function (k) { return k !== 'elements'; }));
    pc.elements = (p.elements || []).map(function (e) {
      var ec = only(e, ['id', 'text', 'contentSectionId']);
      if (e.image) ec.image = only(e.image, rules.CONTENT_IMAGE_KEYS);
      if (e.infographic) ec.infographic = only(e.infographic, rules.CONTENT_INFOGRAPHIC_KEYS);
      return ec;
    });
    return pc;
  });
  b.masterText = (book.masterPages || []).map(function (m) { return (m.elements || []).map(function (e) { return [e.id, e.text, e.image && e.image.src]; }); });
  return b;
}
var OLD_HEXES = Object.keys(OLD).map(function (k) { return OLD[k]; }).concat(['#8C2F39', '#C8B88A']);
function hexesIn(book) {
  var out = [];
  function add(where, v) { if (typeof v === 'string' && /^#/.test(v)) out.push({ where: where, hex: D.normaliseHex(v) }); }
  (book.pages || []).concat(book.masterPages || []).forEach(function (p) {
    add(p.id + ' background', p.backgroundColor);
    (p.elements || []).forEach(function (e) {
      if (e.textStyle) add(e.id + ' text', e.textStyle.color);
      if (e.shape) { add(e.id + ' fill', e.shape.fill); add(e.id + ' stroke', e.shape.stroke); }
      if (e.infographic) ['backgroundColor', 'textColor', 'accentColor', 'secondaryColor'].forEach(function (k) { add(e.id + ' ' + k, e.infographic[k]); });
    });
  });
  return out;
}

/* ---------- 1. colours and fonts (the default: margins and page size off) ---------- */
var book = makeBook(), frozen = clone(book), report = makeReport();
var plan = D.planDesignMatch(book, report, D.defaultMatchOptions());
check('the book handed in is not changed', JSON.stringify(book) === JSON.stringify(frozen));
check('there are change lines', plan.changes.length > 0, plan.changes);
check('every change line is a plain sentence', plan.changes.every(function (c) { return typeof c === 'string' && c.length > 10 && c.length < 400; }), plan.changes);

var after = plan.project;
/* colours: every element kind */
var left = hexesIn(after).filter(function (x) { return OLD_HEXES.indexOf(x.hex) !== -1; });
check('no old palette colour is left on any page, master page or frame', left.length === 0, left);
check('page background → new', page(after, 'p1').backgroundColor === NEW.ink && page(after, 'p2').backgroundColor === NEW.paper && page(after, 'p3').backgroundColor === NEW.surface,
  after.pages.map(function (p) { return p.backgroundColor; }));
check('a page with a size of its own still gets the new colours', page(after, 'p4').backgroundColor === NEW.paper && findEl(after, 'p4_txt').textStyle.color === NEW.ink);
check('master page background → new (lower-case hex matched)', after.masterPages[0].backgroundColor === NEW.paper);
check('text colour → new', findEl(after, 'p2_head').textStyle.color === NEW.ink && findEl(after, 'p1_title').textStyle.color === NEW.paper
  && findEl(after, 'p1_sub').textStyle.color === NEW.surface && findEl(after, 'p2_sub').textStyle.color === NEW.primaryAccent
  && findEl(after, 'p2_quote').textStyle.color === NEW.secondaryAccent && findEl(after, 'm_hdr').textStyle.color === NEW.mutedInk);
check('shape fill and stroke → new (named colour and extra swatch)', findEl(after, 'p2_box').shape.fill === NEW.surface && findEl(after, 'p2_box').shape.stroke === '#6A1B9A',
  findEl(after, 'p2_box').shape);
check('an extra swatch → the next new swatch', findEl(after, 'p2_deco').shape.fill === '#F2C14E', findEl(after, 'p2_deco').shape);
check('a line\'s stroke → new', findEl(after, 'm_rule').shape.stroke === NEW.primaryAccent);
check('a colour not in the palette stays', findEl(after, 'p2_odd').textStyle.color === '#123456' && findEl(after, 'p2_deco').shape.stroke === 'none'
  && findEl(after, 'm_rule').shape.fill === 'transparent');
var ig = findEl(after, 'p3_chart').infographic;
check('infographic colours → new', ig.backgroundColor === NEW.paper && ig.textColor === NEW.ink && ig.accentColor === NEW.primaryAccent && ig.secondaryColor === NEW.secondaryAccent, ig);
check('a chart item\'s own colour is its data: kept, and said so', ig.items[0].color === '#A67C46' && plan.notes.some(function (n) { return /chart/.test(n); }), plan.notes);
check('the design system takes the new colours', JSON.stringify(only(after.designSystem.colors, Object.keys(NEW))) === JSON.stringify(NEW)
  && JSON.stringify(after.designSystem.colors.palette) === JSON.stringify(report.colourPalette.swatches), after.designSystem.colors);
check('colour pairs are listed old → new, with uses', plan.colours.length === 8 && plan.colours.every(function (p) { return p.from && p.to && p.from !== p.to; })
  && plan.colours.filter(function (p) { return p.role === 'ink'; })[0].uses >= 4, plan.colours);

/* fonts: by role, sizes kept */
function fontOf(id) { return findEl(after, id).textStyle.fontFamily; }
check('display → new display font', fontOf('p1_title') === 'Fraunces');
check('heading and subheading → new heading font', fontOf('p2_head') === 'Fraunces' && fontOf('p2_sub') === 'Fraunces');
check('body → new body font (also on a page with its own size)', fontOf('p2_body') === 'Source Serif 4' && fontOf('p4_txt') === 'Source Serif 4');
check('caption and running head → new caption font', fontOf('p1_sub') === 'Inter' && fontOf('p3_cap') === 'Inter' && fontOf('p2_hdr') === 'Inter' && fontOf('m_hdr') === 'Inter');
check('quote → new quote font', fontOf('p2_quote') === 'Libre Caslon Text');
check('page numbers → new numbers font', fontOf('p2_folio') === 'IBM Plex Mono' && fontOf('m_folio') === 'IBM Plex Mono');
check('an infographic\'s font → new', ig.fontFamily === 'Inter', ig.fontFamily);
check('a font the design system does not have stays, and is said', fontOf('p2_odd') === 'Courier Prime' && plan.notes.some(function (n) { return /Courier Prime/.test(n); }), plan.notes);
var styleKept = allEls(book).every(function (x) {
  var a = x.el.textStyle, b = findEl(after, x.el.id).textStyle;
  if (!a) return !b || b === undefined;
  var ka = clone(a), kb = clone(b); delete ka.fontFamily; delete kb.fontFamily; delete ka.color; delete kb.color;
  return JSON.stringify(ka) === JSON.stringify(kb);
});
check('size, weight, line spacing, letter spacing, style and case are kept on every text frame', styleKept);
var geoKept = allEls(book).every(function (x) {
  var b = findEl(after, x.el.id);
  return ['xMm', 'yMm', 'widthMm', 'heightMm', 'rotation', 'opacity', 'zIndex', 'locked', 'hidden'].every(function (k) { return b[k] === x.el[k]; });
});
check('no frame moves or resizes when margins and page size are off', geoKept);
check('page size and margins unchanged when off', JSON.stringify(after.dimensions) === JSON.stringify(book.dimensions));
check('the type scale is kept', JSON.stringify(after.designSystem.typography.scale) === JSON.stringify(book.designSystem.typography.scale));
var t = after.designSystem.typography;
check('the design system takes the new fonts', t.displayFont === 'Fraunces' && t.headingFont === 'Fraunces' && t.bodyFont === 'Source Serif 4' && t.captionFont === 'Inter'
  && t.quoteFont === 'Libre Caslon Text' && t.numericalFont === 'IBM Plex Mono' && t.primaryFont === 'Fraunces' && t.secondaryFont === 'Source Serif 4', t);
check('font pairs are listed by role', plan.fonts.length === 6 && plan.fonts.filter(function (f) { return f.role === 'body'; })[0].uses === 2, plan.fonts);

/* content never changes; the shared rules see design changes only */
check('no word, photo or chart data changes', JSON.stringify(contentOf(after)) === JSON.stringify(contentOf(book)));
check('no photo src changes', allEls(book).filter(function (x) { return x.el.image; }).every(function (x) { return findEl(after, x.el.id).image.src === x.el.image.src; }));
check('no text changes', allEls(book).every(function (x) { return findEl(after, x.el.id).text === x.el.text; }));
var why = rules.designChanges(book, after);
check('book-rules reports the change as design', why.length > 0 && why.some(function (w) { return /design system/.test(w); }) && why.some(function (w) { return /frame/.test(w); }), why);
/* a Content editor changed words at the same time: the two saves merge with no conflict, keeping both */
var theirs = makeBook();
findEl(theirs, 'p2_body').text = 'New words from the Content editor.';
findEl(theirs, 'p1_img').image.src = '/p/other.jpg';
var merged = rules.mergeBooks(book, after, theirs);
check('a Content editor\'s word and photo edits merge with the match, no conflict', merged.conflicts.length === 0
  && findEl(merged.merged, 'p2_body').text === 'New words from the Content editor.' && findEl(merged.merged, 'p2_body').textStyle.fontFamily === 'Source Serif 4'
  && findEl(merged.merged, 'p1_img').image.src === '/p/other.jpg', merged.conflicts);
check('the approved reference is recorded on the book', after.templateReport && after.templateReport.approved === true && after.templateReport.id === 'rpt_1');
check('the frames, pages and masters are new objects only where they changed', after.pages.length === book.pages.length && after.masterPages.length === 1);

/* ---------- 2. unticked parts stay as they are ---------- */
var onlyFonts = D.planDesignMatch(makeBook(), report, { colours: false, fonts: true });
var b0 = makeBook();
check('colours off: every colour stays', JSON.stringify(hexesIn(onlyFonts.project)) === JSON.stringify(hexesIn(b0))
  && JSON.stringify(onlyFonts.project.designSystem.colors) === JSON.stringify(b0.designSystem.colors));
check('colours off: no colour line', !onlyFonts.changes.some(function (c) { return /colour/.test(c); }), onlyFonts.changes);
check('colours off: fonts still change', findEl(onlyFonts.project, 'p2_body').textStyle.fontFamily === 'Source Serif 4');
var onlyColours = D.planDesignMatch(makeBook(), report, { colours: true, fonts: false });
check('fonts off: every font stays', allEls(b0).every(function (x) {
  var e = findEl(onlyColours.project, x.el.id);
  return !x.el.textStyle || e.textStyle.fontFamily === x.el.textStyle.fontFamily;
}) && findEl(onlyColours.project, 'p3_chart').infographic.fontFamily === 'Plus Jakarta Sans'
  && JSON.stringify(onlyColours.project.designSystem.typography) === JSON.stringify(b0.designSystem.typography));
check('fonts off: colours still change', findEl(onlyColours.project, 'p2_head').textStyle.color === NEW.ink);
var none = D.planDesignMatch(makeBook(), report, { colours: false, fonts: false, margins: false, pageSize: false });
check('everything off: nothing changes, no lines', none.changes.length === 0 && JSON.stringify(none.project) === JSON.stringify(makeBook()));
check('everything off: still says what each part would change', none.available.colours === 8 && none.available.fonts === 6 && none.available.margins === true && none.available.pageSize === true,
  none.available);

/* ---------- 3. an empty report changes nothing ---------- */
[null, undefined, {}, { colourPalette: {}, typography: {}, gridSystem: {}, pageSize: {} },
  { colourPalette: { paper: '', ink: 'not a colour', swatches: [] }, typography: { bodyFont: '  ' }, gridSystem: { margins: {} }, pageSize: { widthMm: 0, heightMm: 'x' } }]
  .forEach(function (r, i) {
    var b = makeBook();
    var p = D.planDesignMatch(b, r, { colours: true, fonts: true, margins: true, pageSize: true, resizeStrategy: 'scale' });
    check('empty report #' + i + ': no change lines', p.changes.length === 0, p.changes);
    check('empty report #' + i + ': the same book back', p.project === b && JSON.stringify(p.project) === JSON.stringify(makeBook()));
  });
var self = makeBook();
var selfReport = { colourPalette: Object.assign({}, OLD, { swatches: self.designSystem.colors.palette }), typography: { displayFont: 'Playfair Display', headingFont: 'Playfair Display',
  bodyFont: 'Lora', captionFont: 'Plus Jakarta Sans', quoteFont: 'Cormorant Garamond', numericalFont: 'JetBrains Mono' },
  gridSystem: { columns: 2, columnGapMm: 6, baselineMm: 4, margins: { top: 20, bottom: 22, inner: 24, outer: 18 } }, pageSize: { widthMm: 240, heightMm: 300 } };
var same = D.planDesignMatch(self, selfReport, { colours: true, fonts: true, margins: true, pageSize: true });
check('a reference the book already matches changes nothing', same.changes.length === 0 && same.project === self, same.changes);

/* ---------- 4. margins and page size: only when ticked, with the book's resize strategy ---------- */
var withLayout = D.planDesignMatch(makeBook(), report, { colours: false, fonts: false, margins: true, pageSize: true, resizeStrategy: 'reflow' });
var L = withLayout.project;
check('page size and margins change when ticked', L.dimensions.widthMm === 210 && L.dimensions.heightMm === 297 && L.dimensions.margins.top === 18
  && L.dimensions.columns === 3 && L.dimensions.columnGapMm === 5 && L.dimensions.baselineGridMm === 4.5 && L.dimensions.orientation === 'portrait', L.dimensions);
check('the design system grid follows', L.designSystem.grid.columns === 3 && L.designSystem.grid.gutterMm === 5 && L.designSystem.grid.margins.inner === 22
  && L.designSystem.spacing.baselineMm === 4.5, L.designSystem.grid);
check('reflow moves frames into the new page', findEl(L, 'p2_head').xMm !== 20 || findEl(L, 'p2_head').widthMm !== 120, findEl(L, 'p2_head'));
check('reflow keeps text sizes', findEl(L, 'p1_title').textStyle.fontSizePt === 38);
check('master page frames move too', JSON.stringify(findEl(L, 'm_hdr')) !== JSON.stringify(findEl(makeBook(), 'm_hdr')));
check('a page with a size of its own is kept as it is', JSON.stringify(page(L, 'p4')) === JSON.stringify(page(makeBook(), 'p4')));
check('page size lines say how frames move, and the own-size page is noted', withLayout.changes.some(function (c) { return /page size/.test(c) && /moved into the new margins/.test(c); })
  && withLayout.notes.some(function (n) { return /size of its own/.test(n); }), [withLayout.changes, withLayout.notes]);
check('layout: still no content change', JSON.stringify(contentOf(L)) === JSON.stringify(contentOf(makeBook())));
check('layout: book-rules sees the page size as design', rules.designChanges(makeBook(), L).some(function (w) { return /page size/.test(w); }));
var scaled = D.planDesignMatch(makeBook(), report, { colours: false, fonts: false, margins: false, pageSize: true, resizeStrategy: 'scale' }).project;
check('scale shrinks frames and text with the page', findEl(scaled, 'p1_title').textStyle.fontSizePt < 38 && findEl(scaled, 'p2_head').widthMm < 120, findEl(scaled, 'p1_title'));
check('page size only: margins unchanged', JSON.stringify(scaled.dimensions.margins) === JSON.stringify(makeBook().dimensions.margins) && scaled.dimensions.columns === 2);
var kept = D.planDesignMatch(makeBook(), report, { colours: false, fonts: false, margins: true, pageSize: false, resizeStrategy: 'preserve' }).project;
check('keep positions: no frame moves', allEls(makeBook()).every(function (x) { var e = findEl(kept, x.el.id); return e.xMm === x.el.xMm && e.widthMm === x.el.widthMm; }));
check('margins only: page size unchanged', kept.dimensions.widthMm === 240 && kept.dimensions.heightMm === 300 && kept.dimensions.margins.top === 18);

/* ---------- 5. small helpers ---------- */
check('normaliseHex', D.normaliseHex('#abc') === '#AABBCC' && D.normaliseHex('a67c46') === '#A67C46' && D.normaliseHex('#A67C46FF') === '#A67C46'
  && D.normaliseHex('red') === '' && D.normaliseHex('') === '' && D.normaliseHex(null) === '');
check('the default ticks colours and fonts only', JSON.stringify(D.defaultMatchOptions()) === JSON.stringify({ colours: true, fonts: true, margins: false, pageSize: false, resizeStrategy: 'reflow' }));

console.log((failed ? 'FAILED ' : 'ok ') + passed + ' passed, ' + failed + ' failed (Books Phase 6: matching a reference design)');
process.exit(failed ? 1 : 0);
