// node functions/lib/site-variety.test.js — AI-made sites differ in structure and presentation, not only in skin
// (the owner, 23 Dec 2026: "it is almost same for any type of website"). Phase 1: the rules that forced every site
// into one shape are gone, and the pictures follow ONE KEY VISUAL PER EVENT.
const fs = require('fs');
const path = require('path');
const api = require('./api')._testHooks;
void api.MAX_SECTION_IMAGES;                       // wires lib/api-generate.js as a request would
const G = require('./api-generate')._testHooks;
const gd = require('./gen-design');
const googleFonts = require('./google-fonts');
const families = require('./design-families');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }

var SRC = fs.readFileSync(path.join(__dirname, 'api-generate.js'), 'utf8');

/* ---------- 1. statement headings: at most two a page, the first in page order, never in the banner ---------- */
var st = { n: 0 };
var a = G.limitStatements('<h2 class="rv-statement">One</h2>', st);
var b = G.limitStatements('<h2 class="big rv-statement">Two</h2>', st);
var c = G.limitStatements('<h2 class="rv-statement">Three</h2><p class="lede rv-statement">Four</p>', st);
check('the first two statements are kept', a === '<h2 class="rv-statement">One</h2>' && b === '<h2 class="big rv-statement">Two</h2>', [a, b]);
check('a third is an ordinary heading again: its class is taken off, other classes stay', c === '<h2>Three</h2><p class="lede">Four</p>', c);
check('a class that only looks like it is left alone', G.limitStatements('<h2 class="rv-statement-x">x</h2>', { n: 2 }) === '<h2 class="rv-statement-x">x</h2>');
check('two a page', G.STATEMENT_MAX === 2);
var page = G.sanitizeSectionCodeResult({ sections: [
  { id: 'hero', html: '<section><h1 class="rv-statement">Banner</h1></section>', css: '' },
  { id: 'overview', html: '<section><h2 class="rv-statement">A</h2></section>', css: '' },
  { id: 'why-join-us', html: '<section><h2 class="rv-statement">B</h2></section>', css: '' },
  { id: 'closing-cta', html: '<section><h2 class="rv-statement">C</h2></section>', css: '' }
] }, { sections: [{ id: 'overview', kind: 'overview' }, { id: 'why-join-us', kind: 'custom' }, { id: 'closing-cta', kind: 'custom' }] });
var html = {}; page.forEach(function (s) { html[s.id] = s.html; });
check('across the page: the banner holds none, the first two sections below it keep theirs, the third loses it',
  !/rv-statement/.test(html.hero) && /rv-statement/.test(html.overview) && /rv-statement/.test(html['why-join-us']) && !/rv-statement/.test(html['closing-cta']), html);
var css = fs.readFileSync(path.join(__dirname, '..', '..', 'templates', '_shared', 'gen-base.css'), 'utf8');
check('the site sets the statement size, stronger than a section\'s own heading rule',
  /body\.rv-generated \[data-rv-section\] \.rv-statement:not\(#[\w-]+\)\{font-size:clamp\(2\.25rem,5\.2vw,4\.5rem\)/.test(css));
var wp = G.buildSectionCodePrompt({ eventMeta: { name: 'X Summit 2027' }, brief: {}, sources: [], themeInfo: {},
  designPlan: { design: { headingFont: 'Archivo', bodyFont: 'Inter', mode: 'light' }, sections: [{ id: 'overview', kind: 'overview', purpose: 'p', layout: 'l' }, { id: 'closing-cta', kind: 'custom', purpose: 'p', layout: 'l', keyVisual: true, imageUrl: 'https://x/hero.jpg', imageSource: 'key-visual' }] } });
check('the writer is told about statements: the class, no size of its own, short lines only', /STATEMENT HEADINGS/.test(wp) && /rv-statement/.test(wp) && /no font-size of your own/.test(wp) && /at most eight words/.test(wp));

/* ---------- 2. one key visual per event ---------- */
check('the closing band is the key visual\'s section, a section of a kind is not',
  G.keyVisualSection({ id: 'closing-cta' }) && G.keyVisualSection({ id: 'take-your-seat', kind: 'custom' }) && G.keyVisualSection({ id: 'final-call-to-action' }) &&
  !G.keyVisualSection({ id: 'closing-cta', kind: 'faq' }) && !G.keyVisualSection({ id: 'overview' }) && !G.keyVisualSection({ id: 'actors' }));
var withTwo = [{ id: 'overview' }, { id: 'partner-cta', image: 'x' }, { id: 'agenda', kind: 'agenda' }, { id: 'closing-cta', image: 'y', imageKind: 'place', pick: 1 }];
var marked = G.markKeyVisual(withTwo);
check('the last call to act on the page carries it, a partner band part-way down does not',
  marked === withTwo[3] && withTwo[3].keyVisual === true && !withTwo[3].image && !withTwo[3].imageKind && !('pick' in withTwo[3]) && !withTwo[1].keyVisual, withTwo);
check('a page without a closing band: none is marked', G.markKeyVisual([{ id: 'overview' }, { id: 'faqs', kind: 'faq' }]) === null);
check('the closing band gets no made picture of its own', G.MADE_PICTURE_ROLES ? G.MADE_PICTURE_ROLES.indexOf('closing-cta') === -1 : true);
check('the key-visual section is given the banner picture once it is made, else laid out without one',
  /if \(s\.keyVisual\) \{\s*if \(design\.heroImageUrl\) \{ s\.imageUrl = design\.heroImageUrl; s\.imageSource = 'key-visual';/.test(SRC) &&
  /dropPicture\(s, 'the banner\\'s key visual was not made'\)/.test(SRC));
check('the writer puts it behind the closing band, full width, under a veil for the words',
  /shows the event's KEY VISUAL/.test(wp) && /object-fit: cover/.test(wp) && /4\.5:1/.test(wp) && wp.indexOf(gd.pictureToken('closing-cta')) !== -1, wp.slice(wp.indexOf('KEY VISUAL') - 200, wp.indexOf('KEY VISUAL') + 600));

function made(ids) { return ids.map(function (id) { return { id: id, image: 'a scene for ' + id, imageKind: 'subject' }; }); }
var five = G.onePictureSystem(made(['overview', 'why-join-us', 'key-discussion-points', 'who-should-attend', 'what-awaits']));
var kept = five.filter(function (s) { return s.image; }).map(function (s) { return s.id; });
check('five made pictures asked for: two kept, by the roles\' order', JSON.stringify(kept) === '["who-should-attend","what-awaits"]', kept);
check('the others are laid out without one, and the reason is noted', five.filter(function (s) { return !s.image; }).every(function (s) { return /one key visual per event/.test(s.pictureTaken || ''); }), five);
function withReal(n) {
  var list = made(['what-awaits', 'who-should-attend', 'why-join-us']);
  for (var i = 0; i < n; i++) list.push({ id: 'real-' + i, imageSource: 'previous-edition', imageUrl: 'https://img.etb2bimg.com/r' + i + '.jpg' });
  return G.onePictureSystem(list).filter(function (s) { return s.image; }).length;
}
check('real photos count toward the three pictured sections', withReal(0) === 2 && withReal(1) === 2 && withReal(2) === 1 && withReal(3) === 0, [withReal(0), withReal(1), withReal(2), withReal(3)]);
check('the numbers: two made, three pictured in all', G.MAX_SECTION_IMAGES === 2 && G.MAX_PICTURED_SECTIONS === 3);

/* ---------- 3. the plan no longer forces one shape ---------- */
var pp = G.buildDesignPlanPrompt({ eventMeta: { name: 'X Summit 2027' }, sources: [], themeInfo: {}, artDirection: gd.ART_DIRECTIONS[0], siteMode: 'standard' });
check('no fixed recipe of scenes, seat or numbered labels', !/Four scenes/i.test(pp) && !/Take Your Seat/.test(pp) && !/numbered eyebrow/i.test(pp) && !/ABOUT HALF OF THE SECTIONS/.test(pp));
check('the plan studies ETB2B\'s own sites and asks for figures, formats and lists as the material gives them',
  /HOW ETB2B'S OWN SITES ARE BUILT/.test(pp) && /A band of figures \(by-the-numbers\) only when/.test(pp) && /exactly what the material gives/i.test(pp), pp.slice(pp.indexOf('HOW ETB2B'), pp.indexOf('HOW ETB2B') + 900));
check('the tired openings are named as banned', /Take your seat/.test(pp) && /Built for the people who/.test(pp) && /a number word/.test(pp));
check('the hero is not described as centred any more', !/THE HERO IS FIXED/.test(pp) && /THE HERO IS BUILT BY THE SERVER/.test(pp));
check('the plan keeps one background (the owner, 10 Nov 2026)', /ONE BACKGROUND/.test(pp));
check('the plan asks for one key visual', /ONE KEY VISUAL PER EVENT/.test(pp));
check('the closing standard section is no longer named "Take Your Seat"', !/'Take Your Seat'/.test(SRC));

/* ---------- 4. the heading font: free choice; a fallback that is not always the same serif ---------- */
check('the fallback heading fonts are all real Google families, and not one serif for every site',
  G.HEADING_FALLBACKS.length >= 6 && G.HEADING_FALLBACKS.every(function (f) { return !!googleFonts.categoryOf(f); }) &&
  new Set(G.HEADING_FALLBACKS.map(function (f) { return googleFonts.categoryOf(f); })).size >= 2, G.HEADING_FALLBACKS.map(function (f) { return f + ':' + googleFonts.categoryOf(f); }));
check('a known heading font is kept; only an unknown one takes a fallback, picked by the event', !/headingFont = 'Playfair Display'/.test(SRC) &&
  /!googleFonts\.categoryOf\(design\.headingFont\)/.test(SRC) && /HEADING_FALLBACKS\[hashOf\(/.test(SRC));

/* ---------- 5. the design families: what awaits follows the material, plates only where there is a picture ---------- */
var famText = JSON.stringify(families);
check('no family asks for three or four photo plates', !/three or four photo plates/i.test(famText) && !/four photo cards/i.test(famText));
var someFamily = families.FAMILIES.filter(function (f) { return f.id !== 'classic'; })[0];
var lines = someFamily && families.planLines ? [].concat(families.planLines(someFamily) || []).join('\n') : '';
check('the families tell the plan a layout is set in type where the section has no picture', /never with empty frames/.test(lines), lines.slice(0, 400));

console.log('site-variety: ' + (failed ? failed + ' of ' + (passed + failed) + ' checks FAILED' : 'all ' + passed + ' checks passed'));
if (failed) process.exit(1);
