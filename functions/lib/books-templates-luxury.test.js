// node functions/lib/books-templates-luxury.test.js — the five Luxury & Premium Editorial book templates (books-app/src/
// data/templates/luxury.ts, Books Phase 5, 30 Nov 2026): Luxury Lifestyle, Corporate Coffee Table, Minimal Editorial,
// Brand Anniversary, Fashion & Photography. The editor's own source is bundled in memory with esbuild (nothing is written
// to books/) and run here, so these checks see what the editor builds. books-templates.test.js checks what every premium
// template must do; this file checks what these five promise:
//   1  the set: five, in their library group, each its own page size, grid, type pairing and palette against every
//      other premium template;
//   2  each book: its pages, five master pages all in use, text roles for the manuscript pour, folios in one place,
//      contents and index entries that point at the right pages, every frame and every word inside the safe area,
//      no two text frames on top of each other;
//   3  every text frame fits, measured by the editor's own text engine (textEngine.measureTextOverflow) with the
//      measure widened by 8 % over its plain estimate, so a face a little wider than the estimate still fits (the real
//      Google fonts are measured in the browser by the preview harness);
//   4  every face a template draws is one the editor loads: books.html's faces for the families it preloads (the editor
//      never asks for those again), else what loadGoogleFont asks Google for (weights 300–700, italics at 400 and 600)
//      and the family has;
//   5  each template's one move, and the photographs: one photo across a spread (Books batch 2: a spread frame on the
//      left page that the right page draws too, engines/spreadFrames.ts; books-spread.test.js checks its pixels against
//      the halves it replaced), the craftsman's photo only ever cropped to the vessels, people only in empty portrait
//      frames;
//   6  a Content editor may add a page from each master page (book-rules.js).
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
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
      "export { createProjectFromBookTemplate } from './src/data/sampleProject';",
      "export { GOOGLE_FONTS_CATALOG } from './src/engines/fontEngine';",
      "export { measureTextOverflow } from './src/engines/textEngine';",
      "export { setMeasure, estimateMeasure } from './src/engines/textMeasure';",
      "export { imagePlacement } from './src/engines/pdf/images';",
      "export { drawnPage, pageRef } from './src/engines/pageFaces';",
    ].join('\n'),
    resolveDir: APP,
    sourcefile: 'books-templates-luxury-entry.ts',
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
vm.runInNewContext(bundle.outputFiles[0].text, { module: mod, exports: mod.exports, require: require, console: console, structuredClone: structuredClone, Date: Date, Math: Math, JSON: JSON }, { filename: 'books-templates-luxury-bundle.js' });
var E = mod.exports;

var GROUP = 'Luxury & Premium Editorial';
var EXPECT = [
  { id: 'tpl_premium_luxury_lifestyle', name: 'Luxury Lifestyle', pages: 18, size: [240, 320] },
  { id: 'tpl_premium_corporate_coffee_table', name: 'Corporate Coffee Table', pages: 18, size: [324, 252] },
  { id: 'tpl_premium_minimal_editorial', name: 'Minimal Editorial', pages: 16, size: [196, 256] },
  { id: 'tpl_premium_brand_anniversary', name: 'Brand Anniversary', pages: 18, size: [264, 264] },
  { id: 'tpl_premium_fashion_photography', name: 'Fashion & Photography', pages: 18, size: [245, 330] },
];
var ALL = E.PREMIUM_BOOK_TEMPLATES;
var MINE = ALL.filter(function (t) { return t.category === GROUP; });
var OTHERS = ALL.filter(function (t) { return t.category !== GROUP; });
function byId(id) { return ALL.filter(function (t) { return t.id === id; })[0]; }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function strings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(function (x) { strings(x, out); });
  else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { strings(v[k], out); });
  return out;
}
var TEXTY = ['text', 'header', 'footer', 'pageNumber'];
function isText(el) { return TEXTY.indexOf(el.type) !== -1 && el.textStyle; }
function overlap(a, b) {
  var w = Math.min(a.xMm + a.widthMm, b.xMm + b.widthMm) - Math.max(a.xMm, b.xMm);
  var h = Math.min(a.yMm + a.heightMm, b.yMm + b.heightMm) - Math.max(a.yMm, b.yMm);
  return w > 0.01 && h > 0.01 ? w * h : 0;
}

/* ---------- 1 the set ---------- */
check('1.1 five Luxury & Premium Editorial templates, in order', MINE.length === 5 && MINE.map(function (t) { return t.id; }).join() === EXPECT.map(function (x) { return x.id; }).join(), MINE.map(function (t) { return t.id; }));
EXPECT.forEach(function (x) {
  var t = byId(x.id);
  check('1.2 ' + x.name + ': registered, named and grouped', !!t && t.name === x.name && t.category === GROUP && E.isPremiumTemplateId(x.id) && !!E.PREMIUM_TEMPLATE_DETAILS[x.id]);
  check('1.3 ' + x.name + ': its page size', !!t && t.dimensions.widthMm === x.size[0] && t.dimensions.heightMm === x.size[1] && t.dimensions.bleedMm === 3);
});
function sig(kind, t) {
  var d = t.dimensions, ds = t.designSystem, ty = ds.typography;
  if (kind === 'size') return d.widthMm + 'x' + d.heightMm;
  if (kind === 'fonts') return ty.displayFont + '+' + ty.bodyFont;
  if (kind === 'palette') return ds.colors.primaryAccent + ds.colors.paper;
  return [d.margins.top, d.margins.bottom, d.margins.inner, d.margins.outer, d.columns, d.columnGapMm, d.baselineGridMm].join('/');
}
['size', 'fonts', 'palette', 'grid'].forEach(function (kind) {
  var mine = MINE.map(function (t) { return sig(kind, t); });
  var others = OTHERS.map(function (t) { return sig(kind, t); });
  var clash = mine.filter(function (s, i) { return mine.indexOf(s) !== i || others.indexOf(s) !== -1; });
  check('1.4 each has its own ' + ({ size: 'page size', fonts: 'type pairing', palette: 'palette', grid: 'margins, grid and baseline' })[kind] + ', against every premium template', clash.length === 0, clash);
});
var orientations = MINE.map(function (t) { return t.dimensions.orientation; });
check('1.5 portrait, landscape and square among them', ['portrait', 'landscape', 'square'].every(function (o) { return orientations.indexOf(o) !== -1; }), orientations);

/* the faces the editor loads: books.html's for the families it preloads (fontEngine never asks for those again); else
   what loadGoogleFont asks Google for (weights 300–700, italics at 400 and 600), of which Google sends those the family
   has (checked 30 Nov 2026: Manrope's 300–700, Cardo's 400, 700 and 400 italic, Marcellus's 400) */
var HTML = fs.readFileSync(path.join(ROOT, 'books.html'), 'utf8');
var PRELOADED = {};
(HTML.match(/family=[^"&]+/g) || []).forEach(function (q) {
  var m = /^family=([^:]+):([^@]+)@(.+)$/.exec(q);
  if (!m) return;
  var fam = decodeURIComponent(m[1].replace(/\+/g, ' ')), axes = m[2].split(','), faces = {};
  m[3].split(';').forEach(function (tuple) {
    var v = tuple.split(','), ital = axes.indexOf('ital') === -1 ? '0' : v[axes.indexOf('ital')], w = v[axes.indexOf('wght')];
    faces[(ital === '1' ? 'i' : 'n') + w] = 1;
  });
  PRELOADED[fam] = faces;
});
check('1.6 books.html\'s preloaded faces are read (DM Sans 400–600 and a 400 italic)', PRELOADED['DM Sans'] && PRELOADED['DM Sans'].n500 && PRELOADED['DM Sans'].i400 && !PRELOADED['DM Sans'].n300, PRELOADED['DM Sans']);
var CATALOG = {};
E.GOOGLE_FONTS_CATALOG.forEach(function (f) { CATALOG[f.family] = f; });
function loads(family, weight, italic) {
  if (PRELOADED[family]) return !!PRELOADED[family][(italic ? 'i' : 'n') + weight];
  var f = CATALOG[family];
  if (!f || f.weights.indexOf(weight) === -1) return false;
  return italic ? f.hasItalic && (weight === 400 || weight === 600) : weight >= 300 && weight <= 700;
}

/* ---------- 2–6 each template ---------- */
var STRICT = function (text, font) { return E.estimateMeasure(text, font) * 1.08; };
var CONTENTS = {
  tpl_premium_luxury_lifestyle: ['Introduction', 'Chapter one', 'Chapter two', 'In conversation', 'A closing note'],
  tpl_premium_corporate_coffee_table: ['A message from the chair', 'Chapter one', 'In figures', 'Chapter two', 'Voices', 'Looking ahead'],
  tpl_premium_minimal_editorial: ['Editor\'s letter', 'Feature one', 'Interlude', 'Feature two', 'Objects', 'Contributors'],
  tpl_premium_brand_anniversary: ['Foreword', 'Chapter one', 'From the archive', 'Chapter two', 'Milestones', 'Voices', 'The years in numbers', 'The next fifty years'],
  tpl_premium_fashion_photography: ['A note from the designer', 'Story one', 'On location, left', 'Story two', 'In conversation', 'Selects', 'Index of looks'],
};

EXPECT.forEach(function (x) {
  var tpl = byId(x.id);
  if (!tpl) return;
  var N = x.name, pages = tpl.buildPages(), masters = E.premiumMasterPages(tpl.id), d = tpl.dimensions, W = d.widthMm, H = d.heightMm, S = d.safeAreaMm;
  var details = E.PREMIUM_TEMPLATE_DETAILS[tpl.id];
  var all = [];
  pages.forEach(function (p, i) { p.elements.forEach(function (el) { all.push({ el: el, where: 'page ' + (i + 1) + ' ' + p.label, page: p, n: i + 1 }); }); });
  masters.forEach(function (m) { m.elements.forEach(function (el) { all.push({ el: el, where: 'master ' + m.name, page: m, n: 0 }); }); });

  /* 2 the book */
  check(N + ': ' + x.pages + ' pages, cover first and back cover last', pages.length === x.pages && pages[0].role === 'front_cover' && pages[pages.length - 1].role === 'back_cover', pages.length);
  check(N + ': five master pages, named A to E, each with a description and each used by a page',
    masters.length === 5 && masters.every(function (m, i) { return m.name.indexOf('ABCDE'[i] + ' — ') === 0 && m.description.length > 30 && pages.some(function (p) { return p.masterPageId === m.id; }); }),
    masters.map(function (m) { return m.name; }));
  check(N + ': the library\'s details (tagline, its one move, the showcase of cover and two spreads, the fonts)',
    details && details.tagline.length > 30 && details.signature.length > 30 && details.showcase.length === 3 && details.pageCount === x.pages && details.masterCount === 5 && details.fonts.length >= 2);
  var roles = {};
  all.forEach(function (a) { if (a.el.textRole) roles[a.el.textRole] = 1; });
  check(N + ': every text role the manuscript pour and the page furniture use', ['display', 'heading', 'subheading', 'body', 'caption', 'quote', 'folio', 'running_head'].every(function (r) { return roles[r]; }), Object.keys(roles));
  var folioSpots = {};
  pages.forEach(function (p) { p.elements.forEach(function (el) { if (el.type === 'pageNumber') folioSpots[[el.xMm, el.yMm, el.widthMm, el.heightMm].join(',')] = 1; }); });
  check(N + ': page numbers in one place', Object.keys(folioSpots).length === 1, Object.keys(folioSpots));
  var unsafe = all.filter(function (a) { var e = a.el; return isText(e) && (e.xMm < S || e.yMm < S || e.xMm + e.widthMm > W - S || e.yMm + e.heightMm > H - S); });
  check(N + ': every text frame, running head and page number inside the safe area', unsafe.length === 0, unsafe.map(function (a) { return a.where + ': ' + a.el.name; }));
  var stacked = [];
  pages.concat(masters).forEach(function (p) {
    var t = p.elements.filter(isText);
    t.forEach(function (a, i) { t.slice(i + 1).forEach(function (b) { if (overlap(a, b) > 0.5) stacked.push((p.label || p.name) + ': ' + a.name + ' / ' + b.name); }); });
  });
  check(N + ': no text frame sits on top of another', stacked.length === 0, stacked);
  /* contents (and the index of looks) point at the pages they name */
  var toc = pages.filter(function (p) { return p.role === 'table_of_contents'; })[0];
  var refs = toc ? toc.elements.filter(function (el) { return /^Entry \d+ page$/.test(el.name); }) : [];
  var labels = refs.map(function (el) { var n = parseInt(String(el.text).replace(/\D/g, ''), 10); return pages[n - 1] ? pages[n - 1].label : '(no page ' + n + ')'; });
  check(N + ': the contents point at the pages they name', JSON.stringify(labels) === JSON.stringify(CONTENTS[tpl.id]), labels);

  /* 3 every word fits */
  E.setMeasure(STRICT);
  var over = all.filter(function (a) { return isText(a.el) && E.measureTextOverflow(a.el).isOverflowing; });
  E.setMeasure(null);
  check(N + ': every text frame holds its words, measured 8 % wider than the plain estimate', over.length === 0, over.map(function (a) { return a.where + ': ' + a.el.name; }));
  var body = all.filter(function (a) { return a.n && a.el.textRole === 'body' && /^Body text/.test(a.el.name); });
  check(N + ': its body text frames are generous (none filled past 90 %)', body.every(function (a) { return E.measureTextOverflow(a.el).fillRatio <= 0.9; }), body.map(function (a) { return a.where + ' ' + E.measureTextOverflow(a.el).fillRatio; }));

  /* 4 every face is loaded */
  var faces = {}, unloaded = [];
  all.forEach(function (a) {
    var ts = a.el.textStyle;
    if (!ts) return;
    var italic = ts.fontStyle === 'italic', key = ts.fontFamily + ' ' + ts.fontWeight + (italic ? ' italic' : '');
    faces[key] = 1;
    if (!loads(ts.fontFamily, ts.fontWeight, italic)) unloaded.push(a.where + ': ' + a.el.name + ' (' + key + ')');
  });
  check(N + ': every face it draws is one the editor loads', unloaded.length === 0, unloaded);
  check(N + ': no text under 7 pt and body text at 9 pt or more', all.every(function (a) { return !a.el.textStyle || a.el.textStyle.fontSizePt >= 7; }) &&
    body.every(function (a) { return a.el.textStyle.fontSizePt >= 9; }));

  /* 5 photographs */
  var photos = all.filter(function (a) { return a.el.type === 'image' && a.el.image.src; });
  var empties = all.filter(function (a) { return a.el.type === 'image' && !a.el.image.src; });
  var craft = photos.filter(function (a) { return /editorial_heritage_craft/.test(a.el.image.src); });
  check(N + ': the craftsman\'s photograph only ever cropped to the vessels (zoomed in on the left, never a person)',
    craft.every(function (a) { return a.el.image.zoom >= 2 && a.el.image.focalX <= 30 && a.el.image.focalY >= 60 && !/portrait|person|maker|founder/i.test(a.el.name + ' ' + a.el.image.alt); }),
    craft.map(function (a) { return a.where + ' ' + a.el.image.zoom + ' ' + a.el.image.focalX; }));
  check(N + ': photographs show places, rooms and objects, never stand in for a person',
    photos.every(function (a) { return !/portrait|winner|leader|host|guest|designer|model/i.test(a.el.name + ' ' + a.el.image.alt); }));
  check(N + ': people are empty portrait frames', all.filter(function (a) { return /^Portrait/.test(a.el.name) && a.el.type === 'image'; }).every(function (a) { return !a.el.image.src && /Portrait — drop a photo here/.test(a.el.name); }));
  /* the spread: one photograph across both pages, held by the left page (a spread frame) and drawn by the right page too */
  var spreadAt = pages.map(function (p) { return p.elements.filter(function (el) { return el.spread === true && el.type === 'image'; })[0]; });
  var li = spreadAt.findIndex(function (el) { return !!el; });
  var L = spreadAt[li], R = li >= 0 && pages[li + 1] ? E.drawnPage({ pages: pages, dimensions: d }, E.pageRef(pages[li + 1].id)).frames.filter(function (f) { return f.ghost && f.el.id === L.id; })[0] : null;
  if (x.id === 'tpl_premium_minimal_editorial') {
    /* the journal's one bleed is a single right-hand page, facing the interlude that captions it */
    var bi = pages.findIndex(function (p) { return p.role === 'full_bleed_image'; });
    check(N + ': its one full-bleed photograph faces the interlude page across a spread', li === -1 && bi % 2 === 0 && pages[bi - 1].label === 'Interlude');
  } else {
    check(N + ': one full-bleed photograph runs across a spread: one spread frame on a left page, drawn by the right page too, W to its left',
      !!L && li % 2 === 1 && L.xMm === -d.bleedMm && L.widthMm === 2 * W + 2 * d.bleedMm && L.heightMm === H + 2 * d.bleedMm && !!R && R.dxMm === -W && R.ownerPageId === pages[li].id &&
      spreadAt.filter(Boolean).length === 1 && !pages.some(function (p) { return p.elements.some(function (el) { return /half$/.test(el.name); }); }), { li: li, L: L && [L.xMm, L.widthMm], R: R && R.dxMm });
  }
  if (L && R) {
    var at = function (el, u) {
      var im = el.image, r = E.imagePlacement(el.widthMm, el.heightMm, im.naturalWidth, im.naturalHeight, im.fit, im.zoom, im.focalX, im.focalY);
      return { x: ((u - el.xMm - r.x) / r.w) * im.naturalWidth, top: ((-el.yMm - r.y) / r.h) * im.naturalHeight };
    };
    var a = at(L, 0), b = at(L, 2 * W);
    check(N + ': …and the spread shows the photo whole across, never past its edges, and covers both pages and their bleed',
      a.x >= -0.5 && b.x <= L.image.naturalWidth + 0.5 && at(L, -d.bleedMm).top >= -0.5 && L.image.focalX >= 0 && L.image.focalX <= 100, [a.x, b.x, L.image.fit, L.image.zoom]);
  }

  /* 6 a Content editor may add a page from each master page */
  var made = E.applyPremiumTemplate(E.createProjectFromBookTemplate(tpl.id), tpl.id);
  var refused = [];
  masters.forEach(function (m, k) {
    var page = { id: 'pg_lux_' + k, orderIndex: made.pages.length, label: 'New page', role: m.role, masterPageId: m.id, backgroundColor: m.backgroundColor,
      elements: m.elements.map(function (el, i) { var c = clone(el); c.id = 'el_lux_' + k + '_' + i; c.masterElementId = el.id; c.overriddenFromMaster = false; return c; }) };
    var why = rules.designChanges(made, Object.assign({}, made, { pages: made.pages.concat([page]) }));
    if (why.length) refused.push(m.name + ': ' + why[0]);
  });
  check(N + ': a Content editor may add a page from every master page', refused.length === 0, refused);
  check(N + ': a book made from it carries its group, master pages and chapters', made.category === GROUP && made.masterPages.length === 5 && made.chapters.length >= 3);

  var words = strings([tpl.name, tpl.description, tpl.tags, pages, masters, details], []).join('\n');
  check(N + ': no bare "ET", no ETB2B or Economic Times branding, and template text that reads as template text',
    !/\bET\b/.test(words) && !/ETB2B|Economic Times/i.test(words) && /Company name|Photographer name|Leader name/.test(words) && /Replace (this|these|with)/.test(words));
});

/* ---------- 7 each template's one move ---------- */
(function () {
  var t = byId('tpl_premium_luxury_lifestyle'), pages = t.buildPages();
  var capsule = function (el) { return el.type === 'image' && el.image.src && Math.abs(el.image.borderRadiusMm - Math.min(el.widthMm, el.heightMm) / 2) < 0.01; };
  var openers = pages.filter(function (p) { return p.role === 'front_cover' || p.role === 'chapter_opener'; });
  check('7.1 Luxury Lifestyle: the cover and every chapter open on a photograph in a capsule window', openers.length >= 3 && openers.every(function (p) { return p.elements.some(capsule); }));
  check('7.2 …and no other photograph is rounded', pages.filter(function (p) { return openers.indexOf(p) === -1; }).every(function (p) { return p.elements.every(function (el) { return el.type !== 'image' || !el.image.borderRadiusMm; }); }));
})();
(function () {
  var t = byId('tpl_premium_corporate_coffee_table'), pages = t.buildPages(), HZ = 154;
  var lined = pages.filter(function (p) { return p.role !== 'full_bleed_image'; });
  check('7.3 Corporate Coffee Table: the horizon crosses every page but the full-bleed ones, at the same height',
    lined.length === 15 && lined.every(function (p) { return p.elements.some(function (el) { return el.name === 'The horizon' && el.yMm + 0.5 === HZ && el.xMm === 18 && el.widthMm === 288; }); }));
  var above = [], below = [];
  lined.forEach(function (p) {
    p.elements.forEach(function (el) {
      if (el.type === 'image' && el.yMm + el.heightMm > HZ - 4 + 0.01) above.push(p.label + ': ' + el.name);
      if (el.textRole === 'body' && /^Body text|label$|^Milestone \d text|^Colleague \d words/.test(el.name) && el.yMm < HZ) below.push(p.label + ': ' + el.name);
    });
  });
  check('7.4 …photographs above it, words below it', above.length === 0 && below.length === 0, above.concat(below));
})();
(function () {
  var t = byId('tpl_premium_minimal_editorial'), pages = t.buildPages(), W = t.dimensions.widthMm, H = t.dimensions.heightMm;
  var bleeds = pages.filter(function (p) { return p.elements.some(function (el) { return el.type === 'image' && el.xMm < 0 && el.yMm < 0 && el.xMm + el.widthMm > W && el.yMm + el.heightMm > H; }); });
  check('7.5 Minimal Editorial: exactly one page bleeds', bleeds.length === 1, bleeds.map(function (p) { return p.label; }));
  var big = [];
  pages.filter(function (p) { return bleeds.indexOf(p) === -1; }).forEach(function (p) { p.elements.forEach(function (el) { if (el.type === 'image' && (el.widthMm > 80 || el.heightMm > 104)) big.push(p.label + ': ' + el.name); }); });
  check('7.6 …every other photograph is hung small, with a plate line beneath it', big.length === 0 &&
    pages.every(function (p) { return p.elements.filter(function (el) { return el.type === 'image' && el.image.src && el.widthMm <= 80; }).every(function (img) {
      return p.elements.some(function (el) { return el.type === 'text' && el.textRole === 'caption' && Math.abs(el.xMm - img.xMm) < 0.01 && el.yMm >= img.yMm + img.heightMm && el.yMm - (img.yMm + img.heightMm) < 5; }) || p.role === 'front_cover';
    }); }), big);
  check('7.7 …and a mono rail with the page number heads every inner page',
    pages.slice(1, -1).filter(function (p) { return p.role !== 'full_bleed_image'; }).every(function (p) { return p.elements.some(function (el) { return el.name === 'Head rule'; }) && p.elements.some(function (el) { return el.type === 'pageNumber' && el.yMm === 10; }); }));
})();
(function () {
  var t = byId('tpl_premium_brand_anniversary'), pages = t.buildPages();
  var framed = function (p) { var n = p.elements.filter(function (el) { return /^Keyline, /.test(el.name); }); return n.length >= 4 && n.every(function (el) { return el.xMm >= 11.8 && el.yMm >= 11.8 && el.xMm + el.widthMm <= 252.2 && el.yMm + el.heightMm <= 252.2; }); };
  var open = pages.filter(function (p) { return !framed(p); });
  check('7.8 Brand Anniversary: a keyline 12 mm inside the trim frames every page but the spread', open.length === 2 && open.every(function (p) { return p.role === 'full_bleed_image'; }), open.map(function (p) { return p.label; }));
  var gaps = pages.filter(function (p) { return p.elements.some(function (el) { return el.type === 'pageNumber'; }); });
  check('7.9 …breaking for the running head and the page number on the pages that have them',
    gaps.every(function (p) { return p.elements.some(function (el) { return el.name === 'Keyline, top left'; }) && p.elements.some(function (el) { return el.name === 'Keyline, foot right'; }); }));
})();
(function () {
  var t = byId('tpl_premium_fashion_photography'), pages = t.buildPages();
  var looks = pages.filter(function (p) { return /^Looks? \d/.test(p.label); });
  var straddles = [];
  looks.forEach(function (p) {
    p.elements.filter(function (el) { return el.name === 'Look number'; }).forEach(function (n) {
      var photo = p.elements.filter(function (el) { return el.type === 'image' && overlap(el, n) > 0; })[0];
      var inside = photo ? overlap(photo, n) / (n.widthMm * n.heightMm) : 0;
      if (!(inside > 0.2 && inside < 0.8)) straddles.push(p.label + ' ' + n.text + ' ' + inside.toFixed(2));
    });
  });
  check('7.10 Fashion & Photography: every look number is set across its photograph\'s edge, part on the picture and part on the paper',
    looks.length === 3 && straddles.length === 0 && looks.every(function (p) { return p.elements.some(function (el) { return el.name === 'Look number' && el.textStyle.fontSizePt >= 100; }); }), straddles);
  var looksEmpty = looks.every(function (p) { return p.elements.filter(function (el) { return el.type === 'image'; }).every(function (el) { return !el.image.src && /^Fashion photograph — drop a photo here$/.test(el.name); }); });
  check('7.11 …the looks are empty frames for the fashion photographs; the sample photos are the locations', looksEmpty);
  var index = pages.filter(function (p) { return p.label === 'Index of looks'; })[0];
  var wrong = index.elements.filter(function (el) { return / pieces$/.test(el.name); }).filter(function (el) {
    var look = /^Look (\d+)/.exec(el.name)[1], n = parseInt(/Page (\d+)/.exec(el.text)[1], 10);
    return !pages[n - 1] || pages[n - 1].label.indexOf(look) === -1;
  });
  check('7.12 …and the index of looks points at the page each look is on', wrong.length === 0 && index.elements.filter(function (el) { return / pieces$/.test(el.name); }).length === 4, wrong.map(function (el) { return el.name; }));
})();

process.stdout.write('books-templates-luxury: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
