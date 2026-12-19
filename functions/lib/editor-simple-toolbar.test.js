/* node functions/lib/editor-simple-toolbar.test.js — one simple toolbar per click (the site editor, Edit myself).

   The owner, 12 Dec 2026: "not easy for a no-code user". A click on a text showed two dark toolbars at once with about
   twenty small controls, most of them a picture with no word. Approved: "One simple toolbar per click: the 5–6 most
   used actions with words; the rest under More."

   1. the element's toolbar (buildToolbar, read from editor-template-ui.js and run with the rest of the editor
      stubbed), for each kind of thing — a text, a date from Basics, a button, a picture, a form, a video, a plain
      box, a list item, a text inside a list item, one of the event's records: at most six actions before "More",
      every one with a word (a picture-only button stands in a group that starts with its word and has its own
      name), and NOTHING that was there before is gone: every data-action the old toolbar had for that kind is still
      in the toolbar, first or under More.
   2. the section's tools (buildSecToolbar): its own five or six with words and its More when the section itself is
      selected; one quiet tab "Section: <name>" holding all of them while an element is selected; Show, Move, Delete
      for a hidden section; the banner's Background picture in place of Background and Spacing.
   3. "More" itself (wireMore, openMore, closeMore) on a stand-in toolbar: a click opens and closes it, Enter or Space
      (a click with no mouse behind it) puts the keyboard in the menu, the arrows walk it, Escape closes it only and
      puts the focus back, an action chosen in it closes it; aria-expanded follows.
   4. source patterns: the wiring, Escape's steps, the styles, the words.

   No network, no browser. Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 500) : '') + '\n');
}
var K = require(path.join(ROOT, 'editor-keys.js'));
var SRC = read('editor-template-ui.js'), PAGE = read('custom_editor.html');
function body(name) {
  var i = SRC.indexOf('  function ' + name + '(');
  if (i === -1) return '';
  var open = SRC.indexOf('{', i), depth = 0;
  for (var j = open; j < SRC.length; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1);
  }
  return '';
}
var FNS = ['toolGroup', 'alignGroup', 'alignButtons', 'moreMenu', 'moreOpen', 'closeMore', 'closeMoreMenus', 'openMore', 'wireMore', 'moveButtons', 'buildToolbar',
  'buildGroupToolbar', 'secTabMode', 'buildSecToolbar', 'recordPill', 'basicsPill'];
var missing = FNS.filter(function (f) { return !body(f); });
check('0 the functions can be read from editor-template-ui.js', missing.length === 0, missing);
var ICONS = SRC.slice(SRC.indexOf('  var TB_SVG = '), SRC.indexOf('  /* ---------- one simple toolbar per click'));
var ALIGN = SRC.slice(SRC.indexOf('  var ALIGN_ICON = '), SRC.indexOf('  function alignButtons('));

/* ---------- a toolbar's HTML, taken apart ---------- */
function parts(html) {
  var at = html.indexOf('<div class="tpl-tb-menu"');
  return { main: at === -1 ? html : html.slice(0, at), more: at === -1 ? '' : html.slice(at) };
}
function actions(html) { return (html.match(/data-action="[^"]+"/g) || []).map(function (a) { return a.slice(13, -1); }); }
function text(html) { return html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&#\d+;/g, '').trim(); }
/* the controls a person counts in a row: a button, or a group of picture buttons behind one word; "More" apart */
function controls(html) {
  return (html.match(/<span class="tpl-tb-pair"[\s\S]*?<\/button><\/span>|<button[^>]*>[\s\S]*?<\/button>/g) || []).map(function (c) {
    if (/^<span/.test(c)) return { group: c, word: text(c.replace(/<button[\s\S]*?<\/button>/g, '')) };
    return { button: c, more: /data-more/.test(c), word: text(c) };
  });
}
/* every control says what it does: a word of its own, or (a picture-only button) a name and a group with a word */
function unnamed(html) {
  var bad = [];
  (html.match(/<span class="tpl-tb-pair"[\s\S]*?<\/button><\/span>/g) || []).forEach(function (g) {
    if (!/role="group" aria-label="[^"]+"><span class="tpl-tb-word" aria-hidden="true">[^<]+<\/span>/.test(g)) bad.push(g.slice(0, 80));
    (g.match(/<button[^>]*>/g) || []).forEach(function (b) { if (!/aria-label="[^"]+"/.test(b) || !/title="[^"]+"/.test(b)) bad.push(b); });
  });
  var rest = html.replace(/<span class="tpl-tb-pair"[\s\S]*?<\/button><\/span>/g, '');
  (rest.match(/<button[^>]*>[\s\S]*?<\/button>/g) || []).forEach(function (b) {
    var words = text(b.replace(/<[^>]+aria-hidden="true"[^>]*>[^<]*<\/[a-z]+>/g, ''));
    if (words.length < 3 || !/title="[^"]+"/.test(b)) bad.push(b.slice(0, 120));
  });
  return bad;
}

/* ---------- a stand-in element and the editor around buildToolbar ---------- */
function El(attrs, o) {
  o = o || {};
  var el = { attrs: attrs || {}, getAttribute: function (k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute: function (k) { return k in this.attrs; },
    closest: function () { return o.section || {}; } };
  Object.keys(o).forEach(function (k) { el[k] = o[k]; });
  return el;
}
function bar() {
  var cls = {};
  return { innerHTML: '', cls: cls, classList: { add: function () { for (var i = 0; i < arguments.length; i++) cls[arguments[i]] = true; }, remove: function () { for (var i = 0; i < arguments.length; i++) delete cls[arguments[i]]; },
    toggle: function (c, on) { if (on) cls[c] = true; else delete cls[c]; }, contains: function (c) { return !!cls[c]; } } };
}
function editor(o) {
  o = o || {};
  var ctx = {
    console: console, Array: Array, String: String, Math: Math,
    KEYS: K, ON_MAC: false, MULTI_KEYS: 'Shift or Ctrl', eventId: 'qa-x',
    selToolbar: bar(), secToolbar: bar(), selectedEl: null, groupSel: [], aiWorking: false,
    host: o.noStyle ? {} : { styleSelection: function () {}, closeFloating: function () { ctx.__floatingClosed = (ctx.__floatingClosed || 0) + 1; } },
    keyTip: function (id) { return ' (' + K.keyName(id, false) + ')'; },
    escHtml: function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); },
    recordOf: function (el) { return el && el.record ? el.record : null; },
    contentHref: function () { return '/edit-event.html?event=qa-x#speakers'; }, basicsHref: function () { return '/edit-event.html?event=qa-x#content/basics'; },
    basicsFactOf: function (el) { return el.fact || null; },
    canLink: function (el) { return !!el.linkable; },
    canMoveInFrame: function (el) { return !!(el && el.cropped); },
    eventPicturesSoon: function () {},
    formBlockSiblings: function (el) { return el.forms || [el]; },
    repeatItemOf: function (el) { return el.item || null; },
    groupOf: function (sec, item) { return item.beside || [item]; },
    parentBoxOf: function (el) { return el.box || null; },
    moveUnitOf: function (el) { return el.unit || null; },
    movesSideways: function (unit) { return !!unit.sideways; },
    moveKids: function () { return []; },
    /* hide one element, and its section's list of what is hidden (editor-hide-element.test.js) */
    canHideElement: function (el) { return !!el.canHide; }, hiddenListItems: function (sec) { return sec.hiddenItems || []; },
    /* "Columns 1 2 3 4" and "To column" (editor-columns.test.js): the stand-in says what it is offered */
    columnsButtons: function (el) { return el.cols || ''; }, columnMoveButtons: function (el) { return el.toColumn || ''; },
    /* the section's side */
    canvas: { backgroundHost: function (sec) { return sec.bgHost || null; }, canRedesign: function (sec) { return !!sec.redesign; } },
    moveTarget: function (sec, dir) { return dir < 0 ? (sec.first ? undefined : null) : (sec.last ? undefined : null); },
    repeatItems: function (sec) { return sec.items || []; },
    listModelOf: function (sec) { return sec.model || null; },
    lookOffered: function (sec) { return !!sec.looks; }, lookOpen: function () { return false; },
    bannerImg: function (sec) { return sec.bannerImg || null; }, emptyBannerSpot: function (sec) { return !!sec.emptySpot; },
    phoneBannerFor: function (sec) { return !!sec.phone; }, canAddToGallery: function (sec) { return !!sec.gallery; },
    pinnedSection: function (sec) { return !!sec.pinned; },
    closeLinkPop: function () { ctx.__linkClosed = (ctx.__linkClosed || 0) + 1; }, closeLookPop: function () {}, busyToast: function () { ctx.__busy = (ctx.__busy || 0) + 1; },
    placeMore: function () { ctx.__placed = (ctx.__placed || 0) + 1; }
  };
  vm.createContext(ctx);
  // KEYS.moveOther decides which arrow is off: here the stand-in unit says so itself
  vm.runInContext(ICONS + ALIGN + FNS.map(body).join('\n') + '; KEYS = { moveOther: function (unit, dir) { return dir < 0 ? unit.before : unit.after; }, keyName: KEYS.keyName };', ctx);
  return ctx;
}
function tools(el, o) { var e = editor(o); e.buildToolbar(el); return parts(e.selToolbar.innerHTML); }
var UNIT = { before: {}, after: {} }, BOX = {};

/* ------------------------------------------------------------------ 1. the element's toolbar, kind by kind */
/* what the toolbar of each kind held before this change (the data-action of every control): none may be lost */
var KINDS = [
  { name: 'a text', el: El({ 'data-editable': 'text' }, { linkable: true, unit: UNIT, box: BOX }),
    first: ['Style', 'Bold', 'Link', 'Move', 'Delete'],
    was: ['bold', 'italic', 'underline', 'strikethrough', 'text-style', 'align-left', 'align-center', 'align-right', 'link', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] },
  { name: 'a date from Basics', el: El({ 'data-editable': 'text' }, { fact: { what: 'date', empty: false }, unit: UNIT, box: BOX }),
    first: ['Style', 'Move', 'Duplicate', 'Delete'],
    was: ['text-style', 'align-left', 'align-center', 'align-right', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] },
  { name: 'a button', el: El({ 'data-editable': 'button' }, { linkable: true, unit: { before: {}, after: {}, sideways: true }, box: BOX }),
    first: ['Change link', 'Style', 'Move', 'Duplicate', 'Delete'],
    was: ['text-style', 'link', 'align-left', 'align-center', 'align-right', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] },
  { name: 'a picture', el: El({ 'data-editable': 'image' }, { linkable: true, cropped: true, unit: UNIT, box: BOX }),
    first: ['Replace image', 'Link', 'Move', 'Duplicate', 'Delete'],
    was: ['replace-image', 'move-in-frame', 'alt-text', 'link', 'align-left', 'align-center', 'align-right', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] },
  { name: 'a form', el: El({ 'data-rv-form-embed': 'f1' }, { box: BOX }),
    first: ['Change form', 'Edit form', 'Move', 'Duplicate', 'Delete'],
    was: ['form-change', 'form-edit', 'form-title', 'form-earlier', 'form-later', 'select-parent', 'duplicate', 'delete', 'deselect'] },
  { name: 'a video', el: El({ 'data-rv-block': 'video', 'data-rv-video': 'https://youtu.be/x' }, { unit: UNIT, box: BOX }),
    first: ['Change video', 'Align', 'Move', 'Duplicate', 'Delete'],
    was: ['video-set', 'align-left', 'align-center', 'align-right', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] },
  { name: 'a plain box (a column, a card)', el: El({}, { unit: UNIT, box: BOX }),
    first: ['Align', 'Move', 'Duplicate', 'Delete'],
    was: ['align-left', 'align-center', 'align-right', 'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] }
];
(function () { var item = El({}, { box: BOX }); item.item = item; item.beside = [{}, item, {}];
  KINDS.push({ name: 'a list item', el: item, first: ['Add item', 'Move item', 'Align', 'Duplicate', 'Delete'],
    was: ['item-add', 'item-earlier', 'item-later', 'item-remove', 'align-left', 'align-center', 'align-right', 'select-parent', 'duplicate', 'delete', 'deselect'] });
  var inside = El({ 'data-editable': 'text' }, { linkable: true, unit: UNIT, box: BOX, item: item });
  KINDS.push({ name: 'a text inside a list item', el: inside, first: ['Style', 'Bold', 'Link', 'Move', 'Delete'],
    was: ['bold', 'italic', 'underline', 'strikethrough', 'text-style', 'align-left', 'align-center', 'align-right', 'link', 'item-add', 'item-earlier', 'item-later', 'item-remove',
      'select-parent', 'move-earlier', 'move-later', 'duplicate', 'delete', 'deselect'] });
})();
KINDS.forEach(function (k) {
  var t = tools(k.el), row = controls(t.main), first = row.filter(function (c) { return !c.more; });
  var words = first.map(function (c) { return c.word.replace(/^(Aa|B)(?=[A-Z])/, ''); });
  check('1 ' + k.name + ': ' + k.first.join(' · ') + ', then More', JSON.stringify(words) === JSON.stringify(k.first) && row.length === first.length + 1 && row[row.length - 1].more && row[row.length - 1].word === 'More', words);
  check('1 ' + k.name + ': at most six before More', first.length <= 6 && first.length >= 3, first.length);
  var all = actions(t.main).concat(actions(t.more)), lost = k.was.filter(function (a) { return all.indexOf(a) === -1; });
  check('1 ' + k.name + ': nothing that was there is gone', lost.length === 0, lost);
  check('1 ' + k.name + ': no action twice', all.length === all.filter(function (a, i) { return all.indexOf(a) === i; }).length, all);
  check('1 ' + k.name + ': every control says what it does, in the row and under More', unnamed(t.main).length === 0 && unnamed(t.more.replace(/^<div[^>]*>/, '')).length === 0, unnamed(t.main).concat(unnamed(t.more.replace(/^<div[^>]*>/, ''))));
  check('1 ' + k.name + ': Delete is in the row, Close under More', actions(t.main).indexOf('delete') !== -1 && actions(t.more).indexOf('deselect') !== -1);
});
(function () {
  var t = tools(KINDS[0].el);
  check('1 a text: under More — Italic, Underline, Strikethrough, Align, Select the box around it, Duplicate, Close', JSON.stringify(actions(t.more)) ===
    JSON.stringify(['italic', 'underline', 'strikethrough', 'align-left', 'align-center', 'align-right', 'select-parent', 'duplicate', 'deselect']) &&
    />Italic<\/button>/.test(t.more) && />Underline<\/button>/.test(t.more) && />Strikethrough<\/button>/.test(t.more) && />Select the box around it<\/button>/.test(t.more) && />Close<\/button>/.test(t.more));
  check('1 "Aa" is "Style", with its Aa as a picture before the word', /data-action="text-style"[^>]*aria-haspopup="dialog"><span class="tpl-tb-glyph" aria-hidden="true">Aa<\/span>Style<\/button>/.test(t.main));
  check('1 "Box around it" says what it does: it selects the box (it puts none there)', !/Box around it</.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '')) && /data-action="select-parent" title="Select the box this sits in[^"]*">Select the box around it</.test(t.more));
  check('1 More is a button that says it opens something, closed at first; its menu is hidden and named', /<button type="button" class="tpl-tb-more" data-more aria-haspopup="true" aria-expanded="false" title="More actions">More /.test(t.main) &&
    /^<div class="tpl-tb-menu" data-more-menu role="group" aria-label="More actions" hidden>/.test(t.more));
  check('1 the tooltips keep the keys: Delete (Del), Duplicate (Ctrl+D), Move up (Alt+↑)', /data-action="delete" title="Delete \(Del\)\. /.test(t.main) && /data-action="duplicate" title="Duplicate \(Ctrl\+D\)"/.test(t.more) &&
    /data-action="move-earlier" title="Move up \(Alt\+↑\)"/.test(t.main) && /data-action="move-later" title="Move down \(Alt\+↓\)"/.test(t.main));
  var button = tools(KINDS[2].el);
  check('1 a button in a row of buttons moves left and right', /title="Move left \(Alt\+←\)"/.test(button.main) && /title="Move right \(Alt\+→\)"/.test(button.main));
  var mac = editor(); vm.runInContext('ON_MAC = true;', mac); mac.buildToolbar(KINDS[0].el);
  check('1 … on a Mac the key is ⌥', /title="Move up \(⌥↑\)"/.test(mac.selToolbar.innerHTML));
  var noStyle = tools(KINDS[0].el, { noStyle: true });
  check('1 a page with no style pop-over: Duplicate takes the free place', JSON.stringify(controls(noStyle.main).map(function (c) { return c.word.replace(/^B(?=B)/, ''); })) === JSON.stringify(['Move', 'Bold', 'Link', 'Duplicate', 'Delete', 'More']) ||
    actions(noStyle.main).indexOf('duplicate') !== -1, controls(noStyle.main).map(function (c) { return c.word; }));
  var hideable = El({ 'data-editable': 'text' }, { unit: UNIT }); hideable.canHide = true;
  var hm = tools(hideable);
  check('1 "Hide" is under More, just before Close, where the element may be hidden', actions(hm.more).slice(-2).join() === 'hide-element,deselect' && actions(hm.main).indexOf('hide-element') === -1 && />Hide<\/button>/.test(hm.more), actions(hm.more));
  check('1 … and not offered where it may not (a record’s part, the logo, ETB2B’s bars)', actions(t.more).indexOf('hide-element') === -1);
  var COLS = '<span class="tpl-tb-pair" role="group" aria-label="How many in a row"><span class="tpl-tb-word" aria-hidden="true">Columns</span><button class="icon-only" data-action="columns-2" title="2 in a row" aria-label="2 in a row">2</button></span>';
  var TOCOL = '<span class="tpl-tb-pair" role="group" aria-label="Move to the column beside"><span class="tpl-tb-word" aria-hidden="true">To column</span><button class="icon-only" data-action="column-right" title="Move this to the column on the right" aria-label="Move to the column on the right">&#8594;</button></span>';
  var rowBox = El({}, { unit: UNIT }); rowBox.cols = COLS;
  var rb = tools(rowBox);
  check('1 a row of cards: "Columns" is in the row of tools, before Move', actions(rb.main).indexOf('columns-2') !== -1 && actions(rb.main).indexOf('columns-2') < actions(rb.main).indexOf('move-earlier') && controls(rb.main).length <= 7, actions(rb.main));
  var inCard = El({ 'data-editable': 'text' }, { unit: UNIT }); inCard.cols = COLS; inCard.toColumn = TOCOL;
  var ic = tools(inCard);
  check('1 a text in a list item or a column: "Columns" and "To column" are under More', actions(ic.more).indexOf('columns-2') !== -1 && actions(ic.more).indexOf('column-right') !== -1 && actions(ic.main).indexOf('columns-2') === -1 && actions(ic.main).indexOf('column-right') === -1, actions(ic.more));
  var alone = tools(El({ 'data-editable': 'image' }, {}));
  check('1 a picture with nothing beside it and no link: Replace image, Duplicate, Delete, More', JSON.stringify(controls(alone.main).map(function (c) { return c.word; })) === JSON.stringify(['Replace image', 'Duplicate', 'Delete', 'More']) &&
    actions(alone.more).indexOf('move-in-frame') === -1 && actions(alone.more).indexOf('select-parent') === -1);
  var first = El({ 'data-rv-form-embed': 'f1' }); first.forms = [first, {}];
  var form = tools(first);
  check('1 a form: its Move is off where it cannot go', /data-action="form-earlier"[^>]* disabled/.test(form.main) && !/data-action="form-later"[^>]* disabled/.test(form.main));
  check('1 a date from Basics says where it is changed first, and has none of the tools that type into it', /^<span class="tpl-tb-text">From Basics<\/span><a class="tpl-tb-link"[^>]*>Change the date in Basics ↗<\/a><span class="tpl-tb-sep">/.test(tools(KINDS[1].el).main) &&
    ['bold', 'italic', 'underline', 'strikethrough', 'link'].every(function (a) { var t2 = tools(KINDS[1].el); return actions(t2.main).concat(actions(t2.more)).indexOf(a) === -1; }));
  var rec = El({}, { record: { state: 'record', kind: 'speakers', tab: { label: 'Speakers', many: 'speakers' }, el: { closest: function () { return null; }, hasAttribute: function () { return false; } } } });
  var e = editor(); e.buildToolbar(rec);
  check('1 one of the event\'s records: where it is edited, and Close as a word (no ×, no More)', /^<span class="tpl-tb-text">From Speakers<\/span><a class="tpl-tb-link"[^>]*>Edit in Content ↗<\/a><span class="tpl-tb-sep"><\/span><button data-action="deselect" title="Close \(Esc\)">Close<\/button>$/.test(e.selToolbar.innerHTML));
  var g = editor(); g.groupSel = [{}, {}, {}]; vm.runInContext('groupSel = [{}, {}, {}];', g); g.buildGroupToolbar();
  var gh = g.selToolbar.innerHTML;
  check('1 several things selected: N selected, Align, Duplicate, Delete, Close — every one a word, no More', /^<span class="tpl-tb-text" title="Shift or Ctrl-click to add or remove">3 selected<\/span>/.test(gh) &&
    JSON.stringify(controls(gh).map(function (c) { return c.word; })) === JSON.stringify(['Align', 'Duplicate', 'Delete', 'Close']) && unnamed(gh).length === 0 && g.selToolbar.cls['is-group'] === true &&
    JSON.stringify(actions(gh)) === JSON.stringify(['align-left', 'align-center', 'align-right', 'group-duplicate', 'group-delete', 'deselect']), gh.slice(0, 300));
})();

/* ------------------------------------------------------------------ 2. the section's tools */
function section(o) {
  var sec = { attrs: { 'data-sec-name': o.name || 'Sponsors' }, getAttribute: function (k) { return k in this.attrs ? this.attrs[k] : null; },
    classList: { contains: function (c) { return c === 'is-hidden-sec' && !!o.hidden; } } };
  Object.keys(o).forEach(function (k) { sec[k] = o[k]; });
  return sec;
}
function secTools(sec, selected) {
  var e = editor();
  if (selected) vm.runInContext('selectedEl = {};', e);
  e.buildSecToolbar(sec);
  return { html: e.secToolbar.innerHTML, cls: e.secToolbar.cls, p: parts(e.secToolbar.innerHTML) };
}
(function () {
  var usual = section({ looks: true, redesign: true, gallery: true });
  var WAS = ['move-up', 'move-down', 'add-section', 'redesign-section', 'section-look-bg', 'section-look-space', 'gallery-add', 'duplicate-section', 'toggle-hide', 'delete-section'];
  var s = secTools(usual, false), row = controls(s.p.main);
  check('2 the section itself selected: Add section below · Background · Spacing · Move · Hide, then More', JSON.stringify(row.map(function (c) { return c.word; })) === JSON.stringify(['Add section below', 'Background', 'Spacing', 'Move', 'Hide', 'More']) && !s.cls['is-tab'], row.map(function (c) { return c.word; }));
  check('2 … under More: Redesign with AI, Add to gallery, Duplicate section, Delete section', JSON.stringify(actions(s.p.more)) === JSON.stringify(['redesign-section', 'gallery-add', 'duplicate-section', 'delete-section']) &&
    /Redesign with AI<\/button>/.test(s.p.more) && />Add to gallery<\/button>/.test(s.p.more) && />Duplicate section<\/button>/.test(s.p.more) && /<button class="danger" data-action="delete-section" title="Delete section \(Del\)">Delete section<\/button>/.test(s.p.more));
  var all = actions(s.html);
  check('2 … nothing that was there is gone, nothing twice', WAS.every(function (a) { return all.indexOf(a) !== -1; }) && all.length === WAS.length, all);
  check('2 … every control says what it does', unnamed(s.p.main).length === 0 && unnamed(s.p.more.replace(/^<div[^>]*>/, '')).length === 0, unnamed(s.p.main));
  check('2 … "+ Section" is "Add section below", the same action', /<button data-action="add-section" title="Add a section below this one">Add section below<\/button>/.test(s.p.main) && !/\+ Section</.test(SRC) &&
    /action === 'add-section'\) \{\s*host\.pickSection\(sec\);/.test(body('onSecToolbarClick')));
  check('2 … Background and Spacing still say they open something', /data-action="section-look-bg" aria-haspopup="true" aria-expanded="false"/.test(s.p.main) && /data-action="section-look-space" aria-haspopup="true" aria-expanded="false"/.test(s.p.main));
  var ends = secTools(section({ looks: true, first: true }), false);
  check('2 … Move up is off on the first section it can be', /data-action="move-up"[^>]* disabled/.test(ends.p.main) && !/data-action="move-down"[^>]* disabled/.test(ends.p.main));

  var t = secTools(usual, true);
  check('2 an element selected: the section\'s tools are one quiet tab that names the section', t.cls['is-tab'] === true && controls(t.p.main).length === 1 &&
    /^<button type="button" class="tpl-tb-more tpl-sec-tab" data-more aria-haspopup="true" aria-expanded="false" title="This section’s actions: [^"]+">Section: Sponsors /.test(t.html), t.p.main.slice(0, 300));
  check('2 … which opens all of the section\'s actions, in the order of its own toolbar', JSON.stringify(actions(t.p.more)) === JSON.stringify(['add-section', 'section-look-bg', 'section-look-space', 'move-up', 'move-down', 'toggle-hide', 'redesign-section', 'gallery-add', 'duplicate-section', 'delete-section']) &&
    actions(t.p.main).length === 0 && unnamed(t.p.more.replace(/^<div[^>]*>/, '')).length === 0);
  var long = secTools(section({ name: 'Previous Edition Speakers and <Guests> of Honour', looks: true }), true);
  check('2 … a long name is cut, and written safely', /Section: Previous Edition Speakers and… /.test(long.html) && long.html.indexOf('<Guests>') === -1);
  var group = editor(); vm.runInContext('selectedEl = {}; groupSel = [{}, {}];', group); group.buildSecToolbar(usual);
  check('2 … not for several things selected (they have no one section)', !group.secToolbar.cls['is-tab']);

  var hid = secTools(section({ hidden: true, looks: true, redesign: true, gallery: true }), false);
  check('2 a hidden section: Show, Move, Delete — no More', JSON.stringify(controls(hid.html).map(function (c) { return c.word; })) === JSON.stringify(['Show', 'Move', 'Delete']) && hid.html.indexOf('data-more') === -1 &&
    JSON.stringify(actions(hid.html)) === JSON.stringify(['toggle-hide', 'move-up', 'move-down', 'delete-section']));

  var hero = secTools(section({ name: 'Hero', bgHost: {}, phone: true, first: true }), false);
  check('2 the banner: Background picture among the first (it has no Background or Spacing); Phone banner under More', JSON.stringify(controls(hero.p.main).map(function (c) { return c.word; })) === JSON.stringify(['Add section below', 'Background picture', 'Move', 'Hide', 'More']) &&
    JSON.stringify(actions(hero.p.more)) === JSON.stringify(['phone-banner', 'duplicate-section', 'delete-section']), controls(hero.p.main).map(function (c) { return c.word; }));
  var pic = secTools(section({ looks: true, bgHost: {} }), false);
  check('2 a section with a picture behind it and its own Background: the picture goes under More', actions(pic.p.main).indexOf('section-background') === -1 && actions(pic.p.more)[0] === 'section-background');
  var moved = secTools(section({ name: 'Hero', bannerImg: { cropped: true } }), false);
  check('2 a real template\'s banner picture: Move the banner picture in its frame, under More', />Move the banner picture in its frame<\/button>/.test(moved.p.more) && actions(moved.p.more).indexOf('banner-move') !== -1);
  var list = secTools(section({ looks: true, items: [{}] }), false);
  check('2 a list section: Add item is among the first (six, then More)', JSON.stringify(controls(list.p.main).map(function (c) { return c.word; })) === JSON.stringify(['Add section below', 'Add item', 'Background', 'Spacing', 'Move', 'Hide', 'More']) &&
    actions(list.p.main).indexOf('add-item') === 1);
  var empty = secTools(section({ looks: true, model: { list: { children: [] } } }), false);
  check('2 … and the first item of a list the wizard left empty', actions(empty.p.main).indexOf('add-first-item') === 1);
})();

/* ------------------------------------------------------------------ 3. "More" itself */
(function () {
  function node(o) { var n = Object.assign({ attrs: {}, focused: 0, hidden: false, focus: function () { this.focused++; }, setAttribute: function (k, v) { this.attrs[k] = v; }, getAttribute: function (k) { return this.attrs[k]; } }, o || {});
    n.closest = n.closest || function () { return null; }; return n; }
  function toolbar() {
    var b = bar(), on = {};
    var items = [node(), node(), node()];
    b.btn = node({ closest: function (s) { return s === '[data-more]' ? b.btn : null; } });
    b.menu = node({ hidden: true, querySelector: function () { return items[0]; } });
    items.forEach(function (it) { it.closest = function (s) { return s === '[data-more-menu]' || s === '[data-more-menu] [data-action]' ? b.menu : null; }; });
    b.items = items; b.on = on;
    b.addEventListener = function (t, fn) { (on[t] = on[t] || []).push(fn); };
    b.querySelector = function (s) { return s === '[data-more]' ? b.btn : s === '[data-more-menu]' ? b.menu : null; };
    b.querySelectorAll = function () { return items; };
    b.contains = function () { return false; };
    return b;
  }
  var e = editor(), sel = toolbar(), sec = toolbar();
  e.__sel = sel; e.__sec = sec;
  vm.runInContext('selToolbar = __sel; secToolbar = __sec; wireMore(selToolbar); wireMore(secToolbar);', e);
  function click(b, target, detail) { b.on.click[0]({ target: target, detail: detail === undefined ? 1 : detail }); }
  function key(b, k, target, o) { var ev = Object.assign({ key: k, target: target, prevented: false, stopped: '', preventDefault: function () { this.prevented = true; }, stopPropagation: function () { this.stopped = 'bubble'; },
    stopImmediatePropagation: function () { this.stopped = 'all'; } }, o || {}); b.on.keydown[0](ev); return ev; }

  click(sel, sel.btn);
  check('3 a click on More opens its menu: shown, aria-expanded true, placed, the link pop-up and the editor\'s other pop-overs closed', sel.menu.hidden === false && sel.btn.attrs['aria-expanded'] === 'true' && sel.cls['has-more-open'] === true &&
    e.__placed === 1 && e.__linkClosed === 1 && e.__floatingClosed === 1);
  check('3 … with the mouse, the focus stays where it was (the text keeps its caret)', sel.items[0].focused === 0);
  click(sec, sec.btn);
  check('3 one More at a time: opening the section\'s closes the element\'s', sel.menu.hidden === true && sel.btn.attrs['aria-expanded'] === 'false' && !sel.cls['has-more-open'] && sec.menu.hidden === false);
  click(sec, sec.btn);
  check('3 a second click closes it', sec.menu.hidden === true && sec.btn.attrs['aria-expanded'] === 'false');
  click(sel, sel.btn, 0);
  check('3 Enter or Space on More (a click with no mouse behind it) opens it and puts the keyboard on its first action', sel.menu.hidden === false && sel.items[0].focused === 1);
  var d = key(sel, 'ArrowDown', sel.items[0]);
  check('3 the down arrow walks the menu, and is not the page\'s', sel.items[1].focused === 1 && d.prevented && d.stopped === 'bubble');
  key(sel, 'ArrowUp', sel.items[0]);
  check('3 the up arrow from the first goes to the last', sel.items[2].focused === 1);
  check('3 Alt + an arrow is left alone (it moves the selected thing)', key(sel, 'ArrowDown', sel.items[0], { altKey: true }).prevented === false);
  var esc = key(sel, 'Escape', sel.items[1]);
  check('3 Escape closes the menu only: the key goes no further (the selection stays), the focus is back on More', sel.menu.hidden === true && esc.stopped === 'all' && esc.prevented && sel.btn.focused === 1 && sel.btn.attrs['aria-expanded'] === 'false');
  var esc2 = key(sel, 'Escape', sel.btn);
  check('3 Escape with the menu closed is the toolbar\'s own (it steps out)', esc2.stopped === '' && !esc2.prevented);
  key(sel, 'ArrowDown', sel.btn);
  check('3 the down arrow on More opens it', sel.menu.hidden === false && sel.items[0].focused === 2);
  click(sel, sel.items[1]);
  check('3 an action chosen in the menu closes it', sel.menu.hidden === true);
  vm.runInContext('aiWorking = true;', e);
  click(sel, sel.btn);
  check('3 while ETB2B AI is applying a change More waits and says why', sel.menu.hidden === true && e.__busy === 1);
  vm.runInContext('aiWorking = false;', e);
  click(sel, sel.btn);
  check('3 closeMoreMenus says whether one was open', e.closeMoreMenus() === true && e.closeMoreMenus() === false && sel.menu.hidden === true);
})();

/* ------------------------------------------------------------------ 4. source patterns */
var build = body('buildToolbars'), pos = body('positionToolbars');
check('4 More is wired after each toolbar\'s own click (the action runs, then the menu closes)', build.indexOf("selToolbar.addEventListener('click', onToolbarClick);") < build.indexOf('wireMore(selToolbar);') &&
  build.indexOf("secToolbar.addEventListener('click', onSecToolbarClick);") < build.indexOf('wireMore(secToolbar);') && build.indexOf('wireMore(selToolbar);') !== -1);
check('4 a press anywhere else closes it: in the editor, and on the page (a frame of its own)', /if \(!selToolbar\.contains\(e\.target\)\) closeMore\(selToolbar\);\s*if \(!secToolbar\.contains\(e\.target\)\) closeMore\(secToolbar\);/.test(build) &&
  /if \(host && host\.closeFloating\) host\.closeFloating\(\);\s*closeMoreMenus\(\);/.test(body('wireCanvasEvents')));
check('4 the buttons\' own paths are untouched: a click runs runToolbarAction / onSecToolbarClick by data-action', /runToolbarAction\(btn\.getAttribute\('data-action'\), btn\);/.test(body('onToolbarClick')) && /var action = btn\.getAttribute\('data-action'\), sec = activeSectionEl;/.test(body('onSecToolbarClick')));
check('4 the section\'s pill becomes a tab when an element is selected, and its toolbar again when none is', /buildToolbar\(el\);\s*\/\*[^*]*\*\/\s*if \(activeSectionEl\) buildSecToolbar\(activeSectionEl\);/.test(body('selectElement')) &&
  /if \(had && isLive\(activeSectionEl\)\) buildSecToolbar\(activeSectionEl\);/.test(body('clearElementSelection')));
check('4 Escape steps out: an open More, typing, the element to its section, then nothing', /if \(closeMoreMenus\(\)\) return;/.test(body('onGlobalKey')) && /else if \(!stepOut\(\)\) deselect\(\);/.test(body('onGlobalKey')) &&
  /if \(!canvas \|\| remounting \|\| !selectedEl \|\| groupSel\.length \|\| !isLive\(activeSectionEl\)\) return false;\s*selectSectionOnly\(activeSectionEl\);\s*return true;/.test(body('stepOut')));
check('4 Help says so', K.SHORTCUTS.some(function (s) { return s.what === 'Stop typing, then step out to the section, then let go of the selection' && s.mac === 'Esc'; }));
check('4 each toolbar is measured at its full width before it is placed (near the right edge it wrapped)', /selToolbar\.style\.left = '0px';\s*var w = selToolbar\.offsetWidth/.test(pos) && /secToolbar\.style\.left = '0px';[^\n]*\n\s*var sw = secToolbar\.offsetWidth/.test(pos));
check('4 an open More follows its toolbar', /place\(selToolbar, selBox\);\s*placeMore\(selToolbar\);/.test(pos) && /place\(secToolbar, best\);\s*placeMore\(secToolbar\);/.test(pos));
var pm = body('placeMore');
check('4 the element\'s More opens upward when its toolbar sits above the element and there is room; it stays in the frame and scrolls when too tall', /var up = !!el && b\.top < el\.top && roomAbove >= mh;/.test(pm) &&
  /Math\.max\(fr\.left \+ 6, Math\.min\(at\.right - mw, fr\.right - mw - 6\)\)/.test(pm) && /menu\.style\.maxHeight = Math\.round\(room\) \+ 'px';/.test(pm));
check('4 Background and Spacing chosen in the tab\'s menu hang their pop-up from the tab', /\(btn && btn\.offsetParent \? btn : secToolbar\)\.getBoundingClientRect\(\)/.test(body('positionLookPop')));
check('4 a section just hidden stays in view, with its Show', /if \(hide && activeSectionEl === sec && sec\.scrollIntoView\) sec\.scrollIntoView\(\{ block: 'nearest' \}\);/.test(body('setSectionHidden')));
check('4 several selected: the hint gives way before the bar runs over the Page box', /selToolbar\.classList\.toggle\('is-snug', selToolbar\.offsetWidth > room\.width\);/.test(body('dockGroupBar')) && /\.tpl-sel-toolbar\.is-snug \.tpl-tb-hint\{ display:none; \}/.test(PAGE));
check('4 the styles: the element\'s toolbar in front, the menu a list inside its toolbar, hidden when closed, the tab quiet', /\.tpl-sel-toolbar\{ z-index:41; flex-wrap:wrap; max-width:calc\(100% - 12px\); \}/.test(PAGE) &&
  /\.tpl-sel-toolbar\.has-more-open, \.tpl-sec-toolbar\.has-more-open\{ z-index:43; \}/.test(PAGE) && /\.tpl-tb-menu\{ position:absolute;[^}]*flex-direction:column;[^}]*overflow-y:auto;/.test(PAGE) &&
  /\.tpl-tb-menu\[hidden\]\{ display:none; \}/.test(PAGE) && /\.tpl-sec-toolbar\.is-tab\{[^}]*box-shadow:none;/.test(PAGE) && /\.tpl-tb-menu > button\{ width:100%; justify-content:flex-start;/.test(PAGE));
check('4 … still away in Edit with AI and on a phone-size editor, with their menus (they are inside the toolbars)', /body\.ed-mode-ai \.tpl-sel-toolbar, body\.ed-mode-ai \.tpl-sec-toolbar,/.test(PAGE) && !/id="tpl-more/.test(PAGE));
/* every word a person reads in the two toolbars: no old name, no bare "ET" */
var words = FNS.map(body).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
check('4 the words: no "Revamp CMS", no bare "ET"', !/Revamp CMS|\bET\b/.test(words), (words.match(/.{0,40}(Revamp CMS|\bET\b).{0,40}/) || [])[0]);
var esbuild = null;
try { esbuild = require('esbuild'); } catch (err) { /* the checks above still run */ }
if (esbuild) {
  var es5 = (function () { try { esbuild.transformSync(FNS.map(body).join('\n'), { loader: 'js', target: 'es5' }); return true; } catch (err) { return String(err.message).split('\n').slice(0, 3).join(' '); } })();
  check('4 the new code is ES5 by esbuild', es5 === true, es5);
}

console.log('editor-simple-toolbar: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
