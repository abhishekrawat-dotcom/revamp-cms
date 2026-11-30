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
      "export { pdfItemsToText } from './engines/manuscriptText';",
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
  var cleared = elOf(r2.project, named), coverPhoto = first(r2.project.pages[0], function (e) { return e.type === 'image'; });
  check('1.2 …"take out the photos it names" empties only the named frame, its photo and library link together (src, assetId, size, caption), with the brief as its description',
    cleared.image.src === '' && cleared.image.assetId === undefined && cleared.image.naturalWidth === undefined && cleared.image.captionText === undefined &&
    cleared.image.alt === 'A substation at dawn' && r2.photosCleared === 1 && coverPhoto.image.src === first(book.pages[0], function (e) { return e.type === 'image'; }).image.src, cleared.image);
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
    at === 16 && r.pagesAdded === 4 && r.emptyPagesAdded === 1 && outB.pages.length === 22 && outB.pages[20].label === 'List of works' && outB.pages[21].role === 'back_cover' &&
    outB.pages.every(function (p, i) { return p.orderIndex === i; }), outB.pages.map(function (p) { return p.label; }));
  var protoRoles = E.bodyPagePrototypes(book).map(function (p) { return p.role; });
  check('1.8 …copies of body pages only (never the cover, title, copyright, contents, back matter or back cover), taken in turn',
    protoRoles.length >= 3 && protoRoles.every(function (r0) { return ['front_cover', 'inside_front_cover', 'title_page', 'copyright', 'table_of_contents', 'back_cover', 'closing_page', 'acknowledgements'].indexOf(r0) === -1; }) &&
    added.every(function (p) { return ['front_cover', 'title_page', 'copyright', 'table_of_contents', 'back_cover'].indexOf(p.role) === -1; }) &&
    added[0].role === E.bodyPagePrototypes(book)[0].role && added[1].role === E.bodyPagePrototypes(book)[1].role, added.map(function (p) { return p.role; }));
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
  var c = E.parseChartTable('"Solar, wind",74,% of fleet\nStorage,"1,420",MWh,Commissioned in 2026\nLoss,(12)');
  check('7.2 CSV: quoted commas, thousands separators, a unit column, a note, and a figure in brackets as a minus', c.items.length === 3 && c.items[0].label === 'Solar, wind' && c.items[0].value === 74 &&
    c.items[0].description === '% of fleet' && c.items[1].value === 1420 && c.items[1].unit === 'MWh' && c.items[1].description === 'Commissioned in 2026' && c.items[2].value === -12 && !c.header, c);
  check('7.3 the rows a chart kind draws: gauges and SWOT 4, maps 5, pillars 3, bars every row', E.chartItemLimit('radial_gauges') === 4 && E.chartItemLimit('swot_matrix') === 4 &&
    E.chartItemLimit('india_map_data') === 5 && E.chartItemLimit('esg_pillars') === 3 && E.chartItemLimit('horizontal_bars') === null);
  var svg = E.renderInfographicToSvgString({ templateId: 't', variant: 'radial_gauges', title: 'T', subtitle: '', categoryLabel: '', sourceNote: '', fontFamily: 'Lora', backgroundColor: '#fff', textColor: '#000',
    accentColor: '#a00', secondaryColor: '#0a0', showLegend: true, showValues: true, items: [{ id: '1', label: 'A label far too long for a gauge', value: 10 }, { id: '2', label: 'B', value: 20 }] }, 640, 420);
  check('7.4 a label cut to fit ends with "…" so the cut shows', svg.indexOf('A label far too l…') !== -1 && E.cut('Short', 10) === 'Short' && E.cut('Exactly ten', 11) === 'Exactly ten', svg.match(/A label[^<]*/));
})();

var pending = 1;
function done() {
  if (--pending) return;
  process.stdout.write('books-dataflow: ' + passed + ' passed, ' + failed + ' failed\n');
  process.exit(failed ? 1 : 0);
}
