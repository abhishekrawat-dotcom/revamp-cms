// A site in more than one language (first version, 5 Dec 2026): the routes, the storage and the pages.
// The model and the reasons for it are in lib/site-lang.js: ONE saved site, and per language a dictionary of its words.
//
// Everything here is behind lib/site-lang.js on() (SITE_LANGUAGES, off by default). While it is off lib/api.js never
// calls this module: no route below exists, and no page is touched.
//
//   Storage (private; only this file reads it)
//     events/<id>/site/lang/<code>/dict.json            the language's dictionary as last saved (staged)
//     events/<id>/site/lang/<code>/versions/<n>.json    every saved version of it, kept for good
//     events/<id>/published/lang/<code>.json            the version that is live (what an approval put there)
//   Firestore, on events/<id> (never under `site`, which every save of the site writes afresh)
//     siteLanguages.<code> { name, native, dir, version, updatedAt, updatedBy, addedAt, addedBy,
//                            published, publishedVersion, publishedAt, publishedBy, approval { id, toVersion, … } }
//     siteLanguagesRemoved [code]                        their addresses lead to the main language
//     siteLangAi { day, calls }                          the event's translation calls today (the paid-call guard)
//   events/<id>/langApprovals/<auto>                     a language's requests for approval, apart from the site's own
//
//   GET  /api/event/site/languages?eventId=             the languages, what each still needs, the choices to add
//   POST /api/event/site/language { eventId, lang, byHand? }   add one ("hi", or a name: "French"); ETB2B AI translates the
//                                                       site (byHand: true adds it with nothing asked of ETB2B AI)
//   POST /api/event/site/language/translate { eventId, lang }   "Translate what changed": only what has no translation
//   GET  /api/event/site/language?eventId=&lang=        every text with its translation, for the editor
//   PUT  /api/event/site/language { eventId, lang, changes: [{ key, text }] }   a person's corrections ('' = back to the original)
//   POST /api/event/site/language/remove { eventId, lang }
//   POST /api/event/site/language/request { eventId, lang, note }   send it for approval (goes live at once where approval is off)
//   GET  /api/event/site/language/approval?eventId=&lang=[&id=]
//   POST /api/event/site/language/decide { eventId, id, decision, note }
//   GET  /e/<id>/<code>[/<page>]                        the live site in that language (handlePublicLang)
//   GET  /preview/<id>?lang=<code>[&lv=<n>]             the saved site in it (previewPass, from handlePreviewPage);
//                                                       without ?lang=, the main language's page with the same switch
//
// A language goes live exactly as the site does: nothing a person or ETB2B AI writes reaches /e/<id>/<code> until an
// approver approves that version of the dictionary (or approval is switched off for everyone). The live page in a
// language is the LIVE main page with the approved dictionary laid over it as it is served, so a new version of the
// site going live is in every language at once; words the approved dictionary does not have show in the main language.
'use strict';

const crypto = require('crypto');
const { sendJson, rateLimit } = require('./http');
const activity = require('./activity');
const llm = require('./llm');
const SL = require('./site-lang');
const sitePages = require('./site-pages');

var H = null;
function wire(helpers) { H = helpers; }

var JSON_TYPE = 'application/json; charset=utf-8';
/* THE PAID-CALL GUARD. One request asks the model at most CALLS_PER_REQUEST times (what is left is said, and the
   next "Translate what changed" goes on); an event at most AI_DAY_MAX times a day, kept on the event so that it
   holds across servers; and translating is asked for at most AI_RATE.max times in ten minutes per event. Nothing is
   asked when nothing needs translating. Every call is counted in the event's AI usage (aiUsageRecorder). */
var LIMITS = { callsPerRequest: 12, atOnce: 3, dayMax: 80, rateMax: 6, rateMs: 10 * 60 * 1000, changes: 400, listed: 200 };
var BUDGET_SENTENCE = 'ETB2B AI has translated a lot for this event today. You can still correct any text by hand; translating can go on tomorrow.';
var RATE_SENTENCE = 'ETB2B AI has just translated this event several times. Please wait a few minutes and try again.';

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function mainOf(data) {
  var m = isObj(data && data.siteLanguageMain) ? SL.langOf(data.siteLanguageMain.code) : null;
  return m || SL.langOf('en');
}
function langsOf(data) {
  var out = {}, src = isObj(data && data.siteLanguages) ? data.siteLanguages : {};
  Object.keys(src).forEach(function (c) { if (SL.CODE_RE.test(c) && isObj(src[c])) out[c] = src[c]; });
  return out;
}
function removedOf(data) { return (Array.isArray(data && data.siteLanguagesRemoved) ? data.siteLanguagesRemoved : []).filter(function (c) { return SL.CODE_RE.test(String(c)); }); }
function viewOf(code, rec) {
  var l = SL.langOf(code) || { code: code, name: code, native: code, dir: 'ltr', script: 'latn', font: '' };
  return { code: code, name: (rec && rec.name) || l.name, native: (rec && rec.native) || l.native, dir: l.dir, script: l.script, font: l.font };
}
function publishedLangs(data) {
  var langs = langsOf(data);
  return Object.keys(langs).filter(function (c) { return langs[c].published === true; }).sort().map(function (c) { return viewOf(c, langs[c]); });
}
function dictPath(eventId, lang) { return H.sitePath(eventId, 'lang/' + lang + '/dict.json'); }
function dictVersionPath(eventId, lang, n) { return H.sitePath(eventId, 'lang/' + lang + '/versions/' + n + '.json'); }
function liveDictPath(eventId, lang) { return 'events/' + eventId + '/published/lang/' + lang + '.json'; }
function readDict(fb, path) {
  return H.readObject(fb, path).then(function (text) {
    var d = null;
    if (text != null) { try { d = JSON.parse(text); } catch (e) { d = null; } }
    return { found: text != null, units: d && isObj(d.units) ? d.units : {}, version: d ? +d.version || 0 : 0 };
  });
}
function langOr400(res, v) {
  var code = String(v == null ? '' : v).trim().toLowerCase();
  if (!SL.CODE_RE.test(code)) { sendJson(res, 400, { error: 'Say which language ("lang").', field: 'lang' }); return ''; }
  return code;
}
function noSuchLanguage(lang) { return H.httpError(404, 'This site is not in that language.', { code: 'language-not-found', lang: lang }); }

/* ---------- the names nothing translates ----------
   The event's own name (and the names it had), its venue and place, and every speaker, company, sponsor and
   contact in Content. Records that cannot be read leave the event's own. */
function protectOf(fb, eventId, data) {
  var names = [data.name, data.venue, data.city, data.location, data.address].concat(Array.isArray(data.previousNames) ? data.previousNames : []);
  return H.readRecordRows(fb, eventId).then(function (rows) {
    ['speakers', 'partners', 'contacts'].forEach(function (kind) {
      (rows[kind] || []).forEach(function (r) { names.push(r.name, r.company, r.organisation, r.organization, r.email, r.phone); });
    });
    return names;
  }, function (err) {
    console.error('api-lang: the records of ' + eventId + ' could not be read for their names — ' + (err && err.message));
    return names;
  }).then(function (list) { return SL.cleanNames(list.filter(function (n) { return typeof n === 'string'; })); });
}

/* The saved site's texts, read off the page as a visitor would get it (the publish transform, never stored), so that
   what is translated is what is shown: the head's title and description among them.
   -> Promise<{ keys, protect }>; 409 site-not-saved when the site has never been saved */
function sourceOf(fb, eventId, data) {
  /* the forms too (never rejecting): their words are texts of the site (site-lang.js formWords) */
  return Promise.all([H.readObject(fb, H.sitePath(eventId, 'page.html')), protectOf(fb, eventId, data), H.publicFormsFor(fb, eventId, data)]).then(function (r) {
    if (r[0] == null || !H.siteVersionOf(data)) throw H.httpError(409, 'Save the site first: a language is made from the saved site.', { code: 'site-not-saved' });
    var page = H.publishTransform(r[0], { eventId: eventId, event: data, mode: 'live', publicBase: H.publicBaseFor(null, ''),
      forms: r[2], templateId: (data.site && data.site.templateId) || data.templateId });
    return { keys: SL.extract(page, H.TOKEN_KIT, { protect: r[1] }).keys, protect: r[1] };
  });
}
function statusOf(keys, units) {
  var missing = [], corrected = 0;
  keys.forEach(function (k) {
    var e = has(units, k.key) ? units[k.key] : null;
    if (!e || typeof e.t !== 'string' || !e.t) missing.push(k); else if (e.by === 'person') corrected++;
  });
  return { total: keys.length, translated: keys.length - missing.length, missing: missing, corrected: corrected };
}

/* ---------- one writer at a time, per language ----------
   A short lock on the language's own record (30 s; a lock left by a server that died is taken over). fn(data) does
   its reads and writes and resolves { update: { 'siteLanguages.<code>.<field>': … }, … }: the update is written
   with the lock's release, in one write. */
var LOCK_MS = 30000;
function withLangLock(fb, eventId, lang, fn) {
  var ref = H.eventDocRef(fb, eventId), token = crypto.randomBytes(8).toString('hex'), field = 'siteLanguages.' + lang + '.lock', tries = 0;
  function claim() {
    return fb.db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        var data = snap.exists ? snap.data() : null, rec = data && langsOf(data)[lang];
        if (!rec) throw noSuchLanguage(lang);
        if (rec.lock && rec.lock.token && Date.now() - Date.parse(rec.lock.at) < LOCK_MS) return null;
        var w = {}; w[field] = { token: token, at: new Date().toISOString() };
        tx.update(ref, w);
        return data;
      });
    }).then(function (data) {
      if (data) return data;
      if (++tries > 24) throw H.httpError(409, 'Someone else is saving this language right now. Please try again in a moment.', { code: 'language-busy' });
      return new Promise(function (resolve) { setTimeout(resolve, 350); }).then(claim);
    });
  }
  function release(extra) { var w = Object.assign({}, extra || {}); w[field] = H.fieldDelete(); return ref.update(w); }
  return claim().then(function (data) {
    return Promise.resolve().then(function () { return fn(data); }).then(function (out) {
      return release(out && out.update).then(function () { return out; });
    }, function (err) {
      return release(null).then(null, function () {}).then(function () { throw err; });
    });
  });
}
/* Changes the language's dictionary and keeps the result as a new version. mutate(units) changes them in place and
   returns how many entries it changed; nothing is stored when it changed none. -> { version, changed, units } */
function saveDict(fb, eventId, lang, actor, mutate) {
  return withLangLock(fb, eventId, lang, function (data) {
    var rec = langsOf(data)[lang], base = +rec.version || 0;
    return readDict(fb, dictPath(eventId, lang)).then(function (d) {
      var changed = mutate(d.units) || 0;
      if (!changed && d.found) return { version: base, changed: 0, units: d.units };
      var version = base + 1, now = new Date().toISOString();
      var text = JSON.stringify({ lang: lang, version: version, updatedAt: now, updatedBy: actor, units: d.units });
      return Promise.all([H.saveObject(fb, dictPath(eventId, lang), text, JSON_TYPE), H.saveObject(fb, dictVersionPath(eventId, lang, version), text, JSON_TYPE)]).then(function () {
        var update = {}, p = 'siteLanguages.' + lang + '.';
        update[p + 'version'] = version; update[p + 'updatedAt'] = now; update[p + 'updatedBy'] = actor;
        return { version: version, changed: changed, units: d.units, updatedAt: now, update: update };
      });
    });
  });
}

/* ---------- ETB2B AI translates ---------- */
function words(s) { return SL.plainOf(s).toLowerCase().split(/[^a-z0-9À-￿]+/).filter(Boolean); }
/* how a person worded the nearest earlier version of this text (an entry of theirs the page no longer has), so
   that their wording is kept where the meaning has not changed; '' when none is near */
function earlierOf(key, orphans) {
  var a = words(key), best = '', score = 0;
  if (a.length < 3) return '';
  orphans.forEach(function (o) {
    var same = o.words.filter(function (w) { return a.indexOf(w) !== -1; }).length, s = same / (a.length + o.words.length - same);
    if (s > score) { score = s; best = o.t; }
  });
  return score >= 0.5 ? best : '';
}
function budgetLeft(data) {
  var day = new Date().toISOString().slice(0, 10), ai = isObj(data.siteLangAi) ? data.siteLangAi : {};
  return { day: day, used: ai.day === day ? +ai.calls || 0 : 0 };
}
/* Translates `missing` (statusOf's) into `lang`. Asks in pieces (site-lang.js chunks), LIMITS.atOnce at a time,
   inside the model's one deadline. -> Promise<{ entries: { key: text }, refused, failed (texts in calls that failed),
   left (texts not asked this time), calls, failure (the first failed call's answer) }>; rejects 429 when the guard says no. */
function translate(fb, decoded, eventId, data, lang, missing, units, src) {
  var out = { entries: {}, refused: [], failed: 0, left: 0, calls: 0, failure: null };
  if (!missing.length) return Promise.resolve(out);
  var budget = budgetLeft(data), room = LIMITS.dayMax - budget.used;
  if (room <= 0) return Promise.reject(H.httpError(429, BUDGET_SENTENCE, { code: 'translate-budget' }));
  if (!rateLimit('site-translate|' + eventId, LIMITS.rateMax, LIMITS.rateMs)) return Promise.reject(H.httpError(429, RATE_SENTENCE, { code: 'rate-limited', retryable: true }));
  var present = {}, orphans = [];
  src.keys.forEach(function (k) { present[k.key] = 1; });
  Object.keys(units).forEach(function (k) { var e = units[k]; if (e && e.by === 'person' && e.t && !present[k]) orphans.push({ t: e.t, words: words(k) }); });
  var items = missing.map(function (k, i) { return { id: i + 1, key: k.key, kind: k.kind, names: k.names, previous: orphans.length ? earlierOf(k.key, orphans) : '' }; });
  var all = SL.chunks(items), allowed = Math.min(all.length, LIMITS.callsPerRequest, room);
  all.slice(allowed).forEach(function (c) { out.left += c.length; });
  var queue = all.slice(0, allowed), deadlineAt = Date.now() + llm.LIMITS.budgetMs, view = viewOf(lang, langsOf(data)[lang]);
  var onUsage = H.aiUsageRecorder(fb, eventId, 'site-translate'), user = activity.actorOf(decoded);
  function next() {
    var chunk = queue.shift();
    if (!chunk) return Promise.resolve();
    /* too little time left for an answer: not asked, not paid for */
    if (deadlineAt - Date.now() < 20000) { out.left += chunk.length; return next(); }
    out.calls++;
    var prompt = SL.buildPrompt({ from: mainOf(data), to: view, event: { name: data.name }, items: chunk, names: src.protect });
    return llm.callJson(prompt, SL.SCHEMA, { route: 'site-translate', eventId: eventId, user: user, deadlineAt: deadlineAt, onUsage: onUsage }).then(function (r) {
      if (!r || r.error || !r.parsed) { out.failed += chunk.length; if (!out.failure) out.failure = r || { error: 'ETB2B AI did not answer.', code: 'ai-unavailable', status: 502 }; return; }
      var read = SL.readAnswer(r.parsed, chunk, { names: src.protect });
      Object.assign(out.entries, read.entries);
      out.refused = out.refused.concat(read.refused);
    }).then(next);
  }
  var lanes = [];
  for (var n = 0; n < LIMITS.atOnce; n++) lanes.push(next());
  return Promise.all(lanes).then(function () {
    if (!out.calls) return out;
    return H.eventDocRef(fb, eventId).update({ siteLangAi: { day: budget.day, calls: budget.used + out.calls } }).then(function () { return out; }, function (err) {
      console.error('api-lang: the translation calls of ' + eventId + ' could not be counted — ' + (err && err.message));
      return out;
    });
  });
}
/* what a translation run did, in a sentence for the person */
function toldOf(name, t, stillMissing) {
  var n = Object.keys(t.entries).length, parts = [];
  parts.push(n ? n + (n === 1 ? ' text' : ' texts') + ' translated into ' + name + '.' : 'Nothing new was translated.');
  var kept = t.refused.length + t.failed + t.left;
  if (kept) parts.push(kept + (kept === 1 ? ' text is' : ' texts are') + ' still in the main language' +
    (t.left ? ' (a long site is translated in parts: press “Translate what changed” to go on)' : t.failed ? ' (ETB2B AI did not answer for them: press “Translate what changed” to try again)' : ' (ETB2B AI’s wording changed a name or a number, so it was not used: write them yourself, or try again)') + '.');
  void stillMissing;
  return parts.join(' ');
}
/* the entries a run made, into the dictionary: only where there is none (a person's words, or an earlier
   translation, are never written over) */
function fill(entries) {
  return function (units) {
    var n = 0, now = new Date().toISOString();
    Object.keys(entries).forEach(function (k) {
      if (has(units, k) && units[k] && units[k].t) return;
      units[k] = { t: entries[k], by: 'ai', at: now }; n++;
    });
    return n;
  };
}

/* ---------- GET /api/event/site/languages ---------- */
function summaryOf(eventId, code, rec, st, data) {
  var v = viewOf(code, rec), live = data.published === true && rec.published === true;
  return { code: code, name: v.name, native: v.native, dir: v.dir, version: +rec.version || 0, updatedAt: rec.updatedAt || null, updatedBy: rec.updatedBy || '',
    total: st ? st.total : null, translated: st ? st.translated : null, changed: st ? st.missing.length : null, corrected: st ? st.corrected : null,
    published: live, publishedVersion: live ? +rec.publishedVersion || 0 : 0, livePath: live ? H.publicPathOf(eventId) + '/' + code : null,
    previewPath: '/preview/' + eventId + '?lang=' + code,
    pending: rec.approval && rec.approval.id ? { id: rec.approval.id, toVersion: +rec.approval.toVersion || 0, requestedBy: rec.approval.requestedBy || '', reviewPath: reviewPathOf(eventId, code, rec.approval.id) } : null };
}
function reviewPathOf(eventId, lang, id) { return '/review.html?event=' + encodeURIComponent(eventId) + '&request=' + encodeURIComponent(id) + '&lang=' + encodeURIComponent(lang); }
function handleList(req, res) {
  H.withAdmin(req, res, function (fb) {
    var eventId = H.eventIdOr400(res, H.queryOf(req).get('eventId'));
    if (!eventId) return;
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var langs = langsOf(data), codes = Object.keys(langs).sort(), main = mainOf(data);
      var saved = !!H.siteVersionOf(data);
      var src = codes.length && saved ? sourceOf(fb, eventId, data).then(null, function (err) {
        console.error('api-lang: the texts of ' + eventId + ' could not be read — ' + (err && err.message)); return null;
      }) : Promise.resolve(null);
      return Promise.all([src, H.approvalsConfig(fb), Promise.all(codes.map(function (c) { return readDict(fb, dictPath(eventId, c)); }))]).then(function (r) {
        sendJson(res, 200, { eventId: eventId, on: true, siteSaved: saved, sitePublished: data.published === true,
          main: { code: main.code, name: main.name, native: main.native },
          choices: SL.choices(main.code).filter(function (c) { return !langs[c.code]; }),
          languages: codes.map(function (c, i) { return summaryOf(eventId, c, langs[c], r[0] ? statusOf(r[0].keys, r[2][i].units) : null, data); }),
          approvalRequired: r[1].required });
      });
    }).catch(function (err) { H.sendFailure(res, 'languages', err, 'The site’s languages could not be loaded. Please try again.'); });
  });
}

/* ---------- POST /api/event/site/language: add a language, translated in one go ---------- */
function handleAdd(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.tiny, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId);
    if (!eventId) return;
    var asked = String(body.lang == null ? '' : body.lang).trim().slice(0, 40);
    if (!asked) return sendJson(res, 400, { error: 'Choose a language to add.', field: 'lang' });
    var want = SL.langOf(asked);
    if (!want) return sendJson(res, 400, { error: 'ETB2B does not know a language called “' + asked + '” yet. Check the spelling, or ask the team to add it.', code: 'language-unknown', field: 'lang' });
    var lang = want.code, actor = activity.actorOf(decoded), ref = H.eventDocRef(fb, eventId), now = new Date().toISOString(), made = false;
    H.loadLiveEvent(fb, eventId).then(function (data) {
      if (lang === mainOf(data).code) throw H.httpError(409, 'The site is already written in ' + want.name + '.', { code: 'language-is-main' });
      if (langsOf(data)[lang]) throw H.httpError(409, 'This site is already in ' + want.name + '.', { code: 'language-exists', lang: lang });
      return sourceOf(fb, eventId, data).then(function (src) {
        /* a page of the site at that address ("/e/<id>/hi") would be hidden by the language */
        return sitePagesOf(fb, eventId).then(function (slugs) {
          if (slugs.indexOf(lang) !== -1) throw H.httpError(409, 'A page of this site is at “/' + lang + '”, which is the address ' + want.name + ' needs. Rename that page first.', { code: 'language-page-clash' });
          var rec = { name: want.name, native: want.native, dir: want.dir, version: 0, addedAt: now, addedBy: actor, updatedAt: now, updatedBy: actor };
          /* the record first: a language is there from the moment it is asked for, and never added twice */
          return fb.db.runTransaction(function (tx) {
            return tx.get(ref).then(function (snap) {
              var cur = snap.exists ? snap.data() : {};
              if (langsOf(cur)[lang]) throw H.httpError(409, 'This site is already in ' + want.name + '.', { code: 'language-exists', lang: lang });
              var w = {}; w['siteLanguages.' + lang] = rec;
              w.siteLanguagesRemoved = removedOf(cur).filter(function (c) { return c !== lang; });
              tx.update(ref, w);
            });
          }).then(function () {
            made = true;
            /* a language taken off and added again finds its words as they were: only what is new is translated */
            return readDict(fb, dictPath(eventId, lang));
          }).then(function (d) {
            /* "type the words myself" (byHand), or someone not given ETB2B AI: the language is added and nothing is asked */
            var byHand = body.byHand === true || !!(decoded && decoded.access && !H.accessControl.sectionOk(decoded.access, 'ai'));
            if (byHand) {
              return saveDict(fb, eventId, lang, actor, function () { return 0; }).then(function (saved) {
                var after = statusOf(src.keys, saved.units);
                activity.logActivity(fb, eventId, decoded, 'site-saved', want.name + ' added, to be translated by hand (' + after.translated + ' of ' + after.total + ' texts translated)', { area: 'site', version: saved.version });
                sendJson(res, 200, { lang: lang, name: want.name, native: want.native, dir: want.dir, version: saved.version, byHand: true,
                  total: after.total, translated: after.translated, changed: after.missing.length, calls: 0, refused: 0, failed: 0, left: 0,
                  message: want.name + ' is added. Its texts are still in the main language: write them in ' + want.name + ', or press “Translate what changed”.', previewPath: '/preview/' + eventId + '?lang=' + lang });
              });
            }
            var st = statusOf(src.keys, d.units), withRec = Object.assign({}, data, { siteLanguages: Object.assign({}, langsOf(data), (function () { var o = {}; o[lang] = rec; return o; })()) });
            return translate(fb, decoded, eventId, withRec, lang, st.missing, d.units, src).then(function (t) {
              /* ETB2B AI answered nothing at all: the language is not added, and its failure is said as every AI failure is */
              if (t.calls && !Object.keys(t.entries).length && t.failure && !d.found) {
                var w = {}; w['siteLanguages.' + lang] = H.fieldDelete();
                return ref.update(w).then(function () { made = false; H.sendAiFailure(res, t.failure); });
              }
              return saveDict(fb, eventId, lang, actor, fill(t.entries)).then(function (saved) {
                var after = statusOf(src.keys, saved.units);
                activity.logActivity(fb, eventId, decoded, 'site-saved', want.name + ' added: ' + after.translated + ' of ' + after.total + ' texts translated by ETB2B AI (version ' + saved.version + ' of ' + want.name + ')', { area: 'site', version: saved.version });
                sendJson(res, 200, { lang: lang, name: want.name, native: want.native, dir: want.dir, version: saved.version,
                  total: after.total, translated: after.translated, changed: after.missing.length, calls: t.calls,
                  refused: t.refused.length, failed: t.failed, left: t.left, message: toldOf(want.name, t), previewPath: '/preview/' + eventId + '?lang=' + lang });
              });
            });
          });
        });
      });
    }).catch(function (err) {
      /* the guard said no before anything was translated: the language is not left behind, empty */
      var undo = made && err && (err.status === 429) ? (function () { var w = {}; w['siteLanguages.' + lang] = H.fieldDelete(); return ref.update(w).then(null, function () {}); })() : Promise.resolve();
      undo.then(function () { H.sendFailure(res, 'language add', err, 'The language could not be added. Please try again.'); });
    });
  });
}
/* the slugs of the saved site's internal pages ([] for a one-page site, or when it cannot be read) */
function sitePagesOf(fb, eventId) {
  return H.readObject(fb, H.sitePath(eventId, 'page.html')).then(function (html) {
    return html == null ? [] : sitePages.readPages(html, H.TOKEN_KIT).map(function (p) { return p.slug; });
  }, function () { return []; });
}

/* ---------- POST /api/event/site/language/translate: "Translate what changed" ---------- */
function handleTranslate(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.tiny, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId), lang = eventId ? langOr400(res, body.lang) : '';
    if (!eventId || !lang) return;
    var actor = activity.actorOf(decoded);
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var rec = langsOf(data)[lang];
      if (!rec) throw noSuchLanguage(lang);
      var name = viewOf(lang, rec).name;
      return Promise.all([sourceOf(fb, eventId, data), readDict(fb, dictPath(eventId, lang))]).then(function (r) {
        var src = r[0], st = statusOf(src.keys, r[1].units);
        if (!st.missing.length) return sendJson(res, 200, { lang: lang, version: +rec.version || 0, total: st.total, translated: st.translated, changed: 0, calls: 0, refused: 0, failed: 0, left: 0, message: 'Every text is translated already.' });
        return translate(fb, decoded, eventId, data, lang, st.missing, r[1].units, src).then(function (t) {
          if (!Object.keys(t.entries).length && t.failure) return H.sendAiFailure(res, t.failure);
          return saveDict(fb, eventId, lang, actor, fill(t.entries)).then(function (saved) {
            var after = statusOf(src.keys, saved.units);
            if (saved.changed) activity.logActivity(fb, eventId, decoded, 'site-saved', name + ': ' + saved.changed + (saved.changed === 1 ? ' text' : ' texts') + ' translated by ETB2B AI (version ' + saved.version + ' of ' + name + ')', { area: 'site', version: saved.version });
            sendJson(res, 200, { lang: lang, version: saved.version, total: after.total, translated: after.translated, changed: after.missing.length, calls: t.calls,
              refused: t.refused.length, failed: t.failed, left: t.left, message: toldOf(name, t) });
          });
        });
      });
    }).catch(function (err) { H.sendFailure(res, 'language translate', err, 'The texts could not be translated. Please try again.'); });
  });
}

/* ---------- GET /api/event/site/language: every text with its translation ---------- */
var KIND_LABEL = { text: '', form: 'Form', title: 'Browser tab', alt: 'Picture description', placeholder: 'Hint in a form box', 'aria-label': 'Spoken name', value: 'Button', content: 'Search and sharing',
  'data-rv-form-title': 'Form heading', 'data-rv-form-note': 'Form introduction' };
function handleGet(req, res) {
  H.withAdmin(req, res, function (fb) {
    var qs = H.queryOf(req), eventId = H.eventIdOr400(res, qs.get('eventId')), lang = eventId ? langOr400(res, qs.get('lang')) : '';
    if (!eventId || !lang) return;
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var rec = langsOf(data)[lang];
      if (!rec) throw noSuchLanguage(lang);
      return Promise.all([sourceOf(fb, eventId, data), readDict(fb, dictPath(eventId, lang)), H.approvalsConfig(fb)]).then(function (r) {
        var st = statusOf(r[0].keys, r[1].units), main = mainOf(data);
        sendJson(res, 200, Object.assign(summaryOf(eventId, lang, rec, st, data), {
          eventId: eventId, main: { code: main.code, name: main.name }, sitePublished: data.published === true, approvalRequired: r[2].required,
          units: r[0].keys.map(function (k) {
            var e = has(r[1].units, k.key) ? r[1].units[k.key] : null, t = e && typeof e.t === 'string' ? e.t : '';
            return { key: k.key, text: t, by: t ? (e.by === 'person' ? 'person' : 'ai') : '', state: t ? 'ok' : 'changed', what: KIND_LABEL[k.kind] || '', section: k.section || '', count: k.count };
          }) }));
      });
    }).catch(function (err) { H.sendFailure(res, 'language get', err, 'The translation could not be loaded. Please try again.'); });
  });
}

/* ---------- PUT /api/event/site/language: a person's corrections ---------- */
function handlePut(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.ai, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId), lang = eventId ? langOr400(res, body.lang) : '';
    if (!eventId || !lang) return;
    if (!Array.isArray(body.changes) || !body.changes.length) return sendJson(res, 400, { error: 'There is nothing to save ("changes").' });
    if (body.changes.length > LIMITS.changes) return sendJson(res, 400, { error: 'That is more than ' + LIMITS.changes + ' texts at once. Save them in parts.' });
    var changes = [], bad = null;
    body.changes.forEach(function (c) {
      if (bad) return;
      if (!isObj(c) || typeof c.key !== 'string' || !c.key.trim() || c.key.length > 6000 || typeof c.text !== 'string') { bad = { error: 'A change is not readable: each needs the text ("key") and its translation ("text").' }; return; }
      var text = c.text.replace(/[ \t\r\n\f]+/g, ' ').trim();
      var why = text ? SL.validate(c.key, text, { by: 'person' }) : '';
      if (why) { bad = { error: 'One translation could not be kept (' + why + '): “' + SL.plainOf(c.key).slice(0, 80) + '”.', code: 'translation-refused', key: c.key }; return; }
      changes.push({ key: c.key, text: text });
    });
    if (bad) return sendJson(res, 400, bad);
    var actor = activity.actorOf(decoded);
    H.loadLiveEvent(fb, eventId).then(function (data) {
      var rec = langsOf(data)[lang];
      if (!rec) throw noSuchLanguage(lang);
      var name = viewOf(lang, rec).name, now = new Date().toISOString();
      return saveDict(fb, eventId, lang, actor, function (units) {
        var n = 0;
        changes.forEach(function (c) {
          var cur = has(units, c.key) ? units[c.key] : null;
          /* '' puts the text back to the main language's words (it then counts as not translated) */
          if (!c.text) { if (cur) { delete units[c.key]; n++; } return; }
          if (cur && cur.t === c.text) return;
          units[c.key] = { t: c.text, by: 'person', at: now, who: actor }; n++;
        });
        return n;
      }).then(function (saved) {
        if (saved.changed) activity.logActivity(fb, eventId, decoded, 'site-saved', name + ': ' + saved.changed + (saved.changed === 1 ? ' text' : ' texts') + ' corrected (version ' + saved.version + ' of ' + name + ')', { area: 'site', version: saved.version });
        sendJson(res, 200, { lang: lang, version: saved.version, changed: saved.changed, unchanged: !saved.changed, updatedAt: saved.updatedAt || rec.updatedAt || null, previewPath: '/preview/' + eventId + '?lang=' + lang });
      });
    }).catch(function (err) { H.sendFailure(res, 'language save', err, 'The translation could not be saved. Please try again.'); });
  });
}

/* ---------- POST /api/event/site/language/remove ----------
   Its address then leads to the main language (handlePublicLang). A language that is live is taken off by an
   approver only, as the site itself is taken offline. Its words are kept in storage: added again, it finds them. */
function handleRemove(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.tiny, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId), lang = eventId ? langOr400(res, body.lang) : '';
    if (!eventId || !lang) return;
    var actor = activity.actorOf(decoded), ref = H.eventDocRef(fb, eventId);
    Promise.all([H.loadLiveEvent(fb, eventId), H.approvalsConfig(fb)]).then(function (r) {
      var data = r[0], rec = langsOf(data)[lang];
      if (!rec) throw noSuchLanguage(lang);
      var name = viewOf(lang, rec).name, wasLive = rec.published === true;
      var why = wasLive ? require('./access').notAnApprover(r[1].approvers, actor, 'remove a language that is live') : '';
      if (why) throw H.httpError(403, why, { code: 'not-an-approver' });
      var w = {}; w['siteLanguages.' + lang] = H.fieldDelete();
      w.siteLanguagesRemoved = removedOf(data).filter(function (c) { return c !== lang; }).concat([lang]);
      return ref.update(w).then(function () {
        H.forgetCachedPage(eventId);
        var chores = [fb.bucket.file(liveDictPath(eventId, lang)).delete().then(null, function () {})];
        if (rec.approval && rec.approval.id) chores.push(ref.collection('langApprovals').doc(String(rec.approval.id)).update({ status: 'superseded', decidedBy: actor, decidedAt: new Date().toISOString(), decisionNote: name + ' was removed from the site.' }).then(null, function () {}));
        return Promise.all(chores);
      }).then(function () {
        activity.logActivity(fb, eventId, decoded, wasLive ? 'unpublished' : 'site-saved', name + ' removed from the site' + (wasLive ? ': its address now leads to the main language' : ''), { area: wasLive ? 'publishing' : 'site' });
        sendJson(res, 200, { ok: true, lang: lang, wasLive: wasLive });
      });
    }).catch(function (err) { H.sendFailure(res, 'language remove', err, 'The language could not be removed. Please try again.'); });
  });
}

/* ---------- approval, per language ----------
   The same rule as the site's own (approvalsConfig, whyNotApprover): an Approver or Admin decides, never the person
   who asked, saved the words or asked again unless that is allowed, and where approval is switched off the language
   goes live at once. */
function publishLang(fb, decoded, eventId, lang, rec, version, how, extra) {
  var actor = activity.actorOf(decoded), now = new Date().toISOString(), name = viewOf(lang, rec).name;
  return H.readObject(fb, dictVersionPath(eventId, lang, version)).then(function (text) {
    return text != null ? text : (+rec.version === version ? H.readObject(fb, dictPath(eventId, lang)) : null);
  }).then(function (text) {
    if (text == null) throw H.httpError(409, 'Version ' + version + ' of ' + name + ' is no longer stored. Save it again and send a new request.', { code: 'version-missing' });
    return H.saveObject(fb, liveDictPath(eventId, lang), text, JSON_TYPE);
  }).then(function () {
    var w = Object.assign({}, extra || {}), p = 'siteLanguages.' + lang + '.';
    w[p + 'published'] = true; w[p + 'publishedVersion'] = version; w[p + 'publishedAt'] = now; w[p + 'publishedBy'] = actor; w[p + 'approval'] = H.fieldDelete();
    return H.eventDocRef(fb, eventId).update(w);
  }).then(function () {
    H.forgetCachedPage(eventId);
    activity.logActivity(fb, eventId, decoded, 'published', name + ': version ' + version + ' is live at ' + H.publicPathOf(eventId) + '/' + lang + (how === 'direct' ? '' : ', approved by ' + actor), { area: 'publishing', version: version });
    return { publishedPath: H.publicPathOf(eventId) + '/' + lang, publishedUrl: H.publicBaseFor(null, '') + H.publicPathOf(eventId) + '/' + lang, publishedAt: now, publishedVersion: version };
  });
}
/* what a version of the dictionary changes against the one that is live: [{ key, before, after, by }] */
function dictChanges(liveUnits, nextUnits, keys) {
  var items = [], seen = {};
  function row(k) {
    if (seen[k]) return; seen[k] = 1;
    var a = has(liveUnits, k) && liveUnits[k] ? String(liveUnits[k].t || '') : '', e = has(nextUnits, k) ? nextUnits[k] : null, b = e ? String(e.t || '') : '';
    if (a !== b) items.push({ key: SL.plainOf(k).slice(0, 300), before: SL.plainOf(a).slice(0, 300), after: SL.plainOf(b).slice(0, 300), by: e && e.by === 'person' ? 'person' : b ? 'ai' : '' });
  }
  /* the texts the site shows, in page order; then what else changed */
  keys.forEach(function (k) { row(k.key); });
  return items;
}
function handleRequest(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.tiny, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId), lang = eventId ? langOr400(res, body.lang) : '';
    if (!eventId || !lang) return;
    var note = String(body.note || '').trim().slice(0, 1000), actor = activity.actorOf(decoded), now = new Date().toISOString(), ref = H.eventDocRef(fb, eventId);
    Promise.all([H.loadLiveEvent(fb, eventId), H.approvalsConfig(fb)]).then(function (r) {
      var data = r[0], cfg = r[1], rec = langsOf(data)[lang];
      if (!rec) throw noSuchLanguage(lang);
      var name = viewOf(lang, rec).name, version = +rec.version || 0, liveVersion = rec.published === true ? +rec.publishedVersion || 0 : 0;
      if (!version) throw H.httpError(409, 'Nothing of ' + name + ' is saved yet: there is nothing to send for approval.', { code: 'language-not-saved' });
      if (data.published !== true) throw H.httpError(409, 'The site itself is not live yet. Send the site for approval first; ' + name + ' can go live once it is.', { code: 'site-not-live' });
      if (liveVersion === version) throw H.httpError(409, name + ' is already live as it is saved: there is nothing new to publish.', { code: 'nothing-to-publish' });
      if (!cfg.required) {
        return publishLang(fb, decoded, eventId, lang, rec, version, 'direct').then(function (out) { sendJson(res, 200, Object.assign({ status: 'published', lang: lang, published: true }, out)); });
      }
      return Promise.all([readDict(fb, liveDictPath(eventId, lang)), readDict(fb, dictVersionPath(eventId, lang, version)).then(function (d) { return d.found ? d : readDict(fb, dictPath(eventId, lang)); }),
        sourceOf(fb, eventId, data)]).then(function (x) {
        var st = statusOf(x[2].keys, x[1].units), items = dictChanges(liveVersion ? x[0].units : {}, x[1].units, x[2].keys);
        var summary = name + ': ' + (!liveVersion ? 'going live for the first time, ' + st.translated + ' of ' + st.total + ' texts translated' : items.length + (items.length === 1 ? ' text changed' : ' texts changed')) +
          (st.missing.length ? '; ' + st.missing.length + ' still in the main language' : '');
        var doc = { status: 'pending', eventId: eventId, lang: lang, langName: name, updatedAt: now, fromVersion: liveVersion, toVersion: version, firstPublish: !liveVersion, note: note,
          summary: summary, count: items.length, items: items.slice(0, LIMITS.listed), total: st.total, translated: st.translated, untranslated: st.missing.length, corrected: st.corrected,
          /* who saved the words being sent (the language's last save), so they cannot approve them either (whyNotApprover) */
          contributors: rec.updatedBy ? [String(rec.updatedBy)] : [] };
        var pendingId = rec.approval && rec.approval.id, col = ref.collection('langApprovals');
        var target = pendingId ? col.doc(String(pendingId)) : col.doc();
        return (pendingId ? target.get() : Promise.resolve(null)).then(function (snap) {
          var open = snap && snap.exists && snap.data().status === 'pending';
          if (!open) { target = col.doc(); doc.requestedBy = actor; doc.requestedAt = now; }
          else {
            doc.requestedBy = snap.data().requestedBy; doc.requestedAt = snap.data().requestedAt; doc.resubmittedBy = actor;
            /* a request sent again keeps who saved the words it had before */
            (Array.isArray(snap.data().contributors) ? snap.data().contributors : []).forEach(function (p) { if (p && doc.contributors.indexOf(p) === -1) doc.contributors.push(p); });
          }
          return target.set(doc, { merge: true }).then(function () {
            var w = {}; w['siteLanguages.' + lang + '.approval'] = { id: target.id, toVersion: version, requestedBy: doc.requestedBy, requestedAt: doc.requestedAt, updatedAt: now };
            return ref.update(w);
          }).then(function () {
            activity.logActivity(fb, eventId, decoded, 'approval-requested', summary + ' (version ' + version + ' of ' + name + ')' + (open ? ' (request updated)' : ''), { approvalId: target.id, version: version });
            var reviewPath = reviewPathOf(eventId, lang, target.id);
            sendJson(res, 200, { id: target.id, status: 'pending', lang: lang, toVersion: version, fromVersion: liveVersion, summary: summary, updated: !!open, reviewPath: reviewPath, reviewUrl: H.cmsOriginFor(req, body.origin) + reviewPath });
          });
        });
      });
    }).catch(function (err) { H.sendFailure(res, 'language approval request', err, 'The language could not be sent for approval. Please try again.'); });
  });
}
function requestView(id, d) {
  return { id: id, status: d.status, lang: d.lang, langName: d.langName || '', requestedBy: d.requestedBy || '', requestedAt: d.requestedAt || null, updatedAt: d.updatedAt || null,
    fromVersion: d.fromVersion || 0, toVersion: d.toVersion || 0, firstPublish: d.firstPublish === true, note: d.note || '', summary: d.summary || '',
    items: d.items || [], count: d.count || 0, total: d.total || 0, translated: d.translated || 0, untranslated: d.untranslated || 0, corrected: d.corrected || 0,
    decidedBy: d.decidedBy || '', decidedAt: d.decidedAt || null, decisionNote: d.decisionNote || '',
    contributors: Array.isArray(d.contributors) ? d.contributors : [], resubmittedBy: d.resubmittedBy || '' };
}
function handleApprovalGet(req, res) {
  H.withAdmin(req, res, function (fb, decoded) {
    var qs = H.queryOf(req), eventId = H.eventIdOr400(res, qs.get('eventId')), lang = eventId ? langOr400(res, qs.get('lang')) : '';
    if (!eventId || !lang) return;
    var id = String(qs.get('id') || '').trim(), ref = H.eventDocRef(fb, eventId);
    if (id && !/^[A-Za-z0-9]{6,40}$/.test(id)) return sendJson(res, 400, { error: 'A valid request id is required.' });
    Promise.all([H.loadLiveEvent(fb, eventId), H.approvalsConfig(fb)]).then(function (r) {
      var data = r[0], cfg = r[1], rec = langsOf(data)[lang] || null, view = viewOf(lang, rec);
      var wanted = id || (rec && rec.approval && rec.approval.id) || '';
      return (wanted ? ref.collection('langApprovals').doc(String(wanted)).get() : Promise.resolve(null)).then(function (snap) {
        var request = snap && snap.exists && snap.data().lang === lang ? requestView(snap.id, snap.data()) : null;
        var gone = request && request.status === 'pending' && !rec ? view.name + ' was removed from the site, so there is nothing left to approve.' : '';
        var why = request ? (gone || H.whyNotApprover(cfg, activity.actorOf(decoded), request)) : '';
        var live = data.published === true && !!rec && rec.published === true, mainLive = data.published === true ? +data.publishedVersion || 0 : 0;
        sendJson(res, 200, { eventId: eventId, name: data.name || eventId, me: activity.actorOf(decoded),
          lang: { code: lang, name: view.name, native: view.native, dir: view.dir },
          published: live, publishedVersion: live ? +rec.publishedVersion || 0 : 0, livePath: live ? H.publicPathOf(eventId) + '/' + lang : null,
          mainLivePath: data.published === true ? H.publicPathOf(eventId) : null,
          /* the proposed words on the page that is live: what approving puts at the language's address */
          proposedPath: request ? '/preview/' + eventId + '?' + (mainLive ? 'version=' + mainLive + '&' : '') + 'lang=' + lang + '&lv=' + request.toVersion + '&frame=1' : null,
          request: request, canDecide: !!request && request.status === 'pending' && !why, whyNot: why,
          approvers: cfg.approvers, allowSelf: cfg.allowSelf, required: cfg.required });
      });
    }).catch(function (err) { H.sendFailure(res, 'language approval get', err, 'The request could not be loaded. Please try again.'); });
  });
}
function handleDecide(req, res) {
  H.withAdminBody(req, res, H.BODY_LIMITS.tiny, function (fb, decoded, body) {
    var eventId = H.eventIdOr400(res, body.eventId);
    if (!eventId) return;
    var id = String(body.id || '').trim(), decision = body.decision, note = String(body.note || '').trim().slice(0, 1000);
    if (!/^[A-Za-z0-9]{6,40}$/.test(id)) return sendJson(res, 400, { error: 'A valid request id is required.' });
    if (decision !== 'approve' && decision !== 'reject') return sendJson(res, 400, { error: '"decision" must be "approve" or "reject".' });
    if (decision === 'reject' && !note) return sendJson(res, 400, { error: 'Say why, so the person who made the changes knows what to fix.', field: 'note' });
    var actor = activity.actorOf(decoded), now = new Date().toISOString(), ref = H.eventDocRef(fb, eventId), reqRef = ref.collection('langApprovals').doc(id);
    Promise.all([H.loadLiveEvent(fb, eventId), reqRef.get(), H.approvalsConfig(fb)]).then(function (r) {
      var data = r[0], snap = r[1], cfg = r[2];
      if (!snap.exists) throw H.httpError(404, 'That request does not exist.', { code: 'request-not-found' });
      var request = snap.data(), lang = String(request.lang || ''), rec = langsOf(data)[lang], name = request.langName || lang;
      if (request.status !== 'pending') throw H.httpError(409, 'This request was already ' + (request.status === 'superseded' ? 'closed' : request.status) + (request.decidedBy ? ' by ' + request.decidedBy : '') + '.', { code: 'request-closed' });
      var why = H.whyNotApprover(cfg, actor, request);
      if (why) throw H.httpError(403, why, { code: 'not-an-approver' });
      var closed = { decidedBy: actor, decidedAt: now, decisionNote: note };
      if (!rec) {
        return reqRef.update(Object.assign({ status: 'superseded' }, closed, { decisionNote: name + ' was removed from the site.' })).then(function () {
          throw H.httpError(409, name + ' was removed from the site, so this request was closed.', { code: 'request-stale' });
        });
      }
      var clear = {}; clear['siteLanguages.' + lang + '.approval'] = H.fieldDelete();
      if (decision === 'reject') {
        return reqRef.update(Object.assign({ status: 'rejected' }, closed)).then(function () { return ref.update(clear); }).then(function () {
          activity.logActivity(fb, eventId, decoded, 'rejected', name + ', version ' + request.toVersion + ' — ' + note, { approvalId: id, version: request.toVersion, requestedBy: request.requestedBy });
          sendJson(res, 200, { id: id, status: 'rejected', lang: lang });
        });
      }
      if (data.published !== true) throw H.httpError(409, 'The site itself is not live, so ' + name + ' cannot go live. Publish the site first.', { code: 'site-not-live' });
      return publishLang(fb, decoded, eventId, lang, rec, +request.toVersion || 0, 'approved').then(function (out) {
        return reqRef.update(Object.assign({ status: 'approved' }, closed)).then(function () {
          activity.logActivity(fb, eventId, decoded, 'approved', name + ', version ' + request.toVersion + ' — ' + (request.summary || '') + (note ? ' — “' + note + '”' : ''), { approvalId: id, version: request.toVersion, requestedBy: request.requestedBy });
          sendJson(res, 200, Object.assign({ id: id, status: 'approved', lang: lang }, out));
        });
      });
    }).catch(function (err) { H.sendFailure(res, 'language approval decide', err, 'The decision could not be recorded. Please try again.'); });
  });
}

/* ---------- the pages ---------- */
/* What tells one live state of the event's languages from another (a page kept in memory is kept under it): ''
   while no language is live, so that an event without languages is kept exactly as before. */
function langStamp(data) {
  var langs = langsOf(data), live = Object.keys(langs).filter(function (c) { return langs[c].published === true; }).sort();
  return live.length ? '|langs:' + live.map(function (c) { return c + (+langs[c].publishedVersion || 0); }).join(',') : '';
}
/* The live page of the main language, as served: with the links to its languages and the switch. A site with no
   live language comes back as it came, byte for byte. */
function mainPass(page, data, eventId, slug) {
  var live = publishedLangs(data);
  if (!live.length) return page;
  var main = mainOf(data);
  return SL.langPass(page, { eventId: eventId, current: main.code, main: main, langs: live, mode: 'live', base: H.publicPathOf(eventId), publicBase: H.publicBaseFor(null, ''), slug: slug || '' }, H.TOKEN_KIT);
}
function redirect(res, to) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
/* GET /e/<id>/<code>[/<slug>]. fallback(): what the address meant before languages (an internal page called
   <code>, or no such address) — taken whenever <code> is not one of this event's languages, so that nothing
   else at /e/ changes. A language that was removed, or whose live words cannot be read, leads to the main
   language at the same page. */
function handlePublicLang(req, res, eventId, lang, slug, fallback) {
  var fb = H.getFirebase();
  if (fb.error) return fallback();
  H.liveEventSnap(fb, eventId).then(function (snap) {
    if (H.eventStateOf(snap) !== 'live' || snap.data().published !== true) return fallback();
    var data = snap.data(), rec = langsOf(data)[lang], home = H.publicPathOf(eventId) + (slug ? '/' + encodeURIComponent(slug) : '');
    var query = String(req.url || '').split('#')[0].split('?')[1];
    if (!rec || rec.published !== true) {
      if (removedOf(data).indexOf(lang) !== -1) return redirect(res, home + (query ? '?' + query : ''));
      return fallback();
    }
    var view = viewOf(lang, rec), main = mainOf(data), base = H.publicPathOf(eventId);
    var key = eventId + '|' + (data.publishedVersion || 0) + '|' + (data.publishedAt || '') + '|' + H.heroVideoStamp(data) + '|' + H.siteAfter.cacheKey(data) + langStamp(data) + '|lang:' + lang;
    function finish(source) {
      var page = source;
      if (slug) {
        var chosen = sitePages.SLUG_RE.test(slug) ? H.selectSitePage(source, slug) : { found: false };
        if (!chosen.found) return redirect(res, base + '/' + lang);
        page = chosen.html;
      }
      page = SL.langPass(page, { eventId: eventId, current: lang, main: main, langs: publishedLangs(data), mode: 'live', base: base, publicBase: H.publicBaseFor(null, ''), slug: slug || '' }, H.TOKEN_KIT);
      send(H.cachePage(key + '|at:' + (slug || ''), page));
    }
    function send(entry) {
      if (entry.noindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      H.sendHtml(req, res, 200, entry.html, H.LIVE_PAGE_CACHE_CONTROL, entry.packed);
    }
    var done = H.cachedPage(key + '|at:' + (slug || ''));
    if (done) return send(done);
    var kept = H.cachedPage(key);
    if (kept) return finish(kept.source);
    return Promise.all([H.readObject(fb, H.publishedObjectPath(eventId)), readDict(fb, liveDictPath(eventId, lang))]).then(function (r) {
      /* a site published before versions were kept is not served in languages; nor a language whose words are gone */
      if (r[0] == null || !r[1].found || !data.publishedVersion) return redirect(res, home);
      return H.livePageAsServed(fb, eventId, data, r[0], {}).then(function (page) {
        var out = SL.apply(page, r[1].units, H.TOKEN_KIT, { lang: lang }).html;
        out = sitePages.setPageLinks(out, base + '/' + lang, H.TOKEN_KIT);
        finish(H.cachePage(key, out).source);
      });
    });
  }).catch(function (err) {
    console.error('api-lang: /e/' + eventId + '/' + lang + ' failed — ' + (err && err.stack || err));
    H.sendHtml(req, res, 502, H.messagePage('This page is temporarily unavailable', 'Please try again in a few minutes.'), 'no-store');
  });
}
/* /preview/<id>?lang=<code>[&lv=<n>]: the page the preview made, in that language — the staged dictionary, or its
   version <n> (what a reviewer is shown). A language the event does not have leaves the page as it is.
   -> Promise<page> */
function previewPass(fb, req, eventId, data, page, slug, share) {
  var qs = H.queryOf(req), lang = String(qs.get('lang') || '').toLowerCase(), rec = SL.CODE_RE.test(lang) ? langsOf(data)[lang] : null;
  /* a shareable preview link (share-preview.js, share = { base: '/s/<token>' }): the switch links stay under the
     link's own address, and of the query only ?lang= is read — never staged, version, draft, frame or lv */
  var pvBase = share && share.base ? String(share.base) : '/preview/' + eventId;
  var keep = share ? '' : ['staged', 'version', 'draft', 'frame'].map(function (k) { return qs.get(k) ? k + '=' + encodeURIComponent(qs.get(k)) : ''; }).filter(Boolean).join('&');
  if (!rec) {
    /* the main language's page (no ?lang=, or a language the event does not have): the same switch as a language's
       page carries, the main language marked, so that there is a way back to a language. Not inside a frame of
       the product's own (frame=1); a site with no language is left as it is. */
    var all = langsOf(data), codes = Object.keys(all).sort(), main0 = mainOf(data);
    if (!codes.length || (!share && qs.get('frame') === '1')) return Promise.resolve(page);
    try {
      return Promise.resolve(SL.langPass(page, { eventId: eventId, current: main0.code, main: main0, langs: codes.map(function (c) { return viewOf(c, all[c]); }),
        mode: 'preview', base: pvBase, publicBase: '', query: keep, slug: slug || '' }, H.TOKEN_KIT));
    } catch (err) {
      console.error('api-lang: the language switch of ' + eventId + ' could not be added to a preview — ' + (err && err.message));
      return Promise.resolve(page);
    }
  }
  var lv = share ? 0 : parseInt(qs.get('lv'), 10);
  return readDict(fb, lv > 0 ? dictVersionPath(eventId, lang, lv) : dictPath(eventId, lang)).then(function (d) {
    var langs = langsOf(data);
    var out = SL.apply(page, d.units, H.TOKEN_KIT, { lang: lang }).html;
    return SL.langPass(out, { eventId: eventId, current: lang, main: mainOf(data), langs: Object.keys(langs).sort().map(function (c) { return viewOf(c, langs[c]); }),
      mode: 'preview', base: pvBase, publicBase: '', query: keep, slug: slug || '' }, H.TOKEN_KIT);
  }, function (err) {
    console.error('api-lang: the ' + lang + ' words of ' + eventId + ' could not be read for a preview — ' + (err && err.message));
    return page;
  });
}
/* the sitemap's lines for an event's live languages (and each one's internal pages) */
function sitemapEntries(e, base, eventId, lastmod) {
  var out = [], langs = langsOf(e);
  Object.keys(langs).sort().forEach(function (c) {
    var rec = langs[c];
    if (rec.published !== true) return;
    var at = typeof rec.publishedAt === 'string' && rec.publishedAt > lastmod ? rec.publishedAt : lastmod;
    out.push({ loc: base + H.publicPathOf(eventId) + '/' + c, lastmod: at });
    (Array.isArray(e.publishedPages) ? e.publishedPages : []).forEach(function (p) {
      if (p && typeof p.slug === 'string' && sitePages.SLUG_RE.test(p.slug) && p.slug !== sitePages.HOME) out.push({ loc: base + H.publicPathOf(eventId) + '/' + c + '/' + p.slug, lastmod: at });
    });
  });
  return out;
}
/* The check before Publish: one line per language that has texts changed since they were translated.
   -> Promise<[item]>, never rejecting; [] for an event without languages */
function checkItems(fb, eventId, data) {
  var langs = langsOf(data), codes = Object.keys(langs).sort();
  if (!codes.length || !H.siteVersionOf(data)) return Promise.resolve([]);
  return Promise.all([sourceOf(fb, eventId, data), Promise.all(codes.map(function (c) { return readDict(fb, dictPath(eventId, c)); }))]).then(function (r) {
    var items = [], main = mainOf(data), tpl = (data.site && data.site.templateId) || data.templateId || '';
    codes.forEach(function (c, i) {
      var st = statusOf(r[0].keys, r[1][i].units), n = st.missing.length, name = viewOf(c, langs[c]).name;
      if (!n) return;
      items.push({ code: 'language-' + c, level: 'info', title: name + ': ' + n + (n === 1 ? ' text has' : ' texts have') + ' changed since ' + (n === 1 ? 'it was' : 'they were') + ' translated',
        lines: st.missing.slice(0, 5).map(function (k) { return '“' + SL.plainOf(k.key).slice(0, 70) + '”' + (k.section ? ' — ' + k.section : ''); }).concat(n > 5 ? ['… and ' + (n - 5) + ' more'] : []),
        hint: 'On the ' + name + ' site ' + (n === 1 ? 'it shows' : 'they show') + ' in ' + main.name + ' until translated. In the site editor, open ' + name + ' and press “Translate what changed”.',
        fix: [{ href: '/custom_editor.html?event=' + encodeURIComponent(eventId) + (tpl ? '&template=' + encodeURIComponent(tpl) : '') + '&lang=' + c, label: 'Open ' + name + ' in the site editor' }] });
    });
    return items;
  }).then(null, function (err) {
    console.error('api-lang: the languages of ' + eventId + ' could not be checked — ' + (err && err.message));
    return [];
  });
}

module.exports = { wire: wire, LIMITS: LIMITS,
  handleList: handleList, handleAdd: handleAdd, handleTranslate: handleTranslate, handleGet: handleGet, handlePut: handlePut, handleRemove: handleRemove,
  handleRequest: handleRequest, handleApprovalGet: handleApprovalGet, handleDecide: handleDecide,
  handlePublicLang: handlePublicLang, previewPass: previewPass, mainPass: mainPass, langStamp: langStamp, sitemapEntries: sitemapEntries, checkItems: checkItems,
  /* for the tests and the QA harness: a language's version put live, as an approval does it */
  _testHooks: { publishLang: publishLang, langsOf: langsOf } };
