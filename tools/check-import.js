/* node tools/check-import.js --event <id> [--origin <app origin>] [--out <folder>] [--json]
   node tools/check-import.js --import imp-<id> [...]
   node tools/check-import.js --list [--all]

   "Does the copy look like the original?" for an imported event (or an import by itself): the same check that runs
   after every Lovable import (lovable-scraper-service/look-check.js), run here with this machine's Chrome, so an
   import made before the check existed can be checked too. READ-ONLY: it reads the event, its import's record and
   its saved site, and writes nothing to Firestore or Storage.
     --event   the copy compared is the event's site as last saved (when it uses its import; else the import itself,
               as the site editor builds it), shown as /preview/ shows it, without the ribbon or the editor's tools
     --import  the import itself, as the site editor builds it
     --origin  where the copy's runtime, fonts and pictures are loaded from (default: the app's public address; a
               local server, e.g. http://localhost:8407, to see this checkout's runtime)
     --out     a folder for the result (result.json) and the pairs of screens of each difference (sheet.html)
     --json    the whole result on stdout
     --list    the checks kept with the imports (imports/<id>.lookCheck), newest first: the ones with differences
               (--all: every one), so problems are seen without anyone opening the sites
   Credentials: the main checkout's tools/.env.local (FIREBASE_* as for tools/serve.js), never printed — or run it
   as node -r ~/.revamp-cms-qa/qa/qa-lib.js tools/check-import.js … */
'use strict';
const fs = require('fs');
const path = require('path');

(function loadLocalEnv() {
  var file = path.join(__dirname, '.env.local');
  if (!fs.existsSync(file)) return;
  fs.readFileSync(file, 'utf8').split('\n').forEach(function (line) {
    var m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  });
})();

const args = process.argv.slice(2);
function arg(name) { var i = args.indexOf(name); return i !== -1 && args[i + 1] ? args[i + 1].trim() : ''; }
const EVENT = arg('--event');
const IMPORT = arg('--import').replace(/^imported-/, '');
const ORIGIN = (arg('--origin') || '').replace(/\/+$/, '');
const OUT = arg('--out');
const JSON_OUT = args.indexOf('--json') !== -1;
const LIST = args.indexOf('--list') !== -1;
const ALL = args.indexOf('--all') !== -1;
if (!LIST && (!!EVENT === !!IMPORT || (EVENT && !/^[a-z0-9][a-z0-9-]{0,99}$/.test(EVENT)) || (IMPORT && !/^[a-z0-9][a-z0-9-]{0,59}$/.test(IMPORT)) ||
    (ORIGIN && !/^https?:\/\/[^/\s]+$/.test(ORIGIN)))) {
  console.error('usage: node tools/check-import.js --event <id> | --import imp-<id>  [--origin <app origin>] [--out <folder>] [--json]\n' +
    '       node tools/check-import.js --list [--all]');
  process.exit(2);
}

const { getFirebase } = require('../functions/lib/firebase');
const api = require('../functions/lib/api');
const lookCheckApi = require('../functions/lib/api-look-check');
const importStore = require('../functions/lib/import-store');
const publicBase = require('../functions/lib/public-base');
const look = require('../lovable-scraper-service/look-check');

function driver() {
  var tries = [process.env.RV_PUPPETEER, 'puppeteer-core', 'puppeteer', path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer-core')].filter(Boolean);
  for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e) { /* next */ } }
  return null;
}
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } })[0];

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/* the pairs of screens, one difference after another, for a person to look at */
function sheet(result, title) {
  var rows = result.differences.map(function (d) {
    var pics = (d.shots || []).map(function (s) {
      return '<figure><figcaption>' + esc(s.size) + ', screen ' + (s.k + 1) + ' — original | copy</figcaption><img src="' + s.original + '"><img src="' + s.copy + '"></figure>';
    }).join('');
    return '<li><p>' + esc(d.words) + '</p>' + pics + '</li>';
  }).join('');
  var all = Object.keys(result.screens || {}).map(function (sn) {
    return '<h2>Every screen, ' + esc(sn) + ' (original | copy)</h2>' + result.screens[sn].map(function (s) {
      return '<figure><figcaption>screen ' + (s.k + 1) + '</figcaption><img src="' + s.original + '"><img src="' + s.copy + '"></figure>';
    }).join('');
  }).join('');
  return '<!DOCTYPE html><meta charset="utf-8"><title>' + esc(title) + '</title><style>body{font:15px system-ui,sans-serif;margin:24px;color:#1b1d21}' +
    'h1{font-size:20px}li{margin:0 0 22px}figure{display:inline-block;margin:6px 14px 0 0;vertical-align:top}figcaption{font-size:12px;color:#5b6270}' +
    'img{border:1px solid #c9ced8;margin-right:4px;vertical-align:top}</style><h1>' + esc(title) + ': ' + esc(result.title) + '</h1><ol>' + rows + '</ol>' +
    all + '<pre>' + esc(JSON.stringify(result.numbers, null, 1)) + '</pre>';
}

async function list(fb) {
  const snap = await fb.db.collection(importStore.COLLECTION).get();
  const rows = [];
  snap.forEach(function (d) {
    var x = d.data() || {}, lc = x.lookCheck;
    if (!lc || (!ALL && !(lc.status === 'done' && !lc.same) && lc.status !== 'failed')) return;
    rows.push({ id: d.id, url: x.sourceUrl || '', lc: lc, at: lc.checkedAt || lc.failedAt || lc.startedAt || '' });
  });
  rows.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
  rows.forEach(function (r) {
    console.log(r.at.slice(0, 16) + '  ' + r.id + '  ' + r.url);
    if (r.lc.status !== 'done') console.log('    ' + r.lc.status + (r.lc.reason ? ' (' + r.lc.reason + ')' : ''));
    else { console.log('    ' + r.lc.title); (r.lc.words || []).forEach(function (w) { console.log('    - ' + w); }); }
  });
  if (!rows.length) console.log(ALL ? 'No import has been checked yet.' : 'No kept check found a difference.');
}

(async function main() {
  const fb = getFirebase();
  if (fb.error) throw new Error('Firebase: ' + fb.error);
  if (LIST) return list(fb);
  lookCheckApi.wire(api._testHooks.lookCheckHelpers());

  var importId = IMPORT, eventData = null;
  if (EVENT) {
    const snap = await fb.db.collection('events').doc(EVENT).get();
    if (!snap.exists) throw new Error('no event ' + EVENT);
    eventData = snap.data();
    const tpl = String((eventData.site && eventData.site.templateId) || eventData.templateId || '');
    if (!/^imported-/.test(tpl)) throw new Error(EVENT + ' does not use an imported design (its template is ' + (tpl || 'none') + ')');
    importId = tpl.slice(9);
  }
  const rec = await importStore.readRecord(fb, importId);
  if (!rec.data || rec.data.importStatus === 'failed' || !rec.data.sourceUrl) throw new Error('import ' + importId + ' is not there, failed, or has no original address');

  const copy = await lookCheckApi.copyPage(fb, importId, rec.data, EVENT || '', null);
  const at = (ORIGIN || publicBase.HOSTED_ORIGIN) + '/preview/' + encodeURIComponent(copy.eventId || ('import-' + importId));
  const puppeteer = driver();
  if (!puppeteer || !CHROME) throw new Error('no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER)');
  console.error('checking ' + (EVENT || importId) + ': ' + rec.data.sourceUrl + ' against ' + (copy.from === 'saved' ? 'the saved site (version ' + copy.version + ')' : 'the import as the editor builds it') + ' …');
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 180000,
    args: ['--no-first-run', '--hide-scrollbars', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  var result;
  try {
    result = await look.runLookCheck(browser, { original: rec.data.sourceUrl, copy: { html: copy.html, at: at }, deadlineAt: Date.now() + 8 * 60 * 1000,
      hidden: lookCheckApi.hiddenLabels(rec.data), allScreens: !!OUT, log: function (t) { console.error('  ' + t); } });
  } finally { await browser.close(); }
  result.original = rec.data.sourceUrl;
  result.copyFrom = copy.from;

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true });
    var kept = Object.assign({}, result);
    delete kept.screens;
    fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(kept, null, 1));
    fs.writeFileSync(path.join(OUT, 'sheet.html'), sheet(result, EVENT || importId));
  }
  delete result.screens;
  if (JSON_OUT) { console.log(JSON.stringify(result, null, 1)); return; }
  console.log((EVENT || importId) + ': ' + result.title + (result.partial ? ' (partly: time ran out)' : '') + '  [' + Math.round(result.ms / 1000) + ' s]');
  result.differences.forEach(function (d) { console.log('  - ' + d.words); });
  Object.keys(result.numbers).forEach(function (k) {
    var n = result.numbers[k];
    console.log('  ' + k + ': height ' + n.original.height + ' / ' + n.copy.height + ', width ' + n.original.width + ' / ' + n.copy.width +
      ', headings ' + n.original.headings + ' / ' + n.copy.headings + ', pictures ' + n.original.pictures + ' / ' + n.copy.pictures +
      ', screens ' + n.stops + ' (blank ' + n.blankStops.length + ', different ' + n.differentStops.length + ')');
  });
  if (OUT) console.log('  pictures: ' + path.join(OUT, 'sheet.html'));
})().then(function () { process.exit(0); }, function (err) { console.error('check-import: ' + (err && (err.stack || err.message))); process.exit(1); });
