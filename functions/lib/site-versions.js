/* The site editor's "Earlier versions" (the owner, 5 Dec 2026): every Save already keeps a numbered version of the page
   with who saved it, when, and what changed (lib/api.js recordSave: events/<id>/changes, site/versions/<n>/page.html).
   These two routes let a person browse them from the editor and bring one back as a working copy, without asking an
   approver or digging in the console.

     GET /api/event/site/versions?eventId=&before=&limit=
         -> { eventId, current, live, versions: [row], older, next }
            newest first, at most `limit` (30 unless a smaller one is asked for; never more than 30 at a time);
            `older` is true when there are more, and `next` is the `before` that reads them ("Show older").
            row: { version, at, by, automatic, content, first, summary, sections, live, canBringBack, why }
              automatic     the editor's own load-time updates, in nobody's name (kind 'automatic')
              content       made by a change in Content alone (kind 'content')
              first         the first saved version
              sections      the sections the changes are in, by name, at most SECTIONS_MAX
              live          the version visitors see now
              canBringBack  its editor state is kept and fits the site as it is now
              why           '' | 'not-kept' (saved before states were kept) | 'designed-again' (the site was designed
                            again since) | 'other-design' (made on another template)
            A site never saved answers 200 with no versions.
     GET /api/event/site/version?eventId=&version=
         -> { eventId, version, stateVersion, current, templateId, at, by, snapshot }
            the editor's state of that version (canvas.snapshot()), for the editor to open as UNSAVED work. Nothing is
            written: the person saves it as a new version with PUT /api/event/site, so the history only grows.
            404 version-not-found, 409 version-not-kept (with the reason in words).

   Both are reads: anyone signed in who may see the event (lib/http.js: the access list, the event's portal), as GET
   /api/event/site. Bringing a version back needs no route of its own, and keeping it is the ordinary Save, which a
   Viewer and someone without the Site editor are refused as before. The versions are read from the event's own
   document and folder only, by the id the caller was checked for.

     wire(helpers)  lib/api.js hands over its helpers on each call (siteVersionHelpers) */
'use strict';

var H = null;
function wire(helpers) { H = helpers; }

var PAGE_MAX = 30;
var SECTIONS_MAX = 6;

function wholeNumber(text) {
  var s = String(text == null ? '' : text).trim();
  return /^[1-9]\d{0,8}$/.test(s) ? parseInt(s, 10) : 0;
}

/* Whether a version can be brought back into the editor, and with which kept state.
   change: its record (events/<id>/changes) or null; data: the event; version: its number
   -> { ok, stateVersion (0: the state saved beside the site as it is now), why } */
function stateOf(change, data, version) {
  var current = H.siteVersionOf(data), site = (data && data.site) || {};
  var sv = change && +change.stateVersion > 0 ? +change.stateVersion : 0;
  /* the newest version opens with the state the editor itself opens (site/snapshot.json), whenever it was saved */
  var asNow = !sv && version === current && (site.snapshotVersion == null ? current : +site.snapshotVersion) > 0;
  if (!sv && !asNow) return { ok: false, stateVersion: 0, why: 'not-kept' };
  var tplNow = String(site.templateId || (data && data.templateId) || ''), tplThen = change ? String(change.templateId || '') : '';
  if (tplThen && tplNow && tplThen !== tplNow) return { ok: false, stateVersion: sv, why: 'other-design' };
  /* an AI-designed site made again keeps its address and template id, but its sections and their CSS are new: a state
     from before would open without its look */
  var designed = H.isoOf(data && data.generatedAt) || '', at = change ? String(change.at || '') : '';
  if (designed && at && at < designed) return { ok: false, stateVersion: sv, why: 'designed-again' };
  return { ok: true, stateVersion: sv, why: '' };
}
var WHY_WORDS = {
  'not-kept': 'This version was saved before versions could be brought back. You can still look at it.',
  'designed-again': 'The site was designed again after this version, so it cannot be brought back. You can still look at it.',
  'other-design': 'This version was made on another design, so it cannot be brought back. You can still look at it.'
};

function rowOf(change, data) {
  var version = +change.version, kind = String(change.kind || '');
  var live = data.published === true ? (+data.publishedVersion || 0) : 0;
  var names = [];
  try { names = H.places(Array.isArray(change.items) ? change.items : []); } catch (e) { names = []; }
  var state = stateOf(change, data, version);
  return {
    version: version, at: String(change.at || ''), by: String(change.by || ''),
    automatic: kind === 'automatic', content: kind === 'content',
    first: String(change.summary || '') === 'first saved version',
    summary: String(change.summary || '').slice(0, 300),
    sections: names.slice(0, SECTIONS_MAX), moreSections: Math.max(0, names.length - SECTIONS_MAX),
    live: !!live && live === version, canBringBack: state.ok, why: state.why
  };
}

function handleList(req, res) {
  H.withAdmin(req, res, function (fb) {
    var qs = H.queryOf(req), eventId = H.eventIdOr400(res, qs.get('eventId'));
    if (!eventId) return;
    var before = 0, limit = PAGE_MAX;
    if (qs.get('before') != null && qs.get('before') !== '') {
      before = wholeNumber(qs.get('before'));
      if (!before) return H.sendJson(res, 400, { error: '"before" must be a version number.' });
    }
    if (qs.get('limit') != null && qs.get('limit') !== '') {
      limit = wholeNumber(qs.get('limit'));
      if (!limit) return H.sendJson(res, 400, { error: '"limit" must be a number from 1 to ' + PAGE_MAX + '.' });
      limit = Math.min(limit, PAGE_MAX);
    }
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var current = H.siteVersionOf(data), live = data.published === true ? (+data.publishedVersion || 0) : 0;
      if (!current) return H.sendJson(res, 200, { eventId: eventId, current: 0, live: live, versions: [], older: false, next: null });
      var q = H.eventDocRef(fb, eventId).collection('changes');
      if (before) q = q.where('version', '<', before);
      /* one more than asked for says whether there are older ones; a few more again cover a version recorded twice */
      return q.orderBy('version', 'desc').limit(limit + 4).get().then(function (snap) {
        var seen = {}, rows = [];
        snap.docs.forEach(function (d) {
          var c = d.data() || {}, v = +c.version;
          if (!(v > 0) || Math.floor(v) !== v || v > current || seen[v]) return;
          seen[v] = true;
          rows.push(rowOf(c, data));
        });
        var older = rows.length > limit || snap.docs.length >= limit + 4;
        rows = rows.slice(0, limit);
        H.sendJson(res, 200, {
          eventId: eventId, current: current, live: live, versions: rows,
          older: older && rows.length > 0, next: older && rows.length ? rows[rows.length - 1].version : null
        });
      });
    }).catch(function (err) { H.sendFailure(res, 'site versions', err, 'The earlier versions could not be loaded. Please try again.'); });
  });
}

function handleOne(req, res) {
  H.withAdmin(req, res, function (fb) {
    var qs = H.queryOf(req), eventId = H.eventIdOr400(res, qs.get('eventId'));
    if (!eventId) return;
    var version = wholeNumber(qs.get('version'));
    if (!version) return H.sendJson(res, 400, { error: '"version" must be a version number.' });
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var current = H.siteVersionOf(data);
      if (!current) throw H.httpError(404, 'This site has not been saved yet.', { code: 'site-not-saved' });
      if (version > current) throw H.httpError(404, 'Version ' + version + ' of this site does not exist.', { code: 'version-not-found' });
      return H.eventDocRef(fb, eventId).collection('changes').where('version', '==', version).limit(1).get().then(function (snap) {
        var change = snap.docs.length ? (snap.docs[0].data() || {}) : null;
        if (!change && version !== current) throw H.httpError(404, 'Version ' + version + ' of this site does not exist.', { code: 'version-not-found' });
        var state = stateOf(change, data, version);
        if (!state.ok) throw H.httpError(409, WHY_WORDS[state.why] || WHY_WORDS['not-kept'], { code: 'version-not-kept', why: state.why });
        var path = state.stateVersion ? H.versionStatePath(eventId, state.stateVersion) : H.sitePath(eventId, 'snapshot.json');
        return H.readObject(fb, path).then(function (text) {
          var snapshot = null;
          if (text != null) { try { snapshot = JSON.parse(text); } catch (e) { snapshot = null; } }
          if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw H.httpError(409, WHY_WORDS['not-kept'], { code: 'version-not-kept', why: 'not-kept' });
          var site = data.site || {};
          H.sendJson(res, 200, {
            eventId: eventId, version: version, stateVersion: state.stateVersion || version, current: current,
            templateId: site.templateId || data.templateId || null,
            at: change ? String(change.at || '') : (site.updatedAt || ''), by: change ? String(change.by || '') : (site.updatedBy || ''),
            snapshot: snapshot
          });
        });
      });
    }).catch(function (err) { H.sendFailure(res, 'site version', err, 'That version could not be opened. Please try again.'); });
  });
}

module.exports = { wire: wire, handleList: handleList, handleOne: handleOne, PAGE_MAX: PAGE_MAX, WHY_WORDS: WHY_WORDS, _test: { stateOf: stateOf } };
