/* For tests only: a page's own runtime (templates/_shared/rv-*.js) run in node, on the page parsed into the small DOM
   the server draws with (mini-dom.js), with the little more a runtime needs of a browser: events, the `hidden`
   property, the focus, a window with localStorage and a clock that can be moved. No network, no layout (every box
   measures 0), no CSS.

     open(html, opts) -> page
       opts.storage   an object kept as the browser's localStorage (shared between pages to act as a second visit)
       opts.now       the clock, in ms (page.now can be changed later)
       opts.noStorage true for a browser that refuses localStorage
     page.window, page.document
     page.run(file, attrs)     runs a script file as <script src> of the page would: attrs are its tag's attributes
                               (document.currentScript)
     page.click(el)            a click's listeners; page.type(input, text) sets the value and fires "input"
     page.key(el, key)         a keydown's listeners -> true when it was prevented
     page.active()             the element holding the focus (null: nothing took it)
     page.html()               the page as it stands
   Used by site-speakers.test.js and site-cookies.test.js. */
'use strict';

const fs = require('fs');
const vm = require('vm');
const { parseDocument } = require('htmlparser2');
const miniDom = require('./mini-dom');

const listeners = new WeakMap();
function listOf(target, type) {
  var all = listeners.get(target);
  if (!all) { all = {}; listeners.set(target, all); }
  return all[type] || (all[type] = []);
}
var extended = false;
function extend(doc) {
  if (extended) return;
  extended = true;
  var El = Object.getPrototypeOf(doc.createElement('div'));
  El.addEventListener = function (type, fn) { listOf(this._n, type).push(fn); };
  El.removeEventListener = function (type, fn) { var l = listOf(this._n, type), at = l.indexOf(fn); if (at !== -1) l.splice(at, 1); };
  Object.defineProperty(El, 'hidden', {
    configurable: true,
    get: function () { return this.hasAttribute('hidden'); },
    set: function (v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  });
  El.focus = function () { this.ownerDocument.__active = this; };
  El.scrollIntoView = function () {};
  El.getBoundingClientRect = function () { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; };
  Object.defineProperty(El, 'offsetHeight', { configurable: true, get: function () { return 0; } });
}
function fire(el, type, event) {
  event = Object.assign({ type: type, target: el, defaultPrevented: false, preventDefault: function () { this.defaultPrevented = true; }, stopPropagation: function () {} }, event || {});
  listOf(el._n, type).slice().forEach(function (fn) { fn.call(el, event); });
  return event.defaultPrevented;
}

function open(html, opts) {
  opts = opts || {};
  var raw = parseDocument(String(html), { lowerCaseTags: false, lowerCaseAttributeNames: false });
  var document = miniDom.wrapDocument(raw);
  extend(document);
  var store = opts.storage || {}, page = { now: opts.now != null ? opts.now : Date.now(), document: document };
  var docListeners = {}, winListeners = {};
  document.readyState = 'complete';
  document.currentScript = null;
  document.addEventListener = function (type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); };
  document.removeEventListener = function () {};
  Object.defineProperty(document, 'activeElement', { configurable: true, get: function () { return document.__active || null; } });
  function Clock() {}
  Clock.now = function () { return page.now; };
  var window = {
    document: document, console: console, navigator: { userAgent: 'node' }, innerWidth: opts.width || 1280, innerHeight: 800,
    localStorage: {
      getItem: function (k) { if (opts.noStorage) throw new Error('denied'); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { if (opts.noStorage) throw new Error('denied'); store[k] = String(v); },
      removeItem: function (k) { if (opts.noStorage) throw new Error('denied'); delete store[k]; }
    },
    getComputedStyle: function () { return { position: 'static' }; },
    requestAnimationFrame: function (fn) { fn(); return 1; },
    addEventListener: function (type, fn) { (winListeners[type] || (winListeners[type] = [])).push(fn); },
    removeEventListener: function (type, fn) { var l = winListeners[type] || [], at = l.indexOf(fn); if (at !== -1) l.splice(at, 1); },
    setTimeout: setTimeout, clearTimeout: clearTimeout
  };
  window.window = window; window.self = window; window.top = window;
  var context = vm.createContext({ window: window, document: document, console: console, Date: Clock, setTimeout: setTimeout, clearTimeout: clearTimeout });
  page.window = window;
  page.storage = store;
  page.run = function (file, attrs) {
    var tag = document.createElement('script');
    Object.keys(attrs || {}).forEach(function (k) { tag.setAttribute(k, attrs[k]); });
    document.currentScript = tag;
    try { vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file }); }
    finally { document.currentScript = null; }
    return page;
  };
  page.click = function (el) { return fire(el, 'click'); };
  page.type = function (input, text) { input.value = text; return fire(input, 'input'); };
  page.key = function (el, key) { return fire(el, 'keydown', { key: key }); };
  page.active = function () { return document.__active || null; };
  page.html = function () { return miniDom.render(raw.children); };
  return page;
}

module.exports = { open: open };
