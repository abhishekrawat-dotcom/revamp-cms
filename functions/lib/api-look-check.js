/* "Does the copy look like the original?" — after every Lovable import, the original page and our copy of it are
   compared, at a computer's size and a phone's, by the capture service (lovable-scraper-service POST /compare, the
   comparison itself in lovable-scraper-service/look-check.js), and what differs is kept with the import and shown
   where the import is used: Create Event right after the import, the event console's site check afterwards. The
   owner (16 Dec 2026): "Do I need to report the issues for each lovable import, can't it be fixed for each import
   globally?" — the check finds them; nobody has to spot them.

   POST /api/import-lovable/check  { importId, eventId? }   admin (as the import itself)
        runs the check — or answers the one already made, or { status: 'running' } while one is under way — and
        answers { status: 'done', check } | { status: 'failed', reason }. It takes about a minute: Create Event asks
        for it without waiting on it, right after the import; the event console asks for it when an imported site
        has none yet (an import made before this, or a check that could not finish). With eventId, the copy compared
        is that event's site as Create Event saved it (when it uses this import and nobody has changed or published
        it since), else the import itself as the site editor builds it.
   GET  /api/import-lovable/check?importId=     signed in (routeApi's caller check, as GET /api/imported-section)
        -> { status: 'none' | 'running' | 'done' | 'failed', check? }: the check kept, with its small pictures.

   HOW OUR COPY IS SHOWN TO THE CHECK, AND WHY THAT IS SAFE. The copy is never put at an address of its own. This
   server builds the page a visitor would get (publishTransform in preview mode, without the ribbon and the editor's
   tools; the forms check answers but send nothing, as on a shared preview) and hands it, with the original's
   address, to the capture service in the body of the request — which carries the service's secret (X-Scraper-Secret)
   like every capture. The service opens it in its own Chrome as if it were at this app's public address (the
   request for that one page is answered with the markup; everything else the page loads — the runtime, the copied
   fonts and pictures — comes from where a published page gets it, all of it public already). So no link is made, no
   token is stored, no page of the app is opened to anyone signed out, and nothing of an unreleased site leaves
   this server except to the service that copied it. What comes back is a list of differences in words and small
   pictures of the two pages, kept privately (Storage events/import-<id>/look-check.json, read only through GET
   above) with a short summary on the import's record (imports/<id>.lookCheck).

   lib/api.js routes the requests here and hands this file, on every call, the helpers its own routes use (wire()). */
'use strict';
const { sendJson, parseJsonBody, requireAdmin } = require('./http');
const { getFirebase } = require('./firebase');
const importStore = require('./import-store');
const pictures = require('./pictures');
const publicBase = require('./public-base');
const accessControl = require('./access-control');

var NEEDS = ['publishTransform', 'deliverPage', 'readObject', 'sitePath', 'eventDocRef', 'siteVersionOf', 'publicFormsFor',
  'withHeroVideo', 'sendFailure', 'importedMarkup', 'importedFrame'];
var H = null;
function wire(helpers) {
  var missing = NEEDS.filter(function (k) { return !helpers || helpers[k] == null; });
  if (missing.length) throw new Error('lib/api-look-check.js needs ' + missing.join(', ') + ' from lib/api.js');
  H = helpers;
}

var RESULT_FILE = 'look-check.json';
var RUNNING_MS = 4 * 60 * 1000;          // a check under way longer than this has died (its instance went): it may run again
var COPIER_TIMEOUT_MS = 118000;          // the service's own budget is 110 s
var MAX_COPY_BYTES = 9 * 1024 * 1024;    // the page handed over (the service takes 10 MB)
var WORDS_KEPT = 8;
/* a kept check made by an older engine (lovable-scraper-service/look-check.js VERSION) is made again, so a check
   that has since been mended never keeps showing what it got wrong. 2: each page in a window of its own (16 Dec 2026:
   version 1 read the original in a hidden tab, where its own motion stood still). 3: the buttons are pressed too
   (18 Dec 2026: a copy whose buttons did nothing was "Looks the same") */
var MIN_VERSION = 4;   // a check from before the stretches between headings were compared (gap, 18 Dec 2026) is made again
function current(lc) { return !!lc && lc.status === 'done' && (+lc.version || 1) >= MIN_VERSION; }

function resultPath(importId) { return importStore.folderOf(importId) + RESULT_FILE; }
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/* ---------- the copy, as a visitor would get it ---------- */

/* The import's page as the site editor builds it for an 'imported-' template (templates/_shared/template-loader.js
   load(): the same head, body and wrappers, the header and footer empty — none.html), before anyone has changed it.
   sections: [{ id, html }] (one, id 'imported', for an import kept whole); frame: { open, close } of an import cut
   into sections. Pure. */
var ROOT_TAG = /^((?:\s*<!--[\s\S]*?-->|\s*<style[^>]*>[\s\S]*?<\/style>)*\s*<[a-zA-Z][^\s>/]*)((?:[^>"']|"[^"]*"|'[^']*')*)/i;
function importDocument(importId, title, sections, frame) {
  frame = frame || { open: '', close: '' };
  var body = '';
  sections.forEach(function (s) {
    var html = String(s.html || '<div></div>').replace(ROOT_TAG, function (all, open, rest) { return open + ' data-rv-section="' + esc(s.id) + '"' + rest; });
    body += html + '<style data-rv-style="' + esc(s.id) + '">\n</style>\n';
  });
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5, minimum-scale=1">\n' +
    '<title>' + esc(title || '') + '</title>\n<script src="/templates/_shared/et-runtime.js"></script>\n</head>\n' +
    '<body id="imported" data-rv-template-id="imported-' + esc(importId) + '" class="microsite imported-microsite" style="">\n' +
    (frame.open || '') + '<div class="blur_bg"></div><div id="container">\n' +
    '<div id="content" class="full-width"><div class="main-body"><div class="wrapper pd0 schemas"></div>' +
    '<div class="container-fluid"><div class="row"><div class="col-md-12 no-padding">\n' + body +
    '</div></div></div></div></div>\n</div>\n' + (frame.close || '') + '</body>\n</html>\n';
}

/* -> Promise<{ html, from: 'saved' | 'import', eventId, version }> */
function copyPage(fb, importId, rec, eventId, access) {
  var tpl = 'imported-' + importId;
  var event = eventId ? H.eventDocRef(fb, eventId).get().then(function (s) { return s.exists ? s.data() : null; }) : Promise.resolve(null);
  return event.then(function (data) {
    /* someone who works in chosen portals compares only their portals' sites (lib/access-control.js); another
       event's saved page is not read for them: the import itself is compared */
    if (data && access && !accessControl.eventOk(access, data)) data = null;
    var uses = data && ((data.site && data.site.templateId) || data.templateId) === tpl;
    /* the saved site only while it is still as Create Event saved it (version 1, never published): once a person has
       changed it, their own changes (a new year, a logo picture) are not what the import failed to carry over, so the
       import itself is compared */
    var version = uses && H.siteVersionOf(data) === 1 && data.published !== true ? 1 : 0;
    var saved = version ? H.readObject(fb, H.sitePath(eventId, 'page.html')) : Promise.resolve(null);
    return saved.then(function (html) {
      if (html) return visitorPage(fb, html, eventId, data, tpl).then(function (page) { return { html: page, from: 'saved', eventId: eventId, version: version }; });
      return importMarkup(fb, rec).then(function (parts) {
        var title = (rec.page && rec.page.title) || '';
        var doc = importDocument(importId, title, parts.sections, parts.frame);
        var ev = uses ? data : { name: title };
        return visitorPage(fb, doc, uses ? eventId : '', ev, tpl).then(function (page) { return { html: page, from: 'import', eventId: uses ? eventId : '', version: 0 }; });
      });
    });
  });
}

/* the import's markup, made safe as GET /api/imported-section serves it -> { sections: [{ id, html }], frame } */
function importMarkup(fb, rec) {
  if (rec.sectionsPath && Array.isArray(rec.sections) && rec.sections.length >= 2) {
    return fb.bucket.file(rec.sectionsPath).download().then(function (c) {
      var doc = JSON.parse(c[0].toString('utf8')), byId = {};
      (doc.sections || []).forEach(function (x) { if (x && typeof x.id === 'string') byId[x.id] = H.importedMarkup(x.html); });
      var frame = H.importedFrame(doc.frameOpen, doc.frameClose);
      return { sections: rec.sections.map(function (s) { return { id: s.id, html: byId[s.id] || '<div></div>' }; }), frame: frame };
    });
  }
  return fb.bucket.file(rec.sectionHtmlPath).download().then(function (c) {
    return { sections: [{ id: 'imported', html: H.importedMarkup(c[0].toString('utf8')) }], frame: null };
  });
}

/* what /preview/ makes of a page (handlePreviewPage), without the ribbon or the editor's tools */
function visitorPage(fb, html, eventId, data, templateId) {
  var forms = eventId ? H.publicFormsFor(fb, eventId, data) : Promise.resolve(null);
  return Promise.all([forms, pictures.prepare(fb, html)]).then(function (got) {
    var page = H.publishTransform(html, {
      eventId: eventId || '', event: data || {}, mode: 'preview', publicBase: '', after: true, editButton: false,
      forms: got[0], pictures: got[1], templateId: templateId, noTools: true, noRibbon: true, shareView: true
    });
    return eventId ? H.withHeroVideo(fb, page, data) : page;
  }).then(function (page) { return H.deliverPage(page); });
}

/* ---------- the capture service ---------- */

/* -> Promise<result> (look-check.js runLookCheck's) | rejects with .code */
function askCopier(original, copyHtml, at, hidden) {
  var base = process.env.LOVABLE_SCRAPER_URL;
  if (!base) return Promise.reject(Object.assign(new Error('The capture service is not set up here.'), { code: 'not-configured' }));
  var headers = { 'Content-Type': 'application/json' };
  if (process.env.LOVABLE_SCRAPER_SECRET) headers['X-Scraper-Secret'] = process.env.LOVABLE_SCRAPER_SECRET;
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, COPIER_TIMEOUT_MS);
  return fetch(base.replace(/\/+$/, '') + '/compare', {
    method: 'POST', headers: headers, signal: controller.signal,
    body: JSON.stringify({ original: original, copyHtml: copyHtml, copyAt: at, hidden: hidden || [] })
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (body) {
      if (!r.ok) throw Object.assign(new Error((body && body.error) || ('The capture service answered ' + r.status + '.')), { code: (body && body.code) || 'compare-failed' });
      if (!body || !body.result || !Array.isArray(body.result.differences)) throw Object.assign(new Error('The capture service answered without a result.'), { code: 'compare-failed' });
      return body.result;
    });
  }, function (err) {
    throw Object.assign(new Error(err && err.name === 'AbortError' ? 'The comparison took too long.' : 'The capture service could not be reached.'), { code: err && err.name === 'AbortError' ? 'timeout' : 'unreachable' });
  }).then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
}

/* the labels of the links and buttons the import itself hid or took out (its report says so already): not a
   difference the check repeats */
function hiddenLabels(rec) {
  return (Array.isArray(rec.importRepairs) ? rec.importRepairs : []).map(function (c) { return c && (c.text || c.label); }).filter(Boolean).slice(0, 80);
}

/* the summary kept on the import's record: what the console's site check and Create Event read first */
function summaryOf(result, copy) {
  return {
    status: 'done', checkedAt: new Date().toISOString(), version: result.version || 1, same: !!result.same, title: String(result.title || ''),
    count: result.differences.length, words: result.differences.slice(0, WORDS_KEPT).map(function (d) { return String(d.words || '').slice(0, 300); }),
    partial: !!result.partial, ms: +result.ms || 0, from: copy.from, eventId: copy.eventId || '', siteVersion: copy.version || 0
  };
}

/* Runs the check of one import and keeps it. -> Promise<{ status, check?, reason? }> */
function runCheck(fb, importId, eventId, access) {
  return importStore.readRecord(fb, importId).then(function (rec) {
    var data = rec.data;
    if (!data || data.importStatus === 'failed' || !data.sourceUrl) return { status: 'failed', reason: 'not-an-import' };
    var lc = data.lookCheck || {};
    if (current(lc)) return readResult(fb, importId).then(function (check) { return check ? { status: 'done', check: check } : startRun(); });
    if (lc.status === 'running' && Date.now() - Date.parse(lc.startedAt || 0) < RUNNING_MS) return { status: 'running' };
    return startRun();

    function startRun() {
      var started = new Date().toISOString();
      return rec.ref.update({ lookCheck: { status: 'running', startedAt: started } }).then(function () {
        return copyPage(fb, importId, data, eventId, access);
      }).then(function (copy) {
        if (Buffer.byteLength(copy.html, 'utf8') > MAX_COPY_BYTES) throw Object.assign(new Error('The page is too large to compare.'), { code: 'too-large' });
        var at = publicBase.HOSTED_ORIGIN + '/preview/' + encodeURIComponent(copy.eventId || ('import-' + importId));
        return askCopier(data.sourceUrl, copy.html, at, hiddenLabels(data)).then(function (result) {
          result.original = data.sourceUrl;
          result.copyFrom = copy.from;
          var sum = summaryOf(result, copy);
          return fb.bucket.file(resultPath(importId)).save(JSON.stringify(result), {
            resumable: false, metadata: { contentType: 'application/json', cacheControl: 'private, no-store' }
          }).then(function () { return rec.ref.update({ lookCheck: sum }); }).then(function () { return { status: 'done', check: Object.assign({ checkedAt: sum.checkedAt }, result) }; });
        });
      }).catch(function (err) {
        console.error('look-check: the check of ' + importId + ' did not finish — ' + ((err && err.code) || '') + ' ' + (err && err.message));
        var failed = { status: 'failed', failedAt: new Date().toISOString(), reason: String((err && err.code) || 'failed').slice(0, 40) };
        return rec.ref.update({ lookCheck: failed }).then(function () { return failed; }, function () { return failed; });
      });
    }
  });
}

function readResult(fb, importId) {
  return fb.bucket.file(resultPath(importId)).download().then(function (c) {
    try { return JSON.parse(c[0].toString('utf8')); } catch (e) { return null; }
  }, function (err) {
    if (err && (err.code === 404 || err.code === '404')) return null;
    throw err;
  });
}

/* ---------- the routes ---------- */

function handleStart(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      var importId = String(body.importId || '').replace(/^imported-/, '').trim();
      var eventId = body.eventId ? String(body.eventId).trim() : '';
      if (!importStore.isImportId(importId)) return sendJson(res, 400, { error: 'importId is required.', code: 'import-id' });
      if (eventId && !/^[a-z0-9][a-z0-9-]{0,99}$/.test(eventId)) return sendJson(res, 400, { error: 'Invalid eventId.', code: 'event-id' });
      runCheck(fb, importId, eventId, decoded && decoded.access).then(function (out) { sendJson(res, 200, out); })
        .catch(function (err) { H.sendFailure(res, 'look-check', err, 'The imported design could not be checked. Please try again.'); });
    });
  });
}

function handleGet(req, res) {
  var qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  var importId = String(qs.get('importId') || '').replace(/^imported-/, '').trim();
  if (!importStore.isImportId(importId)) return sendJson(res, 400, { error: 'importId is required.', code: 'import-id' });
  var fb = getFirebase();
  if (fb.error) return sendJson(res, 503, { error: fb.error });
  importStore.readRecord(fb, importId).then(function (rec) {
    if (!rec.data) return sendJson(res, 404, { error: 'This imported design could not be found.', code: 'import-not-found' });
    var lc = rec.data.lookCheck || {};
    if (lc.status === 'running' && Date.now() - Date.parse(lc.startedAt || 0) < RUNNING_MS) return sendJson(res, 200, { status: 'running' });
    if (lc.status === 'failed') return sendJson(res, 200, { status: 'failed', reason: lc.reason || 'failed', failedAt: lc.failedAt || '' });
    if (!current(lc)) return sendJson(res, 200, { status: 'none' });
    return readResult(fb, importId).then(function (check) {
      sendJson(res, 200, check ? { status: 'done', check: Object.assign({ checkedAt: lc.checkedAt }, check) } : { status: 'none' });
    });
  }).catch(function (err) { H.sendFailure(res, 'look-check', err, 'The check could not be read. Please try again.'); });
}

/* For the site check (lib/api.js siteCheckOf): the item an imported site's check gives, or null. lookCheck: the
   import record's summary. Pure. */
function siteCheckItem(lookCheck, importId) {
  var lc = lookCheck || {};
  if (!current(lc)) return null;
  if (lc.same) {
    return { code: 'look', level: 'info', title: 'Looks the same as the original Lovable site',
      lines: [], hint: 'Compared with the original on a computer and a phone' + (lc.checkedAt ? ' on ' + String(lc.checkedAt).slice(0, 10) : '') + '.', look: { importId: importId } };
  }
  var n = +lc.count || (lc.words || []).length;
  return { code: 'look', level: 'warn', title: n === 1 ? '1 difference from the original Lovable site' : n + ' differences from the original Lovable site',
    lines: (lc.words || []).slice(), hint: 'Found by comparing the original and this copy on a computer and a phone, screen by screen, and by pressing their buttons. ' +
      'What the import could not carry over is listed here, with the two screens side by side.', look: { importId: importId } };
}

module.exports = { wire, handleStart, handleGet, siteCheckItem, runCheck, current, MIN_VERSION, copyPage, importDocument, summaryOf, hiddenLabels, RESULT_FILE, resultPath };
