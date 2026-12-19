// node functions/lib/award-site.test.js — an ET award site's home order and its internal pages' words.
const as = require('./award-site');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }

check('ET\'s home order', as.AWARD_SECTIONS.map(function (s) { return s.id; }).join() ===
  'award-band,overview,key-dates,why-enter,award-categories,how-it-works,award-jury,recognition,awards-night,who-should-enter,award-partners,past-edition-glimpses,faqs,contact-us,about-vertical');
check('ids a model may use find their section', as.awardSectionFor('Why Nominate').id === 'why-enter' && as.awardSectionFor('how-our-awards-work').id === 'how-it-works' &&
  as.awardSectionFor('grand-jury').id === 'award-jury' && as.awardSectionFor('awards-ceremony').id === 'awards-night' && as.awardSectionFor('who-can-enter').id === 'who-should-enter' &&
  as.awardSectionFor('frequently-asked-questions').id === 'faqs' && as.awardSectionFor('about-etcio').id === 'about-vertical' && as.awardSectionFor('random-thing') === null);
check('the sections built in ET\'s design by the server are marked', ['award-band', 'key-dates', 'award-categories', 'how-it-works', 'award-jury', 'recognition', 'awards-night', 'award-partners', 'faqs'].every(function (id) { return as.awardSectionFor(id).prebuilt; }));

var prev = { guidelines: { title: 'Entry Guidelines', blocks: [{ heading: 'How to submit your entry?', paragraphs: ['Create your account in 2026.'], bullets: ['Select your categories'] }] }, faq: [{ q: 'Who can enter?', a: 'Any brand.' }] };
var p = as.buildPagesPrompt({ event: { name: 'Shark Awards 2027', edition: '5th Edition', dates: { nominationClose: '2027-01-31 23:59:00' } }, previousPages: prev, needCategories: false });
check('the prompt carries this edition\'s dates, unknown ones as to be announced', /nominations close: 2027-01-31/.test(p) && /nominations open: to be announced/.test(p));
check('…the previous edition\'s pages, to be rewritten, never copied', /Previous edition: Entry Guidelines/.test(p) && /Create your account in 2026/.test(p) && /never copy its sentences/.test(p) && /Previous edition: FAQs/.test(p));
check('…categories asked for only when none are on record', /an empty array \(this edition/.test(p) && /propose 3 to 6 master categories/.test(as.buildPagesPrompt({ event: { name: 'X' }, needCategories: true })));
check('no previous edition: written from the brief', /There is no previous edition/.test(as.buildPagesPrompt({ event: { name: 'X' } })));

var s = as.sanitizePages({
  guidelines: { title: '', intro: 'x', blocks: [{ heading: 'Step 1', paragraphs: ['  a  ', ''], bullets: [] }, { heading: '', paragraphs: [], bullets: [] }] },
  judging: { title: 'Judging Criteria', intro: '', blocks: [] }, tnc: null,
  faq: [{ group: 'General Information', q: 'Q?', a: 'A.' }, { q: '', a: 'x' }],
  categories: [{ name: 'Brand Strategy', description: 'd', subcategories: [{ name: 'Integrated Campaign', description: 'e' }, { name: '' }] }]
}, true);
check('pages cleaned: empty blocks and pages dropped, the default title given', s.guidelines.title === 'Entry Guidelines' && s.guidelines.blocks.length === 1 && s.guidelines.blocks[0].paragraphs.join() === 'a' && s.judging === null && s.tnc === null, s);
check('faq cleaned', s.faq.length === 1 && s.faq[0].group === 'General Information');
check('proposed categories carry no fee (none is ever invented, not even "no fee")', s.categories.length === 1 && s.categories[0].slug === 'brand-strategy' && s.categories[0].fee === null && s.categories[0].subcategories[0].fee === null && s.categories[0].subcategories.length === 1);
check('categories ignored when on record', as.sanitizePages({ categories: [{ name: 'x', description: '', subcategories: [] }] }, false).categories.length === 0);

/* the owner's deck lists the categories: those, as they are (deep test question, answered 19 Dec 2026) */
var deck = { deckSections: [
  { title: 'Why enter', items: ['Recognition', 'Visibility'] },
  { title: 'Award Categories', items: ['Best CIO of the Year – for the technology leader who changed the business', '2. Cloud Transformation Excellence', '• Data & AI Initiative: for measurable outcomes from data', 'Cybersecurity Leadership'] },
  { title: 'Award Categories (contd.)', items: ['Cybersecurity Leadership', 'Woman Technology Leader'] },
  { title: 'Category fees', items: ['Rs 10,000 per entry', 'Early bird 20% off'] },
  { title: 'Judging criteria for each category', items: ['Impact', 'Innovation'] }
] };
var dc = as.categoriesFromBrief(deck);
check('deck categories: every one, in the deck\'s order, named as written, none twice', dc.map(function (c) { return c.name; }).join(' | ') === 'Best CIO of the Year | Cloud Transformation Excellence | Data & AI Initiative | Cybersecurity Leadership | Woman Technology Leader', dc.map(function (c) { return c.name; }).join(' | '));
check('…a point\'s own words after the dash or colon are its description; no fee, no sub-categories invented', dc[0].description === 'for the technology leader who changed the business' && dc[2].description === 'for measurable outcomes from data' && dc[1].description === ''
  && dc.every(function (c) { return c.fee === null && c.isNew === false && c.subcategories.length === 0 && c.slug; }));
check('…pages about fees or judging criteria are not category lists', !dc.some(function (c) { return /Rs|Impact|Early/.test(c.name); }));
var grouped = as.categoriesFromBrief({ deckSections: [
  { title: 'Categories: Technology Excellence', items: ['Best Cloud Project', 'Best AI Project'] },
  { title: 'Categories: People & Leadership', items: ['CIO of the Year', 'Rising Star'] }] });
check('deck categories: a page that names a group is a master category with its points as sub-categories', grouped.length === 2 && grouped[0].name === 'Technology Excellence' && grouped[0].subcategories.map(function (x) { return x.name; }).join() === 'Best Cloud Project,Best AI Project'
  && grouped[1].name === 'People & Leadership' && grouped[1].subcategories.length === 2, JSON.stringify(grouped.map(function (c) { return [c.name, c.subcategories.length]; })));
check('deck categories: none listed is none (the model then proposes)', as.categoriesFromBrief({ deckSections: [{ title: 'Why enter', items: ['a', 'b'] }] }).length === 0 && as.categoriesFromBrief(null).length === 0 && as.categoriesFromBrief({}).length === 0
  && as.categoriesFromBrief({ deckSections: [{ title: 'Award Categories', items: ['Only one'] }] }).length === 0);
var plain = as.categoriesFromBrief({ deckSections: [{ title: 'Nomination Categories 2027', items: ['CIO of the Year', 'Rising Star'] }, { title: 'People – Award Categories', items: ['Mentor of the Year', 'Team of the Year'] }] });
check('deck categories: a title with no group set off is a plain list; "Group – Award Categories" is a group', plain.map(function (c) { return c.name + ':' + c.subcategories.length; }).join() === 'CIO of the Year:0,Rising Star:0,People:2', plain.map(function (c) { return c.name + ':' + c.subcategories.length; }).join());
var many = []; for (var mi = 1; mi <= 12; mi++) many.push('Category number ' + mi);
var long = as.categoriesFromBrief({ deckSections: [{ title: 'Award Categories', items: many }, { title: 'Award Categories – contd.', items: many.map(function (x) { return x + ' B'; }) }] });
check('deck categories: a long list over two pages is kept whole (none dropped)', long.length === 24 && long[23].name === 'Category number 12 B', String(long.length));
var pn = as.buildPagesPrompt({ event: { name: 'X' }, needCategories: true });
check('the prompt: the brief\'s own categories are given exactly, never mixed with the model\'s; proposed only when it lists none', /give exactly those/.test(pn) && /never mix categories of your own/.test(pn) && /ONLY when the brief lists none: propose 3 to 6 master categories/.test(pn));
var pd = as.buildPagesPrompt({ event: { name: 'X' }, needCategories: false, categoryNames: ['Best CIO of the Year', 'Rising Star'] });
check('the prompt: with the deck\'s categories on record the pages are told their names, and to name no other', /an empty array \(this edition's categories are on record: Best CIO of the Year; Rising Star\. Name no category that is not among these\)/.test(pd));

if (failed) { console.error('award-site: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
console.log('award-site: all ' + passed + ' checks passed');
