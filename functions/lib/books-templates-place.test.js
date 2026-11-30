// node functions/lib/books-templates-place.test.js — the five premium templates of books-app/src/data/templates/place.ts
// (Books Phase 5, 30 Nov 2026): Rooms & Materials, The Residences, District Plan, Ground Works (Architecture & Interior
// Design) and Anniversary Volume (Corporate & Institutional). books-templates.test.js holds the checks every premium
// template must pass; these are about these five: their group, page counts and master pages, text roles, that each
// stays its own layout system against every other premium template (size, fonts, palette, grid), that every word fits
// its frame as the editor measures it (textEngine.measureTextOverflow, with the plain estimate it uses where there is no
// browser, and again with every letter 10% wider so frames have room to spare), and that each template's one move is
// there on every page it belongs to. The editor's own source is bundled in memory with esbuild (nothing is written to
// books/). No browser, no network.
'use strict';
var path = require('path'), vm = require('vm');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var rules = require('./book-rules.js');

/* ---------- the editor's code, bundled in memory ---------- */
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var bundle = esbuild.buildSync({
  stdin: {
    contents: [
      "export * from './src/data/premiumTemplates';",
      "export { PLACE_SPECS } from './src/data/templates/place';",
      "export { createProjectFromBookTemplate } from './src/data/sampleProject';",
      "export { GOOGLE_FONTS_CATALOG } from './src/engines/fontEngine';",
      "export { measureTextOverflow } from './src/engines/textEngine';",
      "export { setMeasure, estimateMeasure } from './src/engines/textMeasure';",
    ].join('\n'),
    resolveDir: APP,
    sourcefile: 'books-templates-place-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
});
var mod = { exports: {} };
vm.runInNewContext(bundle.outputFiles[0].text, { module: mod, exports: mod.exports, require: require, console: console, structuredClone: structuredClone, Date: Date, Math: Math, JSON: JSON, setTimeout: setTimeout, clearTimeout: clearTimeout }, { filename: 'books-templates-place-bundle.js' });
var E = mod.exports;

var IDS = {
  tpl_premium_interior_showcase: { name: 'Rooms & Materials', category: 'Architecture & Interior Design' },
  tpl_premium_real_estate_development: { name: 'The Residences', category: 'Architecture & Interior Design' },
  tpl_premium_urban_development: { name: 'District Plan', category: 'Architecture & Interior Design' },
  tpl_premium_landscape_infrastructure: { name: 'Ground Works', category: 'Architecture & Interior Design' },
  tpl_premium_institutional_milestone: { name: 'Anniversary Volume', category: 'Corporate & Institutional' },
};
var SPECS = E.PLACE_SPECS;
var ALL = E.PREMIUM_BOOK_TEMPLATES;
var MINE = ALL.filter(function (t) { return IDS[t.id]; });
var OTHERS = ALL.filter(function (t) { return !IDS[t.id]; });
var CATALOG = {};
E.GOOGLE_FONTS_CATALOG.forEach(function (f) { CATALOG[f.family] = f; });
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function strings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(function (x) { strings(x, out); });
  else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { strings(v[k], out); });
  return out;
}
function key(el) { return el.id.split('_').slice(-1)[0]; }
/* a frame's own key, as the template wrote it (the id after the page's or master page's id) */
function frameKey(el, holderId) { return el.id.indexOf(holderId + '_') === 0 ? el.id.slice(holderId.length + 1) : key(el); }
function textFrames(holder) { return holder.elements.filter(function (e) { return e.textStyle && ['text', 'header', 'footer', 'pageNumber'].indexOf(e.type) !== -1; }); }

/* ---------- 1 the group ---------- */
check('1.1 five templates in place.ts, with the ids and names of the brief', SPECS.length === 5 && SPECS.every(function (s) { return IDS[s.id] && IDS[s.id].name === s.name; }), SPECS.map(function (s) { return s.id; }));
check('1.2 all five are premium templates in the library (premiumTemplates.ts lists them)', MINE.length === 5 && SPECS.every(function (s) { return E.isPremiumTemplateId(s.id); }));
check('1.3 four in Architecture & Interior Design, the anniversary volume in Corporate & Institutional',
  MINE.every(function (t) { return t.category === IDS[t.id].category; }), MINE.map(function (t) { return [t.name, t.category]; }));
check('1.4 ids start tpl_premium_', SPECS.every(function (s) { return /^tpl_premium_/.test(s.id); }));

/* each its own layout system, against every other premium template (Phase 3's five and the other Phase 5 groups) */
function sizeOf(t) { return t.dimensions.widthMm + 'x' + t.dimensions.heightMm; }
function pairOf(t) { var ty = t.designSystem.typography; return ty.displayFont + '+' + ty.bodyFont; }
function gridOf(t) { var d = t.dimensions; return [d.margins.top, d.margins.bottom, d.margins.inner, d.margins.outer, d.columns, d.columnGapMm, d.baselineGridMm].join('/'); }
function paletteOf(t) { return t.designSystem.colors.primaryAccent + t.designSystem.colors.paper; }
[['page size', sizeOf], ['Google Fonts pairing', pairOf], ['margins, grid and baseline', gridOf], ['palette', paletteOf]].forEach(function (pair, i) {
  var f = pair[1];
  var clash = [];
  MINE.forEach(function (t) { ALL.forEach(function (o) { if (o.id !== t.id && f(o) === f(t)) clash.push(t.name + ' = ' + o.name + ' (' + f(t) + ')'); }); });
  check('1.' + (5 + i) + ' each has its own ' + pair[0] + ', unlike every other premium template', clash.length === 0, clash);
});
var displayClash = [];
MINE.forEach(function (t) {
  var mine = t.designSystem.typography.displayFont;
  ALL.forEach(function (o) {
    if (o.id === t.id) return;
    var ty = o.designSystem.typography;
    if ([ty.displayFont, ty.headingFont, ty.bodyFont].indexOf(mine) !== -1) displayClash.push(t.name + ': ' + mine + ' is also used by ' + o.name);
  });
});
check('1.9 no other premium template sets its display, headings or body in one of these five\'s display faces', displayClash.length === 0, displayClash);
check('1.10 every font of the five loads in the editor (it is in the Google Fonts catalogue)',
  MINE.every(function (t) { var ty = t.designSystem.typography; return [ty.displayFont, ty.headingFont, ty.bodyFont, ty.captionFont, ty.quoteFont, ty.numericalFont].every(function (f) { return CATALOG[f]; }); }));

/* ---------- 2 each template ---------- */
MINE.forEach(function (tpl) {
  var N = tpl.name;
  var spec = SPECS.filter(function (s) { return s.id === tpl.id; })[0];
  var pages = tpl.buildPages();
  var masters = E.premiumMasterPages(tpl.id);
  var d = tpl.dimensions, W = d.widthMm, H = d.heightMm, B = d.bleedMm, S = d.safeAreaMm;
  var detail = E.PREMIUM_TEMPLATE_DETAILS[tpl.id];

  check(N + ': 14–18 pages', pages.length >= 14 && pages.length <= 18, pages.length);
  check(N + ': 3–5 master pages, each named, described and used by a page', masters.length >= 3 && masters.length <= 5 &&
    masters.every(function (m) { return m.name && m.description && pages.some(function (p) { return p.masterPageId === m.id; }); }), masters.map(function (m) { return m.name; }));
  check(N + ': front cover first, back cover last, a title page and contents', pages[0].role === 'front_cover' && pages[pages.length - 1].role === 'back_cover' &&
    pages.some(function (p) { return p.role === 'title_page'; }) && pages.some(function (p) { return p.role === 'table_of_contents'; }) && pages.some(function (p) { return p.role === 'copyright'; }));
  var roles = new Set(pages.map(function (p) { return p.role; }));
  var drawings = pages.some(function (p) { return p.elements.some(function (e) { return e.type === 'image' && / — drop a plan or section here$/.test(e.name); }); });
  check(N + ': the brief\'s page set — openers, text, a full-bleed photograph, a gallery, a quote, and drawings or data', roles.size >= 10 &&
    (roles.has('chapter_opener') || roles.has('section_divider')) && roles.has('full_bleed_image') && roles.has('image_gallery') &&
    (drawings || roles.has('infographic') || roles.has('timeline')), Array.from(roles));
  check(N + ': a spec the library can show (tagline, signature, tags, the cover and two spreads)', !!spec.tagline && !!spec.signature && spec.tags.length >= 4 &&
    detail && detail.tagline === spec.tagline && detail.showcase.length === 3 && detail.showcase[0][0] === 0 &&
    detail.showcase.slice(1).every(function (g) { return g.length === 2 && g[0] % 2 === 1 && g[1] === g[0] + 1 && g[1] < pages.length; }));

  /* text roles */
  var rolesSeen = {}, badRole = [];
  pages.concat(masters).forEach(function (p) {
    textFrames(p).forEach(function (el) {
      rolesSeen[el.textRole] = 1;
      if (el.type === 'pageNumber' && el.textRole !== 'folio') badRole.push(p.label || p.name);
      if (el.type === 'header' && el.textRole !== 'running_head') badRole.push((p.label || p.name) + ' ' + el.name);
      if (el.type === 'text' && /Heading$/.test(el.name) && el.textRole !== 'heading') badRole.push((p.label || p.name) + ' ' + el.name);
      if (el.type === 'text' && /caption/i.test(el.name) && el.textRole !== 'caption') badRole.push((p.label || p.name) + ' ' + el.name);
      if (el.type === 'text' && /^Quote$/.test(el.name) && el.textRole !== 'quote') badRole.push((p.label || p.name) + ' ' + el.name);
    });
  });
  check(N + ': text roles set: display, heading, subheading, body, caption, folio and running heads', ['display', 'heading', 'subheading', 'body', 'caption', 'folio', 'running_head'].every(function (r) { return rolesSeen[r]; }), Object.keys(rolesSeen));
  check(N + ': headings are headings, captions captions, quotes quotes, page numbers folios', badRole.length === 0, badRole);

  /* geometry */
  var outside = [], unsafe = [];
  pages.concat(masters).forEach(function (p) {
    p.elements.forEach(function (el) {
      var tag = (p.label || p.name) + ': ' + el.name;
      if (el.xMm < -B - 0.01 || el.yMm < -B - 0.01 || el.xMm + el.widthMm > W + B + 0.01 || el.yMm + el.heightMm > H + B + 0.01) outside.push(tag);
      if ((el.textStyle || el.infographic) && (el.xMm < S || el.yMm < S || el.xMm + el.widthMm > W - S || el.yMm + el.heightMm > H - S)) unsafe.push(tag);
    });
  });
  check(N + ': every frame inside the page and its bleed', outside.length === 0, outside);
  check(N + ': text and charts inside the safe area', unsafe.length === 0, unsafe);

  /* every word fits, as the editor measures it; and still fits with every letter 10% wider */
  [['', E.estimateMeasure], [' (10% wider)', function (t, f) { return E.estimateMeasure(t, f) * 1.1; }]].forEach(function (m) {
    E.setMeasure(m[1]);
    var over = [];
    pages.concat(masters).forEach(function (p) {
      textFrames(p).forEach(function (el) {
        var r = E.measureTextOverflow(clone(el));
        if (r.isOverflowing) over.push((p.label || p.name) + ': ' + el.name + ' (+' + r.overflowWords + ' words)');
      });
    });
    check(N + ': every word fits its frame' + m[0], over.length === 0, over);
  });
  E.setMeasure(null);

  /* photos and placeholders */
  var photos = {}, badPhoto = [], badEmpty = [];
  pages.concat(masters).forEach(function (p) {
    p.elements.forEach(function (el) {
      if (el.type !== 'image') return;
      if (el.image.src) {
        var ph = Object.keys(E.PREMIUM_PHOTOS).map(function (k) { return E.PREMIUM_PHOTOS[k]; }).filter(function (x) { return x.url === el.image.src; })[0];
        photos[el.image.src] = (photos[el.image.src] || 0) + (p.name ? 0 : 1);
        if (!ph || el.image.naturalWidth !== ph.widthPx || el.image.naturalHeight !== ph.heightPx || !el.image.alt) badPhoto.push((p.label || p.name) + ': ' + el.name);
        if (/editorial_heritage_craft/.test(el.image.src) && /portrait|person|leader|head of|designer|winner/i.test(el.name + ' ' + el.image.alt)) badPhoto.push((p.label || p.name) + ': the craft photo stands for a person');
      } else if (!/ — drop a (photo|plan or section) here$/.test(el.name)) badEmpty.push((p.label || p.name) + ': ' + el.name);
    });
  });
  check(N + ': every photo is a sample photo at its true pixel size, with alt text, and never stands for a person', badPhoto.length === 0, badPhoto);
  check(N + ': at least five different photos, none on more than three pages', Object.keys(photos).length >= 5 && Object.keys(photos).every(function (u) { return photos[u] <= 3; }), photos);
  check(N + ': every empty frame says what goes in it (a photo, or a plan or section)', badEmpty.length === 0, badEmpty);

  /* charts */
  var charts = [];
  pages.forEach(function (p) { p.elements.forEach(function (el) { if (el.type === 'infographic') charts.push(el.infographic); }); });
  check(N + ': live charts say their figures are samples', charts.every(function (c) { return c.sourceNote === E.PREMIUM_SAMPLE_NOTE; }), charts.length);

  /* words */
  var words = strings([tpl.name, tpl.description, tpl.tags, spec.tagline, spec.signature, pages, masters], []).join('\n');
  check(N + ': no bare "ET", no ETB2B or Economic Times branding', !/\bET\b/.test(words) && !/ETB2B|Economic Times/i.test(words), (words.match(/.{0,30}\bET\b.{0,30}/) || [])[0]);
  check(N + ': template text reads as template text', /Organisation name|Photographer name/.test(words) && /Replace/.test(words));

  /* a Content editor may add a page from each master page (book-rules.js) */
  var made = E.applyPremiumTemplate(E.createProjectFromBookTemplate(tpl.id), tpl.id);
  var why = [];
  masters.forEach(function (m, k) {
    var np = { id: 'pg_place_' + k, orderIndex: made.pages.length, label: 'New page', role: m.role, masterPageId: m.id, backgroundColor: m.backgroundColor,
      elements: m.elements.map(function (el, i) { var c = clone(el); c.id = 'el_place_' + k + '_' + i; c.masterElementId = el.id; c.overriddenFromMaster = false; return c; }) };
    var w = rules.designChanges(made, Object.assign({}, made, { pages: made.pages.concat([np]) }));
    if (w.length) why.push(m.name + ': ' + w[0]);
  });
  check(N + ': a Content editor may add a page from any of its master pages', why.length === 0, why);
  check(N + ': a book made from it is in its group, with its master pages', made.category === tpl.category && made.masterPages.length === masters.length);
});

/* ---------- 3 the one move of each ---------- */
function byId(id) { return MINE.filter(function (t) { return t.id === id; })[0]; }
function mastersOf(id) { return E.premiumMasterPages(id); }
function keysOf(p) { return p.elements.map(function (e) { return frameKey(e, p.id); }); }

/* Rooms & Materials: a rail of five named swatches beside every room photograph; the index holds twelve */
(function () {
  var t = byId('tpl_premium_interior_showcase');
  var pages = t.buildPages();
  var plate = mastersOf(t.id).filter(function (m) { return /Room plate/.test(m.name); })[0];
  var platePages = pages.filter(function (p) { return p.masterPageId === plate.id; });
  check('3.1 Rooms & Materials: every room photograph has its rail — five swatches, each with its material and finish',
    platePages.length >= 2 && platePages.every(function (p) {
      var k = keysOf(p);
      return [1, 2, 3, 4, 5].every(function (i) {
        var name = p.elements[k.indexOf('mat' + i)];
        return k.indexOf('sw' + i) !== -1 && name && /\n/.test(name.text) && name.text.split('\n')[0].length > 2;
      }) && k.indexOf('photo') !== -1;
    }), platePages.length);
  var index = pages.filter(function (p) { return p.label === 'Materials index'; })[0];
  check('3.2 …and the materials index gathers twelve', index && index.elements.filter(function (e) { return e.type === 'shape' && /Index swatch/.test(e.name); }).length === 12);
})();

/* The Residences: a title block with the key plan at the foot of every page that has a page number */
(function () {
  var t = byId('tpl_premium_real_estate_development');
  var pages = t.buildPages().concat(mastersOf(t.id));
  var spots = new Set(), missing = [];
  pages.forEach(function (p) {
    var k = keysOf(p);
    if (k.indexOf('folio') === -1) return;
    var ok = ['key_site', 'key_a', 'key_b', 'key_c', 'key_club', 'key_garden', 'key_label', 'foot_rule'].every(function (x) { return k.indexOf(x) !== -1; });
    if (!ok) missing.push(p.label || p.name);
    var site = p.elements[k.indexOf('key_site')];
    if (site) spots.add([site.xMm, site.yMm, site.widthMm, site.heightMm].join(','));
  });
  check('3.3 The Residences: every page with a page number ends in the title block with the key plan, always in the same place', missing.length === 0 && spots.size === 1, { missing: missing, spots: Array.from(spots) });
  var openers = t.buildPages().filter(function (p) { return p.role === 'chapter_opener'; });
  check('3.4 …each chapter opener sets the key plan large, with the chapter\'s part filled in champagne', openers.length === 3 && openers.every(function (p) {
    var lit = p.elements.filter(function (e) { return /bigkey_/.test(e.id) && e.shape && e.shape.fill === t.designSystem.colors.secondaryAccent; });
    return lit.length >= 1 && lit.length <= 5;
  }));
})();

/* District Plan: every page but the full-bleed photograph is an atlas sheet, letters and numbers in the same places */
(function () {
  var t = byId('tpl_premium_urban_development');
  var pages = t.buildPages().concat(mastersOf(t.id));
  var sigs = new Set(), missing = [];
  pages.forEach(function (p) {
    if (p.role === 'full_bleed_image') return;
    var refs = p.elements.filter(function (e) { return /^Grid (column|row) /.test(e.name); });
    if (refs.length !== 14) { missing.push((p.label || p.name) + ' (' + refs.length + ')'); return; }
    sigs.add(refs.map(function (e) { return e.text + '@' + e.xMm + ',' + e.yMm; }).sort().join('|'));
  });
  check('3.5 District Plan: every page but the full-bleed photograph carries the sheet\'s grid, A–F and 1–8, always in the same places', missing.length === 0 && sigs.size === 1, missing);
  var refText = pages.filter(function (p) { return p.role !== 'full_bleed_image'; })[0].elements.filter(function (e) { return /^Grid /.test(e.name); }).map(function (e) { return e.text; }).sort().join('');
  check('3.6 …the references are the letters A to F and the numbers 1 to 8', refText === '12345678ABCDEF', refText);
})();

/* Ground Works: one datum on every page, at the same height; photographs stand on it, words hang from it */
(function () {
  var t = byId('tpl_premium_landscape_infrastructure');
  var pages = t.buildPages().concat(mastersOf(t.id));
  var heights = new Set(), missing = [], floating = [], crossing = [];
  var datumAt = null;
  pages.forEach(function (p) {
    var datum = p.elements.filter(function (e) { return e.name === 'Datum line'; })[0];
    var level = p.elements.filter(function (e) { return e.name === 'Datum level'; })[0];
    if (!datum || !level || level.text !== '±0.00') { missing.push(p.label || p.name); return; }
    datumAt = datum.yMm + datum.heightMm / 2;
    heights.add(datumAt);
    p.elements.forEach(function (e) {
      var bottom = e.yMm + e.heightMm;
      if (e.type === 'image' && e.image.src && p.role !== 'full_bleed_image' && Math.abs(bottom - datumAt) > 0.01) floating.push((p.label || p.name) + ': ' + e.name);
      if (e.textStyle && e.yMm < datumAt && bottom > datumAt) crossing.push((p.label || p.name) + ': ' + e.name);
    });
  });
  check('3.7 Ground Works: every page has the datum and its ±0.00 level, at one height', missing.length === 0 && heights.size === 1, { missing: missing, heights: Array.from(heights) });
  check('3.8 …every photograph stands on it (a full-bleed photograph is crossed by it)', floating.length === 0, floating);
  check('3.9 …no words cross it: text sits above it or hangs from it', crossing.length === 0, crossing);
})();

/* Anniversary Volume: the seal opens each era with its years, and stamps every page of the era with its numeral */
(function () {
  var t = byId('tpl_premium_institutional_milestone');
  var pages = t.buildPages();
  var era = { ch_era1: 'I', ch_era2: 'II', ch_era3: 'III' };
  var wrong = [], openers = [];
  pages.forEach(function (p) {
    var k = keysOf(p);
    var want = era[p.chapterId];
    if (p.role === 'chapter_opener') {
      var seal = p.elements[k.indexOf('seal')], label = p.elements[k.indexOf('era')], years = p.elements[k.indexOf('years')];
      openers.push(!!(seal && seal.shape.shapeKind === 'ellipse' && seal.widthMm >= 120 && label && label.text === 'Era ' + want && years && years.text));
      return;
    }
    if (!want || ['full_bleed_image', 'quote_page', 'back_cover'].indexOf(p.role) !== -1) return;
    var no = p.elements[k.indexOf('seal_no')];
    if (k.indexOf('seal') === -1 || !no || no.text !== want) wrong.push(p.label);
  });
  check('3.10 Anniversary Volume: each era opens on a large seal with its numeral and years', openers.length === 3 && openers.every(Boolean), openers);
  check('3.11 …and every page of the era carries the small seal with the era\'s numeral', wrong.length === 0, wrong);
})();

process.stdout.write('books-templates-place: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
