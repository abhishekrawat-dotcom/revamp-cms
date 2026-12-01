// node functions/lib/books-library.test.js — Books Phase 5, the template library's own logic (books-app/src/engines/
// templateLibrary.ts), bundled in memory with the editor's esbuild (nothing is written to books/) and run here:
//   the premium templates grouped by the owner's four categories in the brief's order (the five Phase 3 templates in
//   theirs); search by name, tags and description; the category, shape and size, page count and tag filters;
//   favourites and Recently used (newest first, capped at 8); the payloads a Designer saves for a page, a spread and a
//   whole book (complete: pages, master pages, design system, size, print settings) and the 900 KB check; pages put
//   into another book with new ids (and only the master page and chapter links that book has); a new book from a saved
//   one; a saved template copied, read back, and previewed page by page or spread by spread.
// No network, no database, no AI. Exits 1 on any failure.
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 900) : '') + '\n'); }
var ROOT = path.join(__dirname, '..', '..'), APP = path.join(ROOT, 'books-app');
var esbuild = require(path.join(APP, 'node_modules', 'esbuild'));

var bundle = esbuild.buildSync({
  stdin: {
    contents: [
      "export * from './src/engines/templateLibrary';",
      "export { insertPagesAfter } from './src/engines/pourEngine';",
      "export { PREMIUM_BOOK_TEMPLATES, PREMIUM_TEMPLATE_DETAILS } from './src/data/premiumTemplates';",
    ].join('\n'),
    resolveDir: APP,
    sourcefile: 'books-library-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'lucide-react'],
});
var mod = { exports: {} };
vm.runInNewContext(bundle.outputFiles[0].text, { module: mod, exports: mod.exports, require: require, console: console, structuredClone: structuredClone, Date: Date, Math: Math,
  JSON: JSON, TextEncoder: TextEncoder }, { filename: 'books-library-bundle.js' });
var L = mod.exports;
function clone(v) { return JSON.parse(JSON.stringify(v)); }

/* ---------- 1 the four groups ---------- */
check('1.1 the four groups, in the brief\'s order', JSON.stringify(L.LIBRARY_GROUPS) === JSON.stringify(['Luxury & Premium Editorial', 'Architecture & Interior Design',
  'Corporate & Institutional', 'Art, Culture & Heritage']), L.LIBRARY_GROUPS);
var mixed = [
  { id: 'h1', category: 'Art, Culture & Heritage' }, { id: 'c1', category: 'Corporate & Institutional' }, { id: 'x1', category: 'Something else' },
  { id: 'l1', category: 'Luxury & Premium Editorial' }, { id: 'c2', category: 'Corporate & Institutional' }, { id: 'h2', category: 'Art, Culture & Heritage' },
];
var groups = L.groupByCategory(mixed);
check('1.2 grouped in the brief\'s order whatever order they come in; a group with none is left out; any other category after the four',
  JSON.stringify(groups.map(function (g) { return g.category; })) === JSON.stringify(['Luxury & Premium Editorial', 'Corporate & Institutional', 'Art, Culture & Heritage', 'Something else']),
  groups.map(function (g) { return g.category; }));
check('1.3 …each group keeps its templates in their own order', JSON.stringify(groups[1].items.map(function (x) { return x.id; })) === '["c1","c2"]' &&
  JSON.stringify(groups[2].items.map(function (x) { return x.id; })) === '["h1","h2"]');
check('1.4 the dashboard\'s sentence counts each group', L.groupCountsSentence(mixed) === '6 premium templates: 1 Luxury & Premium Editorial, 2 Corporate & Institutional, 2 Art, Culture & Heritage and 1 Something else',
  L.groupCountsSentence(mixed));

var P = L.PREMIUM_BOOK_TEMPLATES;
var byId = {}; P.forEach(function (t) { byId[t.id] = t; });
check('1.5 the five Phase 3 templates are in the owner\'s groups: Awards Annual, Leadership Conversations, Legacy Monograph and Impact Report in Corporate & Institutional; Architecture & Place in Architecture & Interior Design',
  byId.tpl_premium_awards_annual.category === 'Corporate & Institutional' && byId.tpl_premium_leadership_conversations.category === 'Corporate & Institutional' &&
  byId.tpl_premium_legacy_monograph.category === 'Corporate & Institutional' && byId.tpl_premium_impact_report.category === 'Corporate & Institutional' &&
  byId.tpl_premium_architecture_place.category === 'Architecture & Interior Design', P.map(function (t) { return [t.name, t.category]; }));
check('1.6 every premium template is in one of the four groups (none left in "Premium Editorial")', P.every(function (t) { return L.LIBRARY_GROUPS.indexOf(t.category) !== -1; }),
  P.filter(function (t) { return L.LIBRARY_GROUPS.indexOf(t.category) === -1; }).map(function (t) { return [t.name, t.category]; }));
var pg = L.groupByCategory(P);
check('1.7 the premium templates group into the four, in order', pg.every(function (g, i) { return i === 0 || L.LIBRARY_GROUPS.indexOf(g.category) > L.LIBRARY_GROUPS.indexOf(pg[i - 1].category); }) &&
  pg.reduce(function (n, g) { return n + g.items.length; }, 0) === P.length, pg.map(function (g) { return g.category + ' ' + g.items.length; }));

/* ---------- 2 search and filters ---------- */
function entry(id, o) {
  return Object.assign({ id: id, name: id, description: '', tagline: '', tags: [], category: 'Corporate & Institutional', widthMm: 210, heightMm: 270, pageCount: 16, source: 'premium', kind: 'book' }, o);
}
var E = [
  entry('awards', { name: 'Awards Annual', description: 'Winners, citations and the jury', tags: ['awards', 'winners', 'jury'], widthMm: 230, heightMm: 300, pageCount: 18 }),
  entry('place', { name: 'Architecture & Place', category: 'Architecture & Interior Design', description: 'Plates of buildings', tags: ['architecture', 'plates'], widthMm: 280, heightMm: 280, pageCount: 16 }),
  entry('legacy', { name: 'Legacy Monograph', description: 'A company history in eras', tagline: 'Archive photographs and milestones', tags: ['heritage', 'timeline'], widthMm: 300, heightMm: 240, pageCount: 17 }),
  entry('café', { name: 'Café Society', category: 'Art, Culture & Heritage', description: 'Portraits of a city\'s cafés', tags: ['people', 'city'], widthMm: 210, heightMm: 270, pageCount: 12 }),
  entry('long', { name: 'Grand Survey', category: 'Luxury & Premium Editorial', description: 'A long book', tags: ['plates', 'luxury'], widthMm: 240, heightMm: 300, pageCount: 24 }),
];
function ids(list) { return list.map(function (e) { return e.id; }).join(','); }
function F(o) { return Object.assign({}, L.NO_FILTERS, o); }
check('2.1 no filters: everything', ids(L.filterEntries(E, L.NO_FILTERS, [])) === 'awards,place,legacy,café,long' && L.filtersActive(L.NO_FILTERS) === false);
check('2.2 search finds the name', ids(L.filterEntries(E, F({ search: 'awards annual' }), [])) === 'awards');
check('2.3 …a tag', ids(L.filterEntries(E, F({ search: 'timeline' }), [])) === 'legacy');
check('2.4 …the description and the line under the name', ids(L.filterEntries(E, F({ search: 'jury' }), [])) === 'awards' && ids(L.filterEntries(E, F({ search: 'milestones' }), [])) === 'legacy');
check('2.5 …every word must be there, in any case and with or without accents', ids(L.filterEntries(E, F({ search: 'PLATES buildings' }), [])) === 'place' &&
  ids(L.filterEntries(E, F({ search: 'cafe' }), [])) === 'café' && ids(L.filterEntries(E, F({ search: 'plates nowhere' }), [])) === '');
check('2.6 the category filter', ids(L.filterEntries(E, F({ category: 'Architecture & Interior Design' }), [])) === 'place' && L.filtersActive(F({ category: 'Architecture & Interior Design' })));
check('2.7 the shape filter: portrait, landscape, square', ids(L.filterEntries(E, F({ shape: 'portrait' }), [])) === 'awards,café,long' &&
  ids(L.filterEntries(E, F({ shape: 'landscape' }), [])) === 'legacy' && ids(L.filterEntries(E, F({ shape: 'square' }), [])) === 'place');
var shapes = L.shapeOptions(E);
check('2.8 the size choices: the three shapes, then each size there is (largest page first), named with its shape',
  JSON.stringify(shapes.slice(0, 4).map(function (s) { return s.value; })) === '["all","portrait","landscape","square"]' &&
  shapes.slice(4).map(function (s) { return s.label; }).join(' | ') === '280 × 280 mm, square | 240 × 300 mm, portrait | 300 × 240 mm, landscape | 230 × 300 mm, portrait | 210 × 270 mm, portrait',
  shapes.map(function (s) { return s.label; }));
var size230 = shapes.filter(function (s) { return /230 × 300/.test(s.label); })[0].value;
check('2.9 …choosing a size keeps that size only', ids(L.filterEntries(E, F({ shape: size230 }), [])) === 'awards', size230);
check('2.10 the page count filter: up to 14, 15 to 18, 19 or more', ids(L.filterEntries(E, F({ pages: 'short' }), [])) === 'café' &&
  ids(L.filterEntries(E, F({ pages: 'medium' }), [])) === 'awards,place,legacy' && ids(L.filterEntries(E, F({ pages: 'long' }), [])) === 'long' &&
  L.PAGE_COUNT_FILTERS.length === 4 && L.PAGE_COUNT_FILTERS[0].id === 'any');
check('2.11 tag chips: a template needs every tag chosen', ids(L.filterEntries(E, F({ tags: ['plates'] }), [])) === 'place,long' &&
  ids(L.filterEntries(E, F({ tags: ['plates', 'luxury'] }), [])) === 'long' && ids(L.filterEntries(E, F({ tags: ['PLATES'] }), [])) === 'place,long');
check('2.12 favourites only', ids(L.filterEntries(E, F({ onlyFavourites: true }), ['legacy', 'awards'])) === 'awards,legacy' && ids(L.filterEntries(E, F({ onlyFavourites: true }), [])) === '');
check('2.13 filters together', ids(L.filterEntries(E, F({ search: 'a', shape: 'portrait', pages: 'medium' }), [])) === 'awards');
var tags = L.topTags(E.concat([entry('z', { tags: ['plates', 'premium', 'Jury'] })]), 3);
check('2.14 tag chips are the tags most templates share, most used first, never "premium"', JSON.stringify(tags) === '["plates","jury","architecture"]', tags);

/* ---------- 3 favourites and recently used ---------- */
var raw = { favourites: ['tpl_a', 'tpl_a', 'bad id!', 7, 'tpl_b'], recent: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10'] };
var np = L.normalisePrefs(raw);
check('3.1 what the server answers is made safe: ids only, each once, recent kept to 8', JSON.stringify(np.favourites) === '["tpl_a","7","tpl_b"]' && np.recent.length === 8 && np.recent[0] === 'r1' &&
  JSON.stringify(L.normalisePrefs(null)) === '{"favourites":[],"recent":[]}', np);
check('3.2 a star adds a template first; a second star takes it off', JSON.stringify(L.toggleFavourite(['a', 'b'], 'c')) === '["c","a","b"]' &&
  JSON.stringify(L.toggleFavourite(['a', 'b', 'c'], 'b')) === '["a","c"]');
var rec = [];
['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10'].forEach(function (id) { rec = L.recordRecent(rec, id); });
check('3.3 Recently used: the newest first, capped at 8', rec.length === 8 && L.MAX_RECENT === 8 && JSON.stringify(rec) === '["t10","t9","t8","t7","t6","t5","t4","t3"]', rec);
rec = L.recordRecent(rec, 't5');
check('3.4 …a template used again moves to the front, never twice', JSON.stringify(rec) === '["t5","t10","t9","t8","t7","t6","t4","t3"]', rec);
var items = [{ id: 't3' }, { id: 't5' }, { id: 't9' }];
check('3.5 …shown in that order, a template no longer in the library left out', ids(L.orderByRecent(items, ['t9', 'gone', 't3', 't5'])) === 't9,t3,t5');
var SERVER = fs.readFileSync(path.join(__dirname, 'api-books.js'), 'utf8');
check('3.6 the editor and the server keep the same 8 and the same 900 KB', /var MAX_RECENT = 8, MAX_FAVOURITES = 200;/.test(SERVER) && L.MAX_FAVOURITES === 200 &&
  /MAX_TEMPLATE_BYTES = 900 \* 1024/.test(SERVER) && L.MAX_TEMPLATE_BYTES === 900 * 1024 && String(L.TEMPLATE_ID_RE) === '/^[A-Za-z0-9_-]{1,100}$/' &&
  /var ID_RE = \/\^\[A-Za-z0-9_-\]\{1,100\}\$\/;/.test(SERVER));

/* ---------- 4 what a Designer saves ---------- */
var style = { fontFamily: 'Lora', fontSizePt: 10, fontWeight: 400, color: '#111', lineHeight: 1.4, letterSpacingEm: 0, textAlign: 'left', verticalAlign: 'top', paragraphSpacingMm: 0, columns: 1, columnGapMm: 5, insetMm: 0 };
function el(id, type, extra) { return Object.assign({ id: id, name: id, type: type, xMm: 10, yMm: 10, widthMm: 50, heightMm: 20, rotation: 0, opacity: 1, locked: false, hidden: false, zIndex: 1 }, extra || {}); }
function pageOf(id, i, extra) {
  return Object.assign({ id: id, orderIndex: i, label: 'Page ' + (i + 1), role: 'editorial_text', backgroundColor: '#FAFAF7', elements: [
    el(id + '_head', 'text', { textRole: 'heading', text: 'Heading ' + i, textStyle: style, groupId: 'g1' }),
    el(id + '_body', 'text', { textRole: 'body', text: 'Body words — “quoted” ' + i, textStyle: style, groupId: 'g1', contentSectionId: 'sec_' + i }),
    el(id + '_img', 'image', { image: { src: '/api/books/asset/as_' + String(i).padStart(20, '0') + '/display', assetId: 'as_' + String(i).padStart(20, '0'), alt: 'Photo', fit: 'cover', zoom: 1, focalX: 50, focalY: 50 } }),
  ] }, extra || {});
}
var master = { id: 'mp_text', name: 'A — Text', role: 'editorial_text', description: '', backgroundColor: '#FAFAF7', elements: [el('mp_text_head', 'text', { textRole: 'heading', text: 'Master', textStyle: style })] };
function book() {
  var pages = [0, 1, 2, 3, 4].map(function (i) { return pageOf('p' + i, i, i === 0 ? { role: 'front_cover', label: 'Cover' } : { chapterId: 'ch1', masterPageId: 'mp_text' }); });
  pages[1].elements[0].masterElementId = 'mp_text_head';
  return {
    id: 'book_src', name: 'Source Book', subtitle: 'A subtitle', category: 'Corporate & Institutional', status: 'draft', unit: 'mm', coverThumbnail: '/books/samples/x.jpg',
    dimensions: { widthMm: 230, heightMm: 300, orientation: 'portrait', margins: { top: 20, bottom: 20, inner: 18, outer: 18 }, bleedMm: 3, columns: 6, gutterMm: 5 },
    designSystem: { name: 'DS', colors: { paper: '#FAFAF7' }, typography: { bodyFont: 'Lora' } }, masterPages: [master],
    chapters: [{ id: 'ch1', number: 1, title: 'One', orderIndex: 0 }], contentSections: [{ id: 'sec_1', title: 'S', kind: 'body', body: 'text', orderIndex: 0 }],
    imageAssets: [{ id: 'as_' + '1'.padStart(20, '0'), name: 'used.jpg', url: '/api/books/asset/as_' + '1'.padStart(20, '0') + '/display' }, { id: 'as_unused', name: 'unused.jpg', url: '/x/unused.jpg' }],
    pages: pages, templateReport: { id: 'r' }, printSettings: { bindingType: 'smyth_hardcover', targetDpi: 300, exportSpreads: true }, customDimensionPresets: [], createdAt: '1', updatedAt: '1',
  };
}
var B = book();
check('4.1 a spread is the page and the one facing it: the cover alone, then 2–3, 4–5; a last page alone', JSON.stringify(L.spreadPageIds(B.pages, 'p0')) === '["p0"]' &&
  JSON.stringify(L.spreadPageIds(B.pages, 'p1')) === '["p1","p2"]' && JSON.stringify(L.spreadPageIds(B.pages, 'p2')) === '["p1","p2"]' &&
  JSON.stringify(L.spreadPageIds(B.pages, 'p4')) === '["p3","p4"]' && JSON.stringify(L.spreadPageIds(B.pages.slice(0, 4), 'p3')) === '["p3"]' && L.spreadPageIds(B.pages, 'nope').length === 0);
var pp = L.pagesPayload(B, ['p2', 'p1']);
check('4.2 a saved spread: its pages in the book\'s order, as they are (words, groups, photos by their address), the size it was made for',
  JSON.stringify(pp.pages.map(function (p) { return p.id; })) === '["p1","p2"]' && pp.pages[0].elements[1].text === B.pages[1].elements[1].text &&
  pp.pages[1].elements[2].image.src === B.pages[2].elements[2].image.src && pp.pageSize.widthMm === 230 && pp.pageSize.heightMm === 300 && pp.sourceBook === 'Source Book', pp.pageSize);
pp.pages[0].elements[0].text = 'changed';
check('4.3 …a copy: changing the template never changes the book', B.pages[1].elements[0].text === 'Heading 1');
var bp = L.bookPayload(B);
check('4.4 a saved book holds what a new book needs: pages, master pages, design system, size, print settings, chapters',
  bp.book.pages.length === 5 && bp.book.masterPages.length === 1 && bp.book.designSystem.name === 'DS' && bp.book.dimensions.widthMm === 230 &&
  bp.book.printSettings.bindingType === 'smyth_hardcover' && bp.book.chapters.length === 1 && bp.book.name === 'Source Book' && bp.book.coverThumbnail === '/books/samples/x.jpg');
check('4.5 …the photos its pages use, by address (not the rest of the library); never its manuscript, history or id',
  bp.book.imageAssets.length === 1 && bp.book.imageAssets[0].name === 'used.jpg' && !('contentSections' in bp.book) && !('templateReport' in bp.book) && !('id' in bp.book) && !('status' in bp.book), bp.book.imageAssets);
check('4.6 the size is the JSON in UTF-8 bytes (what the server weighs)', L.payloadBytes({ a: 'é' }) === 10 && L.payloadBytes(bp) === Buffer.byteLength(JSON.stringify(bp)));
var ok = L.sizeCheck('book', bp);
check('4.7 a small book fits', ok.ok === true && ok.message === '' && ok.bytes > 0);
var big = { book: Object.assign(clone(bp.book), { pages: bp.book.pages.concat([pageOf('huge', 9, { elements: [el('x', 'text', { text: new Array(950 * 1024).join('a') })] })]) }) };
var tooBig = L.sizeCheck('book', big);
check('4.8 a book over 900 KB is refused before it is sent, saying so plainly and suggesting spreads', tooBig.ok === false &&
  /^This book is too large to keep as one template \(\d+ KB; a template holds up to 900 KB\)\. Save its spreads as templates instead\.$/.test(tooBig.message), tooBig.message);
var tooBigPage = L.sizeCheck('spread', { pages: big.book.pages.slice(-1) });
check('4.9 …a page or spread over 900 KB says what to do too', tooBigPage.ok === false && /^This spread is too large to keep as a template/.test(tooBigPage.message) && !/\bET\b/.test(tooBig.message + tooBigPage.message));
check('4.10 the limit is exactly 900 KB', L.sizeCheck('page', { s: new Array(900 * 1024 - 7).join('a') }).ok === true && L.sizeCheck('page', { s: new Array(900 * 1024 - 5).join('a') }).ok === false);
check('4.11 tags typed with commas: trimmed, lower case, each once', JSON.stringify(L.parseTags(' Gallery, full bleed;gallery,\nOpener ,, ')) === '["gallery","full bleed","opener"]' && L.parseTags('').length === 0);
var rcd = L.newTemplateRecord({ id: 'ctpl_spread_1', kind: 'spread', title: '  Opening spread ', category: '', description: ' For chapter openings ', tags: ['opener'], payload: pp, now: '2026-11-30T10:00:00.000Z' });
check('4.12 the record PUT /template keeps: its kind, My Templates, the name, the category (My Templates when none), the description, tags and the pages',
  rcd.templateKind === 'spread' && rcd.collectionName === 'My Templates' && rcd.title === 'Opening spread' && rcd.category === 'My Templates' && rcd.description === 'For chapter openings' &&
  rcd.tags[0] === 'opener' && rcd.payload.pages.length === 2 && rcd.createdAt === rcd.updatedAt, rcd);
check('4.13 …a name is always given', L.newTemplateRecord({ id: 'x', kind: 'page', title: ' ', category: 'Corporate & Institutional', description: '', tags: [], payload: pp, now: 'n' }).title === 'Untitled template');
var cats = L.categoryChoices([{ category: 'Chapter openers' }, { category: 'Corporate & Institutional' }, { category: 'Alpha' }, { category: '' }, { category: 'Chapter openers' }]);
check('4.14 the categories to save in: the four groups, My Templates, then the team\'s own (each once, A to Z)',
  JSON.stringify(cats) === JSON.stringify(['Luxury & Premium Editorial', 'Architecture & Interior Design', 'Corporate & Institutional', 'Art, Culture & Heritage', 'My Templates', 'Alpha', 'Chapter openers']), cats);

/* ---------- 5 reading a saved template back ---------- */
var stored = JSON.parse(JSON.stringify(Object.assign({}, rcd, { createdBy: 'des.igner@example.com', updatedBy: 'des.igner@example.com' }))); // as GET /templates answers
var bookRec = JSON.parse(JSON.stringify(L.newTemplateRecord({ id: 'ctpl_book_1', kind: 'book', title: 'Annual', category: 'Corporate & Institutional', description: '', tags: [], payload: bp, now: 'n' })));
var legacy = { id: 'ctpl_book_old', templateKind: 'book', title: 'Old', category: '', tags: [], payload: { bookTemplate: { id: 'gen', name: 'Gen', dimensions: { widthMm: 210, heightMm: 297 }, designSystem: {}, pages: [pageOf('q0', 0)] } } };
var frame = { id: 'ctpl_el', templateKind: 'component', title: 'Frame', tags: [], payload: { element: el('e', 'text') } };
check('5.1 what each saved template is for', L.savedTemplateUse(stored) === 'pages' && L.savedTemplateUse(bookRec) === 'book' && L.savedTemplateUse(legacy) === 'legacy-book' &&
  L.savedTemplateUse(frame) === 'element' && L.savedTemplateUse({ id: 'b', templateKind: 'page', payload: { pages: 'nonsense' } }) === 'none' &&
  L.savedTemplateUse({ id: 'b', templateKind: 'book', payload: { book: { pages: [] } } }) === 'none');
var sv = L.savedPreview(stored), bv = L.savedPreview(bookRec), lv = L.savedPreview(legacy);
check('5.2 …and how it is previewed: its pages at the size they were made for', sv.pages.length === 2 && sv.widthMm === 230 && sv.heightMm === 300 &&
  bv.pages.length === 5 && bv.widthMm === 230 && lv.pages.length === 1 && lv.heightMm === 297 && L.savedPreview(frame) === null);
var se = L.entryOfSaved(stored), be = L.entryOfSaved(bookRec);
check('5.3 a saved spread and book are library entries (searchable, filterable); a saved frame is not', se.kind === 'spread' && se.pageCount === 2 && se.category === 'My Templates' &&
  se.source === 'saved' && be.kind === 'book' && be.pageCount === 5 && be.category === 'Corporate & Institutional' && L.entryOfSaved(frame) === null &&
  ids(L.filterEntries([se, be], F({ search: 'chapter openings' }), [])) === 'ctpl_spread_1');
check('5.4 the full preview steps through a book\'s cover, then facing pages; a spread together; a page alone',
  JSON.stringify(L.previewSpreads(5, 'book')) === '[[0],[1,2],[3,4]]' && JSON.stringify(L.previewSpreads(6, 'book')) === '[[0],[1,2],[3,4],[5]]' &&
  JSON.stringify(L.previewSpreads(2, 'spread')) === '[[0,1]]' && JSON.stringify(L.previewSpreads(1, 'page')) === '[[0]]' && L.previewSpreads(0, 'book').length === 0);
var dup = L.duplicateRecord(stored, 'ctpl_spread_2', '2026-11-30T11:00:00.000Z');
check('5.5 a copy is its own template: a new id and dates, "(copy)" after the name, who saved it left to the server, its pages copied',
  dup.id === 'ctpl_spread_2' && dup.title === 'Opening spread (copy)' && dup.createdAt === '2026-11-30T11:00:00.000Z' && !('createdBy' in dup) && !('updatedBy' in dup) &&
  dup.payload.pages !== stored.payload.pages && JSON.stringify(dup.payload) === JSON.stringify(stored.payload) && dup.templateKind === 'spread');

/* ---------- 6 using a saved template ---------- */
var n = 0;
function newId(prefix) { n++; return prefix + '_new' + n; }
var target = book();
target.id = 'book_target';
target.masterPages = [master];
target.chapters = [{ id: 'ch9', number: 1, title: 'Nine', orderIndex: 0 }];
var before = JSON.stringify(stored.payload);
var ins = L.pagesForInsert(stored.payload.pages, target, { newId: newId });
var allOld = {}; stored.payload.pages.forEach(function (p) { allOld[p.id] = 1; p.elements.forEach(function (e) { allOld[e.id] = 1; }); });
var newIds = []; ins.pages.forEach(function (p) { newIds.push(p.id); p.elements.forEach(function (e) { newIds.push(e.id); }); });
check('6.1 inserted pages get new ids: every page and frame, none the same as the template\'s, none twice',
  ins.pages.length === 2 && newIds.every(function (id) { return !allOld[id]; }) && new Set(newIds).size === newIds.length, newIds);
check('6.2 …groups get new ids too, the same within a page', ins.pages.every(function (p) { var g = p.elements[0].groupId; return g && g !== 'g1' && p.elements[1].groupId === g; }) &&
  ins.pages[0].elements[0].groupId !== ins.pages[1].elements[0].groupId);
check('6.3 …the words, photos and look stay as saved; the manuscript link is left out', ins.pages[0].elements[1].text === stored.payload.pages[0].elements[1].text &&
  ins.pages[1].elements[2].image.src === stored.payload.pages[1].elements[2].image.src && ins.pages.every(function (p) { return p.elements.every(function (e) { return !('contentSectionId' in e); }); }));
check('6.4 …a master page this book has stays linked (and the frame it has)', ins.pages[0].masterPageId === 'mp_text' && ins.pages[0].elements[0].masterElementId === 'mp_text_head' && ins.detached === 0);
check('6.5 …a chapter this book doesn\'t have is left out', ins.pages.every(function (p) { return !('chapterId' in p); }));
check('6.6 …the template itself is unchanged', JSON.stringify(stored.payload) === before);
var other = book(); other.masterPages = []; other.chapters = [];
var ins2 = L.pagesForInsert(stored.payload.pages, other, { newId: newId, chapterId: 'ch_here' });
check('6.7 into a book without that master page: the page stands on its own (no link, its frames as they are), and the count says so',
  ins2.detached === 2 && ins2.pages.every(function (p) { return !p.masterPageId && p.detachedFromMaster === true && p.elements.every(function (e) { return !e.masterElementId; }); }) &&
  ins2.pages[0].elements.length === 3);
check('6.8 …the chapter given (the current page\'s) is the one used', ins2.pages.every(function (p) { return p.chapterId === 'ch_here'; }));
var after = L.insertPagesAfter(target, 'p2', ins.pages);
check('6.9 they go in after the current page, the order renumbered, every id in the book still once',
  JSON.stringify(after.pages.map(function (p) { return p.id; })) === JSON.stringify(['p0', 'p1', 'p2', ins.pages[0].id, ins.pages[1].id, 'p3', 'p4']) &&
  after.pages.every(function (p, i) { return p.orderIndex === i; }) &&
  (function () { var all = []; after.pages.forEach(function (p) { all.push(p.id); p.elements.forEach(function (e) { all.push(e.id); }); }); return new Set(all).size === all.length; })());
var nb = L.bookFromTemplate(bookRec.payload.book, { id: 'proj_new', now: '2026-11-30T12:00:00.000Z', name: 'Annual 2027' });
check('6.10 "Use" makes a complete new book: its own id, a draft, the template\'s pages, master pages, design system, size, print settings (perfect-bound: its front cover becomes a softcover), chapters and photos',
  nb.id === 'proj_new' && nb.name === 'Annual 2027' && nb.status === 'draft' && nb.pages.length === 5 && nb.masterPages.length === 1 && nb.designSystem.name === 'DS' &&
  nb.dimensions.widthMm === 230 && nb.printSettings.bindingType === 'perfect' && !!nb.cover && nb.chapters.length === 1 && nb.imageAssets.length === 1 &&
  nb.contentSections.length === 0 && nb.templateReport === null && nb.createdAt === '2026-11-30T12:00:00.000Z' && nb.pages[1].masterPageId === 'mp_text', nb);
nb.pages[0].elements[0].text = 'Changed in the new book';
check('6.11 …and the template stays a separate master: changing the new book never changes it', bookRec.payload.book.pages[0].elements[0].text === 'Heading 0');
check('6.12 sizes within a millimetre are the same size; others are told apart', L.sameSize({ widthMm: 230, heightMm: 300 }, { widthMm: 230.6, heightMm: 299.5 }) &&
  !L.sameSize({ widthMm: 230, heightMm: 300 }, { widthMm: 210, heightMm: 270 }) && L.sizeLabel(230, 300) === '230 × 300 mm' && L.orientationOf(280, 280.5) === 'square');
check('6.13 the basic layouts are said plainly to be one layout', L.BASIC_LAYOUTS_LINE === 'These share one 7-page layout, in different colours and fonts.');

process.stdout.write('books-library: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
