/* node tools/change-section.js --event <id> --section <key> --file <section.html> [--css <section.css>]
                                [--why "<a short sentence>"] [--write] [--owner-yes]

   Changes one section of an event's saved site everywhere it is kept, in one go (functions/lib/site-section.js
   changeSection — the same code a server-side repair uses): the saved page, the editor's saved state, the staged
   page, the stored section of an AI-designed site, and a new version with its line in the history. Before this, a
   fix made by hand reached some of these and not others, and a later step brought the old words back (Cyber
   Premier League 2027's banner, Dec 2026).
     --section  the section's id (its data-rv-section in the saved page: hero, nav, footer, sec-3…)
     --file     the section's new markup: one element. Its section marks are kept from the page.
     --css      the section's own stylesheet, when it changes too; left out, the stylesheet stays as it is.
     --why      why it is changed, for the history and the activity log (needed with --write).
   Without --write nothing is written: it says what would change in each place. The live site is never touched —
   after --write the new version goes live the usual way (sent for approval, published).
   --owner-yes  an event whose id does not start with "qa-" is somebody's real site: it is refused unless the owner
          has said yes to this change, and this is passed.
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
function arg(name) { var i = args.indexOf(name); return i !== -1 && args[i + 1] && args[i + 1].indexOf('--') !== 0 ? args[i + 1].trim() : ''; }
const EVENT = arg('--event');
const SECTION = arg('--section');
const FILE = arg('--file');
const CSS = arg('--css');
const WHY = arg('--why');
const WRITE = args.indexOf('--write') !== -1;
const OWNER_YES = args.indexOf('--owner-yes') !== -1;
const WHO = 'tools/change-section.js';

/* What the command line asks for, or why it is refused -> { error } | { html, css } */
function readAsk() {
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(EVENT) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(SECTION) || !FILE) {
    return { usage: true, error: 'usage: node tools/change-section.js --event <id> --section <key> --file <section.html> [--css <section.css>] [--why "<why>"] [--write] [--owner-yes]' };
  }
  if (!/^qa-/.test(EVENT) && !OWNER_YES) {
    return { error: '"' + EVENT + '" is not a test event (its id does not start with "qa-"): refusing, even for a dry run — pass --owner-yes once the owner has said yes to this change' };
  }
  if (WRITE && !WHY) return { error: '--write needs --why "<a short sentence>": it is what the history says about this change' };
  var html, css = null;
  try { html = fs.readFileSync(FILE, 'utf8'); } catch (e) { return { error: 'the file ' + FILE + ' could not be read' }; }
  if (!html.trim()) return { error: 'the file ' + FILE + ' is empty' };
  if (CSS) { try { css = fs.readFileSync(CSS, 'utf8'); } catch (e) { return { error: 'the file ' + CSS + ' could not be read' }; } }
  return { html: html.trim(), css: css };
}

const WORDS = { page: 'saved page', state: 'editor’s saved state', staged: 'staged page', stored: 'stored section' };
function say(out, written) {
  out.places.forEach(function (p) {
    var what = p.state === 'changed' ? (written ? 'changed' : 'would change') + ' (' + p.was + ' -> ' + p.now + ' letters)' : p.state === 'same' ? 'already as asked' : 'none kept';
    console.log('  ' + (WORDS[p.place] + ':').padEnd(24) + what + (p.note ? ' — ' + p.note : ''));
  });
}

async function main() {
  const ask = readAsk();
  if (ask.error) { console.error(ask.usage ? ask.error : 'change-section: ' + ask.error); process.exit(2); }
  const { getFirebase } = require('../functions/lib/firebase');
  const siteSection = require('../functions/lib/site-section');
  const fb = getFirebase();
  if (fb.error) throw new Error('Firebase: ' + fb.error);
  const change = ask.css != null ? { html: ask.html, css: ask.css } : ask.html;

  /* always worked out first, with nothing written */
  const dry = await siteSection.changeSection(fb, EVENT, SECTION, change, { dry: true });
  console.log(EVENT + ', section "' + SECTION + '": saved version ' + dry.was + (dry.published ? ', version ' + dry.publishedVersion + ' is live' : ', not published'));
  say(dry, false);
  if (dry.unchanged) { console.log('every place already holds this section as asked: nothing to change.'); return; }
  if (!WRITE) { console.log('nothing written (a dry run). To write it: add --write --why "<a short sentence>"'); return; }

  const out = await siteSection.changeSection(fb, EVENT, SECTION, change, { who: WHO, why: WHY });
  console.log('written:');
  say(out, true);
  if (out.version !== out.was) {
    console.log('saved as version ' + out.version + ' (' + (out.summary || 'no visible change') + '), with its line in the history. /preview/' + EVENT + '?staged=1 shows it.');
    console.log('the live site is not changed' + (out.published ? ' (version ' + out.publishedVersion + ' stays live until this one is approved and published)' : '') + '.');
  } else {
    console.log('no new version: ' + (out.summary || 'the page and the editor’s state were already as asked') + '.');
  }
}

if (require.main === module) {
  main().then(function () { process.exit(0); }, function (err) { console.error('change-section: ' + (err && err.message)); process.exit(1); });
}
module.exports = { readAsk: readAsk };
