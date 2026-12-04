// node functions/lib/books-pour.test.js — Books Phase 3, the content workflow's own logic (books-app/src/engines/
// pourEngine.ts), bundled in memory with the editor's esbuild and run with a stand-in for the real-font fit (each test
// frame holds as many words as its height in mm). It checks the pour of a manuscript into the book's frames: reading
// order (page order; top to bottom, then left to right), kinds matched, the rest carried into the next frame, frames
// with real words never written over unless asked (template words and "Lorem ipsum" count as empty), pages added from
// a layout of the book when the frames run out — which the shared rules (lib/book-rules.js) accept from a Content
// editor — and that no word is lost: every word is either on a page or counted as left over. Also the layouts a new
// page is made from, the word counts, and the photo resolution maths.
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
var P = load('engines/pourEngine.ts');

/* the stand-in for textEngine.fitTextToFrame: a frame holds heightMm words */
var fitCalls = 0;
function fakeFit(el, text) {
  fitCalls++;
  var cap = el.heightMm, re = /\S+/g, m, n = 0, end = 0;
  while ((m = re.exec(text))) { n++; if (n <= cap) end = m.index + m[0].length; }
  if (n <= cap) return { fits: true, fittingText: text, rest: '', overflowWords: 0 };
  return { fits: false, fittingText: text.slice(0, end), rest: text.slice(end).trim(), overflowWords: n - cap };
}
function words(n, tag) { var a = []; for (var i = 1; i <= n; i++) a.push(tag + i); return a.join(' '); }
function W(t) { return String(t || '').trim() ? String(t).trim().split(/\s+/) : []; }

var style = { fontFamily: 'Lora', fontSizePt: 10, fontWeight: 400, color: '#1C1917', lineHeight: 1.4, letterSpacingEm: 0, textAlign: 'left', verticalAlign: 'top',
  paragraphSpacingMm: 2, columns: 1, columnGapMm: 5, insetMm: 0 };
function frame(id, role, x, y, cap, text, extra) {
  return Object.assign({ id: id, name: id, type: 'text', xMm: x, yMm: y, widthMm: 80, heightMm: cap, rotation: 0, opacity: 1, locked: false, hidden: false,
    zIndex: 2, textRole: role, text: text, textStyle: style }, extra || {});
}
function photo(id, x, y, w, h, nw, nh, zoom) {
  return { id: id, name: id, type: 'image', xMm: x, yMm: y, widthMm: w, heightMm: h, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1,
    image: { src: '/p/' + id + '.jpg', assetId: 'a_' + id, alt: id, fit: 'cover', zoom: zoom || 1, focalX: 50, focalY: 50, naturalWidth: nw, naturalHeight: nh } };
}
function makeBook() {
  var master = { id: 'mp1', name: 'A — Text page', role: 'editorial_text', description: '', backgroundColor: '#F7F5F0', elements: [
    { id: 'm_hdr', name: 'Running Header', type: 'header', xMm: 18, yMm: 8, widthMm: 160, heightMm: 6, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 8,
      textRole: 'running_head', text: 'THE BOOK', textStyle: style },
    frame('m_head', 'heading', 18, 20, 6, 'Master heading words'),
    frame('m_body', 'body', 18, 40, 50, 'Master body sample copy'),
  ] };
  return {
    id: 'b1', name: 'Test book', subtitle: '', category: '', status: 'draft', unit: 'mm', coverThumbnail: '',
    dimensions: { widthMm: 210, heightMm: 270 }, designSystem: { name: 'DS', sourceTemplateName: 'Test template' }, masterPages: [master],
    printSettings: {}, customDimensionPresets: [], imageAssets: [], createdAt: '1', updatedAt: '1',
    chapters: [{ id: 'ch1', number: 1, title: 'One', orderIndex: 0 }, { id: 'ch2', number: 2, title: 'Two', orderIndex: 1 }],
    contentSections: [
      { id: 's1', title: 'Chapter one', kind: 'heading', body: 'Chapter One', orderIndex: 0 },
      { id: 's2', title: 'Opening', kind: 'body', body: words(25, 'a'), orderIndex: 1 },
      { id: 's3', title: 'Second paragraph', kind: 'body', body: words(20, 'b'), orderIndex: 2 },
      { id: 's4', title: 'Plate caption', kind: 'caption', body: words(6, 'c'), orderIndex: 3 },
      { id: 's5', title: 'Pull quote', kind: 'quote', body: words(8, 'q'), orderIndex: 4 },
      { id: 's6', title: 'Chapter two', kind: 'heading', body: 'Chapter Two', orderIndex: 5 },
      { id: 's7', title: 'Long essay', kind: 'body', body: words(60, 'd'), orderIndex: 6 },
      { id: 's8', title: 'Coda', kind: 'body', body: words(10, 'e'), orderIndex: 7 },
    ],
    pages: [
      { id: 'p1', orderIndex: 0, label: 'Cover', role: 'front_cover', backgroundColor: '#111111', elements: [frame('p1_title', 'display', 20, 60, 6, 'Test template title')] },
      { id: 'p2', orderIndex: 1, label: 'Opening', role: 'editorial_text', chapterId: 'ch1', masterPageId: 'mp1', backgroundColor: '#F7F5F0', elements: [
        frame('p2_bodyR', 'body', 110, 41, 30, ''),                // same row as the left column (within 3 mm): read after it
        frame('p2_head', 'heading', 20, 20, 6, ''),
        frame('p2_bodyL', 'body', 20, 40, 30, ''),
        frame('p2_cap', 'caption', 20, 10, 10, ''),                // above everything: a caption still goes here
        frame('p2_quote', 'quote', 20, 200, 20, 'A real quote someone wrote here'),
        frame('p2_hidden', 'body', 20, 230, 40, '', { hidden: true }),
        photo('p2_img', 20, 120, 150, 70, 2400, 1600),
      ] },
      { id: 'p3', orderIndex: 2, label: 'Second', role: 'editorial_text', chapterId: 'ch2', masterPageId: 'mp1', backgroundColor: '#F7F5F0', elements: [
        frame('p3_head', 'heading', 20, 20, 6, 'Section Heading', { masterElementId: 'm_head' }), // the editor's own new-frame words: empty
        frame('p3_body', 'body', 20, 40, 40, 'Lorem ipsum dolor sit amet'), // sample words: empty
        frame('p3_quote', 'quote', 20, 200, 20, ''),
      ] },
      { id: 'p4', orderIndex: 3, label: 'Back cover', role: 'back_cover', backgroundColor: '#111111', elements: [
        frame('p4_blurb', 'body', 20, 40, 40, 'A real back cover blurb by the author'),
      ] },
    ],
  };
}
function el(book, id) { for (var i = 0; i < book.pages.length; i++) for (var j = 0; j < book.pages[i].elements.length; j++) if (book.pages[i].elements[j].id === id) return book.pages[i].elements[j]; return null; }
function sec(book, id) { return book.contentSections.filter(function (s) { return s.id === id; })[0]; }
var ALL = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];

/* ---------- 1 reading order, kinds, carrying over, stopping ---------- */
(function () {
  var book = makeBook(), before = JSON.stringify(book);
  var ph = P.collectPlaceholderTexts(book);
  var plan = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph });
  var out = plan.project;
  check('1.1 the book handed in is not changed (the plan is a new book)', JSON.stringify(book) === before);
  check('1.2 a heading goes to the heading frame', el(out, 'p2_head').text === 'Chapter One' && el(out, 'p2_head').contentSectionId === 's1');
  var L = W(el(out, 'p2_bodyL').text), R = W(el(out, 'p2_bodyR').text);
  check('1.3 body text fills the left column first (reading order: top to bottom, then left to right), only as far as it fits; two body sections share a frame with a paragraph break',
    L.length === 30 && L.slice(0, 25).join(' ') === words(25, 'a') && L.slice(25).join(' ') === words(5, 'b') && /a25\n\nb1/.test(el(out, 'p2_bodyL').text), L.length);
  check('1.4 …and the rest is carried into the next body frame', R.join(' ') === 'b6 b7 b8 b9 b10 b11 b12 b13 b14 b15 b16 b17 b18 b19 b20' && el(out, 'p2_bodyR').contentSectionId === 's3', R);
  check('1.5 a caption goes to the caption frame of the page the text is on, wherever it sits on it', el(out, 'p2_cap').text === words(6, 'c'));
  check('1.6 a frame with real words is never written over; the quote goes to the next page\'s quote frame', el(out, 'p2_quote').text === 'A real quote someone wrote here' &&
    el(out, 'p3_quote').text === words(8, 'q') && el(out, 'p3_quote').contentSectionId === 's5');
  check('1.7 template words count as empty: the next heading goes into the frame still saying "Section Heading"', el(out, 'p3_head').text === 'Chapter Two');
  check('1.8 hidden frames are never filled', el(out, 'p2_hidden').text === '');
  check('1.9 when the frames run out and no layout is chosen, the pour stops: the long section is placed whole or not at all (the "Lorem ipsum" frame keeps its words), and what follows is kept back',
    el(out, 'p3_body').text === 'Lorem ipsum dolor sit amet' && el(out, 'p4_blurb').text === 'A real back cover blurb by the author' &&
    plan.leftovers.map(function (l) { return l.sectionId; }).join() === 's7,s8' && plan.wordsLeftOver === 70 &&
    /ran out/.test(plan.leftovers[0].why) && /kept back/.test(plan.leftovers[1].why), plan.leftovers);
  check('1.10 placed sections are marked with where they start (s3 starts in the left column); the rest stay unplaced',
    sec(out, 's2').assignedElementId === 'p2_bodyL' && sec(out, 's3').assignedElementId === 'p2_bodyL' && sec(out, 's3').assignedPageId === 'p2' &&
    sec(out, 's5').assignedPageId === 'p3' && !sec(out, 's7').assignedPageId && !sec(out, 's8').assignedPageId);
  check('1.11 the preview sentence', plan.summary === '6 sections into 6 frames on pages 2–3; no pages added; 70 words left over', plan.summary);
  check('1.12 the frames that already have words are counted for the preview (the back cover\'s blurb is not: the back cover is never poured into)', plan.framesKeptWithWords === 1, plan.framesKeptWithWords);
  var why = rules.designChanges(book, out);
  check('1.13 by the shared rules the pour is content only: no frame moved, resized or restyled', why.length === 0, why);
  /* every word is on a page or left over: the flow frames in reading order hold the placed sections' words in order */
  var flowText = ['p2_head', 'p2_bodyL', 'p2_bodyR', 'p3_head'].map(function (id) { return el(out, id).text; }).join(' ');
  var expected = ['s1', 's2', 's3', 's6'].map(function (id) { return sec(book, id).body; }).join(' ');
  var allSel = ALL.reduce(function (a, id) { return a + W(sec(book, id).body).length; }, 0);
  check('1.14 nothing is lost: the words on the pages are the sections\' words in order, and placed + left over = all selected',
    W(flowText).join(' ') === W(expected).join(' ') && plan.wordsPlaced + plan.wordsLeftOver === allSel &&
    ALL.every(function (id) { return sec(out, id).body === sec(book, id).body; }), { placed: plan.wordsPlaced, left: plan.wordsLeftOver, all: allSel });
})();

/* ---------- 2 pages added from a layout ---------- */
(function () {
  var book = makeBook(), ph = P.collectPlaceholderTexts(book), n = 0;
  var plan = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph, addPagesFrom: 'master:mp1', newId: function (p) { return 'new_' + p + '_' + (++n); } });
  var out = plan.project;
  check('2.1 with a layout chosen, the long section first fills the book\'s free frame, then reads on into pages added after the last page used (before the back cover), two at a time so every later page stays on its side (design team feedback, 30 Nov)',
    W(el(out, 'p3_body').text).join(' ') === words(40, 'd') && plan.pagesAdded === 2 && out.pages.length === 6 &&
    out.pages[3].masterPageId === 'mp1' && out.pages[4].masterPageId === 'mp1' && out.pages[5].id === 'p4' && plan.addedAfterPageNumber === 3 &&
    out.pages[4].elements.every(function (e) { return e.type !== 'text' || e.text === ''; }) && out.pages[4].label === 'Page 5', out.pages.map(function (p) { return p.id + ' ' + p.label; }));
  var added = out.pages[3], body = added.elements.filter(function (e) { return e.textRole === 'body'; })[0];
  check('2.2 …where the rest of it and the next section share the new page\'s body frame', W(body.text).join(' ') === (words(20, 'd').replace(/d(\d+)/g, function (m, k) { return 'd' + (Number(k) + 40); }) + ' ' + words(10, 'e')) &&
    body.contentSectionId === 's7' && sec(out, 's8').assignedPageId === added.id, body.text);
  var head = added.elements.filter(function (e) { return e.textRole === 'heading'; })[0], hdr = added.elements.filter(function (e) { return e.type === 'header'; })[0];
  check('2.3 an added page keeps every frame of its layout; a text frame the pour did not fill is left empty (no sample words print); its running head stays',
    added.elements.length === 3 && head.text === '' && hdr.text === 'THE BOOK' && added.label === 'Page 4' && added.chapterId === 'ch2');
  check('2.4 nothing left over, and the sentence says the page is added', plan.wordsLeftOver === 0 && plan.leftovers.length === 0 &&
    plan.summary === '8 sections into 8 frames on pages 2–4; 2 pages will be added; 0 words left over', plan.summary);
  var why = rules.designChanges(book, out);
  check('2.5 by the shared rules, a pour that adds pages from a master page is still content only (a Content editor may apply it)', why.length === 0, why);
  var copyPlan = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph, addPagesFrom: 'page:p3' });
  var why2 = rules.designChanges(book, copyPlan.project);
  check('2.6 …and so is one that adds copies of a page', why2.length === 0 && copyPlan.pagesAdded === 2 && copyPlan.wordsLeftOver === 0 &&
    copyPlan.project.pages[3].elements.filter(function (e) { return e.textRole === 'quote'; })[0].text === '', { why: why2, added: copyPlan.pagesAdded, left: copyPlan.leftovers });
  var tiny = makeBook();
  tiny.masterPages[0].elements[2].heightMm = 0;
  var plan3 = P.planPour(tiny, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(tiny), addPagesFrom: 'master:mp1' });
  check('2.7 a layout whose body frame holds no word adds no pages and says why', plan3.pagesAdded === 0 && plan3.leftovers.length === 2 && /too small/.test(plan3.leftovers[0].why) &&
    el(plan3.project, 'p3_body').text === 'Lorem ipsum dolor sit amet', plan3.leftovers);
  var cap = P.planPour(book, { sectionIds: ['s7'], startPageId: 'p4', fit: fakeFit, placeholders: ph, addPagesFrom: 'master:mp1', maxAddedPages: 1 });
  check('2.8 the pour adds at most the pages it is allowed, and says so', cap.pagesAdded === 0 && /stops at 1 added page/.test((cap.leftovers[0] || {}).why), cap.leftovers);
  var designer = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph, markOverridden: true });
  var why4 = rules.designChanges(book, designer.project);
  check('2.9 a Designer\'s pour marks a master page\'s frame as changed on its page (as typing does); a Content editor\'s never does, because that is the design',
    why4.length === 1 && /master link/.test(why4[0]) && el(designer.project, 'p3_head').overriddenFromMaster === true &&
    el(P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph }).project, 'p3_head').overriddenFromMaster === undefined, why4);
})();

/* ---------- 3 replacing, starting page, choosing sections ---------- */
(function () {
  var book = makeBook(), ph = P.collectPlaceholderTexts(book);
  var plan = P.planPour(book, { sectionIds: ['s5'], startPageId: 'p2', fit: fakeFit, placeholders: ph, replaceExisting: true });
  check('3.1 "Replace text in frames that already have words" writes over a frame with real words', el(plan.project, 'p2_quote').text === words(8, 'q'));
  var cover = P.planPour(book, { sectionIds: ['s1'], startPageId: 'p1', fit: fakeFit, placeholders: P.collectPlaceholderTexts(book, [{ name: 'Test template', buildPages: function () { return makeBook().pages; } }]) });
  check('3.2 the words the book\'s template put in a frame count as empty (the cover title of the template the book was made from)', el(cover.project, 'p1_title').text === 'Chapter One');
  var noTpl = P.planPour(book, { sectionIds: ['s1'], startPageId: 'p1', fit: fakeFit, placeholders: ph });
  var labels = P.collectPlaceholderTexts(book, [{ name: 'Test template', buildPages: function () { return [{ elements: [{ text: 'Contents' }, { text: 'Plate one caption words' }] }]; } }]);
  check('3.2b …a one-word template text ("Contents") counts only in the frame the template put it in: the word on its own, or typed in another frame, is not sample copy (section 7)',
    !P.isPlaceholderText('Contents', labels) && P.isPlaceholderText('Plate one caption words', labels) && P.isPlaceholderText('Section Heading', labels));
  check('3.3 …but a title someone wrote is kept (the pour starts on page 1 and passes it by)', el(noTpl.project, 'p1_title').text === 'Test template title' && el(noTpl.project, 'p2_head').text === 'Chapter One');
  var order = P.planPour(book, { sectionIds: ['s3', 's2'], startPageId: 'p2', fit: fakeFit, placeholders: ph });
  check('3.4 sections go in manuscript order whatever order they were chosen in', W(el(order.project, 'p2_bodyL').text)[0] === 'a1');
  var placed = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph }).project;
  var again = P.sectionsNotPlaced(placed).map(function (s) { return s.id; });
  check('3.5 after a pour, "not yet placed" is what was left over (the default choice for the next pour)', again.join() === 's7,s8', again);
  var replaced = P.planPour(placed, { sectionIds: ['s8'], startPageId: 'p2', fit: fakeFit, placeholders: ph, replaceExisting: true });
  check('3.6 a section whose only frame is written over is no longer marked as placed; one still in another frame is marked there',
    sec(replaced.project, 's8').assignedElementId === 'p2_bodyL' && !sec(replaced.project, 's2').assignedPageId && sec(replaced.project, 's3').assignedElementId === 'p2_bodyR' &&
    W(el(replaced.project, 'p2_bodyL').text).join(' ') === words(10, 'e'), { s2: sec(replaced.project, 's2'), s3: sec(replaced.project, 's3') });
  check('3.7 placeholder words: empty, "Lorem ipsum", the editor\'s new-frame words and the master page\'s are empty; a person\'s words are not',
    P.isPlaceholderText('', ph) && P.isPlaceholderText('  Lorem ipsum dolor sit amet ', ph) && P.isPlaceholderText('Section Heading', ph) &&
    P.isPlaceholderText('Master body sample copy', ph) && !P.isPlaceholderText('A real quote someone wrote here', ph));
  check('3.8 reading order: rows within 3 mm read left to right, then the next row', P.readingOrder([{ id: 'c', xMm: 10, yMm: 50 }, { id: 'b', xMm: 100, yMm: 12 }, { id: 'a', xMm: 10, yMm: 10 }])
    .map(function (x) { return x.id; }).join('') === 'abc');
})();

/* ---------- 4 a new page's layout ---------- */
(function () {
  var book = makeBook();
  var choices = P.pageLayoutChoices(book, book.pages[2], { includeBlank: true });
  check('4.1 the choices: each master page by name, a copy of the current page, and (Designers) an empty page like it',
    choices.map(function (c) { return c.id; }).join() === 'master:mp1,page:p3,blank:p3' && choices[0].label === 'A — Text page' && /A copy of page 3/.test(choices[1].label));
  check('4.2 Content editors are not offered the empty page', P.pageLayoutChoices(book, book.pages[2]).length === 2);
  var n = 0, id = function (p) { return 'x_' + p + '_' + (++n); };
  ['master:mp1', 'page:p3', 'page:p2', 'blank:p3'].forEach(function (choice) {
    var page = P.pageFromLayout(book, choice, { label: 'Page 3', newId: id });
    var after = P.insertPagesAfter(book, 'p2', [page]);
    var why = rules.designChanges(book, after);
    check('4.3 a page made from "' + choice + '" is accepted from a Content editor by the shared rules, with new frame ids', why.length === 0 && page.elements.every(function (e) { return /^x_el_/.test(e.id); }) &&
      after.pages[2].id === page.id && after.pages.every(function (p, i) { return p.orderIndex === i; }), why);
  });
  var mp = P.pageFromLayout(book, 'master:mp1', { newId: id }), cp = P.pageFromLayout(book, 'page:p2', { newId: id });
  check('4.4 from a master page the words are kept as the master has them; a copy of a page leaves its words and photos out, its running heads stay',
    mp.elements[1].text === 'Master heading words' && mp.elements.every(function (e) { return e.masterElementId; }) &&
    cp.elements.filter(function (e) { return e.type === 'text'; }).every(function (e) { return e.text === '' && !e.contentSectionId; }) &&
    cp.elements.filter(function (e) { return e.type === 'image'; })[0].image.src === '');
  var moved = P.pageFromLayout(book, 'page:p3', { newId: id });
  moved.elements[0].xMm += 5;
  check('4.5 …and a page whose frame was moved is refused (the rules still guard the layouts)', rules.designChanges(book, P.insertPagesAfter(book, 'p3', [moved])).length === 1);
  var two = makeBook();
  two.masterPages.unshift({ id: 'mp0', name: 'Z — Folio only', role: 'blank', description: '', backgroundColor: '#FFFFFF', elements: [JSON.parse(JSON.stringify(two.masterPages[0].elements[0]))] });
  var offered = P.pageLayoutChoices(two, two.pages[2]);
  check('4.6 the layout first offered for a pour\'s added pages has the frames the words need (not a master page with no text frame)',
    P.suggestedLayout(two, offered, ['body']) === 'master:mp1' && P.suggestedLayout(two, offered, ['quote']) === 'page:p3' &&
    P.layoutKinds(two, 'master:mp0').size === 0 && /none for text/.test(offered[0].detail), offered.map(function (o) { return o.id + ' ' + o.detail; }));
})();

/* ---------- 5 word counts ---------- */
(function () {
  var book = makeBook();
  var measure = function (e) { var n = W(e.text).length; return { isOverflowing: n > e.heightMm, overflowWords: Math.max(0, n - e.heightMm) }; };
  book.pages[3].elements[0].heightMm = 3;
  var c = P.editorialCounts(book, measure, P.collectPlaceholderTexts(book));
  var visible = 0, chars = 0;
  book.pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.type === 'text' && !e.hidden) { visible += W(e.text).length; chars += (e.text || '').length; } }); });
  check('5.1 words and characters per page add up to the book\'s total (hidden frames left out)', c.totalWords === visible && c.totalCharacters === chars &&
    c.pages.reduce(function (a, p) { return a + p.words; }, 0) === visible, { total: c.totalWords, visible: visible });
  check('5.2 spreads: the cover alone, then facing pairs', c.spreads.map(function (s) { return s.label; }).join('|') === 'Page 1 (cover)|Pages 2–3|Page 4');
  check('5.3 chapters, with the pages in no chapter on their own line', c.chapters.map(function (r) { return r.label + ':' + r.pageCount; }).join('|') === 'One:1|Two:1|Not in a chapter:2');
  check('5.4 text that doesn\'t fit, empty frames and frames with sample words are listed with their page', c.overflowing.length === 1 && c.overflowing[0].elementId === 'p4_blurb' &&
    c.overflowing[0].overflowWords === 5 && c.empty.map(function (r) { return r.elementId; }).join() === 'p2_cap,p2_head,p2_bodyL,p2_bodyR,p3_quote' &&
    c.sample.map(function (r) { return r.elementId; }).join() === 'p3_head,p3_body', { o: c.overflowing, e: c.empty, s: c.sample });
  check('5.5 the manuscript not on any page', c.notPlaced.length === 8 && c.sectionsPlaced === 0);
})();

/* ---------- 6 photo resolution ---------- */
(function () {
  var R = load('components/PhotoResolutionBadge.tsx');
  var at = function (w, h, nw, nh, zoom) { return R.photoPrintResolution(photo('x', 0, 0, w, h, nw, nh, zoom)); };
  var a = at(254, 254, 3000, 3000), b = at(254, 127, 3000, 3000, 2), c = at(254, 254, 1000, 1000);
  check('6.1 effective resolution: the photo\'s pixels over the frame\'s print size in inches (the smaller side, as the print check does), lower when zoomed in',
    Math.round(a.ppi) === 300 && Math.round(b.ppi) === 150 && Math.round(c.ppi) === 100, [a.ppi, b.ppi, c.ppi]);
  check('6.2 under 150: too low; 150–250: low; 300 and more: fine', R.printQuality(149).level === 'too_low' && R.printQuality(150).level === 'low' &&
    R.printQuality(249).level === 'low' && R.printQuality(300).level === 'good' && /Too low for print/.test(R.printQuality(100).label) && /Low for print/.test(R.printQuality(200).label));
  check('6.3 a frame with no photo, or no pixel size, has no resolution', R.photoPrintResolution({ type: 'image', widthMm: 10, heightMm: 10, image: { src: '' } }) === null);
})();

/* ---------- 7 one-word template words (Phase 4): the template's in its own frame, a contents page's heading kept ---------- */
(function () {
  function pageOf(b, id) { return b.pages.filter(function (p) { return p.id === id; })[0]; }
  function bookFromTemplate() {
    var b = makeBook();
    b.masterPages[0].elements.push(frame('m_kicker', 'subheading', 18, 12, 4, 'Chapter'));
    b.pages.splice(1, 0, { id: 'toc', orderIndex: 1, label: 'Contents', role: 'table_of_contents', backgroundColor: '#F7F5F0', elements: [
      frame('toc_head', 'heading', 20, 20, 6, 'Contents'),
      frame('toc_entries', 'caption', 20, 40, 30, 'Introduction\nPlates\nCredits'),
    ] });
    b.pages.forEach(function (p, i) { p.orderIndex = i; });
    el(b, 'p3_head').text = 'Milestones';                                   // the template's one-word heading
    el(b, 'p3_head').masterElementId = undefined;
    pageOf(b, 'p3').elements.push(frame('p3_kicker', 'subheading', 20, 12, 4, 'Chapter', { masterElementId: 'm_kicker' })); // the master's one word
    return b;
  }
  var book = bookFromTemplate();
  var built = JSON.parse(JSON.stringify(book.pages));                       // the template as it builds: the same frames and words
  var tpl = [{ name: 'Test template', buildPages: function () { return JSON.parse(JSON.stringify(built)); } }];
  // what someone typed since: the same single word in frames the template did not put it in
  el(book, 'p4_blurb').text = 'Milestones';
  pageOf(book, 'p2').elements.push(frame('p2_kicker', 'subheading', 120, 12, 4, 'Chapter'));
  var ph = P.collectPlaceholderTexts(book, tpl);

  check('7.1 a one-word template heading ("Milestones") is a placeholder in the frame the template put it in, whatever its word count',
    P.isPlaceholderText('Milestones', ph, el(book, 'p3_head')));
  check('7.2 …but not the same word typed in another frame, nor the word on its own',
    !P.isPlaceholderText('Milestones', ph, el(book, 'p4_blurb')) && !P.isPlaceholderText('Milestones', ph));
  check('7.3 a master page\'s one-word text is a placeholder in a page frame linked to that master frame, not in an unlinked frame',
    P.isPlaceholderText('Chapter', ph, el(book, 'p3_kicker')) && !P.isPlaceholderText('Chapter', ph, el(book, 'p2_kicker')));
  check('7.4 …and the key it is kept under is never a frame\'s words (no false match from the words alone)',
    !P.isPlaceholderText('chapter', ph) && Array.from(ph).every(function (k) { return k.indexOf(' ') !== -1 || k.charCodeAt(0) === 1; }));

  var plan = P.planPour(book, { sectionIds: ['s1', 's6'], startPageId: 'p3', fit: fakeFit, placeholders: ph });
  check('7.5 the pour fills the frames still holding the master\'s and the template\'s one-word words, in reading order', el(plan.project, 'p3_kicker').text === 'Chapter One' &&
    el(plan.project, 'p3_head').text === 'Chapter Two' && el(plan.project, 'p3_head').contentSectionId === 's6', [el(plan.project, 'p3_kicker').text, el(plan.project, 'p3_head').text]);
  var all = P.planPour(book, { sectionIds: ALL, startPageId: 'toc', fit: fakeFit, placeholders: ph });
  check('7.6 a contents page\'s heading ("Contents") is kept: a pour starting on the contents page passes it by, the heading goes to the next heading frame',
    el(all.project, 'toc_head').text === 'Contents' && !el(all.project, 'toc_head').contentSectionId && el(all.project, 'p2_head').text === 'Chapter One',
    { toc: el(all.project, 'toc_head').text, p2: el(all.project, 'p2_head').text });
  check('7.7 …and the typed one-word blurb is never written over', el(all.project, 'p4_blurb').text === 'Milestones');
  var chosen = P.planPour(book, { sectionIds: ['s1'], startPageId: 'toc', fit: fakeFit, placeholders: ph, replaceExisting: true });
  check('7.8 …unless the person chose to replace words: then the contents heading is filled like any frame', el(chosen.project, 'toc_head').text === 'Chapter One');
  var c = P.editorialCounts(book, function () { return { isOverflowing: false, overflowWords: 0 }; }, ph);
  var sample = c.sample.map(function (r) { return r.elementId; });
  check('7.9 word counts: the template\'s one-word heading and the master\'s word are listed as sample words; "Contents" and the typed words are not',
    sample.indexOf('p3_head') !== -1 && sample.indexOf('p3_kicker') !== -1 && sample.indexOf('toc_head') === -1 &&
    sample.indexOf('p4_blurb') === -1 && sample.indexOf('p2_kicker') === -1, sample);
  check('7.10 by the shared rules the pour is still content only', rules.designChanges(book, all.project).length === 0, rules.designChanges(book, all.project));
})();

/* ---------- 8 only the book's body (design team QA, 30 Nov 2026: a pour from page 2 wrote the title page, the contents and the back cover, and added pages after it) ---------- */
(function () {
  function bodyBook() {
    var b = makeBook();
    var tpl = function (id, role, label, els) { return { id: id, orderIndex: 0, label: label, role: role, backgroundColor: '#FFFFFF', elements: els }; };
    b.pages = [
      b.pages[0],
      tpl('cp', 'copyright', 'Copyright', [frame('cp_note', 'caption', 20, 200, 20, '')]),
      tpl('tp', 'title_page', 'Title page', [frame('tp_title', 'display', 20, 40, 6, ''), frame('tp_sub', 'subheading', 20, 60, 6, '')]),
      tpl('toc', 'table_of_contents', 'Contents', [frame('toc_entries', 'body', 20, 40, 60, '')]),
      b.pages[1], b.pages[2],
      tpl('ack', 'closing_page', 'List of works', [frame('ack_body', 'body', 20, 40, 60, '')]),
      tpl('bc', 'back_cover', 'Back cover', [frame('bc_title', 'heading', 20, 20, 6, ''), frame('bc_blurb', 'body', 20, 40, 40, ''),
        frame('bc_barcode', 'caption', 20, 200, 6, '', { name: 'Barcode note' }), frame('bc_pub', 'caption', 20, 210, 6, '', { name: 'Publisher' })]),
    ];
    b.pages.forEach(function (p, i) { p.orderIndex = i; });
    return b;
  }
  var book = bodyBook(), ph = P.collectPlaceholderTexts(book), n = 0;
  var roles = book.pages.map(function (p, i) { return P.isBodyPage(book.pages, i) ? 'body' : p.role; });
  check('8.1 the body: not the covers, copyright, title or contents pages, nor the back matter before the back cover; new pages go before the back matter',
    roles.join() === 'front_cover,copyright,title_page,table_of_contents,body,body,closing_page,back_cover' && P.insertionIndex(book.pages) === 6, roles);
  var long = P.planPour(book, { sectionIds: ALL, startPageId: 'tp', fit: fakeFit, placeholders: ph, addPagesFrom: 'master:mp1', newId: function (p) { return 'b_' + p + '_' + (++n); } });
  var out = long.project, untouched = ['cp_note', 'toc_entries', 'ack_body', 'bc_title', 'bc_blurb', 'bc_barcode', 'bc_pub'];
  check('8.2 a pour told to start on the title page writes it, and the plan says so; it never writes the contents, the back matter or the back cover (it wrote all three in QA)',
    el(out, 'tp_title').text === 'Chapter One' && untouched.every(function (id) { return el(out, id).text === ''; }) && el(out, 'p2_bodyL').text.indexOf('a1') === 0 &&
    long.nonBodyPagesWritten.length === 1 && long.nonBodyPagesWritten[0].pageNumber === 3 && long.nonBodyPagesWritten[0].label === 'Title page',
    { texts: untouched.map(function (id) { return id + '=' + el(out, id).text.slice(0, 12); }), warn: long.nonBodyPagesWritten });
  var ids = out.pages.map(function (p) { return p.id; });
  check('8.3 …and the pages it adds go in before the back matter and the back cover, never after them',
    long.pagesAdded === 2 && ids.slice(-2).join() === 'ack,bc' && ids.indexOf('p3') === 5 && /^b_pg_/.test(ids[6]) && /^b_pg_/.test(ids[7]), ids);
  var fromBody = P.planPour(book, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph });
  check('8.4 a pour from a body page writes no page that is not the body, and has nothing to say about it', fromBody.nonBodyPagesWritten.length === 0 &&
    untouched.every(function (id) { return el(fromBody.project, id).text === ''; }));
  var furn = makeBook();
  furn.pages[1].elements.push(frame('p2_pub', 'caption', 120, 5, 10, '', { name: 'Publisher' }), frame('p2_isbn', 'body', 120, 60, 40, '', { name: 'ISBN and barcode' }));
  furn.pages[1].elements = furn.pages[1].elements.filter(function (e) { return e.id !== 'p2_cap'; });
  var fp = P.planPour(furn, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(furn) });
  check('8.5 never a publisher, barcode or credit frame, whatever its kind: the caption waits for a caption frame, the body text for a body frame',
    el(fp.project, 'p2_pub').text === '' && el(fp.project, 'p2_isbn').text === '' && P.isPourableFrame(el(furn, 'p2_bodyL')) && !P.isPourableFrame(el(furn, 'p2_pub')),
    fp.placements.map(function (x) { return x.sectionId + ':' + x.pieces.map(function (q) { return q.elementId; }).join('+'); }));
  /* the layout offered for added pages: the plain body-text layout with the most body text, never an opener */
  var lay = makeBook();
  lay.masterPages.push({ id: 'mpo', name: 'C — Section opener', role: 'chapter_opener', description: '', backgroundColor: '#FFFFFF', elements: [
    frame('o_head', 'heading', 20, 20, 6, 'Opener'), frame('o_body', 'body', 20, 40, 120, 'Opener intro'), frame('o_cap', 'caption', 20, 200, 10, 'Caption')] });
  var offered = P.pageLayoutChoices(lay, lay.pages[2]);
  var probe = function (id) { return P.pageFromLayout(lay, id, { newId: function () { return 'x'; } }); };
  check('8.6 the layout first offered for a pour\'s added pages is plain body text, never the section opener, though the opener has every kind still needed',
    P.suggestedLayout(lay, offered, ['heading', 'body', 'caption']) === 'master:mp1' && P.plainBodyCapacity(probe('master:mpo')) === 0 &&
    P.plainBodyCapacity(probe('master:mp1')) === 80 * 50, offered.map(function (o) { return o.id; }));
  /* running heads of added pages: the chapter they are in */
  var rh = makeBook();
  rh.pages[2].elements.push({ id: 'p3_hdr', name: 'Running Header', type: 'header', xMm: 18, yMm: 8, widthMm: 160, heightMm: 6, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 8,
    textRole: 'running_head', text: 'CHAPTER TWO', textStyle: style, masterElementId: 'm_hdr' });
  var rp = P.planPour(rh, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(rh), addPagesFrom: 'master:mp1' });
  var addedHdr = rp.project.pages[3].elements.filter(function (e) { return e.type === 'header'; })[0];
  check('8.7 an added page\'s running head says the chapter it is in (the page before it), not its layout\'s sample ("THE BOOK")', rp.pagesAdded === 2 && addedHdr.text === 'CHAPTER TWO', addedHdr && addedHdr.text);
  /* small fixes, 4 Dec 2026 (QA 30 Nov): a running head naming an earlier chapter says the chapter the added page is in */
  var rh2 = makeBook();
  rh2.pages[2].elements.push(Object.assign({}, rh.pages[2].elements[rh.pages[2].elements.length - 1], { text: 'One' }));
  var rp2 = P.planPour(rh2, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(rh2), addPagesFrom: 'master:mp1' });
  var hdr2 = rp2.project.pages[3].elements.filter(function (e) { return e.type === 'header'; })[0];
  check('8.8 …and when the page before names an earlier chapter (the book\'s chapter "One"), the added page names the chapter it is in: the last heading poured on it or before it ("Chapter Two")',
    rp2.pagesAdded === 2 && hdr2.text === 'Chapter Two' && el(rp2.project, 'p3_hdr').text === 'One', hdr2 && hdr2.text);
  var rh3 = makeBook();
  rh3.chapters.push({ id: 'ch3', number: 3, title: '2', orderIndex: 2 });
  rh3.pages[2].elements.push(Object.assign({}, rh.pages[2].elements[rh.pages[2].elements.length - 1], { text: '2' }));
  var rp3 = P.planPour(rh3, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(rh3), addPagesFrom: 'master:mp1' });
  check('8.8a …a running head that is only a number (a section\'s numeral, "2") keeps it', rp3.project.pages[3].elements.filter(function (e) { return e.type === 'header'; })[0].text === '2');
  check('8.8b …a chapter name is a chapter\'s title or a title on a body page before, never the cover\'s or the book\'s name',
    JSON.stringify(Array.from(P.chapterNamesBefore(rh2.pages, 3, 'Test book', rh2.chapters)).sort()) === JSON.stringify(['one', 'section heading', 'two']) &&
    !P.chapterNamesBefore(rh2.pages, 3, 'Section Heading', []).has('section heading') && !P.chapterNamesBefore(rh2.pages, 3, '', []).has('test template title'));
  /* a heading too long for a heading frame: passed over, and now named (small fixes, 4 Dec 2026) */
  var tl = makeBook();
  sec(tl, 's6').body = 'Chapter Two Is A Rather Long Heading';
  tl.pages[2].elements.push(frame('p3_head2', 'heading', 20, 100, 10, ''));
  var tp = P.planPour(tl, { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: P.collectPlaceholderTexts(tl) });
  check('8.9 a heading too long for the first heading frame goes whole into the next one, and the frame left empty is named with its page and the heading',
    el(tp.project, 'p3_head').text === '' && el(tp.project, 'p3_head2').text === 'Chapter Two Is A Rather Long Heading' &&
    JSON.stringify(tp.headingFramesPassedOver) === JSON.stringify([{ pageNumber: 3, heading: 'Chapter two' }]), tp.headingFramesPassedOver);
  var none = P.planPour(makeBook(), { sectionIds: ALL, startPageId: 'p2', fit: fakeFit, placeholders: ph });
  var MODAL = require('fs').readFileSync(path.join(APP, 'src', 'components', 'PourManuscriptModal.tsx'), 'utf8');
  check('8.9b …none when every heading fits; the pour dialog says it (which page, which heading, what to do)', none.headingFramesPassedOver.length === 0 &&
    /plan\.headingFramesPassedOver\.length > 0 &&/.test(MODAL) && /left\s+empty because the heading was too long for/.test(MODAL) && /Shorten the heading or make the frame larger to keep it there\./.test(MODAL));
})();

process.stdout.write('books-pour: ' + passed + ' passed, ' + failed + ' failed (' + fitCalls + ' fits measured)\n');
process.exit(failed ? 1 : 0);
