/* One section of a saved site changed everywhere it is kept, in one go — and the one writer behind it.

   WHY (the owner, 19 Dec 2026, point 13): a site's page lives in several places that were each written by hand and
   drifted apart. On Cyber Premier League 2027 a fix to the banner reached the saved page, but the stored banner
   section of the AI-designed site still held the old time and description, so a later step brought the old words
   back. Changing one section from the server side (a repair, a fix the owner asked for, a tool) meant writing each
   place separately; now it is one call.

   The places (lib/api.js, "Storage"; lib/generated-site.js):
     events/<id>/site/page.html                 the saved page
     events/<id>/site/snapshot.json             the editor's saved state: what the site editor reopens (its nodes)
     events/<id>/staging/index.html             the staged page, shown at /preview/<id>?staged=1
     events/<id>/site/versions/<n>/page.html    the new version's own page, and snapshot.json beside it (its state)
     the stored section                         an AI-designed site's own record of the section: its run's document
                                                (events/<id>/generations/<run>/sections/<section>), or the event's
                                                generatedSections for a site generated before 13 Nov 2026
     events/<id>.site                           the version number: max(current, siteVersionFloor) + 1, as a save
     events/<id>/changes, events/<id>/activity  the version's line in the history, and who did it and why
   The live site (events/<id>/published/) is never touched: it changes when the site is published, a separate and
   deliberate step. An event that is deleted is refused (the site lock takes only a live event).

     changeSection(fb, eventId, sectionKey, change, opts) -> Promise<{ eventId, section, dry, unchanged, was, version,
                                                             places, summary, changeId, published, publishedVersion }>
       sectionKey  the section's id (its data-rv-section)
       change      the section's new markup (a string); or { html, css }; or a function (markup, { place, id, css })
                   -> markup | { html, css } | null, run on each place's own copy of the section (the page's, the
                   editor state's, the stored section's — they are not always letter for letter the same), where null
                   leaves that place as it is. css is the section's own stylesheet; left out, the stylesheet stays.
       opts        { who (a sign-in, or a name such as a tool's), why (a short sentence for the history; needed to
                   write), css (the section's stylesheet, in place of the change's), dry: true (reads and works the
                   change out, writes nothing, takes no lock) }
       places      [{ place: 'page' | 'state' | 'staged' | 'stored', state: 'changed' | 'same' | 'none', was, now
                   (letters), note? }] — what changed where ('none': the site keeps nothing there)
     A change that only brings the stored section in line (the page and the editor's state already as asked) makes no
     new version: nothing a reader or the editor sees changed. It is written and told in the activity log.

     writeSite(fb, eventId, token, data, was, now, opts) -> Promise<{ version, stateKept, changeId, summary, items }>
       The writer, for a caller that holds the site lock and has worked the new site out itself (the site check's
       one-click repair, lib/api.js handleSiteRepair): every place written, checked, and the lock committed with the
       new version — or everything it wrote put back and the failure thrown (the caller releases the lock).
       data  the event as the lock gave it
       was   { page, snapText, sections } the saved page, the editor state's text (null: none), the stored sections
       now   { page, snap (the state as an object; null: the site keeps none), sections (the stored sections when
             they changed, else null), eventChanges (other fields of the event written with the version) }
       opts  { who, note (the history line's note), told (said before the summary in the activity log) }

   Failing closed: every object is written before the event's document says there is a new version, each is read
   back, and a failure anywhere puts back what was written — only where the object still holds what this wrote, so
   another person's save is never undone. The lock is always let go.

   What lib/api.js hands this file (wire(); siteSectionHelpers() there): the site lock, the storage helpers and the
   page tokenizer its own save uses. A caller outside lib/api.js needs no wiring: it is asked for on first use. */
'use strict';
var crypto = require('crypto');
var generatedSite = require('./generated-site');
var approvalList = require('./approval-list');
var activity = require('./activity');

var NEEDS = ['acquireSiteLock', 'commitSiteLock', 'releaseSiteLock', 'loadLiveEvent', 'readObject', 'saveObject', 'sitePath',
  'versionPath', 'versionStatePath', 'stagingObjectPath', 'siteVersionOf', 'replaceSiteSection', 'tokenizeHtml', 'attrValue',
  'elementEnd', 'savePlan', 'recordSave', 'httpError'];
var H = null;
function wire(helpers) {
  var missing = NEEDS.filter(function (k) { return !helpers || typeof helpers[k] !== 'function'; });
  if (missing.length) throw new Error('lib/site-section.js needs ' + missing.join(', ') + ' from lib/api.js');
  H = helpers;
}
function wired() {
  if (!H) wire(require('./api').siteSectionHelpers());
  return H;
}

var HTML = 'text/html; charset=utf-8', JSON_TYPE = 'application/json; charset=utf-8';
var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;

/* who did it, as the history takes it: a sign-in as it is, a name (a tool's) as one */
function whoOf(who) {
  return typeof who === 'string' && who.trim() ? { email: who.trim() } : (who && typeof who === 'object' ? who : null);
}
function sameJson(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* A section's own copy in a piece of markup -> { html, css } (css null when the markup has no stylesheet of the
   section's), or null when the section is not there */
function sectionIn(markup, id) {
  var h = wired(), tokens = h.tokenizeHtml(markup), at = -1, sheet = -1;
  for (var i = 0; i < tokens.length; i++) {
    var t = tokens[i];
    if (t.t !== 'open') continue;
    if (sheet === -1 && t.name === 'style' && h.attrValue(t, 'data-rv-style') === id) sheet = i;
    if (at === -1 && h.attrValue(t, 'data-rv-section') === id) at = i;
  }
  var end = at === -1 ? -1 : h.elementEnd(tokens, at);
  if (end === -1) return null;
  var css = null;
  if (sheet !== -1) css = tokens[sheet + 1] && tokens[sheet + 1].t === 'raw' ? markup.slice(tokens[sheet + 1].s, tokens[sheet + 1].e) : '';
  return { html: markup.slice(tokens[at].s, tokens[end].e), css: css };
}

/* What the change makes of one place's copy -> { html, css } (css null: the stylesheet stays), or null when the
   place is left as it is */
function builtFor(change, current, place, id, opts) {
  var r = typeof change === 'function' ? change(current.html, { place: place, id: id, css: current.css }) : change;
  if (r == null) return null;
  if (typeof r === 'string') r = { html: r };
  if (typeof r !== 'object') throw wired().httpError(400, 'The change must be the section’s new markup.', { code: 'bad-change' });
  var html = typeof r.html === 'string' ? r.html : current.html;
  if (!html.trim()) throw wired().httpError(400, 'The section’s new markup is empty.', { code: 'bad-change' });
  var css = opts && typeof opts.css === 'string' ? opts.css : (typeof r.css === 'string' ? r.css : null);
  return { html: html, css: css };
}

/* What only the editor's saved state keeps on a section's own tag, never the saved page: the "written by AI, not
   yet checked" marks, the section's name and page (its key is kept by replaceSiteSection). A section changed here is not a person's check and not a
   rename, so the state's section keeps each of them it had and the new markup does not give. */
var STATE_MARKS = ['data-ai-generated', 'data-ai-skipped', 'data-ai-media-skipped', 'data-sec-name', 'data-rv-page'];
function firstTag(html) {
  var tokens = wired().tokenizeHtml(html);
  for (var i = 0; i < tokens.length; i++) if (tokens[i].t === 'open') return tokens[i];
  return null;
}
function keepStateMarks(html, own) {
  var h = wired(), was = firstTag(own), tag = firstTag(html);
  if (!was || !tag || !Array.isArray(was.attrs)) return html;
  var kept = was.attrs.filter(function (a) { return STATE_MARKS.indexOf(String(a.name).toLowerCase()) !== -1 && h.attrValue(tag, a.name) == null; });
  if (!kept.length) return html;
  /* the section as the saved page holds it (the state's, less these marks): the state's own markup stays as it is */
  var bare = own.slice(was.s, was.e);
  kept.forEach(function (a) { bare = bare.replace(' ' + a.raw, ''); });
  if (own.slice(0, was.s) + bare + own.slice(was.e) === html) return own;
  var close = html.slice(tag.s, tag.e).replace(/\s*\/?>$/, ''), tail = html.slice(tag.s + close.length, tag.e);
  return html.slice(0, tag.s) + close + kept.map(function (a) { return ' ' + a.raw; }).join('') + tail + html.slice(tag.e);
}

/* The saved site as it is: its page, the editor's state, the staged page and the stored sections */
function readSite(fb, eventId, data) {
  var h = wired();
  return Promise.all([
    h.readObject(fb, h.sitePath(eventId, 'page.html')), h.readObject(fb, h.sitePath(eventId, 'snapshot.json')),
    h.readObject(fb, h.stagingObjectPath(eventId)), generatedSite.readAll(fb, eventId, data)
  ]).then(function (r) {
    return { page: r[0], snapText: r[1], staged: r[2], sections: r[3] && r[3].length ? r[3] : null };
  });
}

/* The change worked out on what was read, nothing written -> { page, snap, sections, places } (snap: the state as an
   object, null when the site keeps none; sections: the stored sections when they changed, else null) */
function workOut(was, id, change, opts) {
  var h = wired(), places = [];
  function told(place, before, after, note) {
    var p = { place: place, state: before == null ? 'none' : (before === after ? 'same' : 'changed'), was: before == null ? 0 : before.length, now: after == null ? 0 : after.length };
    if (note) p.note = note;
    places.push(p);
  }
  if (was.page == null) throw h.httpError(409, 'The saved site could not be found. Open the site editor, save it once, and try again.', { code: 'site-not-saved' });

  /* the saved page */
  var inPage = sectionIn(was.page, id);
  if (!inPage) throw h.httpError(409, 'The section “' + id + '” could not be found in the saved site.', { code: 'section-missing' });
  var page = was.page, forPage = builtFor(change, inPage, 'page', id, opts);
  if (forPage) {
    var next = h.replaceSiteSection(was.page, [], id, forPage, true);
    if (!next) throw h.httpError(409, 'The section “' + id + '” could not be found in the saved site.', { code: 'section-missing' });
    page = next.page;
  }
  told('page', was.page, page);

  /* the editor's saved state: the section is one of its nodes, or sits inside one */
  var snap = null;
  if (was.snapText != null) {
    try { snap = JSON.parse(was.snapText); } catch (e) { snap = null; }
    /* a state there is but that cannot be read is never skipped: the editor would reopen the section as it was */
    if (!snap || !Array.isArray(snap.nodes)) throw h.httpError(409, 'The editor’s saved state of this site could not be read, so the section cannot be changed everywhere. Open the site editor, save it once, and try again.', { code: 'state-unreadable' });
    var nodes = snap.nodes, at = -1, own = null, sheetAt = -1, sheetCss = null;
    nodes.forEach(function (n, j) {
      if (typeof n !== 'string') return;
      if (sheetAt === -1 && new RegExp('^\\s*<style\\b[^>]*\\bdata-rv-style="' + id + '"').test(n)) { sheetAt = j; sheetCss = (sectionSheet(n, id) || { css: '' }).css; return; }
      if (at === -1) { var found = sectionIn(n, id); if (found) { at = j; own = found; } }
    });
    if (at === -1) throw h.httpError(409, 'The section “' + id + '” is in the saved page but not in the editor’s saved state. Open the site editor, save it once, and try again.', { code: 'section-missing' });
    var forState = builtFor(change, { html: own.html, css: sheetAt !== -1 ? sheetCss : own.css }, 'state', id, opts);
    if (forState) {
      forState = { html: keepStateMarks(forState.html, own.html), css: forState.css };
      var top = own.html === nodes[at].trim();
      if (top) {
        /* a node of its own: the element and its stylesheet node, as the site check's repair changes them */
        var swapped = h.replaceSiteSection(was.page, nodes, id, forState, false);
        if (!swapped) throw h.httpError(409, 'The section “' + id + '” could not be changed in the editor’s saved state.', { code: 'section-missing' });
        snap = Object.assign({}, snap, { nodes: swapped.nodes });
      } else {
        /* inside another node (a page wrapper): changed within that node's own markup */
        var list = nodes.slice(), inner = forState;
        if (sheetAt !== -1 && forState.css != null) {
          list[sheetAt] = '<style data-rv-style="' + id + '">' + forState.css + '</style>';
          inner = { html: forState.html, css: null };
        }
        var within = h.replaceSiteSection(nodes[at], [], id, inner, true);
        if (!within) throw h.httpError(409, 'The section “' + id + '” could not be changed in the editor’s saved state.', { code: 'section-missing' });
        list[at] = within.page;
        snap = Object.assign({}, snap, { nodes: list });
      }
    }
  }
  var snapNow = snap ? JSON.stringify(snap) : null;
  told('state', was.snapText, snap && sameJson(snap, JSON.parse(was.snapText)) ? was.snapText : snapNow,
    was.snapText == null ? 'this site keeps no editor state on the server' : '');

  /* the staged page: the page as saved, as every save writes it */
  told('staged', was.staged == null ? '' : was.staged, page, was.staged != null && was.staged !== was.page ? 'the staged page was not the saved page' : '');

  /* the stored section of an AI-designed site */
  var sections = null, stored = (was.sections || []).filter(function (s) { return s && s.id === id; })[0] || null;
  if (stored) {
    var cur = { html: String(stored.html || ''), css: String(stored.css || '') }, forStored = builtFor(change, cur, 'stored', id, opts);
    var after = forStored ? { html: forStored.html, css: forStored.css != null ? forStored.css : cur.css } : cur;
    if (after.html !== cur.html || after.css !== cur.css) {
      sections = was.sections.map(function (s) { return s && s.id === id ? Object.assign({}, s, after) : s; });
    }
    told('stored', cur.html + cur.css, after.html + after.css);
  } else {
    told('stored', null, null, was.sections ? 'the AI-designed site stores no section “' + id + '”' : 'not an AI-designed site: no stored sections');
  }
  return { page: page, snap: snap, sections: sections, places: places };
}
/* a stylesheet node's own text */
function sectionSheet(node, id) {
  var h = wired(), tokens = h.tokenizeHtml(node);
  for (var i = 0; i < tokens.length; i++) {
    if (tokens[i].t === 'open' && tokens[i].name === 'style' && h.attrValue(tokens[i], 'data-rv-style') === id) {
      return { css: tokens[i + 1] && tokens[i + 1].t === 'raw' ? node.slice(tokens[i + 1].s, tokens[i + 1].e) : '' };
    }
  }
  return null;
}

/* Writes an object and notes how to put it back. The undo is noted before the write starts (a write that failed
   half-way is put back too), and puts back only an object that still holds what was written here. */
function writeKept(fb, undo, objectPath, text, before, type) {
  var h = wired();
  undo.push(function () {
    return h.readObject(fb, objectPath).then(function (there) {
      if (there !== text) return null;        // not ours any more (another save since): left as it is
      return before == null ? fb.bucket.file(objectPath).delete({ ignoreNotFound: true }) : h.saveObject(fb, objectPath, before, type);
    }).then(null, function (err) {
      console.error('site-section: could not put ' + objectPath + ' back after a failed change — ' + (err && err.message));
    });
  });
  return h.saveObject(fb, objectPath, text, type);
}
/* Every write waited for, then the first failure thrown: nothing is put back while a write is still on its way */
function settled(jobs) {
  return Promise.all(jobs.map(function (j) {
    return Promise.resolve(j).then(function (v) { return { v: v }; }, function (err) { return { err: err || new Error('the write failed') }; });
  })).then(function (all) {
    var failed = all.filter(function (r) { return r.err; })[0];
    if (failed) throw failed.err;
    return all.map(function (r) { return r.v; });
  });
}
function undoAll(undo) {
  return undo.slice().reverse().reduce(function (chain, step) {
    return chain.then(step).then(null, function () {});
  }, Promise.resolve());
}

function writeSite(fb, eventId, token, data, was, now, opts) {
  var h = wired(), who = whoOf(opts && opts.who), at = new Date().toISOString();
  var previous = data.site || {}, current = h.siteVersionOf(data);
  /* the numbers go on from the highest the site had (lib/import-replace.js siteVersionFloor), as a save's do */
  var version = Math.max(current, +data.siteVersionFloor || 0) + 1;
  var snapText = now.snap ? JSON.stringify(now.snap) : null, keptIn = generatedSite.where(data);
  var undo = [], stateKept = false;
  var pagePath = h.sitePath(eventId, 'page.html'), statePath = h.sitePath(eventId, 'snapshot.json'), stagedPath = h.stagingObjectPath(eventId);
  return h.readObject(fb, stagedPath).then(function (stagedWas) {
    return settled([
      snapText != null ? writeKept(fb, undo, statePath, snapText, was.snapText, JSON_TYPE) : null,
      writeKept(fb, undo, pagePath, now.page, was.page, HTML),
      writeKept(fb, undo, h.versionPath(eventId, version), now.page, null, HTML),
      writeKept(fb, undo, stagedPath, now.page, stagedWas, HTML),
      /* the version's own state: one that could not be kept leaves a version that can be looked at, not brought
         back, as after a save (keepVersionState) */
      snapText != null ? writeKept(fb, undo, h.versionStatePath(eventId, version), snapText, null, JSON_TYPE).then(function () { return true; }, function (err) {
        console.error('site-section: the editor state of ' + eventId + ' v' + version + ' could not be kept — ' + (err && err.message));
        return false;
      }) : false
    ]);
  }).then(function (kept) {
    stateKept = kept[4] === true;
    /* a site generated since 13 Nov 2026 keeps its sections in documents of their own: written here, and put back
       if the change does not go through */
    if (!now.sections || keptIn !== 'run') return null;
    var runId = data.generatedSite.runId;
    undo.push(function () { return generatedSite.writeSections(fb, eventId, runId, was.sections).then(null, function () {}); });
    return generatedSite.writeSections(fb, eventId, runId, now.sections);
  }).then(function () {
    /* each object read back before the event is told of the new version */
    return Promise.all([h.readObject(fb, pagePath), h.readObject(fb, stagedPath), h.readObject(fb, h.versionPath(eventId, version)),
      snapText != null ? h.readObject(fb, statePath) : null]);
  }).then(function (there) {
    var wrong = there[0] !== now.page ? 'the saved page' : there[1] !== now.page ? 'the staged page' : there[2] !== now.page ? 'the version’s page'
      : (snapText != null && there[3] !== snapText ? 'the editor’s saved state' : '');
    if (wrong) throw h.httpError(503, 'The site could not be changed: ' + wrong + ' was not kept as written. Nothing was changed.', { code: 'site-write-unchecked' });
    var site = { version: version, snapshotVersion: snapText != null ? version : (previous.snapshotVersion != null ? previous.snapshotVersion : 0),
      templateId: previous.templateId || data.templateId || null, updatedAt: at, updatedBy: activity.actorOf(who) };
    /* the AI-written sections nobody has checked yet, as a save counts them; a site without a state keeps its count */
    if (now.snap) site.aiUnchecked = approvalList.aiUncheckedOf(now.snap);
    else if (previous.aiUnchecked != null) site.aiUnchecked = previous.aiUnchecked;
    if (stateKept) site.stateVersion = version;
    var changes = Object.assign({}, now.eventChanges || {}, { site: site, updatedAt: at });
    if (now.sections && keptIn === 'event') changes.generatedSections = now.sections;
    return h.commitSiteLock(fb, eventId, token, changes);
  }).then(function () {
    /* from here the change stands: its line in the history never fails it (recordSave) */
    var recordOpts = { event: data, stateVersion: stateKept ? version : 0, pagesKept: true, awaitLog: true }, note = (opts && opts.note) || '';
    try {
      recordOpts.plan = h.savePlan(eventId, who, version, was.page, now.page, note, recordOpts);
      if (opts && opts.told) recordOpts.plan.told = String(opts.told);
    } catch (e) { recordOpts.plan = null; }
    return h.recordSave(fb, eventId, who, version, was.page, now.page, note, recordOpts);
  }, function (err) {
    return undoAll(undo).then(function () { throw err; });
  }).then(function (rec) {
    return { version: version, stateKept: stateKept, changeId: rec.changeId, summary: rec.summary, items: rec.items };
  });
}

/* Nothing a reader or the editor sees changed (the page and the state are already as asked): no version. The stored
   section is brought in line, and a staged page that was not the saved page is written again from it. */
function writeAside(fb, eventId, token, data, was, sections) {
  var h = wired(), keptIn = generatedSite.where(data), undo = [];
  var first = was.staged !== was.page ? writeKept(fb, undo, h.stagingObjectPath(eventId), was.page, was.staged, HTML) : Promise.resolve();
  return first.then(function () {
    if (!sections || keptIn !== 'run') return null;
    var runId = data.generatedSite.runId;
    undo.push(function () { return generatedSite.writeSections(fb, eventId, runId, was.sections).then(null, function () {}); });
    return generatedSite.writeSections(fb, eventId, runId, sections);
  }).then(function () {
    return h.commitSiteLock(fb, eventId, token, sections && keptIn === 'event' ? { generatedSections: sections } : {});
  }).then(null, function (err) {
    return undoAll(undo).then(function () { throw err; });
  });
}

function changeSection(fb, eventId, sectionKey, change, opts) {
  opts = opts || {};
  var h, id = String(sectionKey || ''), why = String(opts.why || '').trim().slice(0, 200), who = whoOf(opts.who);
  try { h = wired(); } catch (e) { return Promise.reject(e); }
  if (!ID_RE.test(id)) return Promise.reject(h.httpError(400, 'Which section to change (its id) is missing.', { code: 'bad-section' }));
  if (change == null) return Promise.reject(h.httpError(400, 'The change must be the section’s new markup.', { code: 'bad-change' }));
  function answer(data, out, extra) {
    return Object.assign({ eventId: eventId, section: id, dry: opts.dry === true, unchanged: !out.places.some(function (p) { return p.state === 'changed'; }),
      was: h.siteVersionOf(data), version: h.siteVersionOf(data), places: out.places, summary: '', changeId: '',
      published: data.published === true, publishedVersion: data.published === true ? (+data.publishedVersion || 0) : 0 }, extra || {});
  }
  function notSaved(data) {
    return h.siteVersionOf(data) ? null : h.httpError(409, 'This site has not been saved yet. Open the site editor and save it first.', { code: 'site-not-saved' });
  }
  if (opts.dry === true) {
    return h.loadLiveEvent(fb, eventId).then(function (data) {
      var refusal = notSaved(data);
      if (refusal) throw refusal;
      return readSite(fb, eventId, data).then(function (was) { return answer(data, workOut(was, id, change, opts)); });
    });
  }
  if (!why) return Promise.reject(h.httpError(400, 'Why the section is changed (a short sentence for the history) is missing.', { code: 'why-missing' }));
  var token = crypto.randomBytes(12).toString('hex');
  return h.acquireSiteLock(fb, eventId, token, notSaved).then(function (data) {
    return readSite(fb, eventId, data).then(function (was) {
      var out = workOut(was, id, change, opts);
      var changed = {};
      out.places.forEach(function (p) { changed[p.place] = p.state === 'changed'; });
      if (!changed.page && !changed.state && !changed.staged && !changed.stored) return h.releaseSiteLock(fb, eventId, token).then(function () { return answer(data, out); });
      if (!changed.page && !changed.state) {
        var what = [changed.stored ? 'the stored section “' + id + '” was brought in line with the saved page' : '', changed.staged ? 'the staged page was written again from the saved page' : ''].filter(Boolean).join(', and ');
        return writeAside(fb, eventId, token, data, was, out.sections).then(function () {
          return activity.logActivity(fb, eventId, who, 'repaired', what + ': ' + why, { area: 'site', version: h.siteVersionOf(data) });
        }).then(function () { return answer(data, out, { summary: what }); });
      }
      return writeSite(fb, eventId, token, data, was, { page: out.page, snap: out.snap, sections: out.sections }, {
        who: who, note: 'Section “' + id + '” changed everywhere it is kept: ' + why, told: 'section “' + id + '” changed (' + why + '): '
      }).then(function (done) { return answer(data, out, { version: done.version, summary: done.summary, changeId: done.changeId }); });
    }).then(null, function (err) {
      return h.releaseSiteLock(fb, eventId, token).then(function () { throw err; });
    });
  });
}

module.exports = { wire: wire, changeSection: changeSection, writeSite: writeSite, workOut: workOut, readSite: readSite, sectionIn: sectionIn };
