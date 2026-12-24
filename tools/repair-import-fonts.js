/* node tools/repair-import-fonts.js --event <id> [--event <id> …] | --all [--qa]     [--dry | --write] [--add-lost]
   node tools/repair-import-fonts.js --event <id> --restore <stamp>                    [--dry | --write] [--force]

   One-off repair of the Lovable imports made before 15 Dec 2026 (commit 52db666). Until then the import asked for each
   stylesheet with a plain User-Agent, and Google Fonts answered a plain fetcher with fixed-weight .ttf files — one
   @font-face per weight and style, each a static instance at the default optical size — instead of the variable .woff2
   a browser gets. A page set in a font with an optical-size axis (Source Serif 4, Fraunces…) then drew its large
   headings wider and heavier than the original. Those @font-face blocks were written into the import's own files
   (events/import-<importId>/section.html, sections.json, the old index.html) and copied into every page the event has
   stored since (events/<id>/site/page.html, site/snapshot.json, site/versions/<n>/…, site/drafts/…, staging/index.html,
   published/index.html and the kept copies beside them). This puts the browser's font in their place:

     - which request: the original page's own fonts link. The import wrote the address of each stylesheet on the
       <style data-rv-imported-css="…"> that holds its CSS, so the family's part of that address (its axes, weights
       and styles exactly as the Lovable page asked for them) is asked for again as a browser asks (safeFetch with
       lib/api-import.js STYLESHEET_UA). That is the very request the original page makes in a browser, so the page
       gets the font the original shows — no more, no less: ETDavos asked for Inter without its optical size, and a
       browser is then sent Inter without that axis; asking for every axis would turn its headings into Inter
       Display, unlike the original. Only when the link does not name the family (or cannot be read) is the request
       built from Google Fonts' public family list (fonts.google.com/metadata/fonts): every axis at its full range,
       with italics when the old blocks had any.
     - what changes: exactly the old blocks of that family (every weight and style it had), in each file that has
       them, replaced by the new ones as the import would store them (lib/sanitize.js sanitizeCss, as for every
       imported stylesheet). Every other byte of the file stays as it was: the people's edits are untouched. In a
       .json file the blocks sit inside a JSON string and are replaced written the same way. font-display is kept
       (the new request asks for the display the old blocks had, or none when they had none).
     - checked before anything is written (fail closed): the answer is CSS of @font-face blocks for that family only,
       every file a .woff2 on fonts.gstatic.com, covering every weight and style the old blocks had (italics too),
       with the same font-display. A family whose request fails or does not pass, or whose blocks are not of the
       expected shape in a file, is left as it is there, and the run says so. A file is written whole, in one
       request, and only if it was not saved again since it was read (its generation); a JSON file only if it
       still parses.
     - undo: before a file is written, its content as it was is kept under events/<id>/font-repair/<stamp>/files/<its
       full path> (private), with manifest.json listing each file, its fingerprint before and after and how it was
       stored. --restore <stamp> puts every file back byte for byte — one that was changed again after the repair
       is left alone unless --force.
     - the live page: GET /e/<id> reads events/<id>/published/index.html (lib/api.js handlePublicPage), which is
       repaired here like the other files; each server keeps a page it served for at most a minute (PAGE_CACHE)
       and the hosting's CDN and browsers up to a minute more (lib/api.js LIVE_PAGE_CACHE_CONTROL), so the
       repaired font is live within about a minute or two, with nothing published again. Nothing is republished on purpose: republishing (tools/republish-
       current.js) re-runs today's publish step over the version, which could change more than the font, and is not
       possible for a page published before versions were kept (cio-awards, test-event-5's live version 1).
     - what it cannot reach: a copy of the site kept in someone's browser (editor-store.js). The editor opens it
       instead of the server's only while it holds that person's unsaved changes (or the site was never saved:
       cio-awards, test-event-2); a Save from it brings the old blocks back. Running this again finds and repairs
       them (a second run changes nothing else).

   --add-lost  also adds the families the original's fonts link names that the page has no font for at all. Before the
             import read "&amp;" in a stylesheet address as "&", Google Fonts answered only the link's first family and the
             others were lost (cio-awards, test-event-5, test-event-2: Playfair Display, Inter, JetBrains Mono, Barlow
             Condensed and Barlow lost; their Playfair Display headings are drawn in Source Serif 4, the next font named).
             Each is asked for by the page's own link (its display included) and added after the last @font-face of
             the same <style>; nothing else changes. Off unless named: without it the run lists them.
   --all     every event whose template (or saved site's template) is a Lovable import and which has old fonts; never a
             qa- event unless --qa; events in the bin are listed and left alone (name them with --event).
   --dry     the default: says what it would change, family by family and file by file, writes nothing.
   --write   writes.
   Credentials: the main checkout's tools/.env.local (FIREBASE_* as for tools/serve.js), never printed. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

(function loadLocalEnv() {
  var file = path.join(__dirname, '.env.local');
  if (!fs.existsSync(file)) return;
  fs.readFileSync(file, 'utf8').split('\n').forEach(function (line) {
    var m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  });
})();

const sanitize = require('../functions/lib/sanitize');
const STYLESHEET_UA = require('../functions/lib/api-import').STYLESHEET_UA;

var REPAIR_DIR = 'font-repair';
var TEXT_FILE = /\.(?:html?|json|css)$/i;
var META_URL = 'https://fonts.google.com/metadata/fonts';

/* ---------------------------------------------------------------------------------------------------------------
   Reading the blocks. A file holds its CSS as it is (level 0) or inside a JSON string (level 1: site/snapshot.json,
   sections.json); a block is read at the level it sits at and written back at that level.
   --------------------------------------------------------------------------------------------------------------- */
function decodeAt(raw, level) { var t = raw; for (var i = 0; i < level; i++) t = JSON.parse('"' + t + '"'); return t; }
function encodeAt(text, level) { var t = text; for (var i = 0; i < level; i++) t = JSON.stringify(t).slice(1, -1); return t; }
/* how many JSON string layers a piece of text sits under: -1 when it cannot be read as one */
function levelOf(raw) {
  var t = raw, level = 0;
  while (t.indexOf('\\') !== -1) {
    if (level >= 2 || /[\u0000-\u001f]/.test(t)) return -1;
    try { t = JSON.parse('"' + t + '"'); } catch (e) { return -1; }
    level++;
  }
  return level;
}

var OLD_SRC = /^url\((['"]?)(https:\/\/fonts\.gstatic\.com\/[^'")\s]+\.ttf)\1\)\s*format\((['"])truetype\3\)$/;
var NEW_SRC = /^url\((['"]?)(https:\/\/fonts\.gstatic\.com\/[^'")\s]+\.woff2)\1\)\s*format\((['"])woff2\3\)$/;
var KNOWN = { 'font-family': 1, 'font-style': 1, 'font-weight': 1, 'font-stretch': 1, 'font-display': 1, src: 1, 'unicode-range': 1 };
function unquote(v) { var m = /^(['"])(.*)\1$/.exec(v); return m ? m[2] : v; }

/* one @font-face block's text -> { family, style, weight, stretch, display, src, unicodeRange } or null */
function parseBlock(css) {
  var m = /^@font-face\s*\{([^{}]*)\}$/.exec(css);
  if (!m) return null;
  var out = {}, ok = true;
  m[1].split(';').forEach(function (decl) {
    if (!decl.trim()) return;
    var i = decl.indexOf(':');
    if (i < 0) { ok = false; return; }
    var prop = decl.slice(0, i).trim().toLowerCase(), val = decl.slice(i + 1).trim();
    if (!KNOWN[prop] || out[prop] !== undefined) { ok = false; return; }
    out[prop] = val;
  });
  if (!ok || !out['font-family'] || !out.src) return null;
  return { family: unquote(out['font-family']), style: out['font-style'] || 'normal', weight: out['font-weight'] || '400',
    stretch: out['font-stretch'] || '', display: out['font-display'] || '', src: out.src, unicodeRange: out['unicode-range'] || '' };
}
function familyGuess(css) { var m = /font-family\s*:\s*(['"]?)([^;'"}]+)\1/.exec(css); return m ? m[2].trim() : ''; }

/* every @font-face in a file -> [{ start, end, level, css, info, old, odd }]: old = a fixed-weight Google Fonts block
   understood; odd = one that names a fixed-weight Google Fonts file but is not of the expected shape */
function findBlocks(text, minLevel) {
  var out = [], re = /@font-face/g, m;
  while ((m = re.exec(text))) {
    var open = text.indexOf('{', m.index), close = open < 0 ? -1 : text.indexOf('}', open);
    if (close < 0) break;
    var raw = text.slice(m.index, close + 1);
    var mentionsOld = /fonts\.gstatic\.com[^)'"\\]*\.ttf/.test(raw);
    /* in a .json file the CSS is always inside a string, escaped or not */
    var level = levelOf(raw);
    if (level >= 0 && level < (minLevel || 0)) level = minLevel;
    var css = '';
    try { css = level < 0 ? '' : decodeAt(raw, level); } catch (e) { level = -1; }
    var info = css ? parseBlock(css.replace(/^@font-face\s*/, '@font-face ')) : null;
    var old = !!(info && OLD_SRC.test(info.src) && !info.unicodeRange);
    out.push({ start: m.index, end: close + 1, level: level, css: css, info: info, old: old, odd: mentionsOld && !old,
      family: info ? info.family : familyGuess(css || raw) });
    re.lastIndex = close + 1;
  }
  return out;
}

var BETWEEN = /^(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*$/;
/* the <style> a position sits in, and the stylesheet address the import wrote on it (data-rv-imported-css) */
function linkAt(text, pos, level) {
  var open = text.lastIndexOf('<style', pos);
  if (open < 0 || text.lastIndexOf('</style', pos) > open) return '';
  var end = text.indexOf('>', open);
  if (end < 0 || end > pos) return '';
  var tag;
  try { tag = decodeAt(text.slice(open, end + 1), level); } catch (e) { return ''; }
  var m = /\sdata-rv-imported-css=(["'])([^"']*)\1/.exec(tag);
  if (!m) return '';
  /* the attribute as written (&amp; for &), then the markup's own &amp; as the import read it (lib/api-import.js); a page
     the editor saved escaped it once more (&amp;amp;amp; on trendies-award's saved page): every layer read, as no fonts
     address has "&amp;" in it */
  var href = m[2].replace(/&quot;/g, '"').replace(/&#0*39;|&#x0*27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  for (var i = 0; i < 6 && href.indexOf('&amp;') !== -1; i++) href = href.replace(/&amp;/g, '&');
  return href;
}

/* A file's plan: the runs of old blocks, one per family, each with what it is to be asked for by.
   -> { groups: [{ family, start, end, level, blocks, link }], skipped: [why], strays: n } */
function planText(text, json) {
  var blocks = findBlocks(text, json ? 1 : 0), groups = [], skipped = [], badFamily = {};
  blocks.forEach(function (b) {
    if (b.odd) { badFamily[b.family || '?'] = 1; skipped.push('a block of ' + (b.family ? '"' + b.family + '"' : 'an unknown family') + ' names a fixed-weight file but is not of the expected shape: left as it is'); }
  });
  var cur = null;
  blocks.forEach(function (b) {
    if (!b.old) { cur = null; return; }
    var gapOk = cur && cur.level === b.level && (function () {
      try { return BETWEEN.test(decodeAt(text.slice(cur.end, b.start), b.level)); } catch (e) { return false; }
    })();
    if (cur && gapOk && cur.family === b.family) { cur.end = b.end; cur.blocks.push(b); return; }
    if (!gapOk) cur = null;
    var g = { family: b.family, start: b.start, end: b.end, level: b.level, blocks: [b], run: cur ? cur.run : {} };
    if (g.run[b.family]) g.split = true;          // the family again in the same run, after another family's blocks
    g.run[b.family] = true;
    groups.push(g);
    cur = g;
  });
  var mixed = {};
  groups.forEach(function (g) { if (g.split) mixed[g.family] = 1; });
  Object.keys(mixed).forEach(function (f) { skipped.push('the blocks of "' + f + '" are mixed in with another family\'s: left as they are'); });
  groups = groups.filter(function (g) { return !mixed[g.family] && !badFamily[g.family]; });
  groups.forEach(function (g) {
    delete g.run; delete g.split;
    var d = {};
    g.blocks.forEach(function (b) { d[b.info.display || '(none)'] = 1; });
    g.display = Object.keys(d).length === 1 ? g.blocks[0].info.display : null;
    g.link = linkAt(text, g.start, g.level);
  });
  var ttf = (text.match(/fonts\.gstatic\.com[^)'"\\\s]*\.ttf/g) || []).length;
  var inBlocks = blocks.filter(function (b) { return b.old || b.odd; }).length;
  return { groups: groups.filter(function (g) { if (g.display === null) skipped.push('the blocks of "' + g.family + '" disagree on font-display: left as they are'); return g.display !== null; }),
    skipped: skipped, strays: Math.max(0, ttf - inBlocks) };
}

/* ---------------------------------------------------------------------------------------------------------------
   The new request
   --------------------------------------------------------------------------------------------------------------- */
/* the family's part of a Google Fonts css2 address, as written there (e.g. "Source+Serif+4:opsz,wght@8..60,300;…") */
function specFromLink(href, family) {
  var u;
  try { u = new URL(href); } catch (e) { return ''; }
  if (u.hostname !== 'fonts.googleapis.com' || u.pathname !== '/css2') return '';
  var hit = '';
  u.search.replace(/^\?/, '').split('&').forEach(function (p) {
    if (hit || p.indexOf('family=') !== 0) return;
    var v = p.slice(7), name;
    try { name = decodeURIComponent(v.split(':')[0].replace(/\+/g, ' ')); } catch (e) { return; }
    if (name === family && /^[A-Za-z0-9+%:,.;@ ]+$/.test(v)) hit = v;
  });
  return hit;
}
/* from Google Fonts' family list: every axis at its full range (registered axes first, as the css2 address wants them),
   italics when wanted; a family with no axes by its weights. '' when the family is not listed. */
function specFromMetadata(meta, family, italic) {
  var f = ((meta && meta.familyMetadataList) || []).filter(function (x) { return x.family === family; })[0];
  if (!f) return '';
  var name = family.replace(/ /g, '+');
  var axes = (f.axes || []).slice().sort(function (a, b) {
    var la = a.tag === a.tag.toLowerCase(), lb = b.tag === b.tag.toLowerCase();
    return la !== lb ? (la ? -1 : 1) : (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0);
  });
  if (axes.length) {
    var ranges = axes.map(function (a) { return a.min === a.max ? String(a.min) : a.min + '..' + a.max; }).join(',');
    var tags = axes.map(function (a) { return a.tag; }).join(',');
    return italic ? name + ':ital,' + tags + '@0,' + ranges + ';1,' + ranges : name + ':' + tags + '@' + ranges;
  }
  var keys = Object.keys(f.fonts || {});
  var up = keys.filter(function (k) { return /^\d+$/.test(k); }).map(Number).sort(function (a, b) { return a - b; });
  var it = keys.filter(function (k) { return /^\d+i$/.test(k); }).map(function (k) { return +k.slice(0, -1); }).sort(function (a, b) { return a - b; });
  if (italic && it.length) return name + ':ital,wght@' + up.map(function (w) { return '0,' + w; }).concat(it.map(function (w) { return '1,' + w; })).join(';');
  return up.length === 1 && up[0] === 400 ? name : name + ':wght@' + up.join(';');
}
function requestUrl(spec, display) { return 'https://fonts.googleapis.com/css2?family=' + spec + (display ? '&display=' + encodeURIComponent(display) : ''); }

function weightCovers(range, w) {
  var p = String(range).trim().split(/\s+/).map(Number);
  var n = +w;
  return p.length === 1 ? p[0] === n : (p.length === 2 && n >= p[0] && n <= p[1]);
}
/* Google's answer checked against the old blocks it replaces -> { css } (as the import stores CSS) or { why } */
function checkAnswer(text, family, oldBlocks, display) {
  var css = sanitize.sanitizeCss(String(text || ''));
  if (!css || /<\/?style/i.test(css)) return { why: 'the answer was not a stylesheet' };
  var rest = css.replace(/@font-face\s*\{[^{}]*\}/g, '');
  if (rest.trim()) return { why: 'the answer has more than @font-face blocks' };
  var blocks = findBlocks(css);
  if (!blocks.length) return { why: 'the answer has no @font-face block' };
  for (var i = 0; i < blocks.length; i++) {
    var b = blocks[i].info;
    if (!b || blocks[i].level !== 0) return { why: 'a block of the answer is not of the expected shape' };
    if (b.family !== family) return { why: 'the answer names another family ("' + b.family + '")' };
    if (!NEW_SRC.test(b.src)) return { why: 'the answer is not a .woff2 on fonts.gstatic.com (' + b.src.slice(0, 80) + ')' };
    if ((b.display || '') !== (display || '')) return { why: 'the answer\'s font-display (' + (b.display || 'none') + ') is not the old one (' + (display || 'none') + ')' };
  }
  var missing = oldBlocks.filter(function (o) {
    return !blocks.some(function (n) { return n.info.style === o.info.style && weightCovers(n.info.weight, o.info.weight); });
  }).map(function (o) { return o.info.weight + (o.info.style === 'normal' ? '' : ' ' + o.info.style); });
  if (missing.length) return { why: 'the answer lacks ' + missing.join(', ') };
  return { css: css.replace(/\s+$/, ''), blocks: blocks.length, files: Array.from(new Set(blocks.map(function (b) { return b.info.src; }))).length };
}

/* Families the original's fonts link names that the page has no font for at all: before the import read "&amp;" in a
   stylesheet address as "&" (fixed before 52db666), Google Fonts answered only the link's first family, and the
   others were lost (cio-awards' link names Source Serif 4, Playfair Display, Inter, JetBrains Mono, Barlow Condensed
   and Barlow; its page got Source Serif 4 alone, so its Playfair Display headings fall back to Source Serif 4).
   -> [{ at, level, link, display, families: [{ family, spec }] }]: where their blocks would go (after the last
   @font-face of that <style>, else at its start). Added only with --add-lost. */
function linkFamilies(href) {
  var u;
  try { u = new URL(href); } catch (e) { return null; }
  if (u.hostname !== 'fonts.googleapis.com' || u.pathname !== '/css2') return null;
  var out = { families: [], display: '' };
  u.search.replace(/^\?/, '').split('&').forEach(function (p) {
    if (p.indexOf('display=') === 0) { out.display = /^[a-z]+$/.test(p.slice(8)) ? p.slice(8) : ''; return; }
    if (p.indexOf('family=') !== 0) return;
    var name;
    try { name = decodeURIComponent(p.slice(7).split(':')[0].replace(/\+/g, ' ')); } catch (e) { return; }
    var spec = specFromLink(href, name);
    if (spec && !out.families.some(function (f) { return f.family === name; })) out.families.push({ family: name, spec: spec });
  });
  return out;
}
function lostIn(text, json) {
  var out = [], re = /<style\b/g, m;
  while ((m = re.exec(text))) {
    var tagEnd = text.indexOf('>', m.index), close = tagEnd < 0 ? -1 : text.indexOf('</style', tagEnd);
    if (close < 0) break;
    re.lastIndex = close;
    var level = levelOf(text.slice(m.index, tagEnd + 1));
    if (level < 0) continue;
    if (json && level < 1) level = 1;
    var link = linkAt(text, tagEnd + 1, level), named = link ? linkFamilies(link) : null;
    if (!named || !named.families.length) continue;
    var inside = findBlocks(text.slice(tagEnd + 1, close), json ? 1 : 0);
    var present = inside.map(function (b) { return b.family; });
    var lost = named.families.filter(function (f) { return present.indexOf(f.family) === -1; });
    if (!lost.length || !inside.length) continue;    // a <style> with no font at all is not one the old import made
    out.push({ at: tagEnd + 1 + inside[inside.length - 1].end, level: level, link: link, display: named.display, families: lost });
  }
  return out;
}

/* the file's new text: each group replaced by its family's new CSS (and, asked to, each lost family's CSS added), written
   at the level it sits at; every other byte as it was. answerFor(edit) -> { css } or null (left as it is).
   -> { text, replaced: [family], added: [family] } */
function groupKey(g, how) { return g.family + '|' + how.spec + '|' + (g.display || ''); }
/* ---------------------------------------------------------------------------------------------------------------
   One file, whole: plan, the requests it needs (how), the new text, checks. Pure apart from `answers`.
   --------------------------------------------------------------------------------------------------------------- */
function howFor(g, meta) {
  var italic = g.blocks.some(function (b) { return b.info.style !== 'normal'; });
  var spec = g.link ? specFromLink(g.link, g.family) : '';
  if (spec) return { spec: spec, source: 'link' };
  spec = meta ? specFromMetadata(meta, g.family, italic) : '';
  return spec ? { spec: spec, source: 'metadata' } : { spec: '', source: 'none' };
}
/* the edits of a file: its old groups, and (opts.addLost) a lost family each, at the end of its <style> */
function editsOf(text, json, meta, opts) {
  var plan = planText(text, json), edits = [];
  plan.groups.forEach(function (g) {
    var how = howFor(g, meta);
    edits.push({ family: g.family, start: g.start, end: g.end, level: g.level, display: g.display, blocks: g.blocks, how: how, key: how.spec ? groupKey(g, how) : '' });
  });
  var lost = lostIn(text, json);
  if (opts && opts.addLost) {
    lost.forEach(function (l) {
      l.families.forEach(function (f, i) {
        var how = { spec: f.spec, source: 'link' };
        edits.push({ add: true, family: f.family, start: l.at, end: l.at, order: i, level: l.level, display: l.display, blocks: [], how: how, key: f.family + '|' + f.spec + '|' + l.display });
      });
    });
  }
  return { plan: plan, edits: edits, lost: lost };
}
function repairText(name, text, answers, meta, opts) {
  var json = /\.json$/i.test(name);
  var e = editsOf(text, json, meta, opts), plan = e.plan, notes = plan.skipped.slice(), families = {}, lostNames = [];
  if (plan.strays) notes.push(plan.strays + ' mention(s) of a fixed-weight Google Fonts file outside an @font-face block: left as they are');
  e.lost.forEach(function (l) { l.families.forEach(function (f) { if (lostNames.indexOf(f.family) === -1) lostNames.push(f.family); }); });
  /* several lost families at one place: added in the link's order */
  e.edits.forEach(function (x, i) { x.seq = i; });
  var sorted = e.edits.slice().sort(function (a, b) { return a.start - b.start || (a.add ? 1 : 0) - (b.add ? 1 : 0) || a.seq - b.seq; });
  var out = { text: '', replaced: [], added: [] }, at = 0;
  sorted.forEach(function (x) {
    var a = x.key ? answers[x.key] : null;
    var rec = families[x.family] = families[x.family] || { blocks: 0, source: x.how.source, url: x.how.spec ? requestUrl(x.how.spec, x.display) : '', why: '', lost: !!x.add };
    rec.blocks += x.blocks.length;
    var why = !x.how.spec ? 'no request could be built for it (not in the page\'s fonts link, not in Google Fonts\' list)' : !a ? 'not asked' : !a.css ? a.why : '';
    if (why) { rec.why = why; return; }
    if (x.start < at) { rec.why = 'overlaps another change'; return; }
    out.text += text.slice(at, x.start) + encodeAt((x.add ? '\n' : '') + a.css, x.level);
    at = x.end;
    (x.add ? out.added : out.replaced).push(x.family);
  });
  out.text += text.slice(at);
  var keep = function (why) { return { text: text, changed: false, replaced: [], added: [], lost: lostNames, families: families, notes: notes.concat(why), plan: plan }; };
  if ((out.replaced.length || out.added.length) && json) {
    try { JSON.parse(out.text); } catch (err) { return keep('the repaired JSON would not parse: left as it is'); }
  }
  if (planText(out.text, json).groups.some(function (g) { return out.replaced.indexOf(g.family) !== -1; })) return keep('old blocks were still there after the repair: left as it is');
  return { text: out.text, changed: out.text !== text, replaced: out.replaced, added: out.added, lost: lostNames, families: families, notes: notes, plan: plan };
}

/* every request the edits of these files need -> [{ key, url, family, display, source, oldBlocks, lost }] */
function requestsFor(files, meta, opts) {
  var want = {};
  files.forEach(function (f) {
    editsOf(f.text, /\.json$/i.test(f.name), meta, opts).edits.forEach(function (x) {
      if (!x.key) return;
      if (!want[x.key]) want[x.key] = { key: x.key, url: requestUrl(x.how.spec, x.display), family: x.family, display: x.display, source: x.how.source, oldBlocks: [], lost: !!x.add };
      x.blocks.forEach(function (b) {
        if (!want[x.key].oldBlocks.some(function (o) { return o.info.weight === b.info.weight && o.info.style === b.info.style; })) want[x.key].oldBlocks.push(b);
      });
    });
  });
  return Object.keys(want).map(function (k) { return want[k]; });
}

function sha(text) { return crypto.createHash('sha256').update(text, 'utf8').digest('hex'); }
function stampNow() { return new Date().toISOString().replace(/[:.]/g, '-'); }

/* ---------------------------------------------------------------------------------------------------------------
   Storage
   --------------------------------------------------------------------------------------------------------------- */
function importIdsOf(data) {
  var ids = [];
  [data && data.templateId, data && data.site && data.site.templateId].forEach(function (t) {
    var m = /^imported-([a-z0-9][a-z0-9-]{0,59})$/.exec(String(t || ''));
    if (m && ids.indexOf(m[1]) === -1) ids.push(m[1]);
  });
  return ids;
}
/* the text files of a folder, the repair's own kept copies left out */
function listTextFiles(fb, prefix) {
  return fb.bucket.getFiles({ prefix: prefix }).then(function (r) {
    return (r[0] || []).filter(function (f) {
      var rel = f.name.slice(prefix.length);
      return TEXT_FILE.test(rel) && rel.split('/')[0] !== REPAIR_DIR && !/(?:^|\/)(?:assets|media)\//.test(rel);
    });
  });
}
function readFile(f) {
  return f.getMetadata().then(function (r) {
    var md = r[0] || {};
    return f.download({ validation: false }).then(function (b) { return { name: f.name, file: f, md: md, text: b[0].toString('utf8') }; });
  });
}
function isPublic(f) { return f.isPublic().then(function (r) { return !!r[0]; }, function () { return false; }); }
function storedAs(md, pub) {
  return { contentType: md.contentType || 'text/html; charset=utf-8', cacheControl: md.cacheControl || '', contentEncoding: md.contentEncoding || '',
    contentDisposition: md.contentDisposition || '', contentLanguage: md.contentLanguage || '', metadata: md.metadata || null, public: !!pub };
}
function saveOpts(as, generation) {
  var metadata = { contentType: as.contentType };
  ['cacheControl', 'contentDisposition', 'contentLanguage'].forEach(function (k) { if (as[k]) metadata[k] = as[k]; });
  if (as.metadata) metadata.metadata = as.metadata;
  var o = { resumable: false, metadata: metadata };
  if (as.public) o.predefinedAcl = 'publicRead';
  if (generation !== undefined) o.preconditionOpts = { ifGenerationMatch: generation };
  return o;
}

/* fetches each request as a browser asks (safeFetch, STYLESHEET_UA) and checks the answer -> answers by key */
/* fetches each request as a browser asks (safeFetch, STYLESHEET_UA) and checks the answer -> answers by key. An answer
   that does not do is asked for once more a moment later: Google Fonts now and then names a font by its dynamic address
   (fonts.gstatic.com/l/font?kit=…) instead of the .woff2 file, and the next answer is the usual one (making-ai-work's
   Inter Tight, 16 Dec 2026). */
function askAll(requests, fetcher, waitMs) {
  var answers = {};
  function ask(q) {
    return fetcher(q.url, { timeoutMs: 15000, maxBytes: 3 * 1024 * 1024, accept: /^text\/(?:css|plain)$/, headers: { Accept: 'text/css,*/*;q=0.1' }, userAgent: STYLESHEET_UA })
      .then(function (r) {
        if (!(r.status >= 200 && r.status < 300)) return { why: 'Google Fonts answered ' + r.status };
        return checkAnswer(r.body.toString('utf8'), q.family, q.oldBlocks, q.display);
      }, function (err) { return { why: 'the request failed (' + ((err && err.code) || (err && err.message)) + ')' }; });
  }
  return Promise.all(requests.map(function (q) {
    return ask(q).then(function (a) {
      if (a.css) return a;
      return new Promise(function (r) { setTimeout(r, waitMs == null ? 2000 : waitMs); }).then(function () { return ask(q); });
    }).then(function (a) { answers[q.key] = a; });
  })).then(function () { return answers; });
}
var metaPromise = null;
function loadMetadata(fetcher) {
  if (!metaPromise) {
    metaPromise = fetcher(META_URL, { timeoutMs: 20000, maxBytes: 20 * 1024 * 1024, headers: { Accept: 'application/json' } }).then(function (r) {
      if (!(r.status >= 200 && r.status < 300)) return null;
      return JSON.parse(r.body.toString('utf8').replace(/^\)\]\}'\s*/, ''));
    }).then(null, function () { return null; });
  }
  return metaPromise;
}

/* one event: its files and its import's, what would change. -> { id, files: [{ name, kind, before, after, changed, families, notes }], requests, answers } */
function examineEvent(fb, id, data, fetcher, opts) {
  var imports = importIdsOf(data);
  var prefixes = ['events/' + id + '/'].concat(imports.map(function (i) { return 'events/import-' + i + '/'; }));
  return Promise.all(prefixes.map(function (p) { return listTextFiles(fb, p); })).then(function (lists) {
    var all = [].concat.apply([], lists);
    return Promise.all(all.map(readFile));
  }).then(function (files) {
    files = files.filter(function (f) { return /fonts\.gstatic\.com[^)'"\\\s]*\.ttf/.test(f.text); });
    var needMeta = files.some(function (f) { return planText(f.text, /\.json$/i.test(f.name)).groups.some(function (g) { return !(g.link && specFromLink(g.link, g.family)); }); });
    return Promise.resolve(needMeta ? loadMetadata(fetcher) : null).then(function (meta) {
      var requests = requestsFor(files, meta, opts);
      return askAll(requests, fetcher).then(function (answers) {
        return { id: id, imports: imports, opts: opts || {}, requests: requests, answers: answers, files: files.map(function (f) {
          var r = repairText(f.name, f.text, answers, meta, opts);
          return { name: f.name, file: f.file, md: f.md, before: f.text, after: r.text, changed: r.changed, replaced: r.replaced, added: r.added, lost: r.lost, families: r.families, notes: r.notes };
        }) };
      });
    });
  });
}

function kindOf(id, name) {
  var rel = name.indexOf('events/' + id + '/') === 0 ? name.slice(('events/' + id + '/').length) : name.replace(/^events\//, '');
  if (/^import-/.test(rel)) return 'import  ' + rel.replace(/^import-[^/]+\//, '(import)/');
  var what = rel === 'published/index.html' ? 'LIVE PAGE' : rel === 'staging/index.html' ? 'staged page' : rel === 'site/page.html' ? 'saved page' :
    rel === 'site/snapshot.json' ? 'editor state' : /^site\/versions\//.test(rel) ? 'version' : /^site\/drafts\//.test(rel) ? 'editor preview' :
    /^published\//.test(rel) ? 'kept copy of an earlier live page' : /^site-replaced\//.test(rel) ? 'kept copy of a replaced site' : 'other';
  return 'event   ' + rel + ' (' + what + ')';
}
function printEvent(ev, data) {
  ev.addLost = !!(ev.opts && ev.opts.addLost);
  var lines = [];
  var head = ev.id + (data.name ? ' — ' + data.name : '') + ' | ' + (data.published === true ? 'PUBLISHED' + (data.publishedVersion ? ' v' + data.publishedVersion : ' (before versions)') : 'not published') +
    ' | import ' + (ev.imports.join(', ') || 'none');
  lines.push(head);
  ev.requests.forEach(function (q) {
    var a = ev.answers[q.key] || {};
    if (q.lost) {
      lines.push('  family "' + q.family + '" (lost at import: the original\'s fonts link names it, the page has no font for it — added)');
      lines.push('    asked by the page\'s own fonts link: ' + q.url);
      lines.push(a.css ? '    -> OK: ' + a.blocks + ' variable .woff2 block(s), ' + a.files + ' file(s)' : '    -> SKIPPED, not added: ' + (a.why || 'no answer'));
      return;
    }
    lines.push('  family "' + q.family + '" (' + q.oldBlocks.length + ' fixed-weight block(s): ' + q.oldBlocks.map(function (b) { return b.info.weight + (b.info.style !== 'normal' ? b.info.style[0] : ''); }).join(' ') +
      '; font-display ' + (q.display || 'none') + ')');
    lines.push('    asked by ' + (q.source === 'link' ? 'the page\'s own fonts link' : 'Google Fonts\' family list (every axis)') + ': ' + q.url);
    lines.push(a.css ? '    -> OK: ' + a.blocks + ' variable .woff2 block(s), ' + a.files + ' file(s)' : '    -> SKIPPED, left as it is: ' + (a.why || 'no answer'));
  });
  var changed = ev.files.filter(function (f) { return f.changed; });
  ev.files.forEach(function (f) {
    var fam = Object.keys(f.families).map(function (k) {
      var x = f.families[k];
      return x.lost ? '+' + k + (f.added.indexOf(k) !== -1 ? '' : ' [not added: ' + (x.why || '?') + ']') : k + ' ' + x.blocks + (f.replaced.indexOf(k) !== -1 ? '' : ' [left: ' + (x.why || '?') + ']');
    }).join('; ');
    lines.push('  ' + (f.changed ? 'change ' : 'leave  ') + kindOf(ev.id, f.name) + ' — ' + (fam || 'no understood blocks') +
      (f.changed ? ' (' + f.before.length + ' -> ' + f.after.length + ' chars)' : ''));
    f.notes.forEach(function (n) { lines.push('         note: ' + n); });
  });
  var lost = [];
  ev.files.forEach(function (f) { (f.lost || []).forEach(function (n) { if (lost.indexOf(n) === -1) lost.push(n); }); });
  if (lost.length && !ev.addLost) lines.push('  lost at import (the original\'s fonts link names them, the page has no font for them, so the browser draws a fallback): ' + lost.join(', ') + ' — not added; --add-lost adds them');
  if (!ev.files.length) lines.push('  nothing to do: no fixed-weight Google Fonts block in the event\'s or its import\'s files');
  lines.push('  => ' + changed.length + ' file(s) to change' + (data.published === true && changed.some(function (f) { return /\/published\/index\.html$/.test(f.name); }) ? ', the live page among them (live within about a minute or two of the write, nothing republished)' : ''));
  console.log(lines.join('\n'));
}

/* writes: every kept copy first (if one cannot be written, nothing is changed), then the manifest, then each file
   only if it is still the one read (its generation) */
function writeEvent(fb, ev, stamp, by) {
  var todo = ev.files.filter(function (f) { return f.changed; });
  if (!todo.length) return Promise.resolve({ written: 0, failed: [] });
  var base = 'events/' + ev.id + '/' + REPAIR_DIR + '/' + stamp + '/';
  return Promise.all(todo.map(function (f) { return isPublic(f.file).then(function (p) { f.as = storedAs(f.md, p); }); })).then(function () {
    if (todo.some(function (f) { return f.as.contentEncoding; })) throw new Error('a file is stored compressed (' + todo.filter(function (f) { return f.as.contentEncoding; })[0].name + '): not handled, nothing written');
    return Promise.all(todo.map(function (f) {
      f.backup = base + 'files/' + f.name;
      return fb.bucket.file(f.backup).save(Buffer.from(f.before, 'utf8'), { resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: f.as.contentType, cacheControl: 'private, no-store' } });
    }));
  }).then(function () {
    var manifest = { stamp: stamp, event: ev.id, by: by, tool: 'tools/repair-import-fonts.js', at: new Date().toISOString(),
      requests: ev.requests.filter(function (q) { return ev.answers[q.key] && ev.answers[q.key].css; }).map(function (q) { return { family: q.family, url: q.url, source: q.source }; }),
      files: todo.map(function (f) {
        return { path: f.name, backup: f.backup, families: f.replaced, added: f.added, storedAs: f.as,
          before: { sha256: sha(f.before), generation: String(f.md.generation) }, after: { sha256: sha(f.after) } };
      }) };
    return fb.bucket.file(base + 'manifest.json').save(Buffer.from(JSON.stringify(manifest, null, 1), 'utf8'), { resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
      metadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' } }).then(function () { return manifest; });
  }).then(function () {
    var failed = [], written = 0;
    return todo.reduce(function (chain, f) {
      return chain.then(function () {
        return fb.bucket.file(f.name).save(Buffer.from(f.after, 'utf8'), saveOpts(f.as, f.md.generation)).then(function () { written++; }, function (err) {
          failed.push(f.name + ' — ' + ((err && err.code) === 412 ? 'it was saved again since it was read' : (err && err.message)) + ': left as it was');
        });
      });
    }, Promise.resolve()).then(function () { return { written: written, failed: failed, base: base }; });
  });
}

/* --restore <stamp>: each file back as it was before that repair; one changed since is left alone unless force */
function restoreEvent(fb, id, stamp, write, force) {
  var base = 'events/' + id + '/' + REPAIR_DIR + '/' + stamp + '/';
  return fb.bucket.file(base + 'manifest.json').download().then(function (b) {
    var manifest = JSON.parse(b[0].toString('utf8')), back = 0, left = [];
    return manifest.files.reduce(function (chain, item) {
      return chain.then(function () {
        var f = fb.bucket.file(item.path);
        return Promise.all([f.getMetadata().then(function (r) { return r[0]; }, function () { return null; }),
          f.download().then(function (r) { return r[0].toString('utf8'); }, function () { return null; }),
          fb.bucket.file(item.backup).download().then(function (r) { return r[0].toString('utf8'); })]).then(function (got) {
          var md = got[0], now = got[1], was = got[2];
          if (sha(was) !== item.before.sha256) { left.push(item.path + ' — its kept copy does not match the manifest: left alone'); return; }
          if (now != null && sha(now) === item.before.sha256) { console.log('  already as before: ' + item.path); return; }
          if (now != null && sha(now) !== item.after.sha256 && !force) { left.push(item.path + ' — changed again since the repair: left alone (--force puts it back anyway)'); return; }
          console.log('  ' + (write ? 'put back' : 'would put back') + ': ' + item.path);
          if (!write) { back++; return; }
          return f.save(Buffer.from(was, 'utf8'), saveOpts(item.storedAs, md ? md.generation : 0)).then(function () { back++; }, function (err) {
            left.push(item.path + ' — ' + ((err && err.code) === 412 ? 'saved again meanwhile' : (err && err.message)) + ': left alone');
          });
        });
      });
    }, Promise.resolve()).then(function () {
      left.forEach(function (l) { console.log('  LEFT: ' + l); });
      console.log(id + ': ' + back + ' of ' + manifest.files.length + ' file(s) ' + (write ? 'put back' : 'would be put back') + ' from ' + stamp);
      return { back: back, left: left };
    });
  });
}

/* ---------------------------------------------------------------------------------------------------------------
   Command line
   --------------------------------------------------------------------------------------------------------------- */
function parseArgs(argv) {
  var o = { events: [], all: false, qa: false, write: false, restore: '', force: false, addLost: false, bad: '' };
  for (var i = 0; i < argv.length; i++) {
    var a = argv[i];
    if (a === '--event' && argv[i + 1]) o.events.push(argv[++i].trim());
    else if (a === '--all') o.all = true;
    else if (a === '--qa') o.qa = true;
    else if (a === '--dry') o.dry = true;
    else if (a === '--write') o.write = true;
    else if (a === '--restore' && argv[i + 1]) o.restore = argv[++i].trim();
    else if (a === '--force') o.force = true;
    else if (a === '--add-lost') o.addLost = true;
    else o.bad = 'unknown argument ' + a;
  }
  if (o.dry && o.write) o.bad = '--dry and --write together';
  if (!o.bad && !o.all && !o.events.length) o.bad = 'name --event <id> or --all';
  if (!o.bad && o.all && o.events.length) o.bad = '--all or --event, not both';
  if (!o.bad && o.events.some(function (id) { return !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id); })) o.bad = 'not an event id';
  if (!o.bad && o.restore && (o.all || o.events.length !== 1 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]{8,16}Z$/.test(o.restore))) o.bad = '--restore <stamp> with one --event';
  return o;
}

function main(argv) {
  var o = parseArgs(argv || process.argv.slice(2));
  if (o.bad) {
    console.error(o.bad + '\nusage: node tools/repair-import-fonts.js --event <id> [--event <id> …] | --all [--qa]  [--dry | --write] [--add-lost]\n' +
      '       node tools/repair-import-fonts.js --event <id> --restore <stamp> [--dry | --write] [--force]');
    process.exit(2);
  }
  var fb = require('../functions/lib/firebase').getFirebase();
  if (fb.error) { console.error('Cannot start: ' + fb.error); process.exit(1); }
  var fetcher = require('../functions/lib/safe-fetch').safeFetch;
  if (o.restore) {
    return restoreEvent(fb, o.events[0], o.restore, o.write, o.force).then(function (r) {
      if (!o.write) console.log('\nDRY RUN: nothing written. Add --write to put the files back.');
      process.exit(r.left.length && o.write ? 1 : 0);
    });
  }
  var chosen = o.all
    ? fb.db.collection('events').select('templateId', 'site', 'name', 'published', 'publishedVersion', 'deletedAt').get().then(function (snap) {
      return snap.docs.filter(function (d) { return importIdsOf(d.data()).length && (o.qa || !/^qa-/.test(d.id)) && !/^import-/.test(d.id); })
        .map(function (d) { return { id: d.id, data: d.data() }; });
    })
    : Promise.all(o.events.map(function (id) {
      return fb.db.collection('events').doc(id).get().then(function (s) { return { id: id, data: s.exists ? s.data() : null }; });
    }));
  var stamp = stampNow(), totals = { events: 0, files: 0, written: 0, failed: 0 };
  return chosen.then(function (list) {
    if (o.all) console.log(list.length + ' event(s) made from a Lovable import' + (o.qa ? '' : ' (qa- events left out)') + '; those with fixed-weight Google Fonts:\n');
    return list.reduce(function (chain, item) {
      return chain.then(function () {
        if (!item.data) { console.log(item.id + ': no such event'); totals.failed++; return; }
        if (!importIdsOf(item.data).length) { console.log(item.id + ': not made from a Lovable import — left alone'); return; }
        if (o.all && item.data.deletedAt) {
          return examineEvent(fb, item.id, item.data, fetcher, { addLost: o.addLost }).then(function (ev) {
            if (ev.files.length) console.log(item.id + ': in the bin, has fixed-weight fonts in ' + ev.files.length + ' file(s) — left alone (name it with --event to repair it)\n');
          });
        }
        return examineEvent(fb, item.id, item.data, fetcher, { addLost: o.addLost }).then(function (ev) {
          if (o.all && !ev.files.length) return;
          totals.events++;
          printEvent(ev, item.data);
          var n = ev.files.filter(function (f) { return f.changed; }).length;
          totals.files += n;
          if (!o.write || !n) { console.log(''); return; }
          return writeEvent(fb, ev, stamp, process.env.USER || 'tool').then(function (r) {
            totals.written += r.written; totals.failed += r.failed.length;
            r.failed.forEach(function (l) { console.log('  FAILED: ' + l); });
            console.log('  WRITTEN: ' + r.written + ' file(s); kept copies and manifest under ' + r.base + '\n  undo: node tools/repair-import-fonts.js --event ' + ev.id + ' --restore ' + stamp + ' --write\n');
          }, function (err) { totals.failed++; console.log('  NOT WRITTEN: ' + (err && err.message) + '\n'); });
        });
      });
    }, Promise.resolve());
  }).then(function () {
    console.log(o.write ? 'Done: ' + totals.written + ' file(s) written in ' + totals.events + ' event(s)' + (totals.failed ? ', ' + totals.failed + ' not' : '') + '.'
      : 'DRY RUN: nothing written. ' + totals.files + ' file(s) in ' + totals.events + ' event(s) would change. Add --write to repair.');
    process.exit(totals.failed && o.write ? 1 : 0);
  });
}

module.exports = { lostIn: lostIn, linkFamilies: linkFamilies, decodeAt: decodeAt, encodeAt: encodeAt, levelOf: levelOf, parseBlock: parseBlock, findBlocks: findBlocks, linkAt: linkAt,
  planText: planText, specFromLink: specFromLink, specFromMetadata: specFromMetadata, requestUrl: requestUrl, checkAnswer: checkAnswer,
  repairText: repairText, requestsFor: requestsFor, askAll: askAll, examineEvent: examineEvent, writeEvent: writeEvent, restoreEvent: restoreEvent,
  parseArgs: parseArgs, main: main, sha: sha, REPAIR_DIR: REPAIR_DIR };

if (require.main === module) main().catch(function (err) { console.error('FAILED: ' + (err && err.stack || err)); process.exit(1); });
