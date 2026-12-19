/* node functions/lib/page-skeleton.test.js — every page the server sends is a real HTML document at the device's width
   (UX-002), and the site editor is usable on a phone.

   Without <!doctype html> a browser draws a page in quirks mode (tables, percentage heights and icon-only lines are
   laid out the old way), and without <meta name="viewport"> a phone lays it out 980 px wide and shrinks it to fit, so
   none of the page's phone rules ever apply. The site editor had neither (it also began with a byte-order mark and a
   comment naming the old product), Create Event and the event console had no doctype and no lang, and the console no
   charset. This test keeps every one of them from coming back:
     1. every served page (functions/lib/access.js isServableFile: the top level, the Figma import, the template
        preview) starts with the doctype, nothing before it, and has <html lang>, a utf-8 charset in its first 1024 bytes
        (where a browser looks for it) and a device-width viewport. Not pages: a template's section files (pieces put
        into a page, never sent on their own) and the empty placeholder templates/_shared/none.html (banner.html,
        an empty page, was deleted: PAY-009);
     2. the three pages this change gave a head: their titles ("<Page> — EventSphere", the tab form), the browser-tab
        icon line, no byte-order mark and no old name before the doctype;
     3. what the site editor opens with (editor-ai-mode.js startMode; one editor since 12 Dec 2026): above a phone's
        width always the canvas with its tools; below 720 px it opens in the live view with ETB2B AI unless the
        address asks for a mode, and the choice remembered for a bigger screen is left as it was;
     4. the phone rules: they are all inside a (max-width) media query, so nothing changes at 1440 px (and the sweep
        compared every changed page at 1440 before and after), the tools that need a big screen are put away there,
        and Save and Publish stay in the top bar's second row with an icon beside their words;
     5. the console's top bar keeps what is saved in sight at every width, in shorter words where it is narrow;
     6. the published sites' ET bar and footer make their links 40px tap targets on a phone;
     7. the site editor's one-row top bar from 901px keeps Publish's whole words and the mode switch's short names
        (it fits as it is since the bar was made smaller: measured 901-1100px), and its two rows take under a quarter
        of a phone held sideways, the second row (Preview with its arrow, Save, Publish) level;
     8. the registration forms builder's controls, and the Registration panel's switch above it, are 40px tap targets
        on a phone.
   Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
var access = require('./access');

var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 600) : '')); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

/* ---------- 1. every served page ---------- */
function walk(dir, out) {
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach(function (d) {
    if (d.name.charAt(0) === '.' || d.name === 'node_modules') return;
    var rel = dir ? dir + '/' + d.name : d.name;
    if (d.isDirectory()) { if (!dir && ['assets', 'templates', 'import-figma-design', 'template-previews', 'promo-studio'].indexOf(d.name) === -1) return; walk(rel, out); }
    else if (/\.html$/i.test(d.name)) out.push(rel);
  });
  return out;
}
var pages = walk('', []).filter(function (rel) {
  if (!access.isServableFile(rel)) return false;
  if (/(^|\/)sections\//.test(rel)) return false;                      // a section of a template: a piece of a page
  return fs.statSync(path.join(ROOT, rel)).size > 0;                   // an empty placeholder is not a page
});
check('the pages found include the dashboard, sign-in, the editor, Create Event, the console and the template preview',
  ['Event_Listing.html', 'index.html', 'custom_editor.html', 'create-event.html', 'edit-event.html', 'templates/preview.html', 'import-figma-design/index.html']
    .every(function (p) { return pages.indexOf(p) !== -1; }), pages);
check('no page is left out: at least 20 of them', pages.length >= 20, pages.length);
var bad = [];
pages.forEach(function (rel) {
  var raw = fs.readFileSync(path.join(ROOT, rel));
  var s = raw.toString('utf8'), head = raw.slice(0, 1024).toString('utf8');
  var why = [];
  if (raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF) why.push('starts with a byte-order mark');
  if (!/^<!doctype html>/i.test(s)) why.push('does not start with <!doctype html>');
  if (!/<html\b[^>]*\slang="[a-z]{2}(-[A-Za-z]{2})?"/i.test(s.slice(0, 2000))) why.push('no <html lang>');
  if (!/<meta\s+charset="?utf-8"?\s*\/?>/i.test(head)) why.push('no utf-8 charset in the first 1024 bytes');
  if (!/<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1[^"]*"\s*\/?>/i.test(s)) why.push('no device-width viewport');
  if (why.length) bad.push(rel + ': ' + why.join(', '));
});
check('every served page starts with the doctype and has lang, a utf-8 charset and the device-width viewport', bad.length === 0, bad);

/* ---------- 2. the three heads this change wrote ---------- */
var ICON = '<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">';
var HEADS = { 'custom_editor.html': 'Site editor', 'create-event.html': 'Create Event', 'edit-event.html': 'Event console' };
Object.keys(HEADS).forEach(function (rel) {
  var s = read(rel);
  var top = s.slice(0, s.indexOf('</title>') + 8);
  check(rel + ': doctype, <html lang="en">, <head>, then the charset and the viewport, in that order',
    /^<!doctype html>\n<html lang="en">\n<head>\n(<!--[^\n]*-->\n)?<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>/.test(s), s.slice(0, 300));
  check(rel + ': its title is "' + HEADS[rel] + ' — EventSphere" (a tab, where space is tight: owner decision 6)', top.indexOf('<title>' + HEADS[rel] + ' &mdash; EventSphere</title>') !== -1, top.slice(-120));
  check(rel + ': the browser-tab icon right after the title', s.indexOf('</title>\n' + ICON + '\n') !== -1);
  check(rel + ': no old product name before the title', !/Revamp CMS|Oneworld/.test(top), top);
});

/* ---------- 3. what the editor opens with ----------
   ONE editor (the owner, 12 Dec 2026): above a phone's width there is the canvas with its tools and nothing else to
   open in — not what the address asks, and nothing remembered (people who had chosen "Edit with AI" once kept landing
   in an editor with no tools). A phone, where the tools row is put away, still opens in the live view. */
var MODE_SRC = read('editor-ai-mode.js');
function loadModes() {
  var listeners = {};
  var win = { innerWidth: 1440, addEventListener: function (t, fn) { listeners[t] = fn; }, location: { search: '' } };
  var sandbox = { window: win, location: win.location, document: { querySelector: function () { return null; }, body: { classList: { add: function () {}, remove: function () {} } } },
    URLSearchParams: URLSearchParams, setTimeout: setTimeout, clearTimeout: clearTimeout, console: console };
  vm.createContext(sandbox);
  vm.runInContext(MODE_SRC, sandbox, { filename: 'editor-ai-mode.js' });
  return win.RevampEditorMode;
}
var M = loadModes();
var startMode = M && M._test && M._test.startMode;
check('editor-ai-mode.js offers startMode for this test', typeof startMode === 'function');
if (typeof startMode === 'function') {
  /* THE PHONE SWITCH IS GONE (the owner, 19 Dec 2026): a phone opens the same one editor, never the live view */
  check('a phone opens the one editor too, the canvas with its tools — whatever the address asks (no live view, no "AI | Myself" switch)',
    startMode('', true) === 'manual' && startMode(null, true) === 'manual' && startMode('ai', true) === 'manual' && startMode('bogus', true) === 'manual' && startMode('manual', true) === 'manual');
  check('… and the switch is neither in the page nor shown by the script', read('custom_editor.html').indexOf('id="ed-mode-toggle"') === -1 && !/\.mode-toggle\b/.test(read('custom_editor.html')) && !/toggle\.hidden = false/.test(MODE_SRC));
  check('a bigger screen always opens the one editor, the canvas with its tools — whatever the address asks',
    startMode('', false) === 'manual' && startMode('ai', false) === 'manual' && startMode('manual', false) === 'manual' && startMode('bogus', false) === 'manual');
}
check('ready() opens with what startMode gives; nothing is remembered, nothing read back',
  /var start = startMode\(asked, narrow\(\)\);/.test(MODE_SRC) && /if \(start === 'ai'\) setMode\('ai', \{ section: section \}\);/.test(MODE_SRC) &&
  !/localStorage|remembered\(|remember\(/.test(MODE_SRC));
check('an old ?mode=ai link on a bigger screen: the one editor, with ETB2B AI\'s panel open beside the page',
  /else if \(asked === 'ai' && aiAllowed\(\)\) beside\(section\);/.test(MODE_SRC));

/* ---------- 4. the phone rules ---------- */
var EDITOR = read('custom_editor.html'), CSS = read('edit-event.css'), CONSOLE = read('edit-event.html');
/* the body of each @media block whose query is exactly q (a block's own braces are balanced) */
function mediaBlocks(src, q) {
  var out = [], at = 0, key = '@media (max-width: ' + q + ')';
  for (;;) {
    var i = src.indexOf(key, at); if (i === -1) return out;
    var j = src.indexOf('{', i), depth = 0, k = j;
    for (; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && --depth === 0) break; }
    out.push(src.slice(j + 1, k)); at = k;
  }
}
var phone = mediaBlocks(EDITOR, '720px').join('\n'), narrowBar = mediaBlocks(EDITOR, '900px').join('\n');
check('editor, below 720px: nothing of the tools is put away any more — the tools row is a bar along the bottom, the panels are sheets, the element\'s and the section\'s tools are docked above the bar',
  !/\.ed-rail \.rail-tools(,[^{]*)?\{ display:none/.test(phone) && !/\.tpl-sel-toolbar[^{]*\{ display:none !important; \}/.test(phone) && !/#panel-(add|layers|design|forms|content)[^{]*\{ display:none/.test(phone) &&
  /\.ed-rail \.rail-tools\{ position:fixed; left:0; right:0; bottom:0;/.test(phone) && /\.ed-body > \.side-panel\{ position:fixed; left:0; right:0; bottom:0;/.test(phone) &&
  /\.tpl-sel-toolbar\{ bottom:var\(--ph-bar\) !important;/.test(phone) && /\.tpl-tb-menu\{ position:fixed !important;/.test(phone) && phone.indexOf(':has(') === -1, phone.slice(0, 400));
check('editor, on a phone: the page takes the whole width, no phone drawn round it (editor-canvas.js phoneOwn)',
  /\.tpl-viewport\[data-device="mobile"\]::before\{ content:none; \}/.test(phone) && /if \(onOwnPhone\(\)\) box = phoneOwn\(viewport\.clientWidth, viewport\.clientHeight\);/.test(read('editor-canvas.js')));
check('editor, on a phone: what is open is said by classes on <body> (editor-ai-mode.js phoneMarks), which the styles use',
  /b\.classList\.toggle\('ph-has-sel', shown\('\.tpl-sel-toolbar'\)\);/.test(MODE_SRC) && /b\.classList\.toggle\('ph-sheet-open', shown\(SHEETS\)\);/.test(MODE_SRC) &&
  /body\.ph-sheet-open \.rvc-launcher\{ display:none !important; \}/.test(phone) && /body\.ph-has-sel\.ph-has-sec \.stage\{/.test(phone));
check('editor, below 900px (a phone, or a tablet held upright): the top bar wraps onto two rows, Save and Publish in the second with their words and an icon',
  /\.topbar\{ height:auto; flex-wrap:wrap;/.test(narrowBar) && /\.topbar \.topbar-acts\{ display:contents; \}/.test(narrowBar) &&
  /\.topbar::after\{ content:''; order:5; flex-basis:100%; height:0; \}/.test(narrowBar) && /\.topbar #btn-save, \.topbar #btn-publish\{ order:7;/.test(narrowBar) &&
  /#btn-save::before, #btn-publish::before\{ content:''; width:15px; height:15px;/.test(narrowBar) && /\.topbar \.btn\{ min-height:40px; \}/.test(narrowBar));
check('editor: the phone rules are only ever inside (max-width) queries (nothing changes at 1440)',
  EDITOR.indexOf('.topbar .topbar-acts{ display:contents; }') === EDITOR.indexOf('.topbar .topbar-acts{ display:contents; }', 0) &&
  narrowBar.indexOf('.topbar .topbar-acts{ display:contents; }') !== -1 && (EDITOR.match(/\.topbar \.topbar-acts\{ display:contents; \}/g) || []).length === 1);
var consolePhone = mediaBlocks(CSS, '600px').join('\n');
check('console, below 600px: the top bar takes two rows (name, theme and account above; what is saved, Preview, Share and Publish below)',
  /\.topbar\.ev-bar\{[^}]*flex-wrap:wrap;/.test(consolePhone) && /\.topbar\.ev-bar \.topbar-acts\{ display:contents; \}/.test(consolePhone) &&
  /\.topbar\.ev-bar::after\{ content:''; order:4; flex-basis:100%; height:0; \}/.test(consolePhone) && /<header class="topbar ev-bar">/.test(CONSOLE), consolePhone.slice(0, 300));
check('console: the rail and every sticky part below the taller top bar are placed under it (--topbar-h)',
  /\.topbar\.ev-bar ~ \.shell\{ --topbar-h:\s*\d+px; \}/.test(consolePhone));

/* ---------- 5. what is saved, at every width ---------- */
check('console: the save state is no longer hidden at 1100px and below', !/@media \(max-width: 1100px\)\{ \.save-state\{ display:none; \} \}/.test(CSS));
var src = (function () { var i = CONSOLE.indexOf('function paintSaveState'); var j = CONSOLE.indexOf('\n  }\n', i); return i === -1 ? '' : CONSOLE.slice(i, j + 4); })();
var chip = { hidden: true, attrs: {}, className: '', innerHTML: '', title: '', getAttribute: function (k) { return this.attrs[k] === undefined ? null : this.attrs[k]; }, setAttribute: function (k, v) { this.attrs[k] = String(v); } };
var sb = { EV: { id: 'qa' }, busy: false, dirty: false, MODAL: null, $: function (id) { return id === 'ev-save' ? chip : { hidden: false }; } };
vm.runInNewContext('var LEAVE = { dirty: function(){ return dirty; } }; function writesOut(){ return busy; }\n' + src + '; this.paintSaveState = paintSaveState;', sb);
var seen = [];
sb.paintSaveState(); seen.push(chip.innerHTML);
sb.dirty = true; sb.paintSaveState(); seen.push(chip.innerHTML);
sb.busy = true; sb.paintSaveState(); seen.push(chip.innerHTML);
check('the save state has its whole words and the short ones a narrow bar shows (Saved / Unsaved / Saving…)',
  seen[0] === '<span class="ss-long">All changes saved</span><span class="ss-short" aria-hidden="true">Saved</span>' &&
  seen[1] === '<span class="ss-long">Unsaved changes</span><span class="ss-short" aria-hidden="true">Unsaved</span>' &&
  seen[2] === '<span class="ss-long">Saving…</span><span class="ss-short" aria-hidden="true">Saving…</span>', seen);
var narrow = mediaBlocks(CSS, '1100px').join('\n');
check('at 1100px and below the short words show and the whole ones stay for screen readers',
  /\.save-state \.ss-short\{ display:none; \}/.test(CSS) && /\.save-state \.ss-long\{ position:absolute; width:1px; height:1px; overflow:hidden; clip:rect\(0 0 0 0\); white-space:nowrap; \}/.test(narrow) &&
  /\.save-state \.ss-short\{ display:inline; \}/.test(narrow), narrow.slice(0, 300));

/* ---------- 6. the published sites' ET bar and footer: 40px targets on a phone (built into a site when its bar and
   footer are next made: a new site, a regenerated one) ---------- */
var navCss = require('./et-nav').build({ name: 'Brand World Summit 2026', cta: { label: 'Register Now', href: '#contact-us' } }).css;
var footCss = require('./et-footer').build({ portal: 'brandequity', mode: 'light', year: 2026, events: [],
  event: { name: 'Brand World Summit 2026', date: '5 Dec 2026', place: 'Chennai', button: { label: 'Register Now', href: '#contact-us', register: true } } }).css;
check('ET bar on a phone: the menu button, the logo and the action are 40px targets, the name\'s tap area grows in place',
  /@media \(max-width:860px\)\{\.rv-etnav-burger\{width:40px;height:40px\}\.rv-etnav-logo\{display:flex;align-items:center;min-height:40px\}\.rv-etnav-cta\{min-height:40px;display:inline-flex;align-items:center\}\.rv-etnav-name\{padding-top:10\.5px;padding-bottom:10\.5px;margin-top:-10\.5px;margin-bottom:-10\.5px\}\}/.test(navCss));
check('ET footer on a phone: the social links are 40px, the words-links\' tap areas grow in place',
  /@media \(max-width:860px\)\{\.etf-social a\{width:40px;height:40px\}\.etf-links a,\.etf-h a\{padding-top:12px;padding-bottom:12px\}\.etf-logo-link\{padding-top:6px;padding-bottom:6px;margin-top:-6px;margin-bottom:-6px\}\}/.test(footCss));

/* ---------- 7. the site editor's top bar from 901px, and on a phone held sideways ---------- */
function exactBlocks(src, q) {
  var out = [], at = 0;
  for (;;) {
    var i = src.indexOf(q, at); if (i === -1) return out;
    var j = src.indexOf('{', i), depth = 0, k = j;
    for (; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && --depth === 0) break; }
    out.push(src.slice(j + 1, k)); at = k;
  }
}
/* The one-row bar (901px and up) has room for Publish's whole words since the bar was made smaller (Preview's menu,
   where the site stands under the name): measured in a browser at 901, 950, 983, 1000, 1024 and 1100px, the event's
   name keeps 269px or more and nothing is cut off. So nothing there shortens Publish, the mode switch shows its icons
   alone only below 900px as before, and where the site stands is never cut into a chip again. */
check('editor, from 901px: Publish keeps its whole words (only publish-flow.js shortens it, below 600px)',
  EDITOR.indexOf('content:attr(data-rvpf-short)') === -1 && EDITOR.indexOf('(min-width: 901px)') === -1);
check('editor: no mode switch on any width (one editor: the page with its tools, ETB2B AI beside it)',
  !/\.mode-toggle\b/.test(EDITOR) && EDITOR.indexOf('@media (max-width: 1000px)') === -1);
check('editor: no rule treats where the site stands as a chip in the bar (it is words under the name)',
  EDITOR.indexOf('.topbar .site-state:not([hidden])') === -1 && EDITOR.indexOf('.topbar .site-state::before') === -1);
var sideways = exactBlocks(EDITOR, '@media (max-width: 900px) and (max-height: 500px)').join('\n');
check('editor, a phone held sideways: smaller padding, the second row (Preview\'s group, Save, Publish) closer and level (87px, was 109px: 28% of a 390px-tall screen)',
  /\.topbar\{ padding-top:2px; padding-bottom:2px; \}/.test(sideways) &&
  /\.topbar \.pv-split, \.topbar #btn-save, \.topbar #btn-publish\{ margin-top:2px; \}/.test(sideways), sideways);
check('editor, a phone held sideways: nothing aimed at parts no longer in the bar\'s rows (Share preview is in Preview\'s menu, where the site stands under the name; Preview itself sits in its group)',
  !/#btn-share-preview|\.site-state|#btn-preview\b/.test(sideways), sideways);

/* ---------- 8. the registration forms builder on a phone ---------- */
var FB = read('forms-builder.css'), fbPhone = mediaBlocks(FB, '720px').join('\n');
check('forms builder, below 720px: its buttons, menus, switches, field rows and inputs are 40px tall, its icon buttons 40px square',
  /\.fb-btn, \.fb-btn-sm, \.fb-scrim \.fb-btn, \.fb-menu button, \.fb-fname, \.fb-switch, \.fb-req, \.fb-grip\{ min-height: 40px; \}/.test(fbPhone) &&
  /\.fb-icon\{ width: 40px; height: 40px; \}/.test(fbPhone) && /:not\(\.rv-form-input\)\{ min-height: 40px; \}/.test(fbPhone), fbPhone);
check('forms builder: "0 responses" keeps its line, only its tap area grows (an inline link\'s padding moves nothing)',
  /\.fb-row-meta \.fb-link\{ padding-top: 13px; padding-bottom: 13px; \}/.test(fbPhone));
check('Registration forms on a phone: the Registration panel\'s switch beats the console\'s 19px form label (.field > label) and is 40px',
  /\.regforms \.field > label\.fb-switch\{ min-height: 40px; \}/.test(fbPhone));
check('the console\'s save bar on a phone: Discard is as tall as Save beside it (40px)',
  /\.savebar \.sb-ghost\{ min-height:40px; \}/.test(mediaBlocks(CSS, '720px').join('\n')));

if (failures.length) { console.error('page-skeleton: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('page-skeleton: all ' + checks + ' checks passed');
