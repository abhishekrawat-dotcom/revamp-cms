/* Books (BOOKSTUDIO): the editor's AI steps, through the one door to a text model (lib/llm.js: Claude first, Gemini
   as its fallback). The owner's AI Studio export called a model named gemini-4-hydrogen straight from an open
   Express server; these are the same seven steps, with the same request and answer shapes the editor reads, behind
   EventSphere's sign-in (lib/api-books.js checks the caller before any of these runs). Phase 3 adds an eighth,
   edit-text: one text frame's words shortened, corrected, made clearer or changed as the person asks ("Edit with AI"
   in the Properties panel), returned as a suggestion the person applies or discards. Phase 6 adds suggest-layouts (a
   Designer's): up to 3 other arrangements of the same frames on one page, positions and sizes only, which the editor
   checks (engines/layoutSuggest.ts) and applies only on the Designer's yes. auto-flow-data places the person's text BY
   REFERENCE when "Keep my exact words" is on (byReference): numbered blocks in, block ids out, never the words (design
   team QA, 30 Nov 2026); when ETB2B AI may rewrite, it writes the words back as before.

     run(name, body, ctx) -> Promise<{ status, json }>   name: one of NAMES; ctx: { user, bookId, onUsage }
     NAMES, ROUTE (each step's lib/llm.js PROFILES entry), _test: { PROMPTS, SCHEMAS, CLEAN }

   Every answer is checked and cleaned here before it is returned (clean.*): a model's JSON is never passed through
   as it came. A failed call answers the model layer's own { error, code, retryable } with its status. */
'use strict';

var ROUTE = {
  'analyze-template': 'books-analyze',
  'typography-pairing': 'books-typography',
  'editorial-assistant': 'books-assistant',
  'recommend-templates': 'books-recommend',
  'generate-publication-template': 'books-publication',
  'generate-infographic': 'books-infographic',
  'auto-flow-data': 'books-auto-flow',
  'edit-text': 'books-edit-text',
  'suggest-layouts': 'books-suggest-layouts'
};
var NAMES = Object.keys(ROUTE);

/* ---------- small helpers ---------- */
function str(v, max) { return String(v == null ? '' : v).slice(0, max || 2000); }
function num(v, lo, hi, dflt) { var n = Number(v); if (!isFinite(n)) return dflt; return Math.max(lo, Math.min(hi, n)); }
function arr(v, max) { return Array.isArray(v) ? v.slice(0, max || 50) : []; }
var HEX_RE = /^#[0-9a-fA-F]{6}$/;
function hex(v, dflt) { var s = String(v || '').trim(); if (/^#[0-9a-fA-F]{3}$/.test(s)) s = '#' + s.slice(1).split('').map(function (c) { return c + c; }).join(''); return HEX_RE.test(s) ? s.toUpperCase() : dflt; }
function fontName(v, dflt) { var s = str(v, 60).replace(/["'<>;{}]/g, '').trim(); return s || dflt; }
function json(v, max) { var s; try { s = JSON.stringify(v == null ? null : v); } catch (e) { s = 'null'; } return s.length > max ? s.slice(0, max) + '…' : s; }

var INFOGRAPHIC_VARIANTS = ['kpi_grid', 'horizontal_bars', 'vertical_bars', 'donut_ring', 'radial_gauges', 'line_trend', 'stat_highlights',
  'survey_bars', 'horizontal_timeline', 'vertical_timeline', 'milestone_zigzag', 'roadmap_tracks', 'process_steps', 'circular_workflow',
  'linear_pipeline', 'two_col_comparison', 'swot_matrix', 'pros_cons', 'market_quadrant', 'feature_matrix', 'india_map_data',
  'world_map_data', 'regional_bars', 'org_hierarchy', 'concentric_ecosystem', 'business_canvas', 'strategy_pyramid', 'value_chain',
  'tech_stack', 'ai_workflow', 'esg_pillars', 'carbon_breakdown', 'impact_scorecard', 'fact_sheet'];
var CATEGORIES = ['Luxury & Premium Editorial', 'Architecture & Interior Design', 'Corporate & Institutional', 'Art, Culture & Heritage',
  'Reports & Research', 'Consulting & ESG'];
var NO_DATA_NOTE = 'Sample figures — replace with your own data before printing.';
/* what every step that writes copy is told: a book ETB2B prints must not carry invented facts presented as real */
var NO_INVENTED_FACTS = 'Never invent facts, statistics, names, quotes or sources and present them as real. Where the request gives no data, ' +
  'use plainly round sample numbers and say so in sourceNote ("' + NO_DATA_NOTE + '").';

/* ---------- schemas (the model layer's dialect: OBJECT / STRING / NUMBER / BOOLEAN / ARRAY) ---------- */
function O(props, required) { return { type: 'OBJECT', properties: props, required: required || Object.keys(props) }; }
var S = { type: 'STRING' }, N = { type: 'NUMBER' }, B = { type: 'BOOLEAN' };
function A(items) { return { type: 'ARRAY', items: items }; }
var ITEM = O({ label: S, value: N, secondaryValue: N, unit: S, yearOrStep: S, description: S }, ['label', 'value']);
var INFOGRAPHIC = O({ variant: S, title: S, subtitle: S, categoryLabel: S, sourceNote: S, items: A(ITEM) }, ['variant', 'title', 'subtitle', 'items']);

var SCHEMAS = {
  'analyze-template': O({
    summary: S,
    pageSize: O({ widthMm: N, heightMm: N, orientation: S, recommendedPreset: S }),
    colourPalette: O({ paper: S, surface: S, ink: S, mutedInk: S, primaryAccent: S, secondaryAccent: S, swatches: A(S) }),
    typography: O({ displayFont: S, headingFont: S, bodyFont: S, captionFont: S, quoteFont: S, numericalFont: S,
      displaySizePt: N, headingSizePt: N, bodySizePt: N, captionSizePt: N, notes: S }),
    gridSystem: O({ columns: N, columnGapMm: N, baselineMm: N, margins: O({ top: N, bottom: N, inner: N, outer: N }) }),
    pageLayoutCategories: A(S), imagePlacementPatterns: A(S), textHierarchy: A(S), decorativePatterns: A(S), chapterOpeningStyle: S,
    masterPageRecommendations: A(O({ name: S, role: S, description: S }))
  }),
  'typography-pairing': O({ pairings: A(O({ name: S, rationale: S, displayFont: S, headingFont: S, secondaryFont: S, bodyFont: S,
    captionFont: S, quoteFont: S, numericalFont: S })) }),
  'editorial-assistant': O({ summary: S, suggestions: A(O({ id: S, category: S, title: S, rationale: S, actionType: S,
    recommendedFontSizePt: N, recommendedLineHeight: N, recommendedInfographicVariant: S, rewrittenText: S },
    ['id', 'category', 'title', 'rationale', 'actionType'])) }),
  'recommend-templates': O({ bookRecommendations: A(O({ templateId: S, reason: S })), infographicRecommendations: A(O({ templateId: S, reason: S })) }),
  'generate-publication-template': O({
    title: S, subtitle: S, editionLine: S, description: S, category: S, widthMm: N, heightMm: N, columns: N, darkCover: B, paletteName: S,
    palette: O({ paper: S, surface: S, ink: S, mutedInk: S, primaryAccent: S, secondaryAccent: S, border: S }),
    fonts: O({ displayFont: S, headingFont: S, bodyFont: S, captionFont: S, quoteFont: S, numericalFont: S }),
    chapters: A(O({ heading: S, body: S, quote: S }, ['heading', 'body'])),
    infographic: INFOGRAPHIC
  }, ['title', 'subtitle', 'editionLine', 'description', 'category', 'widthMm', 'heightMm', 'columns', 'darkCover', 'palette', 'fonts', 'chapters', 'infographic']),
  'generate-infographic': O({ variant: S, title: S, subtitle: S, categoryLabel: S, sourceNote: S, items: A(ITEM) }),
  'auto-flow-data': O({
    documentTitle: S, documentSubtitle: S, summary: S,
    textUpdates: A(O({ pageId: S, elementId: S, text: S })),
    imageUpdates: A(O({ pageId: S, elementId: S, placeholderTitle: S, suggestedPhotoBrief: S, caption: S }, ['pageId', 'elementId', 'placeholderTitle', 'suggestedPhotoBrief'])),
    infographicUpdates: A(O({ pageId: S, elementId: S, variant: S, title: S, subtitle: S, categoryLabel: S, sourceNote: S, items: A(ITEM) },
      ['pageId', 'elementId', 'variant', 'title', 'subtitle', 'items'])),
    additionalPages: A(O({ label: S, kicker: S, heading: S, body: S, quote: S, imagePlaceholderTitle: S, imagePlaceholderBrief: S,
      isInfographicPage: B, infographic: INFOGRAPHIC }, ['label', 'heading', 'body']))
  }, ['documentTitle', 'summary', 'textUpdates', 'imageUpdates', 'infographicUpdates', 'additionalPages']),
  'edit-text': O({ text: S }),
  'suggest-layouts': O({ suggestions: A(O({ title: S, rationale: S, frames: A(O({ id: S, xMm: N, yMm: N, widthMm: N, heightMm: N })) })) })
};
/* auto-flow-data by reference (see byReference): block ids, never the person's words */
var FLOW_BY_REFERENCE_SCHEMA = O({
  titleBlockId: S, subtitleBlockId: S, summary: S,
  textUpdates: A(O({ pageId: S, elementId: S, blockIds: A(S) })),
  imageUpdates: A(O({ pageId: S, elementId: S, placeholderTitle: S, suggestedPhotoBrief: S, captionBlockId: S }, ['pageId', 'elementId', 'placeholderTitle', 'suggestedPhotoBrief'])),
  infographicUpdates: SCHEMAS['auto-flow-data'].properties.infographicUpdates,
  additionalPages: A(O({ label: S, blockIds: A(S), imagePlaceholderTitle: S, imagePlaceholderBrief: S, isInfographicPage: B, infographic: INFOGRAPHIC }, ['label', 'blockIds']))
}, ['summary', 'textUpdates', 'imageUpdates', 'infographicUpdates', 'additionalPages']);

/* ---------- what each step is asked (request body -> { prompt, opts } or { error }) ---------- */
var REF_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/* up to 16 pictures: a large reference PDF (up to 500 MB, owner 30 Nov 2026) is read in the browser and up to 8 of its
   pages come as pictures (books-app/src/engines/referencePages.ts MAX_REFERENCE_PICTURES) */
var MAX_REF_IMAGES = 16, MAX_REF_PDFS = 3, MAX_REF_BYTES = 24 * 1024 * 1024, MAX_REF_FILES = 24;

/* analyze-template: what the editor measured from each reference PDF itself (design team feedback, 30 Nov 2026, "PDF
   reference fix"; books-app/src/engines/pdfMeasure.ts measurementForAi): the page size from its page boxes (with
   spreads read as two pages), the fonts the text is set in (their names in the PDF and the nearest Google font), and
   the main colours of the drawn pages. Every field is checked here again, and a name from a PDF keeps only plain
   characters, so nothing in a file can speak to ETB2B AI as an instruction. */
var MAX_MEASURED = 3, MEASURED_BOXES = ['TrimBox', 'CropBox', 'MediaBox'], MEASURED_SPREADS = ['single', 'spreads', 'maybe'];
var FONT_KINDS = { serif: 'serif', sans: 'sans serif', mono: 'monospaced', script: 'script' };
function plainName(v, max) { return str(v, 300).replace(/[^A-Za-z0-9 .,&()+\-_']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 80); }
function mm1(v) { return Math.round(Number(v) * 10) / 10; }
function share(v) { var p = num(v, 0, 1, 0) * 100; return p >= 10 ? Math.round(p) + '%' : p >= 1 ? mm1(p) + '%' : 'under 1%'; }
function measuredFacts(list) {
  var blocks = [], any = { page: false, fonts: false, colours: false };
  arr(list, MAX_MEASURED).forEach(function (m) {
    if (!m || typeof m !== 'object') return;
    var lines = [], name = plainName(m.fileName, 120) || 'the PDF', count = Math.round(num(m.pageCount, 0, 100000, 0));
    var read = arr(m.pagesRead, 16).map(function (n) { return Math.round(num(n, 1, 100000, 0)); }).filter(Boolean);
    var p = m.page && typeof m.page === 'object' ? m.page : null;
    if (p && finite(p.widthMm) && finite(p.heightMm) && +p.widthMm >= 20 && +p.heightMm >= 20 && +p.widthMm <= 3000 && +p.heightMm <= 3000) {
      var w = mm1(p.widthMm), h = mm1(p.heightMm), box = MEASURED_BOXES.indexOf(p.box) !== -1 ? p.box : 'CropBox';
      var spreads = MEASURED_SPREADS.indexOf(p.spreads) !== -1 ? p.spreads : 'single';
      var sw = finite(p.spreadWidthMm) ? mm1(num(p.spreadWidthMm, 20, 6000, 0)) : 0;
      var line = '  - Page size: ' + w + ' × ' + h + ' mm, from the PDF\'s ' + box +
        (box === 'TrimBox' ? ' (the finished page).' : ' (the PDF sets no TrimBox, so bleed or printer\'s marks may be included).');
      if (spreads === 'spreads') line += ' Read as spreads: each page is half' + (sw ? ' (the PDF\'s pages are ' + sw + ' × ' + h + ' mm two-page spreads' + (p.mixed ? ', with some single pages' : '') + ')' : '') + '; this is the size of one page.';
      else if (spreads === 'maybe') line += ' The pages are wider than tall: if the pictures show two pages side by side, each is a spread and one page is ' + mm1(w / 2) + ' × ' + h + ' mm; otherwise one page is ' + w + ' × ' + h + ' mm.';
      lines.push(line);
      any.page = true;
    }
    var fonts = arr(m.fonts, 12).map(function (f) {
      f = f || {};
      var family = plainName(f.family, 60), google = fontName(plainName(f.google, 60), '');
      if (!family || !google) return '';
      var names = arr(f.pdfNames, 6).map(function (n) { return plainName(n, 60); }).filter(Boolean);
      var sizes = arr(f.sizesPt, 4).filter(function (n) { return finite(n) && +n >= 3 && +n <= 500; }).map(mm1);
      return '    - "' + family + '"' + (names.length ? ' (in the PDF: ' + names.join(', ') + ')' : '') + ': ' +
        (f.exact === true ? 'the Google font ' + google : 'not a Google font; use ' + google) + '; ' + (FONT_KINDS[f.kind] || 'sans serif') +
        (f.display === true ? ', display' : '') + (sizes.length ? '; set at ' + sizes.join(', ') + ' pt' : '') + '; ' + share(f.share) + ' of the text.';
    }).filter(Boolean);
    if (fonts.length) { lines.push('  - Fonts the text is set in (most text first):'); lines.push.apply(lines, fonts); any.fonts = true; }
    var colours = arr(m.colours, 10).map(function (c) {
      c = c || {};
      var x = hex(c.hex, '');
      return x ? x + ' (' + (['dark', 'light', 'grey', 'colour'].indexOf(c.kind) !== -1 ? c.kind : 'colour') + ', ' + share(c.share) + ')' : '';
    }).filter(Boolean);
    if (colours.length) { lines.push('  - Main colours of the drawn pages, largest first (flat areas; white paper left out; photographs can add colours): ' + colours.join(', ') + '.'); any.colours = true; }
    var notes = arr(m.notes, 6).map(function (n) { return plainName(n, 200); }).filter(Boolean);
    if (notes.length) lines.push('  - Notes: ' + notes.join(' '));
    if (!lines.length) return;
    blocks.push('- From "' + name + '"' + (count ? ' (' + count + ' page' + (count === 1 ? '' : 's') + (read.length ? '; pages ' + read.join(', ') + ' measured' : '') + ')' : '') + ':\n' + lines.join('\n'));
  });
  if (!blocks.length) return '';
  var rules = [];
  if (any.page) rules.push('- pageSize.widthMm and pageSize.heightMm: exactly the measured size of one page (never a whole spread), with the orientation that follows from it.');
  if (any.fonts) rules.push('- typography: use the Google font given for each measured font (the PDF\'s own font names are not Google fonts). Decide which role each plays from its sizes and how much text it sets. Use another Google font only for a role the PDF does not show, and say so in typography.notes.');
  if (any.colours) rules.push('- colourPalette: take the paper, ink and accent colours from the measured colours where they fit, as #RRGGBB.');
  return '\n\nMEASURED FROM THE PDF ITSELF (read from the file by the editor, exact; use these values and do not estimate them from the pictures):\n' +
    blocks.join('\n') + '\nHow to use the measured facts:\n' + rules.join('\n');
}
var MAX_FLOW_CHARS = 150000;
/* auto-flow-data: the book's frames as the editor sends them (engines/autoFlowEngine.ts), sent whole page by whole page
   up to this many characters: a page cut in two would be broken JSON, and the frames after the cut unknown */
var MAX_FLOW_SCHEMA_CHARS = 110000;
function wholePages(pages, max) {
  var out = [], used = 2;
  for (var i = 0; i < pages.length; i++) {
    var one = json(pages[i], max);
    if (used + one.length + 1 > max) break;
    out.push(pages[i]); used += one.length + 1;
  }
  return out;
}
/* edit-text: one frame's words (a long essay frame is well under this), and the answer kept to about as long again */
var MAX_EDIT_CHARS = 20000, MAX_EDIT_ANSWER = 24000, MAX_EDIT_REQUEST = 1000;
var EDIT_TASKS = ['shorten', 'grammar', 'clarify', 'custom'];
function wordCount(t) { t = String(t || '').trim(); return t ? t.split(/\s+/).length : 0; }

/* auto-flow-data BY REFERENCE (design team QA, 30 Nov 2026: a 2,281-word flow timed out after 200 s while ETB2B AI
   wrote every word back). With "Keep my exact words" on, the editor numbers the person's text in blocks (paragraphs,
   headings, subheadings, captions and quotes, engines/autoFlowEngine.ts flowBlocksOf) and sends them; ETB2B AI answers
   only which blocks go where, by id, and the editor puts each block's own words in, exactly. The answer is small and
   fast, a word is never changed, and the words not placed are exactly the blocks not used. Up to MAX_FLOW_CHARS of
   text in up to MAX_FLOW_BLOCKS blocks (one pass of about 12,000 words is about 75,000 characters in 200 blocks). */
var MAX_FLOW_BLOCKS = 3000, FLOW_BLOCK_KINDS = ['heading', 'subheading', 'body', 'caption', 'quote'], FLOW_BLOCK_ID = /^b[1-9]\d{0,5}$/;
var FLOW_TOO_LONG = 'That is more text than one Auto-Flow can place (about ' + Math.round(MAX_FLOW_CHARS / 6000) + ',000 words). Flow it in parts.';
function byReference(b) { return !!b && Array.isArray(b.blocks) && b.preserveExactText !== false; }
/* the blocks as sent, checked: ids b1, b2… each once, a known kind, words that are not empty; never cut (the editor
   holds the same words and puts them in) -> { blocks } or { status, error } */
function flowBlocks(list) {
  if (!Array.isArray(list)) return { blocks: [] };
  if (list.length > MAX_FLOW_BLOCKS) return { status: 413, error: FLOW_TOO_LONG };
  var seen = {}, out = [], chars = 0;
  list.forEach(function (x) {
    x = x || {};
    var id = String(x.id == null ? '' : x.id).trim(), text = typeof x.text === 'string' ? x.text.replace(/\r\n?/g, '\n') : '';
    if (!FLOW_BLOCK_ID.test(id) || seen[id] || !text.trim()) return;
    seen[id] = 1;
    chars += text.length;
    var blk = { id: id, kind: FLOW_BLOCK_KINDS.indexOf(x.kind) !== -1 ? x.kind : 'body', words: wordCount(text), text: text };
    if (x.cont === true) blk.cont = true;
    out.push(blk);
  });
  if (chars > MAX_FLOW_CHARS) return { status: 413, error: FLOW_TOO_LONG };
  return { blocks: out };
}
/* what an Auto-Flow that ran out of time says: plain, and what to do */
var FLOW_TIMEOUT = 'ETB2B AI took too long to place this much text, and nothing in the book was changed. Flow fewer words at a time: ' +
  'paste one or two chapters, apply them, then flow the next part.';
/* the rules both ways of flowing share */
var FLOW_INFOGRAPHIC_RULE = 'INFOGRAPHICS: for every existing infographic frame in "pagesSchema", return an "infographicUpdates" entry with its pageId and elementId, ' +
  'filled with numbers and labels taken from the content. Variant keys: "kpi_grid", "horizontal_bars", "vertical_bars", "donut_ring", "radial_gauges", "line_trend", ' +
  '"stat_highlights", "horizontal_timeline", "vertical_timeline", "process_steps", "two_col_comparison", "swot_matrix", "regional_bars", "strategy_pyramid", ' +
  '"value_chain", "esg_pillars", "impact_scorecard", "fact_sheet". ' + NO_INVENTED_FACTS;
var FLOW_SAMPLE_RULE = 'A frame marked "sample": true holds the template\'s sample words; replace them or leave the frame out. A frame with "hasWords": true ' +
  'already holds someone\'s words: leave it out unless the content clearly belongs there.';

/* the prompt by reference: the frames, then the blocks one per line (JSON, so a block's own line breaks and quotation
   marks are kept and can never end the list) */
function flowByReferencePrompt(b) {
  var fb = flowBlocks(b.blocks);
  if (fb.error) return { status: fb.status, error: fb.error };
  if (!fb.blocks.length) return { status: 400, error: 'Paste or upload your content first.' };
  var extend = b.autoExtendPages !== false;
  var allPages = arr(b.pagesSchema, 400), pages = wholePages(allPages, MAX_FLOW_SCHEMA_CHARS);
  var lines = fb.blocks.map(function (x) {
    var o = { id: x.id, kind: x.kind, words: x.words, text: x.text };
    if (x.cont) o.cont = true;
    return JSON.stringify(o);
  });
  return { schema: FLOW_BY_REFERENCE_SCHEMA, prompt: 'You are a book layout engine that places content into an existing template.\n' +
    'The person has given ALL of their publication content ONCE below, as numbered blocks: paragraphs, headings, subheadings, captions and quotes. ' +
    'Place the blocks into the EXACT existing page frames of their template WITHOUT changing the layout geometry, fonts or visual system.\n\n' +
    'PLACE BY REFERENCE: you never write, copy, shorten or change the person\'s words. You answer with block ids only ("blockIds": ["b3", "b4"]); ' +
    'the editor puts each block\'s exact words into the frame you name.\n\nRULES:\n' +
    '1. KEEP THE ORDER: fill the frames in reading order (page by page as listed, and on a page in the order its frames are listed), and give each frame its blocks in the order of the text. ' +
    'Each block goes to ONE place only: one text frame, one photo\'s caption or one new page. Never use a block twice.\n' +
    '2. KINDS: "heading" blocks go into heading frames (textRole "display", "heading" or "subheading"; a chapter title into the page\'s main heading frame). ' +
    '"subheading" blocks go into a subheading frame, or into a body frame as their own paragraph when no free subheading frame comes before the next body frame. ' +
    '"body" blocks go into body frames; "quote" blocks into quote frames (or a body frame); "caption" blocks into the caption frame beside their photo, or as that photo\'s "captionBlockId". ' +
    'A block with "cont": true goes on the paragraph of the block before it: put it in the same frame or the next body frame.\n' +
    '3. FIT: the "words" of the blocks in one frame should add up to about the frame\'s "approxWords", never far more. Whole blocks only.\n' +
    '4. MAP EXISTING FRAMES FIRST: return a "textUpdates" entry ({ pageId, elementId, blockIds }) for every relevant existing text frame in "pagesSchema" (cover title, subtitle, chapter headings, body columns, pull quotes, captions).\n' +
    '5. IMAGE FRAMES: for every existing image frame in "pagesSchema", return an "imageUpdates" entry with a short "placeholderTitle" (3–6 words) and a "suggestedPhotoBrief" ' +
    '(one short sentence, at most 15 words) for the photograph it needs. NEVER invent image URLs. Give a "captionBlockId" only when a caption block describes that photo; otherwise leave it out. Never write a caption yourself.\n' +
    '6. ' + FLOW_INFOGRAPHIC_RULE + '\n' +
    '7. ' + (extend
      ? 'MORE PAGES WHEN NEEDED: blocks that do not fit the existing frames go into "additionalPages", each { "label": a short name for the page (never printed), ' +
        '"blockIds": its blocks in order, a heading block first } and laid out like the template\'s text pages, so nothing is lost. If the content has real figures and ' +
        '"pagesSchema" has no infographic frame, add one "additionalPages" entry with "isInfographicPage": true and a complete "infographic".'
      : 'FIT WITHIN EXISTING PAGES: place what fits into the existing pages and return an empty "additionalPages"; blocks left out are kept for the person.') + '\n' +
    '8. Use only pageId and elementId values that appear in "pagesSchema". Running heads, page numbers, headers and footers are not in it: never write them.\n' +
    '9. ' + FLOW_SAMPLE_RULE + '\n' +
    '10. "titleBlockId" and "subtitleBlockId": the blocks that are the publication\'s title and subtitle, when the text has them. "summary": one plain sentence on what went where.\n' +
    (pages.length < allPages.length ? '11. Only the first ' + pages.length + ' of the book\'s ' + allPages.length + ' pages are listed: fill those.\n' : '') + '\n' +
    'Document Title: ' + str(b.projectTitle || 'Untitled Publication', 200) + '\nTemplate Layout Schema:\n' + json(pages, MAX_FLOW_SCHEMA_CHARS + 1000) + '\n\n' +
    'Blocks (place ALL of them; one per line):\n' + lines.join('\n') };
}

/* ETB2B AI's answer by reference, kept to what the request sent: a frame the request listed (each kind for its own
   frames), block ids the request sent, each block in ONE place. Claims are taken in reading order (the frames as the
   schema lists them, page by page), then the photos' captions, then the new pages in their order; a frame's blocks are
   put in the order of the text. A frame or new page left with no block (and no chart) is dropped. */
function cleanByReference(r, b) {
  r = r || {};
  var blocks = flowBlocks(b && b.blocks).blocks || [], at = {};
  blocks.forEach(function (x, i) { at[x.id] = i; });
  var known = { text: {}, image: {}, infographic: {} }, anyKnown = false, order = {}, n = 0;
  arr(b && b.pagesSchema, 400).forEach(function (pg) {
    pg = pg || {}; var pid = String(pg.pageId || '');
    [['text', pg.textFrames], ['image', pg.imageFrames], ['infographic', pg.infographicFrames]].forEach(function (k) {
      arr(k[1], 400).forEach(function (f) {
        f = f || {};
        var key = pid + '|' + String(f.elementId || '');
        known[k[0]][key] = true; anyKnown = true;
        if (!Object.prototype.hasOwnProperty.call(order, key)) order[key] = n++;
      });
    });
  });
  function ok(kind) { return function (x) { return !anyKnown || known[kind][String(x.pageId) + '|' + String(x.elementId)]; }; }
  function rank(x) { var k = String(x.pageId) + '|' + String(x.elementId); return Object.prototype.hasOwnProperty.call(order, k) ? order[k] : n; }
  var used = {};
  /* the ids a place may have: sent, not used yet, each once, in the order of the text */
  function take(list) {
    var mine = {}, out = [];
    arr(list, 1000).forEach(function (v) {
      var id = String(v == null ? '' : v).trim();
      if (Object.prototype.hasOwnProperty.call(at, id) && !used[id] && !mine[id]) { mine[id] = 1; out.push(id); }
    });
    out.sort(function (a, c) { return at[a] - at[c]; });
    out.forEach(function (id) { used[id] = 1; });
    return out;
  }
  function oneId(v) { var id = String(v == null ? '' : v).trim(); return Object.prototype.hasOwnProperty.call(at, id) ? id : ''; }
  /* text frames: two entries for one frame are one; in reading order */
  var frames = [], byKey = {};
  arr(r.textUpdates, 2000).forEach(function (u) {
    u = u || {};
    var x = { pageId: str(u.pageId, 120), elementId: str(u.elementId, 120), ids: arr(u.blockIds, 1000) };
    if (!ok('text')(x)) return;
    var key = x.pageId + '|' + x.elementId;
    if (byKey[key]) { byKey[key].ids = byKey[key].ids.concat(x.ids); return; }
    byKey[key] = x;
    frames.push(x);
  });
  var textUpdates = frames.map(function (x, i) { return { x: x, i: i }; })
    .sort(function (a, c) { return rank(a.x) - rank(c.x) || a.i - c.i; })
    .map(function (e) { return { pageId: e.x.pageId, elementId: e.x.elementId, blockIds: take(e.x.ids) }; })
    .filter(function (u) { return u.blockIds.length; });
  var imageUpdates = arr(r.imageUpdates, 1000).map(function (u) {
    u = u || {};
    return { pageId: str(u.pageId, 120), elementId: str(u.elementId, 120), placeholderTitle: plainWords(str(u.placeholderTitle, 120)),
      suggestedPhotoBrief: plainWords(str(u.suggestedPhotoBrief, 600)), cap: u.captionBlockId };
  }).filter(ok('image')).map(function (u, i) { return { u: u, i: i }; })
    .sort(function (a, c) { return rank(a.u) - rank(c.u) || a.i - c.i; })
    .map(function (e) {
      var u = e.u, cap = take([u.cap])[0];
      var out = { pageId: u.pageId, elementId: u.elementId, placeholderTitle: u.placeholderTitle, suggestedPhotoBrief: u.suggestedPhotoBrief };
      if (cap) out.captionBlockId = cap;
      return out;
    });
  var additionalPages = arr(r.additionalPages, 300).map(function (p) {
    p = p || {};
    var out = { label: plainWords(str(p.label, 120)), blockIds: take(p.blockIds), imagePlaceholderTitle: plainWords(str(p.imagePlaceholderTitle, 120)),
      imagePlaceholderBrief: plainWords(str(p.imagePlaceholderBrief, 600)), isInfographicPage: !!p.isInfographicPage };
    if (p.infographic) out.infographic = cleanInfographic(p.infographic);
    return out;
  }).filter(function (p) { return p.blockIds.length || p.infographic; });
  var out = { mode: 'blocks', summary: str(r.summary, 1200), textUpdates: textUpdates, imageUpdates: imageUpdates,
    infographicUpdates: arr(r.infographicUpdates, 200).map(function (u) { u = u || {}; return Object.assign({ pageId: str(u.pageId, 120), elementId: str(u.elementId, 120) }, cleanInfographic(u)); }).filter(ok('infographic')),
    additionalPages: additionalPages };
  var t = oneId(r.titleBlockId), st = oneId(r.subtitleBlockId);
  if (t) out.titleBlockId = t;
  if (st && st !== t) out.subtitleBlockId = st;
  /* an answer that places no block and fills no chart is a failed call, said as one */
  if (!Object.keys(used).length && !out.infographicUpdates.length && !additionalPages.length) {
    return { error: 'ETB2B AI placed none of your text. Please try again.', code: 'ai-empty', retryable: true };
  }
  return out;
}

/* suggest-layouts: the page as the editor sends it (engines/layoutSuggest.ts pageForAi), read once for the prompt and
   again for the answer: its size, bleed, margins as they fall on this page (left and right), columns, and its frames */
var MAX_LAYOUT_FRAMES = 60, MAX_LAYOUT_MASTERS = 12, MAX_LAYOUT_NOTE = 500, MAX_LAYOUTS = 3;
function finite(v) { return v !== null && v !== '' && isFinite(Number(v)); }
function r2(v) { return Math.round(Number(v) * 100) / 100; }
function layoutPage(b) {
  var p = (b && b.page) || {};
  if (!finite(p.widthMm) || !finite(p.heightMm) || Number(p.widthMm) < 20 || Number(p.heightMm) < 20) return null;
  var W = num(p.widthMm, 20, 2000, 0), H = num(p.heightMm, 20, 2000, 0), m = p.margins || {};
  var out = { widthMm: W, heightMm: H, bleedMm: num(p.bleedMm, 0, 50, 0),
    margins: { top: num(m.top, 0, H / 2, 0), bottom: num(m.bottom, 0, H / 2, 0), left: num(m.left, 0, W / 2, 0), right: num(m.right, 0, W / 2, 0) },
    bindingSide: p.bindingSide === 'left' ? 'left' : 'right', columns: Math.round(num(p.columns, 1, 24, 1)), gutterMm: num(p.gutterMm, 0, 100, 0),
    columnEdges: arr(p.columnEdges, 24).map(function (c) { c = c || {}; return { leftMm: r2(num(c.leftMm, 0, W, 0)), rightMm: r2(num(c.rightMm, 0, W, 0)) }; }),
    frames: [], tooMany: false };
  var seen = {}, all = Array.isArray(p.frames) ? p.frames : [];
  if (all.length > MAX_LAYOUT_FRAMES) out.tooMany = true;
  all.slice(0, MAX_LAYOUT_FRAMES).forEach(function (f) {
    f = f || {};
    var id = str(f.id, 120);
    if (!id || seen[id] || !finite(f.xMm) || !finite(f.yMm) || !finite(f.widthMm) || !finite(f.heightMm)) return;
    seen[id] = 1;
    var fr = { id: id, type: str(f.type, 20), name: str(f.name, 60), xMm: r2(f.xMm), yMm: r2(f.yMm), widthMm: r2(f.widthMm), heightMm: r2(f.heightMm) };
    if (f.role) fr.role = str(f.role, 30);
    if (finite(f.words)) fr.words = Math.round(num(f.words, 0, 1e6, 0));
    if (finite(f.needsAreaMm2)) fr.needsAreaMm2 = Math.round(num(f.needsAreaMm2, 0, 4e6, 0));
    if (finite(f.imageAspect)) fr.imageAspect = Math.round(num(f.imageAspect, 0.05, 20, 1) * 1000) / 1000;
    if (f.fullBleed === true) fr.fullBleed = true;
    if (f.locked === true) fr.locked = true;
    out.frames.push(fr);
  });
  return out;
}

var PROMPTS = {
  'analyze-template': function (b) {
    var files = arr(b.files, MAX_REF_FILES), images = [], pdfs = [], bytes = 0, skipped = 0;
    files.forEach(function (f) {
      var type = str(f && f.mimeType, 80).toLowerCase(), data = typeof (f && f.base64) === 'string' ? f.base64 : '';
      if (!data) return;
      bytes += Math.floor(data.length * 3 / 4);
      if (REF_IMAGE_TYPES.indexOf(type) !== -1 && images.length < MAX_REF_IMAGES) images.push({ mimeType: type, data: data });
      else if (type === 'application/pdf' && pdfs.length < MAX_REF_PDFS) pdfs.push({ mimeType: type, data: data });
      else skipped++;
    });
    if (bytes > MAX_REF_BYTES) return { status: 413, error: 'The reference files add up to ' + (bytes / 1048576).toFixed(1) + ' MB; they can be up to 24 MB together.' };
    var idml = b.idmlMetadata && typeof b.idmlMetadata === 'object' ? b.idmlMetadata : null;
    if (!images.length && !pdfs.length && !idml) return { status: 400, error: 'Add at least one reference page (JPG, PNG, WebP or PDF) or an IDML file first.' };
    var brief = str(b.bookBrief, 4000).trim();
    var measured = measuredFacts(b.measured);
    return {
      prompt: 'You are an expert editorial art director and coffee table book designer.\n' +
        'Analyse the attached book design reference files' + (idml ? ' and this parsed IDML metadata: ' + json(idml, 6000) : '') +
        (brief ? ' alongside this editorial brief: ' + brief : '') + '.\n\n' +
        'Inspect and extract:\n' +
        '1. Physical page dimensions in millimetres and orientation (portrait, landscape, square).\n' +
        '2. Exact colour palette (paper background, subtle surface, primary ink, muted caption ink, primary accent, secondary accent, and 6 hex swatches), as #RRGGBB.\n' +
        '3. Typography hierarchy using real Google Fonts families that match the reference (displayFont, headingFont, bodyFont, captionFont, quoteFont, numericalFont) plus sizes in pt.\n' +
        '4. Grid system: column count, column gap in mm, baseline grid in mm, and top/bottom/inner/outer margins in mm.\n' +
        '5. Recurring page layout categories, image placement patterns, text hierarchy rules, decorative patterns, the chapter opening style, and 5 recommended master-page blueprints.\n' +
        'Describe only what the references show; where something cannot be seen, give a sensible editorial default and say so in typography.notes.' +
        measured,
      opts: { images: images, inlineFiles: pdfs },
      skipped: skipped
    };
  },
  'typography-pairing': function (b) {
    var style = str(b.style, 80).trim() || 'Classic editorial';
    return { prompt: 'Recommend 3 distinct, museum-grade Google Fonts typography pairings for a coffee table book in the "' + style + '" editorial style' +
      (b.bookCategory ? ' (category: ' + str(b.bookCategory, 80) + ')' : '') + '.\n' +
      'Current fonts: ' + json(b.currentFonts || {}, 1500) + '.\n' +
      'Use ONLY real, widely available Google Fonts family names (e.g., Playfair Display, Cormorant Garamond, Bodoni Moda, Fraunces, Cinzel, Libre Baskerville, Source Serif 4, Lora, Spectral, Crimson Pro, EB Garamond, Plus Jakarta Sans, DM Sans, Manrope, Syne, Outfit, Work Sans, Archivo, IBM Plex Sans, IBM Plex Mono, JetBrains Mono, Space Mono, Marcellus, Prata, Tenor Sans, Josefin Sans).\n' +
      'For each pairing, give separate fonts for Main Title (displayFont), Chapter Headings (headingFont), Section Headings (secondaryFont), Body Text (bodyFont), Captions (captionFont), Pull Quotes (quoteFont) and Page Numbers (numericalFont), plus a concise editorial rationale.' };
  },
  'editorial-assistant': function (b) {
    var request = str(b.prompt, 4000).trim();
    if (!request) return { status: 400, error: 'Type what you would like help with first.' };
    var mode = str(b.mode, 40);
    return { prompt: 'You are the Senior Editorial Design Assistant of a coffee table book studio.\nRULES:\n' +
      '- ALWAYS respect the approved Design System below. NEVER recommend redesigning the whole book or breaking the approved colour palette or font hierarchy.\n' +
      '- Give concrete, actionable suggestions; each one is applied only if the person approves it.\n' +
      '- Only rewrite copy (rewrittenText) when the mode is "copy_fit", which the person asked for explicitly; otherwise leave rewrittenText empty.\n' +
      '- ' + NO_INVENTED_FACTS + '\n\n' +
      'Approved Design System: ' + json(b.designSystem, 12000) + '\n' +
      'Book Summary: ' + json(b.bookSummary, 4000) + '\n' +
      'Current Page Context: ' + json(b.currentPage, 30000) + '\n' +
      'Selected Element: ' + json(b.selectedElement || null, 8000) + '\n' +
      'Assistant Mode: ' + mode + '\n' +
      'Request: ' + request + '\n\n' +
      'Return 3 to 4 concise, high-value editorial suggestions.' };
  },
  'recommend-templates': function (b) {
    return { prompt: 'As an editorial director, recommend the best 3 coffee table book templates and the best 4 infographic templates from the exact lists below.\n' +
      'Brief: ' + str(b.brief, 3000) + '\nBook Category: ' + str(b.bookCategory, 120) + '\nContent Word Count: ' + num(b.contentWordCount, 0, 1e7, 0) +
      '\nImage Quantity: ' + num(b.imageCount, 0, 1e5, 0) + '\nData Complexity: ' + str(b.dataComplexity, 60) + '\n\n' +
      'Available Book Templates: ' + json(b.availableBookTemplates, 40000) + '\nAvailable Infographic Templates: ' + json(b.availableInfographics, 40000) + '\n\n' +
      'Return ONLY ids that exist in those lists, each with a crisp editorial reason.' };
  },
  'generate-publication-template': function (b) {
    var topic = str(b.prompt, 4000).trim();
    if (!topic) return { status: 400, error: 'Describe the book or report you want first.' };
    var kind = b.documentKind === 'book' ? 'book' : 'report';
    var chapters = Math.round(num(b.chapterCount, 2, 6, 3));
    return { prompt: 'You are a publication art director creating a complete, print-ready ' + (kind === 'report' ? 'executive report' : 'editorial book') + ' template blueprint.\n' +
      'Topic / Brief: ' + topic + '\nDocument Kind: ' + kind + '\nTarget Trim Preset: ' + str(b.trimPreset || 'A4 Report (210 × 297 mm)', 80) +
      '\nDesired Section / Chapter Count: ' + chapters + '\nVisual Direction: ' + str(b.aesthetic || 'Editorial Minimalist', 80) + '\n\n' +
      'Design requirements:\n' +
      '- Choose Google Fonts from: "Cormorant Garamond", "Playfair Display", "Bodoni Moda", "Fraunces", "EB Garamond", "Lora", "Source Serif 4", "DM Sans", "Plus Jakarta Sans", "IBM Plex Sans", "JetBrains Mono", "Syne".\n' +
      '- Give a refined print colour palette with high legibility (paper, surface, ink, mutedInk, primaryAccent, secondaryAccent, border), each as #RRGGBB.\n' +
      '- Write chapter/section headings, editorial body copy (each body about 70–110 words) and a pull quote per section. This is template copy the team will replace: write it about the topic in general terms, and ' + NO_INVENTED_FACTS + '\n' +
      '- Include one live infographic matched to the brief, using one of these variant keys: "kpi_grid", "horizontal_bars", "vertical_bars", "donut_ring", "radial_gauges", "line_trend", "horizontal_timeline", "process_steps", "swot_matrix", "esg_pillars", "impact_scorecard", "strategy_pyramid", "value_chain", "regional_bars", "tech_stack".\n' +
      '- category must be exactly one of: ' + CATEGORIES.map(function (c) { return '"' + c + '"'; }).join(', ') + '.' };
  },
  'generate-infographic': function (b) {
    var topic = str(b.prompt, 3000).trim();
    if (!topic) return { status: 400, error: 'Describe the infographic, or paste its data, first.' };
    var raw = str(b.rawData, 20000).trim();
    return { prompt: 'You are an information designer creating a live, editable vector infographic for a printed book.\n' +
      'Topic / Request: ' + topic + '\nData / Notes: ' + (raw || 'None given.') + '\nPreferred Visual Variant: ' + str(b.preferredVariant || 'auto', 40) +
      '\nActive Publication Theme: ' + json(b.themeColors || {}, 1500) + '\n\n' +
      'Choose the variant key from this list (if the preferred variant is not "auto", use it): ' + INFOGRAPHIC_VARIANTS.map(function (v) { return '"' + v + '"'; }).join(', ') + '.\n' +
      'Give 4 to 6 data items with numeric values, units, an optional yearOrStep and short descriptions. Take every number from the data given. ' + NO_INVENTED_FACTS };
  },
  'auto-flow-data': function (b) {
    if (byReference(b)) return flowByReferencePrompt(b);
    var raw = str(b.rawData, MAX_FLOW_CHARS + 1).trim();
    if (!raw) return { status: 400, error: 'Paste or upload your content first.' };
    if (raw.length > MAX_FLOW_CHARS) return { status: 413, error: FLOW_TOO_LONG };
    var verbatim = b.preserveExactText !== false, extend = b.autoExtendPages !== false;
    var allPages = arr(b.pagesSchema, 400), pages = wholePages(allPages, MAX_FLOW_SCHEMA_CHARS);
    /* the words written back: a pass the editor keeps to about 3,000 words (engines/autoFlowEngine.ts TEXT_PASS_WORDS),
       on a route with room for them */
    return { opts: { route: 'books-auto-flow-text' }, prompt: 'You are a book layout engine that flows content into an existing template.\n' +
      'The person has given ALL of their publication content ONCE below. Flow it into the EXACT existing page frames of their template WITHOUT changing the layout geometry, fonts or visual system.\n\nRULES:\n' +
      '1. ' + (verbatim
        ? 'VERBATIM ("AS IT IS"): keep the exact wording, sentences, headings, numbers and facts as written. Do NOT summarise, omit or paraphrase. Split paragraphs cleanly across the text frames and additional pages so 100% of the content flows intact.'
        : 'LIGHT EDITORIAL FLOW: keep all facts, numbers and the voice, smoothing headings, captions and transitions to fit the frames.') + '\n' +
      '2. MAP EXISTING FRAMES FIRST: return a "textUpdates" entry for every relevant existing text elementId in "pagesSchema" (cover title, subtitle, kicker, contents, chapter headings, body columns, pull quotes, captions). Respect each frame\'s approximate capacity ("approxWords").\n' +
      '3. IMAGE FRAMES: for every existing image frame in "pagesSchema", return an "imageUpdates" entry with a short "placeholderTitle" (3–6 words) and a "suggestedPhotoBrief" for the photograph it needs. NEVER invent image URLs. Give a "caption" only when the content itself has a caption for that photo, word for word; otherwise leave "caption" empty. Never write a caption yourself.\n' +
      '4. ' + FLOW_INFOGRAPHIC_RULE + '\n' +
      '5. ' + (extend
        ? 'MORE PAGES WHEN NEEDED: if there is more content than fits the existing pages, put the rest into "additionalPages" (each laid out like the template\'s text pages) so nothing is lost. If the content has real figures and "pagesSchema" has no infographic frame, add one "additionalPages" entry with "isInfographicPage": true and a complete "infographic".'
        : 'FIT WITHIN EXISTING PAGES: place everything into the existing pages and return an empty "additionalPages".') + '\n' +
      '6. Use only pageId and elementId values that appear in "pagesSchema". Running heads, page numbers, headers and footers are not in it: never write them.\n' +
      '7. Plain text only in every text: no Markdown (no **, no #, no bullet symbols you add), no notes or explanations. Keep the paragraphs of the content, separated by one empty line.\n' +
      '8. ' + FLOW_SAMPLE_RULE + '\n' +
      (pages.length < allPages.length ? '9. Only the first ' + pages.length + ' of the book\'s ' + allPages.length + ' pages are listed: fill those.\n' : '') + '\n' +
      'Document Title: ' + str(b.projectTitle || 'Untitled Publication', 200) + '\nTemplate Layout Schema:\n' + json(pages, MAX_FLOW_SCHEMA_CHARS + 1000) + '\n\n' +
      'Content (flow ALL of this):\n"""\n' + raw + '\n"""' };
  },
  'edit-text': function (b) {
    var text = typeof b.text === 'string' ? b.text.replace(/\r\n?/g, '\n') : '';
    if (!text.trim()) return { status: 400, error: 'There are no words in this frame for ETB2B AI to work on.' };
    if (text.length > MAX_EDIT_CHARS) return { status: 413, error: 'That is more text than ETB2B AI edits at once (about ' + Math.round(MAX_EDIT_CHARS / 6000) + ',000 words). Edit it in parts.' };
    var task = String(b.instruction || '');
    if (EDIT_TASKS.indexOf(task) === -1) return { status: 400, error: 'Choose what ETB2B AI should do: shorten, fix grammar and spelling, make it clearer, or ask for a change.' };
    var have = wordCount(text), line;
    if (task === 'shorten') {
      var target = Math.floor(Number(b.targetWords));
      if (!isFinite(target) || target < 1) return { status: 400, error: 'Say how many words the frame holds, so ETB2B AI knows how short to make it.' };
      target = Math.min(target, 20000);
      line = 'Shorten the text to at most ' + target + ' words (it has ' + have + ' now). Count your words: the shortened text must not be longer than ' + target +
        ' words. Cut repetition, filler and the least important detail first; keep every fact that matters. Do not shorten names, figures or quotations.';
    } else if (task === 'grammar') {
      line = 'Correct the grammar, spelling and punctuation only. Change nothing else: keep every word that is already right, and keep the length.';
    } else if (task === 'clarify') {
      line = 'Make the text clearer and easier to read: plainer words, shorter sentences, and a better order where that helps. Keep about the same length.';
    } else {
      var request = str(b.request, MAX_EDIT_REQUEST).trim();
      if (!request) return { status: 400, error: 'Type the change you would like first.' };
      line = 'The person asks: "' + request.replace(/"/g, '\'') + '". Make that change, as far as it keeps to the rules above.';
    }
    return { prompt: 'You are a careful copy editor for a printed coffee table book. Edit the text below as asked.\nRULES:\n' +
      '- Keep its meaning, and keep every fact, name, number, date and quotation exactly as written.\n' +
      '- Never add facts, figures, names, quotes, claims or sources that are not in the text.\n' +
      '- Keep the language and the voice of the text. Keep its paragraphs, separated by one empty line.\n' +
      '- Plain text only: no Markdown, no headings, no bullet symbols, no quotation marks around the whole text, no notes or explanations.\n' +
      '- Answer with the edited text alone in "text".\n\n' +
      'Task: ' + line + '\n\n' +
      'Text:\n"""\n' + text + '\n"""' };
  },
  'suggest-layouts': function (b) {
    var pg = layoutPage(b);
    if (!pg) return { status: 400, error: 'The page\'s size could not be read. Reload the book and try again.' };
    if (pg.tooMany) return { status: 413, error: 'This page has more than ' + MAX_LAYOUT_FRAMES + ' frames, more than ETB2B AI arranges at once. Group or remove some frames first.' };
    if (!pg.frames.length) return { status: 400, error: 'There are no frames on this page for ETB2B AI to arrange. Add frames first.' };
    if (pg.frames.every(function (f) { return f.locked; })) return { status: 400, error: 'Every frame on this page is locked, so there is nothing ETB2B AI can move. Unlock the frames you want moved, then ask again.' };
    var masters = arr(b.masters, MAX_LAYOUT_MASTERS).map(function (mp) {
      mp = mp || {};
      return { name: str(mp.name, 80), frames: arr(mp.frames, 30).map(function (f) { f = f || {};
        return { type: str(f.type, 20), role: str(f.role, 30), xMm: r2(num(f.xMm, -100, 3000, 0)), yMm: r2(num(f.yMm, -100, 3000, 0)), widthMm: r2(num(f.widthMm, 0, 3000, 0)), heightMm: r2(num(f.heightMm, 0, 3000, 0)) }; }) };
    });
    var note = str(b.designNotes, MAX_LAYOUT_NOTE).trim();
    var page = { widthMm: pg.widthMm, heightMm: pg.heightMm, bleedMm: pg.bleedMm, bindingSide: pg.bindingSide, margins: pg.margins,
      contentBox: { xMm: pg.margins.left, yMm: pg.margins.top, widthMm: r2(pg.widthMm - pg.margins.left - pg.margins.right), heightMm: r2(pg.heightMm - pg.margins.top - pg.margins.bottom) },
      columns: pg.columns, gutterMm: pg.gutterMm, columnEdges: pg.columnEdges, frames: pg.frames };
    return { prompt: 'You are an editorial art director laying out one page of a printed coffee table book.\n' +
      'Suggest up to ' + MAX_LAYOUTS + ' different arrangements of the SAME frames on this page. You only move and resize frames.\n\nRULES:\n' +
      '- Change only each frame\'s position and size: xMm, yMm, widthMm and heightMm, in millimetres from the top-left corner of the trimmed page. ' +
      'Never add, remove, rename or restyle a frame, and never change, shorten or rewrite any text, photo or chart: the content stays exactly as it is.\n' +
      '- Use only frame ids from the page below. A frame you would not move may be left out; it stays where it is.\n' +
      '- A frame marked "locked": true must not move or change size. Leave it out.\n' +
      '- Keep every frame inside the margins (contentBox). The only exception is a full-bleed image: an image may run off the page, and then it goes past the trim ' +
      'to the bleed line (' + pg.bleedMm + ' mm beyond the page edge) on each edge it crosses.\n' +
      '- Put frames on the column grid: a frame\'s left edge on a column\'s leftMm and its right edge on a column\'s rightMm (columnEdges). ' +
      'An edge that runs into the bleed is the only exception.\n' +
      '- No two frames may overlap, except text or a small image placed on a full-bleed image on purpose.\n' +
      '- A text frame must stay big enough for its words: give it at least its needsAreaMm2 (width × height), and a little more when you make it narrower. ' +
      'A frame with no needsAreaMm2 keeps about its present size.\n' +
      '- Keep page furniture (running heads, folios, page numbers) where it is unless the new arrangement needs it moved.\n' +
      '- Keep a photo frame close to its imageAspect (width ÷ height) where you can, so less of the photo is cropped.\n' +
      '- Make the arrangements clearly different from each other and from the page as it is now (for example photo-led, text-led, balanced). ' +
      'Give each a short title (2 to 5 words) and a one-line rationale in plain words that says why it works for this page.\n' +
      (note ? '- The Designer asks: "' + note.replace(/"/g, '\'') + '". Follow it as far as it keeps to the rules above.\n' : '') +
      '\nThe page (binding on the ' + pg.bindingSide + '):\n' + json(page, 30000) + '\n\n' +
      'The book\'s master pages, its own layouts, for reference:\n' + json(masters, 20000) };
  }
};

/* ---------- what each answer may hold ---------- */
function cleanItems(items) {
  return arr(items, 12).map(function (it) {
    it = it || {};
    var out = { label: str(it.label, 120), value: num(it.value, -1e12, 1e12, 0) };
    if (it.secondaryValue != null && isFinite(Number(it.secondaryValue))) out.secondaryValue = num(it.secondaryValue, -1e12, 1e12, 0);
    if (it.unit) out.unit = str(it.unit, 24);
    if (it.yearOrStep) out.yearOrStep = str(it.yearOrStep, 40);
    if (it.description) out.description = str(it.description, 300);
    return out;
  }).filter(function (it) { return it.label; });
}
function cleanInfographic(g, fallbackVariant) {
  g = g || {};
  var variant = INFOGRAPHIC_VARIANTS.indexOf(g.variant) !== -1 ? g.variant : (fallbackVariant || 'kpi_grid');
  return { variant: variant, title: str(g.title, 160), subtitle: str(g.subtitle, 240), categoryLabel: str(g.categoryLabel, 80),
    sourceNote: str(g.sourceNote, 240), items: cleanItems(g.items) };
}
function strList(v, max, each) { return arr(v, max).map(function (s) { return str(s, each || 300); }).filter(Boolean); }

/* plain words from a model's text, shared by edit-text and auto-flow-data: control characters go, a code fence around
   it, Markdown emphasis (**x**, __x__, *x*), heading marks and list markers ("- ", "* ", "+ " at the start of a line)
   are taken off, spaces before a line end go, and runs of empty lines become one. A list in the person's own text keeps
   its "•" and its numbers */
function plainWords(t) {
  t = typeof t === 'string' ? t : '';
  t = t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  t = t.replace(/^\s*```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '');
  t = t.replace(/^[ \t]*[-*+][ \t]+(?=\S)/gm, '');
  t = t.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1').replace(/^#{1,6}\s+/gm, '');
  t = t.replace(/(^|[\s(“"‘'])\*(?=\S)([^*\n]*?\S)\*(?=$|[\s).,;:!?”"’'])/gm, '$1$2');
  return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

var CLEAN = {
  'analyze-template': function (r) {
    r = r || {}; var p = r.pageSize || {}, c = r.colourPalette || {}, t = r.typography || {}, g = r.gridSystem || {}, m = g.margins || {};
    var orient = ['portrait', 'landscape', 'square'].indexOf(p.orientation) !== -1 ? p.orientation : 'portrait';
    return { report: {
      summary: str(r.summary, 2000),
      pageSize: { widthMm: num(p.widthMm, 50, 2000, 240), heightMm: num(p.heightMm, 50, 2000, 300), orientation: orient, recommendedPreset: str(p.recommendedPreset, 80) },
      colourPalette: { paper: hex(c.paper, '#F7F4EE'), surface: hex(c.surface, '#EFEAE1'), ink: hex(c.ink, '#1C1A17'), mutedInk: hex(c.mutedInk, '#6B665E'),
        primaryAccent: hex(c.primaryAccent, '#9C7A4A'), secondaryAccent: hex(c.secondaryAccent, '#3E4A3D'),
        swatches: arr(c.swatches, 10).map(function (s) { return hex(s, ''); }).filter(Boolean) },
      typography: { displayFont: fontName(t.displayFont, 'Playfair Display'), headingFont: fontName(t.headingFont, 'Cormorant Garamond'),
        bodyFont: fontName(t.bodyFont, 'Lora'), captionFont: fontName(t.captionFont, 'DM Sans'), quoteFont: fontName(t.quoteFont, 'Cormorant Garamond'),
        numericalFont: fontName(t.numericalFont, 'DM Sans'), displaySizePt: num(t.displaySizePt, 6, 400, 48), headingSizePt: num(t.headingSizePt, 6, 200, 24),
        bodySizePt: num(t.bodySizePt, 5, 40, 10.5), captionSizePt: num(t.captionSizePt, 4, 30, 8), notes: str(t.notes, 1000) },
      gridSystem: { columns: Math.round(num(g.columns, 1, 24, 2)), columnGapMm: num(g.columnGapMm, 0, 100, 5), baselineMm: num(g.baselineMm, 1, 50, 4.5),
        margins: { top: num(m.top, 0, 200, 20), bottom: num(m.bottom, 0, 200, 24), inner: num(m.inner, 0, 200, 22), outer: num(m.outer, 0, 200, 18) } },
      pageLayoutCategories: strList(r.pageLayoutCategories, 20), imagePlacementPatterns: strList(r.imagePlacementPatterns, 20),
      textHierarchy: strList(r.textHierarchy, 20), decorativePatterns: strList(r.decorativePatterns, 20), chapterOpeningStyle: str(r.chapterOpeningStyle, 400),
      masterPageRecommendations: arr(r.masterPageRecommendations, 10).map(function (x) { x = x || {}; return { name: str(x.name, 80), role: str(x.role, 60), description: str(x.description, 400) }; })
    } };
  },
  'typography-pairing': function (r) {
    return { pairings: arr(r && r.pairings, 3).map(function (p) {
      p = p || {};
      return { name: str(p.name, 80), rationale: str(p.rationale, 600), displayFont: fontName(p.displayFont, 'Playfair Display'), headingFont: fontName(p.headingFont, 'Cormorant Garamond'),
        secondaryFont: fontName(p.secondaryFont, 'DM Sans'), bodyFont: fontName(p.bodyFont, 'Lora'), captionFont: fontName(p.captionFont, 'DM Sans'),
        quoteFont: fontName(p.quoteFont, 'Cormorant Garamond'), numericalFont: fontName(p.numericalFont, 'DM Sans') };
    }) };
  },
  'editorial-assistant': function (r, b) {
    var copyFit = b && b.mode === 'copy_fit';
    return { summary: str(r && r.summary, 1200), suggestions: arr(r && r.suggestions, 6).map(function (s, i) {
      s = s || {};
      var out = { id: str(s.id, 40) || ('s' + (i + 1)), category: str(s.category, 40), title: str(s.title, 160), rationale: str(s.rationale, 800), actionType: str(s.actionType, 40) };
      if (s.recommendedFontSizePt != null && isFinite(Number(s.recommendedFontSizePt))) out.recommendedFontSizePt = num(s.recommendedFontSizePt, 4, 200, 10);
      if (s.recommendedLineHeight != null && isFinite(Number(s.recommendedLineHeight))) out.recommendedLineHeight = num(s.recommendedLineHeight, 0.8, 3, 1.4);
      if (INFOGRAPHIC_VARIANTS.indexOf(s.recommendedInfographicVariant) !== -1) out.recommendedInfographicVariant = s.recommendedInfographicVariant;
      if (copyFit && s.rewrittenText) out.rewrittenText = str(s.rewrittenText, 8000);
      return out;
    }) };
  },
  'recommend-templates': function (r, b) {
    var bookIds = arr(b && b.availableBookTemplates, 500).map(function (t) { return t && t.id; });
    var infoIds = arr(b && b.availableInfographics, 500).map(function (t) { return t && t.id; });
    function pick(list, ids, max) {
      return arr(list, max * 2).map(function (x) { x = x || {}; return { templateId: str(x.templateId, 120), reason: str(x.reason, 400) }; })
        .filter(function (x) { return ids.indexOf(x.templateId) !== -1; }).slice(0, max);
    }
    return { bookRecommendations: pick(r && r.bookRecommendations, bookIds, 3), infographicRecommendations: pick(r && r.infographicRecommendations, infoIds, 4) };
  },
  'generate-publication-template': function (r) {
    r = r || {}; var p = r.palette || {}, f = r.fonts || {};
    return {
      title: str(r.title, 160), subtitle: str(r.subtitle, 240), editionLine: str(r.editionLine, 160), description: str(r.description, 800),
      category: CATEGORIES.indexOf(r.category) !== -1 ? r.category : 'Reports & Research',
      widthMm: num(r.widthMm, 90, 600, 210), heightMm: num(r.heightMm, 90, 600, 297), columns: Math.round(num(r.columns, 1, 4, 2)), darkCover: !!r.darkCover,
      paletteName: str(r.paletteName, 80),
      palette: { paper: hex(p.paper, '#F7F4EE'), surface: hex(p.surface, '#EFEAE1'), ink: hex(p.ink, '#1C1A17'), mutedInk: hex(p.mutedInk, '#6B665E'),
        primaryAccent: hex(p.primaryAccent, '#9C7A4A'), secondaryAccent: hex(p.secondaryAccent, '#3E4A3D'), border: hex(p.border, '#D9D2C5') },
      fonts: { displayFont: fontName(f.displayFont, 'Playfair Display'), headingFont: fontName(f.headingFont, 'Cormorant Garamond'), bodyFont: fontName(f.bodyFont, 'Lora'),
        captionFont: fontName(f.captionFont, 'DM Sans'), quoteFont: fontName(f.quoteFont, 'Cormorant Garamond'), numericalFont: fontName(f.numericalFont, 'DM Sans') },
      chapters: arr(r.chapters, 8).map(function (c) { c = c || {}; return { heading: str(c.heading, 200), body: str(c.body, 4000), quote: str(c.quote, 400) }; })
        .filter(function (c) { return c.heading || c.body; }),
      infographic: cleanInfographic(r.infographic)
    };
  },
  'generate-infographic': function (r, b) {
    var preferred = b && INFOGRAPHIC_VARIANTS.indexOf(b.preferredVariant) !== -1 ? b.preferredVariant : '';
    var g = cleanInfographic(r, preferred || 'kpi_grid');
    if (preferred) g.variant = preferred;
    return g;
  },
  'auto-flow-data': function (r, b) {
    if (byReference(b)) return cleanByReference(r, b);
    r = r || {};
    /* only the frames the request named, each for its own kind (a text update only for a text frame the schema listed;
       running heads, page numbers, headers and footers are never listed): a model's made-up id must not reach the book */
    var known = { text: {}, image: {}, infographic: {} }, anyKnown = false;
    arr(b && b.pagesSchema, 400).forEach(function (pg) {
      pg = pg || {}; var pid = String(pg.pageId || '');
      [['text', pg.textFrames], ['image', pg.imageFrames], ['infographic', pg.infographicFrames]].forEach(function (k) {
        arr(k[1], 400).forEach(function (f) { f = f || {}; known[k[0]][pid + '|' + String(f.elementId || '')] = true; anyKnown = true; });
      });
    });
    function ok(kind) { return function (x) { return !anyKnown || known[kind][String(x.pageId) + '|' + String(x.elementId)]; }; }
    return {
      documentTitle: plainWords(str(r.documentTitle, 200)), documentSubtitle: plainWords(str(r.documentSubtitle, 300)), summary: str(r.summary, 1200),
      textUpdates: arr(r.textUpdates, 2000).map(function (u) { u = u || {}; return { pageId: str(u.pageId, 120), elementId: str(u.elementId, 120), text: plainWords(str(u.text, 60000)) }; }).filter(ok('text')),
      imageUpdates: arr(r.imageUpdates, 1000).map(function (u) {
        u = u || {};
        var out = { pageId: str(u.pageId, 120), elementId: str(u.elementId, 120), placeholderTitle: plainWords(str(u.placeholderTitle, 120)), suggestedPhotoBrief: plainWords(str(u.suggestedPhotoBrief, 600)) };
        var cap = plainWords(str(u.caption, 600));
        if (cap) out.caption = cap;
        return out;
      }).filter(ok('image')),
      infographicUpdates: arr(r.infographicUpdates, 200).map(function (u) { u = u || {}; return Object.assign({ pageId: str(u.pageId, 120), elementId: str(u.elementId, 120) }, cleanInfographic(u)); }).filter(ok('infographic')),
      additionalPages: arr(r.additionalPages, 300).map(function (p) {
        p = p || {};
        var out = { label: plainWords(str(p.label, 120)), kicker: plainWords(str(p.kicker, 160)), heading: plainWords(str(p.heading, 300)), body: plainWords(str(p.body, 60000)),
          quote: plainWords(str(p.quote, 600)), imagePlaceholderTitle: plainWords(str(p.imagePlaceholderTitle, 120)), imagePlaceholderBrief: plainWords(str(p.imagePlaceholderBrief, 600)),
          isInfographicPage: !!p.isInfographicPage };
        if (p.infographic) out.infographic = cleanInfographic(p.infographic);
        return out;
      }).filter(function (p) { return p.heading || p.body || p.quote || p.infographic; })
    };
  },
  /* plain words only: what a model wraps text in (a code fence, quotes around all of it, Markdown emphasis, a heading
     mark, a "Here is…" line) is taken off; control characters go; runs of empty lines become one; kept to a length */
  'edit-text': function (r) {
    var t = r && typeof r.text === 'string' ? r.text : '';
    t = t.replace(/^\s*(?:```[a-z]*\n)?\s*(?:here is|here's)[^\n]{0,80}:\s*\n/i, function (m) { return /```/.test(m) ? '```\n' : ''; });
    t = plainWords(t);
    var q = /^(["“”])([\s\S]*)(["“”])$/.exec(t);
    if (q && q[2].indexOf('\n\n') === -1 && !/["“”]/.test(q[2])) t = q[2].trim();
    if (t.length > MAX_EDIT_ANSWER) t = t.slice(0, MAX_EDIT_ANSWER).replace(/\s+\S*$/, '');
    if (!t) return { error: 'ETB2B AI gave back no text. Please try again.', code: 'ai-empty', retryable: true };
    return { text: t };
  },
  /* only frames the request sent (and not a locked one), each once, with four real numbers kept on the page and its
     bleed; a frame left where it was is left out; a layout that moves nothing is no layout; at most 3 */
  'suggest-layouts': function (r, b) {
    var pg = layoutPage(b) || { widthMm: 0, heightMm: 0, bleedMm: 0, frames: [] };
    var sent = {}, W = pg.widthMm, H = pg.heightMm, bl = pg.bleedMm, out = [];
    pg.frames.forEach(function (f) { sent[f.id] = f; });
    arr(r && r.suggestions, 10).forEach(function (s) {
      if (out.length >= MAX_LAYOUTS) return;
      s = s || {};
      var seen = {}, frames = [];
      arr(s.frames, 200).forEach(function (f) {
        f = f || {};
        var id = str(f.id, 120), was = Object.prototype.hasOwnProperty.call(sent, id) ? sent[id] : null;
        if (!was || was.locked || seen[id] || !finite(f.xMm) || !finite(f.yMm) || !finite(f.widthMm) || !finite(f.heightMm)) return;
        seen[id] = 1;
        var x = r2(num(f.xMm, -bl, W + bl - 1, 0)), y = r2(num(f.yMm, -bl, H + bl - 1, 0));
        var w = r2(num(f.widthMm, 1, W + bl - x, 1)), h = r2(num(f.heightMm, 1, H + bl - y, 1));
        if (Math.abs(x - was.xMm) < 0.05 && Math.abs(y - was.yMm) < 0.05 && Math.abs(w - was.widthMm) < 0.05 && Math.abs(h - was.heightMm) < 0.05) return;
        frames.push({ id: id, xMm: x, yMm: y, widthMm: w, heightMm: h });
      });
      if (!frames.length) return;
      out.push({ title: str(s.title, 80).trim() || 'Layout ' + (out.length + 1), rationale: str(s.rationale, 300).trim(), frames: frames });
    });
    if (!out.length) return { error: 'ETB2B AI gave back no layout that moves a frame on this page. Please try again, or say what you would like in the note.', code: 'ai-empty', retryable: true };
    return { suggestions: out };
  }
};

/* name, body, ctx { user, bookId, onUsage } -> Promise<{ status, json }> (never rejects) */
function run(name, body, ctx) {
  if (!Object.prototype.hasOwnProperty.call(PROMPTS, name)) return Promise.resolve({ status: 404, json: { error: 'No such AI step.' } });
  var asked;
  try { asked = PROMPTS[name](body || {}); } catch (err) {
    console.error('books-ai: ' + name + ' could not build its request — ' + (err && err.stack || err));
    return Promise.resolve({ status: 400, json: { error: 'That request could not be read.' } });
  }
  if (asked.error) return Promise.resolve({ status: asked.status || 400, json: { error: asked.error } });
  var llm = require('./llm');
  var opts = Object.assign({ route: ROUTE[name], user: ctx && ctx.user, eventId: '' }, asked.opts || {});
  if (ctx && typeof ctx.onUsage === 'function') opts.onUsage = ctx.onUsage;
  return llm.callJson(asked.prompt, asked.schema || SCHEMAS[name], opts).then(function (r) {
    if (!r || r.code) {
      var f = r || { error: 'ETB2B AI could not answer just now. Please try again.', code: 'ai-unavailable', status: 502, retryable: true };
      var out = { error: name === 'auto-flow-data' && f.code === 'ai-timeout' ? FLOW_TIMEOUT : f.error, code: f.code, retryable: !!f.retryable };
      if (f.timeoutMs) out.timeoutMs = f.timeoutMs;
      return { status: f.status || 502, json: out };
    }
    var cleaned = CLEAN[name](r.parsed, body || {});
    /* an answer with nothing usable in it is a failed call, said as one */
    if (cleaned && cleaned.code === 'ai-empty') return { status: 502, json: cleaned };
    if (asked.skipped) cleaned.skippedFiles = asked.skipped;
    return { status: 200, json: cleaned };
  }).catch(function (err) {
    console.error('books-ai: ' + name + ' failed — ' + (err && err.stack || err));
    return { status: 502, json: { error: 'ETB2B AI could not answer just now. Please try again.', code: 'ai-unavailable', retryable: true } };
  });
}

module.exports = { run: run, NAMES: NAMES, ROUTE: ROUTE, NO_DATA_NOTE: NO_DATA_NOTE,
  _test: { PROMPTS: PROMPTS, SCHEMAS: SCHEMAS, CLEAN: CLEAN, plainWords: plainWords, wholePages: wholePages, MAX_FLOW_SCHEMA_CHARS: MAX_FLOW_SCHEMA_CHARS,
    MAX_FLOW_CHARS: MAX_FLOW_CHARS, MAX_FLOW_BLOCKS: MAX_FLOW_BLOCKS, FLOW_BY_REFERENCE_SCHEMA: FLOW_BY_REFERENCE_SCHEMA, FLOW_TIMEOUT: FLOW_TIMEOUT, flowBlocks: flowBlocks, INFOGRAPHIC_VARIANTS: INFOGRAPHIC_VARIANTS, MAX_EDIT_CHARS: MAX_EDIT_CHARS, MAX_EDIT_ANSWER: MAX_EDIT_ANSWER,
    MAX_LAYOUT_FRAMES: MAX_LAYOUT_FRAMES, MAX_REF_IMAGES: MAX_REF_IMAGES, MAX_REF_BYTES: MAX_REF_BYTES, MAX_REF_FILES: MAX_REF_FILES, measuredFacts: measuredFacts } };
