/* An event's imported design replaced by a new import, and put back — the one implementation behind the event
   console's "Import the design again" and "Put back the page from before" (POST /api/import-lovable/reimport and
   /api/import-lovable/put-back, lib/api-import.js) and the operator's tools/reimport-lovable.js.

   WHY (18 Dec 2026): the copier was improved, and getting CIO Annual Conclave 2027 onto the improved import took a
   developer running the tool with a one-off override, then the owner opening the editor and pressing Save and
   Preview. The owner now does it from the console in one click; nothing of the page as it was is lost.

   What is kept, and where: events/<id>/site-replaced/<stamp>/
     <file>              each file of the event's site (events/<id>/site/: the saved page, the editor's state, each
                         person's editor preview under drafts/), copied as it was — except the earlier versions
                         (site/versions/…), which stay where they are and are never removed here (Earlier versions
                         and putting a version back live go on working)
     event-staging.html  the staged page (events/<id>/staging/index.html), when there was one
     event-site.json     { site, templateId, keptAt, files, staging, by }: the event's site record and template
   Every copy is checked before anything is removed.

   What a replace does (useImport): keeps the above; points the event at the new import and takes its saved site off
   (the editor then builds the page from the new import — its copy in the browser is kept per template, and a new
   import has a new id, so it is never mistaken for the old one); writes the new import's page as the staged page and
   removes every editor preview, so /preview/<id>?draft=1 shows the new import at once; and notes the version number
   reached (siteVersionFloor), so the next save never reuses a number an earlier version — or the live site — had.
   The live site (events/<id>/published/) is not touched: it changes when the site is published again.
   restoreSite puts a kept copy back the same way, keeping what the event has now first.

   fb: { db, bucket } (firebase-admin, or a stand-in in import-replace.test.js). opts.commit(changes): how the event
   document is changed (the route's site lock commits it, lib/api.js commitSiteLock); the event's own update when
   not given. Loading this file reads nothing and needs no environment. */
'use strict';
const { logActivity } = require('./activity');

const KEPT_DIR = 'site-replaced/';
const STAMP_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]{8,16}Z$/;
/* left where they are: the earlier versions of the saved site */
const IN_PLACE = /^versions\//;

function sitePrefix(id) { return 'events/' + id + '/site/'; }
function keptPrefix(id, stamp) { return 'events/' + id + '/' + KEPT_DIR + stamp + '/'; }
function stagingPath(id) { return 'events/' + id + '/staging/index.html'; }
function stampNow() { return new Date().toISOString().replace(/[:.]/g, '-'); }
function isStamp(s) { return typeof s === 'string' && STAMP_RE.test(s); }
function isImported(templateId) { return /^imported-[a-z0-9][a-z0-9-]{0,59}$/.test(String(templateId || '')); }
function siteVersion(ev) { return (ev && ev.site && +ev.site.version) || 0; }
/* the highest version number this event has had: its saved site's, the live one's, a floor already noted */
function versionFloor(ev) {
  ev = ev || {};
  return Math.max(+ev.siteVersionFloor || 0, siteVersion(ev), +ev.publishedVersion || 0);
}
function fieldDelete(opts) {
  if (opts && opts.fieldDelete) return opts.fieldDelete();
  return require('firebase-admin').firestore.FieldValue.delete();
}
function commitOf(fb, id, opts) {
  if (opts && typeof opts.commit === 'function') return opts.commit;
  return function (changes) { return fb.db.collection('events').doc(id).update(changes); };
}
function saveText(fb, objectPath, text, type) {
  return fb.bucket.file(objectPath).save(Buffer.from(String(text), 'utf8'), { resumable: false, metadata: { contentType: type, cacheControl: 'private, no-store' } });
}
async function exists(fb, objectPath) { const [there] = await fb.bucket.file(objectPath).exists(); return !!there; }

/* Copies every file of the event's site (but its earlier versions) and its staged page under site-replaced/<stamp>/,
   with the site record; checks each copy is there before it answers. -> { stamp, names (the site files copied, full
   paths), staging (whether a staged page was kept) } */
async function keepSite(fb, id, ev, opts) {
  const stamp = (opts && opts.stamp) || stampNow(), from = sitePrefix(id), to = keptPrefix(id, stamp);
  const [listed] = await fb.bucket.getFiles({ prefix: from });
  const files = listed.filter(function (f) { return !IN_PLACE.test(f.name.slice(from.length)); });
  for (const f of files) await f.copy(fb.bucket.file(to + f.name.slice(from.length)));
  const staging = await exists(fb, stagingPath(id));
  if (staging) await fb.bucket.file(stagingPath(id)).copy(fb.bucket.file(to + 'event-staging.html'));
  const record = { site: (ev && ev.site) || null, templateId: (ev && ev.templateId) || null, keptAt: new Date().toISOString(),
    files: files.map(function (f) { return f.name.slice(from.length); }), staging: staging, by: (opts && opts.who) || null };
  await saveText(fb, to + 'event-site.json', JSON.stringify(record, null, 1), 'application/json');
  const copies = files.map(function (f) { return to + f.name.slice(from.length); }).concat(staging ? [to + 'event-staging.html'] : [], [to + 'event-site.json']);
  for (const c of copies) {
    if (!(await exists(fb, c))) throw new Error('the copy ' + c + ' is not there: nothing was removed (kept so far under ' + to + ')');
  }
  return { stamp: stamp, names: files.map(function (f) { return f.name; }), staging: staging };
}
async function dropFiles(fb, names) { for (const n of names) await fb.bucket.file(n).delete({ ignoreNotFound: true }); }

/* The event on the import templateId. opts: { who (the activity log's "by": a sign-in or the tool's name), page (the
   new import's page as the editor builds it, written as the staged page; null takes the staged page of the design from
   before away, its copy kept, so no preview shows the old design as the new one),
   commit, fieldDelete, words (the activity line) }. -> { templateId, was, kept: stamp | null } */
async function useImport(fb, id, ev, templateId, opts) {
  opts = opts || {};
  if (!isImported(templateId)) throw new Error('"' + templateId + '" is not an imported design');
  const was = String((ev && ev.templateId) || '');
  const kept = await keepSite(fb, id, ev, opts);
  const changes = { templateId: templateId, updatedAt: new Date().toISOString() };
  if (ev && ev.site) changes.site = fieldDelete(opts);
  const floor = versionFloor(ev);
  if (floor) changes.siteVersionFloor = floor;
  await commitOf(fb, id, opts)(changes);
  if (opts.page) await saveText(fb, stagingPath(id), opts.page, 'text/html; charset=utf-8');
  /* no page of the new import to show (it could not be built): the staged page still shows the design from before,
     and /preview/<id>?draft=1 falls back on it, so the person is shown the old design as if it were the new one
     (CIO Annual Conclave 2027, 18 Dec 2026). Its copy is kept above; the preview then says there is nothing to
     preview until the site is saved, which is true. */
  else if (kept.staging) await dropFiles(fb, [stagingPath(id)]);
  await dropFiles(fb, kept.names);
  await logActivity(fb, id, opts.who || 'ETB2B EventSphere', 'site-designed', opts.words || 'The design was imported again (the page from before is kept)', { area: 'design' });
  return { templateId: templateId, was: was, kept: kept.stamp };
}

/* What was kept under site-replaced/<stamp>/ -> event-site.json's record, or null */
async function readKept(fb, id, stamp) {
  if (!isStamp(stamp)) return null;
  const [buf] = await fb.bucket.file(keptPrefix(id, stamp) + 'event-site.json').download().catch(function () { return [null]; });
  if (!buf) return null;
  try { return JSON.parse(buf.toString('utf8')); } catch (e) { return null; }
}
/* The copies kept for the event, newest first -> [{ stamp, keptAt, version, templateId }] (at most `max`, 5) */
async function listKept(fb, id, max) {
  const base = 'events/' + id + '/' + KEPT_DIR;
  const [files] = await fb.bucket.getFiles({ prefix: base });
  const stamps = files.map(function (f) {
    const rest = f.name.slice(base.length), m = /^([^/]+)\/event-site\.json$/.exec(rest);
    return m && isStamp(m[1]) ? m[1] : null;
  }).filter(Boolean).sort().reverse().slice(0, max || 5);
  const out = [];
  for (const stamp of stamps) {
    const rec = await readKept(fb, id, stamp);
    if (rec && isImported(rec.templateId)) out.push({ stamp: stamp, keptAt: rec.keptAt || null, version: siteVersion(rec), templateId: rec.templateId });
  }
  return out;
}

/* Puts the copy kept under <stamp> back; what the event has now is kept the same way first, so nothing is lost
   either way. opts as useImport's. -> { templateId, version, kept: the stamp of what the event had, restored } */
async function restoreSite(fb, id, ev, stamp, opts) {
  opts = opts || {};
  const kept = await readKept(fb, id, stamp);
  if (!kept) throw Object.assign(new Error('nothing kept under ' + keptPrefix(id, stamp)), { code: 'nothing-kept' });
  if (!isImported(kept.templateId)) throw Object.assign(new Error(keptPrefix(id, stamp) + 'event-site.json names no imported design'), { code: 'nothing-kept' });
  const from = keptPrefix(id, stamp);
  const now = await keepSite(fb, id, ev, Object.assign({}, opts, { stamp: null }));
  await dropFiles(fb, now.names);
  /* the editor previews are not put back: each person's next Preview makes theirs, and ?draft=1 shows the page put back */
  const names = Array.isArray(kept.files) ? kept.files.filter(function (n) { return typeof n === 'string' && n && n.indexOf('..') === -1 && !/^drafts\//.test(n); }) : [];
  for (const n of names) await fb.bucket.file(from + n).copy(fb.bucket.file(sitePrefix(id) + n));
  /* the staged page as it was; a copy kept before the staged page was kept too: the page put back stands for it */
  if (kept.staging) await fb.bucket.file(from + 'event-staging.html').copy(fb.bucket.file(stagingPath(id)));
  else if (names.indexOf('page.html') !== -1) await fb.bucket.file(from + 'page.html').copy(fb.bucket.file(stagingPath(id)));
  const changes = { templateId: kept.templateId, updatedAt: new Date().toISOString(), site: kept.site || fieldDelete(opts) };
  const floor = versionFloor(ev);
  if (floor) changes.siteVersionFloor = floor;
  await commitOf(fb, id, opts)(changes);
  await logActivity(fb, id, opts.who || 'ETB2B EventSphere', 'site-designed', opts.words ||
    ('The page from before the design was imported again was put back' + (siteVersion(kept) ? ' (version ' + siteVersion(kept) + ')' : '')), { area: 'design' });
  return { templateId: kept.templateId, version: siteVersion(kept), kept: now.stamp, restored: stamp };
}

module.exports = { keepSite, dropFiles, useImport, restoreSite, readKept, listKept, versionFloor, isImported, isStamp,
  sitePrefix, keptPrefix, stagingPath, IN_PLACE };
