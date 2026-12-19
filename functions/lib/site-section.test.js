/* lib/site-section.js — one section of a saved site changed everywhere it is kept — against an in-memory bucket and
   database, through lib/api.js's own site lock, storage helpers and history (nothing of them is stood in for).
     - every place together: the saved page, the editor's saved state, the staged page, the version's page and state,
       the stored section (its run's document, or the event's generatedSections), the version, the history line and
       the activity line saying who and why; the live copy never touched
     - the version number: max(current, siteVersionFloor) + 1
     - a function is run on each place's own copy; a stylesheet left out stays as it is
     - a failure in the middle (a write, the stored sections, the commit) leaves the site as it was, lock let go
     - refused with nothing written: a deleted event, a site never saved, a section that is not there, no "why"
     - a dry run writes nothing; only the stored section out of line makes no version
     - the site check's repair goes through the same writer; the tool refuses an event that is not a test one
   node functions/lib/site-section.test.js */
'use strict';
var assert = require('assert');
var path = require('path');
var childProcess = require('child_process');
var S = require('./site-section');

/* ---------- an in-memory bucket and database ---------- */
function isDelete(v) { return !!v && typeof v === 'object' && v.constructor && /Delete/.test(v.constructor.name); }
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function makeFb(files, docs) {
  var store = {}, db = {}, t = { failSave: null, failBatch: false, failCommit: false, saves: [], n: 0 };
  Object.keys(files).forEach(function (k) { store[k] = Buffer.from(files[k]); });
  docs = clone(docs);
  function apply(p, changes) {
    var d = docs[p] || (docs[p] = {});
    Object.keys(changes).forEach(function (k) {
      var parts = k.split('.'), o = d;
      for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]] || (o[parts[i]] = {});
      if (isDelete(changes[k])) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = clone(changes[k]);
    });
  }
  function snapOf(ref) { var d = docs[ref.path]; return { id: ref.id, ref: ref, exists: !!d, data: function () { return clone(d); } }; }
  function docRef(p) {
    return {
      id: p.split('/').pop(), path: p,
      get: async function () { return snapOf(this); },
      set: async function (data, o) { if (o && o.merge) apply(p, data); else docs[p] = clone(data); },
      update: async function (changes) { if (!docs[p]) throw new Error('no document ' + p); apply(p, changes); },
      delete: async function () { delete docs[p]; },
      collection: function (c) { return colRef(p + '/' + c); }
    };
  }
  function colRef(p) {
    return {
      doc: function (id) { return docRef(p + '/' + (id || 'auto' + (++t.n))); },
      add: async function (data) { var r = docRef(p + '/auto' + (++t.n)); docs[r.path] = clone(data); return r; },
      get: async function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).sort().map(function (k) { return snapOf(docRef(k)); });
        return { docs: list, empty: !list.length };
      }
    };
  }
  db.collection = colRef;
  db.runTransaction = async function (fn) {
    var writes = [];
    var out = await fn({
      get: function (ref) { return ref.get(); },
      update: function (ref, ch) { writes.push(function () { apply(ref.path, ch); }); },
      set: function (ref, d) { writes.push(function () { docs[ref.path] = clone(d); }); }
    });
    /* the commit of a change (the one that writes `site`) can be made to fail, as a lease that ran out does */
    if (t.failCommit && writes.length && t.committing) { t.failCommit = false; throw new Error('the commit failed'); }
    writes.forEach(function (w) { w(); });
    return out;
  };
  db.batch = function () {
    var ops = [];
    return {
      set: function (ref, d, o) { ops.push(function () { if (o && o.merge) apply(ref.path, d); else docs[ref.path] = clone(d); }); },
      delete: function (ref) { ops.push(function () { delete docs[ref.path]; }); },
      commit: async function () { if (t.failBatch) { t.failBatch = false; throw new Error('the batch failed'); } ops.forEach(function (o) { o(); }); }
    };
  };
  var bucket = { file: function (name) {
    return {
      name: name,
      save: async function (buf) {
        t.saves.push(name);
        if (t.failSave && t.failSave.test(name)) { t.failSave = null; throw new Error('could not write ' + name); }
        store[name] = Buffer.from(buf);
      },
      download: async function () {
        if (!Object.prototype.hasOwnProperty.call(store, name)) throw Object.assign(new Error('No such object'), { code: 404 });
        return [store[name]];
      },
      delete: async function () { delete store[name]; },
      exists: async function () { return [Object.prototype.hasOwnProperty.call(store, name)]; }
    };
  } };
  t.fb = { db: db, bucket: bucket }; t.store = store; t.docs = docs;
  t.text = function (k) { return store[k] ? store[k].toString('utf8') : undefined; };
  t.image = function () { var o = {}; Object.keys(store).sort().forEach(function (k) { o[k] = store[k].toString('utf8'); }); return JSON.stringify([o, docs]); };
  t.under = function (p) { return Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0; }).map(function (k) { return docs[k]; }); };
  return t;
}

/* ---------- a saved AI-designed site ---------- */
var ID = 'qa-section', E = 'events/' + ID, RUN = 'srv-run1';
var HERO = '<section class="hero" data-rv-section="hero" data-rv-key="hero"><h1>Cyber Premier League</h1><p class="when">9:00 AM</p></section>';
var ABOUT = '<section class="about" data-rv-section="about" data-rv-key="about"><h2>About</h2></section>';
var HERO_CSS = '.hero{color:red}', ABOUT_CSS = '.about{color:blue}';
function sheet(id, css) { return '<style data-rv-style="' + id + '">' + css + '</style>'; }
var PAGE = '<!doctype html><html><head><title>t</title></head><body>' + sheet('hero', HERO_CSS) + HERO + sheet('about', ABOUT_CSS) + ABOUT + '</body></html>';
var SNAP = JSON.stringify({ templateId: 'gen-' + ID, nodes: [sheet('hero', HERO_CSS), HERO, sheet('about', ABOUT_CSS), ABOUT] });
var STORED_HERO = '<section class="hero"><h1>Cyber Premier League</h1><p class="when">9:00 AM</p></section>';
var NEW_HERO = '<section class="hero"><h1>Cyber Premier League</h1><p class="when">10:30 AM</p></section>';
var NEW_HERO_MARKED = '<section class="hero" data-rv-section="hero" data-rv-key="hero"><h1>Cyber Premier League</h1><p class="when">10:30 AM</p></section>';

function site(over) {
  var files = {}, docs = {};
  files[E + '/site/page.html'] = PAGE;
  files[E + '/site/snapshot.json'] = SNAP;
  files[E + '/staging/index.html'] = PAGE;
  files[E + '/site/versions/3/page.html'] = PAGE;
  files[E + '/published/index.html'] = '<live page>';
  docs[E] = Object.assign({ createdAt: '2026-12-01T00:00:00Z', name: 'Cyber Premier League', templateId: 'gen-' + ID, published: true, publishedVersion: 2,
    site: { version: 3, snapshotVersion: 3, stateVersion: 3, templateId: 'gen-' + ID, updatedAt: '2026-12-02T00:00:00Z', updatedBy: 'pm@example.com' },
    generatedSite: { runId: RUN, at: '2026-12-01T00:00:00Z', sections: [{ id: 'hero', kind: 'hero' }, { id: 'about', kind: 'about' }] } }, over || {});
  docs[E + '/generations/' + RUN] = { runId: RUN, status: 'done' };
  docs[E + '/generations/' + RUN + '/sections/hero'] = { id: 'hero', kind: 'hero', html: STORED_HERO, css: HERO_CSS, order: 0 };
  docs[E + '/generations/' + RUN + '/sections/about'] = { id: 'about', kind: 'about', html: '<section class="about"><h2>About</h2></section>', css: ABOUT_CSS, order: 1 };
  return makeFb(files, docs);
}
async function refused(job, code, label) {
  var err = null;
  try { await job; } catch (e) { err = e; }
  assert.ok(err, label + ': it was not refused');
  if (code) assert.strictEqual(err.body && err.body.code, code, label + ': ' + (err && err.message));
  return err;
}

async function everyPlaceTogether() {
  var t = site({ siteVersionFloor: 7 });
  var out = await S.changeSection(t.fb, ID, 'hero', { html: NEW_HERO, css: '.hero{color:green}' }, { who: 'tools/change-section.js', why: 'the banner’s time is 10:30' });
  /* the version number: after the floor, never the next after the current one */
  assert.strictEqual(out.version, 8);
  assert.strictEqual(out.was, 3);
  assert.strictEqual(out.unchanged, false);
  var page = t.text(E + '/site/page.html');
  assert.ok(page.indexOf(NEW_HERO_MARKED) !== -1, 'the page has the new banner, with its section marks kept');
  assert.ok(page.indexOf('9:00 AM') === -1 && page.indexOf(sheet('hero', '.hero{color:green}')) !== -1, 'the old words are gone, the stylesheet is the new one');
  assert.ok(page.indexOf(sheet('about', ABOUT_CSS) + ABOUT) !== -1, 'another section keeps its bytes');
  assert.strictEqual(t.text(E + '/staging/index.html'), page, 'the staged page is the saved page');
  assert.strictEqual(t.text(E + '/site/versions/8/page.html'), page, 'the version has its own page');
  var snap = JSON.parse(t.text(E + '/site/snapshot.json'));
  assert.deepStrictEqual(snap.nodes, [sheet('hero', '.hero{color:green}'), NEW_HERO_MARKED, sheet('about', ABOUT_CSS), ABOUT], 'the editor’s state');
  assert.strictEqual(t.text(E + '/site/versions/8/snapshot.json'), t.text(E + '/site/snapshot.json'), 'the version has its own state');
  var stored = t.docs[E + '/generations/' + RUN + '/sections/hero'];
  assert.strictEqual(stored.html, NEW_HERO);
  assert.strictEqual(stored.css, '.hero{color:green}');
  assert.strictEqual(t.docs[E + '/generations/' + RUN + '/sections/about'].css, ABOUT_CSS, 'the other stored section as it was');
  assert.strictEqual(t.text(E + '/published/index.html'), '<live page>', 'the live copy is never touched');
  assert.ok(!t.saves.some(function (n) { return /\/published\//.test(n); }), 'nothing is written under published/');
  var ev = t.docs[E];
  assert.strictEqual(ev.site.version, 8);
  assert.strictEqual(ev.site.snapshotVersion, 8);
  assert.strictEqual(ev.site.stateVersion, 8);
  assert.strictEqual(ev.site.updatedBy, 'tools/change-section.js');
  assert.strictEqual(ev.publishedVersion, 2, 'the published version is not changed');
  assert.ok(!('siteLock' in ev), 'the lock is let go');
  var lines = t.under(E + '/changes');
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].version, 8);
  assert.strictEqual(lines[0].by, 'tools/change-section.js');
  assert.ok(/the banner’s time is 10:30/.test(lines[0].note), 'the history line says why: ' + lines[0].note);
  var log = t.under(E + '/activity');
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0].action, 'site-saved');
  assert.strictEqual(log[0].by, 'tools/change-section.js');
  assert.ok(/version 8/.test(log[0].detail) && /the banner’s time is 10:30/.test(log[0].detail), 'the activity line says who and why: ' + log[0].detail);
  assert.ok(out.changeId, 'the history line’s id is answered');
  assert.deepStrictEqual(out.places.map(function (p) { return p.place + ':' + p.state; }), ['page:changed', 'state:changed', 'staged:changed', 'stored:changed']);

  /* without a floor: the next number */
  var u = site();
  assert.strictEqual((await S.changeSection(u.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' })).version, 4);
  assert.ok(u.text(E + '/site/page.html').indexOf(sheet('hero', HERO_CSS) + NEW_HERO_MARKED) !== -1, 'a stylesheet left out stays as it is');
  assert.strictEqual(u.docs[E + '/generations/' + RUN + '/sections/hero'].css, HERO_CSS);
  /* the same change again: nothing to do, no version, lock let go */
  var again = await S.changeSection(u.fb, ID, 'hero', NEW_HERO_MARKED.replace(' data-rv-section="hero" data-rv-key="hero"', ''), { who: 'x', why: 'y' });
  assert.strictEqual(again.unchanged, true);
  assert.strictEqual(u.docs[E].site.version, 4);
  assert.ok(!('siteLock' in u.docs[E]));
}

async function eachPlaceItsOwnCopy() {
  /* a site generated before 13 Nov 2026 keeps its sections on the event; the section sits inside a wrapper node */
  var t = site({ generatedSite: null, generatedSections: [{ id: 'hero', kind: 'hero', html: STORED_HERO, css: HERO_CSS }, { id: 'about', kind: 'about', html: '<section><h2>About</h2></section>', css: ABOUT_CSS }] });
  t.store[E + '/site/snapshot.json'] = Buffer.from(JSON.stringify({ nodes: ['<div class="wrap">' + sheet('hero', HERO_CSS) + HERO + ABOUT + '</div>'] }));
  var seen = [];
  var out = await S.changeSection(t.fb, ID, 'hero', function (markup, at) { seen.push(at.place); return markup.replace('9:00 AM', '10:30 AM'); }, { who: { email: 'pm@example.com' }, why: 'time' });
  assert.deepStrictEqual(seen, ['page', 'state', 'stored']);
  assert.strictEqual(out.version, 4);
  assert.ok(t.text(E + '/site/page.html').indexOf(NEW_HERO_MARKED) !== -1);
  assert.deepStrictEqual(JSON.parse(t.text(E + '/site/snapshot.json')).nodes, ['<div class="wrap">' + sheet('hero', HERO_CSS) + NEW_HERO_MARKED + ABOUT + '</div>']);
  assert.strictEqual(t.docs[E].generatedSections[0].html, NEW_HERO, 'the stored section keeps its own form (no section marks)');
  assert.strictEqual(t.docs[E].generatedSections[1].html, '<section><h2>About</h2></section>');
  assert.strictEqual(t.docs[E].site.updatedBy, 'pm@example.com');

  /* a site that is not AI-designed has no stored sections: the other places change */
  var n = site({ generatedSite: null, templateId: 'tech500', site: { version: 3, templateId: 'tech500' } });
  var plain = await S.changeSection(n.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' });
  assert.deepStrictEqual(plain.places.map(function (p) { return p.place + ':' + p.state; }), ['page:changed', 'state:changed', 'staged:changed', 'stored:none']);
  assert.strictEqual(n.docs[E].site.version, 4);
}

async function aFailureLeavesTheSiteAsItWas() {
  var cases = [
    ['the staged page', function (t) { t.failSave = /staging\/index\.html$/; }],
    ['the saved page', function (t) { t.failSave = /site\/page\.html$/; }],
    ['the version’s page', function (t) { t.failSave = /versions\/4\/page\.html$/; }],
    ['the editor’s state', function (t) { t.failSave = /site\/snapshot\.json$/; }],
    ['the stored sections', function (t) { t.failBatch = true; }],
    ['the commit', function (t) { t.failCommit = true; }]
  ];
  for (var i = 0; i < cases.length; i++) {
    var t = site(), before = t.image();
    cases[i][1](t);
    /* the commit is the transaction that follows the stored sections' batch */
    var commit = t.fb.db.batch;
    t.fb.db.batch = function () { var b = commit(); var c = b.commit; b.commit = async function () { await c(); t.committing = true; }; return b; };
    await refused(S.changeSection(t.fb, ID, 'hero', { html: NEW_HERO, css: '.hero{color:green}' }, { who: 'x', why: 'y' }), null, cases[i][0]);
    t.failCommit = false; t.committing = false;
    assert.strictEqual(t.image(), before, 'a failure writing ' + cases[i][0] + ' leaves every file and document as it was (and no lock)');
  }
  /* a page somebody else saved in the meantime is not put back over */
  var o = site();
  o.failSave = /staging\/index\.html$/;
  var save = o.fb.bucket.file;
  o.fb.bucket.file = function (name) {
    var f = save(name), s = f.save;
    if (/site\/page\.html$/.test(name)) f.save = async function (buf) { await s(buf); o.store[name] = Buffer.from('<another person’s save>'); };
    return f;
  };
  await refused(S.changeSection(o.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' }), null, 'a failed change');
  assert.strictEqual(o.text(E + '/site/page.html'), '<another person’s save>');
}

async function refusedWithNothingWritten() {
  var t = site({ deletedAt: '2026-12-10T00:00:00Z' }), before = t.image();
  await refused(S.changeSection(t.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' }), 'event-deleted', 'a deleted event');
  await refused(S.changeSection(t.fb, ID, 'hero', NEW_HERO, { dry: true }), 'event-deleted', 'a deleted event, dry');
  assert.strictEqual(t.image(), before);
  var u = site(); before = u.image();
  await refused(S.changeSection(u.fb, ID, 'nope', NEW_HERO, { who: 'x', why: 'y' }), 'section-missing', 'a section that is not there');
  await refused(S.changeSection(u.fb, ID, 'hero', NEW_HERO, { who: 'x' }), 'why-missing', 'no why');
  await refused(S.changeSection(u.fb, ID, 'hero', '   ', { who: 'x', why: 'y' }), 'bad-change', 'empty markup');
  await refused(S.changeSection(u.fb, 'qa-none', 'hero', NEW_HERO, { who: 'x', why: 'y' }), 'event-not-found', 'no such event');
  assert.strictEqual(u.image(), before, 'a refusal writes nothing and leaves no lock');
  var n = site({ site: null }); before = n.image();
  await refused(S.changeSection(n.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' }), 'site-not-saved', 'a site never saved');
  assert.strictEqual(n.image(), before);
  /* a section the page has and the editor's state has not: not changed in some places only */
  var h = site();
  h.store[E + '/site/snapshot.json'] = Buffer.from(JSON.stringify({ nodes: [ABOUT] }));
  before = h.image();
  await refused(S.changeSection(h.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' }), 'section-missing', 'a section missing from the editor’s state');
  h.store[E + '/site/snapshot.json'] = Buffer.from('{"other":1}');
  await refused(S.changeSection(h.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'y' }), 'state-unreadable', 'a state that cannot be read');
  /* a lock somebody else holds is waited for, never broken: not tried here (20 s); a dry run takes none */
  var d = site(); before = d.image();
  var dry = await S.changeSection(d.fb, ID, 'hero', NEW_HERO, { dry: true });
  assert.strictEqual(dry.dry, true);
  assert.strictEqual(dry.version, 3);
  assert.deepStrictEqual(dry.places.map(function (p) { return p.place + ':' + p.state; }), ['page:changed', 'state:changed', 'staged:changed', 'stored:changed']);
  assert.strictEqual(d.image(), before, 'a dry run writes nothing');
  assert.strictEqual(d.saves.length, 0);
}

async function onlyTheStoredSectionOutOfLine() {
  /* Cyber Premier League 2027: the page and the editor's state were put right, the stored banner still had the old time */
  var t = site();
  t.store[E + '/site/page.html'] = Buffer.from(PAGE.replace('9:00 AM', '10:30 AM'));
  t.store[E + '/staging/index.html'] = t.store[E + '/site/page.html'];
  t.store[E + '/site/snapshot.json'] = Buffer.from(SNAP.replace('9:00 AM', '10:30 AM'));
  var out = await S.changeSection(t.fb, ID, 'hero', NEW_HERO, { who: 'x', why: 'the stored banner had the old time' });
  assert.deepStrictEqual(out.places.map(function (p) { return p.place + ':' + p.state; }), ['page:same', 'state:same', 'staged:same', 'stored:changed']);
  assert.strictEqual(out.version, 3, 'no new version: nothing a reader or the editor sees changed');
  assert.strictEqual(t.docs[E].site.version, 3);
  assert.strictEqual(t.docs[E + '/generations/' + RUN + '/sections/hero'].html, NEW_HERO);
  assert.ok(!('siteLock' in t.docs[E]));
  assert.strictEqual(t.under(E + '/changes').length, 0);
  var log = t.under(E + '/activity');
  assert.strictEqual(log.length, 1);
  assert.strictEqual(log[0].action, 'repaired');
  assert.ok(/the stored banner had the old time/.test(log[0].detail));
}

async function theRepairAndTheTool() {
  var API = require('fs').readFileSync(path.join(__dirname, 'api.js'), 'utf8');
  var REPAIR = API.slice(API.indexOf('function handleSiteRepair'), API.indexOf('function replaceSiteSection'));
  assert.ok(/siteSection\.writeSite\(fb, eventId, token, data, \{ page: before, snapText: snapText, sections: storedSections \}/.test(REPAIR), 'the site check’s repair writes through the one writer');
  assert.ok(!/saveObject\(|restoreObject\(|commitSiteLock\(|recordSave\(/.test(REPAIR), 'and writes no place by hand');
  /* the line in the activity log: the command-line tool ends as soon as the change is written, so the writer asks the
     save's record to wait for that line (found 19 Dec 2026: the first real run left the history line and no activity) */
  var WRITER = require('fs').readFileSync(path.join(__dirname, 'site-section.js'), 'utf8');
  assert.ok(/pagesKept: true, awaitLog: true/.test(WRITER), 'the writer waits for its line in the activity log');
  var RECORD = API.slice(API.indexOf('function recordSave'), API.indexOf('function recordSave') + 4000);
  assert.ok(/var logged = logActivity\(/.test(RECORD) && /opts && opts\.awaitLog \? Promise\.resolve\(logged\)\.then\(/.test(RECORD), 'and the record waits when asked');
  /* the writer as the repair calls it: a whole new page, with other fields of the event */
  var t = site(), token = 'tok';
  var H = require('./api').siteSectionHelpers();
  var data = await H.acquireSiteLock(t.fb, ID, token, null);
  var page = PAGE.replace('About', 'About us'), snap = JSON.parse(SNAP.replace('About', 'About us'));
  var rec = await S.writeSite(t.fb, ID, token, data, { page: PAGE, snapText: SNAP, sections: null }, { page: page, snap: snap, sections: null, eventChanges: { 'designPlan.sections': [{ id: 'about' }] } },
    { who: { email: 'pm@example.com' }, note: 'Put right from the site check: 1 picture’s address' });
  assert.strictEqual(rec.version, 4);
  assert.strictEqual(t.text(E + '/staging/index.html'), page);
  assert.deepStrictEqual(t.docs[E].designPlan, { sections: [{ id: 'about' }] });
  assert.strictEqual(t.under(E + '/changes')[0].note, 'Put right from the site check: 1 picture’s address');
  assert.ok(!('siteLock' in t.docs[E]));

  var tool = path.join(__dirname, '..', '..', 'tools', 'change-section.js');
  var run = childProcess.spawnSync(process.execPath, [tool, '--event', 'cyber-premier-league-2027', '--section', 'hero', '--file', __filename], { encoding: 'utf8' });
  assert.strictEqual(run.status, 2, 'the tool refuses an event that is not a test one');
  assert.ok(/not a test event/.test(run.stderr) && /--owner-yes/.test(run.stderr), run.stderr);
  run = childProcess.spawnSync(process.execPath, [tool, '--event', 'qa-x', '--section', 'hero', '--file', __filename, '--write'], { encoding: 'utf8' });
  assert.ok(run.status === 2 && /--why/.test(run.stderr), 'writing needs a why: ' + run.stderr);
  run = childProcess.spawnSync(process.execPath, [tool, '--event', 'qa-x'], { encoding: 'utf8' });
  assert.ok(run.status === 2 && /^usage:/.test(run.stderr), 'the usage');
}

/* The marks only the editor's state keeps on a section (written by AI and not yet checked, its name): a change by
   the tool is not a person's check, so they stay, and the count of unchecked sections with them */
async function theStateKeepsItsMarks() {
  var marks = ' data-sec-name="Banner &amp; time" data-ai-generated="true"';
  var heroState = HERO.replace('><h1>', marks + '><h1>'), aboutState = ABOUT.replace('><h2>', ' data-ai-generated="true"><h2>');
  function marked(wrap) {
    var t = site({ site: { version: 3, snapshotVersion: 3, stateVersion: 3, templateId: 'gen-' + ID, aiUnchecked: 2 } });
    var nodes = wrap ? [sheet('hero', HERO_CSS), '<div class="rv-page">' + heroState + aboutState + '</div>', sheet('about', ABOUT_CSS)]
      : [sheet('hero', HERO_CSS), heroState, sheet('about', ABOUT_CSS), aboutState];
    t.fb.bucket.file(E + '/site/snapshot.json').save(JSON.stringify({ templateId: 'gen-' + ID, nodes: nodes }));
    return t;
  }
  /* the file is the section as the saved page holds it: the state is already as asked, nothing is written */
  var t = marked(false), before = t.text(E + '/site/snapshot.json');
  var out = await S.changeSection(t.fb, ID, 'hero', HERO, { who: 'tools/change-section.js', why: 'the section as it stands' });
  assert.deepStrictEqual(out.places.filter(function (p) { return p.place === 'page' || p.place === 'state'; }).map(function (p) { return p.place + ':' + p.state; }),
    ['page:same', 'state:same'], 'the page’s own section changes neither the page nor the state');
  assert.strictEqual(t.text(E + '/site/snapshot.json'), before, 'the state keeps its bytes');
  assert.strictEqual(t.docs[E].site.aiUnchecked, 2, 'nobody checked the section');
  assert.strictEqual(t.docs[E].site.version, 3, 'no version');

  /* new words, in markup without the marks: the state's section takes the words and keeps its marks and its name */
  for (var wrap = 0; wrap < 2; wrap++) {
    t = marked(wrap === 1);
    out = await S.changeSection(t.fb, ID, 'hero', NEW_HERO, { who: 'tools/change-section.js', why: 'the banner’s time is 10:30' });
    assert.strictEqual(out.version, 4);
    var snap = JSON.parse(t.text(E + '/site/snapshot.json')), text = snap.nodes.join('');
    var hero = S.sectionIn(text, 'hero').html;
    assert.ok(hero.indexOf('10:30 AM') !== -1 && hero.indexOf('9:00 AM') === -1, 'the state has the new words');
    assert.ok(/^<section [^>]*data-ai-generated="true"/.test(hero), 'still marked as written by AI, not yet checked: ' + hero);
    assert.ok(/^<section [^>]*data-sec-name="Banner &amp; time"/.test(hero), 'the section keeps its name: ' + hero);
    assert.ok(/^<section [^>]*data-rv-key="hero"/.test(hero) && hero.split('data-ai-generated').length === 2, 'each mark once: ' + hero);
    assert.ok(text.indexOf(aboutState) !== -1, 'the other section keeps its bytes');
    assert.strictEqual(t.docs[E].site.aiUnchecked, wrap ? 0 : 2, 'the count of unchecked sections is not lowered by the tool');
    assert.ok(t.text(E + '/site/page.html').indexOf('data-ai-generated') === -1 && t.text(E + '/site/page.html').indexOf('data-sec-name') === -1, 'the page never gets the editor’s marks');
  }
  /* a mark the new markup gives itself is left as given */
  t = marked(false);
  await S.changeSection(t.fb, ID, 'hero', NEW_HERO.replace('<section ', '<section data-sec-name="Top" '), { who: 'tools/change-section.js', why: 'renamed' });
  hero = S.sectionIn(JSON.parse(t.text(E + '/site/snapshot.json')).nodes.join(''), 'hero').html;
  assert.ok(/data-sec-name="Top"/.test(hero) && hero.split('data-sec-name').length === 2 && /data-ai-generated="true"/.test(hero), hero);
}

(async function () {
  var quiet = console.error;
  console.error = function () {};          // the failures made on purpose are logged by the code under test
  try {
    await everyPlaceTogether();
    await eachPlaceItsOwnCopy();
    await aFailureLeavesTheSiteAsItWas();
    await refusedWithNothingWritten();
    await onlyTheStoredSectionOutOfLine();
    await theRepairAndTheTool();
    await theStateKeepsItsMarks();
  } finally { console.error = quiet; }
  console.log('site-section: all checks passed');
})().catch(function (e) { console.error(e.stack || e); process.exit(1); });
