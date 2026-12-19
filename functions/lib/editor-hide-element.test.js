/* node functions/lib/editor-hide-element.test.js — exits 1 on the first failure it lists. No network.

   "Hide" on one element (the owner, 19 Dec 2026): the element stays in the page with two marks, the hidden attribute
   and data-rv-el-hidden; the live page's stylesheet and the editor's hide it; the save sanitiser keeps both marks;
   the readers of a page take it as not shown; its section's tools list it with "Show". */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
var UI = read('editor-template-ui.js');
function piece(src, from, to) { var a = src.indexOf(from), b = src.indexOf(to, a + from.length); if (a === -1 || b === -1) throw new Error('not found: ' + from); return src.slice(a, b + to.length); }

/* a small stand-in for an element */
function el(tag, attrs, text) {
  var e = { tagName: tag.toUpperCase(), attrs: attrs || {}, textContent: text || '', isConnected: true, hidden: [],
    classList: { contains: function () { return false; } },
    getAttribute: function (k) { return k in e.attrs ? e.attrs[k] : null; },
    hasAttribute: function (k) { return k in e.attrs; },
    setAttribute: function (k, v) { e.attrs[k] = String(v); },
    removeAttribute: function (k) { delete e.attrs[k]; },
    closest: function (sel) { return e.closestOf ? e.closestOf(sel) : null; },
    querySelectorAll: function (sel) { e.asked = sel; return e.hidden; } };
  return e;
}
var src = piece(UI, "var EL_HIDDEN = 'data-rv-el-hidden';", '\n  function hideElement(el) {');
var list = piece(UI, '  function hiddenListItems(sec) {', '\n  }\n');
function make(env) {
  return new Function('recordOf', 'pinnedSection', 'PLAIN_KEEP', 'basicsFactOf', 'KIND_NAMES', 'escHtml',
    src.replace('\n  function hideElement(el) {', '') + '\n' + list +
    '\nreturn { can: canHideElement, of: hiddenElementsOf, label: hiddenLabel, set: setElementHidden, items: hiddenListItems, mark: EL_HIDDEN };')(
    env.recordOf || function () { return null; }, env.pinned || function () { return false; }, '[data-rv-etnav], [data-rv-logo-unit]',
    env.fact || function () { return null; }, { text: 'Text', button: 'Button', image: 'Picture', block: 'Block', form: 'Form' },
    function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); });
}

/* ---- the marks ---- */
(function () {
  var H = make({}), p = el('p', { 'data-editable': 'text' }, 'Meet the people shaping retail in India this year');
  H.set(p, true);
  ok(p.attrs.hidden === '' && p.attrs['data-rv-el-hidden'] === '', 'Hide puts both marks on the element', p.attrs);
  H.set(p, false);
  ok(!('hidden' in p.attrs) && !('data-rv-el-hidden' in p.attrs), 'Show takes both marks off', p.attrs);
  ok(H.label(p) === 'Text: “Meet the people shaping ret…”', 'a hidden text is named by its first words', H.label(p));
  ok(H.label(el('img', { 'data-editable': 'image', alt: '' })) === 'Picture', 'a picture with no description is "Picture"');
  ok(H.label(el('img', { 'data-editable': 'image', alt: 'The venue' })) === 'Picture: “The venue”', 'a picture is named by its description');
  ok(H.label(el('div', {}, '')) === 'Box', 'an empty box is "Box"');
})();

/* ---- what can be hidden ---- */
(function () {
  var sec = el('section', { 'data-rv-section': 'about' });
  function inSec(e, also) { e.closestOf = function (sel) { if (sel === '[data-rv-section]') return sec; return also && also(sel) ? e : null; }; return e; }
  var H = make({});
  ok(H.can(inSec(el('h2', { 'data-editable': 'text' }, 'About'))) === true, 'a heading can be hidden');
  ok(H.can(sec) === false, 'a section is not hidden this way (it has its own Hide)');
  ok(H.can(inSec(el('img', {}), function (sel) { return sel.indexOf('[data-rv-logo-unit]') !== -1; })) === false, 'the logo unit is never hidden');
  ok(H.can(inSec(el('span', {}), function (sel) { return sel.indexOf('[data-rv-bind]') !== -1; })) === false, 'what the event’s details fill in is never hidden');
  ok(H.can(inSec(el('div', {}), function (sel) { return sel.indexOf('[data-rv-repeat]') !== -1; })) === false, 'a list of the event’s records is never hidden');
  ok(make({ recordOf: function () { return { kind: 'speakers' }; } }).can(inSec(el('div', {}))) === false, 'a record is never hidden');
  ok(make({ pinned: function () { return true; } }).can(inSec(el('a', {}))) === false, 'nothing in ETB2B’s top bar or footer is hidden');
  ok(make({ fact: function () { return { key: 'date' }; } }).can(inSec(el('p', {}))) === false, 'the event’s date or place is not hidden here');
  var gone = inSec(el('p', {})); gone.isConnected = false;
  ok(H.can(gone) === false, 'something no longer on the page');
})();

/* ---- the section's list ---- */
(function () {
  var H = make({}), sec = el('section', {});
  ok(H.items(sec).length === 0, 'no list when nothing is hidden');
  ok(sec.asked === '[data-rv-el-hidden]', 'the list is read from the mark', sec.asked);
  sec.hidden = [el('p', { 'data-editable': 'text' }, 'One <b>'), el('a', { 'data-editable': 'button' }, 'Register')];
  var items = H.items(sec);
  ok(items.length === 3 && /Hidden in this section/.test(items[0]), 'a label, then one line each', items);
  ok(/data-action="show-element" data-at="0"/.test(items[1]) && />Show Text: “One &lt;b>”</.test(items[1]), 'each is a Show button, its words escaped', items[1]);
  ok(/data-at="1"/.test(items[2]) && /Show Button: “Register”/.test(items[2]), 'the second', items[2]);
})();

/* ---- wired into the tools ---- */
ok(/if \(canHideElement\(el\)\) more\.push\('<button data-action="hide-element"[^>]*>Hide<\/button>'\)/.test(UI), '"Hide" is under More of an element’s tools');
ok(/action === 'hide-element'\) \{\s*hideElement\(selectedEl\);/.test(UI), 'the click hides the selection');
var hide = piece(UI, '  function hideElement(el) {', '\n  }\n');
ok(/setElementHidden\(el, true\);\s*commitNow\(\);\s*offerUndo\(/.test(hide), 'hiding is one recorded step with Undo offered');
ok(/clearElementSelection\(\);\s*setElementHidden\(el, true\)/.test(hide), 'the selection is let go first');
ok(/setActiveSection\(sec\);\s*if \(activeSectionEl === sec\) buildSecToolbar\(sec\);/.test(hide), 'its section stays selected, with "Hidden (n)" on its tools');
var show = piece(UI, '  function showHiddenElement(sec, at) {', '\n  }\n');
ok(/setElementHidden\(el, false\);\s*commitNow\(\);/.test(show), 'showing again is one recorded step');
ok(/Hidden \(' \+ \(hiddenEls\.length - 1\) \+ '\)<\/button>/.test(UI), 'the section’s tools count what is hidden in it');
ok(/action === 'hidden-elements'\) \{\s*if \(!moreOpen\(secToolbar\)\) openMore\(secToolbar/.test(UI), '"Hidden (n)" opens the list');
ok(/action === 'show-element'\) \{\s*showHiddenElement\(sec, Number\(btn\.getAttribute\('data-at'\)\)\);/.test(UI), '"Show" in the list brings it back');
ok(/'data-rv-ai-mark', 'data-rv-el-hidden', ED_NOTE\]/.test(UI), 'the editor’s reading of a bare page leaves a hidden element out');

/* ---- hidden on the site and in the editor ---- */
ok(/\[data-rv-el-hidden\] \{ display: none !important; \}/.test(read('templates/_shared/rv-live.css')), 'the live page’s stylesheet hides the mark');
ok(/html\[data-rv-editing\] \[data-rv-el-hidden\]\{ display:none !important; \}/.test(read('editor-canvas.css')), 'the editor hides it too');

/* ---- the save keeps the marks; the readers of a page take it as not shown ---- */
(function () {
  var S = require('./sanitize.js');
  ['generated', 'imported'].forEach(function (profile) {
    var out = S.sanitizeHtml('<section data-rv-section="about"><h2>About</h2><p hidden data-rv-el-hidden="">Kept, not shown</p></section>', { profile: profile }).html;
    ok(/<p[^>]*\bhidden\b[^>]*>Kept, not shown<\/p>/.test(out) && /data-rv-el-hidden/.test(out), 'the sanitiser keeps both marks (' + profile + ')', out);
  });
  var marks = read('templates/_shared/rv-samples.js');
  ok(/var HIDDEN_MARKS = \['hidden',/.test(marks), 'the page readers’ list of "not shown" has the hidden attribute');
})();

if (failures.length) { console.log('FAILED ' + failures.length + ' of ' + checks + '\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('editor-hide-element: ' + checks + ' checks passed');
