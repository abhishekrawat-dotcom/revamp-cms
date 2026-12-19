/* node tools/mark-dummy-event.js <eventId> [<eventId> …]            -> says what it would change, writes nothing
   node tools/mark-dummy-event.js <eventId> [<eventId> …] --apply    -> marks each as a dummy event
   node tools/mark-dummy-event.js <eventId> … --real --apply         -> takes the mark off again

   A dummy event is one the owner says is not a real event (a placeholder made to try the product). Its site stays
   live for anyone with the address; search engines are asked not to list it (noindex on the live page) and
   /sitemap.xml leaves it out (lib/site-checks.js isDummy, noindexReason). The sitemap is kept for ten minutes, so
   it follows within that time; the live page follows at once.

   Writes, on events/<eventId>: dummy (true, or the field removed), and one line in the event's activity log, by
   "platform". Nothing else: not the site, not its versions, not updatedAt. An id that is not a live event is
   refused and left alone. The server never sets this mark by itself and no page of the product does: it is the
   owner's decision, made here.

   Credentials: the main checkout's tools/.env.local (FIREBASE_*, as for tools/serve.js), never printed. */
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const lib = path.join(REPO, 'functions', 'lib');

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

/* what to do with one event's record: { write: true|false, why } — a pure rule, tested in mark-dummy-event.test.js */
function planFor(data, wantDummy) {
  if (!data) return { write: false, why: 'no such event' };
  if (data.deletedAt) return { write: false, why: 'it is deleted' };
  var is = data.dummy === true;
  if (is === wantDummy) return { write: false, why: wantDummy ? 'already marked as a dummy event' : 'not marked as a dummy event' };
  return { write: true, why: wantDummy ? 'will be marked as a dummy event' : 'the dummy mark will be taken off' };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.indexOf('--apply') >= 0, real = args.indexOf('--real') >= 0;
  const ids = args.filter(function (a) { return a.slice(0, 2) !== '--'; });
  if (!ids.length) { console.error('Give the event ids (the last part of the site address, /e/<id>).'); process.exit(2); }
  loadEnv();
  const fb = require(path.join(lib, 'firebase.js')).getFirebase();
  if (fb.error) { console.error('Could not reach the database: ' + fb.error); process.exit(2); }
  const { logActivity } = require(path.join(lib, 'activity.js'));
  const admin = require(require.resolve('firebase-admin', { paths: [path.join(REPO, 'functions')] }));
  for (const id of ids) {
    const ref = fb.db.collection('events').doc(id);
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    const plan = planFor(data, !real);
    console.log(id + (data && data.name ? ' (' + data.name + ')' : '') + ': ' + plan.why + (plan.write && !apply ? ' — add --apply to do it' : ''));
    if (!plan.write || !apply) continue;
    await ref.update({ dummy: real ? admin.firestore.FieldValue.delete() : true });
    await logActivity(fb, id, 'platform', 'updated', real ? 'No longer marked as a dummy event: search engines may list its site again'
      : 'Marked as a dummy event: its site stays live, search engines are asked not to list it and the sitemap leaves it out',
      { area: 'event', fields: [{ field: 'dummy', before: real ? 'true' : '', after: real ? '' : 'true' }] });
    console.log('  done');
  }
}

module.exports = { planFor: planFor };
if (require.main === module) main().then(function () { process.exit(process.exitCode || 0); }, function (err) { console.error(err && err.stack || err); process.exit(1); });
