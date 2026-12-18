/* node tools/reimport-lovable.js --event <id> [--url <lovable url>] [--html <captured.html>] [--dry]
   node tools/reimport-lovable.js --event <id> --set-template <templateId>          (put a template back)

   Imports an event's Lovable site again, with today's capture (lovable-scraper-service capturePage: every tab's
   content, every FAQ answer, the top bar's scrolled look…), and points the event at the new import. For an event
   created from a Lovable URL whose site has NOT been saved yet: its page is still the import itself, so a new
   import loses nothing. An event with a saved or published site is refused — its page is the owner's work now.
     - the capture runs on this machine's Chrome (puppeteer-core: RV_PUPPETEER / CHROME_PATH, else the usual
       places), the same code the scraper service runs; --html uses a capture made already;
     - the new import gets a new id (imports/<new id>, its files under events/import-<new id>/): the old one stays
       as it was, so putting the
       event back is one command (printed at the end), and the editor's copy in the owner's browser (kept per
       template) is not mistaken for the new one;
     - what the event has under site/ (the editor previews, and a saved site when there is one) and its staged page
       are kept under events/<id>/site-replaced/<stamp>/ first, the previews removed and the new import written as the
       staged page, so /preview/<id>?draft=1 shows the new import at once. The keeping, the replacing and the putting
       back are lib/import-replace.js's — the same code as the event console's "Import the design again".
   --dry  captures and builds the import in memory, says what it would write, writes nothing.
   --replace-saved  also for an event whose saved site is still the one Create Event saved (version 1, saved
          within two minutes of the event being made, never published): nobody has worked on it, so a new import
          loses nothing (the owner, 20 Nov 2026, on ETDavos Immersions: the import was right but the Lovable site was
          republished after it — "Re-import into this event"). That saved site is kept first (its earlier versions stay where they are) under
          events/<id>/site-replaced/<stamp>/ with the event's site record (event-site.json); then the event uses the
          new import and has no saved site, so the editor builds the page from the import — the owner presses Save.
   --template imported-<id>  use an import made already instead of capturing (with --replace-saved).
   --owner-yes <saved time>  (with --replace-saved) for a site the owner saved after Create Event, still one version
          and never published, when the owner has said yes to replacing it: give the site's saved time exactly as
          the refusal prints it. Only the "saved later" check is lifted, and only for that save: if the site is
          saved again, the time no longer matches and it is refused (the owner, 18 Dec 2026, on CIO Annual Conclave
          2027: the save held no edits — "yes, re-import CIO"). Kept aside first, the same as above.
   node tools/reimport-lovable.js --event <id> --restore-saved <stamp>               (put a replaced site back)
          what the event has now is kept the same way first, so nothing is lost either way.
   Credentials: the main checkout's tools/.env.local (FIREBASE_* as for tools/serve.js), never printed. */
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
const DRY = args.indexOf('--dry') !== -1;
const EVENT = arg('--event');
const URL_ARG = arg('--url');
const HTML_ARG = arg('--html');
const SET_TEMPLATE = arg('--set-template');
const REPLACE = args.indexOf('--replace-saved') !== -1;
const USE_TEMPLATE = arg('--template');
const RESTORE = arg('--restore-saved');
const OWNER_YES = arg('--owner-yes');
if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(EVENT) || (SET_TEMPLATE && !/^imported-[a-z0-9][a-z0-9-]{0,59}$/.test(SET_TEMPLATE)) ||
    (USE_TEMPLATE && (!REPLACE || !/^imported-[a-z0-9][a-z0-9-]{0,59}$/.test(USE_TEMPLATE))) || (RESTORE && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]{8,16}Z$/.test(RESTORE)) ||
    (OWNER_YES && (!REPLACE || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{8,16}Z$/.test(OWNER_YES)))) {
  console.error('usage: node tools/reimport-lovable.js --event <id> [--url <lovable url>] [--html <captured.html>] [--replace-saved [--owner-yes <saved time>] [--template imported-<id>]] [--dry]\n' +
    '       node tools/reimport-lovable.js --event <id> --set-template imported-<import id>\n' +
    '       node tools/reimport-lovable.js --event <id> --restore-saved <stamp>');
  process.exit(2);
}

const { getFirebase } = require('../functions/lib/firebase');
const api = require('../functions/lib/api');
const pictures = require('../functions/lib/pictures');
const importStore = require('../functions/lib/import-store');
const R = require('../functions/lib/import-replace');
const H = api._testHooks;

function driver() {
  var tries = [process.env.RV_PUPPETEER, 'puppeteer-core', 'puppeteer', path.join(process.env.HOME || '', '.revamp-cms-qa', 'node_modules', 'puppeteer-core')].filter(Boolean);
  for (var i = 0; i < tries.length; i++) { try { return require(tries[i]); } catch (e) { /* next */ } }
  return null;
}
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } })[0];

/* -> { html, cookies } (the page's own cookies, as the copier hands them back: lib/api-import.js importRenderedPage) */
async function capture(url) {
  if (HTML_ARG) return { html: fs.readFileSync(HTML_ARG, 'utf8'), cookies: [] };
  const puppeteer = driver();
  if (!puppeteer || !CHROME) throw new Error('no Chrome / puppeteer-core here (set CHROME_PATH and RV_PUPPETEER), or pass --html');
  const scraper = require('../lovable-scraper-service/server.js');
  const bad = await scraper.validateUrl(url);
  if (bad) throw new Error(bad);
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
  try {
    const page = await browser.newPage();
    const html = await scraper.capturePage(page, url);
    return { html: html, cookies: await scraper.siteCookies(page) };
  } finally { await browser.close(); }
}

/* ---------- a saved site kept aside, and put back (--replace-saved, --restore-saved): lib/import-replace.js ---------- */
const FIRST_SAVE_MS = 2 * 60 * 1000;
const WHO = 'tools/reimport-lovable.js';
/* why the saved site is someone's work (so it is not replaced), or '' when it is still the one Create Event saved */
function notUntouched(ev) {
  if (ev.published) return 'it is published';
  var site = ev.site || {}, version = +site.version || 0;
  if (version !== 1) return 'it has ' + version + ' saved versions';
  var made = Date.parse(ev.createdAt || ''), saved = Date.parse(site.updatedAt || '');
  if (!(saved - made >= 0 && saved - made <= FIRST_SAVE_MS)) {
    if (OWNER_YES && OWNER_YES === site.updatedAt) { console.log('saved at ' + site.updatedAt + ', after the event was made: the owner said yes to replacing that save'); return ''; }
    return 'it was saved at ' + site.updatedAt + ', later than when the event was made (' + ev.createdAt + ')' +
      (OWNER_YES ? ' (the owner\'s yes was for the save at ' + OWNER_YES + ': saved again since)' : '');
  }
  return '';
}

async function restoreSite(fb, ref, ev) {
  const kept = await R.readKept(fb, EVENT, RESTORE);
  if (!kept || !R.isImported(kept.templateId)) throw new Error('nothing kept under ' + R.keptPrefix(EVENT, RESTORE));
  if (DRY) { console.log('would keep what ' + EVENT + ' has now, then put back ' + (kept.files || []).length + ' files and ' + (kept.site ? 'site version ' + kept.site.version : 'no saved site') + ' with ' + kept.templateId); return; }
  const out = await R.restoreSite(fb, EVENT, ev, RESTORE, { who: WHO });
  console.log('what ' + EVENT + ' had is kept under ' + R.keptPrefix(EVENT, out.kept));
  console.log('put back: ' + (kept.files || []).length + ' files, ' + (out.version ? 'site version ' + out.version : 'no saved site') + ', template ' + out.templateId + '.');
  console.log('to undo this: node tools/reimport-lovable.js --event ' + EVENT + ' --restore-saved ' + out.kept);
}

function count(html, re) { return (html.replace(/<script\b[\s\S]*?<\/script>/gi, '').match(re) || []).length; }

async function main() {
  const fb = getFirebase();
  if (fb.error) throw new Error('Firebase: ' + fb.error);
  const ref = fb.db.collection('events').doc(EVENT);
  const snap = await ref.get();
  if (!snap.exists) throw new Error('no event "' + EVENT + '"');
  const ev = snap.data();
  const oldTemplate = String(ev.templateId || '');
  if (!/^imported-/.test(oldTemplate)) throw new Error('"' + EVENT + '" was not made from an import (templateId ' + oldTemplate + ')');
  const saved = (ev.site && +ev.site.version) || 0;
  const [pageThere] = await fb.bucket.file('events/' + EVENT + '/site/page.html').exists();
  const published = !!ev.published;
  console.log(EVENT + ': template ' + oldTemplate + ', saved version ' + saved + ', saved page ' + (pageThere ? 'yes' : 'no') + ', published ' + (published ? 'yes' : 'no'));

  if (SET_TEMPLATE) {
    const doc = await importStore.readRecord(fb, SET_TEMPLATE.slice(9));
    if (!doc.data) throw new Error('no import ' + SET_TEMPLATE);
    console.log((DRY ? 'would set' : 'setting') + ' templateId ' + oldTemplate + ' -> ' + SET_TEMPLATE);
    if (!DRY) await ref.update({ templateId: SET_TEMPLATE, updatedAt: new Date().toISOString() });
    return;
  }

  if (RESTORE) return restoreSite(fb, ref, ev);
  if (saved || pageThere || published) {
    if (!REPLACE) throw new Error('"' + EVENT + '" has a saved or published site: its page is the owner\'s work, not the import — refusing (--replace-saved for a site nobody has worked on)');
    const why = notUntouched(ev);
    if (why) throw new Error('"' + EVENT + '": ' + why + ' — its page is someone\'s work, not the import: refusing even with --replace-saved');
    console.log(OWNER_YES ? 'its saved site is kept aside, then replaced' : 'its saved site is still the one Create Event saved: it is kept aside, then replaced');
  }
  if (USE_TEMPLATE) {
    const got = await importStore.readRecord(fb, USE_TEMPLATE.slice(9));
    if (!got.data) throw new Error('no import ' + USE_TEMPLATE);
    if (DRY) { console.log('would keep the saved site aside and set templateId ' + oldTemplate + ' -> ' + USE_TEMPLATE); return; }
    return useImport(fb, ref, ev, oldTemplate, USE_TEMPLATE);
  }
  const oldImport = await importStore.readRecord(fb, oldTemplate.slice(9));
  const url = URL_ARG || (oldImport.data && oldImport.data.sourceUrl) || '';
  if (!/^https?:\/\//.test(url)) throw new Error('no Lovable address: pass --url');
  console.log('capturing ' + url + (HTML_ARG ? ' (from ' + HTML_ARG + ')' : ' on this machine\'s Chrome') + '…');
  const got = await capture(url), raw = got.html;
  console.log('captured ' + raw.length + ' characters: ' + count(raw, /data-rv-tab="/g) + ' tabs, ' + count(raw, /data-rv-tabpanel="/g) + ' tab panels, ' +
    count(raw, /data-rv-scrolled-class=/g) + ' top-bar changes on scroll, ' + count(raw, /aria-expanded=/g) + ' rows that open, ' +
    count(raw, /data-rv-pin=/g) + ' pinned sections');

  const newId = importStore.newImportId();
  let target = fb, store = null;
  if (DRY) {
    store = {};
    target = {
      bucket: { name: fb.bucket.name, file: function (p) { return { save: async function (b) { store[p] = b; }, makePublic: async function () {}, exists: async function () { return [false]; } }; } },
      db: { collection: function () { return { doc: function () { return { get: async function () { return { exists: false }; }, create: async function () {} }; } }; } }
    };
    pictures.storeVariants = async function () {};
  }
  const result = await H.importRenderedPage(target, newId, url, raw, 'tools/reimport-lovable.js', got.cookies);
  if (DRY) {
    const doc = JSON.parse(store['events/import-' + newId + '/sections.json'].toString('utf8'));
    console.log('would write imports/' + newId + ' and events/import-' + newId + '/ (' + Object.keys(store).length + ' files: section.html, sections.json and pictures) with ' +
      doc.sections.length + ' sections: ' + doc.sections.map(function (s) { return s.id; }).join(', '));
    console.log('would set ' + EVENT + ' templateId ' + oldTemplate + ' -> ' + result.templateId + ' (nothing written)');
    return;
  }
  console.log('imported as ' + result.templateId + '.');
  return useImport(fb, ref, ev, oldTemplate, result.templateId);
}

/* the event on an import (lib/import-replace.js useImport): what it has under site/ and its staged page kept aside
   first, its saved site taken off (the editor builds the page from the import), the new import written as the staged
   page so the preview shows it at once */
async function useImport(fb, ref, ev, oldTemplate, templateId) {
  const page = await H.importPageOf(fb, templateId.slice(9)).catch(function (err) { console.log('the new import\'s page could not be built for the preview (' + (err && err.message) + '): the preview shows it once the site is saved'); return null; });
  const out = await R.useImport(fb, EVENT, ev, templateId, { who: WHO, page: page,
    words: 'The site was imported again from Lovable (the page from before is kept)' });
  console.log(EVENT + ' now uses ' + templateId + ' (was ' + oldTemplate + ')' + (ev.site ? ' and has no saved site: the editor builds the page from the import, and the owner presses Save' : '') + '.');
  console.log('what it had is kept under ' + R.keptPrefix(EVENT, out.kept) + (page ? '; /preview/' + EVENT + '?draft=1 shows the new import' : ''));
  console.log('to put it back: node tools/reimport-lovable.js --event ' + EVENT + ' --restore-saved ' + out.kept);
}

main().then(function () { process.exit(0); }, function (err) { console.error('reimport-lovable: ' + (err && err.message)); process.exit(1); });
