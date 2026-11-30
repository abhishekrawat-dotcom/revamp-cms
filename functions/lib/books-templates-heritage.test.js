// node functions/lib/books-templates-heritage.test.js — the five Art, Culture & Heritage premium templates (books-app/
// src/data/templates/heritage.ts, Books Phase 5, 30 Nov 2026): Artist Monograph, Living Heritage, Destination Journeys,
// Exhibition Catalogue and Documentary History. The editor's own source is bundled in memory with esbuild (nothing is
// written to books/) and run here, as functions/lib/books-templates.test.js does, so these checks see what the editor
// builds:
//   - the set: five templates in the Art, Culture & Heritage group, each with its own page size, Google Fonts pairing,
//     palette and grid, different from every other premium template's;
//   - each template: 14–18 pages (an even count, so the back cover stands alone), 3–5 master pages built from the same
//     frames as its pages and all used, at least nine kinds of page and nine layouts, every text role, every frame
//     inside the page and its bleed, text inside the safe area, fonts from the catalogue at weights and styles the
//     editor loads, text colours from the palette and readable on what is behind them;
//   - no text overflows: every text frame measured with the editor's own layout (textEngine) and the real fonts' glyph
//     widths (WIDTHS below: read from each Google font in Chrome by the preview harness, Phase 5);
//   - photos: only the sample photos, at their true size; artworks, objects, documents, maps and people are empty
//     frames on a quiet tint; the craft photo is cropped so the craftsman is never shown;
//   - each template's one move is really there (the rail, the colour card, the route line, the plinths, the strips);
//   - a book made from each has the template's master pages, chapters, photos and group, and a Content editor may add a
//     page from every master page or as a copy of any page (book-rules.js).
// No network, no browser, no Firestore. Exits 1 on any failure.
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
      "export { HERITAGE_SPECS } from './src/data/templates/heritage';",
      "export { createProjectFromBookTemplate } from './src/data/sampleProject';",
      "export { createProjectFromBookTemplateObject } from './src/engines/unlimitedTemplateEngine';",
      "export { GOOGLE_FONTS_CATALOG } from './src/engines/fontEngine';",
      "export { measureTextOverflow } from './src/engines/textEngine';",
      "export { setMeasure } from './src/engines/textMeasure';",
    ].join('\n'),
    resolveDir: APP,
    sourcefile: 'books-templates-heritage-entry.ts',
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
vm.runInNewContext(bundle.outputFiles[0].text, { module: mod, exports: mod.exports, require: require, console: console, structuredClone: structuredClone, Date: Date, Math: Math, JSON: JSON }, { filename: 'books-templates-heritage-bundle.js' });
var E = mod.exports;

var CATEGORY = 'Art, Culture & Heritage';
var SPECS = E.HERITAGE_SPECS;
var IDS = SPECS.map(function (s) { return s.id; });
var ALL = E.PREMIUM_BOOK_TEMPLATES;
var TEMPLATES = ALL.filter(function (t) { return IDS.indexOf(t.id) !== -1; });

/* ---------- helpers ---------- */
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function round(n) { return Math.round(n * 10) / 10; }
function layoutSignature(page) {
  return page.elements.map(function (e) { return [e.type, round(e.xMm), round(e.yMm), round(e.widthMm), round(e.heightMm)].join(':'); }).sort().join('|');
}
function strings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(function (x) { strings(x, out); });
  else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { strings(v[k], out); });
  return out;
}
function rgb(h) { h = String(h).replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
function lum(h) { return rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (a, v, i) { return a + v * [0.2126, 0.7152, 0.0722][i]; }, 0); }
function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function isText(el) { return ['text', 'header', 'footer', 'pageNumber'].indexOf(el.type) !== -1; }
function contains(outer, x, y) { return x >= outer.xMm && x <= outer.xMm + outer.widthMm && y >= outer.yMm && y <= outer.yMm + outer.heightMm; }
/* what a text frame is set on: the topmost filled shape or photo under its centre, else the page */
function behind(holder, el) {
  var cx = el.xMm + el.widthMm / 2, cy = el.yMm + el.heightMm / 2;
  var under = holder.elements.filter(function (o) {
    return o.zIndex < el.zIndex && contains(o, cx, cy) &&
      ((o.type === 'shape' && o.shape && o.shape.shapeKind !== 'rule' && o.shape.fill && o.shape.fill !== 'transparent') || o.type === 'image');
  }).sort(function (a, b) { return b.zIndex - a.zIndex; })[0];
  if (!under) return { color: holder.backgroundColor };
  if (under.type === 'image') return { photo: true };
  return { color: under.shape.fill };
}
function pageFromMaster(m, n) {
  return {
    id: 'pg_test_' + n, orderIndex: 0, label: 'New page', role: m.role, masterPageId: m.id, backgroundColor: m.backgroundColor,
    elements: m.elements.map(function (el, i) { var c = clone(el); delete c.contentSectionId; c.id = 'el_test_' + n + '_' + i; c.masterElementId = el.id; c.overriddenFromMaster = false; return c; }),
  };
}

/* ---------- the real fonts' widths (thousandths of an em, from Chrome with each Google font loaded) ---------- */
var WIDTHS = {
  chars: " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~©·É×é–—“”",
  faces: {
    "Barlow Condensed|500|n": "200,261,274,599,426,776,564,137,254,254,361,440,189,320,202,363,447,266,415,418,440,420,420,381,429,414,234,207,440,440,440,394,759,436,456,452,469,432,410,457,475,220,435,466,407,530,501,462,451,450,453,426,439,477,457,646,449,442,401,318,363,318,406,392,194,425,431,413,431,417,285,423,432,212,206,421,191,657,432,424,435,435,304,387,275,432,399,575,398,387,365,298,159,298,471,819,206,432,380,418,375,592,287,287",
    "Barlow Condensed|600|n": "200,269,306,606,434,772,581,152,279,279,361,439,199,325,211,386,450,274,425,426,459,428,429,392,434,423,252,218,439,439,439,413,759,456,462,457,472,435,415,462,477,224,443,477,415,538,507,467,457,455,461,434,452,478,471,665,460,456,406,330,386,330,413,405,206,434,437,422,437,426,291,431,439,215,211,433,199,665,439,432,441,441,313,398,282,438,415,592,417,403,368,319,171,319,480,807,215,435,389,426,377,593,316,316",
    "Cardo|400|i": "281,309,398,670,512,852,756,221,333,330,391,567,185,452,174,497,512,512,512,512,512,512,512,512,512,512,298,290,480,566,479,423,916,761,638,748,791,664,660,793,794,326,331,760,628,919,838,797,593,799,736,552,695,790,753,1056,753,725,722,394,341,383,433,495,342,448,437,332,480,385,300,446,479,272,281,495,273,758,486,465,470,438,327,340,283,514,438,691,538,485,558,390,284,418,438,838,317,664,512,385,590,1002,382,395",
    "Cardo|400|n": "269,239,407,580,512,854,743,227,317,317,362,512,254,446,254,324,512,512,512,512,512,512,512,512,512,512,254,254,512,512,512,380,972,711,680,765,813,617,570,792,836,341,338,744,605,942,853,864,591,863,693,501,733,816,735,1104,787,746,713,361,325,361,512,495,342,432,537,456,532,454,305,561,549,281,282,535,254,846,568,541,532,535,365,334,316,549,506,802,497,528,447,517,210,519,512,838,254,617,512,454,550,860,392,392",
    "Crimson Pro|300|n": "186,252,378,513,460,728,679,214,344,344,413,527,214,359,214,344,555,321,468,472,503,467,498,455,526,498,214,214,527,527,527,343,867,562,537,585,660,537,486,631,649,294,294,558,489,820,653,665,488,665,539,460,530,640,565,910,563,518,517,311,344,311,527,374,586,458,506,405,521,433,288,478,527,254,239,459,255,792,527,489,517,506,343,390,323,520,455,719,461,455,414,357,269,357,527,791,226,537,527,433,488,977,390,390",
    "Crimson Pro|400|i": "188,259,405,515,468,745,693,227,351,351,428,527,227,364,227,355,565,332,477,475,511,472,508,461,538,508,227,227,527,527,527,349,889,568,547,590,666,543,494,633,656,303,303,574,499,830,658,670,502,670,554,468,544,648,571,919,568,528,521,316,355,315,527,393,586,471,444,352,471,379,258,445,482,271,250,437,244,732,506,427,476,450,349,309,295,500,418,639,430,418,381,359,267,359,527,792,238,543,527,379,488,977,415,415",
    "Crimson Pro|400|n": "188,260,409,515,468,738,696,229,352,352,430,527,229,364,229,357,565,332,477,475,511,472,508,461,538,508,229,229,527,527,527,350,884,568,547,590,666,543,494,633,656,303,303,574,499,830,658,670,502,670,554,468,544,648,571,919,568,528,521,317,357,316,527,395,586,463,514,415,526,439,296,483,537,262,247,478,263,804,537,496,524,512,355,393,331,530,461,735,470,461,424,360,268,360,527,791,240,543,527,439,488,977,418,418",
    "DM Mono|300|n": "600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600",
    "DM Mono|400|n": "600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600,600",
    "Inconsolata|400|n": "500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500,500",
    "Merriweather|300|n": "237,283,478,707,656,1018,757,292,423,423,634,669,241,583,241,381,635,446,599,572,603,585,598,551,579,598,241,241,669,669,669,476,997,704,651,649,746,623,609,721,791,356,356,701,613,973,763,716,628,716,683,588,681,738,651,984,712,640,643,426,431,426,665,500,403,521,587,502,593,509,365,593,660,312,312,625,300,985,653,575,598,579,441,473,383,622,558,833,579,575,540,501,422,501,576,1040,79,623,669,509,798,1129,476,476",
    "Merriweather|400|i": "220,242,511,664,604,922,756,317,421,420,610,669,210,548,222,403,628,436,569,510,590,554,580,536,565,583,223,222,613,669,612,440,964,661,639,639,701,616,579,678,750,336,332,674,584,935,736,702,606,702,657,533,641,687,608,924,644,586,600,424,469,423,653,500,393,573,562,460,585,510,342,557,612,295,295,546,298,923,606,568,570,561,405,418,346,588,530,817,521,547,511,472,417,472,608,1049,153,616,669,510,783,1087,467,467",
    "Noto Sans Devanagari|400|n": "260,383,502,653,572,828,732,326,354,354,607,551,268,340,268,429,551,551,551,551,551,551,551,551,551,551,294,294,551,551,551,518,899,639,650,632,730,556,519,728,741,339,273,619,524,907,760,781,605,781,622,549,556,731,600,930,586,566,572,356,429,356,551,411,281,561,615,480,615,564,344,615,618,258,258,534,258,935,618,605,615,615,413,479,361,618,508,786,529,510,470,391,540,376,551,832,268,556,551,564,500,1000,500,500",
    "Noto Sans Devanagari|500|n": "260,391,516,657,573,852,744,330,364,364,608,557,275,348,274,443,556,556,556,556,556,556,556,556,556,556,304,304,557,557,557,527,899,655,654,635,731,555,523,730,745,357,287,631,534,918,773,784,610,784,632,554,562,736,617,950,611,584,579,365,443,365,557,411,306,572,620,491,620,574,356,620,627,270,270,556,270,947,627,611,620,620,423,486,379,627,527,808,547,528,477,403,540,391,557,831,272,555,557,574,500,1000,519,519",
    "Noto Sans Devanagari|600|n": "260,400,532,662,574,878,757,334,376,376,609,564,284,358,280,459,561,561,561,561,561,561,561,561,561,561,315,315,564,564,564,537,898,672,659,638,732,553,527,733,751,377,303,645,546,930,788,787,615,787,643,560,569,741,636,971,638,603,587,375,459,375,564,411,333,585,626,502,626,585,370,626,638,283,283,582,283,960,638,617,626,626,434,493,399,638,547,833,567,548,484,417,540,408,564,829,276,553,564,585,500,1000,539,539",
    "Old Standard TT|400|i": "280,280,394,684,580,860,740,240,370,370,580,940,280,370,280,440,580,580,580,580,580,580,580,580,580,580,280,280,940,940,940,436,820,728,690,670,750,700,680,740,800,400,540,756,680,894,790,710,654,710,720,620,690,784,752,1078,840,720,680,380,440,380,580,520,350,536,480,424,530,410,320,480,512,334,326,490,290,806,572,462,540,480,430,420,320,572,472,716,564,512,440,420,284,420,660,820,280,700,940,410,620,1000,440,440",
    "Old Standard TT|400|n": "280,280,394,684,580,860,786,240,370,370,502,940,280,370,280,450,580,580,580,580,580,580,580,580,580,580,280,280,940,940,940,470,820,764,690,670,780,690,676,720,788,394,540,756,670,838,770,700,680,700,716,620,714,780,772,1068,750,728,652,380,450,380,580,520,369,494,512,436,522,460,330,540,544,270,320,520,270,794,540,496,518,502,410,434,350,534,530,776,520,530,440,420,284,420,660,820,280,690,940,460,620,1000,466,466",
    "Source Sans 3|400|n": "200,289,426,497,497,824,609,249,303,303,418,497,249,311,249,350,497,497,497,497,497,497,497,497,497,497,249,249,497,497,497,425,847,543,588,571,615,527,494,617,652,263,479,579,486,727,647,664,566,664,569,534,536,645,515,786,513,476,539,303,350,303,497,500,542,504,553,456,555,496,292,504,544,246,247,495,255,829,547,542,555,555,347,419,338,544,467,719,446,467,425,303,241,303,497,744,249,527,497,496,480,800,426,426",
    "Source Sans 3|600|n": "200,315,482,513,513,841,639,275,324,324,438,513,275,322,275,344,513,513,513,513,513,513,513,513,513,513,275,275,513,513,513,444,875,558,597,576,625,538,510,628,663,282,494,597,502,745,657,674,582,674,592,545,546,655,536,800,541,501,540,324,344,324,513,500,549,516,563,462,564,507,317,520,558,262,263,522,271,843,560,549,564,564,373,431,361,556,495,748,481,495,443,324,255,324,513,747,275,538,513,507,480,800,482,482",
    "Syne|400|n": "210,264,315,690,452,781,585,178,305,305,430,460,198,450,234,417,588,322,453,455,537,534,503,451,490,493,274,238,532,470,532,526,880,620,616,690,688,601,565,721,720,280,537,631,570,880,720,740,606,740,642,541,550,695,600,1036,616,590,650,343,417,347,587,790,411,569,584,546,584,535,347,538,566,224,224,518,230,890,554,562,569,584,330,441,354,554,494,771,510,505,498,419,270,419,264,735,234,601,404,535,560,800,348,348",
    "Syne|500|n": "220,277,345,757,485,832,645,194,315,315,452,491,208,464,245,437,634,343,506,512,591,580,560,510,547,556,282,249,532,506,534,557,939,672,666,750,747,653,619,780,774,294,582,687,606,947,776,797,661,797,699,588,603,752,654,1117,666,636,703,363,437,366,587,808,441,616,633,589,634,579,377,579,608,238,238,558,243,963,597,606,617,634,352,479,379,597,535,838,555,546,536,439,286,439,278,821,245,653,434,579,574,814,373,373",
    "Syne|600|n": "230,290,377,828,519,886,707,211,325,325,476,523,219,478,257,457,683,365,561,572,647,629,620,572,607,622,290,260,532,543,536,589,1002,727,719,813,808,707,676,843,830,308,629,746,644,1018,834,856,718,856,758,638,658,812,710,1203,719,685,758,384,457,387,587,827,472,666,685,634,686,625,409,622,652,252,252,601,256,1039,642,652,667,686,375,519,404,642,578,908,603,590,576,459,303,459,294,911,257,707,465,625,588,828,399,399",
    "Syne|700|n": "241,305,414,909,559,948,779,230,336,336,503,560,231,494,271,481,738,390,624,641,711,685,689,643,675,697,299,273,532,586,538,626,1073,789,780,885,879,769,741,914,895,324,683,814,687,1099,901,924,784,924,826,694,722,881,775,1300,780,740,821,408,481,410,587,849,508,723,744,686,745,678,446,671,702,268,268,649,271,1127,693,704,724,745,401,564,434,693,627,988,657,639,622,483,323,483,311,1014,271,769,500,678,604,844,429,429",
    "Vollkorn|400|i": "180,414,333,592,460,745,709,197,298,295,456,550,190,372,187,288,620,377,485,482,529,464,537,464,511,534,168,192,550,550,550,521,809,687,601,635,735,583,539,693,756,357,306,640,545,883,675,741,566,741,640,460,545,635,655,962,617,582,540,291,292,290,499,550,300,473,442,364,482,365,294,444,497,247,233,463,250,770,518,455,467,458,375,368,322,508,466,694,464,453,398,336,141,342,550,737,196,583,550,365,529,1024,395,396",
    "Vollkorn|400|n": "200,411,343,592,552,863,742,198,291,291,443,550,259,419,236,365,601,388,537,513,597,481,506,485,508,519,236,259,550,550,550,537,997,704,623,653,730,601,561,731,753,354,329,678,560,931,742,731,581,731,684,552,585,675,686,1003,667,630,631,272,380,272,550,550,300,498,547,447,564,474,342,511,596,301,283,545,299,885,597,532,573,546,419,428,351,564,528,774,521,541,501,327,170,327,550,802,236,601,550,474,566,1024,386,386",
    "Vollkorn|500|n": "200,411,354,597,554,863,752,207,301,301,453,550,268,419,250,371,605,392,532,512,600,481,519,483,519,529,250,270,550,550,550,537,998,706,637,650,731,608,570,726,761,362,339,692,573,941,737,736,598,736,689,554,606,678,689,1000,677,631,624,278,384,278,550,550,300,512,563,453,577,485,357,522,613,316,291,563,311,909,616,544,590,562,436,438,358,578,537,778,534,547,504,342,176,342,550,804,250,608,550,485,571,1024,407,407",
    "Vollkorn|600|n": "200,411,365,602,556,863,762,216,311,311,464,550,277,419,265,377,610,396,526,511,603,481,532,481,531,540,265,281,550,550,550,537,998,708,652,647,733,615,579,721,769,371,350,707,586,953,732,741,617,741,695,556,628,682,693,997,687,631,617,285,388,285,550,550,300,527,580,459,592,497,374,535,631,333,300,583,324,936,635,556,609,579,453,449,366,593,546,781,549,553,506,358,183,358,550,806,265,615,550,497,576,1024,429,429"
  },
};
var WIDTH_OF = {};
Object.keys(WIDTHS.faces).forEach(function (k) {
  var w = WIDTHS.faces[k].split(',').map(Number), m = {};
  Array.from(WIDTHS.chars).forEach(function (ch, i) { m[ch] = w[i]; });
  WIDTH_OF[k] = m;
});
var missingFaces = {}, missingChars = {};
E.setMeasure(function (text, font) {
  var key = font.family + '|' + Math.round(font.weight) + '|' + (font.italic ? 'i' : 'n');
  var table = WIDTH_OF[key];
  if (!table) missingFaces[key] = 1;
  var em = 0, n = 0;
  Array.from(text).forEach(function (ch) {
    n++;
    if (table && table[ch] !== undefined) em += table[ch] / 1000;
    else { if (table) missingChars[key + ' ' + ch] = 1; em += 0.6; }
  });
  var sizeMm = font.sizePt * 25.4 / 72;
  return em * sizeMm + (font.letterSpacingEm || 0) * sizeMm * n;
});

/* ---------- 1 the set ---------- */
check('1.1 five Art, Culture & Heritage templates, in order', JSON.stringify(SPECS.map(function (s) { return s.name; })) ===
  JSON.stringify(['Artist Monograph', 'Living Heritage', 'Destination Journeys', 'Exhibition Catalogue', 'Documentary History']));
check('1.2 …listed in the premium templates (premiumTemplates.ts) and in the template library\'s list', TEMPLATES.length === 5 &&
  IDS.every(function (id) { return E.isPremiumTemplateId(id) && E.PREMIUM_TEMPLATE_DETAILS[id]; }));
check('1.3 …ids start tpl_premium_, are unique, and every one is in the Art, Culture & Heritage group',
  IDS.every(function (id) { return /^tpl_premium_[a-z_]+$/.test(id); }) && new Set(ALL.map(function (t) { return t.id; })).size === ALL.length &&
  TEMPLATES.every(function (t) { return t.category === CATEGORY; }), TEMPLATES.map(function (t) { return [t.id, t.category]; }));
var others = ALL.filter(function (t) { return IDS.indexOf(t.id) === -1; });
function sizeOf(t) { return t.dimensions.widthMm + 'x' + t.dimensions.heightMm; }
function pairOf(t) { var ty = t.designSystem.typography; return ty.displayFont + '+' + ty.bodyFont; }
function paletteOf(t) { return t.designSystem.colors.primaryAccent + t.designSystem.colors.paper; }
function gridOf(t) { var d = t.dimensions; return [d.margins.top, d.margins.bottom, d.margins.inner, d.margins.outer, d.columns, d.columnGapMm, d.baselineGridMm].join('/'); }
[['page size', sizeOf], ['Google Fonts pairing', pairOf], ['palette', paletteOf], ['margins, grid and baseline', gridOf]].forEach(function (pair, i) {
  var f = pair[1], mine = TEMPLATES.map(f), theirs = others.map(f);
  check('1.' + (4 + i) + ' each has its own ' + pair[0] + ', unlike every other premium template\'s',
    new Set(mine).size === 5 && mine.every(function (v) { return theirs.indexOf(v) === -1; }), mine);
});
var displayFonts = TEMPLATES.map(function (t) { return t.designSystem.typography.displayFont; });
check('1.8 …and no two of the five share a display face', new Set(displayFonts).size === 5, displayFonts);
var orientations = TEMPLATES.map(function (t) { return t.dimensions.orientation; });
check('1.9 portrait, landscape and square-ish books are all there (at least one landscape)', orientations.indexOf('landscape') !== -1 && orientations.indexOf('portrait') !== -1, orientations);

/* ---------- 2 each template ---------- */
var CATALOG = {};
E.GOOGLE_FONTS_CATALOG.forEach(function (f) { CATALOG[f.family] = f; });
var PHOTO_BY_URL = {};
Object.keys(E.PREMIUM_PHOTOS).forEach(function (k) { PHOTO_BY_URL[E.PREMIUM_PHOTOS[k].url] = E.PREMIUM_PHOTOS[k]; });
var CRAFT = E.PREMIUM_PHOTOS.craft;

TEMPLATES.forEach(function (tpl) {
  var N = tpl.name;
  var spec = SPECS.filter(function (s) { return s.id === tpl.id; })[0];
  var pages = tpl.buildPages();
  var masters = E.premiumMasterPages(tpl.id);
  var d = tpl.dimensions, W = d.widthMm, H = d.heightMm, B = d.bleedMm, ds = tpl.designSystem;
  var holders = pages.map(function (p, i) { return { where: 'page ' + (i + 1) + ' ' + p.label, h: p }; })
    .concat(masters.map(function (m) { return { where: 'master ' + m.name, h: m }; }));

  /* pages and master pages */
  check(N + ': 14–18 pages, an even count (the back cover stands alone)', pages.length >= 14 && pages.length <= 18 && pages.length % 2 === 0, pages.length);
  check(N + ': 3–5 named master pages', masters.length >= 3 && masters.length <= 5 && masters.every(function (m) { return m.name && m.description; }), masters.length);
  check(N + ': builds the same pages every time', JSON.stringify(pages) === JSON.stringify(tpl.buildPages()) && JSON.stringify(masters) === JSON.stringify(E.premiumMasterPages(tpl.id)));
  var roles = pages.map(function (p) { return p.role; });
  check(N + ': front cover first, back cover last, title page, copyright, contents, chapter openers, a full-bleed photograph and a quote page',
    roles[0] === 'front_cover' && roles[roles.length - 1] === 'back_cover' &&
    ['title_page', 'copyright', 'table_of_contents', 'chapter_opener', 'full_bleed_image', 'quote_page'].every(function (r) { return roles.indexOf(r) !== -1; }), roles);
  check(N + ': at least nine kinds of page', new Set(roles).size >= 9, Array.from(new Set(roles)));
  var distinct = new Set(pages.map(layoutSignature)).size;
  check(N + ': at least nine different layouts (the rest are pages made from its master pages)', distinct >= 9, distinct + ' of ' + pages.length);
  var used = new Set(pages.map(function (p) { return p.masterPageId; }).filter(Boolean));
  check(N + ': every master page is used by a page', masters.every(function (m) { return used.has(m.id); }), masters.map(function (m) { return m.name + (used.has(m.id) ? '' : ' (unused)'); }));
  var links = [];
  pages.forEach(function (p, i) {
    if (!p.masterPageId) return;
    var m = masters.filter(function (x) { return x.id === p.masterPageId; })[0];
    if (!m) { links.push('page ' + (i + 1) + ' has no master'); return; }
    if (p.backgroundColor !== m.backgroundColor) links.push('page ' + (i + 1) + ' background');
    m.elements.forEach(function (me) { if (!p.elements.some(function (e) { return e.masterElementId === me.id; })) links.push('page ' + (i + 1) + ' lacks ' + me.name); });
  });
  check(N + ': a page made from a master page has every frame of it, linked', links.length === 0, links);
  var chapterIds = spec.chapters.map(function (c) { return c.id; });
  check(N + ': every page belongs to one of its chapters, and every chapter has pages',
    pages.every(function (p) { return chapterIds.indexOf(p.chapterId) !== -1; }) && chapterIds.every(function (id) { return pages.some(function (p) { return p.chapterId === id; }); }));

  /* frames */
  var outside = [], unsafe = [], fonts = [], italics = [], colours = [], noRole = [], dark = [], ids = {}, dup = [];
  var palette = ds.colors.palette.concat([ds.colors.paper, ds.colors.surface, ds.colors.ink, ds.colors.mutedInk, ds.colors.primaryAccent, ds.colors.secondaryAccent, '#FFFFFF', '#000000'])
    .map(function (c) { return c.toLowerCase(); });
  var rolesSeen = {};
  holders.forEach(function (hd) {
    hd.h.elements.forEach(function (el) {
      var tag = hd.where + ': ' + el.name;
      if (ids[el.id]) dup.push(el.id); ids[el.id] = 1;
      if (el.xMm < -B - 0.01 || el.yMm < -B - 0.01 || el.xMm + el.widthMm > W + B + 0.01 || el.yMm + el.heightMm > H + B + 0.01 || el.widthMm <= 0 || el.heightMm <= 0) outside.push(tag);
      if (!el.textStyle) return;
      if (el.xMm < d.safeAreaMm || el.yMm < d.safeAreaMm || el.xMm + el.widthMm > W - d.safeAreaMm || el.yMm + el.heightMm > H - d.safeAreaMm) unsafe.push(tag);
      var ts = el.textStyle, f = CATALOG[ts.fontFamily];
      if (!f || f.weights.indexOf(ts.fontWeight) === -1 || (ts.fontStyle === 'italic' && !f.hasItalic) || ts.fontSizePt < 7) fonts.push(tag + ' ' + ts.fontFamily + ' ' + ts.fontWeight + ' ' + ts.fontStyle + ' ' + ts.fontSizePt);
      /* the editor's loader (fontEngine.loadGoogleFont) asks Google for italics at 400 and 600 only */
      if (ts.fontStyle === 'italic' && ts.fontWeight !== 400 && ts.fontWeight !== 600) italics.push(tag);
      if (palette.indexOf(String(ts.color).toLowerCase()) === -1) colours.push(tag + ' ' + ts.color);
      if (isText(el)) { if (!el.textRole) noRole.push(tag); else rolesSeen[el.textRole] = 1; }
      if (el.type === 'pageNumber' && (el.textRole !== 'folio' || el.text !== '{{page}}')) noRole.push(tag + ' (page number)');
      if (el.type === 'header' && el.textRole !== 'running_head') noRole.push(tag + ' (running head)');
      var bg = behind(hd.h, el);
      if (!bg.photo) {
        var large = ts.fontSizePt >= 18 || (ts.fontSizePt >= 14 && ts.fontWeight >= 600);
        var r = contrast(ts.color, bg.color);
        if (r < (large ? 3 : 4.5)) dark.push(tag + ' ' + ts.color + ' on ' + bg.color + ' = ' + r.toFixed(2));
      } else dark.push(tag + ' is set on a photograph');
    });
  });
  check(N + ': every frame inside the page and its bleed', outside.length === 0, outside);
  check(N + ': text inside the safe area', unsafe.length === 0, unsafe);
  check(N + ': frame ids unique across pages and master pages', dup.length === 0, dup);
  check(N + ': fonts from the editor\'s Google Fonts catalogue, at weights and styles they have, 7 pt or more', fonts.length === 0, fonts);
  check(N + ': italics only at 400 or 600, the weights the editor loads in italic', italics.length === 0, italics);
  check(N + ': every text colour is in the design system\'s palette', colours.length === 0, colours);
  check(N + ': every text frame has its role; page numbers are folios and running heads running heads', noRole.length === 0, noRole);
  check(N + ': display, heading, subheading, body, caption, quote, folio and running head roles all used',
    ['display', 'heading', 'subheading', 'body', 'caption', 'quote', 'folio', 'running_head'].every(function (r) { return rolesSeen[r]; }), Object.keys(rolesSeen));
  check(N + ': all text readable on what is behind it (4.5:1, or 3:1 for large type) and never set on a photograph', dark.length === 0, dark);
  var spots = new Set();
  pages.forEach(function (p) { p.elements.forEach(function (el) { if (el.type === 'pageNumber') spots.add([el.xMm, el.yMm, el.widthMm, el.heightMm].join(',')); }); });
  check(N + ': page numbers in one place throughout', spots.size === 1, Array.from(spots));

  /* text fits, measured with the real fonts */
  var over = [], measured = 0;
  holders.forEach(function (hd) {
    hd.h.elements.forEach(function (el) {
      if (!el.textStyle || !isText(el)) return;
      measured++;
      var r = E.measureTextOverflow(el);
      if (r.isOverflowing) over.push(hd.where + ': ' + el.name + ' (+' + r.overflowWords + ')');
    });
  });
  check(N + ': no text overflows its frame (' + measured + ' frames, real font widths)', measured > 0 && over.length === 0, over);

  /* photos and empty frames */
  var badPhoto = [], badEmpty = [], craft = [], people = [];
  holders.forEach(function (hd) {
    hd.h.elements.forEach(function (el) {
      if (el.type !== 'image') return;
      var tag = hd.where + ': ' + el.name, im = el.image;
      if (im.src) {
        var p = PHOTO_BY_URL[im.src];
        if (!p || im.naturalWidth !== p.widthPx || im.naturalHeight !== p.heightPx || im.assetId !== p.assetId || !im.alt || im.fit !== 'cover') badPhoto.push(tag);
        if (/artwork|object|document|portrait|maker|step|map|plate \d/i.test(el.name)) people.push(tag + ' (a sample photo in a frame for something the book is about)');
        if (im.src === CRAFT.url) {
          /* cover-fit at the focal point, then the zoom about the centre: the share of the photo's width on show */
          var s = Math.max(el.widthMm / CRAFT.widthPx, el.heightMm / CRAFT.heightPx), shown = el.widthMm / (CRAFT.widthPx * s) / (im.zoom || 1);
          var full = el.widthMm / (CRAFT.widthPx * s), left = (1 - full) * (im.focalX / 100) + full * (1 - 1 / (im.zoom || 1)) / 2;
          if (left + shown > 0.6) craft.push(tag + ' shows the photo to ' + Math.round((left + shown) * 100) + '% of its width');
          if (/portrait|maker|person|artist|leader/i.test(el.name + ' ' + im.alt)) craft.push(tag + ' presents the craft photo as a person');
        }
      } else {
        var tint = hd.h.elements.filter(function (s) { return s.type === 'shape' && s.zIndex < el.zIndex && s.xMm === el.xMm && s.yMm === el.yMm && s.widthMm === el.widthMm && s.heightMm === el.heightMm; })[0];
        if (!/^[A-Z][a-z]+( plan)? — drop a (photo|plan or section) here$/.test(el.name) || !tint || !tint.shape.fill || tint.shape.fill === 'transparent' || !im.alt) badEmpty.push(tag);
      }
    });
  });
  check(N + ': every photo is a sample photo at its true pixel size, with alt text', badPhoto.length === 0, badPhoto);
  check(N + ': artworks, objects, documents, maps and people are empty frames saying what goes in them, on a quiet tint', badEmpty.length === 0, badEmpty);
  check(N + ': no sample photo stands in for an artwork, object, document, map or person', people.length === 0, people);
  check(N + ': the craft photo, where used, is cropped to the workshop: the craftsman (its right third) is never shown', craft.length === 0, craft);

  /* charts */
  var charts = [];
  holders.forEach(function (hd) { hd.h.elements.forEach(function (el) { if (el.type === 'infographic') charts.push(el.infographic); }); });
  check(N + ': every chart says its figures are samples, and they are round', charts.every(function (c) {
    return c.sourceNote === 'Sample figures — replace with your own data before printing.' && c.items.every(function (it) { return it.value % 5 === 0; }) && CATALOG[c.fontFamily];
  }));

  /* words */
  var words = strings([tpl.name, tpl.description, tpl.tags, pages, masters, E.PREMIUM_TEMPLATE_DETAILS[tpl.id]], []).join('\n');
  check(N + ': no bare "ET", no ETB2B or Economic Times branding', !/\bET\b/.test(words) && !/ETB2B|Economic Times/i.test(words), (words.match(/.{0,30}\bET\b.{0,30}/) || [])[0]);
  check(N + ': template text reads as template text', /Organisation name|Photographer name/.test(words) && /Replace (this|with|these)/.test(words));
  var toc = pages.filter(function (p) { return p.role === 'table_of_contents'; })[0];
  var numbers = [];
  toc.elements.forEach(function (el) {
    if (/page number|page$/i.test(el.name) && el.type === 'text') (el.text.match(/\d+/g) || []).forEach(function (n) { numbers.push(Number(n)); });
  });
  check(N + ': the contents\' page numbers rise and point at real inside pages', numbers.length >= 4 &&
    numbers.every(function (n, i) { return n > 1 && n < pages.length && (i === 0 || n > numbers[i - 1]); }), numbers);
  check(N + ': a tagline, a signature, tags and a showcase of the cover and two spreads',
    spec.tagline && spec.signature && spec.tags.length >= 4 && spec.showcase.length === 3 && spec.showcase[0][0] === 0 &&
    spec.showcase.slice(1).every(function (g) { return g.length === 2 && g[0] % 2 === 1 && g[1] === g[0] + 1 && g[1] < pages.length; }));

  /* a book made from it */
  var made = E.applyPremiumTemplate(E.createProjectFromBookTemplate(tpl.id), tpl.id);
  var madeObj = E.applyPremiumTemplate(E.createProjectFromBookTemplateObject(tpl), tpl.id);
  [['by id', made], ['from the template object', madeObj]].forEach(function (pair) {
    var b = pair[1];
    var assetUrls = b.imageAssets.map(function (a) { return a.url; }), usedSrcs = [];
    b.pages.concat(b.masterPages).forEach(function (p) { p.elements.forEach(function (e) { if (e.type === 'image' && e.image.src) usedSrcs.push(e.image.src); }); });
    check(N + ': a book made from it (' + pair[0] + ') is in its group, with its pages, size, master pages, chapters and photos',
      b.category === CATEGORY && b.pages.length === pages.length && b.dimensions.widthMm === W && JSON.stringify(b.masterPages) === JSON.stringify(masters) &&
      JSON.stringify(b.chapters.map(function (c) { return c.id; })) === JSON.stringify(chapterIds) &&
      usedSrcs.every(function (s) { return assetUrls.indexOf(s) !== -1; }) && JSON.stringify(JSON.parse(JSON.stringify(b))) === JSON.stringify(b));
  });
  masters.forEach(function (m, k) {
    var after = Object.assign({}, made, { pages: made.pages.concat([Object.assign(pageFromMaster(m, k), { orderIndex: made.pages.length })]) });
    var why = rules.designChanges(made, after);
    check(N + ': a Content editor may add a page from master "' + m.name + '"', why.length === 0, why);
  });
  var copyWhy = [];
  made.pages.forEach(function (p, i) {
    var copy = clone(p);
    copy.id = 'pg_copy_' + i; copy.orderIndex = made.pages.length;
    copy.elements.forEach(function (e, j) { e.id = 'el_copy_' + i + '_' + j; if (e.type === 'text') e.text = ''; if (e.type === 'image') e.image.src = ''; });
    var w = rules.designChanges(made, Object.assign({}, made, { pages: made.pages.concat([copy]) }));
    if (w.length) copyWhy.push('page ' + (i + 1) + ': ' + w[0]);
  });
  check(N + ': …or a copy of any of its pages', copyWhy.length === 0, copyWhy);
});
check('2.x every face the templates set text in is in the width table, with every character they use',
  Object.keys(missingFaces).length === 0 && Object.keys(missingChars).length === 0, Object.keys(missingFaces).concat(Object.keys(missingChars)));

/* ---------- 3 each template's one move ---------- */
function T_(id) { return TEMPLATES.filter(function (t) { return t.id === id; })[0]; }
function named(holder, re) { return holder.elements.filter(function (e) { return re.test(e.name); }); }

/* 3.1 Artist Monograph: the rail at 64 mm, bleed to bleed, on every page but the full-bleed photograph; every work hangs
   from it (or from the second row's line in the six-work grid) with its plate number sitting just above */
(function () {
  var t = T_('tpl_premium_artist_monograph'), pages = t.buildPages(), masters = E.premiumMasterPages(t.id), W = t.dimensions.widthMm;
  var noRail = [], loose = [], noNumber = [];
  pages.concat(masters).forEach(function (p, i) {
    var label = p.label || p.name;
    var rail = named(p, /^Hanging line$/)[0];
    if (p.role === 'full_bleed_image') return;
    if (!rail || rail.yMm !== 63.5 || rail.xMm !== -3 || rail.widthMm !== W + 6) noRail.push(label);
    named(p, /^Artwork — /).forEach(function (a) {
      if (a.yMm !== 64 && a.yMm !== 172) loose.push(label + ': ' + a.name + ' at ' + a.yMm);
      var no = p.elements.filter(function (e) { return e.name === 'Plate number' && Math.abs(e.xMm - a.xMm) < 0.01 && Math.abs(e.yMm + e.heightMm + 1.5 - a.yMm) < 0.01; })[0];
      if (!no && p.role !== 'chapter_opener') noNumber.push(label + ': ' + a.image.alt);   // an opener's detail carries its plate in its caption
    });
  });
  check('3.1 Artist Monograph: the hanging line runs bleed to bleed 64 mm down every page but the full-bleed photograph', noRail.length === 0, noRail);
  check('3.2 …every work hangs from it (the six-work grid\'s second row from its own line)', loose.length === 0, loose);
  check('3.3 …each plate with its number sitting on the line above it', noNumber.length === 0, noNumber);
  var plates = pages.filter(function (p) { return named(p, /^Artwork — /).length; });
  var shapes = new Set();
  plates.forEach(function (p) { named(p, /^Artwork — /).forEach(function (a) { shapes.add(round(a.widthMm / a.heightMm)); }); });
  check('3.4 …works of different proportions share the line (portrait, landscape and square-ish frames)', shapes.size >= 4, Array.from(shapes));
})();

/* 3.2 Living Heritage: the cover is a colour card of six dyes; each chapter opener carries the card with its own dye
   raised, and that dye marks the chapter's running heads */
(function () {
  var t = T_('tpl_premium_living_heritage'), pages = t.buildPages();
  var cover = pages[0], coverChips = named(cover, / chip$/);
  check('3.5 Living Heritage: the cover is a colour card of six dye chips, each named', coverChips.length === 6 && named(cover, / chip name$/).length === 6 &&
    new Set(coverChips.map(function (c) { return c.shape.fill; })).size === 6);
  var bad = [];
  pages.forEach(function (p, i) {
    if (p.role !== 'chapter_opener') return;
    var chips = named(p, / chip$/);
    var tall = chips.filter(function (c) { return c.heightMm > Math.min.apply(null, chips.map(function (x) { return x.heightMm; })); });
    if (chips.length !== 6 || tall.length !== 1 || JSON.stringify(chips.map(function (c) { return c.shape.fill; }).sort()) !== JSON.stringify(coverChips.map(function (c) { return c.shape.fill; }).sort())) { bad.push('page ' + (i + 1) + ' card'); return; }
    var dye = tall[0].shape.fill;
    pages.forEach(function (q, j) {
      if (q.chapterId !== p.chapterId || q === p) return;
      var mark = named(q, /^Running head colour$/)[0];
      if (mark && mark.shape.fill !== dye) bad.push('page ' + (j + 1) + ' running head is ' + mark.shape.fill + ', its chapter\'s dye ' + dye);
    });
  });
  var openers = pages.filter(function (p) { return p.role === 'chapter_opener'; }).length;
  check('3.6 …every chapter opens on the card with its own dye raised, and that dye marks its running heads', openers >= 3 && bad.length === 0, bad);
})();

/* 3.3 Destination Journeys: one vermilion route line 140 mm down, bleed to bleed, on every route page; stations sit on it;
   the itinerary days face each other so the line runs on across the spread */
(function () {
  var t = T_('tpl_premium_destination_journeys'), pages = t.buildPages(), W = t.dimensions.widthMm;
  var routePages = pages.filter(function (p) { return named(p, /^Route line$/).length; });
  var bad = [];
  routePages.forEach(function (p) {
    var r = named(p, /^Route line$/)[0];
    if (r.yMm !== 139.5 || r.xMm !== -3 || r.widthMm !== W + 6 || r.shape.stroke !== '#E2701A') bad.push(p.label + ' line');
    named(p, /^Station$/).forEach(function (s) { if (s.yMm + s.heightMm / 2 !== 140) bad.push(p.label + ' station off the line'); });
    if (!named(p, /^Station$/).length) bad.push(p.label + ' has no station');
  });
  var kinds = routePages.map(function (p) { return p.role; });
  check('3.7 Destination Journeys: the route line runs bleed to bleed on the cover, title, contents, every opener and every day, with its stations on it',
    bad.length === 0 && ['front_cover', 'title_page', 'table_of_contents', 'chapter_opener', 'timeline', 'quote_page', 'back_cover'].every(function (r) { return kinds.indexOf(r) !== -1; }) &&
    pages.filter(function (p) { return p.role === 'chapter_opener' || p.role === 'timeline'; }).every(function (p) { return routePages.indexOf(p) !== -1; }), bad.concat(kinds));
  var days = pages.map(function (p, i) { return p.role === 'timeline' ? i : -1; }).filter(function (i) { return i !== -1; });
  check('3.8 …each day\'s four stops are stations on it, and two days face each other across a spread',
    days.every(function (i) { return named(pages[i], /^Station$/).length === 4; }) && days.some(function (i) { return i % 2 === 1 && days.indexOf(i + 1) !== -1; }), days);
})();

/* 3.4 Exhibition Catalogue: every object stands on an oxblood plinth that rises from the foot of the page, its number on
   the plinth; nothing else is set on a plinth */
(function () {
  var t = T_('tpl_premium_exhibition_catalogue'), pages = t.buildPages(), masters = E.premiumMasterPages(t.id), H = t.dimensions.heightMm;
  var bad = [], objects = 0;
  pages.concat(masters).forEach(function (p) {
    var label = p.label || p.name;
    var plinths = named(p, /^Plinth$/);
    named(p, /^Object — /).forEach(function (o) {
      objects++;
      var under = plinths.filter(function (pl) { return Math.abs(pl.yMm - (o.yMm + o.heightMm)) < 0.01 && pl.xMm <= o.xMm && pl.xMm + pl.widthMm >= o.xMm + o.widthMm; })[0];
      if (!under) { bad.push(label + ': an object not standing on a plinth'); return; }
      if (Math.abs(under.yMm + under.heightMm - (H + 3)) > 0.01) bad.push(label + ': a plinth that stops short of the foot');
      var no = p.elements.filter(function (e) { return e.name === 'Catalogue number' && contains(under, e.xMm, e.yMm) && contains(under, e.xMm + e.widthMm, e.yMm + e.heightMm); })[0];
      if (!no) bad.push(label + ': a plinth without its number');
    });
    p.elements.forEach(function (e) {
      if (!e.textStyle || /^Catalogue (number|label)$/.test(e.name)) return;
      plinths.forEach(function (pl) { if (e.zIndex > pl.zIndex && contains(pl, e.xMm + e.widthMm / 2, e.yMm + e.heightMm / 2)) bad.push(label + ': ' + e.name + ' set on a plinth'); });
    });
  });
  check('3.9 Exhibition Catalogue: every object stands on a plinth rising from the foot of the page, its number cut into it, nothing else on it', objects >= 7 && bad.length === 0, bad);
  var rows = pages.filter(function (p) { return named(p, /^Record rule$/).length === 6; });
  check('3.10 …each catalogue entry has its ruled record: date, medium, dimensions, lender and inventory number', rows.length >= 3 &&
    rows.every(function (p) { return ['Date', 'Medium', 'Dimensions', 'Lender', 'Inventory'].every(function (n) { return named(p, new RegExp('^' + n + '$')).length === 1; }); }));
})();

/* 3.5 Documentary History: every document, and every archive photograph not printed full bleed, carries the colour and
   scale strip directly beneath it */
(function () {
  var t = T_('tpl_premium_documentary_history'), pages = t.buildPages(), masters = E.premiumMasterPages(t.id);
  var bad = [], docs = 0;
  pages.concat(masters).forEach(function (p) {
    var label = p.label || p.name;
    var strips = named(p, /^Colour reference patch 1$/);
    p.elements.forEach(function (e) {
      var isDoc = /^Document — /.test(e.name), isArchive = e.type === 'image' && e.image.src && e.image.grayscale && p.role !== 'full_bleed_image';
      if (!isDoc && !isArchive) return;
      if (isDoc) docs++;
      var bottom = Math.min(e.yMm + e.heightMm, t.dimensions.heightMm);
      var s = strips.filter(function (x) { return x.yMm >= bottom + 0.5 && x.yMm <= bottom + 6 && x.xMm >= Math.max(e.xMm, 0) - 0.01 && x.xMm < Math.max(e.xMm, 0) + 20; })[0];
      if (!s) bad.push(label + ': ' + e.name + ' has no strip beneath it');
      else if (isDoc && Math.abs(s.widthMm * 10 - e.widthMm) > 0.05) bad.push(label + ': ' + e.name + ' strip is not its width');
    });
  });
  check('3.11 Documentary History: every document and archive photograph carries the colour and scale strip beneath it (documents: their full width)', docs >= 5 && bad.length === 0, bad);
  var bar = pages.concat(masters).every(function (p) { return named(p, /^Scale bar$/).every(function (b) { return b.widthMm === 50; }); });
  check('3.12 …the scale bar is five centimetres on the printed page', bar);
})();

process.stdout.write('books-templates-heritage: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
