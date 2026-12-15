/* node tools/ai-usage-backfill.js <file.json> [--dry-run] [--qa]

   API usage (api-usage.html) shows the AI calls written down as they happen (functions/lib/ai-ledger.js) — from the
   release that started writing them. Every call before that is still in the server log, one JSON line each. This
   copies those lines into the same collection, so the page also shows the days before recording began.

   1. Read the log (the owner runs this; it needs a gcloud sign-in, never this script):
        gcloud logging read 'jsonPayload.at=("claude" OR "gemini")' --project revamp-cms --freshness=31d \
          --format="json(insertId,timestamp,logName,jsonPayload)" > ai-calls-log.json
   2. See what would be written, writing nothing:   node tools/ai-usage-backfill.js ai-calls-log.json --dry-run
   3. Write it:                                     node tools/ai-usage-backfill.js ai-calls-log.json

   What is written: one document per log line, aiCalls/log-<the log entry's insertId>, built the way a live call's is
   (ai-ledger.js docOf) with where: 'log' and the entry's own time. So running it again writes the same documents again
   — nothing is counted twice. A line at or after the first call recorded live (where: 'live') is skipped: from then
   on the live record has it already. A line that is not a model call that was sent (attempts 0) is skipped as the
   live record skips it. The months it adds calls to have their kept total removed (aiCallMonths/<YYYY-MM>), so the
   page adds them up again.

   --dry-run   read the log file and the collection, print what would be written, write nothing
   --qa        the test collections (AI_CALLS_COL_PREFIX=qa: qa-aiCalls, qa-aiCallMonths) — for trying this out

   Credentials: the main checkout's tools/.env.local (FIREBASE_*), as for tools/serve.js; never printed. */
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const lib = path.join(REPO, 'functions', 'lib');
const ledger = require(path.join(lib, 'ai-ledger.js'));

const BATCH = 400;

/* the log entries, as gcloud wrote them: a JSON array (or one entry per line) */
function readEntries(text) {
  var t = String(text || '').trim();
  if (!t) return [];
  if (t.charAt(0) === '[') { var arr = JSON.parse(t); return Array.isArray(arr) ? arr : []; }
  return t.split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return JSON.parse(l); });
}
function docIdOf(insertId) {
  var id = String(insertId || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
  return id ? 'log-' + id : '';
}
function monthOf(day) { return String(day || '').slice(0, 7); }

/* -> { writes: [{ id, doc }], months: [YYYY-MM], skipped: { live, notCall, bad, repeated } } — nothing read or written */
function plan(entries, cutoffIso) {
  var out = { writes: [], months: [], skipped: { live: 0, notCall: 0, bad: 0, repeated: 0 } };
  var seen = Object.create(null), months = Object.create(null);
  (entries || []).forEach(function (e) {
    var line = e && e.jsonPayload;
    var at = ledger.isoOf(e && e.timestamp);
    var id = docIdOf(e && e.insertId);
    if (!line || !at || !id) { out.skipped.bad++; return; }
    if (cutoffIso && at >= cutoffIso) { out.skipped.live++; return; }
    var doc = ledger.docOf(line, at, 'log');
    if (!doc) { out.skipped.notCall++; return; }
    if (seen[id]) { out.skipped.repeated++; return; }
    seen[id] = true;
    months[monthOf(doc.day)] = true;
    out.writes.push({ id: id, doc: doc });
  });
  out.months = Object.keys(months).sort();
  return out;
}

/* the time of the first call recorded live, or '' when none has been: read in order of time, a page at a time, only
   the two fields needed (a query on where = 'live' ordered by time would need an index of its own) */
function firstLiveAt(db, col) {
  function page(after) {
    var q = db.collection(col).orderBy('at').select('at', 'where').limit(500);
    if (after) q = q.startAfter(after);
    return q.get().then(function (snap) {
      for (var i = 0; i < snap.docs.length; i++) {
        var d = snap.docs[i].data() || {};
        if (d.where === 'live') return ledger.isoOf(d.at);
      }
      return snap.docs.length === 500 ? page(snap.docs[snap.docs.length - 1]) : '';
    });
  }
  return page(null);
}

function write(db, col, monthsCol, p) {
  var done = 0;
  function next(i) {
    if (i >= p.writes.length) return Promise.resolve();
    var batch = db.batch();
    p.writes.slice(i, i + BATCH).forEach(function (w) { batch.set(db.collection(col).doc(w.id), w.doc); });
    return batch.commit().then(function () { done = Math.min(p.writes.length, i + BATCH); console.log('  written ' + done + ' of ' + p.writes.length); return next(i + BATCH); });
  }
  return next(0).then(function () {
    return Promise.all(p.months.map(function (m) { return db.collection(monthsCol).doc(m).delete(); }));
  });
}

function loadEnv() {
  /* the env file sits in the main checkout (a worktree has none): look here, then up from .claude/worktrees/<x> */
  const envCandidates = [path.join(REPO, 'tools', '.env.local'), path.join(REPO, '..', '..', '..', 'tools', '.env.local')];
  const envFile = envCandidates.filter(function (f) { return fs.existsSync(f); })[0];
  if (!envFile) { console.error('tools/.env.local not found'); process.exit(2); }
  fs.readFileSync(envFile, 'utf8').split('\n').forEach(function (line) {
    var m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  });
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.indexOf('--dry-run') !== -1;
  const qa = args.indexOf('--qa') !== -1;
  const file = args.filter(function (a) { return a.charAt(0) !== '-'; })[0];
  if (!file || args.some(function (a) { return a.charAt(0) === '-' && a !== '--dry-run' && a !== '--qa'; })) {
    console.error('usage: node tools/ai-usage-backfill.js <file.json> [--dry-run] [--qa]');
    process.exit(2);
  }
  const entries = readEntries(fs.readFileSync(path.resolve(file), 'utf8'));
  if (qa) process.env.AI_CALLS_COL_PREFIX = 'qa';
  loadEnv();
  const fb = require(path.join(lib, 'firebase.js')).getFirebase();
  if (fb.error) { console.error('Firebase: ' + fb.error); process.exit(1); }
  const col = ledger.callsCol(), monthsCol = ledger.monthsCol();
  const cutoff = await firstLiveAt(fb.db, col);
  const p = plan(entries, cutoff);
  var usd = 0, pictures = 0;
  p.writes.forEach(function (w) { if (typeof w.doc.usd === 'number') usd += w.doc.usd; pictures += w.doc.pictures; });
  console.log((dry ? 'DRY RUN — nothing is written. ' : '') + 'Collection ' + col + (cutoff ? '; recorded live since ' + cutoff + ' (lines from then on are skipped)' : '; nothing recorded live yet (every line is copied)'));
  console.log(entries.length + ' log lines: ' + p.writes.length + ' calls to write (Claude $' + (Math.round(usd * 1e4) / 1e4) + ', ' + pictures + ' pictures); skipped ' +
    p.skipped.live + ' already recorded live, ' + p.skipped.notCall + ' not sent (attempts 0), ' + p.skipped.bad + ' unreadable, ' + p.skipped.repeated + ' repeated');
  if (p.writes.length) console.log('From ' + p.writes.reduce(function (a, w) { return w.doc.at < a ? w.doc.at : a; }, p.writes[0].doc.at) + ' to ' + p.writes.reduce(function (a, w) { return w.doc.at > a ? w.doc.at : a; }, p.writes[0].doc.at) +
    '; the kept totals of ' + (p.months.join(', ') || 'no month') + ' are removed so they are added up again');
  if (dry) {
    p.writes.slice(0, 5).forEach(function (w) { console.log('  ' + w.id + ' ' + JSON.stringify(w.doc)); });
    if (p.writes.length > 5) console.log('  …and ' + (p.writes.length - 5) + ' more');
    return;
  }
  await write(fb.db, col, monthsCol, p);
  console.log('Done.');
}

module.exports = { plan: plan, readEntries: readEntries, docIdOf: docIdOf, firstLiveAt: firstLiveAt, write: write };

if (require.main === module) {
  main().then(function () { process.exit(0); }, function (err) { console.error(err && err.stack || err); process.exit(1); });
}
