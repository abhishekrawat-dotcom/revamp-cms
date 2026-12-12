/* node functions/lib/editor-add-section.test.js — adding a section, on the page and by picture (the owner, 12 Dec 2026:
   "not easy for a no-code user… no options to add section, design"):
     1  "+ Add section" between every two sections of the page, in the editor only: where it is kept (never in the
        canvas's document, so never in a snapshot, a saved page, the preview or the published site), which gaps get
        one, how it is seen and reached
     2  the Add section dialog with pictures: six plain kinds for the sixteen tabs, each choice drawn small in a
        frame nothing runs in, drawn as its card comes into view; what cannot be added is left out, not greyed out
   Reads editor-template-ui.js, editor-canvas.js and custom_editor.html. No network. Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var ED = read('editor-template-ui.js'), CV = read('editor-canvas.js'), PAGE = read('custom_editor.html');
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '') + '\n');
}
function body(name, src) {
  var i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  var open = src.indexOf('{', i), depth = 0;
  for (var j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
  return '';
}
function noComments(s) { return s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''); }
var SCRIPTS = PAGE.match(/<script>([\s\S]*?)<\/script>/g) || [];
var INLINE = SCRIPTS.length ? SCRIPTS[SCRIPTS.length - 1].replace(/^<script>|<\/script>$/g, '') : '';
var CSS = (PAGE.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];

/* ======================= 1 "+ Add section" on the page ======================= */
var GAP_START = ED.indexOf('/* ---------- "+ Add section" on the page itself ----------');
var GAP_END = ED.indexOf('function insertSection(spec, afterEl) {');
var GAP = noComments(ED.slice(GAP_START, GAP_END));
check('1 the block is there', GAP_START !== -1 && GAP_END > GAP_START);

/* editor-only chrome and the saved page: canvas.serialize() is a copy of the canvas's document, canvas.snapshot() is
   the content column's own elements. So what is kept in the editor's own page (#frame) can be in neither — and the
   "+" is made with the editor's document and put in #frame, never written into canvas.doc. */
check('1 serialize() is a copy of the canvas document; snapshot() is the content column\'s children',
  /function serialize\(\) \{\n      var root = doc\.documentElement\.cloneNode\(true\);/.test(CV) &&
  /var nodes = Array\.prototype\.map\.call\(api\.contentRoot\(\)\.children, function \(n, i\) \{/.test(CV));
check('1 the "+" is made in the editor\'s own page and kept in #frame, beside the pills',
  /addGapLayer = document\.createElement\('div'\);/.test(GAP) && /frame\.appendChild\(addGapLayer\);/.test(GAP) &&
  /btn = document\.createElement\('button'\);/.test(GAP) && /addGapLayer\.appendChild\(btn\);/.test(GAP));
check('1 …nothing of it is ever made in, or put into, the canvas\'s document',
  !/canvas\.doc\.(createElement|body|head|documentElement)/.test(GAP) && !/\.contentRoot\(\)/.test(GAP) &&
  !/canvas\.(insertSection|adopt|retag)\(/.test(GAP) && !/commitNow\(|pushHistory\(/.test(GAP) &&
  (GAP.match(/createElement\(/g) || []).length === (GAP.match(/document\.createElement\(/g) || []).length);
check('1 …and the canvas is only read: where the sections are, and the pointer over it',
  /canvas\.screenRect\(pair\.after\)/.test(GAP) && /canvas\.doc\.addEventListener\('mousemove', onAddGapPointer, true\);/.test(ED));
check('1 it is placed with the pills, and follows the list of sections',
  /placeSampleTag\(\);\n    placeAddGaps\(\);/.test(ED) && /host\.onSectionsChanged\(\);\n    repositionToolbars\(\);/.test(ED));

/* which gaps: run addGapPairs() itself over a made-up page */
function sec(type, o) {
  o = o || {};
  return { type: type, pin: o.pin || '', h: o.h === undefined ? 300 : o.h, cls: o.cls || [],
    getAttribute: function (a) { return a === 'data-rv-section' ? type : null; },
    hasAttribute: function (a) { return a === 'data-rv-etnav' && !!o.etnav; },
    classList: { contains: function (c) { return (o.cls || []).indexOf(c) !== -1; } },
    getBoundingClientRect: function () { return { height: this.h }; } };
}
function pairsOf(list) {
  var fn = new Function('pageSections', 'isLive', 'canvas', body('addGapPairs', ED) + '; return addGapPairs();');
  return fn(function () { return list; }, function () { return true; }, { pinned: function (s) { return s.pin; } })
    .map(function (p) { return p.after.type + '>' + p.before.type; });
}
var page = [sec('nav'), sec('hero'), sec('overview'), sec('speakers'), sec('faqs'), sec('footer')];
var got = pairsOf(page);
check('1 one between every two sections that follow each other', got.join(' ') === 'hero>overview overview>speakers speakers>faqs faqs>footer', got);
check('1 none above the top bar, none below the footer', got.every(function (p) { return p.indexOf('>nav') === -1 && p.indexOf('footer>') === -1; }));
check('1 none between the top bar and the banner right under it', got.indexOf('nav>hero') === -1 &&
  pairsOf([sec('topbar', { etnav: true }), sec('banner', { cls: ['hero-root'] }), sec('a')]).join(' ') === 'banner>a');
got = pairsOf([sec('nav'), sec('hero', { pin: 'start' }), sec('a'), sec('contact', { pin: 'end' }), sec('publisher', { pin: 'end' }), sec('footer')]);
check('1 none where the design keeps a section at the page\'s start or end (the new section would be pulled past it)',
  got.join(' ') === 'hero>a a>contact', got);
check('1 a section that takes no room (not drawn) has none', pairsOf([sec('a'), sec('ghost', { h: 0 }), sec('b')]).join(' ') === 'a>b');
check('1 a page of one section (an imported site) has none', pairsOf([sec('imported')]).length === 0);

check('1 a click opens Add section with the section it goes below (the dialog\'s "It is added below …")',
  /host\.pickSection\(btn\.__after\);/.test(GAP) && /btn\.__after = pair\.after;/.test(GAP) &&
  /'It is added below “' \+ afterName \+ '”\. /.test(INLINE) && /api\.insertSection\(spec, afterEl\);/.test(INLINE));
check('1 each is a real button with its place in its name: Tab reaches it, Enter opens',
  /btn\.type = 'button';/.test(GAP) && /'Add a section below “' \+ name \+ '”'/.test(GAP) && /btn\.setAttribute\('aria-label', label\)/.test(GAP) &&
  !/tabIndex = -1|tabindex="-1"/.test(GAP));
check('1 one out of view is not there at all, so the keyboard never lands on one unseen',
  /if \(y < fr\.top \+ 24 \|\| y > fr\.bottom - 24\) return;/.test(GAP) && /addGapBtns\[i\]\.hidden = true;/.test(GAP) && /\.tpl-add-gap\[hidden\]\{ display:none; \}/.test(CSS));
check('1 seen near the pointer, under it, and with the keyboard on it; unseen otherwise, and then it takes no click',
  /var ADD_GAP_NEAR = 26;/.test(ED) && /var d = Math\.abs\(e\.clientY - spot\.y\);/.test(GAP) &&
  /\.tpl-add-gap\{[^}]*opacity:0; pointer-events:none;/.test(CSS) &&
  /\.tpl-add-gap\.is-near, \.tpl-add-gap:hover, \.tpl-add-gap:focus-visible\{ opacity:1; \}/.test(CSS) &&
  /\.tpl-add-gap\.is-near \.tpl-add-gap-pill, \.tpl-add-gap:hover \.tpl-add-gap-pill, \.tpl-add-gap:focus-visible \.tpl-add-gap-pill\{ pointer-events:auto; \}/.test(CSS));
check('1 always there where there is no pointer to bring near (a touch screen)',
  /@media \(hover: none\)\{\s*\.tpl-add-gap\{ opacity:\.92; \}[\s\S]{0,200}\.tpl-add-gap \.tpl-add-gap-pill\{ pointer-events:auto;/.test(CSS));
check('1 not while ETB2B AI changes the page, not while a text is typed in, not in "Edit with AI", not on a phone',
  /var off = !canvas \|\| remounting \|\| aiWorking \|\| !!editingEl \|\| !host \|\| !host\.pickSection;/.test(GAP) &&
  /body\.ed-mode-ai \.tpl-add-gaps\{ display:none !important; \}/.test(CSS) && /@media \(max-width: 720px\)\{ \.tpl-add-gaps\{ display:none !important; \} \}/.test(CSS));
check('1 the tools row\'s "Add section" and the section pill\'s "+ Section" open the same dialog as before',
  /data-panel="predefined" aria-haspopup="dialog" title="Add a new section to the page">.*<span class="rail-word">Add section<\/span>/.test(PAGE) && /if \(name === 'predefined'\)\{ openSectionPicker\(null\); return; \}/.test(INLINE) &&
  /pickSection: openSectionPicker,/.test(INLINE) && /\} else if \(action === 'add-section'\) \{\n      host\.pickSection\(sec\);/.test(ED));

/* ======================= 2 the dialog with pictures ======================= */
var PICKER = body('openSectionPicker', INLINE);
var groups = (new Function('var PICK_FORMS = ":forms", PICK_REC = ":records:";' +
  INLINE.slice(INLINE.indexOf('var PICK_GROUPS = ['), INLINE.indexOf('/* what each kind is called above its designs')) + '; return PICK_GROUPS;'))();
var tabsBefore = Object.keys((new Function(INLINE.slice(INLINE.indexOf('var predefinedDescriptions = {'), INLINE.indexOf('/* the CSS of the generic designs')) + '; return predefinedDescriptions;'))());
var placed = {};
groups.forEach(function (g) { g.kinds.forEach(function (k) { placed[k] = (placed[k] || 0) + 1; }); });
check('2 six plain kinds', groups.length === 6 && groups.map(function (g) { return g.label; }).join(' | ') ===
  'About the event | People | Programme | Numbers, quotes and photos | Sponsors | Sign-up, contact and FAQ', groups.map(function (g) { return g.label; }));
check('2 every tab there was is under exactly one of them: the twelve kinds of design…',
  tabsBefore.length === 12 && tabsBefore.every(function (k) { return placed[k] === 1; }), tabsBefore.filter(function (k) { return placed[k] !== 1; }));
check('2 …Form, and the lists added by hand ("What people say")', placed[':forms'] === 1 && placed[':records:'] === 1 &&
  /if \(k === REC\) recordSecs\.forEach\(function\(r\)\{ kinds\.push\(REC \+ r\.kind\); \}\);/.test(PICKER));
check('2 …"From this site" first, where the site has a section of its own to add; a gallery kind with no kind here under "More designs"',
  /if \(own\.some\(function\(item\)\{ return !item\.onPage; \}\)\) addTab\(OWN, 'From this site'\);/.test(PICKER) &&
  /var more = \{ key: PICK_MORE, label: 'More designs', kinds: \[\] \};/.test(PICKER) &&
  /more\.kinds = Object\.keys\(gal\.byTab\)\.filter\(function\(key\)\{ return key\.indexOf\(KIND\) === 0; \}\)/.test(PICKER));
check('2 a tab is there only while it has something to add', /tab\.hidden = !offers;/.test(PICKER));

check('2 every choice has its picture: the site\'s own sections, the lists, a form, the ready-made designs, the gallery',
  /picture: picture\(\{ libraryId: item\.id \}\)/.test(PICKER) && /picture: picture\(\{ records: r\.kind \}\)/.test(PICKER) && /picture: picture\(\{ records: records \}\)/.test(PICKER) &&
  /picture: picture\(\{ formId: f\.id \}\)/.test(PICKER) && /picture: picture\(\{ html: variant\.html \}\)/.test(PICKER) &&
  /return api\.galleryItem\(item\.id\)\.then\(function\(full\)\{ return api\.galleryPreviewDoc\(full\); \}\);/.test(PICKER));
check('2 …its name under it, and the whole card is the button (Enter and Space too)',
  /'<span class="variant-card-body"><strong>' \+ escHtml\(o\.name\) \+ '<\/strong>'/.test(body('buildSectionCard', INLINE)) &&
  /card\.setAttribute\('role', 'button'\);\n    card\.tabIndex = 0;/.test(body('buildSectionCard', INLINE)) &&
  /if \(e\.key === 'Enter' \|\| e\.key === ' '\)\{ e\.preventDefault\(\); o\.onUse\(\); \}/.test(body('buildSectionCard', INLINE)));
var FRAME = body('pictureFrame', INLINE);
check('2 a picture is the section in a frame nothing runs in: sandboxed with scripts, forms and navigation off, inert, out of the Tab order',
  /frame\.setAttribute\('sandbox', 'allow-same-origin'\);/.test(FRAME) && !/allow-scripts|allow-forms|allow-popups|allow-top-navigation/.test(INLINE) &&
  /frame\.setAttribute\('inert', ''\);/.test(FRAME) && /frame\.tabIndex = -1;/.test(FRAME) && /frame\.setAttribute\('aria-hidden', 'true'\);/.test(FRAME) &&
  /\.gal-thumb-frame\{[^}]*pointer-events:none;/.test(CSS));
var DOC = body('sectionPreviewDoc', ED);
var strip = /html = String\(html \|\| ''\)(\.replace\([^\n]+\));/.exec(DOC);
var cleaned = strip ? (new Function('html', 'return String(html)' + strip[1] + ';'))(
  '<section onclick="steal()" data-x="1"><script>bad()</script><a href="/x" onmouseover=\'y()\'>go</a><img src="a.png" onerror=z()><SCRIPT src="//evil"></SCRIPT ></section>') : '';
check('2 …its scripts and its on-click handlers are taken out before it is drawn', !!strip && !/script|onclick|onmouseover|onerror|steal|bad\(|y\(\)|z\(\)/i.test(cleaned) &&
  cleaned === '<section data-x="1"><a href="/x">go</a><img src="a.png"></section>', cleaned);
check('2 …drawn with this site\'s stylesheets, colours and fonts, not the editor\'s outlines; nothing is put on the page',
  /d\.querySelectorAll\('link\[rel~="stylesheet"\], style'\)/.test(DOC) && /if \(n\.hasAttribute\('data-rv-editor'\)/.test(DOC) &&
  /canvas\.genericCss\(restoreOpts\(\)\.siteCss\)/.test(DOC) && /canvas\.libraryCss\(item\.id\)/.test(DOC) &&
  !/canvas\.(insertSection|createGenericSection|createLibrarySection|adopt)\(|commitNow\(|ensureGenericStyle/.test(noComments(DOC)) &&
  /libraryCss: function \(id\) \{ return ownCss\[id\] \|\| ''; \},/.test(CV) && /genericCss: function \(siteCss\) \{ return scopeGenericCss\(siteCss \|\| ''\); \},/.test(CV));
check('2 …a form is drawn in a document of its own, so the canvas gets neither its styles nor its preview',
  /var scratch = document\.implementation\.createHTMLDocument\(''\);/.test(body('formPreviewHtml', ED)) && !/canvas\.doc/.test(body('formPreviewHtml', ED)));
check('2 pictures are drawn as their cards come into view, so the dialog opens fast',
  /new IntersectionObserver\(function\(entries\)\{/.test(body('watchPictures', INLINE)) && /\{ root: scroller, rootMargin: '240px 0px' \}/.test(body('watchPictures', INLINE)) &&
  /io\.unobserve\(en\.target\);\n        drawPicture\(en\.target\);/.test(body('watchPictures', INLINE)) && /if \(io\) io\.observe\(thumb\); else drawPicture\(thumb\);/.test(body('watchPictures', INLINE)));
check('2 a picture is drawn 1180px wide and cut to its top, not shrunk whole (UX-081)',
  /var PIC_W = 1180;/.test(INLINE) && /frame\.style\.transform = 'scale\(' \+ \(w \/ PIC_W\) \+ '\)'/.test(INLINE) &&
  /\.gal-thumb-frame\{ position:absolute; top:0; left:0; width:1180px;/.test(CSS) && /\.variant-thumb\{[^}]*aspect-ratio: 960 \/ 440;/.test(CSS));

check('2 what cannot be added is left out, not greyed out: no disabled card is ever built',
  !/aria-disabled/.test(PICKER) && !/is-on-page|is-elsewhere/.test(INLINE) && !/is-on-page|is-elsewhere/.test(CSS) &&
  /if \(r\.onPage\)\{ if \(already\) already\.push\(r\.name\); return; \}/.test(PICKER) &&
  /if \(api\.recordsOnPage && api\.recordsOnPage\(name\)\)\{ if \(already\) already\.push\(kindName\(kind\)\); return out; \}/.test(PICKER) &&
  /if \(item\.onPage\) return;/.test(PICKER) && /if \(!api\.galleryFits\(item\)\)\{ gal\.elsewhere\+\+; return; \}/.test(PICKER));
check('2 …one quiet line at the foot names them', /'Already on your site: ' \+ names\.join\(', '\) \+ '\. '/.test(PICKER) &&
  /<p class="variant-already" id="variant-already" hidden><\/p>/.test(PICKER));
check('2 a list the event keeps is offered once, as the section that shows it (three designs were three ways to the same section)',
  /var records = typeof api\.recordKindOf === 'function' \? api\.recordKindOf\(name\) : '';/.test(PICKER) &&
  /onUse: function\(\)\{ use\(\{ name: name, html: tpl\.html \}\); \} \}\);\n        return out;/.test(PICKER) &&
  /function recordKindOf\(name\) \{\n    if \(!canvas \|\| remounting \|\| \/\^imported-\/\.test\(canvas\.template\.id \|\| ''\)\) return '';/.test(ED));
check('2 what worked still does: this site\'s sections, the gallery, the ready-made designs, the lists, a form — each one Undo step through insertSection',
  /use\(\{ libraryId: item\.id \}\)/.test(PICKER) && /api\.addFromGallery\(item\.id, afterEl\)/.test(PICKER) &&
  /use\(\{ name: variant\.name, html: variant\.html \}\)/.test(PICKER) && /use\(\{ name: r\.name, records: r\.kind \}\)/.test(PICKER) &&
  /api\.placeFormSection\(f\.id, afterEl\)/.test(PICKER) && /function use\(spec\)\{\n      close\(\);\n      api\.insertSection\(spec, afterEl\);/.test(PICKER));
check('2 the keyboard: Tab stays inside the dialog, Escape closes it, the focus goes back to what opened it',
  /if \(e\.key === 'Escape'\)\{\n        e\.stopPropagation\(\);\n        close\(\);/.test(PICKER) && /if \(e\.key !== 'Tab'\) return;/.test(PICKER) &&
  /else if \(e\.shiftKey && at === first\)\{ e\.preventDefault\(\); last\.focus\(\); \}\n      else if \(!e\.shiftKey && at === last\)\{ e\.preventDefault\(\); first\.focus\(\); \}/.test(PICKER) &&
  /if \(opener && opener\.focus && document\.contains\(opener\)\) opener\.focus\(\);/.test(PICKER));
check('2 no bare "ET" and no old product name in what the dialog says', !/Revamp CMS/.test(PICKER) && !/[ "'>]ET[ .,'"<]/.test(noComments(PICKER).replace(/ETB2B/g, '')));

process.stdout.write('editor-add-section: ' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
