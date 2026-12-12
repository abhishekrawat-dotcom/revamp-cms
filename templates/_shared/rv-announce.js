/* The announcement bar's runtime (functions/lib/announcement.js draws the bar; lib/api.js publishTransform adds this
   file only to a page that has one). Two things, and nothing else of the page is touched:

     - the visitor can close it for the visit: the bar is hidden and stays hidden on every page of the site until the
       browser tab is closed (sessionStorage "rv.announce.<event id>" holds the closed announcement's key; a new
       announcement has another key, so it shows). Where the browser keeps nothing, it is closed for this page.
     - past its last day (data-rv-ends, an instant) it is hidden, on a page that went live before then.

   The close button is in the page hidden: without this script there is nothing it could do. role="status" is the
   bar's own, written by the server. A plain script, ES5: window.RevampAnnounce (init(document, window) for the test). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.RevampAnnounce = api;
  if (!root.document) return;
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { api.init(root.document, root); });
  else api.init(root.document, root);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function store(win) { try { return win.sessionStorage || null; } catch (e) { return null; } }
  /* -> 'shown' | 'closed' | 'over' | null (no bar on the page) */
  function init(doc, win) {
    var bar = doc.querySelector('[data-rv-announce-bar]');
    if (!bar) return null;
    var ends = Date.parse(bar.getAttribute('data-rv-ends') || '');
    var now = win && win.Date && win.Date.now ? win.Date.now() : Date.now();
    if (isFinite(ends) && now >= ends) { bar.hidden = true; return 'over'; }
    var body = doc.body, eventId = (body && body.getAttribute('data-rv-event-id')) || '';
    var name = 'rv.announce.' + eventId, key = bar.getAttribute('data-rv-announce-bar') || '', kept = store(win);
    var closed = '';
    try { closed = kept ? kept.getItem(name) || '' : ''; } catch (e) { closed = ''; }
    if (key && closed === key) { bar.hidden = true; return 'closed'; }
    var x = bar.querySelector('.rv-announce-x');
    if (x) {
      x.hidden = false;
      x.addEventListener('click', function () {
        bar.hidden = true;
        try { if (kept) kept.setItem(name, key); } catch (e) { /* closed for this page */ }
      });
    }
    return 'shown';
  }
  return { init: init };
});
