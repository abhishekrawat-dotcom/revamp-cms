/* The ledger of AI calls: one Firestore document for every model call the platform makes, written as it happens (the
   owner, 15 Dec 2026: "can you create an API usage section which will record my API consumption in realtime"). Read by
   lib/ai-usage.js (GET /api/ai-usage, api-usage.html, the owner only).

     record(line)                  the one way in: the line claude.js and gemini.js logCall() write to the server log,
                                   written down as a document too. Fire-and-forget: it is never awaited by the call,
                                   never throws, never slows or fails a request, and does nothing at all where there is
                                   no database (unit tests, a computer without the Firebase settings).
     docOf(line, atIso, where)     -> the document for one log line, or null for a line that is not a model call that was
                                   sent (attempts 0: no key, no time left — nothing reached the provider). The backfill
                                   (tools/ai-usage-backfill.js) builds its documents with this too.
     callsCol(), monthsCol()       the collections' names (AI_CALLS_COL_PREFIX=qa on a test server: qa-aiCalls, …)
     istDay(iso)                   -> 'YYYY-MM-DD', the day in India
     whereNow()                    'live' on Cloud Run (App Hosting sets K_SERVICE), else 'local'
     idFor(atIso)                  -> a document id that sorts by time ("20261215T101530123Z-1a2b3c4d")

   THE DOCUMENT (aiCalls/{id}; server-only: firestore.rules lets no browser read or write anything)
     at            ISO time the call ended (UTC, toISOString)     day        the IST day of `at`
     provider      'claude' | 'gemini'                            model      the model asked ('' when the log did not say)
     kind          'json' (words) | 'image' (a picture)           route      the step that asked (llm.js PROFILES' names)
     eventId, user what the call was labelled with ('' when none)
     inputTokens   Claude: prompt + cache tokens; Gemini: prompt tokens
     outputTokens  Claude: output (thinking is billed as output and counted in it); Gemini: answer + thinking
     pictures      1 for a picture Gemini made, else 0 (gemini.js bill(): pictures are counted, not priced)
     usd           Claude: what the call cost at Anthropic's list prices (claude.js costUsd); null when unpriced —
                   always null for Gemini: no Gemini price is kept here, so none is invented
     ms, attempts, mode (Claude: 'strict' | 'plain')
     ok, code      true and 'ok', or false and the failure code. A failed call can still have been billed (an answer cut
                   off, a refused strict request): its tokens and cost are recorded as they were counted
     where         'live' (Cloud Run), 'local' (a computer: tools/serve.js, a script, the QA harness) or 'log' (copied
                   from the server log by the backfill)
   aiCallMonths/{YYYY-MM}: a month that has ended, added up once (lib/ai-usage.js), so "All recorded" does not read
   every call again. */
'use strict';

var crypto = require('crypto');

var IST_MS = 330 * 60000;
var WARN_EVERY_MS = 10 * 60 * 1000;
var warnedAt = 0;
/* for the tests: a stand-in database (record() writes to it), or null */
var testDb = null;

function prefix() { return String(process.env.AI_CALLS_COL_PREFIX || '').replace(/[^a-z0-9]/gi, '').toLowerCase(); }
function callsCol() { var p = prefix(); return p ? p + '-aiCalls' : 'aiCalls'; }
function monthsCol() { var p = prefix(); return p ? p + '-aiCallMonths' : 'aiCallMonths'; }
function whereNow() { return process.env.K_SERVICE ? 'live' : 'local'; }

function isoOf(v) {
  var t = v instanceof Date ? v.getTime() : Date.parse(String(v || ''));
  return isFinite(t) ? new Date(t).toISOString() : '';
}
function istDay(iso) {
  var t = Date.parse(String(iso || ''));
  return isFinite(t) ? new Date(t + IST_MS).toISOString().slice(0, 10) : '';
}
function idFor(atIso) {
  return String(atIso || '').replace(/[-:.]/g, '').replace(/[^0-9TZ]/g, '').slice(0, 19) + '-' + crypto.randomBytes(4).toString('hex');
}
function num(v) { v = Number(v); return isFinite(v) && v > 0 ? Math.round(v) : 0; }
function str(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max); }

function docOf(line, atIso, where) {
  if (!line || typeof line !== 'object') return null;
  var provider = line.at === 'claude' || line.at === 'gemini' ? line.at : '';
  if (!provider || !(Number(line.attempts) > 0)) return null;
  var at = isoOf(atIso);
  if (!at) return null;
  var code = str(line.code || 'ok', 40) || 'ok';
  var ok = code === 'ok';
  var kind = line.kind === 'image' ? 'image' : 'json';
  var usd = provider === 'claude' && typeof line.costUsd === 'number' && isFinite(line.costUsd) && line.costUsd >= 0
    ? Math.round(line.costUsd * 1e6) / 1e6 : null;
  return {
    at: at, day: istDay(at), provider: provider, model: str(line.model, 80), kind: kind,
    route: str(line.route, 60), eventId: str(line.eventId, 120), user: str(line.user, 160),
    inputTokens: num(line.promptTokens) + num(line.cacheTokens),
    outputTokens: num(line.outputTokens) + (provider === 'gemini' ? num(line.thoughtTokens) : 0),
    pictures: provider === 'gemini' && kind === 'image' && ok ? 1 : 0,
    usd: usd, ms: num(line.ms), attempts: num(line.attempts), mode: str(line.mode, 20),
    ok: ok, code: code, where: where === 'live' || where === 'log' ? where : 'local'
  };
}

function warn(err) {
  var now = Date.now();
  if (now - warnedAt < WARN_EVERY_MS) return;
  warnedAt = now;
  try { console.error('ai-ledger: an AI call could not be written to ' + callsCol() + ' — ' + String((err && err.message) || err).slice(0, 300) + ' (said at most every 10 minutes)'); } catch (e) { /* nothing */ }
}
/* the database, without setting it up: only where this server has one (FIREBASE_STORAGE_BUCKET is set on App Hosting
   and by tools/.env.local; a unit test has none, and its stand-in Firebase is never written to by this) */
function database() {
  if (testDb) return testDb;
  if (!process.env.FIREBASE_STORAGE_BUCKET) return null;
  var fb = require('./firebase').getFirebase();
  return fb && !fb.error && fb.db ? fb.db : null;
}
function write(doc) {
  try {
    var db = database();
    if (!db) return;
    Promise.resolve().then(function () { return db.collection(callsCol()).doc(idFor(doc.at)).set(doc); }).catch(warn);
  } catch (err) { warn(err); }
}
function record(line) {
  try {
    if (!testDb && !process.env.FIREBASE_STORAGE_BUCKET) return;
    var doc = docOf(line, new Date(), whereNow());
    if (!doc) return;
    /* after the call's own work: nothing here runs before its answer is handed back */
    setImmediate(write, doc);
  } catch (err) { warn(err); }
}

module.exports = {
  record: record, docOf: docOf, callsCol: callsCol, monthsCol: monthsCol, istDay: istDay, isoOf: isoOf, whereNow: whereNow, idFor: idFor,
  _test: { setDb: function (db) { testDb = db || null; warnedAt = 0; } }
};
