/* node functions/lib/rv-forms-clear.test.js — a message under a field of a site's form (templates/_shared/rv-forms.js)
   goes as soon as the field's answer is right, not at the next Submit (tester's report, 24 Dec 2026): the field is checked
   again by Submit's own rule as it is typed or chosen, its red edge and aria-invalid go with the message, and its
   aria-describedby still names the message's place. Nothing new is said while typing; a field that was not changed keeps
   its message (a server's "already registered" too), except one asked for only because of another answer, which goes
   when that answer changes. Drawn into a small stand-in DOM (the same one rv-forms-file.test.js uses). No browser, no
   network. Exits 1 on failure. */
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
function setup(fields, answer) {
  var doc = makeDoc(), fetched = [];
  var win = { RV_FORMS_NO_AUTO: true, document: doc, location: { search: '' },
    fetch: function (url, o) {
      fetched.push({ url: url, body: JSON.parse(o.body) });
      if (!answer) return new Promise(function () {});
      return Promise.resolve({ status: answer.status, ok: answer.status < 300, json: function () { return Promise.resolve(answer.body); } });
    } };
  doc.defaultView = win;
  var ctx = vm.createContext({ window: win, console: console, Promise: Promise, JSON: JSON, setTimeout: setTimeout });
  vm.runInContext(SRC, ctx, { filename: 'rv-forms.js' });
  var host = doc.createElement('div');
  var form = { id: 'register', name: 'Registration', title: 'Register', fields: fields, submitLabel: 'Send', open: true, consent: { text: 'I agree.', links: [], version: 'v1' } };
  var ctrl = win.RevampForms.render(form, host, { mode: 'live', eventId: 'qa-forms' });
  var root = ctrl.el;
  function named(n) { var out = []; root.walk(function (x) { if (x.name === n) out.push(x); }); return out; }
  function wrapOf(key) { var w = null; root.all('rv-form-field').forEach(function (x) { if (!w && named(key).some(function (c) { for (var n = c; n; n = n.parentNode) if (n === x) return true; return false; })) w = x; }); return w; }
  var ui = {
    ctrl: ctrl, root: root, fetched: fetched,
    input: function (key) { return named(key)[0]; },
    controls: named,
    err: function (key) { var w = wrapOf(key); return w ? w.one('rv-form-err') : null; },
    type: function (key, v) { var c = named(key)[0]; c.value = v; c.fire('input'); },
    pick: function (key, v) { named(key).forEach(function (c) { c.checked = c.value === v; }); named(key).filter(function (c) { return c.value === v; })[0].fire('change'); },
    submit: function () { root.one('rv-form-form').fire('submit'); }
  };
  return ui;
}
function tick() { return new Promise(function (r) { setImmediate(r); }).then(function () { return new Promise(function (r) { setImmediate(r); }); }); }

var NAME = { id: 'name', type: 'text', label: 'Full name', required: true };
var EMAIL = { id: 'email', type: 'email', label: 'Work email', required: true };
var MEAL = { id: 'meal', type: 'radio', label: 'Meal', required: true, options: ['Veg', 'Non-veg'] };
var SEATS = { id: 'seats', type: 'select', label: 'Seats', required: true, options: ['1', '2', '3'] };
var KIND = { id: 'kind', type: 'radio', label: 'Coming as', required: true, options: ['Delegate', 'Partner'] };
var COMPANY = { id: 'company', type: 'text', label: 'Company', required: false, requiredWhen: { field: 'kind', equals: 'Partner' } };
var NOTE = { id: 'note', type: 'textarea', label: 'Anything else?', required: false, maxWords: 20 };

(async function () {
  /* ---------- a field's message goes once it is right ---------- */
  var u = setup([NAME, EMAIL, MEAL, SEATS]);
  u.submit();
  check('Submit with nothing filled in: each required field says so', u.err('name').textContent === 'Please enter your name.' && u.err('email').textContent === 'Please enter your email address.' &&
    u.err('meal').textContent === 'Please choose Meal.' && u.err('seats').textContent === 'Please choose Seats.' && u.fetched.length === 0,
    [u.err('name').textContent, u.err('email').textContent, u.err('meal').textContent, u.err('seats').textContent]);
  check('… and a screen reader is told which are wrong', u.input('name').getAttribute('aria-invalid') === 'true' && u.input('email').getAttribute('aria-invalid') === 'true' && u.input('seats').getAttribute('aria-invalid') === 'true');
  var described = u.input('email').getAttribute('aria-describedby') || '';
  check('the email box is described by its message\'s place', described.split(' ').indexOf(u.err('email').id) !== -1, described);

  u.type('email', 'asha@');
  check('half an address: the message stays as it was (nothing new is said while typing)', u.err('email').textContent === 'Please enter your email address.' && u.input('email').getAttribute('aria-invalid') === 'true', u.err('email').textContent);
  u.type('email', 'asha@example.com');
  check('a right address: its message goes at once, with aria-invalid', u.err('email').textContent === '' && !u.input('email').hasAttribute('aria-invalid'), u.err('email').textContent);
  check('… and the box is still described by the message\'s place, for the next time', (u.input('email').getAttribute('aria-describedby') || '').split(' ').indexOf(u.err('email').id) !== -1);
  check('the fields not changed keep theirs', u.err('name').textContent === 'Please enter your name.' && u.err('meal').textContent === 'Please choose Meal.' && u.err('seats').textContent === 'Please choose Seats.' && u.input('name').getAttribute('aria-invalid') === 'true');

  u.type('name', '   ');
  check('spaces are not a name: its message stays', u.err('name').textContent === 'Please enter your name.');
  u.type('name', 'Asha Rao');
  check('a name: its message goes', u.err('name').textContent === '' && !u.input('name').hasAttribute('aria-invalid'));

  u.pick('meal', 'Veg');
  check('a choice made: the group\'s message goes, on every one of its buttons', u.err('meal').textContent === '' && u.controls('meal').every(function (c) { return !c.hasAttribute('aria-invalid'); }));

  var seats = u.input('seats');
  seats.value = '2'; seats.fire('change');
  check('an option picked from a list: its message goes', u.err('seats').textContent === '' && !seats.hasAttribute('aria-invalid'));

  u.type('email', 'asha@example');
  check('a right answer made wrong again says nothing until Submit', u.err('email').textContent === '' && !u.input('email').hasAttribute('aria-invalid'));
  u.submit();
  check('… and Submit says it', u.err('email').textContent === 'Please enter a valid email address, like name@company.com.' && u.input('email').getAttribute('aria-invalid') === 'true', u.err('email').textContent);

  /* a Mobile number: its red frame goes with its message */
  u = setup([{ id: 'phone', type: 'phone', label: 'Mobile number', required: true }]);
  u.submit();
  var phoneBox = u.root.one('rv-form-phone');
  check('no number: said at Submit, the number box framed red', u.err('phone').textContent === 'Please fill in Mobile number.' && !!phoneBox && phoneBox.classList.contains('rv-form-phone--bad') && u.input('phone').getAttribute('aria-invalid') === 'true', u.err('phone').textContent);
  u.type('phone', '98765');
  check('half a number: still said', u.err('phone').textContent === 'Please fill in Mobile number.' && phoneBox.classList.contains('rv-form-phone--bad'));
  u.type('phone', '98765 43210');
  check('a whole number: the message and the red frame go', u.err('phone').textContent === '' && !phoneBox.classList.contains('rv-form-phone--bad') && !u.input('phone').hasAttribute('aria-invalid'), u.err('phone').textContent);

  /* ---------- a field asked for only because of another answer ---------- */
  u = setup([KIND, COMPANY, NOTE]);
  u.pick('kind', 'Partner');
  u.submit();
  check('a partner is asked for the company', u.err('company').textContent === 'Please fill in Company.', u.err('company').textContent);
  u.pick('kind', 'Delegate');
  check('coming as a delegate instead: the company is no longer asked for, and its message goes', u.err('company').textContent === '' && !u.input('company').hasAttribute('aria-invalid'), u.err('company').textContent);
  u.pick('kind', 'Partner');
  check('… back to partner: nothing is said until Submit', u.err('company').textContent === '');
  u.submit();
  u.type('company', 'Acme');
  check('the company typed: its message goes', u.err('company').textContent === '');

  /* a word limit: the message goes once the answer is back within it */
  u = setup([NOTE]);
  u.type('note', new Array(26).join('word '));
  u.submit();
  check('too many words: said at Submit', /20 words/.test(u.err('note').textContent), u.err('note').textContent);
  u.type('note', 'just a few words');
  check('within the limit again: the message goes', u.err('note').textContent === '');

  /* ---------- the server's own message ---------- */
  u = setup([NAME, EMAIL], { status: 409, body: { ok: false, code: 'duplicate', error: 'This email address is already registered for this event.' } });
  u.type('name', 'Asha Rao');
  u.type('email', 'asha@example.com');
  u.root.walk(function (n) { if (n.name === 'consent') n.checked = true; });
  u.submit();
  await tick();
  check('the server says the address is already registered, under the email box', u.fetched.length === 1 && u.err('email').textContent === 'This email address is already registered for this event.' && u.input('email').getAttribute('aria-invalid') === 'true', u.err('email').textContent);
  u.type('name', 'Asha R.');
  check('typing in another field leaves the server\'s message where it is', u.err('email').textContent === 'This email address is already registered for this event.');
  u.type('email', 'asha.rao@example.com');
  check('another address typed: the server\'s message goes (Submit asks the server again)', u.err('email').textContent === '' && !u.input('email').hasAttribute('aria-invalid'));

  /* ---------- the wiring ---------- */
  check('every keystroke and choice checks the field changed again (touch -> clearWhenRight)', /function touch\(e\) \{[\s\S]{0,120}clearWhenRight\(e && e\.target\);/.test(SRC));
  check('the browser is asked for the new runtime (FORMS_RUNTIME_V bumped for this change)', require('./forms').FORMS_RUNTIME_V >= 9);

  if (failed) { console.error('rv-forms-clear: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
  console.log('rv-forms-clear: all ' + passed + ' checks passed');
})().catch(function (e) { console.error('rv-forms-clear: ' + (e && e.stack || e)); process.exit(1); });
