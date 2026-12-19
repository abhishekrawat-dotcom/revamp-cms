/* node functions/lib/editor-open-items.test.js — exits 1 on the first failure it lists. No network.

   The open items of the site editor's user test (5 Dec 2026) and of its redesign (12 Dec 2026), each with its part:
   1 a tool panel and the keyboard: opened from the tools row it takes the keyboard, Escape and × close it and give
     the keyboard back to the button that opened it;
   2 the red "Could not save" goes away once a later save has gone through;
   3 Undo, Redo and Save name their keys as this computer writes them;
   4 "Use this picture" is greyed, with the reason, while a picture is being uploaded or an address checked;
   5 an award's speakers are called its jury in the Speakers and content panel, as the event console calls them;
   6 the question about the design's samples, asked before publishing, has a Cancel on the screen. */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
var PAGE = read('custom_editor.html'), UI = read('editor-template-ui.js');
/* a piece of a source, from one mark up to another */
function piece(src, from, to) { var a = src.indexOf(from), b = src.indexOf(to, a + from.length); if (a === -1 || b === -1) throw new Error('not found: ' + from); return src.slice(a, b + to.length); }

/* ======================= 1 a tool panel and the keyboard ======================= */
(function () {
  var active = null, watchers = [];
  function el(id, cls) {
    var e = { id: id, cls: cls || '', hidden: false, attrs: {}, on: {}, shownOnScreen: true, kids: [], tagName: 'DIV',
      setAttribute: function (k, v) { e.attrs[k] = v; }, addEventListener: function (k, f) { e.on[k] = f; },
      focus: function () { active = e; }, getClientRects: function () { return e.shownOnScreen ? [1] : []; },
      closest: function (sel) { return sel.split(',').some(function (s) { s = s.trim(); return s.charAt(0) === '.' ? (' ' + e.cls + ' ').indexOf(' ' + s.slice(1) + ' ') !== -1 : (s.charAt(0) === '#' && (e.id === s.slice(1) || e.inMenu === s.slice(1))); }) ? e : null; },
      contains: function (x) { return e.kids.indexOf(x) !== -1; } };
    return e;
  }
  var more = el('rail-btn-more', 'rail-btn'), design = el('rail-design', 'rail-btn'), menuItem = el('item'); menuItem.inMenu = 'rail-more-menu';
  var panels = { design: el('panel-design', 'side-panel'), forms: el('panel-forms', 'side-panel') };
  var doc = { getElementById: function (id) { return id === 'rail-btn-more' ? more : null; } };
  Object.defineProperty(doc, 'activeElement', { get: function () { return active; } });
  var win = { MutationObserver: function (f) { this.observe = function (p) { watchers.push({ p: p, f: f }); }; } };
  function Observer(f) { return new win.MutationObserver(f); }
  var synced = 0;
  var make = new Function('panels', 'document', 'window', 'MutationObserver', 'syncRail', piece(PAGE, 'var panelKeys = (function(){', '\n  })();') + '\nreturn panelKeys;');
  var keys = make(panels, doc, win, win.MutationObserver, function () { synced++; });
  function show(p, on) { p.hidden = !on; watchers.forEach(function (w) { if (w.p === p) w.f(); }); }
  function press(p, key, target) { var e = { key: key, target: target || p, defaultPrevented: false, stopped: false, stopPropagation: function () { e.stopped = true; } }; p.on.keydown(e); return e; }

  ok(panels.design.attrs.tabindex === '-1', '1 a panel can hold the keyboard');
  show(panels.design, false); show(panels.forms, false);

  active = design; show(panels.design, true);
  ok(active === panels.design, '1 a panel opened from its button in the tools row takes the keyboard');
  var e = press(panels.design, 'Escape');
  ok(panels.design.hidden && active === design && e.stopped && synced === 1, '1 Escape closes the panel and the keyboard is back on its button');

  active = design; show(panels.design, true);
  var box = { tagName: 'INPUT', type: 'text' };
  active = box; press(panels.design, 'Escape', box);
  ok(!panels.design.hidden && active === panels.design, '1 Escape in a box being typed in only leaves the box');
  press(panels.design, 'Escape');
  ok(panels.design.hidden && active === design, '1 and a second Escape closes the panel');
  active = design; show(panels.design, true);
  press(panels.design, 'Escape', { tagName: 'INPUT', type: 'checkbox' });
  ok(panels.design.hidden, '1 a tick box is not a box being typed in');

  active = design; show(panels.design, true);
  panels.design.hidden = true; keys.back(panels.design);
  ok(active === design, '1 the panel\'s own × gives the keyboard back too');

  active = menuItem; show(panels.forms, true);
  press(panels.forms, 'Escape');
  ok(active === more, '1 a panel opened from the More menu gives the keyboard back to More');
  active = design; show(panels.design, true); design.shownOnScreen = false;
  press(panels.design, 'Escape');
  ok(active === more, '1 as does one whose button has been folded away meanwhile');
  design.shownOnScreen = true;

  var page = el('page'); active = page; show(panels.design, true);
  ok(active === page, '1 a panel shown by anything else leaves the keyboard where it is');
  press(panels.design, 'Escape');
  ok(panels.design.hidden && active === page, '1 and closing it moves the keyboard nowhere');
  active = design; show(panels.design, true); show(panels.design, false); active = page; keys.back(panels.design);
  ok(active === page, '1 a panel closed by another way forgets its button');
  var kept = press(panels.design, 'Enter');
  ok(!kept.stopped, '1 every other key is left alone');
  ok(/panel\.hidden = true;\s*syncRail\(\);\s*panelKeys\.back\(panel\);/.test(PAGE), '1 the × of a panel is wired to it');
})();

/* ======================= 2 "Could not save" after a save that went through ======================= */
(function () {
  var SAVE = piece(UI, 'savingNow = sendAuto().then(function (a) {', 'return savingNow;');
  var done = SAVE.indexOf('}).then(function (out) {'), failed = SAVE.indexOf('}, function (err) {');
  var okPart = SAVE.slice(done, failed), failPart = SAVE.slice(failed);
  ok(done !== -1 && failed > done, '2 the save has its two ends');
  ok(/if \(saveFailToast\) \{ saveFailToast\.dismiss\(\); saveFailToast = null; \}/.test(okPart), '2 a save that went through takes the "Could not save" of an earlier try away');
  ok(okPart.indexOf('saveFailToast.dismiss()') < okPart.indexOf('if (!opts.quiet)'), '2 a quiet save too');
  ok(/saveFailToast = showToast\('Could not save — ' \+ whyNot\(err\), \{ kind: 'error' \}\) \|\| null;/.test(failPart) && /if \(saveFailToast\) saveFailToast\.dismiss\(\);/.test(failPart), '2 a save that failed again shows one message, the newest');
  ok(/if \(!\(err && err\.cancelled\)\) \{/.test(failPart), '2 a save the person cancelled says nothing, as before');
  /* the two ends, run: the message is closed by the success and replaced by a second failure */
  var shown = [], toast = function (msg) { var t = { msg: msg, open: true, dismiss: function () { t.open = false; } }; shown.push(t); return t; };
  var run = new Function('showToast', 'whyNot', 'var saveFailToast = null;' +
    'function fail(err) { ' + piece(failPart, 'if (!(err && err.cancelled)) {', '\n      }') + ' }' +
    'function went() { ' + piece(okPart, 'if (saveFailToast) {', '}') + ' }' +
    'return { fail: fail, went: went };')(toast, function () { return 'no connection.'; });
  run.fail({}); run.fail({});
  ok(shown.length === 2 && !shown[0].open && shown[1].open, '2 run: two failures leave one message');
  run.fail({ cancelled: true });
  ok(shown.length === 2, '2 run: a cancelled save adds none');
  run.went();
  ok(!shown[1].open, '2 run: the save that goes through closes it');
  run.went();
  ok(shown.length === 2, '2 run: and a later save has nothing to close');
})();

/* ======================= 3 the keys as this computer writes them ======================= */
(function () {
  var keysHere = new Function(piece(UI, 'function keysHere(text, mac) {', '\n  }') + '\nreturn keysHere;')();
  function titleOf(id) { var m = new RegExp('id="' + id + '" title="([^"]*)"').exec(PAGE); return m ? m[1] : ''; }
  var undo = titleOf('btn-tpl-undo'), redo = titleOf('btn-tpl-redo'), save = titleOf('btn-save');
  ok(keysHere(undo, true) === 'Undo (⌘Z)' && keysHere(undo, false) === 'Undo (Ctrl+Z)', '3 Undo: ⌘Z on a Mac, Ctrl+Z elsewhere', [keysHere(undo, true), keysHere(undo, false)]);
  ok(keysHere(redo, true) === 'Redo (⇧⌘Z)' && keysHere(redo, false) === 'Redo (Ctrl+Shift+Z)', '3 Redo: ⇧⌘Z on a Mac, Ctrl+Shift+Z elsewhere', [keysHere(redo, true), keysHere(redo, false)]);
  ok(/^Save \(⌘S\): /.test(keysHere(save, true)) && /^Save \(Ctrl\+S\): /.test(keysHere(save, false)), '3 Save names one way of writing its keys', [keysHere(save, true), keysHere(save, false)]);
  ok(keysHere(null, true) === '' && keysHere('Delete', true) === 'Delete', '3 a title with no keys is left as it is');
  var HIST = piece(UI, 'function updateHistoryButtons() {', '\n  }');
  ok(/setAttribute\('data-title', keysHere\(b\.title, ON_MAC\)\)/.test(HIST), '3 Undo and Redo keep the title in this computer\'s words (it comes back after ETB2B AI was busy)');
  ok(/!sv\.hasAttribute\('data-keys'\)/.test(HIST) && /sv\.title = keysHere\(sv\.title, ON_MAC\)/.test(HIST), '3 Save\'s title is rewritten once');
})();

/* ======================= 4 "Use this picture" while a picture is on its way ======================= */
(function () {
  var DLG = piece(UI, 'function openPictureDialog(title, current, apply, said) {', "'The picture could not be uploaded. Please try again.');");
  var btn = { disabled: false, title: '', removeAttribute: function () { btn.title = ''; } };
  var set = new Function('useBtn', 'var busy = false;' + piece(DLG, 'function setBusy(on, why) {', '\n    }') + '\nreturn { set: setBusy, busy: function () { return busy; } };')(btn);
  set.set(true, 'The picture is being uploaded');
  ok(btn.disabled && btn.title === 'The picture is being uploaded' && set.busy(), '4 while a picture is uploaded the button is greyed and says why');
  set.set(false);
  ok(!btn.disabled && btn.title === '' && !set.busy(), '4 and it is back when the upload has ended');
  var none = new Function('useBtn', 'var busy = false;' + piece(DLG, 'function setBusy(on, why) {', '\n    }') + '\nreturn function (on) { setBusy(on); return busy; };')(null);
  ok(none(true) === true, '4 a dialog drawn without the button still waits');
  ok(!/\bbusy = (true|false);/.test(DLG.slice(DLG.indexOf('function useAddress()'))), '4 every start and end of the wait goes through the one place');
  ok((DLG.match(/setBusy\(false\);/g) || []).length === 3 && (DLG.match(/setBusy\(true, '/g) || []).length === 2, '4 an upload (done or failed) and a checked address each end the wait');
  ok(/handle\.el\.querySelector\('\.btn-primary'\)/.test(DLG) && /\{ label: 'Use this picture', kind: 'primary'/.test(DLG), '4 the button greyed is the dialog\'s "Use this picture"');
  ok(/\{ label: 'Cancel', kind: 'secondary' \}/.test(DLG), '4 Cancel stays');
})();

/* ======================= 5 an award's jury ======================= */
(function () {
  var E = require(path.join(ROOT, 'editor-content.js'));
  var lists = { speakers: [{ id: 's1', name: '', status: 'invited', order: 1 }], 'speaker-groups': [] };
  ok(E.isAward({ category: 'Awards' }) && E.isAward({ category: 'awards' }) && !E.isAward({ category: 'conference' }) && !E.isAward(null), '5 an award is told by the event\'s category, as the console tells it');
  ok(E.TABS.speakers.label === 'Speakers' && /No speakers yet/.test(E.listHtml('speakers', {}, {})), '5 any other event keeps "Speakers"');
  E.setAward(true);
  var T = E.TABS.speakers;
  ok(T.label === 'Jury' && T.one === 'jury member' && T.many === 'jury members' && T.firstGroup === 'Jury', '5 an award: Jury, jury member, jury members');
  ok(T.id === 'speakers' && T.res === 'speakers' && T.kind === 'speakers' && T.route === 'content/speakers', '5 the records and their addresses stay the speakers\'');
  ok(/>Jury/.test(E.tabsHtml('speakers', ['speakers', 'agenda'], {})), '5 the tab is named Jury', E.tabsHtml('speakers', ['speakers', 'agenda'], {}));
  ok(/No jury members yet/.test(E.listHtml('speakers', {}, {})), '5 the empty list speaks of jury members');
  ok(E.rowsOf('speakers', lists)[0].title === 'Unnamed jury member', '5 a jury member without a name is not called a speaker');
  ok(/only Confirmed jury members are on the site/.test(E.offLine('speakers', lists)), '5 the line about Invited ones too', E.offLine('speakers', lists));
  ok(E.blank('speakers', {}, null).newGroup === 'Jury', '5 the first group offered is "Jury"');
  ok(/Add a jury member/.test(E.formHtml({ tab: 'speakers', id: '', v: E.blank('speakers', {}, null), errs: [], err: '', busy: '', more: false }, {})), '5 the form adds a jury member');
  ok(/jury member/i.test(E.askLine('speakers', '')) && !/speaker/i.test(E.askLine('speakers', '')), '5 the question before deleting one says jury member', E.askLine('speakers', ''));
  ok(/No jury members yet\. Add them in the Jury tab/.test(E.formHtml({ tab: 'agenda', id: '', v: E.blank('agenda', {}, null), errs: [], err: '', busy: '', more: false }, {})), '5 a session points to the Jury tab for its people');
  ok(E.TABS.sponsors.label === 'Sponsors' && E.TABS.agenda.label === 'Agenda', '5 the other tabs keep their names');
  E.setAward(false);
  ok(T.label === 'Speakers' && T.one === 'speaker' && T.many === 'speakers' && T.firstGroup === 'Speakers', '5 and back, for an event that is no award');
  var SRC = read('editor-content.js'), FACTS = piece(SRC, 'function eventFacts() {', '\n  }');
  ok(/st\.eventStart !== ''/.test(FACTS) && (FACTS.match(/fetchEvent\(/g) || []).length === 1, '5 the event is asked for once, with its first day');
  ok(/if \(!st\.form\) draw\(\);/.test(FACTS), '5 a form being filled in is not drawn again under the person');
  ok(/st\.asking = '';\s*if \(!o\.keepSaid\) say\(''\);\s*eventFacts\(\);/.test(SRC), '5 whichever tab opens first');
})();

/* ======================= 6 the samples question has a Cancel ======================= */
(function () {
  var GATE = piece(UI, 'function placeholderGate(go) {', '\n  }');
  var keys = (GATE.match(/key: '([a-z]+)'/g) || []).map(function (k) { return k.slice(6, -1); });
  ok(keys.join(',') === 'anyway,cancel,show', '6 its answers: anyway, Cancel, show me', keys);
  ok(/\{ key: 'cancel', label: 'Cancel', kind: 'secondary' \}/.test(GATE), '6 Cancel is a plain button');
  ok(/\{ key: 'show', label: words\.show, kind: 'primary', autofocus: true \}/.test(GATE), '6 "Show me" is still the one offered first');
  /* the answers, run: Cancel neither publishes nor walks the samples */
  var did = [];
  var run = new Function('showPlaceholders', 'go', 'return function (key) { ' + piece(GATE, "if (key === 'show')", 'go();') + ' };')(function () { did.push('show'); }, function () { did.push('go'); });
  run('cancel'); run('');
  ok(did.length === 0, '6 run: Cancel (and Escape) do nothing', did);
  run('show'); run('anyway');
  ok(did.join(',') === 'show,go', '6 run: the two answers do what they did', did);
})();

/* ======================= the browser files still parse, as ES5 ======================= */
(function () {
  var esbuild = null;
  try { esbuild = require('esbuild'); } catch (e) { /* the checks above still run */ }
  var inline = [], re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g, m;
  while ((m = re.exec(PAGE))) inline.push(m[1]);
  [['editor-template-ui.js', UI], ['editor-content.js', read('editor-content.js')]].concat(inline.map(function (s, i) { return ['custom_editor.html (script ' + (i + 1) + ')', s]; })).forEach(function (f) {
    var parses = (function () { try { new Function(f[1]); return true; } catch (e) { return String(e.message); } })();
    ok(parses === true, f[0] + ' parses', parses);
    if (!esbuild) return;
    var es5 = (function () { try { esbuild.transformSync(f[1], { loader: 'js', target: 'es5' }); return true; } catch (e) { return String(e.message).split('\n').slice(0, 3).join(' '); } })();
    ok(es5 === true, f[0] + ' is ES5', es5);
  });
})();

if (failures.length) { console.error(failures.length + ' of ' + checks + ' checks FAILED:\n\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('editor-open-items: all ' + checks + ' checks passed');
