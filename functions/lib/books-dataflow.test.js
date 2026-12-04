// node functions/lib/books-dataflow.test.js — Books, the design team's feedback of 30 Nov 2026: "Data Flow is not working
// properly". The editor's own engines (books-app/src/engines/: autoFlowEngine, masterPageEngine, pourEngine, flowTools,
// manuscriptText, infographicEngine) are bundled in memory with the editor's esbuild, as books-layout.test.js does, and
// run on a real template book (data/templates/heritage.ts, Artist Monograph) with ETB2B AI's answers stood in for by
// fixed plans. The server's side (lib/books-ai.js, lib/api-books.js) is called directly. It checks:
//   1 Auto-Flow: photos untouched unless named (and then photo and library link go together); the manuscript and the
//     chapters kept, filled frames linked to their sections, sample words never made manuscript; new pages before the
//     back matter, in pairs, copied from body pages only, every text frame filled or emptied, master links kept; no
//     sample words left on the pages it writes; running heads never sent or written; Markdown stripped; the words not
//     placed counted and kept; text that does not fit measured; the schema cut at whole pages; a Content editor's flow
//     content only;
//   2 master pages keep what their pages' frames hold (re-applying, editing, changing master), never duplicating;
//   3 the pour: sample words of heading frames it passes over emptied, a subheading mid-chapter set in the body text,
//     pages added in pairs after the facing page, "Page N" labels renumbered;
//   4 "Continue on the next page": one change, a pair of pages or the next empty frame;
//   5 manuscript import: Word heading levels, captions and lists; the kinds guessed for plain text; a PDF's paragraphs;
//   6 "Put into a frame on this page"; 7 chart rows: a pasted table, the rows a chart draws, labels cut with "…".
// Browser QA of the same day (30 Nov 2026), on the QA's own books (Artist Monograph, Legacy Monograph):
//   8 Auto-Flow by reference (B3): the text as numbered blocks, the request and answer shapes, the server's clean, the
//     words put in exactly, the blocks not placed, the size of a 12,000-word request, a stubbed answer end to end, the
//     time-out said plainly; 9 the pour only into body pages (B1); 10 captions only beside their photo (B4); 11 new
//     pages from plain body pages, their running heads (B8); 12 a PDF read with the real PDF.js (B2); 13 Markdown list
//     markers (B5), chart units (B6), "Continue on the next page" said in the notice (B7).
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var path = require('path'), Module = require('module');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));
var rules = require('./book-rules');
var AI = require('./books-ai')._test;
var API = require('./api-books')._test;

var entry = path.join(APP, 'src', 'books-dataflow-entry.ts');
var out = esbuild.buildSync({
  stdin: {
    contents: [
      "export * from './engines/autoFlowEngine';",
      "export * from './engines/pourEngine';",
      "export * from './engines/flowTools';",
      "export { applyMasterToPage, syncMasterChangesAcrossBook } from './engines/masterPageEngine';",
      "export { pdfItemsToText, manuscriptBlocks, kindKey } from './engines/manuscriptText';",
      "export { renderInfographicToSvgString, chartItemLimit, cut } from './engines/infographicEngine';",
      "export { fitTextToFrame, splitOverflowTextForContinuation } from './engines/textEngine';",
      "export { createProjectFromBookTemplate } from './data/sampleProject';",
      "export { HERITAGE_SPECS } from './data/templates/heritage';",
    ].join('\n'),
    resolveDir: path.join(APP, 'src'),
    sourcefile: 'books-dataflow-entry.ts',
    loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node18', jsx: 'automatic', logLevel: 'silent',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'],
});
var mod = new Module(entry, module);
mod.filename = entry;
mod.paths = Module._nodeModulePaths(path.dirname(entry));
mod._compile(out.outputFiles[0].text, entry);
var E = mod.exports;

function clone(v) { return JSON.parse(JSON.stringify(v)); }
function W(t) { return String(t || '').trim() ? String(t).trim().split(/\s+/) : []; }
/* a stand-in for textEngine.fitTextToFrame where a test needs exact numbers: a frame holds heightMm words */
function fakeFit(el, text) {
  var cap = Math.floor(el.heightMm), re = /\S+/g, m, n = 0, end = 0;
  while ((m = re.exec(text))) { n++; if (n <= cap) end = m.index + m[0].length; }
  if (n <= cap) return { fits: true, fittingText: text, rest: '', overflowWords: 0 };
  return { fits: false, fittingText: text.slice(0, end), rest: text.slice(end).trim(), overflowWords: n - cap };
}
var TPL = E.HERITAGE_SPECS[0];   // Artist Monograph: 18 pages, facing, master pages, a closing page before the back cover
function makeBook() { return E.createProjectFromBookTemplate(TPL.id); }
var TEMPLATES = [{ name: makeBook().designSystem.sourceTemplateName, buildPages: function () { return makeBook().pages; } }];
function pageOf(book, idOrIdx) { return typeof idOrIdx === 'number' ? book.pages[idOrIdx] : book.pages.filter(function (p) { return p.id === idOrIdx; })[0]; }
function elOf(book, id) { for (var i = 0; i < book.pages.length; i++) for (var j = 0; j < book.pages[i].elements.length; j++) if (book.pages[i].elements[j].id === id) return book.pages[i].elements[j]; return null; }
function first(page, pred) { return page.elements.filter(pred)[0]; }
function isText(role) { return function (e) { return e.type === 'text' && e.textRole === role; }; }
var seq = 0;
function ids(p) { return 'T' + p + '_' + (++seq); }

/* ---------- 1 Auto-Flow ---------- */
var P1 = 'Our engineering division completed three substations ahead of schedule in Gujarat, Andalusia and West Texas. Curtailment losses fell from eleven to three per cent during peak summer afternoons.';
var P2 = 'Capital expenditure totalled two billion in the year, funded through green project bonds and internal cash flow, with long contracts behind it.';
var CAPTION = 'The substation at Kutch, seen from the east at dawn.';
var MISSING = 'This whole paragraph about the offshore wind interconnects was left out by the answer and must come back as not placed.';
var NEW1 = 'The third chapter looks ahead to the next four years of building out the grid and the storage that keeps it steady.';
var NEW2 = 'By the end of the decade the portfolio aims for firm clean capacity delivered every hour of every day of the year.';
var NEW3 = 'A closing note on the people who built the corridors, the crews and engineers who worked through two monsoons.';
var SOURCE = ['MERIDIAN CLEAN ENERGY', 'Grid-scale storage', P1, P2, CAPTION, MISSING, 'Strategic outlook', NEW1, 'Beyond the decade', NEW2, 'The people', NEW3].join('\n\n');

function planFor(book) {
  var cover = book.pages[0], essay = book.pages[5], photoPage = book.pages[6];
  return {
    documentTitle: 'Meridian', summary: 'stub',
    textUpdates: [
      { pageId: cover.id, elementId: first(cover, isText('display')).id, text: 'MERIDIAN CLEAN ENERGY' },
      { pageId: essay.id, elementId: first(essay, isText('heading')).id, text: 'Grid-scale storage' },
      { pageId: essay.id, elementId: first(essay, isText('body')).id, text: P1 },
      { pageId: essay.id, elementId: first(essay, function (e) { return e.type === 'header'; }).id, text: 'A RUNNING HEAD IT MUST NOT WRITE' },
      { pageId: photoPage.id, elementId: first(photoPage, isText('body')).id, text: P2 },
      { pageId: 'nope', elementId: 'nope', text: 'unknown frame' },
    ],
    imageUpdates: [{ pageId: photoPage.id, elementId: first(photoPage, function (e) { return e.type === 'image'; }).id, placeholderTitle: 'Kutch substation', suggestedPhotoBrief: 'A substation at dawn', caption: CAPTION }],
    infographicUpdates: [],
    additionalPages: [
      { label: 'Outlook', heading: 'Strategic outlook', body: NEW1 },
      { label: 'Decade', heading: 'Beyond the decade', body: NEW2 },
      { label: 'People', heading: 'The people', body: NEW3 },
    ],
  };
}

(function autoFlow() {
  var book = makeBook();
  book.contentSections = [{ id: 'own1', title: 'My own section', kind: 'body', body: 'Words someone already had in the manuscript.', orderIndex: 0 }];
  var before = JSON.stringify(book);
  var ph = E.collectPlaceholderTexts(book, TEMPLATES);
  var plan = planFor(book);
  var r = E.planAutoFlow(book, plan, { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: SOURCE, placeholders: ph, fit: fakeFit, newId: ids });
  var outB = r.project;
  check('1.0 the book handed in is not changed', JSON.stringify(book) === before && book.pages.length === 18);

  /* photos */
  var photosBefore = [], photosAfter = [];
  book.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.type === 'image') photosBefore.push(e.id + '|' + e.image.src + '|' + e.image.assetId + '|' + e.image.alt); }); });
  outB.pages.forEach(function (p) { if (book.pages.some(function (q) { return q.id === p.id; })) p.elements.forEach(function (e) { if (e.type === 'image') photosAfter.push(e.id + '|' + e.image.src + '|' + e.image.assetId + '|' + e.image.alt); }); });
  check('1.1 photos: by default no photo in the book changes, covers included (the old default blanked every photo)', photosBefore.join() === photosAfter.join() && r.photosCleared === 0, r.photosCleared);
  var named = planFor(book).imageUpdates[0].elementId;
  var r2 = E.planAutoFlow(book, planFor(book), { imageMode: 'placeholders', updateDocumentTitle: false, sourceText: SOURCE, placeholders: ph, newId: ids });
  var cleared = elOf(r2.project, named), coverPhoto = first(r2.project.cover.outside, function (e) { return e.type === 'image'; });
  check('1.2 …"take out the photos it names" empties only the named frame, its photo and library link together (src, assetId, size, caption), with the brief as its description',
    cleared.image.src === '' && cleared.image.assetId === undefined && cleared.image.naturalWidth === undefined && cleared.image.captionText === undefined &&
    cleared.image.alt === 'A substation at dawn' && r2.photosCleared === 1 && coverPhoto.image.src === first(book.cover.outside, function (e) { return e.type === 'image'; }).image.src, cleared.image);
  check('1.3 captionText is never stored on a photo; the caption from the content goes into the caption frame beside the photo',
    !outB.pages.some(function (p) { return p.elements.some(function (e) { return e.image && e.image.captionText; }); }) &&
    first(outB.pages[6], isText('caption')).text === CAPTION && r.captionsPlaced === 1, first(outB.pages[6], isText('caption')).text);

  /* the manuscript */
  var secs = outB.contentSections, byId = {};
  secs.forEach(function (s) { byId[s.id] = s; });
  var linked = [];
  outB.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.contentSectionId) linked.push({ p: p, e: e }); }); });
  check('1.4 the manuscript is kept: the book\'s own section stays, the chapters stay, and each filled frame is linked to a section made from its words',
    secs[0].id === 'own1' && secs[0].body === book.contentSections[0].body && outB.chapters.length === book.chapters.length && linked.length === r.framesFilled &&
    linked.every(function (x) { var s = byId[x.e.contentSectionId]; return s && s.body.indexOf(x.e.text.trim()) !== -1; }), { linked: linked.length, filled: r.framesFilled });
  var sampleWords = [];
  makeBook().pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.text && W(e.text).length > 1) sampleWords.push(e.text.trim()); }); });
  check('1.5 …the template\'s sample words never become manuscript, nor running heads; sections keep their page\'s chapter (not all chapter 1)',
    !secs.some(function (s) { return sampleWords.indexOf(s.body.trim()) !== -1 || /RUNNING HEAD/.test(s.body); }) &&
    byId[elOf(outB, first(book.pages[5], isText('body')).id).contentSectionId].chapterId === book.pages[5].chapterId &&
    byId[elOf(outB, first(book.pages[0], isText('display')).id).contentSectionId].chapterId === book.pages[0].chapterId, secs.map(function (s) { return s.kind + ':' + s.chapterId + ':' + s.body.slice(0, 20); }));
  var bodySec = secs.filter(function (s) { return s.kind === 'body' && s.title === 'Grid-scale storage'; })[0];
  check('1.6 the heading and the body text under it are their own sections, the body titled by its heading; body text read on into the next page\'s frame stays one section, linked to both frames',
    secs.some(function (s) { return s.kind === 'heading' && s.body === 'Grid-scale storage'; }) && bodySec && bodySec.body === P1 + '\n\n' + P2 &&
    elOf(outB, first(book.pages[6], isText('body')).id).contentSectionId === bodySec.id && elOf(outB, first(book.pages[5], isText('body')).id).contentSectionId === bodySec.id, bodySec);

  /* new pages */
  var at = E.insertionIndex(book.pages);
  var added = outB.pages.slice(at, at + r.pagesAdded);
  check('1.7 new pages go before the back matter and the back cover (List of works, then the back cover, still last), four for three entries: always in pairs',
    at === 16 && r.pagesAdded === 4 && r.emptyPagesAdded === 1 && outB.pages.length === 22 && outB.pages[20].label === 'List of works' && outB.pages[21].id === 'page_blank_back_cover' &&
    outB.pages.every(function (p, i) { return p.orderIndex === i; }), outB.pages.map(function (p) { return p.label; }));
  var protos = E.bodyPagePrototypes(book), protoRoles = protos.map(function (p) { return p.role; });
  var NOT_PLAIN = ['front_cover', 'inside_front_cover', 'title_page', 'copyright', 'table_of_contents', 'back_cover', 'closing_page', 'acknowledgements',
    'chapter_opener', 'section_divider', 'foreword', 'introduction', 'timeline', 'infographic', 'image_gallery', 'full_bleed_image', 'quote_page'];
  check('1.8 …copies of the book\'s plain body-text pages only (never a cover, title, copyright, contents, back matter, opener, foreword, timeline, chart, gallery or quote page), the one holding most first; an entry with a heading gets a layout with a heading frame',
    protos.length >= 1 && protoRoles.every(function (r0) { return NOT_PLAIN.indexOf(r0) === -1; }) && protos[0].label === 'Essay' &&
    added.slice(0, 3).every(function (p) { return p.role === protos[0].role && p.masterPageId === protos[0].masterPageId; }), { protos: protoRoles, added: added.map(function (p) { return p.role; }) });
  var sampleLeft = [];
  added.forEach(function (p) {
    p.elements.forEach(function (e) {
      if (e.type !== 'text' || e.textRole === 'running_head' || e.textRole === 'folio' || !e.text) return;
      if (E.isPlaceholderText(e.text, ph, e) || sampleWords.indexOf(e.text.trim()) !== -1) sampleLeft.push(p.label + ': ' + e.text.slice(0, 30));
    });
  });
  check('1.9 …every text frame on them is filled or empty: no sample words, nothing duplicated', sampleLeft.length === 0 &&
    W(added.map(function (p) { return p.elements.map(function (e) { return e.type === 'text' && e.textRole !== 'running_head' && e.textRole !== 'folio' ? e.text || '' : ''; }).join(' '); }).join(' ')).join(' ') ===
    W(['Strategic outlook', NEW1, 'Beyond the decade', NEW2, 'The people', NEW3].join(' ')).join(' '), sampleLeft);
  var mastersOk = added.every(function (p) {
    var m = outB.masterPages.filter(function (x) { return x.id === p.masterPageId; })[0];
    return p.elements.every(function (e) { return !e.masterElementId || (m && m.elements.some(function (me) { return me.id === e.masterElementId; })); });
  });
  check('1.10 …with their master page and master frame links kept together (a later master change never duplicates frames)', mastersOk && added.some(function (p) { return p.masterPageId; }));
  var m0 = outB.masterPages.filter(function (m) { return m.id === added.filter(function (p) { return p.masterPageId; })[0].masterPageId; })[0];
  var synced = E.syncMasterChangesAcrossBook(outB, Object.assign({}, m0, { backgroundColor: '#EEEEEE' }));
  var dup = synced.pages.filter(function (p, i) { return p.elements.length !== outB.pages[i].elements.length; });
  var textsSame = synced.pages.every(function (p, i) { return p.elements.every(function (e) { var o = elOf(outB, e.id); return o && o.text === e.text; }); });
  check('1.11 …a master change after the flow keeps every page\'s words and adds no frame', dup.length === 0 && textsSame && synced.pages.filter(function (p) { return p.backgroundColor === '#EEEEEE'; }).length > 0, dup.map(function (p) { return p.label; }));

  /* sample words, running heads, unknown frames */
  var essay = outB.pages[5];
  check('1.12 no sample words left on a page it writes on: the essay\'s byline ("Essay by / Writer name") is emptied; the running head is never written',
    first(essay, isText('subheading')).text === '' && first(essay, function (e) { return e.type === 'header'; }).text === first(book.pages[5], function (e) { return e.type === 'header'; }).text &&
    r.furnitureSkipped === 1 && r.framesCleared >= 1, { byline: first(essay, isText('subheading')).text, cleared: r.framesCleared });
  var schema = E.extractLayoutSchemaForAutoFlow(book, { placeholders: ph });
  var sent = JSON.stringify(schema);
  check('1.13 the frames sent: never a running head, header, footer or page number; sample words marked', !schema.some(function (p) {
    return p.textFrames.some(function (f) { var e = elOf(book, f.elementId); return e.type !== 'text' || e.textRole === 'running_head' || e.textRole === 'folio'; });
  }) && sent.indexOf('{{page}}') === -1 && schema[5].textFrames.every(function (f) { return f.sample; }), schema[5].textFrames);

  /* words placed and not */
  var notPlaced = secs.filter(function (s) { return /^Not placed by Auto-Flow/.test(s.title); })[0];
  check('1.14 the words given are compared with the words placed: the paragraph left out is reported and kept as a "not placed" section, on no page',
    r.wordsNotPlaced === W(MISSING).length && notPlaced && notPlaced.body === MISSING && !notPlaced.assignedPageId && r.summary.indexOf(W(MISSING).length + ' words not placed') !== -1, { n: r.wordsNotPlaced, s: r.summary, np: notPlaced });
  var REST = 'The rest of a long manuscript that one pass could not take.';
  var withRest = E.planAutoFlow(book, planFor(book), { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: SOURCE, unsentText: REST, placeholders: ph, newId: ids });
  check('1.15 …and the text not sent in this pass (more than one pass places) is kept with it', withRest.wordsNotPlaced === W(MISSING).length + W(REST).length &&
    /one pass could not take/.test(withRest.notPlacedText));
  var cut = E.firstPass([P1, P2, NEW1].join('\n\n'), W(P1).length + 5);
  check('1.16 one pass takes up to its word limit, cut at the end of a paragraph; the rest is kept', cut.text === P1 && cut.rest === [P2, NEW1].join('\n\n') && cut.restWords === W(P2).length + W(NEW1).length, cut);

  /* fit */
  var tight = clone(book);
  first(tight.pages[5], isText('body')).heightMm = 10;
  var rf = E.planAutoFlow(tight, planFor(tight), { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: SOURCE, placeholders: ph, fit: fakeFit, newId: ids });
  var ov = rf.overflows.filter(function (o) { return o.elementId === first(tight.pages[5], isText('body')).id; })[0];
  check('1.17 every changed text frame is measured before Apply: words that don\'t fit are listed with their page', ov && ov.pageNumber === 6 && ov.overflowWords === W(P1).length - 10 && /don't fit/.test(rf.summary), rf.overflows);
  var real = E.planAutoFlow(book, planFor(book), { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: SOURCE, placeholders: ph, fit: E.fitTextToFrame, newId: ids });
  check('1.18 …with the real fit (textEngine.fitTextToFrame) a short text fits its frame', real.overflows.length === 0 && real.framesFilled === r.framesFilled, real.overflows);

  /* a Content editor */
  var ce = E.planAutoFlow(book, planFor(book), { imageMode: 'keep_photos', updateDocumentTitle: false, keepFrameNames: true, sourceText: SOURCE, placeholders: ph, newId: ids });
  check('1.19 a Content editor\'s flow, new pages included, is content only by the shared rules', rules.designChanges(book, ce.project).length === 0, rules.designChanges(book, ce.project));

  /* labels */
  var lab = makeBook();
  lab.pages.forEach(function (p, i) { if (i >= 14) p.label = 'Page ' + (i + 1); });
  var rl = E.planAutoFlow(lab, planFor(lab), { imageMode: 'keep_photos', updateDocumentTitle: false, sourceText: SOURCE, placeholders: ph, newId: ids });
  check('1.20 pages labelled with their number keep saying it after pages are put in before them', rl.project.pages[20].label === 'Page 21' && rl.project.pages[21].label === 'Page 22' && rl.project.pages[14].label === 'Page 15',
    rl.project.pages.map(function (p) { return p.label; }).slice(14));
  var single = makeBook(); single.dimensions.spreadMode = 'single';
  check('1.21 a book of single pages gets one page per entry', E.planAutoFlow(single, planFor(single), { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids }).pagesAdded === 3);
})();

/* ---------- 1b the server's side of Auto-Flow ---------- */
(function server() {
  var C = AI.CLEAN['auto-flow-data'];
  var schema = { pagesSchema: [{ pageId: 'p1', textFrames: [{ elementId: 't1' }], imageFrames: [{ elementId: 'i1' }], infographicFrames: [] }] };
  var r = C({ textUpdates: [{ pageId: 'p1', elementId: 't1', text: '## Chapter One\n\n**Storage** is the __backbone__ of the *grid*.\n\n\n\nNext.' }, { pageId: 'p1', elementId: 'i1', text: 'into a photo frame' }],
    imageUpdates: [{ pageId: 'p1', elementId: 'i1', placeholderTitle: 'T', suggestedPhotoBrief: 'B', caption: '**Plate 1** The hall' }], infographicUpdates: [],
    additionalPages: [{ label: 'x', heading: '# Outlook', body: '**Body** text' }, { label: 'empty', heading: '', body: '' }] }, schema);
  check('1b.1 Markdown is taken off every text (shared with edit-text\'s cleaner): heading marks, **bold**, __bold__, *italic*, extra empty lines',
    r.textUpdates.length === 1 && r.textUpdates[0].text === 'Chapter One\n\nStorage is the backbone of the grid.\n\nNext.' && r.additionalPages[0].heading === 'Outlook' &&
    r.additionalPages[0].body === 'Body text' && r.imageUpdates[0].caption === 'Plate 1 The hall', r);
  check('1b.2 a text update for a photo frame is dropped (each kind only for its own frames); an empty new page is dropped', r.textUpdates.every(function (u) { return u.elementId === 't1'; }) && r.additionalPages.length === 1);
  check('1b.3 edit-text still cleans as before', AI.CLEAN['edit-text']({ text: 'Here is the edited text:\n```\nHello **there**\n```' }).text === 'Hello there' &&
    AI.plainWords('A 5 * 3 = 15 sum and a footnote* here') === 'A 5 * 3 = 15 sum and a footnote* here');
  var big = [];
  for (var i = 0; i < 400; i++) big.push({ pageId: 'p' + i, pageNumber: i + 1, label: 'Page ' + i, role: 'editorial_text', textFrames: [{ elementId: 'e' + i, name: new Array(400).join('n'), textRole: 'body', approxWords: 100, currentSnippet: '' }], imageFrames: [], infographicFrames: [] });
  var req = AI.PROMPTS['auto-flow-data']({ rawData: 'Some text', pagesSchema: big });
  var m = /Template Layout Schema:\n([\s\S]*?)\n\nContent/.exec(req.prompt);
  var parsed = null;
  try { parsed = JSON.parse(m[1]); } catch (e) { parsed = null; }
  check('1b.4 a schema too large for one request is cut at whole pages (valid JSON, never a page cut in two), and the model is told only those pages are listed',
    parsed && parsed.length > 0 && parsed.length < 400 && parsed.every(function (p) { return p.textFrames.length === 1; }) && /Only the first \d+ of the book's 400 pages/.test(req.prompt) &&
    E.schemaWithinBudget(big).pages.length === parsed.length, parsed && parsed.length);
  check('1b.5 the model is told: never running heads or page numbers, plain text, captions only from the content', /never write them/.test(req.prompt) && /no Markdown/.test(req.prompt) && /Never write a caption yourself/.test(req.prompt));
})();

/* ---------- 2 master pages keep what their frames hold ---------- */
(function masters() {
  var book = makeBook();
  /* the template marks its own pages' frames as changed on the page; pages made from a master page are not */
  book.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.masterElementId) e.overriddenFromMaster = false; }); });
  var page = book.pages[5], master = book.masterPages.filter(function (m) { return m.id === page.masterPageId; })[0];
  var body = first(page, isText('body')), heading = first(page, isText('heading'));
  body.text = 'Poured words that must survive.'; body.contentSectionId = 's1';
  heading.text = 'A real heading';
  var ids0 = page.elements.map(function (e) { return e.id; }).join();
  var moved = clone(master);
  moved.elements.forEach(function (e) { if (e.id === body.masterElementId) { e.xMm += 7; e.textStyle.fontSizePt = 11.5; } });
  var once = E.applyMasterToPage(page, moved, false, { masters: book.masterPages });
  var b1 = first(once, isText('body'));
  check('2.1 applying a master keeps a frame\'s words, manuscript link and id, and takes the master\'s design (position, style)',
    once.elements.map(function (e) { return e.id; }).join() === ids0 && b1.text === 'Poured words that must survive.' && b1.contentSectionId === 's1' &&
    b1.xMm === first(master, isText('body')).xMm + 7 && b1.textStyle.fontSizePt === 11.5 && first(once, isText('heading')).text === 'A real heading', once.elements.map(function (e) { return e.id; }));
  var twice = E.applyMasterToPage(E.applyMasterToPage(once, moved, false, { masters: book.masterPages }), moved, false, { masters: book.masterPages });
  check('2.2 …re-applying it again and again adds no frame and changes no words', twice.elements.length === page.elements.length && JSON.stringify(twice) === JSON.stringify(once));
  var photoPage = book.pages[8];
  var pm = book.masterPages.filter(function (m) { return m.id === photoPage.masterPageId; })[0];
  var img = first(photoPage, function (e) { return e.type === 'image'; });
  img.image = Object.assign({}, img.image, { src: '/my/photo.jpg', assetId: 'mine', focalX: 20, zoom: 1.4 });
  var pm2 = clone(pm); pm2.elements.forEach(function (e) { if (e.id === img.masterElementId) { e.image.brightness = 90; e.widthMm -= 4; } });
  var pa = E.applyMasterToPage(photoPage, pm2);
  var img2 = elOf({ pages: [pa] }, img.id), mImg = pm.elements.filter(function (e) { return e.id === img.masterElementId; })[0];
  check('2.3 …a photo keeps its picture, library link, crop and focal point; the master\'s photo effects and size apply',
    img2.image.src === '/my/photo.jpg' && img2.image.assetId === 'mine' && img2.image.focalX === 20 && img2.image.zoom === 1.4 && img2.image.brightness === 90 && img2.widthMm === mImg.widthMm - 4, img2);
  var synced = E.syncMasterChangesAcrossBook(book, Object.assign({}, master, { backgroundColor: '#123456' }));
  var sp = synced.pages[5];
  check('2.4 changing a master\'s background keeps every linked page\'s words and frames (it used to wipe poured text)',
    sp.backgroundColor === '#123456' && first(sp, isText('body')).text === 'Poured words that must survive.' && sp.elements.length === page.elements.length &&
    synced.pages.every(function (p, i) { return p.elements.length === book.pages[i].elements.length; }));
  var trimmed = clone(book);
  trimmed.pages[5].elements = trimmed.pages[5].elements.filter(function (e) { return e.textRole !== 'subheading'; });
  var s2 = E.syncMasterChangesAcrossBook(trimmed, Object.assign({}, master, { backgroundColor: '#654321' }));
  check('2.5 a master frame taken off a page is not put back by a master edit; applying the master again on purpose restores it',
    s2.pages[5].elements.length === trimmed.pages[5].elements.length && E.applyMasterToPage(trimmed.pages[5], master).elements.length === trimmed.pages[5].elements.length + 1);
  var fb = makeBook(), fm = fb.masterPages.filter(function (x) { return x.id === fb.pages[5].masterPageId; })[0];
  var mByline = first(fm, isText('subheading'));
  first(fb.pages[5], isText('subheading')).text = mByline.text;          // still the master's own sample words
  first(fb.pages[16], isText('subheading')).text = 'Our own byline';     // someone's words
  var fm2 = clone(fm); first(fm2, isText('subheading')).text = 'New sample byline';
  var follow = E.syncMasterChangesAcrossBook(fb, fm2);
  check('2.6 a page frame still holding the master\'s own words follows a change to them; one with its own words keeps them',
    fb.pages[16].masterPageId === fm.id && first(follow.pages[5], isText('subheading')).text === 'New sample byline' && first(follow.pages[16], isText('subheading')).text === 'Our own byline',
    [first(follow.pages[5], isText('subheading')).text, first(follow.pages[16], isText('subheading')).text]);
  var opener = book.masterPages.filter(function (m) { return /opener/.test(m.id); })[0];
  var switched = E.applyMasterToPage(page, opener, false, { masters: book.masterPages });
  var body3 = switched.elements.filter(function (e) { return e.text === 'Poured words that must survive.'; });
  check('2.7 changing a page\'s master moves its own words into the new master\'s frame of the same kind, keeping the frame id and link to the manuscript; nothing is lost',
    switched.masterPageId === opener.id && body3.length === 1 && body3[0].id === body.id && body3[0].contentSectionId === 's1' && body3[0].masterElementId &&
    opener.elements.some(function (e) { return e.id === body3[0].masterElementId && e.textRole === 'body'; }) &&
    switched.elements.some(function (e) { return e.text === 'A real heading'; }) && !switched.elements.some(function (e) { return e.textRole === 'running_head' && e.masterElementId && e.masterElementId.indexOf('m_text') !== -1; }), switched.elements.map(function (e) { return e.id + ' ' + e.textRole + ' ' + (e.text || '').slice(0, 15); }));
  var legacy = { id: 'lp', orderIndex: 0, label: 'Page 2 (Verso)', role: 'editorial_text', masterPageId: master.id, backgroundColor: master.backgroundColor, elements: clone(master.elements) };
  legacy.elements.forEach(function (e) { if (e.textRole === 'body') e.text = 'Typed into a blank book page.'; });
  var lg = E.applyMasterToPage(legacy, Object.assign({}, master, { backgroundColor: '#000001' }), false, { previous: master });
  check('2.8 a blank book\'s pages (the master\'s frames copied with the master\'s own ids, no link) are not duplicated and keep their words',
    lg.elements.length === master.elements.length && lg.elements.some(function (e) { return e.text === 'Typed into a blank book page.'; }), lg.elements.length);
  var ceBook = makeBook();
  ceBook.contentSections = [{ id: 'c1', title: 'Essay', kind: 'body', body: 'A Content editor poured this essay text.', orderIndex: 0 }];
  var ce = E.planPour(ceBook, { sectionIds: ['c1'], startPageId: ceBook.pages[5].id, fit: fakeFit, placeholders: E.collectPlaceholderTexts(ceBook, TEMPLATES), markOverridden: false }).project;
  var ceSynced = E.syncMasterChangesAcrossBook(ce, Object.assign({}, ce.masterPages.filter(function (m) { return m.id === ce.pages[5].masterPageId; })[0], { backgroundColor: '#FAFAFA' }));
  check('2.9 a Content editor\'s pour (no frame marked as changed) survives a Designer\'s master edit', first(ceSynced.pages[5], isText('body')).text === 'A Content editor poured this essay text.' &&
    first(ceSynced.pages[5], isText('body')).contentSectionId === 'c1');
})();

/* ---------- 3 the pour ---------- */
(function pour() {
  var book = makeBook(), ph = E.collectPlaceholderTexts(book, TEMPLATES);
  book.contentSections = [
    { id: 'a', title: 'Essay', kind: 'body', body: 'First part of the essay.', orderIndex: 0 },
    { id: 'b', title: 'A subheading', kind: 'subheading', body: 'A turn in the argument', orderIndex: 1 },
    { id: 'c', title: 'More', kind: 'body', body: 'The essay goes on after its subheading.', orderIndex: 2 },
  ];
  var plan = E.planPour(book, { sectionIds: ['a', 'b', 'c'], startPageId: book.pages[5].id, fit: fakeFit, placeholders: ph });
  var p5 = plan.project.pages[5];
  check('3.1 a heading frame the pour passes over keeps no sample words: the essay\'s heading ("On the work") and byline are emptied, so they don\'t print',
    first(p5, isText('heading')).text === '' && first(p5, isText('subheading')).text === '' && plan.framesCleared === 2 && /sample words taken out of 2 frames/.test(plan.summary), plan.summary);
  check('3.2 a subheading in the middle of a chapter is set as its own paragraph of the body text, not sent to the next page\'s heading frame (which left the body half empty)',
    first(p5, isText('body')).text === 'First part of the essay.\n\nA turn in the argument\n\nThe essay goes on after its subheading.' && plan.subheadingsInBody === 1 &&
    plan.placements.filter(function (x) { return x.sectionId === 'b'; })[0].inBody === true, first(p5, isText('body')).text);
  var atStart = E.planPour(book, { sectionIds: ['b', 'c'], startPageId: book.pages[5].id, fit: fakeFit, placeholders: ph });
  check('3.3 …a subheading with no body text before it goes into the heading frame as before', first(atStart.project.pages[5], isText('heading')).text === 'A turn in the argument');
  var keep = clone(book); first(keep.pages[5], isText('heading')).text = 'Someone wrote this heading';
  var kp = E.planPour(keep, { sectionIds: ['a'], startPageId: keep.pages[5].id, fit: fakeFit, placeholders: ph });
  check('3.4 …a heading someone wrote is never emptied', first(kp.project.pages[5], isText('heading')).text === 'Someone wrote this heading');

  /* pairs after the facing page, and labels */
  var long = makeBook();
  var lb = first(long.pages[5], isText('body'));
  long.contentSections = [{ id: 'L', title: 'Long', kind: 'body', body: new Array(lb.heightMm + 30).join('word '), orderIndex: 0 }];
  long.pages.forEach(function (p, i) { p.label = 'Page ' + (i + 1); });
  var only5 = clone(long);
  only5.pages.forEach(function (p, i) { if (i !== 5) p.elements.forEach(function (e) { if (e.textRole === 'body') e.text = 'Real words here already'; }); });
  var lp = E.planPour(only5, { sectionIds: ['L'], startPageId: only5.pages[5].id, fit: fakeFit, placeholders: ph, addPagesFrom: 'page:' + only5.pages[5].id, newId: ids });
  check('3.5 pages are added two at a time, after the facing page of a left-hand page (page 6 faces 7), and every later page keeps its number label',
    lp.pagesAdded === 2 && lp.addedAfterPageNumber === 7 && lp.project.pages.length === 20 && lp.project.pages[7].label === 'Page 8' && lp.project.pages[8].label === 'Page 9' &&
    lp.project.pages[9].label === 'Page 10' && lp.project.pages[19].label === 'Page 20' && lp.project.pages[6].id === only5.pages[6].id, lp.project.pages.map(function (p) { return p.label; }));
  check('3.6 …the second page of the pair is empty (no sample words), and by the shared rules the pour is content only', lp.project.pages[8].elements.every(function (e) {
    return e.type !== 'text' || e.textRole === 'running_head' || e.textRole === 'folio' || e.text === ''; }) && rules.designChanges(only5, lp.project).length === 0, rules.designChanges(only5, lp.project));
  check('3.7 the spread rules: a left-hand page goes on to its facing page, the cover and a right-hand page stand, never past the back cover',
    E.spreadEndIndex(long.pages, 5, true) === 6 && E.spreadEndIndex(long.pages, 6, true) === 6 && E.spreadEndIndex(long.pages, 0, true) === 0 && E.spreadEndIndex(long.pages, 5, false) === 5 &&
    E.spreadEndIndex([{ role: 'front_cover' }, { role: 'editorial_text' }, { role: 'back_cover' }], 1, true) === 1);
})();

/* ---------- 4 Continue on the next page ---------- */
(function cont() {
  var book = makeBook();
  var p = book.pages[5], el = first(p, isText('body'));
  el.text = new Array(301).join('word ').trim();
  el.contentSectionId = 'sx';
  var split = function (e) { var r = fakeFit(e, e.text); return { fittingText: r.fittingText, continuationText: r.rest }; };
  var n = 0, newId = function (pre) { return 'C' + pre + '_' + (++n); };
  var r = E.continueOnNextPage(book, p.id, el.id, { split: split, newId: newId, placeholders: E.collectPlaceholderTexts(book, TEMPLATES) });
  var nb = r.project;
  check('4.1 one change for both roles: one book comes back (one Undo, one save), the frame keeps what fits and the rest goes on',
    r.ok && nb && W(elOf(nb, el.id).text).length === Math.floor(el.heightMm) && r.pagesAdded >= 0, r.message);
  /* page 7 (Essay with photograph) has a body frame with sample words: it is used */
  check('4.2 …into the next page\'s body frame still holding sample words, linked to the same manuscript section', r.pagesAdded === 0 && r.pageId === book.pages[6].id &&
    W(elOf(nb, r.elementId).text).length === 300 - Math.floor(el.heightMm) && elOf(nb, r.elementId).contentSectionId === 'sx', r);
  var full = clone(book); first(full.pages[6], isText('body')).text = 'Someone else\'s words already here.';
  var r2 = E.continueOnNextPage(full, p.id, el.id, { split: split, newId: newId });
  var a = r2.project.pages[6], b = r2.project.pages[7];
  check('4.3 with no free frame there, a pair of pages goes in after this one: the first with the same frame holding the rest, the second with it empty, so every later page keeps its side',
    r2.ok && r2.pagesAdded === 2 && r2.project.pages.length === 20 && a.id === r2.pageId && W(elOf(r2.project, r2.elementId).text).length === 300 - Math.floor(el.heightMm) &&
    b.elements.filter(function (e) { return e.type === 'text' && e.textRole === 'body'; })[0].text === '' && r2.project.pages[8].id === full.pages[6].id &&
    !a.elements.some(function (e) { return e.type === 'image'; }) && a.elements.some(function (e) { return e.type === 'header'; }) && a.masterPageId === p.masterPageId, r2.project.pages.map(function (x) { return x.label; }));
  check('4.4 …which the shared rules accept from a Content editor (the frame keeps its name, style and master link)', rules.designChanges(full, r2.project).length === 0, rules.designChanges(full, r2.project));
  var again = clone(r2.project);
  first(again.pages[6], isText('body')).text = new Array(301).join('more ').trim();
  var r3 = E.continueOnNextPage(again, again.pages[6].id, first(again.pages[6], isText('body')).id, { split: split, newId: newId });
  check('4.5 continuing again fills the empty frame of the pair instead of adding more pages', r3.ok && r3.pagesAdded === 0 && r3.pageId === again.pages[7].id, r3.message);
  var single = clone(full); single.dimensions.spreadMode = 'single';
  check('4.6 a book of single pages gets one page', E.continueOnNextPage(single, p.id, el.id, { split: split, newId: newId }).pagesAdded === 1);
  var short = clone(book); first(short.pages[5], isText('body')).text = 'Two words';
  check('4.7 nothing to split: no change and a plain reason', !E.continueOnNextPage(short, p.id, el.id, { split: E.splitOverflowTextForContinuation }).ok);
})();

/* ---------- 5 manuscript import ---------- */
(async function manuscripts() {
  try { await manuscriptChecks(); } catch (err) { check('5 the manuscript checks ran', false, String(err && err.stack || err)); }
  done();
})();
async function manuscriptChecks() {
  var JSZip = require('jszip');
  var docx = new JSZip();
  function para(style, text, list) {
    return '<w:p><w:pPr>' + (style ? '<w:pStyle w:val="' + style + '"/>' : '') + (list ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '') + '</w:pPr><w:r><w:t>' + text + '</w:t></w:r></w:p>';
  }
  docx.file('word/document.xml', '<w:document><w:body>' + para('Title', 'The Book') + para('Heading1', 'Chapter One') + para('', 'A body paragraph that ends.') +
    para('Heading2', 'A section within') + para('', 'First item', true) + para('ListParagraph', 'Second item') + para('Caption', 'Plate 1 — The hall at dusk') +
    para('Heading3', 'Deeper still') + para('', 'Short line no stop') + '</w:body></w:document>');
  var r = await API.docxText(await docx.generateAsync({ type: 'nodebuffer' }));
  var secs = API.splitManuscript(r.text, 'Doc.docx', r.blocks);
  check('5.1 Word: Title and Heading 1 are headings, Heading 2 and below subheadings, Caption a caption; a list stays, one item a line; nothing else guessed',
    secs.map(function (s) { return s.kind; }).join() === 'heading,heading,body,subheading,body,caption,subheading,body' && secs[4].body === 'First item\nSecond item' &&
    secs[5].body === 'Plate 1 — The hall at dusk' && secs[3].title === 'A section within', secs.map(function (s) { return s.kind + ':' + s.body; }));
  var plain = API.splitManuscript('Chapter One\n\nThe first paragraph ends here.\n\nA quieter turn\n\nMore of the chapter follows.\n\nPlate 4 — The courtyard at dusk\n\nFig. 2 Plan of the house\n\n“A quote stands alone.”\n\nTHE NEXT PART', 'x.txt');
  check('5.2 plain text: a caption by its opening words (it used to become a heading), a short line between body paragraphs a subheading, a chapter line or capitals a heading',
    plain.map(function (s) { return s.kind; }).join() === 'heading,body,subheading,body,caption,caption,quote,heading', plain.map(function (s) { return s.kind; }));

  /* a PDF's text, as pdf.js gives it: loose leading (16 pt lines), a paragraph gap of 30 pt, a running head and page number on each page, a sentence over the page break */
  function pg(lines) { return lines.map(function (l) { return { str: l[1], y: l[0], height: 10, hasEOL: true }; }); }
  var pages = [
    pg([[800, 'MERIDIAN ANNUAL REPORT'], [760, 'The first paragraph runs over'], [744, 'two loosely set lines.'], [714, 'A second paragraph starts after a gap and'], [698, 'carries on to the foot of the page where its sentence'], [40, '1']]),
    pg([[800, 'MERIDIAN ANNUAL REPORT'], [760, 'goes on at the top of the next page.'], [730, 'A new paragraph here.'], [714, 'Its second line.'], [40, '2']]),
    pg([[800, 'MERIDIAN ANNUAL REPORT'], [760, 'Last page text ends.'], [40, 'Page 3']]),
  ];
  var text = E.pdfItemsToText(pages);
  check('5.3 a PDF: paragraphs from the page\'s own line spacing (loose lines stay one paragraph), running heads and page numbers left out, a sentence over a page break joined',
    text === 'The first paragraph runs over two loosely set lines.\n\nA second paragraph starts after a gap and carries on to the foot of the page where its sentence goes on at the top of the next page.\n\nA new paragraph here. Its second line.\n\nLast page text ends.', text);
  var ends = E.pdfItemsToText([pg([[760, 'A page that ends a sentence.']]), pg([[760, 'And a new paragraph on the next.']])]);
  check('5.4 …a page whose last line ends a sentence starts a new paragraph on the next page', ends === 'A page that ends a sentence.\n\nAnd a new paragraph on the next.', ends);
}

/* ---------- 6 Put into a frame on this page ---------- */
(function assign() {
  var book = makeBook(), ph = E.collectPlaceholderTexts(book, TEMPLATES);
  var page = clone(book.pages[5]);
  var choice = E.chooseAssignFrame(page, { kind: 'body', body: 'Section words.' }, { placeholders: ph, fit: fakeFit });
  check('6.1 a section goes into a free frame of its kind (the body frame with sample words), never a running head', choice.frame && choice.frame.textRole === 'body' && choice.replacesWords === 0);
  var heads = { id: 'h', elements: [{ id: 'rh', type: 'header', textRole: 'running_head', text: 'RUN', xMm: 0, yMm: 0, widthMm: 10, heightMm: 5, hidden: false }, { id: 'fo', type: 'text', textRole: 'folio', text: '{{page}}', xMm: 0, yMm: 9, widthMm: 10, heightMm: 5, hidden: false }] };
  check('6.2 …a page with only a running head and a page number has no frame for it', E.chooseAssignFrame(heads, { kind: 'body', body: 'x' }).frame === null);
  first(page, isText('body')).text = 'Words a person wrote in this frame.';
  var c2 = E.chooseAssignFrame(page, { kind: 'body', body: new Array(400).join('w ') }, { placeholders: ph, fit: fakeFit });
  check('6.3 …a frame with someone\'s words is offered only with the count of words it would write over (the editor asks first), and the words that would not fit are counted',
    c2.frame && c2.replacesWords === 7 && c2.overflowWords > 0, c2);
  var b2 = clone(book);
  b2.contentSections = [{ id: 'old', title: 'Old', kind: 'body', body: 'Old words', orderIndex: 0, assignedPageId: b2.pages[5].id, assignedElementId: first(b2.pages[5], isText('body')).id },
    { id: 'new', title: 'New', kind: 'body', body: 'New words for the frame', orderIndex: 1 }];
  first(b2.pages[5], isText('body')).contentSectionId = 'old';
  var assigned = E.assignSectionToFrame(b2, 'new', b2.pages[5].id, first(b2.pages[5], isText('body')).id);
  check('6.4 putting a section in links the frame to it, and the section it held before is marked as not placed', first(assigned.pages[5], isText('body')).contentSectionId === 'new' &&
    assigned.contentSections[1].assignedElementId === first(b2.pages[5], isText('body')).id && !assigned.contentSections[0].assignedPageId);
})();

/* ---------- 7 chart rows ---------- */
(function charts() {
  var t = E.parseChartTable('Region\tShare\tYear\nWest India\t38%\t2026\nIberia\t27%\t2026\nNotes only\t—');
  check('7.1 a table copied from a spreadsheet: the header row found, values with their unit, a year kept, a row without a number left out and counted',
    t.header && t.header[0] === 'Region' && t.items.length === 2 && t.items[0].label === 'West India' && t.items[0].value === 38 && t.items[0].unit === '%' && t.items[0].yearOrStep === '2026' && t.skipped === 1, t);
  var c = E.parseChartTable('"Solar, wind",74,%,Share of the fleet\nStorage,"1,420",MWh,Commissioned in 2026\nLoss,(12)');
  check('7.2 CSV: quoted commas, thousands separators, a unit column (every cell a unit), a note, and a figure in brackets as a minus', c.items.length === 3 && c.items[0].label === 'Solar, wind' && c.items[0].value === 74 &&
    c.items[0].unit === '%' && c.items[0].description === 'Share of the fleet' && c.items[1].value === 1420 && c.items[1].unit === 'MWh' && c.items[1].description === 'Commissioned in 2026' &&
    c.items[2].value === -12 && !c.header, c);
  check('7.3 the rows a chart kind draws: gauges and SWOT 4, maps 5, pillars 3, bars every row', E.chartItemLimit('radial_gauges') === 4 && E.chartItemLimit('swot_matrix') === 4 &&
    E.chartItemLimit('india_map_data') === 5 && E.chartItemLimit('esg_pillars') === 3 && E.chartItemLimit('horizontal_bars') === null);
  var svg = E.renderInfographicToSvgString({ templateId: 't', variant: 'radial_gauges', title: 'T', subtitle: '', categoryLabel: '', sourceNote: '', fontFamily: 'Lora', backgroundColor: '#fff', textColor: '#000',
    accentColor: '#a00', secondaryColor: '#0a0', showLegend: true, showValues: true, items: [{ id: '1', label: 'A label far too long for a gauge', value: 10 }, { id: '2', label: 'B', value: 20 }] }, 640, 420);
  check('7.4 a label cut to fit ends with "…" so the cut shows', svg.indexOf('A label far too l…') !== -1 && E.cut('Short', 10) === 'Short' && E.cut('Exactly ten', 11) === 'Exactly ten', svg.match(/A label[^<]*/));
})();

/* ---------- text for the tests below: plain sentences, the same every run ---------- */
var LEXICON = ('the river light dyer cloth colour indigo stone studio painter village morning water season market loom thread pigment ' +
  'courtyard window teacher student gallery canvas temple harvest monsoon evening memory family workshop brush paper').split(' ');
function sentence(seed, n) {
  var w = [];
  for (var i = 0; i < n; i++) w.push(LEXICON[(seed * 7 + i * 13 + (seed % 5) * i) % LEXICON.length]);
  w[0] = w[0].charAt(0).toUpperCase() + w[0].slice(1);
  return w.join(' ') + '.';
}
function paragraph(seed, words) {
  var out = [], n = 0, k = 0;
  while (n < words) { var len = Math.min(8 + ((seed + k) % 9), words - n); if (len < 3) len = 3; out.push(sentence(seed * 31 + k, len)); n += len; k++; }
  return out.join(' ');
}
function wordsOf(t) { return W(t).length; }

/* ---------- 8 Auto-Flow by reference (B3) ---------- */
var LEGACY = 'tpl_premium_legacy_monograph';
function legacyBook() { return E.createProjectFromBookTemplate(LEGACY); }
var LEGACY_TEMPLATES = [{ name: legacyBook().designSystem.sourceTemplateName, buildPages: function () { return legacyBook().pages; } }];
function frameOf(book, id) { return elOf(book, id); }

(function byReference() {
  /* 8.1 the blocks */
  var LONGP = paragraph(3, 312);
  var RAW = ['Kamala Iyer: Rivers of Colour', 'Introduction', paragraph(1, 60), 'Early years', LONGP, '“Colour is a kind of weather,” she said.', 'Plate 4 — The river at dusk, 1986', paragraph(2, 40)].join('\n\n');
  var blocks = E.flowBlocksOf(RAW);
  var kinds = blocks.map(function (b) { return b.kind + (b.cont ? '+' : ''); }).join();
  check('8.1 the text as numbered blocks, the manuscript import\'s own kinds: headings, a subheading between body paragraphs, a quote, a caption; a paragraph of 312 words in parts at sentence ends, marked as going on',
    kinds === 'heading,heading,body,subheading,body,body+,body+,quote,caption,body' && blocks.every(function (b, i) { return b.id === 'b' + (i + 1) && b.words === wordsOf(b.text); }) &&
    E.textOfBlocks(blocks.slice(4, 7)) === LONGP && blocks.slice(4, 7).every(function (b) { return b.words >= 30 && b.words <= 200; }), kinds);
  var known = new Map([[E.kindKey('Introduction'), 'subheading'], [E.kindKey('Early years'), 'heading']]);
  check('8.1b …a kind a Word file gave (its styles) wins over a guess', E.flowBlocksOf(RAW, known).map(function (b) { return b.kind; }).slice(0, 4).join() === 'heading,subheading,body,heading');
  var lines = E.flowBlocksOf('EXECUTIVE SUMMARY\n' + paragraph(4, 45) + '\n\nKey figures\n- Solar: 74%\n- Storage: 62%');
  check('8.1c a heading on the line before its paragraph is its own block; a list of short lines stays one block, its lines kept',
    lines.length === 3 && lines[0].text === 'EXECUTIVE SUMMARY' && lines[0].kind === 'heading' && lines[1].kind === 'body' && lines[2].text === 'Key figures\n- Solar: 74%\n- Storage: 62%', lines);

  /* 8.2 the words exactly */
  var UNI = ['कमला अय्यर: नदी के रंग', 'Café “Kaveri” — the dyers’ ‘blue’ hour…  two spaces,\ta tab and a no-break space.',
    'Ground pigments\n• Indigo from Tamil Nadu\n• Turmeric, 2 kg\n1. Mix\n2. Wait', LONGP, 'Last line with an emoji 🎨 and 50%.'];
  var ub = E.flowBlocksOf(UNI.join('\n\n'));
  var book = legacyBook(), ph = E.collectPlaceholderTexts(book, LEGACY_TEMPLATES);
  var essay = book.pages[7], essayBody = first(essay, isText('body')), essayHead = first(essay, isText('heading'));
  var allIds = ub.map(function (b) { return b.id; });
  var r = E.planAutoFlow(book, { summary: 's', textUpdates: [{ pageId: essay.id, elementId: essayHead.id, blockIds: ['b1'] }, { pageId: essay.id, elementId: essayBody.id, blockIds: allIds.slice(1).reverse() }],
    imageUpdates: [], infographicUpdates: [], additionalPages: [] }, { blocks: ub, imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids });
  check('8.2 the words put in are the blocks\' own words exactly (Devanagari, curly quotes, an em dash, two spaces, a tab, a no-break space, a list\'s line breaks, an emoji), a paragraph break between blocks, a long paragraph\'s parts joined as they were, in the order of the text whatever order the answer gave',
    frameOf(r.project, essayHead.id).text === UNI[0] && frameOf(r.project, essayBody.id).text === UNI.slice(1).join('\n\n') && r.wordsNotPlaced === 0 && r.smallDifferences === 0 &&
    r.wordsGiven === ub.reduce(function (a, b) { return a + b.words; }, 0), frameOf(r.project, essayBody.id).text);

  /* 8.3 the request and the prompt */
  var schema = E.extractLayoutSchemaForAutoFlow(book, { placeholders: ph });
  var req = { blocks: E.blocksForRequest(ub), preserveExactText: true, autoExtendPages: true, projectTitle: 'Legacy', pagesSchema: E.schemaWithinBudget(schema).pages };
  var asked = AI.PROMPTS['auto-flow-data'](req);
  var listed = asked.prompt.split('Blocks (place ALL of them; one per line):\n')[1].split('\n').map(function (l) { return JSON.parse(l); });
  check('8.3 by reference the blocks are sent as { id, kind, words, text } (a part that goes on marked), listed one per line as JSON so their own line breaks and quotation marks stay; the prompt says never to write the words, and never to invent facts',
    req.blocks.every(function (b, i) { return Object.keys(b).join() === (ub[i].cont ? 'id,kind,words,text,cont' : 'id,kind,words,text') && b.text === ub[i].text; }) &&
    listed.length === ub.length && listed.every(function (o, i) { return o.id === ub[i].id && o.text === ub[i].text && o.kind === ub[i].kind; }) &&
    /PLACE BY REFERENCE: you never write, copy, shorten or change the person's words/.test(asked.prompt) && /Never use a block twice/.test(asked.prompt) &&
    /Never invent facts, statistics/.test(asked.prompt) && /never write them/.test(asked.prompt) && asked.schema === AI.FLOW_BY_REFERENCE_SCHEMA && !(asked.opts && asked.opts.route), listed.length);
  var RS = AI.FLOW_BY_REFERENCE_SCHEMA.properties;
  check('8.3b the answer\'s shape: block ids for text frames, captions and new pages; never the words (no text, caption, heading or body field)',
    Object.keys(RS.textUpdates.items.properties).join() === 'pageId,elementId,blockIds' && RS.textUpdates.items.properties.blockIds.type === 'ARRAY' && RS.textUpdates.items.properties.blockIds.items.type === 'STRING' &&
    'captionBlockId' in RS.imageUpdates.items.properties && !('caption' in RS.imageUpdates.items.properties) && 'blockIds' in RS.additionalPages.items.properties &&
    !('body' in RS.additionalPages.items.properties) && !('heading' in RS.additionalPages.items.properties) && 'titleBlockId' in RS && !('documentTitle' in RS) &&
    RS.infographicUpdates === AI.SCHEMAS['auto-flow-data'].properties.infographicUpdates, Object.keys(RS));
  var textAsked = AI.PROMPTS['auto-flow-data']({ rawData: 'Some words.', blocks: req.blocks, preserveExactText: false, pagesSchema: [] });
  check('8.3c when ETB2B AI may rewrite, the words are sent and written back, on a route with room for them; the editor sends a pass of about 3,000 words',
    textAsked.opts && textAsked.opts.route === 'books-auto-flow-text' && !textAsked.schema && /Content \(flow ALL of this\)/.test(textAsked.prompt) && E.TEXT_PASS_WORDS === 3000 &&
    E.firstPass(paragraph(9, 3500) + '\n\n' + paragraph(10, 400), E.TEXT_PASS_WORDS).restWords > 0);
  var LLM_SRC = require('fs').readFileSync(path.join(__dirname, 'llm.js'), 'utf8');
  check('8.3d the model profiles: by reference 16,000 tokens (a live answer used 7.8k, 30 Nov), rewriting 16,000; both 200 s, in plain mode',
    /'books-auto-flow': \{ model: CLAUDE_SONNET, effort: 'low', timeoutMs: 200000, maxOutputTokens: 16000, plain: true \}/.test(LLM_SRC) &&
    /'books-auto-flow-text': \{ model: CLAUDE_SONNET, effort: 'low', timeoutMs: 200000, maxOutputTokens: 16000, plain: true \}/.test(LLM_SRC));
  var bad = AI.flowBlocks([{ id: 'b1', kind: 'heading', text: 'A' }, { id: 'b1', text: 'again' }, { id: 'x2', text: 'no' }, { id: 'b0', text: 'no' }, { id: 'b3', kind: 'poem', text: 'kept as body' }, { id: 'b4', text: '   ' }]);
  var many = [];
  for (var i = 1; i <= AI.MAX_FLOW_BLOCKS + 1; i++) many.push({ id: 'b' + i, text: 'w' });
  check('8.3e the server checks the blocks: ids b1, b2… each once, a known kind (else body), no empty block; too many blocks or too much text is 413 "flow it in parts"; none is 400',
    bad.blocks.map(function (b) { return b.id + ':' + b.kind; }).join() === 'b1:heading,b3:body' &&
    AI.PROMPTS['auto-flow-data']({ blocks: many, pagesSchema: [] }).status === 413 && /in parts/.test(AI.PROMPTS['auto-flow-data']({ blocks: many, pagesSchema: [] }).error) &&
    AI.PROMPTS['auto-flow-data']({ blocks: [{ id: 'b1', text: new Array(AI.MAX_FLOW_CHARS + 2).join('a') }], pagesSchema: [] }).status === 413 &&
    AI.PROMPTS['auto-flow-data']({ blocks: [], pagesSchema: [] }).status === 400, bad);

  /* 8.4 the server's clean */
  var sb = [1, 2, 3, 4, 5, 6, 7].map(function (n) { return { id: 'b' + n, kind: 'body', words: 2, text: 'Block ' + n }; });
  var sch = [{ pageId: 'p1', textFrames: [{ elementId: 't1' }, { elementId: 't2' }], imageFrames: [{ elementId: 'i1' }], infographicFrames: [] },
    { pageId: 'p2', textFrames: [{ elementId: 't3' }], imageFrames: [{ elementId: 'i2' }], infographicFrames: [] }];
  var cl = AI.CLEAN['auto-flow-data']({ titleBlockId: 'b1', subtitleBlockId: 'b99', summary: 'Placed.',
    textUpdates: [{ pageId: 'p2', elementId: 't3', blockIds: ['b3', 'b4'] }, { pageId: 'p1', elementId: 't1', blockIds: ['b1'] },
      { pageId: 'p1', elementId: 't2', blockIds: ['b3', 'b2', 'b2', 'b77', 'x', null] }, { pageId: 'p1', elementId: 'made-up', blockIds: ['b5'] },
      { pageId: 'p1', elementId: 'i1', blockIds: ['b5'] }, { pageId: 'p1', elementId: 't1', blockIds: ['b6'] }, { pageId: 'p2', elementId: 't3', blockIds: ['b9'] }],
    imageUpdates: [{ pageId: 'p1', elementId: 'i1', placeholderTitle: 'T', suggestedPhotoBrief: 'B', captionBlockId: 'b2' }, { pageId: 'p2', elementId: 'i2', placeholderTitle: 'T2', suggestedPhotoBrief: 'B2', captionBlockId: 'b5' }],
    infographicUpdates: [], additionalPages: [{ label: 'More', blockIds: ['b4', 'b5', 'b7'] }, { label: 'Nothing new', blockIds: ['b1', 'b2'] }] },
    { blocks: sb, preserveExactText: true, pagesSchema: sch });
  var claims = [];
  cl.textUpdates.forEach(function (u) { claims.push.apply(claims, u.blockIds); });
  cl.imageUpdates.forEach(function (u) { if (u.captionBlockId) claims.push(u.captionBlockId); });
  cl.additionalPages.forEach(function (p) { claims.push.apply(claims, p.blockIds); });
  check('8.4 the server keeps only frames the request listed and blocks it sent, each block in ONE place: the first in reading order (page 1\'s frames before page 2\'s, whatever order the answer gave), a frame\'s blocks in the order of the text, two entries for one frame as one; a caption or new page whose blocks are taken is dropped',
    cl.mode === 'blocks' && JSON.stringify(cl.textUpdates) === JSON.stringify([{ pageId: 'p1', elementId: 't1', blockIds: ['b1', 'b6'] }, { pageId: 'p1', elementId: 't2', blockIds: ['b2', 'b3'] }, { pageId: 'p2', elementId: 't3', blockIds: ['b4'] }]) &&
    !('captionBlockId' in cl.imageUpdates[0]) && cl.imageUpdates[1].captionBlockId === 'b5' && JSON.stringify(cl.additionalPages.map(function (p) { return [p.label, p.blockIds]; })) === JSON.stringify([['More', ['b7']]]) &&
    cl.titleBlockId === 'b1' && !('subtitleBlockId' in cl) && claims.length === new Set(claims).size && claims.length === 7, cl);
  var none = AI.CLEAN['auto-flow-data']({ summary: 'x', textUpdates: [{ pageId: 'p1', elementId: 't1', blockIds: ['b99'] }], imageUpdates: [], infographicUpdates: [], additionalPages: [] },
    { blocks: sb, preserveExactText: true, pagesSchema: sch });
  check('8.4b an answer that places none of the blocks is a failed call, said as one (never an empty plan)', none.code === 'ai-empty' && none.retryable === true && /placed none of your text/.test(none.error), none);

  /* 8.5–8.6 a stubbed answer through the server's clean and applyAutoFlowPlanToProject, on the QA's Legacy Monograph */
  var MS = ['A Legacy in Colour', 'Foreword', paragraph(11, 90), paragraph(12, 70), 'Chapter One: The Founding Years', paragraph(13, 120), paragraph(14, 80),
    'Above: the first workshop by the river, 1952.', '“We built things slowly, so they would last.”', 'Chapter Two: Growth', paragraph(15, 110), paragraph(16, 95),
    'Chapter Three: Today', paragraph(17, 100), paragraph(18, 60), 'A note left out by the answer, which must come back as not placed.'].join('\n\n');
  var fb = E.flowBlocksOf(MS);
  var bookB = legacyBook(), phB = E.collectPlaceholderTexts(bookB, LEGACY_TEMPLATES), P = bookB.pages;
  var id = function (k) { return fb[k - 1].id; };
  var foreword = P[4], archive = P[8], essayB = P[7];
  var stub = {
    titleBlockId: id(1), summary: 'The foreword and the first chapter go into the book\'s pages; chapters two and three on new pages.',
    textUpdates: [
      { pageId: foreword.id, elementId: first(foreword, isText('heading')).id, blockIds: [id(2)] },
      { pageId: foreword.id, elementId: first(foreword, isText('body')).id, blockIds: [id(3), id(4)] },
      { pageId: essayB.id, elementId: first(essayB, isText('heading')).id, blockIds: [id(5)] },
      { pageId: essayB.id, elementId: first(essayB, isText('body')).id, blockIds: [id(6), id(7)] },
      { pageId: essayB.id, elementId: first(essayB, function (e) { return e.type === 'header' && /Era/.test(e.name); }).id, blockIds: [id(16)] },   // a running head: never
      { pageId: 'made-up', elementId: 'made-up', blockIds: [id(16)] },
    ],
    imageUpdates: [{ pageId: archive.id, elementId: first(archive, function (e) { return e.type === 'image'; }).id, placeholderTitle: 'The first workshop', suggestedPhotoBrief: 'The workshop by the river in 1952', captionBlockId: id(8) },
      { pageId: bookB.cover.outside.id, elementId: first(bookB.cover.outside, function (e) { return e.type === 'image'; }).id, placeholderTitle: 'Cover', suggestedPhotoBrief: 'The river at dawn' }],
    infographicUpdates: [],
    additionalPages: [{ label: 'Growth', blockIds: [id(10), id(11), id(12)] }, { label: 'Today', blockIds: [id(13), id(14), id(15)] }],
  };
  var reqB = { blocks: E.blocksForRequest(fb), preserveExactText: true, autoExtendPages: true, projectTitle: bookB.name, pagesSchema: E.schemaWithinBudget(E.extractLayoutSchemaForAutoFlow(bookB, { placeholders: phB })).pages };
  var plan = AI.CLEAN['auto-flow-data'](stub, reqB);
  var seqId = function () { var k = 0; return function (p) { return 'R' + p + '_' + (++k); }; };
  var opts = { blocks: fb, imageMode: 'keep_photos', updateDocumentTitle: true, placeholders: phB, fit: fakeFit, newId: seqId() };
  var res = E.planAutoFlow(bookB, plan, opts);
  var applied = E.applyAutoFlowPlanToProject(bookB, plan, Object.assign({}, opts, { newId: seqId() }));
  /* every paragraph of every text frame in the book (a running head repeating a chapter's name is checked in 8.5b) */
  var paras = [];
  applied.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.type === 'text' && e.textRole !== 'running_head') paras.push.apply(paras, String(e.text || '').split('\n\n')); }); });
  var counts = fb.map(function (b) { return paras.filter(function (x) { return x === b.text; }).length; });
  var notRef = [fb[0], fb[8], fb[15]];   // the title (the book's name, on no page), the quote, and the note left out
  check('8.5 a stubbed answer end to end (the server\'s clean, then applyAutoFlowPlanToProject): every block placed is in the book exactly once and word for word; the running head named is never written; the book is named from the title block',
    JSON.stringify(applied) === JSON.stringify(res.project) && fb.every(function (b, k) { return counts[k] === (notRef.indexOf(b) !== -1 ? 0 : 1); }) &&
    first(applied.pages[7], function (e) { return e.type === 'header' && /Era/.test(e.name); }).text === first(essayB, function (e) { return e.type === 'header' && /Era/.test(e.name); }).text &&
    applied.name === 'A Legacy in Colour' && first(applied.pages[8], isText('caption')).text === fb[7].text && res.captionsPlaced === 1, { counts: counts, name: applied.name });
  var atB = E.insertionIndex(bookB.pages), newB = applied.pages.slice(atB, atB + res.pagesAdded);
  var eraOf = function (p) { var e = first(p, function (x) { return x.type === 'header' && /Era/.test(x.name); }); return e && e.text; };
  check('8.5b small fixes (4 Dec 2026): each new page\'s running head names the chapter it holds ("Chapter Two: Growth", then chapter three, already named so), not the chapter of the page before it',
    newB.length >= 2 && eraOf(newB[0]) === 'Chapter Two: Growth' && String(eraOf(newB[1])).toLowerCase() === 'chapter three: today', newB.map(eraOf));
  var np = applied.contentSections.filter(function (x) { return /^Not placed by Auto-Flow/.test(x.title); })[0];
  check('8.6 the words not placed are exactly the blocks not placed (the title block names the book but is on no page), kept in the manuscript as one section, with nothing counted as "differing here and there"',
    res.wordsNotPlaced === notRef[0].words + notRef[1].words + notRef[2].words && res.notPlacedText === notRef.map(function (b) { return b.text; }).join('\n\n') && np && np.body === res.notPlacedText &&
    res.smallDifferences === 0 && res.wordsGiven === fb.reduce(function (a, b) { return a + b.words; }, 0) && /words not placed, kept in the manuscript/.test(res.summary), { n: res.wordsNotPlaced, t: res.notPlacedText });
  var at = E.insertionIndex(bookB.pages), newOnes = applied.pages.slice(at, at + res.pagesAdded);
  var heads = newOnes.map(function (p) { return (first(p, isText('heading')) || {}).text; });
  check('8.6b …new pages by blocks: the heading block opens its page in the heading frame, the body blocks fill the body frames; before the closing page and the back cover; a Content editor\'s flow is content only',
    res.pagesAdded === 2 && heads[0] === 'Chapter Two: Growth' && heads[1] === 'Chapter Three: Today' && applied.pages[at + 2].label === 'The next chapter' && applied.pages[applied.pages.length - 1].id === 'page_blank_back_cover' &&
    rules.designChanges(bookB, E.planAutoFlow(bookB, plan, Object.assign({}, opts, { keepFrameNames: true, newId: seqId() })).project).length === 0, heads);

  /* 8.7 a 12,000-word pass: the request and the answer stay small */
  var big = [], words = 0, s0 = 100;
  while (words < 13500) {
    if (big.length % 9 === 0) big.push('Chapter ' + (big.length / 9 + 1));
    var len = 40 + ((s0 * 37) % 181);
    big.push(paragraph(s0++, len));
    words += len;
  }
  var bigBlocks = E.flowBlocksOf(big.join('\n\n')), pass = E.blocksPass(bigBlocks);
  var bigReq = { blocks: E.blocksForRequest(pass.blocks), preserveExactText: true, autoExtendPages: true, projectTitle: 'Legacy', pagesSchema: reqB.pagesSchema };
  var bigJson = JSON.stringify(bigReq), chars = pass.blocks.reduce(function (a, b) { return a + b.text.length; }, 0);
  var bigAsked = AI.PROMPTS['auto-flow-data'](bigReq);
  /* a full answer for it: every text frame of the book a few blocks, the rest on new pages of 5 blocks, a 15-word brief for every photo */
  var k = 0, ans = { titleBlockId: 'b1', summary: 'The text goes through the book in order and on new pages.', textUpdates: [], imageUpdates: [], infographicUpdates: [], additionalPages: [] };
  reqB.pagesSchema.forEach(function (pg) {
    pg.textFrames.forEach(function (f) { ans.textUpdates.push({ pageId: pg.pageId, elementId: f.elementId, blockIds: pass.blocks.slice(k, k + 2).map(function (b) { return b.id; }) }); k += 2; });
    pg.imageFrames.forEach(function (f) { ans.imageUpdates.push({ pageId: pg.pageId, elementId: f.elementId, placeholderTitle: 'The dyers at the river', suggestedPhotoBrief: 'Dyers laying indigo cloth out on the river stones in the morning light, seen from above.' }); });
  });
  for (; k < pass.blocks.length; k += 5) ans.additionalPages.push({ label: 'Chapter page', blockIds: pass.blocks.slice(k, k + 5).map(function (b) { return b.id; }) });
  var ansChars = JSON.stringify(ans).length, ansTokens = Math.ceil(ansChars / 3);
  var MAX_AI_REQUEST = 30 * 1024 * 1024;
  check('8.7 a pass of 12,000 words (ended with a whole paragraph): its request is well within the limits (the text under the 150,000 characters one Auto-Flow takes, the whole request under the 30 MB the server reads), and a full answer by reference is about ' + ansTokens + ' tokens, under the 8,000 the route allows',
    pass.words <= 12000 && pass.words > 11000 && pass.rest.length > 0 && !pass.rest[0].cont && chars <= AI.MAX_FLOW_CHARS && bigJson.length < MAX_AI_REQUEST && bigJson.length < 400000 &&
    !bigAsked.error && bigAsked.prompt.length < AI.MAX_FLOW_CHARS + AI.MAX_FLOW_SCHEMA_CHARS + 60000 && pass.blocks.length < AI.MAX_FLOW_BLOCKS && ansTokens < 8000,
    { words: pass.words, blocks: pass.blocks.length, chars: chars, request: bigJson.length, prompt: bigAsked.prompt && bigAsked.prompt.length, answerChars: ansChars, answerTokens: ansTokens });
  var small = E.blocksPass(E.flowBlocksOf(MS));
  check('8.7b …a short text goes whole in one pass', small.rest.length === 0 && small.blocks.length === fb.length);

  /* 8.8 a time-out said plainly, with what to do */
  check('8.8 a time-out says plainly that nothing changed and to flow fewer words at a time (the editor and the server say the same)',
    E.autoFlowErrorText({ status: 504, code: 'ai-timeout', message: 'This took too long and was stopped - nothing was changed. Try again.' }, 'x') === E.AUTO_FLOW_TIMEOUT_TEXT &&
    E.autoFlowErrorText({ status: 504, code: '', message: 'Something went wrong on the server. Please try again.' }, 'x') === E.AUTO_FLOW_TIMEOUT_TEXT &&
    /^ETB2B AI took too long to place this much text, and nothing in the book was changed\. Flow fewer words at a time/.test(E.AUTO_FLOW_TIMEOUT_TEXT) &&
    E.autoFlowErrorText({ status: 502, code: 'ai-unavailable', message: 'ETB2B AI could not answer just now.' }, 'x') === 'ETB2B AI could not answer just now.' &&
    AI.FLOW_TIMEOUT === E.AUTO_FLOW_TIMEOUT_TEXT);
})();

/* the server's own call (lib/books-ai.js run) with the model stood in for: the schema and route it asks with, a time-out */
async function serverRunChecks() {
  var llm = require('./llm'), real = llm.callJson, seen = [];
  var BOOKS_AI = require('./books-ai');
  var req = { blocks: [{ id: 'b1', kind: 'body', words: 2, text: 'Two words' }], preserveExactText: true, autoExtendPages: false, projectTitle: 'T',
    pagesSchema: [{ pageId: 'p1', textFrames: [{ elementId: 't1' }], imageFrames: [], infographicFrames: [] }] };
  try {
    llm.callJson = function (prompt, schema, opts) { seen.push({ schema: schema, route: opts.route }); return Promise.resolve({ code: 'ai-timeout', error: 'This took too long and was stopped - nothing was changed. Try again.', status: 504, retryable: true, timeoutMs: 200000 }); };
    var t = await BOOKS_AI.run('auto-flow-data', req, {});
    llm.callJson = function (prompt, schema, opts) { seen.push({ schema: schema, route: opts.route }); return Promise.resolve({ parsed: { summary: 'ok', textUpdates: [{ pageId: 'p1', elementId: 't1', blockIds: ['b1', 'b1', 'b2'] }], imageUpdates: [], infographicUpdates: [], additionalPages: [] } }); };
    var ok = await BOOKS_AI.run('auto-flow-data', req, {});
    var tx = await BOOKS_AI.run('auto-flow-data', { rawData: 'Some words', preserveExactText: false, pagesSchema: [] }, {});
    check('8.9 the server asks by reference with the block schema on books-auto-flow, and when ETB2B AI may rewrite with the words schema on books-auto-flow-text; a time-out comes back 504 saying to flow fewer words',
      seen[0].schema === AI.FLOW_BY_REFERENCE_SCHEMA && seen[0].route === 'books-auto-flow' && t.status === 504 && t.json.error === AI.FLOW_TIMEOUT && t.json.code === 'ai-timeout' &&
      ok.status === 200 && ok.json.mode === 'blocks' && JSON.stringify(ok.json.textUpdates) === JSON.stringify([{ pageId: 'p1', elementId: 't1', blockIds: ['b1'] }]) &&
      seen[2].schema === AI.SCHEMAS['auto-flow-data'] && seen[2].route === 'books-auto-flow-text' && tx.status === 200 && !tx.json.mode, { seen: seen.map(function (x) { return x.route; }), t: t, ok: ok.json });
  } finally { llm.callJson = real; }
}

/* ---------- 9 the pour only into the book's body (B1), the QA's steps on the Artist Monograph ---------- */
(function pourBody() {
  var book = makeBook(), ph = E.collectPlaceholderTexts(book, TEMPLATES), pages = book.pages;
  var secs = [{ kind: 'heading', body: 'Kamala Iyer: Rivers of Colour' }, { kind: 'heading', body: 'Introduction' }];
  for (var c = 1; c <= 6; c++) {
    secs.push({ kind: 'heading', body: 'Chapter ' + c + ': A chapter of her life' });
    for (var j = 0; j < 4; j++) secs.push({ kind: 'body', body: paragraph(c * 10 + j, 70 + j * 9) });
    if (c % 2) secs.push({ kind: 'caption', body: 'Plate ' + c + ' — A painting of the river, ' + (1960 + c) + '.' });
    else secs.push({ kind: 'subheading', body: 'Working method' });
  }
  secs.push({ kind: 'heading', body: 'Chapter 7: Late work' });
  for (var j2 = 0; j2 < 3; j2++) secs.push({ kind: 'body', body: paragraph(90 + j2, 60) });
  secs.push({ kind: 'body', body: paragraph(99, 60) });
  book.contentSections = secs.map(function (x, i) { return { id: 'm' + i, title: x.kind === 'body' ? 'Section ' + (i + 1) : x.body, kind: x.kind, body: x.body, orderIndex: i }; });
  var ids43 = book.contentSections.map(function (x) { return x.id; });
  var body = pages.map(function (p, i) { return E.isBodyPage(pages, i); });
  check('9.1 the Artist Monograph\'s body: pages 5–16; not the cover, copyright, title or contents page, nor "List of works" and the back cover; the pour\'s default start is the first body page (page 5), not page 2',
    ids43.length === 43 && body.map(function (b, i) { return b ? i + 1 : 0; }).filter(Boolean).join() === '5,6,7,8,9,10,11,12,13,14,15,16' && body.indexOf(true) === 4, body);
  var stop = E.planPour(book, { sectionIds: ids43, startPageId: pages[1].id, fit: fakeFit, placeholders: ph, addPagesFrom: null });
  var lastPage = pages.filter(function (p) { return p.id === stop.lastExistingPageId; })[0] || pages[1];
  var layouts = E.pageLayoutChoices(book, lastPage);
  var needed = Array.from(new Set(stop.leftovers.map(function (l) { return E.groupOfSection(l.kind); })));
  var chosen = E.suggestedLayout(book, layouts, needed);
  check('9.2 the layout offered for the added pages is the plain text page ("A — Text page"), not "C — Section opener" (QA\'s default)', chosen === 'master:tpl_premium_artist_monograph_m_text' && needed.indexOf('caption') !== -1, { chosen: chosen, needed: needed });
  var n = 0;
  var plan = E.planPour(book, { sectionIds: ids43, startPageId: pages[1].id, fit: fakeFit, placeholders: ph, addPagesFrom: chosen, newId: function (p) { return 'Q' + p + '_' + (++n); } });
  var out = plan.project;
  var sameText = function (i) { var a = pages[i], b = out.pages.filter(function (p) { return p.id === a.id; })[0]; return b && a.elements.every(function (e, k) { return e.text === b.elements[k].text; }); };
  check('9.3 QA\'s pour from page 2: the title page\'s Subtitle, the contents entries, "List of works" and the back cover\'s title, text, barcode note and publisher keep their words; the copyright page\'s colophon is never a frame for it',
    [1, 2, 3, 16, 17].every(sameText) && plan.nonBodyPagesWritten.length === 0 && plan.sectionsPlaced > 30, { placed: plan.sectionsPlaced, kept: [1, 2, 3, 16, 17].map(sameText) });
  var ids = out.pages.map(function (p) { return p.id; }), added = out.pages.filter(function (p) { return /^Qpg_/.test(p.id); });
  check('9.4 …the pages it adds go before "List of works" and the back cover (QA: 10 pages after the back cover), in pairs, from the text page, with no sample words',
    added.length > 0 && added.length % 2 === 0 && out.pages[out.pages.length - 1].id === pages[17].id && out.pages[out.pages.length - 2].id === pages[16].id &&
    added.every(function (p) { return p.masterPageId === 'tpl_premium_artist_monograph_m_text' && p.role === 'two_column'; }) && ids.indexOf(added[0].id) <= 16, ids.slice(14).map(function (x) { return x.slice(-12); }));
  var hdr = function (p) { var h = first(p, function (e) { return e.type === 'header'; }); return h && h.text; };
  var before = out.pages[ids.indexOf(added[0].id) - 1];
  /* small fixes (4 Dec 2026): a running head naming a chapter ("Exhibitions", a title on a page before) says the last chapter heading the pour put
     on the page or before it, not the page before's (QA 30 Nov: added pages holding later chapters named an earlier one) */
  var headsAt = [];
  plan.placements.forEach(function (pl) { if (pl.kind === 'heading') pl.pieces.forEach(function (x) { headsAt.push([x.pageNumber, pl.title]); }); });
  var chapterOf = function (p) { var n = out.pages.indexOf(p) + 1, t = ''; headsAt.forEach(function (h) { if (h[0] <= n) t = h[1]; }); return t; };
  check('9.5 …their running heads name the chapter they hold (the last chapter heading on them or before them), not the page before\'s "Exhibitions" nor the text page\'s sample; by the shared rules a Content editor may apply it',
    hdr(before) === 'Exhibitions' && added.every(function (p) { return hdr(p) === chapterOf(p) && !!hdr(p); }) && rules.designChanges(book, plan.project).length === 0,
    { added: added.map(hdr).slice(0, 4), want: added.map(chapterOf).slice(0, 4), before: hdr(before), why: rules.designChanges(book, plan.project) });
})();

/* ---------- 10 captions only beside their photo (B4) ---------- */
(function captions() {
  var book = legacyBook(), ph = E.collectPlaceholderTexts(book, LEGACY_TEMPLATES), P = book.pages;
  var photo = function (p) { return first(p, function (e) { return e.type === 'image'; }); };
  var plan = { summary: 's', textUpdates: [], infographicUpdates: [], additionalPages: [], imageUpdates: [
    { pageId: book.cover.outside.id, elementId: photo(book.cover.outside).id, placeholderTitle: 'Cover', suggestedPhotoBrief: 'b', caption: 'A caption for the cover photograph.' },
    { pageId: P[3].id, elementId: photo(P[3]).id, placeholderTitle: 'Contents', suggestedPhotoBrief: 'b', caption: 'A caption for the contents photograph.' },
    { pageId: P[11].id, elementId: photo(P[11]).id, placeholderTitle: 'Corridor', suggestedPhotoBrief: 'b', caption: 'The corridor of the new building, 1971.' },
  ] };
  var r = E.planAutoFlow(book, plan, { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids });
  var kind = first(r.project.cover.outside, function (e) { return e.name === 'Kind of book'; }), nums = first(r.project.pages[3], function (e) { return e.name === 'Contents page numbers'; });
  check('10.1 QA: captions for the cover and contents photos no longer replace the cover\'s "Kind of book" or the contents page\'s page numbers; the corridor\'s goes into the caption frame below it',
    kind.text === first(book.cover.outside, function (e) { return e.name === 'Kind of book'; }).text && nums.text === first(P[3], function (e) { return e.name === 'Contents page numbers'; }).text &&
    first(r.project.pages[11], isText('caption')).text === 'The corridor of the new building, 1971.' && r.captionsPlaced === 1 && r.captionsNotPlaced === 1 &&
    JSON.stringify(r.project.cover) === JSON.stringify(book.cover), { kind: kind.text, nums: nums.text });
  var typed = legacyBook();
  first(typed.pages[11], isText('caption')).text = 'A caption someone wrote.';
  var r2 = E.planAutoFlow(typed, { summary: 's', textUpdates: [], infographicUpdates: [], additionalPages: [], imageUpdates: [plan.imageUpdates[2]] }, { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids });
  var far = legacyBook(), cap = first(far.pages[11], isText('caption'));
  cap.yMm = photo(far.pages[11]).yMm + photo(far.pages[11]).heightMm + 30;
  var r3 = E.planAutoFlow(far, { summary: 's', textUpdates: [], infographicUpdates: [], additionalPages: [], imageUpdates: [plan.imageUpdates[2]] }, { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids });
  var above = legacyBook(), capA = first(above.pages[11], isText('caption'));
  capA.yMm = 10; capA.heightMm = 20;
  var r4 = E.planAutoFlow(above, { summary: 's', textUpdates: [], infographicUpdates: [], additionalPages: [], imageUpdates: [plan.imageUpdates[2]] }, { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, newId: ids });
  check('10.2 …never a caption frame holding someone\'s words, one 30 mm away, or one above the photo: the caption is counted as not placed',
    first(r2.project.pages[11], isText('caption')).text === 'A caption someone wrote.' && r2.captionsNotPlaced === 1 && r3.captionsNotPlaced === 1 && r4.captionsNotPlaced === 1 &&
    first(r3.project.pages[11], isText('caption')).text === cap.text && first(r4.project.pages[11], isText('caption')).text === capA.text);
})();

/* ---------- 11 new pages from plain body pages, their running heads (B8) ---------- */
(function newPages() {
  var book = legacyBook(), ph = E.collectPlaceholderTexts(book, LEGACY_TEMPLATES);
  var protos = E.bodyPagePrototypes(book);
  check('11.1 the Legacy Monograph\'s new pages are copies of its essay pages only, never a chapter opener, the Foreword or the Milestones timeline (QA: 2 of 5 overflows were on such copies)',
    protos.map(function (p) { return p.label; }).join() === 'Essay,Essay with photograph' && protos.every(function (p) { return ['chapter_opener', 'foreword', 'timeline', 'image_gallery'].indexOf(p.role) === -1; }), protos.map(function (p) { return p.label; }));
  var r = E.planAutoFlow(book, { summary: 's', textUpdates: [], imageUpdates: [], infographicUpdates: [], additionalPages: [
    { label: 'Six', heading: 'Chapter Six: Friends and Contemporaries', body: paragraph(61, 120) }, { label: 'Six more', heading: '', body: paragraph(62, 90) }] },
    { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, fit: fakeFit, newId: ids });
  var at = E.insertionIndex(book.pages), added = r.project.pages.slice(at, at + r.pagesAdded);
  var era = function (p) { var e = first(p, function (x) { return x.type === 'header' && x.name === 'Era label'; }); return e && e.text; };
  check('11.2 a new page\'s running heads say the chapter it holds: "Chapter Six: Friends and Contemporaries" on both (the second continues it), not the page before\'s "Chapter three: Today" (QA 30 Nov; small fixes 4 Dec 2026) nor the copied page\'s "Chapter one: The founding years"',
    added.length === 2 && added.every(function (p) { return era(p) === 'Chapter Six: Friends and Contemporaries'; }) && era(book.pages[7]) !== 'Chapter three: Today', added.map(era));
  var plainHead = legacyBook();
  plainHead.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.type === 'header' && e.name === 'Era label') e.text = 'A Legacy in Colour'; }); });
  var r11 = E.planAutoFlow(plainHead, { summary: 's', textUpdates: [], imageUpdates: [], infographicUpdates: [], additionalPages: [
    { label: 'Six', heading: 'Chapter Six: Friends and Contemporaries', body: paragraph(61, 120) }] }, { imageMode: 'keep_photos', updateDocumentTitle: false, placeholders: ph, fit: fakeFit, newId: ids });
  var added11 = r11.project.pages.slice(at, at + r11.pagesAdded);
  check('11.2b …a running head with other words (the book\'s name) keeps them', added11.length >= 1 && added11.every(function (p) { return era(p) === 'A Legacy in Colour'; }), added11.map(era));
  var MODAL = require('fs').readFileSync(path.join(APP, 'src', 'components', 'AiAutoFlowModal.tsx'), 'utf8');
  check('11.3 the preview\'s line about photo frames on new pages reads right for one and for many', !/on them wait for photos/.test(MODAL) &&
    /One photo frame on them is waiting for a photo \(it says which photo it needs\)\./.test(MODAL) && /photo frames on them are waiting for photos \(each says which photo it needs\)\./.test(MODAL));
})();

/* ---------- 13 Markdown list markers (B5), chart units (B6), the continue notice (B7), the modal's wiring ---------- */
(function smallFixes() {
  check('13.1 Markdown list markers ("- ", "* ", "+ ") at the start of a line are taken off; "•" and numbered lists in the text stay; a minus sign stays',
    AI.plainWords('Materials\n- Ground pigments from the river\n* Indigo\n  + Lime\n• Kept bullet\n1. Kept number\n-5 degrees at dawn') === 'Materials\nGround pigments from the river\nIndigo\nLime\n• Kept bullet\n1. Kept number\n-5 degrees at dawn' &&
    AI.CLEAN['auto-flow-data']({ textUpdates: [{ pageId: 'p', elementId: 'e', text: '- Ground pigments mixed by hand' }], imageUpdates: [], infographicUpdates: [], additionalPages: [] }, {}).textUpdates[0].text === 'Ground pigments mixed by hand');
  var tsv = E.parseChartTable('Year\tExhibitions\tNote\n1982\t3\tLondon\n1986\t5\tBombay and Delhi\n1990\t2\t');
  check('13.2 QA: under Year / Exhibitions / Note, "London" is a note, not the unit (it was drawn "3London")', tsv.header && tsv.items.length === 3 && tsv.items[0].value === 3 &&
    tsv.items[0].unit === '' && tsv.items[0].description === 'London' && tsv.items[1].description === 'Bombay and Delhi', tsv);
  var unitCol = E.parseChartTable('Region\tCapacity\tUnit\nWest\t12\tGW peak\nSouth\t9\tGW peak');
  var bare = E.parseChartTable('Solar,74,%\nWind,26,%');
  var mixed = E.parseChartTable('Solar,74,%\nWind,26,Coastal');
  check('13.3 a column is a unit when its header says so ("Unit") or every cell is a short unit ("%", "kg", "₹ cr"); a column with one note in it is notes',
    unitCol.items[0].unit === 'GW peak' && bare.items.every(function (it) { return it.unit === '%' && !it.description; }) &&
    mixed.items[0].unit === '' && mixed.items[0].description === '%' && mixed.items[1].description === 'Coastal' &&
    E.isUnitToken('₹ cr') && E.isUnitToken('km/h') && E.isUnitToken('kg') && E.isUnitToken('yrs') && !E.isUnitToken('London') && !E.isUnitToken('Bombay and Delhi'), { unitCol: unitCol.items, mixed: mixed.items });
  var APPX = require('fs').readFileSync(path.join(APP, 'src', 'App.tsx'), 'utf8'), RIGHT = require('fs').readFileSync(path.join(APP, 'src', 'components', 'RightPropertiesPanel.tsx'), 'utf8');
  var book = makeBook();
  var p = book.pages[5], el = first(p, isText('body'));
  el.text = new Array(301).join('word ').trim();
  var split = function (e) { var r0 = fakeFit(e, e.text); return { fittingText: r0.fittingText, continuationText: r0.rest }; };
  var cr = E.continueOnNextPage(book, p.id, el.id, { split: split, placeholders: E.collectPlaceholderTexts(book, TEMPLATES) });
  check('13.4 "Continue on the next page": the editor goes to the page with the frame selected and says what happened in its own notice (which goes after 6 s); the panel only says why nothing was done',
    /setSelectedElementIds\(r\.elementId \? \[r\.elementId\] : \[\]\);\n\s*setNotice\(\{ kind: 'info', text: r\.message \}\);/.test(APPX) && /if \(r && !r\.ok\) say\('warn', r\.message\);/.test(RIGHT) &&
    /^The rest \(\d+ words\) now continues on page 7, in "/.test(cr.message), cr.message);
  var MODAL = require('fs').readFileSync(path.join(APP, 'src', 'components', 'AiAutoFlowModal.tsx'), 'utf8');
  check('13.5 the Auto-Flow box: "Keep my exact words" sends the blocks of one pass and keeps them for the preview; unticked, about 3,000 words of text; a time-out said plainly; a Word file\'s kinds kept',
    /blocks: blocksForRequest\(blockPass\.blocks\),\n\s*preserveExactText: true,/.test(MODAL) && /setSent\(\{ mode: 'blocks', blocks: blockPass\.blocks, rest: textOfBlocks\(blockPass\.rest\) \}\);/.test(MODAL) &&
    /\.\.\.\(sent\.mode === 'blocks' \? \{ blocks: sent\.blocks \} : \{ sourceText: sent\.text \}\),/.test(MODAL) && /firstPass\(rawData, TEXT_PASS_WORDS\)/.test(MODAL) &&
    /setError\(autoFlowErrorText\(err, /.test(MODAL) && /kinds\.set\(kindKey\(sec\.body\), sec\.kind as BlockKind\)/.test(MODAL) && />Keep my exact words</.test(MODAL));
  /* a PDF set with first-line indents, as pdf.js gives it (x and y, an empty end-of-line item before each line) */
  function ipg(lines) {
    var out = [];
    lines.forEach(function (l) { out.push({ str: '', y: l[0], x: l[1], height: 0, hasEOL: true }); out.push({ str: l[2], y: l[0], x: l[1], height: 10, hasEOL: false }); });
    return out;
  }
  var FULL = 'a line of the paragraph set full across the measure.';
  var ind = E.pdfItemsToText([
    ipg([[760, 64, 'The first paragraph opens with an indent and goes'], [746, 50, 'on across two more lines that are both full lines and'], [732, 50, FULL]]),
    ipg([[760, 50, 'This sentence goes on from the page before, at the margin.'], [746, 64, 'A new paragraph opens with its indent here and it'], [732, 50, 'ends on this line, a full line set across the measure.']]),
    ipg([[760, 50, 'A Heading Alone'], [730, 64, 'And the paragraph after it, indented, carries on'], [716, 50, 'to its end.']]),
  ]);
  check('13.7 a PDF set with first-line indents: a page that opens at the margin goes on with the paragraph before, even after a full stop at a full line; an indented line opens a paragraph; a short line standing alone at the top of a page is not joined',
    ind === 'The first paragraph opens with an indent and goes on across two more lines that are both full lines and ' + FULL + ' This sentence goes on from the page before, at the margin.\n\n' +
    'A new paragraph opens with its indent here and it ends on this line, a full line set across the measure.\n\nA Heading Alone\n\nAnd the paragraph after it, indented, carries on to its end.', ind);
  var small = MODAL.match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/g) || [];
  check('13.6 the Auto-Flow and Pour boxes\' words are 11 px or more', small.length === 0 && !(require('fs').readFileSync(path.join(APP, 'src', 'components', 'PourManuscriptModal.tsx'), 'utf8').match(/text-\[(?:[0-9]|10)(?:\.\d+)?px\]/g)), small);
})();

/* ---------- 12 a PDF read with the real PDF.js (B2) ---------- */
async function realPdfChecks() {
  var fs = require('fs'), os = require('os');
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'books-dataflow-pdf-'));
  var quiet = { log: console.log, warn: console.warn };
  try {
    var winR = {};
    require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'pdf-reader.js'), 'utf8'), { window: winR, Promise: Promise, Object: Object, Error: Error, Uint8Array: Uint8Array });
    fs.copyFileSync(path.join(ROOT, winR.RevampPdf.LIB.slice(1)), path.join(tmp, 'pdf.mjs'));
    fs.copyFileSync(path.join(ROOT, winR.RevampPdf.WORKER.slice(1)), path.join(tmp, 'pdf.worker.mjs'));
    console.log = console.warn = function () {};
    var lib = await import(require('url').pathToFileURL(path.join(tmp, 'pdf.mjs')).href);
    lib.GlobalWorkerOptions.workerSrc = require('url').pathToFileURL(path.join(tmp, 'pdf.worker.mjs')).href;
    var PDFLib = require(path.join(APP, 'node_modules', 'pdf-lib'));
    var doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.TimesRoman);
    /* 14 paragraphs, set like a book: 10.5 pt on 14 pt, a first-line indent, a space and no indent after a section break
       (before paragraphs 1, 6 and 11); a running head and a page number on every page */
    var PARAS = [];
    for (var i = 0; i < 14; i++) PARAS.push(paragraph(200 + i, 45 + (i * 17) % 40));
    var SIZE = 10.5, LEAD = 14, LEFT = 50, WIDTH = 310, TOP = 540, FOOT = 70, page = null, y = 0, pageNo = 0, crossings = [];
    function newPage() {
      page = doc.addPage([420, 595]); pageNo += 1; y = TOP;
      page.drawText('RIVERS OF COLOUR', { x: 160, y: 565, size: 8, font: font });
      page.drawText(String(pageNo), { x: 207, y: 35, size: 8, font: font });
    }
    newPage();
    PARAS.forEach(function (p, k) {
      var flush = k === 0 || k === 5 || k === 10;
      if (flush && k > 0) y -= LEAD;   // the space of a section break
      var words = p.split(' '), line = '', firstLine = true, lastPut = '';
      function put(text) {
        if (y < FOOT) { if (!firstLine) crossings.push(lastPut); newPage(); }
        lastPut = text;
        page.drawText(text, { x: LEFT + (firstLine && !flush ? 14 : 0), y: y, size: SIZE, font: font });
        y -= LEAD; firstLine = false;
      }
      words.forEach(function (w) {
        var tryLine = line ? line + ' ' + w : w, room = WIDTH - (firstLine && !flush ? 14 : 0);
        if (font.widthOfTextAtSize(tryLine, SIZE) > room && line) { put(line); line = w; } else line = tryLine;
      });
      if (line) put(line);
    });
    var bytes = await doc.save();
    var pdf = await lib.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, isEvalSupported: false }).promise;
    var pages = [], empties = 0;
    for (var n = 1; n <= pdf.numPages; n++) {
      var c = await (await pdf.getPage(n)).getTextContent();
      empties += c.items.filter(function (it) { return it.str === '' && it.hasEOL; }).length;
      pages.push(c.items.map(function (it) { return { str: it.str || '', y: it.transform ? it.transform[5] : null, x: it.transform ? it.transform[4] : null, height: it.height || 0, hasEOL: !!it.hasEOL }; }));
    }
    await pdf.destroy();
    console.log = quiet.log; console.warn = quiet.warn;
    var text = E.pdfItemsToText(pages), got = text.split('\n\n');
    var secs = API.splitManuscript(text, 'QA Manuscript.pdf');
    check('12.1 a 3-page PDF of 14 paragraphs read with the real PDF.js (which puts an empty end-of-line item between every two lines): 14 paragraphs, word for word, a paragraph over each page break whole (QA: 65 sections)',
      pdf.numPages === 3 && empties > 40 && crossings.length === 2 && got.length === 14 && got.every(function (g, k) { return g === PARAS[k]; }),
      { pages: pdf.numPages, empties: empties, crossings: crossings, paras: got.length, first: got.map(function (g) { return g.slice(0, 30); }) });
    check('12.2 …no line taken for a heading, the running head and the page numbers left out', secs.length === 14 && secs.every(function (x) { return x.kind === 'body'; }) &&
      text.indexOf('RIVERS OF COLOUR') === -1 && !/(^|\n)\d+(\n|$)/.test(text), secs.map(function (x) { return x.kind; }));
    var noX = pages.map(function (pg) { return pg.map(function (it) { return { str: it.str, y: it.y, height: it.height, hasEOL: it.hasEOL }; }); });
    var gapsOnly = E.pdfItemsToText(noX).split('\n\n');
    check('12.3 …and without the items\' x (an older reader), the empty items still never cut a paragraph: only the section breaks\' space does (3 parts)', gapsOnly.length === 3, gapsOnly.length);
  } catch (err) {
    console.log = quiet.log; console.warn = quiet.warn;
    check('12 the real PDF.js checks ran', false, String(err && err.stack || err));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
(async function laterChecks() {
  try { await serverRunChecks(); } catch (err) { check('8.9 the server checks ran', false, String(err && err.stack || err)); }
  try { await realPdfChecks(); } catch (err) { check('12 the real PDF.js checks ran', false, String(err && err.stack || err)); }
  done();
})();

/* 14 browser re-test (30 Nov 2026): the closing pages are never filled, and a caption never lands in a body frame */
(function () {
  var book = makeBook(), ph = E.collectPlaceholderTexts ? E.collectPlaceholderTexts(TEMPLATES) : undefined;
  var at = E.insertionIndex(book.pages), schema = E.extractLayoutSchemaForAutoFlow(book, { placeholders: ph });
  check('14.1 the closing pages (back matter and the back cover) offer no text or photo frame to fill; the body pages still do',
    at > 1 && at < book.pages.length && schema.slice(at).every(function (p) { return p.textFrames.length === 0 && p.imageFrames.length === 0; }) &&
    schema.slice(1, at).some(function (p) { return p.textFrames.length > 0; }), { at: at, closing: schema.slice(at).map(function (p) { return p.label + ':' + p.textFrames.length; }) });
  var closingFrame = first(book.pages[at], function (e) { return e.type === 'text'; });
  var bodyIdx = schema.findIndex(function (p, i) { return i > 0 && i < at && p.textFrames.some(function (f) { return f.textRole === 'body'; }); });
  var bodyFrame = schema[bodyIdx].textFrames.filter(function (f) { return f.textRole === 'body'; })[0];
  var fb = E.flowBlocksOf('A heading of the essay\n\n' + P1 + '\n\nPlate 7: ' + CAPTION + '\n\n' + P2);
  var capBlock = fb.filter(function (b) { return b.kind === 'caption'; })[0];
  var req = { blocks: E.blocksForRequest(fb), preserveExactText: true, autoExtendPages: false, projectTitle: book.name, pagesSchema: schema };
  var stub = { mode: 'blocks', summary: 's', textUpdates: [
      { pageId: schema[bodyIdx].pageId, elementId: bodyFrame.elementId, blockIds: fb.filter(function (b) { return b.kind !== 'heading'; }).map(function (b) { return b.id; }) },
      closingFrame ? { pageId: book.pages[at].id, elementId: closingFrame.id, blockIds: [fb[fb.length - 1].id] } : null].filter(Boolean),
    imageUpdates: [], infographicUpdates: [], additionalPages: [] };
  var plan = AI.CLEAN['auto-flow-data'](stub, req);
  var res = E.planAutoFlow(book, plan, { blocks: fb, imageMode: 'keep_photos', placeholders: ph, fit: fakeFit, newId: ids });
  var bodyText = elOf(res.project, bodyFrame.elementId).text;
  check('14.2 a closing-page frame named by the answer is dropped (it was not offered), so its words stay where the book had them',
    !closingFrame || elOf(res.project, closingFrame.id).text === closingFrame.text);
  check('14.3 a caption sent to a body frame is not placed there: the body frame gets the paragraphs, the caption is reported as not placed',
    !!capBlock && bodyText.indexOf(CAPTION) === -1 && bodyText.indexOf(P1) !== -1 && bodyText.indexOf(P2) !== -1 && res.notPlacedText.indexOf(CAPTION) !== -1, { body: bodyText.slice(0, 120), notPlaced: res.notPlacedText });
})();

var pending = 2;
function done() {
  if (--pending) return;
  process.stdout.write('books-dataflow: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}
