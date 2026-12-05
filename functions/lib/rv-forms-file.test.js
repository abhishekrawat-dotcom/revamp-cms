/* node functions/lib/rv-forms-file.test.js — a form's "File upload" field as a visitor meets it (templates/_shared/
   rv-forms.js), drawn into a small stand-in DOM with a stand-in XMLHttpRequest: what is drawn (a button, a place to
   drag to, what is accepted), what happens when a file is chosen or dropped (checked, sent at once, its progress, its
   name and size, Remove, Try again), every message, what a screen reader is told, what the form then sends — and that
   nothing is sent where the form is only a preview. No browser, no network. Exits 1 on failure. */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var FILE = path.join(__dirname, '../../templates/_shared/rv-forms.js');
var SRC = fs.readFileSync(FILE, 'utf8');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }

/* ---------- a small DOM: elements with children, attributes, classes, listeners that bubble ---------- */
function El(doc, tag) {
  this.ownerDocument = doc; this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.children = []; this.parentNode = null;
  this.attrs = {}; this.listeners = {}; this.style = { setProperty: function () {} }; this._text = ''; this.hidden = false; this.disabled = false; this.value = '';
  var self = this;
  this.classList = {
    add: function (c) { var l = self._classes(); if (l.indexOf(c) === -1) l.push(c); self.className = l.join(' '); },
    remove: function (c) { self.className = self._classes().filter(function (x) { return x !== c; }).join(' '); },
    contains: function (c) { return self._classes().indexOf(c) !== -1; },
    toggle: function (c, on) { if (on === undefined) on = !this.contains(c); if (on) this.add(c); else this.remove(c); return on; }
  };
  this.className = '';
}
El.prototype._classes = function () { return String(this.className || '').split(/\s+/).filter(Boolean); };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); };
El.prototype.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
El.prototype.hasAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); };
El.prototype.removeAttribute = function (k) { delete this.attrs[k]; };
El.prototype.appendChild = function (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; };
El.prototype.removeChild = function (c) { var i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); c.parentNode = null; return c; };
Object.defineProperty(El.prototype, 'firstChild', { get: function () { return this.children[0] || null; } });
Object.defineProperty(El.prototype, 'parentElement', { get: function () { return this.parentNode; } });
Object.defineProperty(El.prototype, 'isConnected', { get: function () { return false; } });   // so the button colour is not asked of styles this DOM has not
Object.defineProperty(El.prototype, 'textContent', {
  get: function () { return this.children.length ? this.children.map(function (c) { return c.textContent; }).join('') : this._text; },
  set: function (v) { this.children.forEach(function (c) { c.parentNode = null; }); this.children = []; this._text = v == null ? '' : String(v); }
});
El.prototype.addEventListener = function (type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); };
El.prototype.dispatchEvent = function (ev) {
  if (!ev.target) ev.target = this;
  for (var n = this; n; n = n.parentNode) (n.listeners && n.listeners[ev.type] || []).slice().forEach(function (fn) { fn.call(n, ev); });
  return true;
};
El.prototype.fire = function (type, extra) { var ev = Object.assign({ type: type, preventDefault: function () { ev.defaultPrevented = true; }, stopPropagation: function () {} }, extra || {}); this.dispatchEvent(ev); return ev; };
El.prototype.click = function () { if (!this.disabled) { this.clicked = (this.clicked || 0) + 1; this.fire('click'); } };
El.prototype.focus = function () { this.ownerDocument.activeElement = this; };
El.prototype.walk = function (fn) { this.children.forEach(function (c) { if (c.nodeType === 1) { fn(c); c.walk(fn); } }); };
El.prototype.all = function (cls) { var out = []; this.walk(function (n) { if (n.classList.contains(cls)) out.push(n); }); return out; };
El.prototype.one = function (cls) { return this.all(cls)[0] || null; };
El.prototype.querySelector = function (sel) {
  var m = /^([a-z]+)\[name="([^"]+)"\]$/.exec(sel), found = null;
  if (m) this.walk(function (n) { if (!found && n.tagName === m[1].toUpperCase() && n.name === m[2]) found = n; });
  return found;
};
El.prototype.closest = function () { return null; };
function Txt(text) { this.nodeType = 3; this.textContent = String(text); this.parentNode = null; }
function makeDoc() {
  var doc = { activeElement: null, referrer: '' };
  doc.createElement = function (tag) { return new El(doc, tag); };
  doc.createTextNode = function (t) { return new Txt(t); };
  doc.createEvent = function () { return { initEvent: function (type) { this.type = type; } }; };
  doc.head = new El(doc, 'head');
  doc.body = new El(doc, 'body');
  doc.documentElement = new El(doc, 'html');
  doc.querySelector = function () { return null; };
  doc.querySelectorAll = function () { return []; };
  return doc;
}
/* a stand-in XMLHttpRequest: every request is kept, and the test answers it */
function makeXhr(sent) {
  function X() { this.headers = {}; this.upload = {}; sent.push(this); }
  X.prototype.open = function (m, url) { this.method = m; this.url = url; };
  X.prototype.setRequestHeader = function (k, v) { this.headers[k] = v; };
  X.prototype.send = function (body) { this.body = body; };
  X.prototype.abort = function () { this.aborted = true; };
  X.prototype.answer = function (status, json) { this.status = status; this.responseText = typeof json === 'string' ? json : JSON.stringify(json); this.onload(); };
  return X;
}
function setup(field, opts) {
  var doc = makeDoc(), sent = [], fetched = [];
  var win = { RV_FORMS_NO_AUTO: true, document: doc, XMLHttpRequest: makeXhr(sent), location: { search: '' },
    fetch: function (url, o) { fetched.push({ url: url, body: JSON.parse(o.body) }); return new Promise(function () {}); } };
  doc.defaultView = win;
  var ctx = vm.createContext({ window: win, console: console, Promise: Promise, JSON: JSON, setTimeout: setTimeout });
  vm.runInContext(SRC, ctx, { filename: 'rv-forms.js' });
  var host = doc.createElement('div');
  var form = { id: 'nominate', name: 'Nomination', title: 'Nominate', fields: [{ id: 'email', type: 'email', label: 'Official email', required: true }, field], submitLabel: 'Send', open: true,
    consent: { text: 'I agree.', links: [], version: 'v1' } };
  var ctrl = win.RevampForms.render(form, host, Object.assign({ mode: 'live', eventId: 'awards' }, opts || {}));
  var root = ctrl.el;
  var ui = {
    RF: win.RevampForms, doc: doc, win: win, ctrl: ctrl, root: root, sent: sent, fetched: fetched, form: form,
    wrap: root.one('rv-form-field--file'), box: root.one('rv-form-file'), btn: root.one('rv-form-file-btn'), drop: root.one('rv-form-file-drop'),
    chosen: root.one('rv-form-file-chosen'), name: root.one('rv-form-file-name'), size: root.one('rv-form-file-size'), remove: root.one('rv-form-file-remove'),
    retry: root.one('rv-form-file-retry'), bar: root.one('rv-form-file-bar'), hint: root.one('rv-form-file-hint')
  };
  ui.picker = ui.box.children.filter(function (c) { return c.tagName === 'INPUT'; })[0];
  ui.err = ui.wrap.one('rv-form-err');
  ui.live = ui.box.children.filter(function (c) { return c.getAttribute && c.getAttribute('role') === 'status'; })[0];
  ui.choose = function (files) { ui.picker.files = files; ui.picker.fire('change'); };
  ui.submit = function () {
    var email = null; root.walk(function (n) { if (n.name === 'email') email = n; });
    email.value = 'asha@example.com';
    root.walk(function (n) { if (n.name === 'consent') n.checked = true; });
    root.one('rv-form-form').fire('submit');
  };
  return ui;
}
function file(name, size, type) { return { name: name, size: size, type: type || '' }; }
var MB = 1024 * 1024, TOKEN = 'ab'.repeat(16);
var DOCS = { id: 'supporting_document', type: 'file', label: 'Supporting document', required: true, accept: 'documents' };
var PICS = { id: 'photo', type: 'file', label: 'Photo', required: false, accept: 'pictures' };
var BOTH = { id: 'any', type: 'file', label: 'Any file', required: false, accept: 'both' };

/* ---------- what is drawn ---------- */
var u = setup(DOCS);
check('the field is drawn: its label, a button, a place to drag to', !!u.wrap && !!u.btn && !!u.drop && u.btn.tagName === 'BUTTON' && u.btn.type === 'button' && u.btn.textContent === 'Choose a file' && /or drag it here/.test(u.drop.textContent));
var label = u.wrap.one('rv-form-label');
check('the label names it, marks it required, and is the button\'s', !!label && /^Supporting document\*/.test(label.textContent) && / \(required\)/.test(label.textContent) && label.htmlFor === u.btn.id && !!u.btn.id);
check('under it: what is accepted and how large', u.hint.textContent === 'PDF, Word, PowerPoint or Excel, up to 10 MB', u.hint.textContent);
check('a pictures field and a "both" field say theirs', setup(PICS).hint.textContent === 'JPG or PNG, up to 10 MB' && setup(BOTH).hint.textContent === 'PDF, Word, PowerPoint, Excel, JPG or PNG, up to 10 MB');
check('a field that does not say takes documents', setup({ id: 'f', type: 'file', label: 'F' }).hint.textContent === 'PDF, Word, PowerPoint or Excel, up to 10 MB');
check('the button is described by the hint and the error, for a screen reader', (function () { var d = u.btn.getAttribute('aria-describedby') || ''; return d.indexOf(u.hint.id) !== -1 && d.indexOf(u.err.id) !== -1 && u.err.getAttribute('role') === 'alert'; })(), u.btn.getAttribute('aria-describedby'));
check('changes are said politely (a status line)', !!u.live && u.live.getAttribute('aria-live') === 'polite' && u.live.classList.contains('rv-form-vh'));
check('the file picker itself is out of sight and out of the tab order: the button is the control', u.picker.type === 'file' && u.picker.hidden === true && u.picker.getAttribute('tabindex') === '-1' && u.picker.getAttribute('aria-hidden') === 'true');
check('the picker offers only the field\'s kinds, one file', u.picker.getAttribute('accept') === '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx' && !u.picker.hasAttribute('multiple') && !u.picker.multiple && setup(PICS).picker.getAttribute('accept') === '.jpg,.jpeg,.png');
check('nothing is chosen yet: no file row', u.chosen.hidden === true && u.drop.hidden === false && u.ctrl.values().supporting_document === '');
u.btn.click();
check('the button opens the file picker (Enter and Space press a button)', u.picker.clicked === 1);
check('targets are at least 44 px, on any screen', /\.rv-form \.rv-form-file-btn\{[^}]*min-height:44px;min-width:44px/.test(SRC) && /\.rv-form \.rv-form-file-act\{[^}]*min-height:44px;min-width:44px/.test(SRC));
check('a keyboard\'s focus shows on the button and on Remove / Try again', /\.rv-form \.rv-form-file-btn:focus-visible,\.rv-form \.rv-form-file-act:focus-visible\{outline:2px solid/.test(SRC));
check('"or drag it here" is not shown where there is nothing to drag with', /@media \(hover:none\) and \(pointer:coarse\)\{\.rv-form \.rv-form-file-or\{display:none\}\}/.test(SRC));

/* ---------- a file is chosen: sent at once, before the form is submitted ---------- */
u.choose([file('Case Study.pdf', 1.5 * MB, 'application/pdf')]);
var x = u.sent[0];
check('it is sent straight away, to this event, form and field', u.sent.length === 1 && x.method === 'POST' && /^\/api\/public\/form-file\?/.test(x.url) && /[?&]eventId=awards(&|$)/.test(x.url) && /[?&]formId=nominate(&|$)/.test(x.url) &&
  /[?&]fieldId=supporting_document(&|$)/.test(x.url) && /[?&]name=Case%20Study\.pdf(&|$)/.test(x.url) && /[?&]website=(&|$)/.test(x.url) && !/preview=1/.test(x.url), x && x.url);
check('as the file itself', x.body && x.body.name === 'Case Study.pdf' && x.headers['Content-Type'] === 'application/octet-stream');
check('while it goes: its name, a progress bar, Remove', u.chosen.hidden === false && u.drop.hidden === true && u.name.textContent === 'Case Study.pdf' && u.bar.hidden === false && u.bar.getAttribute('role') === 'progressbar' &&
  u.bar.getAttribute('aria-valuenow') === '0' && /Uploading… 0%/.test(u.size.textContent) && u.remove.hidden === false && u.retry.hidden === true, u.size.textContent);
x.upload.onprogress({ lengthComputable: true, loaded: 3, total: 4 });
check('progress is shown and said', u.bar.getAttribute('aria-valuenow') === '75' && u.bar.children[0].style.width === '75%' && u.size.textContent === 'Uploading… 75%' && /Uploading… Case Study\.pdf/.test(u.bar.getAttribute('aria-label')) && /Uploading… Case Study\.pdf/.test(u.live.textContent));
check('until it has arrived the form waits', u.RF.validate(u.form, u.ctrl.values()).supporting_document === 'Please wait until your file has finished uploading.');
x.answer(200, { ok: true, file: { token: TOKEN, name: 'Case Study.pdf', size: 1.5 * MB, kind: 'pdf' } });
check('arrived: its name and size, Remove, no bar', u.name.textContent === 'Case Study.pdf' && u.size.textContent === '1.5 MB' && u.bar.hidden === true && u.retry.hidden === true && u.remove.textContent === 'Remove' && u.remove.getAttribute('aria-label') === 'Remove Case Study.pdf');
check('said to a screen reader', u.live.textContent === 'Case Study.pdf is attached.');
check('the field\'s answer is the reference', JSON.stringify(u.ctrl.values().supporting_document) === JSON.stringify({ file: TOKEN, name: 'Case Study.pdf', size: 1.5 * MB }) && !u.RF.validate(u.form, u.ctrl.values()).supporting_document);
u.submit();
check('the form sends the reference, never the file', u.fetched.length === 1 && u.fetched[0].url === '/api/register' && u.fetched[0].body.answers.supporting_document.file === TOKEN && u.fetched[0].body.eventId === 'awards' && u.fetched[0].body.formId === 'nominate', JSON.stringify(u.fetched));

/* Remove */
u = setup(DOCS);
u.choose([file('a.pdf', 2048)]);
u.sent[0].answer(200, { ok: true, file: { token: TOKEN, name: 'a.pdf', size: 2048, kind: 'pdf' } });
check('a size under a megabyte is in KB', u.size.textContent === '2 KB');
u.remove.click();
check('Remove: the field is empty again, the button has the focus, and it is said', u.chosen.hidden === true && u.drop.hidden === false && u.ctrl.values().supporting_document === '' && u.doc.activeElement === u.btn && u.live.textContent === 'The file was removed.');
u.submit();
check('a required file that is not there stops the form, on that field', u.fetched.length === 0 && u.err.textContent === 'Please attach a file for Supporting document.' && u.btn.getAttribute('aria-invalid') === 'true' && u.box.classList.contains('rv-form-file--bad') && u.doc.activeElement === u.btn, u.err.textContent);
u.choose([file('b.pdf', 10)]);
check('choosing a file clears the message', u.err.textContent === '' && !u.btn.hasAttribute('aria-invalid') && !u.box.classList.contains('rv-form-file--bad'));
u.remove.click();
check('Remove while it is still going stops the upload', u.sent[1].aborted === true && u.ctrl.values().supporting_document === '');
u.sent[1].answer(200, { ok: true, file: { token: TOKEN, name: 'b.pdf', size: 10, kind: 'pdf' } });
check('… and a late answer does not bring it back', u.ctrl.values().supporting_document === '' && u.chosen.hidden === true);

/* ---------- what is told before anything is sent ---------- */
u = setup(DOCS);
u.choose([file('huge.pdf', 10 * MB + 1)]);
check('too large: said at once, nothing sent', u.sent.length === 0 && u.err.textContent === 'That file is larger than 10 MB. Please choose a smaller one.' && u.chosen.hidden === true && u.btn.getAttribute('aria-invalid') === 'true');
u.choose([file('exact.pdf', 10 * MB)]);
check('exactly 10 MB is sent', u.sent.length === 1 && u.err.textContent === '');
u = setup(DOCS);
u.choose([file('photo.png', 500)]);
check('the wrong kind for a documents field', u.sent.length === 0 && u.err.textContent === 'That file is not a PDF, Word, PowerPoint or Excel file. Please choose one of those.');
['setup.exe', 'page.html', 'logo.svg', 'files.zip', 'run.js'].forEach(function (n) {
  var v = setup(BOTH); v.choose([file(n, 500)]);
  check('never sent, even where documents and pictures are taken: ' + n, v.sent.length === 0 && v.err.textContent === 'That file is not a PDF, Word, PowerPoint, Excel, JPG or PNG file. Please choose one of those.');
});
var pu = setup(PICS);
pu.choose([file('cv.pdf', 500)]);
check('the wrong kind for a pictures field', pu.sent.length === 0 && pu.err.textContent === 'That file is not a JPG or PNG picture. Please choose one of those.');
pu.choose([file('ME.JPEG', 500)]);
check('an ending in capitals is the same ending', pu.sent.length === 1 && pu.err.textContent === '');
u = setup(DOCS);
u.choose([file('empty.pdf', 0)]);
check('an empty file', u.sent.length === 0 && u.err.textContent === 'That file is empty. Please choose another.');
u.choose([file('a.pdf', 5), file('b.pdf', 5)]);
check('two files: one only', u.sent.length === 0 && u.err.textContent === 'Only one file can be attached here. Please choose one.');
u.choose([file('report', 500)]);
check('a name with no ending is left to the server, which reads the file', u.sent.length === 1);
u.choose([]);
check('a picker closed without choosing changes nothing', u.sent.length === 1);

/* ---------- what the server says ---------- */
u = setup(DOCS);
u.choose([file('fake.pdf', 500)]);
u.sent[0].answer(415, { error: 'That file is not a PDF, Word, PowerPoint or Excel file. Please choose one of those.', code: 'wrong-kind' });
check('refused by the server for what it really is: its sentence, the file still named, no "Try again"', u.err.textContent === 'That file is not a PDF, Word, PowerPoint or Excel file. Please choose one of those.' && u.name.textContent === 'fake.pdf' && u.retry.hidden === true && u.remove.hidden === false && u.ctrl.values().supporting_document === '');
u = setup(DOCS);
u.choose([file('a.pdf', 500)]);
u.sent[0].answer(413, { error: 'That file is larger than 10 MB. Please choose a smaller one.', code: 'too-large' });
check('too large for the server: its sentence, no "Try again"', /larger than 10 MB/.test(u.err.textContent) && u.retry.hidden === true);
u = setup(DOCS);
u.choose([file('a.pdf', 500)]);
u.sent[0].onerror();
check('the upload failed: said plainly, with "Try again" and Remove', u.err.textContent === 'The upload did not finish. Please try again.' && u.retry.hidden === false && u.retry.textContent === 'Try again' && u.retry.getAttribute('aria-label') === 'Try again: a.pdf' && u.remove.hidden === false && u.bar.hidden === true);
check('… and the form does not go without it', u.RF.validate(u.form, u.ctrl.values()).supporting_document === 'Please attach a file for Supporting document.');
u.retry.click();
check('"Try again" sends the same file again', u.sent.length === 2 && u.sent[1].body.name === 'a.pdf' && u.err.textContent === '' && u.bar.hidden === false);
u.sent[1].answer(500, 'Bad gateway');
check('a server fault is "try again", never its own text', u.err.textContent === 'The upload did not finish. Please try again.' && u.retry.hidden === false);
u.retry.click();
u.sent[2].answer(429, { error: 'Too many uploads from this network. Please try again in a few minutes.', code: 'rate-limited' });
check('asked to wait: the server\'s sentence, and "Try again" stays', /Too many uploads/.test(u.err.textContent) && u.retry.hidden === false);
u.retry.click();
u.sent[3].answer(200, { ok: true, file: { token: 'not a token', name: 'a.pdf', size: 500 } });
check('an answer without a real reference is a failure', u.err.textContent === 'The upload did not finish. Please try again.' && u.ctrl.values().supporting_document === '');
u.retry.click();
u.sent[4].answer(200, { ok: true, file: { token: TOKEN, name: 'a.pdf', size: 500, kind: 'pdf' } });
check('… and then it arrives', u.ctrl.values().supporting_document.file === TOKEN && u.err.textContent === '' && u.retry.hidden === true);

/* ---------- drag and drop ---------- */
u = setup(DOCS);
var over = u.drop.fire('dragover', { dataTransfer: {} });
check('a file dragged over: the box says so, and the browser is stopped from opening the file', over.defaultPrevented === true && u.drop.classList.contains('is-over'));
u.drop.fire('dragleave');
check('dragged away again', !u.drop.classList.contains('is-over'));
u.drop.fire('dragenter', { dataTransfer: {} });
var dropped = u.drop.fire('drop', { dataTransfer: { files: [file('dropped.docx', 4096)] } });
check('dropped: taken as a chosen file is', dropped.defaultPrevented === true && !u.drop.classList.contains('is-over') && u.sent.length === 1 && u.sent[0].body.name === 'dropped.docx' && u.name.textContent === 'dropped.docx');
u = setup(DOCS);
u.drop.fire('drop', { dataTransfer: { files: [file('a.pdf', 5), file('b.pdf', 5)] } });
check('two dropped: one only', u.sent.length === 0 && /Only one file/.test(u.err.textContent));
u.drop.fire('drop', { dataTransfer: { files: [file('virus.exe', 5)] } });
check('the wrong kind dropped: refused the same way', u.sent.length === 0 && /is not a PDF, Word, PowerPoint or Excel file/.test(u.err.textContent));
u.drop.fire('drop', {});
check('a drop with no file (text, a link) does nothing', u.sent.length === 0);

/* ---------- the honeypot goes with the upload; a preview says so ---------- */
u = setup(DOCS);
u.root.walk(function (n) { if (n.name === 'website') n.value = 'https://spam.example'; });
u.choose([file('a.pdf', 5)]);
check('what a script wrote in the hidden "Website" box is sent with the file', /[?&]website=https%3A%2F%2Fspam\.example(&|$)/.test(u.sent[0].url), u.sent[0].url);
u = setup(DOCS, { mode: 'preview' });
u.choose([file('a.pdf', 5)]);
check('a test from the preview says it is one', /[?&]preview=1$/.test(u.sent[0].url));
u.sent[0].answer(401, { error: 'Sign in to test this form from the preview.', code: 'sign-in' });
check('… and is told to sign in when it is not', u.err.textContent === 'Sign in to test this form from the preview.');

/* ---------- where nothing is sent ---------- */
['ai-view', 'shared'].forEach(function (mode) {
  var v = setup(DOCS, { mode: mode });
  v.choose([file('a.pdf', 2 * MB)]);
  check(mode + ': the file is only named, nothing is uploaded', v.sent.length === 0 && v.name.textContent === 'a.pdf' && v.size.textContent === '2 MB' && v.ctrl.values().supporting_document.local === true && !v.RF.validate(v.form, v.ctrl.values()).supporting_document);
  v.submit();
  check(mode + ': and nothing is submitted', v.fetched.length === 0);
  v.choose([file('a.exe', 5)]);
  check(mode + ': the wrong kind is still said', /is not a PDF/.test(v.err.textContent));
});
var noEvent = setup(DOCS, { eventId: '' });
noEvent.choose([file('a.pdf', 5)]);
check('a form with no event to send to uploads nothing', noEvent.sent.length === 0);
var pv = setup(DOCS, { mode: 'editor-preview' });
check('the builder\'s preview: drawn as visitors see it, and cannot be used', pv.btn.disabled === true && pv.btn.getAttribute('tabindex') === '-1' && pv.hint.textContent === 'PDF, Word, PowerPoint or Excel, up to 10 MB' && !pv.btn.listeners.click && !pv.drop.listeners.drop && !pv.picker.listeners.change);

/* ---------- the form drawn again keeps an uploaded file; a refused one is emptied ---------- */
u = setup(DOCS, { values: { supporting_document: { file: TOKEN, name: 'kept.pdf', size: 3 * MB } } });
check('a file already uploaded is shown again when the form is drawn again', u.name.textContent === 'kept.pdf' && u.size.textContent === '3 MB' && u.chosen.hidden === false && u.sent.length === 0 && u.ctrl.values().supporting_document.file === TOKEN);
u = setup(DOCS, { values: { supporting_document: { uploading: true, name: 'half.pdf' } } });
check('one that had not arrived is not', u.chosen.hidden === true && u.ctrl.values().supporting_document === '');
u = setup(DOCS, { values: { supporting_document: { file: '../../x', name: 'x' } } });
check('nor anything that is not a reference', u.chosen.hidden === true);
check('the server no longer has the file: the field is emptied under its sentence',
  /parts\.forEach\(function \(p\) \{ if \(p\.clear && b\.fields\[p\.key\]\) p\.clear\(\); \}\);\s*setErrors\(b\.fields\);/.test(SRC));

/* ---------- the rules, as the server has them ---------- */
var RF = u.RF;
check('cleanValue: a reference', JSON.stringify(RF.cleanValue(DOCS, { file: TOKEN, name: 'a.pdf', size: 1 })) === JSON.stringify({ value: { file: TOKEN } }) && JSON.stringify(RF.cleanValue(DOCS, TOKEN)) === JSON.stringify({ value: { file: TOKEN } }));
check('cleanValue: nothing, required and not', RF.cleanValue(DOCS, '').error === 'Please attach a file for Supporting document.' && RF.cleanValue(DOCS, null).error === 'Please attach a file for Supporting document.' && RF.cleanValue(DOCS, { file: 'x' }).error === 'Please attach a file for Supporting document.' &&
  RF.cleanValue(PICS, '').empty === true && !RF.cleanValue(PICS, '').error);
check('cleanValue: still uploading', RF.cleanValue(PICS, { uploading: true }).error === 'Please wait until your file has finished uploading.');
check('the required message is the server\'s', require('./forms').requiredMessage(DOCS) === RF.cleanValue(DOCS, '').error);
check('nothing of a file is ever written into the page as markup', !/innerHTML|insertAdjacentHTML|outerHTML/.test(SRC.slice(SRC.indexOf('function fileBox'), SRC.indexOf('function buildField'))));
check('the file is plain ES5 still', (function () { var code = SRC.slice(SRC.indexOf('function fileBox'), SRC.indexOf('function buildField')).replace(/\/\*[\s\S]*?\*\//g, ''); return !/=>/.test(code) && !/\b(let|const|class)\s/.test(code) && code.indexOf('`') === -1; })());

if (failed) { console.error('rv-forms-file: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
console.log('rv-forms-file: all ' + passed + ' checks passed');
