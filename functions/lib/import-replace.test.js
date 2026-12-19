/* lib/import-replace.js — an event's imported design replaced by a new import, and put back — against an in-memory
   bucket and event document; and the console's routes (lib/api-import.js) refusing what is not theirs to do.
     - keep, then replace: every site file but the earlier versions, the staged page and the site record kept; the
       event on the new import with no saved site; the editor previews gone; the staged page the new import's; the
       version numbers go on from the highest the site had
     - put back: the kept page, state and staged page back, the record back; what the event had kept first
     - copies are checked before anything is removed: a copy that is not there stops it with nothing removed
     - refused: a design that is not an import; an event not made from one; one with no address to import from
   node functions/lib/import-replace.test.js */
'use strict';
var assert = require('assert');

var DEL = { deleteField: true };
function makeFb(files, events) {
  var store = {};
  Object.keys(files).forEach(function (k) { store[k] = Buffer.from(files[k]); });
  var failCopyOf = null, activity = [];
  function file(name) {
    return {
      name: name,
      copy: async function (dest) { if (failCopyOf && name === failCopyOf) return; store[dest.name] = Buffer.from(store[name]); },
      exists: async function () { return [Object.prototype.hasOwnProperty.call(store, name)]; },
      delete: async function () { delete store[name]; },
      save: async function (buf) { store[name] = Buffer.from(buf); },
      download: async function () {
        if (!Object.prototype.hasOwnProperty.call(store, name)) throw Object.assign(new Error('No such object'), { code: 404 });
        return [store[name]];
      }
    };
  }
  var bucket = {
    file: file,
    getFiles: async function (o) { return [Object.keys(store).filter(function (k) { return k.indexOf(o.prefix) === 0; }).sort().map(file)]; }
  };
  var db = {
    collection: function (c) {
      return { doc: function (id) {
        return {
          get: async function () {
            var d = c === 'events' ? events[id] : (db.records && db.records[id]);
            return { exists: !!d, data: function () { return d ? JSON.parse(JSON.stringify(d)) : undefined; } };
          },
          update: async function (changes) {
            Object.keys(changes).forEach(function (k) { if (changes[k] === DEL) delete events[id][k]; else events[id][k] = changes[k]; });
          },
          collection: function () { return { add: async function (e) { activity.push(e); } }; }
        };
      } };
    }
  };
  return { fb: { bucket: bucket, db: db }, store: store, events: events, activity: activity, failCopy: function (n) { failCopyOf = n; } };
}
function text(store, k) { return store[k] ? store[k].toString('utf8') : undefined; }

var R = require('./import-replace');
var ID = 'qa-reimport';

async function keepThenReplace() {
  var ev = { createdAt: '2026-12-01T00:00:00Z', templateId: 'imported-imp-old', published: true, publishedVersion: 2,
    site: { version: 3, templateId: 'imported-imp-old', updatedAt: '2026-12-02T00:00:00Z' } };
  var t = makeFb({
    'events/qa-reimport/site/page.html': '<old page>',
    'events/qa-reimport/site/snapshot.json': '{"old":1}',
    'events/qa-reimport/site/drafts/uid1.html': '<old preview>',
    'events/qa-reimport/site/versions/2/page.html': '<v2>',
    'events/qa-reimport/staging/index.html': '<old staged>',
    'events/qa-reimport/published/index.html': '<live>'
  }, { 'qa-reimport': JSON.parse(JSON.stringify(ev)) });
  var out = await R.useImport(t.fb, ID, ev, 'imported-imp-new', { page: '<new import page>', who: 'test', fieldDelete: function () { return DEL; } });
  assert.strictEqual(out.templateId, 'imported-imp-new');
  assert.strictEqual(out.was, 'imported-imp-old');
  assert.ok(R.isStamp(out.kept), 'a stamp: ' + out.kept);
  var k = R.keptPrefix(ID, out.kept);
  assert.strictEqual(text(t.store, k + 'page.html'), '<old page>');
  assert.strictEqual(text(t.store, k + 'snapshot.json'), '{"old":1}');
  assert.strictEqual(text(t.store, k + 'drafts/uid1.html'), '<old preview>');
  assert.strictEqual(text(t.store, k + 'event-staging.html'), '<old staged>');
  var rec = JSON.parse(text(t.store, k + 'event-site.json'));
  assert.strictEqual(rec.site.version, 3);
  assert.strictEqual(rec.templateId, 'imported-imp-old');
  assert.strictEqual(rec.staging, true);
  assert.deepStrictEqual(rec.files.sort(), ['drafts/uid1.html', 'page.html', 'snapshot.json']);
  /* the site taken off; earlier versions and the live site left where they are */
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/page.html'), undefined);
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/snapshot.json'), undefined);
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/drafts/uid1.html'), undefined, 'the editor previews are removed, so ?draft=1 shows the new import');
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/versions/2/page.html'), '<v2>');
  assert.strictEqual(text(t.store, 'events/qa-reimport/published/index.html'), '<live>');
  assert.strictEqual(text(t.store, 'events/qa-reimport/staging/index.html'), '<new import page>');
  var now = t.events[ID];
  assert.strictEqual(now.templateId, 'imported-imp-new');
  assert.ok(!('site' in now), 'no saved site: the editor builds the page from the new import');
  assert.strictEqual(now.siteVersionFloor, 3);
  assert.strictEqual(t.activity.length, 1);
  assert.strictEqual(t.activity[0].action, 'site-designed');
  return { t: t, stamp: out.kept };
}

async function restore(prev) {
  var t = prev.t;
  var listed = await R.listKept(t.fb, ID);
  assert.strictEqual(listed.length, 1);
  assert.strictEqual(listed[0].stamp, prev.stamp);
  assert.strictEqual(listed[0].version, 3);
  /* the new import saved once in the editor before the owner puts the old page back */
  t.store['events/qa-reimport/site/page.html'] = Buffer.from('<new saved>');
  t.events[ID].site = { version: 4, templateId: 'imported-imp-new' };
  var ev = JSON.parse(JSON.stringify(t.events[ID]));
  await new Promise(function (r) { setTimeout(r, 5); });   // a stamp of its own
  var out = await R.restoreSite(t.fb, ID, ev, prev.stamp, { who: 'test', fieldDelete: function () { return DEL; } });
  assert.strictEqual(out.templateId, 'imported-imp-old');
  assert.strictEqual(out.version, 3);
  assert.notStrictEqual(out.kept, prev.stamp);
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/page.html'), '<old page>');
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/snapshot.json'), '{"old":1}');
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/drafts/uid1.html'), undefined, 'editor previews are not put back');
  assert.strictEqual(text(t.store, 'events/qa-reimport/staging/index.html'), '<old staged>');
  assert.strictEqual(t.events[ID].templateId, 'imported-imp-old');
  assert.strictEqual(t.events[ID].site.version, 3);
  assert.strictEqual(t.events[ID].siteVersionFloor, 4, 'the next save is version 5, never a number used before');
  /* what the event had is kept first */
  var k = R.keptPrefix(ID, out.kept);
  assert.strictEqual(text(t.store, k + 'page.html'), '<new saved>');
  assert.strictEqual(text(t.store, k + 'event-staging.html'), '<new import page>');
  assert.strictEqual(JSON.parse(text(t.store, k + 'event-site.json')).templateId, 'imported-imp-new');
  var both = await R.listKept(t.fb, ID);
  assert.deepStrictEqual(both.map(function (x) { return x.stamp; }), [out.kept, prev.stamp], 'newest first');
}

async function copiesCheckedFirst() {
  var ev = { createdAt: '2026-12-01T00:00:00Z', templateId: 'imported-imp-old', site: { version: 1 } };
  var t = makeFb({ 'events/qa-reimport/site/page.html': '<old page>', 'events/qa-reimport/site/snapshot.json': '{}' }, { 'qa-reimport': JSON.parse(JSON.stringify(ev)) });
  t.failCopy('events/qa-reimport/site/snapshot.json');
  await assert.rejects(R.useImport(t.fb, ID, ev, 'imported-imp-new', { fieldDelete: function () { return DEL; } }), /is not there: nothing was removed/);
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/page.html'), '<old page>');
  assert.strictEqual(text(t.store, 'events/qa-reimport/site/snapshot.json'), '{}');
  assert.strictEqual(t.events[ID].templateId, 'imported-imp-old', 'the event is not changed');
  assert.strictEqual(t.events[ID].site.version, 1);
}

/* the new import's page could not be built: the staged page of the design from before is not left for the preview */
async function noPageNoOldPreview() {
  var ev = { createdAt: '2026-12-01T00:00:00Z', templateId: 'imported-imp-old', site: { version: 1 } };
  var t = makeFb({ 'events/qa-reimport/site/page.html': '<old page>', 'events/qa-reimport/staging/index.html': '<old staged>' }, { 'qa-reimport': JSON.parse(JSON.stringify(ev)) });
  var out = await R.useImport(t.fb, ID, ev, 'imported-imp-new', { who: 'test', fieldDelete: function () { return DEL; } });
  assert.strictEqual(text(t.store, 'events/qa-reimport/staging/index.html'), undefined, 'the old design is not what the preview falls back on');
  assert.strictEqual(text(t.store, R.keptPrefix(ID, out.kept) + 'event-staging.html'), '<old staged>', 'and its copy is kept');
  var back = await R.restoreSite(t.fb, ID, JSON.parse(JSON.stringify(t.events[ID])), out.kept, { who: 'test', fieldDelete: function () { return DEL; } });
  assert.strictEqual(back.templateId, 'imported-imp-old');
  assert.strictEqual(text(t.store, 'events/qa-reimport/staging/index.html'), '<old staged>', 'put back with the site');
}

async function refusals() {
  var t = makeFb({}, { 'qa-reimport': { createdAt: 'x', templateId: 'imported-imp-old' } });
  await assert.rejects(R.useImport(t.fb, ID, t.events[ID], 'gen-abc', {}), /not an imported design/);
  await assert.rejects(R.restoreSite(t.fb, ID, t.events[ID], '2026-12-18T10-00-00-000Z', {}), function (e) { return e.code === 'nothing-kept'; });

  /* the console's route: an event not made from an import, and one with no address to import from */
  var http = require('./http');
  http.requireAdmin = function (req, res, cb) { cb(T2.fb, { email: 'qa@example.com', uid: 'qa' }); };
  var T2 = makeFb({}, {
    'qa-made-by-ai': { createdAt: 'x', templateId: 'gen-abc' },
    'qa-no-link': { createdAt: 'x', templateId: 'imported-imp-nolink' }
  });
  T2.fb.db.records = { 'imp-nolink': { importStatus: 'done' } };
  var api = require('./api-import');
  api.wire({ BODY_LIMITS: { small: 65536 }, TOKEN_KIT: {}, extractStylesheetLinks: function () { return []; }, has: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); },
    scrapeLovableUrl: function () { throw new Error('no capture in this test'); }, sendFailure: function (res, what, err) { res.writeHead(500); res.end(JSON.stringify({ error: String(err && err.message) })); },
    stripAllScriptTags: function (h) { return h; },
    siteLock: { acquire: async function () { throw new Error('not reached'); }, commit: async function () {}, release: async function () {} } });
  function call(handler, body) {
    return new Promise(function (resolve) {
      var res = { headersSent: false, status: 0, writeHead: function (s) { this.status = s; }, end: function (b) { resolve({ status: this.status, body: JSON.parse(b || '{}') }); } };
      handler({ method: 'POST', url: '/api/import-lovable/reimport', headers: {}, rawBody: Buffer.from(JSON.stringify(body)) }, res);
    });
  }
  var a = await call(api.handleReimport, { eventId: 'qa-made-by-ai' });
  assert.strictEqual(a.status, 400); assert.strictEqual(a.body.code, 'not-imported');
  var b = await call(api.handleReimport, { eventId: 'qa-no-link' });
  assert.strictEqual(b.status, 400); assert.strictEqual(b.body.code, 'no-link');
  var c = await call(api.handleReimport, { eventId: 'qa-missing' });
  assert.strictEqual(c.status, 404);
  var d = await call(api.handlePutBack, { eventId: 'qa-no-link', stamp: '2026-12-18T10-00-00-000Z' });
  assert.strictEqual(d.status, 404); assert.strictEqual(d.body.code, 'nothing-kept');
}

(async function () {
  var steps = [['keep, then replace', keepThenReplace], ['put back', null], ['copies checked before anything is removed', copiesCheckedFirst], ['no new page: the old design is not left for the preview', async function () { await noPageNoOldPreview(); }], ['refused', refusals]];
  var prev = null, n = 0;
  for (var i = 0; i < steps.length; i++) {
    var name = steps[i][0];
    try {
      if (name === 'put back') await restore(prev);
      else { var got = await steps[i][1](); if (got) prev = got; }
      n++;
      console.log('  ok  ' + name);
    } catch (e) {
      console.error('  FAIL ' + name + ' — ' + (e && e.stack || e));
      process.exit(1);
    }
  }
  console.log('import-replace: ' + n + ' groups passed');
})();
