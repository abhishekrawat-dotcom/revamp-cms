/* node functions/lib/editor-speed.test.js — exits 1 on the first failure it lists. No network.

   The site editor opens and saves in fewer steps (the owner, 12 Dec 2026: opening took 18 to 36 s and a one-word
   save 10 to 12 s on a real site, each request waiting for the one before):
   - opening: the template of an AI-designed site carries every section (GET /api/generated-template?sections=1,
     each as GET /api/generated-section gives it); the saved site and Content's lists are asked for with the event
     (edit-event-core.js openingAsk) and fetchSite / fetchSub answer from them only while the site opens;
   - saving: what does not need the lock is read while it is taken, the version's pages are written together, and
     the save's line in the history is written with the version in one step. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

/* ---------- edit-event-core.js: the opening's reads ---------- */
function core(answers) {
  var calls = [];
  var win = { location: { href: 'http://x/', origin: 'http://x', search: '' }, document: {}, localStorage: { getItem: function () { return null; }, setItem: function () {} } };
  win.window = win;
  win.RevampAuth = { authedFetch: function (url) {
    calls.push(url);
    var a = answers(url, calls.filter(function (u) { return u === url; }).length);
    return Promise.resolve({ ok: a.status < 400, status: a.status, headers: { get: function () { return null; } }, json: function () { return Promise.resolve(JSON.parse(JSON.stringify(a.body))); } });
  } };
  var box = vm.createContext({ window: win, document: win.document, location: win.location, localStorage: win.localStorage, console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, Promise: Promise, JSON: JSON, Date: Date, URLSearchParams: URLSearchParams, URL: URL, encodeURIComponent: encodeURIComponent });
  vm.runInContext(read('edit-event-core.js'), box);
  return { C: win.RevampCore, calls: calls };
}
function count(calls, part) { return calls.filter(function (u) { return u.indexOf(part) !== -1; }).length; }

(async function () {
  var k = core(function (url) {
    if (/\/api\/event\/site\?/.test(url)) return { status: 200, body: { version: 4, snapshot: { a: 1 } } };
    return { status: 200, body: { items: [{ id: 's1', name: 'A' }] } };
  });
  var C = k.C;
  ok(typeof C.openingAsk === 'function' && typeof C.openingDone === 'function', 'the core offers openingAsk and openingDone');
  C.openingAsk('ev-1', ['speakers', 'sessions']);
  ok(k.calls.length === 3, 'openingAsk asks for the saved site and each list at once', k.calls);
  var a = await C.fetchSub('speakers', 'ev-1'), b = await C.fetchSub('speakers', 'ev-1'), site = await C.fetchSite('ev-1');
  ok(count(k.calls, '/api/event/speakers') === 1 && count(k.calls, '/api/event/site') === 1, 'while the site opens, fetchSub and fetchSite answer from what was asked for (no second request)', k.calls);
  ok(a.length === 1 && a[0].name === 'A' && site.version === 4, 'the answers are the server\'s own');
  a[0].name = 'changed'; a.push({});
  ok(b.length === 1 && b[0].name === 'A', 'each caller has its own copy (one changing its list does not change another\'s)');
  await C.fetchSub('partners', 'ev-1');
  ok(count(k.calls, '/api/event/partners') === 1, 'a list that was not asked for ahead is asked for as before');
  await C.fetchSub('speakers', 'ev-2');
  ok(count(k.calls, 'eventId=ev-2') === 1, 'another event\'s list is never answered from this one\'s');
  C.openingDone();
  await C.fetchSub('speakers', 'ev-1'); await C.fetchSite('ev-1');
  ok(count(k.calls, '/api/event/speakers?eventId=ev-1') === 2 && count(k.calls, '/api/event/site') === 2, 'once the opening is over every read asks the server afresh', k.calls);

  /* a read that failed ahead of time is asked for again; a site never saved is still "none" */
  var f = core(function (url, nth) {
    if (/\/api\/event\/site\?/.test(url)) return { status: 404, body: { error: 'No saved site.' } };
    return nth === 1 ? { status: 500, body: { error: 'x' } } : { status: 200, body: { items: [{ id: 'ok' }] } };
  });
  f.C.openingAsk('ev-1', ['speakers']);
  var again = await f.C.fetchSub('speakers', 'ev-1');
  ok(again.length === 1 && again[0].id === 'ok' && count(f.calls, '/api/event/speakers') === 2, 'a list that failed ahead of time is asked for again', f.calls);
  ok((await f.C.fetchSite('ev-1')) === null, 'a site that was never saved is still null, not a failure');

  /* ---------- the files: what each side does ---------- */
  var LOADER = read('templates/_shared/template-loader.js'), UI = read('editor-template-ui.js'), GEN = read('functions/lib/api-generate.js'), API = read('functions/lib/api.js');
  ok(/generated-template\?eventId=' \+ encodeURIComponent\(id\.slice\(4\)\) \+ '&sections=1'/.test(LOADER), 'the loader asks for an AI-designed site whole (?sections=1)');
  ok(/var came = content\[s\.id\][^\n]*\n\s*var sectionJob = came \? Promise\.resolve\(came\) : sectionPart\(json\('\/api\/generated-section/.test(LOADER), 'a section the answer does not carry is still asked for by itself');
  ok(/delete t\.sectionContent/.test(LOADER) && /prefetch: prefetch/.test(LOADER), 'the sections are not left on the template; the loader offers prefetch');
  ok(/var eventAsk = RevampCore\.fetchEvent\(eventId\);\s*warmOpening\(\);/.test(UI), 'the editor asks for everything as it asks for the event');
  ok(/RevampCore\.openingDone\) RevampCore\.openingDone\(\)/.test(UI), 'the editor ends the opening once the records are drawn');
  ok(/!fromCreate\(\)\) RevampTemplates\.prefetch\(known\)/.test(UI), 'a site arriving from Create Event is never asked for ahead (its run is new)');
  ok((GEN.match(/servedSection\(data, /g) || []).length === 3 && /if \(qs\.get\('sections'\) !== '1'\) return sendJson\(res, 200, template\);/.test(GEN), 'both answers serve a section through the one servedSection; without ?sections=1 the template is as before');
  var PUT = API.slice(API.indexOf('function handleSitePut'), API.indexOf('THE PUBLISH TRANSFORM'));
  ok(PUT.indexOf('var earlyRows = readRecordRows') < PUT.indexOf('acquireSiteLock(fb, eventId, token') && PUT.indexOf('var earlyPage') < PUT.indexOf('acquireSiteLock(fb, eventId, token'), 'a save reads the records, the page and the state while the lock is taken');
  ok(/var asRead = body\.force !== true && baseVersion === current;/.test(PUT) && /asRead \? earlyPage\.then\(null, pageNow\) : pageNow\(\)/.test(PUT), 'what was read ahead is used only by a save standing on the event\'s own version');
  ok(/tx\.set\(line, recordOpts\.plan\.change\)/.test(PUT) && /if \(line\) recordOpts\.changeId = line\.id;/.test(PUT), 'the save\'s history line is written with the version, and not written twice');
  ok(/if \(opts && opts\.changeId\) return \{ id: opts\.changeId \};/.test(API) && /opts && opts\.pagesKept \? Promise\.resolve\(\)/.test(API), 'recordSave writes only what the save has not written already');

  if (failures.length) { console.error(failures.length + ' of ' + checks + ' checks FAILED:\n\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('editor-speed: all ' + checks + ' checks passed');
})().catch(function (e) { console.error(e.stack || e); process.exit(1); });
