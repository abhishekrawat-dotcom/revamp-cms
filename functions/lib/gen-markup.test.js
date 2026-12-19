/* node functions/lib/gen-markup.test.js — exits 1 on the first failure it lists. */

const { scopeSectionCss, sectionRootInfo, rootIsStyled, mobileSafeCss, repeatMarks, ownLists } = require('./gen-markup');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }
function flat(css) { return String(css).replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/([a-z-]):\s+/gi, '$1:').trim(); }
function has(css, needle, label) { ok(flat(css).indexOf(flat(needle)) !== -1, label, 'looked for  ' + flat(needle) + '\n      in  ' + flat(css)); }
function lacks(css, needle, label) { ok(flat(css).indexOf(flat(needle)) === -1, label, 'found  ' + flat(needle) + '\n      in  ' + flat(css)); }
function stable(css, id, info, label) {
  var once = scopeSectionCss(css, id, info), twice = scopeSectionCss(once, id, info);
  ok(once === twice, label + ': scoping twice gives the same sheet', '1: ' + flat(once) + '\n      2: ' + flat(twice));
  return once;
}

var S = '[data-rv-section="hero"]';
var CONTAIN = S + '{position:relative;isolation:isolate;overflow-x:clip}';

/* the case from the audit: the model scoped its own rules under the attribute, so none could match the root */
var out = stable('[data-rv-section="hero"] .h{position:relative} .h__bg{position:absolute;inset:0} @media (max-width:600px){.h{padding:8px}} body{margin:0}', 'hero', null, 'audit case');
ok(flat(out).indexOf(flat(CONTAIN)) === 0, 'the containment rule comes first', flat(out).slice(0, 120));
has(out, S + ' .h,' + S + '.h{position:relative}', 'a rule the model put under the scope now also matches the root');
has(out, S + ' .h__bg,' + S + '.h__bg{position:absolute;inset:0}', 'an unscoped rule is confined to the section');
has(out, '@media (max-width:600px){' + S + ' .h,' + S + '.h{padding:8px}}', 'rules inside @media are scoped too');
has(out, S + '{margin:0}', 'body becomes the section root');
lacks(out, 'body{', 'nothing is left that styles the page body');
ok((out.match(/isolation:isolate/g) || []).length === 1, 'the containment rule appears once');

/* with the root known, the compound form is only written where it can apply */
var info = sectionRootInfo('<header class="h h--dark" id="hero"><div class="h__bg"></div><h1>Title</h1></header>');
ok(info && info.tag === 'header' && info.id === 'hero' && info.classes.join(' ') === 'h h--dark', 'sectionRootInfo reads the root element', JSON.stringify(info));
out = stable('.h{color:red} .h__bg{inset:0} header{padding:0} header.h--dark h1{color:#fff} h1{margin:0} #hero{top:0} .other{x:y}', 'hero', info, 'with root info');
has(out, S + ' .h,' + S + '.h{color:red}', 'root class: both forms');
has(out, S + ' .h__bg{inset:0}', 'a class the root does not have: descendant form only');
lacks(out, S + '.h__bg', 'no compound form for a class the root does not have');
has(out, S + ' header,header' + S + '{padding:0}', 'the root tag: the type selector stays in front of the attribute');
has(out, S + ' header.h--dark h1,header' + S + '.h--dark h1{color:#fff}', 'tag + class compound followed by a descendant');
has(out, S + ' h1{margin:0}', 'another tag: descendant form only');
has(out, S + ' #hero,' + S + '#hero{top:0}', 'the root id');
ok(rootIsStyled(out, 'hero', info) === true, 'rootIsStyled: true when a rule applies to the root');
ok(rootIsStyled(scopeSectionCss('.h__bg{inset:0} h1{margin:0}', 'hero', info), 'hero', info) === false, 'rootIsStyled: false when only descendants are styled (the containment rule does not count)');
ok(rootIsStyled(scopeSectionCss('[data-rv-section="hero"] .h{color:red}', 'hero', info), 'hero', info) === true, 'rootIsStyled: true for the audit\'s shape once scoped');

/* selector shapes */
out = stable([
  'html{scroll-behavior:smooth}', ':root{--brand:#f00}', 'html body .x{a:b}', 'body.dark .y{a:b}', '*{box-sizing:border-box}',
  '*,*::before,*::after{margin:0}', '.a > .b + .c ~ .d{a:b}', '[data-rv-section="hero"]{background:#000}',
  '[data-rv-section="hero"] > .k{a:b}', 'section[data-rv-section="hero"].z .q{a:b}', '[data-rv-section="other"] .m{a:b}',
  '.btn:hover,.btn:focus-visible{a:b}', '.card:not(.is-off):nth-child(2n)::after{content:"x,y"}', 'a[href^="http"]{a:b}',
  '::selection{color:red}', '.n .n__a{a:b}'
].join('\n'), 'hero', null, 'selector shapes');
has(out, S + '{scroll-behavior:smooth}', 'html -> the section root');
has(out, S + '{--brand:#f00}', ':root -> the section root');
has(out, S + ' .x,' + S + '.x{a:b}', 'html body .x -> .x in the section');
has(out, S + ' .y,' + S + '.y{a:b}', 'body.dark .y -> .y in the section');
has(out, S + ' *,' + S + '{box-sizing:border-box}', '* -> everything in the section and the root');
has(out, S + ' *::before,' + S + '::before', 'pseudo-elements keep working');
has(scopeSectionCss('[data-rv-section="hero"]::before{content:""}', 'hero'), '}' + S + '::before{content:""}', 'the root\'s own ::before stays the root\'s own');
has(out, S + ' .a > .b + .c ~ .d,' + S + '.a > .b + .c ~ .d{a:b}', 'combinators are kept');
has(out, S + '{background:#000}', 'the bare scope stays the root');
has(out, S + ' > .k{a:b}', 'scope > child keeps its meaning');
has(out, 'section' + S + '.z .q{a:b}', 'a scope written inside a compound already names the root and stays on it');
lacks(out, S + ' section.z', 'and is not widened to descendants');
has(out, S + ' .m,' + S + '.m{a:b}', 'a scope written for another section id is replaced by this one');
lacks(out, 'data-rv-section="other"', 'no other section\'s scope survives');
has(out, S + ' .btn:hover,' + S + '.btn:hover,' + S + ' .btn:focus-visible,' + S + '.btn:focus-visible{a:b}', 'selector lists are scoped part by part');
has(out, S + ' .card:not(.is-off):nth-child(2n)::after,' + S + '.card:not(.is-off):nth-child(2n)::after{content:"x,y"}', 'pseudo-classes with arguments and strings with commas survive');
has(out, S + ' a[href^="http"]', 'attribute selectors survive');
has(out, S + ' *::selection,' + S + '::selection{color:red}', 'a bare pseudo-element means any element in the section, and the root');
ok(flat(out).split('}').filter(function (r) { return r && r.indexOf('{') !== -1; }).every(function (r) {
  return r.split('{')[0].split(',').every(function (sel) { return sel.indexOf('data-rv-section="hero"') !== -1; });
}), 'every selector of every rule carries the section scope', flat(out));

/* at-rules */
out = stable('@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}} .s{animation:spin 1s linear infinite} .t{animation-name:spin,fade} @-webkit-keyframes fade{0%{opacity:0}100%{opacity:1}}' +
  ' @font-face{font-family:"Brand Sans";src:url(https://x.example/b.woff2)} .u{font-family:"Brand Sans",Arial,sans-serif} .v{font:700 16px/1.2 "Brand Sans",serif}' +
  ' @supports (display:grid){.g{display:grid}} @media print{.p{display:none}}', 'hero', null, 'at-rules');
has(out, '@keyframes rv-hero-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}', '@keyframes is renamed and its steps are left alone');
has(out, 'animation:rv-hero-spin 1s linear infinite', 'animation shorthand follows the rename');
has(out, 'animation-name:rv-hero-spin,rv-hero-fade', 'animation-name follows the rename');
has(out, '@-webkit-keyframes rv-hero-fade', 'vendor keyframes are renamed');
lacks(out, 'rv-hero-rv-hero-', 'names are prefixed once');
has(out, '@font-face{font-family:"rv-hero-Brand Sans"', '@font-face family is renamed');
has(out, 'font-family:"rv-hero-Brand Sans", Arial, sans-serif', 'font-family follows the rename');
has(out, '"rv-hero-Brand Sans", serif', 'the font shorthand follows the rename');
has(out, '@supports (display:grid){' + S + ' .g,' + S + '.g{display:grid}}', '@supports contents are scoped');
has(out, '@media print{' + S + ' .p,' + S + '.p{display:none}}', '@media print contents are scoped');

/* the navigation is positioned above the sections after it and is not clipped */
out = stable('.nav{position:sticky;top:0}', 'nav', null, 'nav');
ok(flat(out).indexOf('[data-rv-section="nav"]{position:relative;z-index:50;isolation:isolate}') === 0, 'nav containment keeps it above later sections', flat(out).slice(0, 100));
has(out, '[data-rv-section="nav"] .nav,[data-rv-section="nav"].nav{position:sticky;top:0}', 'the section\'s own positioning rule follows and therefore wins');

/* odd input */
ok(scopeSectionCss('', 'hero') === CONTAIN, 'an empty sheet is just the containment rule');
ok(scopeSectionCss(null, 'hero') === CONTAIN && scopeSectionCss(undefined, 'hero') === CONTAIN, 'null / undefined do not throw');
ok(scopeSectionCss('.a{color:red}', '') === '' && scopeSectionCss('.a{color:red}', '"]{}') === '', 'no usable section id: nothing is returned');
out = scopeSectionCss('.a{color:red} .b{color:blue', 'hero');
has(out, S + ' .b,' + S + '.b{color:blue}', 'a sheet cut off inside a block is closed and scoped');
ok(scopeSectionCss('}}}} {{{{ ;;; <<<', 'hero').indexOf(flat(CONTAIN)) === 0, 'an unreadable sheet does not throw');
out = scopeSectionCss('.a{color:red}', 'my-section_2');
has(out, '[data-rv-section="my-section_2"] .a,[data-rv-section="my-section_2"].a{color:red}', 'ids with hyphens and underscores');
ok(sectionRootInfo('') === null && sectionRootInfo('just text') === null && sectionRootInfo(null) === null, 'sectionRootInfo: no element, no info');
ok(sectionRootInfo('<!-- c -->\n <SECTION CLASS="a  b">x</SECTION><div></div>').tag === 'section', 'sectionRootInfo: the first element, whatever comes before it');

/* ---- mobileSafeCss: a section held to a phone's width ---- */
var AV = '[data-rv-section="about"]';
var SHEET = AV + ' .wrap,' + AV + '.wrap{display:grid;grid-template-columns:2fr 1fr;gap:56px}' +
  AV + ' .card{width:420px;min-width:320px;flex:0 0 360px}' + AV + ' .icon{width:40px;flex:0 0 40px}' +
  '@media (max-width:820px){' + AV + ' .wrap{grid-template-columns:1fr}' + AV + ' .list{display:inline-grid}}' +
  AV + ' .row{display:flex;width:100%}@keyframes rv-about-x{from{width:600px}to{width:0}}';
var safe = mobileSafeCss(SHEET);
has(safe, AV + ' .card{width:min(420px, 100%);min-width:min(320px, 100%);flex:0 0 min(360px, 100%)}', 'a fixed width over 240px may not be wider than its place');
has(safe, AV + ' .icon{width:40px;flex:0 0 40px}', 'a small fixed width is left alone');
has(safe, ':where(' + AV + ' .wrap,' + AV + '.wrap) > *{min-width:0}', 'the cells of a grid may shrink below their widest word');
has(safe, '@media (max-width:820px){' + AV + ' .wrap{grid-template-columns:1fr}' + AV + ' .list{display:inline-grid}/* rv-grid-cells */:where(' + AV + ' .list) > *{min-width:0}}', 'a grid made inside @media gets its rule in that @media');
has(safe, 'from{width:600px}', 'keyframes are not touched');
lacks(safe, ':where(' + AV + ' .row)', 'a flex row is not a grid');
ok(mobileSafeCss(safe) === safe, 'mobileSafeCss is idempotent', flat(mobileSafeCss(safe)));
ok(mobileSafeCss('.a{color:red}') === '.a{color:red}', 'a sheet with nothing to change comes back byte for byte');
ok(mobileSafeCss('') === '' && mobileSafeCss(null) === '' && mobileSafeCss('}}} {{{ <<<') === '}}} {{{ <<<', 'empty and unreadable sheets come back as they were');
has(mobileSafeCss('.a::before{display:grid}.b{width:min(500px,100%)}'), '.a::before{display:grid}.b{width:min(500px,100%)}', 'a pseudo-element grid and a width already in min() are left alone');
lacks(mobileSafeCss('.a::before{display:grid}'), ':where(', 'no cell rule for a pseudo-element');
var NW = '[data-rv-section="p"] .note{white-space:nowrap;letter-spacing:.08em}[data-rv-section="p"] .row{display:flex;white-space:nowrap}' +
  '[data-rv-section="p"] .scroll{overflow-x:auto;white-space:nowrap}[data-rv-section="nav"] .links{white-space:nowrap}[data-rv-section="p"] .ell{white-space:nowrap;text-overflow:ellipsis}';
var nw = mobileSafeCss(NW);
has(nw, '/* rv-phone-wrap */@media (max-width:640px){[data-rv-section="p"] .note{white-space:normal}}', 'one-line text wraps on a phone');
ok(flat(nw).indexOf(flat(NW)) === 0, 'the section\'s own rules are kept as they were');
ok(mobileSafeCss(nw) === nw, 'the wrap rule is added once');
lacks(nw, '.row{white-space:normal', 'a flex row is spared');
lacks(nw, '.scroll{white-space:normal', 'a box that scrolls its own line is spared');
lacks(nw, '.links{white-space:normal', 'the top bar is spared');
lacks(nw, '.ell{white-space:normal', 'text cut with an ellipsis is spared');
/* out of the flow: a decorative glow keeps its shape */
var GLOW = AV + ' .glow{position:absolute;width:520px;height:520px;border-radius:50%}' + AV + ' .x::before{content:"";width:600px}' + AV + ' .bar{position:fixed;width:400px}';
ok(mobileSafeCss(GLOW) === GLOW, 'a box placed out of the flow keeps its width', mobileSafeCss(GLOW));
/* a sheet re-scoped after the AI was shown it (with or without the marks) still carries each added rule once */
var RS_HTML = '<section class="ov-root"><div class="ov-grid"></div></section>';
var RS = mobileSafeCss(scopeSectionCss('.ov-root{padding:10px}.ov-grid{display:grid;grid-template-columns:1fr 1fr}.ov-t{white-space:nowrap}.ov-c{width:400px}', 'ov', sectionRootInfo(RS_HTML)));
var rs = RS;
for (var rsi = 0; rsi < 3; rsi++) rs = mobileSafeCss(scopeSectionCss(rs, 'ov', sectionRootInfo(RS_HTML)));
ok(rs === RS, 're-scoped three times: the same sheet', flat(rs));
var unmarked = mobileSafeCss(scopeSectionCss(RS.replace(/\/\* rv-[a-z-]+ \*\//g, ''), 'ov', sectionRootInfo(RS_HTML)));
ok((unmarked.match(/min-width:0/g) || []).length === 1 && (unmarked.match(/white-space:normal/g) || []).length === 1, 'marks lost: each added rule still once', flat(unmarked));
/* a rule of the section's own that looks like one of these is kept when it is not made again */
var OWN = '.row{display:flex;white-space:nowrap}@media (max-width:640px){.row{white-space:normal}}:where(.row) > *{min-width:0}';
ok(mobileSafeCss(OWN) === OWN, 'the section\'s own phone rule and cell rule are kept', mobileSafeCss(OWN));

/* ---------- repeatMarks: a list of records in a section of the model's own design (the owner, Cyber Premier League
   2027: an order of play, a strip of partner names, a highlights strip) ---------- */
var siteRecords = require('./site-records');
var pending = Promise.resolve();
var PLAY = '<section id="order-of-play" class="op"><h2>Order of play</h2><ol class="op-list">' +
  '<li class="op-item" data-rv-repeat-template="sessions"><span data-rv-field="time">9:30 AM</span><strong data-rv-field="title">Opening match</strong></li>' +
  '<li class="op-item" data-rv-repeat-template="sessions"><span data-rv-field="time">11:00 AM</span><strong data-rv-field="title">Semi-final</strong></li>' +
  '</ol><p class="op-note">All times IST &amp; subject to change.</p></section>';
var m = repeatMarks(PLAY, 'custom');
ok(m.lists.length === 1 && m.lists[0].kind === 'sessions' && m.lists[0].items === 2 && !m.dropped.length, 'own list: an order of play marked as sessions is a list', JSON.stringify(m));
ok((m.html.match(/data-rv-repeat-keep=""/g) || []).length === 2, 'own list: every item gets the keep mark', m.html);
ok(m.html.replace(/ data-rv-repeat-keep=""/g, '') === PLAY, 'own list: nothing but the mark is changed', m.html);
ok(repeatMarks(m.html, 'custom').html === m.html, 'own list: checking twice changes nothing');
ok(repeatMarks('<section id="a"><p>No lists here</p></section>', 'custom').html === '<section id="a"><p>No lists here</p></section>', 'a section with no list is left alone');

/* no sessions in Content: the model's items stay, and the place is not marked empty */
var none = siteRecords.renderRecords(m.html, { sessions: [], 'agenda-groups': [], speakers: [] });
ok(!none.changed && none.emptied.indexOf('sessions') === -1 && none.html === m.html, 'own list, no records: stays as written, not marked empty', JSON.stringify({ changed: none.changed, emptied: none.emptied }));
/* a standard section's one sample item, beside it, still leaves the page */
var STD = '<section id="agenda" data-rv-section="agenda"><h2>Agenda</h2><div class="l"><article data-rv-repeat-template="sessions"><h3 data-rv-field="title">Session title</h3></article></div></section>';
var mixed = siteRecords.renderRecords(STD + m.html, { sessions: [], 'agenda-groups': [], speakers: [] });
ok(mixed.emptied.indexOf('sessions') !== -1 && /id="agenda"[^>]*data-rv-empty="sessions"/.test(mixed.html) && mixed.html.indexOf('Opening match') !== -1 &&
  !/op-list"[^>]*data-rv-empty/.test(mixed.html) && !/id="order-of-play"[^>]*data-rv-empty/.test(mixed.html), 'no records: the standard list is hidden, the design\'s own stays', mixed.html);
/* sessions in Content: the items are the records, each a copy of the first item; the section keeps its design */
var ROWS = { sessions: [{ id: 's1', title: 'Qualifier', start: '10:00', end: '10:45', order: 1 }, { id: 's2', title: 'Final', start: '16:00', end: '17:00', order: 2 },
  { id: 's3', title: 'Prize giving', start: '17:30', end: '18:00', order: 3 }], 'agenda-groups': [], speakers: [] };
var drawn = siteRecords.renderRecords(m.html, ROWS);
ok(drawn.changed && drawn.filled.indexOf('sessions') !== -1 && drawn.unplaced.indexOf('sessions') === -1, 'own list, records: drawn, and no other section is asked for', JSON.stringify({ filled: drawn.filled, unplaced: drawn.unplaced }));
ok((drawn.html.match(/class="op-item"/g) || []).length === 3 && drawn.html.indexOf('Qualifier') !== -1 && drawn.html.indexOf('Prize giving') !== -1 &&
  drawn.html.indexOf('Opening match') === -1 && drawn.html.indexOf('Semi-final') === -1, 'own list, records: three items, the model\'s own gone', drawn.html);
ok(drawn.html.indexOf('<h2>Order of play</h2>') !== -1 && drawn.html.indexOf('All times IST &amp; subject to change.') !== -1, 'own list, records: the section\'s own words stay');
ok(siteRecords.renderRecords(drawn.html, ROWS).changed === false, 'own list: the same records drawn twice change nothing');
/* the records all go: a list that showed records does not go back to showing them */
var gone = siteRecords.renderRecords(drawn.html, { sessions: [], 'agenda-groups': [], speakers: [] });
ok(gone.emptied.indexOf('sessions') !== -1 && /data-rv-empty="sessions"/.test(gone.html), 'own list: once drawn from records, an empty Content hides it like any list', gone.html);

/* an item with words of its own that no field carries: not a list, left as typed */
var BADGE = '<section id="p"><ul><li data-rv-repeat-template="partners"><b>Title partner</b><span data-rv-field="name">Acme</span></li>' +
  '<li data-rv-repeat-template="partners"><b>Gold partner</b><span data-rv-field="name">Globex</span></li></ul></section>';
m = repeatMarks(BADGE, 'custom');
ok(m.dropped.length === 1 && m.dropped[0].kind === 'partners' && m.html.indexOf('data-rv-') === -1 && m.html.indexOf('Title partner') !== -1 && m.html.indexOf('Globex') !== -1,
  'items that differ outside their fields: the marks go, every word stays', JSON.stringify(m));
/* the same words in every item are decoration: a list */
m = repeatMarks(BADGE.replace('Gold partner', 'Title partner'), 'custom');
ok(m.lists.length === 1 && !m.dropped.length, 'items alike outside their fields: a list', JSON.stringify(m));
/* a field name the kind does not have loses its mark; with a real field left, the list holds */
m = repeatMarks('<section id="g"><div><figure data-rv-repeat-template="glimpses"><img data-rv-field="imageUrl" src="a.jpg" alt=""><figcaption data-rv-field="credit"></figcaption></figure></div></section>', 'custom');
ok(m.lists.length === 1 && m.html.indexOf('data-rv-field="credit"') === -1 && m.html.indexOf('data-rv-field="imageUrl"') !== -1 && m.html.indexOf('src="a.jpg"') !== -1, 'an unknown field loses its mark', m.html);
/* no field of the kind at all, an unknown kind, the section's root, an item inside an item */
m = repeatMarks('<section id="t"><ul><li data-rv-repeat-template="sessions"><span data-rv-field="when">9 AM</span> Toss</li></ul></section>', 'custom');
ok(m.dropped.length === 1 && m.html === '<section id="t"><ul><li><span>9 AM</span> Toss</li></ul></section>', 'no field of its kind: left as typed', m.html);
m = repeatMarks('<section id="t"><ul><li data-rv-repeat-template="teams"><span data-rv-field="name">Red Hawks</span></li></ul></section>', 'custom');
ok(m.dropped.length === 1 && m.html.indexOf('data-rv-') === -1 && m.html.indexOf('Red Hawks') !== -1, 'a kind Content does not keep: left as typed', m.html);
m = repeatMarks('<section id="t" data-rv-repeat-template="faq"><h3 data-rv-field="t">Q</h3></section>', 'custom');
ok(m.dropped.length === 1 && m.html.indexOf('data-rv-') === -1, 'the section itself is never an item', m.html);
m = repeatMarks('<section id="t"><div><article data-rv-repeat-template="sessions"><h3 data-rv-field="title">Final</h3><ul><li data-rv-repeat-template="speakers"><span data-rv-field="n">A. Rao</span></li></ul></article></div></section>', 'custom');
ok(m.dropped.length === 1 && m.dropped[0].kind === 'speakers' && m.lists.length === 1 && m.lists[0].kind === 'sessions' && m.html.indexOf('data-rv-field="n"') === -1, 'an item inside an item is not a list; the outer one is', JSON.stringify(m));
/* a standard section's own list is the convention as it was: untouched (a stray keep mark aside) */
ok(repeatMarks(STD, 'sessions').html === STD, 'the list of a data-bound section is left exactly as it is');
m = repeatMarks(STD.replace('data-rv-repeat-template="sessions"', 'data-rv-repeat-template="sessions" data-rv-repeat-keep=""'), 'sessions');
ok(m.html === STD, 'a placeholder item never keeps the keep mark', m.html);
/* another kind's block inside a data-bound section is a list of the design's own */
m = repeatMarks('<section id="agenda"><div><article data-rv-repeat-template="sessions"><h3 data-rv-field="title">Session title</h3></article></div>' +
  '<p class="by"><span data-rv-repeat-template="partners"><i data-rv-field="name">Acme</i></span></p></section>', 'sessions');
ok(m.lists.length === 1 && m.lists[0].kind === 'partners' && /partners" data-rv-repeat-keep/.test(m.html) && !/sessions" data-rv-repeat-keep/.test(m.html), 'another kind inside a data-bound section', m.html);

/* as a site is made (api-generate.js): the writer is told the rule (what it wrote is checked by repeatMarks, above,
   in sanitizeSectionCodeResult) */
var gen = require('./api-generate')._testHooks;
var told = gen.buildSectionCodePrompt({ eventMeta: { name: 'Cyber Premier League 2027' }, brief: {}, sources: [], designPlan: { design: {}, sections: [{ id: 'order-of-play', kind: 'custom', name: 'Order of play' }] } });
ok(/A BLOCK OF FACTS THE EVENT KEEPS IN A TABLE OF ITS OWN/.test(told) && /data-rv-repeat-template="list:teams"><h3 data-rv-field="team">/.test(told) && /data-rv-list-name="Teams"/.test(told), 'made: the writer is told how to mark a table of the event\'s own');
ok(/A BLOCK OF YOUR OWN DESIGN THAT SHOWS THE SAME RECORDS/.test(told) && /data-rv-repeat-template="sessions"><span data-rv-field="time">/.test(told), 'made: the writer is told how to mark a block of its own design');

/* ---------- a list of the event's own (Content › Lists): a block marked "list:<id>" ---------- */
var TEAMS = '<section id="teams" class="tm"><h2>The teams</h2><div class="tm-grid" data-rv-list-name="Teams">' +
  '<article class="tm-card" data-rv-repeat-template="list:teams"><img data-rv-field="logo" src="https://x.test/a.png" alt=""><h3 data-rv-field="team">Red Hawks</h3><a data-rv-field="site" href="https://hawks.test">Visit</a></article>' +
  '<article class="tm-card" data-rv-repeat-template="list:teams"><img data-rv-field="logo" src="https://x.test/b.png" alt=""><h3 data-rv-field="team">Blue Owls</h3><a data-rv-field="site" href="#">Visit</a></article>' +
  '</div></section>';
m = repeatMarks(TEAMS, 'custom', { final: true });
var tl = m.lists[0] && m.lists[0].list;
ok(m.lists.length === 1 && !m.dropped.length && tl && tl.id === 'teams' && tl.name === 'Teams', 'own table: a block marked list:teams is a list, named by its container', JSON.stringify(m.lists));
ok(tl && tl.fields.map(function (f) { return f.key + ':' + f.label + ':' + f.type; }).join('|') === 'logo:Logo:image|team:Team:text|site:Site:link', 'own table: its columns, each words, a picture or a link by the element that shows it', JSON.stringify(tl && tl.fields));
ok(tl && JSON.stringify(tl.rows) === '[{"id":"r1","logo":"https://x.test/a.png","team":"Red Hawks","site":"https://hawks.test"},{"id":"r2","logo":"https://x.test/b.png","team":"Blue Owls","site":""}]', 'own table: the items are its first rows ("#" is no address)', JSON.stringify(tl && tl.rows));
ok((m.html.match(/data-rv-repeat-keep=""/g) || []).length === 2 && repeatMarks(m.html, 'custom', { final: true }).html === m.html, 'own table: the items keep showing as written, and checking twice changes nothing');
/* drawn from the list it defined: the same page */
var seeded = siteRecords.renderRecords(m.html, { lists: [tl] });
ok(seeded.filled.join() === 'list:teams' && seeded.html.indexOf('Red Hawks') !== -1 && seeded.html.indexOf('Blue Owls') !== -1 && (seeded.html.match(/class="tm-card"/g) || []).length === 2 &&
  seeded.html.indexOf('<h2>The teams</h2>') !== -1, 'own table: drawn from its own first rows, the block shows the same teams', seeded.html);
/* the safety step keeps the marks */
var kept = require('./sanitize').sanitizeHtml(m.html, { profile: 'generated' }).html;
ok(kept.indexOf('data-rv-repeat-template="list:teams"') !== -1 && kept.indexOf('data-rv-list-name="Teams"') !== -1 && kept.indexOf('data-rv-field="team"') !== -1, 'own table: the marks pass the safety step', kept);
function left(html, opts, why, label) {
  var r = repeatMarks(html, 'custom', opts || { final: true });
  ok(r.dropped.length >= 1 && r.html.indexOf('data-rv-repeat') === -1 && r.html.indexOf('data-rv-field') === -1 && (!why || r.dropped[0].why === why), 'own table, left typed: ' + label, JSON.stringify(r.dropped) + ' ' + r.html);
}
left(TEAMS.replace(/list:teams/g, 'list:The Teams'), null, '', 'a name a list cannot have');
left(TEAMS.replace('<h3 data-rv-field="team">Blue Owls</h3>', '<h3>Blue Owls</h3>'), null, '', 'items that are not alike');
left(TEAMS.replace('src="https://x.test/b.png"', 'src="data:image/png;base64,AAAA"'), null, 'a picture or link that is not a web address', 'a picture that is not an address');
left(TEAMS.replace('Blue Owls', new Array(310).join('x')), null, 'a value longer than a list keeps', 'a value too long');
left(TEAMS, { final: true, lists: { teams: { fields: [{ key: 'team', type: 'text' }] } } }, 'a field its list does not have', 'a block that does not fit the list the event already has');
ok(repeatMarks(TEAMS, 'custom', { final: true, lists: { teams: { fields: [{ key: 'team', type: 'text' }, { key: 'logo', type: 'image' }, { key: 'site', type: 'link' }, { key: 'captain', type: 'text' }] } } }).lists.length === 1, 'own table: a block showing some of its list\'s columns fits it');
left(TEAMS.replace(/data-rv-field="team"/g, 'data-rv-field="id"'), null, 'an item says something no field carries', '"id" is never a column, so its words would be lost');
ok(repeatMarks(TEAMS.replace(' data-rv-list-name="Teams"', '').replace(/list:teams/g, 'list:points-table'), 'custom').lists[0].list.name === 'Points table', 'own table: with no name given, its id in words');

/* the whole site: the new lists, once; one the event already has is not made again; the server's sections are not read */
var site = ownLists([{ id: 'nav', kind: 'custom', html: TEAMS }, { id: 'teams', kind: 'custom', html: TEAMS },
  { id: 'again', kind: 'custom', html: TEAMS.replace('Red Hawks', 'Other') }, { id: 'results', kind: 'custom', html: TEAMS.replace(/list:teams/g, 'list:results') },
  { id: 'plain', kind: 'custom', html: '<section id="plain"><p>Words</p></section>' }], [{ id: 'results', fields: [{ key: 'team', label: 'Team', type: 'text' }] }]);
ok(site.lists.length === 1 && site.lists[0].id === 'teams' && site.lists[0].rows[0].team === 'Red Hawks', 'site: one new list, defined by the first section that shows it', JSON.stringify(site.lists));
ok(site.sections[0].html === TEAMS && /data-rv-repeat-keep/.test(site.sections[1].html) && /data-rv-repeat-keep/.test(site.sections[2].html), 'site: the top bar is not read; both sections of the list follow it');
ok(site.sections[3].html.indexOf('data-rv-repeat') === -1 && site.dropped.length === 1 && site.dropped[0].section === 'results', 'site: a block that does not fit the owner\'s list stays typed, and the list is not made again', JSON.stringify(site.dropped));
ok(site.sections[4].html === '<section id="plain"><p>Words</p></section>', 'site: a section with no list is left alone');

/* kept as the event's own: each under the id the page names, never over one that is there */
(function () {
  var docs = { 'events/e1/lists/results': { name: 'Owner results', fields: [], rows: [{ id: 'x' }] } };
  function ref(p) { return { get: function () { return Promise.resolve({ exists: !!docs[p] }); }, set: function (d) { docs[p] = d; return Promise.resolve(); } }; }
  var fb = { db: { collection: function () { return { doc: function (e) { return { collection: function (c) { return { doc: function (id) { return ref('events/' + e + '/' + c + '/' + id); },
    get: function () { return Promise.resolve({ docs: Object.keys(docs).map(function (k) { return { id: k.split('/').pop(), data: function () { return docs[k]; } }; }) }); } }; } }; } }; } } };
  var hooks = require('./api-generate')._testHooks;
  pending = hooks.seedOwnLists(fb, 'e1', [tl, { id: 'results', name: 'New', fields: tl.fields, rows: [] }], 'asha@x.test').then(function () {
    var d = docs['events/e1/lists/teams'];
    ok(d && d.name === 'Teams' && d.fields.length === 3 && d.rows.length === 2 && d.createdBy === 'asha@x.test' && d.order === 1, 'kept: the list is stored under the id the page names, with its rows', JSON.stringify(d));
    ok(docs['events/e1/lists/results'].name === 'Owner results', 'kept: never over a list the event already has');
    return hooks.readOwnLists(fb, 'e1');
  }).then(function (read) { ok(read.length === 2 && read.some(function (l) { return l.id === 'teams' && l.fields.length === 3; }), 'kept: read back with their ids', JSON.stringify(read)); });
  /* who made it: the person's email, as every other record names them — never the text "[object Object]" (the
     signed-in person arrives here as an object) */
  pending = pending.then(function () {
    delete docs['events/e1/lists/teams'];
    return hooks.seedOwnLists(fb, 'e1', [tl], { email: 'asha@x.test', uid: 'u1' });
  }).then(function () {
    var d = docs['events/e1/lists/teams'];
    ok(d && d.createdBy === 'asha@x.test' && d.updatedBy === 'asha@x.test', 'kept: a list made by a signed-in person names their email, not "[object Object]"', JSON.stringify(d && [d.createdBy, d.updatedBy]));
    ok(hooks.seedActor({ uid: 'u1' }) === 'u1' && hooks.seedActor(null) === 'platform' && hooks.seedActor({}) === 'platform' && hooks.seedActor('asha@x.test') === 'asha@x.test', 'kept: who is named — email, else uid, else the platform');
    var api = require('./api')._testHooks, e = api.staleError('list', { updatedAt: '2026-12-19T06:00:00.000Z', updatedBy: '[object Object]' });
    ok(e.message.indexOf('[object') === -1 && /changed by someone else/.test(e.message) && api.storedPersonText('[object Object]') === '' && api.storedPersonText({ email: 'a@x.test' }) === '' && api.storedPersonText(' asha@x.test ') === 'asha@x.test',
      'read: a record stamped "[object Object]" names nobody in "changed by"', e.message);
  });
})();

pending.then(function () {
if (failures.length) {
  console.error(failures.length + ' of ' + checks + ' checks FAILED:\n');
  failures.forEach(function (f) { console.error('  - ' + f + '\n'); });
  process.exit(1);
}
console.log('gen-markup: all ' + checks + ' checks passed');
}).catch(function (e) { console.error(e); process.exit(1); });
