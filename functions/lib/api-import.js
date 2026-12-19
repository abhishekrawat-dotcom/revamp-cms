// The Lovable import pipeline:
//
//   -- Lovable import pipeline — the live site's own URL (rendered with headless Chrome by the capture service —
//      see the HEADLESS RENDER ADAPTER block; the old ZIP upload is no longer taken, BE-054) -> flattened static HTML+CSS
//      -> a third template-loader.js template kind ('imported-<id>'), mounted through the EXACT same
//      RevampCanvas.mount() pipeline every real ported/generated template already uses, so it comes out fully
//      click-to-edit for free (see editor-canvas.js's walk() — tags any markup editable independent of
//      content.map). See LOVABLE IMPORT PIPELINE below for the full design (CSS inline-vs-linked decision,
//      the one-section content.map shape). The core is processLovableImport — see that function's own comment.
//   POST /api/import-lovable                 admin-gated. Body: {url} (live render; a {zipBase64} upload is answered
//                               400 zip-not-supported). Strips every script tag in the rendered DOM (meaningless
//                               once this app's own click-to-edit canvas takes over the same DOM), re-hosts the
//                               page's media to Storage, inlines the gathered CSS, stores the result privately in
//                               Storage and creates the imports/<importId> record under an id the server makes
//                               (lib/import-store.js). Returns {templateId: 'imported-<importId>'}.
//   GET  /api/imported-template?eventId=<importId>   signed in (routeApi's caller check) — the
//                               template.json-shaped object for an imported design: one opaque 'imported'
//                               section, content.map has a single inert entry (no library/from id this app's
//                               wizard ever writes to, so editor-fill.js's apply() always leaves the real
//                               captured markup alone — see its own `if (!(m.from in ctx.content)) return;`).
//   GET  /api/imported-section?eventId=<importId>    signed in (routeApi's caller check) — the page's
//                               markup and CSS as JSON { html } (or ?all=1: its sections and frame), sanitised
//                               when imported and again when served (sanitize.js, profile "imported") — proxied through this server rather than the browser
//                               hitting the Storage URL directly, same reasoning as every other template
//                               asset in this app.
//
// The capture itself (scrapeLovableUrl, the HEADLESS RENDER ADAPTER block) and the markup helpers it shares with
// POST /api/ingest-source (parseTagAttrs, extractStylesheetLinks, stripAllScriptTags) stay in lib/api.js and are handed
// to this file. The imports nobody took are listed and cleared by lib/import-sweep.js (POST /api/imports/sweep).
//
// Moved out of lib/api.js as it was (BE-017): from the line after the wire() block below to module.exports, the code
// and its comments are lib/api.js's own, in their order there, unchanged — so where a comment below says "this file",
// "above" or "below" of something that is not in this file, it means lib/api.js, where the rest of that code still is.
// lib/api.js routes the requests here (ROUTES, loaded on first use through inModule()) and hands this file, on every
// call, the helpers and settings that its own routes use too (wire(), as for lib/dash-bot.js): requiring that file from
// here would be a require cycle. Loading this file reads nothing, writes nothing and needs no environment.
const crypto = require('crypto');
const { getFirebase } = require('./firebase');
const { sendJson, parseJsonBody, requireAdmin } = require('./http');
/* The one sanitiser for markup this server did not write itself (a model's sections, a page copied from another
   site): an allow-list on a real parser, applied when such markup is stored and again when it is served. */
const sanitize = require('./sanitize');
const pictures = require('./pictures');
const { splitImportedPage } = require('./import-split');
/* a Lovable import that did not work, said so (BE-048); its pictures, fonts and films copied safely (BE-052) */
const importCheck = require('./import-check');
const importMedia = require('./import-media');
/* where an import is kept, under an id the server makes (BE-049), and what its page says of itself (BE-053) */
const importStore = require('./import-store');
const importPage = require('./import-page');
/* a design brought as a file: put where the copier can open it, then imported like a link */
const importDesign = require('./import-design');
const { safeFetch, checkPublicUrl, siteCookieJar } = require('./safe-fetch');
/* the one address of the published sites (UX-001) */
const publicBase = require('./public-base');
/* what would be wrong to put live, and the repairs every live page gets on its way out (site-checks.js) */
const siteChecks = require('./site-checks');

/* What lib/api.js hands this file on every call (wire(); see importHelpers() there): the helpers and settings
   that its own routes use too. Each is kept here under its own name, so the code below reads exactly as it did there.
   Run without them it would have no sign-in check or answer to call, so a wiring with parts missing is refused. */
var NEEDS = [
  'BODY_LIMITS', 'TOKEN_KIT', 'extractStylesheetLinks', 'has', 'scrapeLovableUrl', 'sendFailure', 'stripAllScriptTags'
];
var BODY_LIMITS, TOKEN_KIT, extractStylesheetLinks, has, scrapeLovableUrl, sendFailure, stripAllScriptTags;
/* "Import the design again" (below) also takes the site's one-writer-at-a-time lease (lib/api.js acquireSiteLock,
   commitSiteLock, releaseSiteLock, as { acquire, commit, release }): optional, so a wiring made for the import alone
   (import-fonts.test.js) still works; without it those routes answer 503 */
var siteLock = null;
function wire(helpers) {
  var missing = NEEDS.filter(function (k) { return !helpers || helpers[k] == null; });
  if (missing.length) throw new Error('lib/api-import.js needs ' + missing.join(', ') + ' from lib/api.js');
  ({
    BODY_LIMITS, TOKEN_KIT, extractStylesheetLinks, has, scrapeLovableUrl, sendFailure, stripAllScriptTags
  } = helpers);
  siteLock = helpers.siteLock || null;
}

var IMPORT_NOT_FOUND = 'This imported design could not be found. Import it again.';

/* =====================================================================================================
   LOVABLE IMPORT PIPELINE — POST /api/import-lovable, GET /api/imported-template, GET /api/imported-section
   ---------------------------------------------------------------------------------------------------
   A live Lovable.app site is rendered by the capture service and its DOM read back (HEADLESS RENDER ADAPTER
   below). The page's own scripts are exactly what we must NOT ship into this app's own
   editor: editor-canvas.js's click-to-edit canvas (RevampCanvas.mount -> template-loader.js's load() ->
   editor-canvas.js's tagEditables/walk()) wants clean static markup it alone controls, not a second JS
   runtime fighting it for the same DOM. So this pipeline FLATTENS the capture (strips every script, keeps
   the real rendered body + CSS) and feeds it through the exact same template-loader.js
   contract every ported/generated template already uses — walk() tags ANY captured markup (images, SVG
   icons, <a> text as buttons, any element with its own text) editable independent of content.map, so once
   the markup is clean static HTML, zero section-detection heuristics are needed here.

   Judgment call — CSS inline vs. linked: this pipeline INLINES every gathered stylesheet directly as
   <style> tags in what GET /api/imported-section actually serves. Reasoning: there's exactly one opaque
   section — there is no real benefit to a second round-trip for a separate .css file, and template-loader.js's
   per-section fetch already has a dedicated "style.css" slot that would otherwise go unused. Rather than
   add an unused network hop, the 'imported' branch below resolves that slot to an inert Promise.resolve('')
   and ships the CSS already embedded in the one HTML fetch instead — see template-loader.js's `imported`
   branch for the other half of this contract.

   Judgment call — the content.map entry: an imported design isn't broken into library sections at all, so
   there is no wizard field ("from") for it to receive content from. The map entry below uses
   `from: 'imported'` — an id this app's wizard content object will never contain — so editor-fill.js's
   apply() always takes its `if (!(m.from in ctx.content)) return;` early-out and leaves the section's own
   captured markup completely untouched, exactly as a template section with NO content.map entry at all
   would (templates/README.md's "sections left out, and the editor says which"). The entry still exists
   (rather than an empty content.map) purely so `mappedSections`/AI-provenance bookkeeping in editor-fill.js
   has a definite, harmless answer for this section id, should that code path ever run against an imported
   template — `fill: []` + a `from` that can never resolve means it can never write anything.

   One input method (BE-054): the live URL. The browser-console exporter's ZIP upload this pipeline began with was
   taken out (a request that still sends one is answered 400 zip-not-supported); the media of a capture are copied
   by lib/import-media.js and the record kept by lib/import-store.js. */

function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

// The site builder's own "Edit with Lovable" badge — a link into the owner's Lovable project, not part of
// their page. (et-runtime.js removes it from pages imported before this did.)
function stripBuilderBadge(html) {
  return html.replace(/<aside\b[^>]*\bid=["']lovable-badge["'][\s\S]*?<\/aside>/gi, '');
}

function extractBodyInner(html) {
  var m = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html);
  return m ? m[1] : html;
}

/* The real work of an import — everything from "clean, script-stripped markup in hand" to "Storage artifacts +
   Firestore record written". Pulled out so it's a
   plain (fb, importId, ...) function callable on its own by an integration test without needing a real
   Firebase Auth ID token to get past requireAdmin — same shape/reasoning as runGenerateContent elsewhere in
   this file. Not exported; handleImportLovable below is still the only real HTTP entry point.

     importId        string    made by the caller with importStore.newImportId() (BE-049) — never one a request
                                chose. The record is created once (create()): an id already used is refused.
     html            string    already script-stripped (stripAllScriptTags) HTML — full document or just <body>,
                                either way (extractBodyInner trims either). Of a full document, the head's
                                <style> blocks are kept as the page's own stylesheet, and its title, description,
                                share picture and <html>/<body> theme are read (lib/import-page.js, BE-053).
                                Still has its <link rel="stylesheet"> tags; extractStylesheetLinks above
                                strips+collects those itself, so every caller does this step identically.
     getCss(href)    href is exactly the string written in that <link href="...">; -> Promise<string|null>
                                (null for "couldn't fetch this one" — degrades, never fails the whole import,
                                same discipline the old gatherImportCss used).
     getAsset(url, kind)       one picture, font or film by its full address (kind 'image' | 'font' | 'video');
                                -> Promise<Buffer | { body, contentType } | null>. What is copied, where it is
                                kept and how the page is pointed at it: lib/import-media.js (BE-052).
     findImageRefs             no longer used (callers still pass it where they always did): import-media.js
                                finds what the markup and each stylesheet name.
     docFields                 extra fields of the imports/<id> record ({ sourceUrl, createdBy }). sourceUrl is
                                also the address the page's relative addresses are read against.
   A capture with nothing worth importing on it (lib/import-check.js verdict: next to no text and nothing else,
   or a host's "there is no site here" page) is refused BEFORE anything is fetched or written (BE-048): the
   promise rejects with an Error whose .status, .code and sentence are what the person is told. */
function processLovableImport(fb, importId, html, getCss, getAsset, findImageRefs, docFields) {
  var pageUrl = (docFields && docFields.sourceUrl) || importMedia.ZIP_BASE;
  var linked = extractStylesheetLinks(html);
  var inner = extractBodyInner(linked.html);
  var bodyHtml = stripBuilderBadge(inner);
  /* the page as it would be stored (made safe), measured: what a visitor would see of it */
  var refusal = '';
  try { refusal = importCheck.verdict(sanitize.sanitizeHtml(bodyHtml, { profile: 'imported' }).html); }
  catch (e) { console.error('import-lovable: the page could not be measured — ' + e.message); }
  if (refusal) return Promise.reject(importCheck.failure(refusal));
  var importRepairs = [];
  /* What stood around the <body> contents (BE-053): the page's name, description and share picture, recorded with
     the import (its design is named after its title, never its address); the classes and theme of <html> and <body>,
     carried onto the .rv-imported wrapper the page is kept in, where the page's CSS finds them (.dark …); and the
     <style> blocks of its <head>, kept as the page's own stylesheet with the ones in its body (made safe below). */
  var page = importPage.pageFacts(html, docFields && docFields.sourceUrl);
  var wrapper = importPage.wrapperOf(html);
  if (inner !== linked.html) {
    var headCss = importPage.headStyles(linked.html);
    if (headCss.length) bodyHtml = headCss.map(function (css) { return '<style>' + css + '</style>'; }).join('\n') + '\n' + bodyHtml;
  }

  /* one copy of a picture, font or film, public, kept for a year (its name is its address's hash: written once).
     A raster picture also gets its WebP copies (pictures.js). A font is named on this host (/img/…, which
     lib/picture-cdn.js serves for an import's fonts): a browser reads a font for a page's CSS only from the page's
     own address, or with CORS headers the bucket does not send; pictures and films keep the bucket's address,
     which every published page names on this host anyway (lib/delivery.js). */
  var bucketPrefix = 'https://storage.googleapis.com/' + fb.bucket.name + '/';
  function storeAsset(objectPath, buffer, kind) {
    return fb.bucket.file(objectPath).save(buffer, {
      resumable: false, predefinedAcl: 'publicRead', gzip: pictures.gzipWorthIt(kind.type, buffer),   // an SVG stored gzipped (pictures.js)
      metadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000' }
    }).then(function () {
      return kind.kind === 'image' ? pictures.storeVariants(fb, objectPath, buffer) : null;
    }).then(function () {
      return kind.kind === 'font' ? '/img/' + objectPath : bucketPrefix + objectPath;
    });
  }

  /* an id already used is never written over (the record is created once below; checked here too, before any work) */
  var record = importStore.recordRef(fb, importId);
  return record.get().then(function (snap) {
    if (snap.exists) throw new Error('the import id ' + importId + ' is already used');
    return Promise.all(linked.cssHrefs.map(function (href) {
      return getCss(href).then(function (text) { return (text == null) ? null : { href: href, text: text }; });
    }));
  }).then(function (fetched) {
    return importMedia.copyMedia({
      html: bodyHtml, sheets: fetched.filter(Boolean), pageUrl: pageUrl, kit: TOKEN_KIT,
      load: typeof getAsset === 'function' ? getAsset : function () { return Promise.resolve(null); },
      store: storeAsset, folder: importStore.folderOf(importId) + 'assets/', ownPrefix: bucketPrefix, sourcePrefix: bucketPrefix + 'imports-src/',
      shrink: function (buffer) { return pictures.shrinkPicture(buffer); }
    });
  }).then(function (media) {
    bodyHtml = media.html;
    var cssResults = media.sheets;
    /* What the original's own scripts made work, and this page cannot (site-checks.js repair): its addresses on
       the original's host (/nominate, /about — on this host they reach the CMS's sign-in) lead to the form or the
       part of the page they stand for, its "#" privacy, terms and social links to ET's, and a menu with no menu,
       a film with no film and a chat launcher are taken out. Its home link is left for the live page (the event's
       address is not known yet). Each change is listed for the owner (repairs). After the media are copied: a film
       whose file was brought over plays here, so it stays. */
    try {
      var fixedBody = siteChecks.repair(bodyHtml, TOKEN_KIT, { imported: true, homeHref: false });
      bodyHtml = fixedBody.html;
      importRepairs = fixedBody.changes;
    } catch (e) { console.error('import-lovable: the page could not be put right — ' + e.message); }

      /* The safety step (BE-050), before anything is stored: the page is someone else's, and it is shown in the
         editor and published on this app's own address. Its markup goes through sanitize.js (profile "imported":
         no script, handler, unsafe address or frame other than a known video or map; a form kept as a plain
         block), every stylesheet through sanitizeCss, and a <style> inside its body is kept as one more
         stylesheet. GET /api/imported-section makes it safe again whenever it is served. */
      var safeBody = sanitize.sanitizeHtml(bodyHtml, { profile: 'imported' });
      var bodyStyles = sanitize.styleTexts(bodyHtml).map(sanitize.sanitizeCss).filter(Boolean);
      bodyHtml = safeBody.html;
      cssResults = cssResults.map(function (r) { return { href: r.href, text: sanitize.sanitizeCss(r.text) }; }).filter(function (r) { return r.text; });
      if (bodyStyles.length) cssResults.push({ href: 'page', text: bodyStyles.join('\n') });

      var styleBlocks = cssResults.map(function (r) {
        return '<style data-rv-imported-css="' + escAttr(r.href) + '">\n' + r.text + '\n</style>';
      }).join('\n');
      var wrappedBody = wrapper.open + '\n' + bodyHtml + '\n</div>';
      // Served by GET /api/imported-section (made safe again on the way) — CSS + the one wrapper div
      // template-loader.js's tagSection() needs a single root element to stamp data-rv-section onto (see this
      // block's header comment on the CSS judgment call). Private, as everything here but the media copies: it is
      // read only through that route (BE-049). No standalone index.html is written any more.
      var sectionHtml = styleBlocks + '\n' + wrappedBody;
      var folder = importStore.folderOf(importId);
      var sectionHtmlPath = folder + 'section.html';
      var privately = function (type) { return { resumable: false, metadata: { contentType: type, cacheControl: 'private, no-store' } }; };
      /* The page cut into the sections it is made of (import-split.js), so that each can be edited, moved,
         reworked by the AI and opened in the developer zone on its own. A page that cannot be cut stays the
         one section above. The ET wrappers the page loader puts between the page's frame and its sections
         are taken out of the layout, so the sections sit in the frame as they did in the original. */
      var split = null;
      try { split = splitImportedPage(bodyHtml, { wrapper: wrapper.open }); } catch (e) { console.error('import-lovable: could not cut the page into sections — ' + e.message); }
      var sectionsPath = folder + 'sections.json';
      var FRAME_CSS = '<style data-rv-imported-frame>body#imported #container,body#imported #content,body#imported .main-body,body#imported .container-fluid,body#imported .row,body#imported .col-md-12{display:contents}body#imported .blur_bg,body#imported .wrapper.schemas{display:none}</style>';
      var sectionsDoc = split ? {
        v: 2,
        frameOpen: styleBlocks + '\n' + FRAME_CSS + '\n' + split.frameOpen + split.decor,
        frameClose: split.frameClose,
        sections: split.sections
      } : null;

      return fb.bucket.file(sectionHtmlPath).save(Buffer.from(sectionHtml, 'utf8'), privately('text/html; charset=utf-8'))
        .then(function () {
          if (!sectionsDoc) return null;
          return fb.bucket.file(sectionsPath).save(Buffer.from(JSON.stringify(sectionsDoc), 'utf8'), privately('application/json; charset=utf-8'));
        })
        .then(function () {
          var now = new Date().toISOString();
          /* created once, never merged over (BE-049): an id already used fails here rather than replace a design */
          return record.create(Object.assign(
            { importedAt: now, sectionHtmlPath: sectionHtmlPath,
              /* what the page said of itself (BE-053): its title names the design */
              page: page,
              /* it worked (a failed import is recorded as 'failed', with why: recordImportFailure) */
              importStatus: 'imported',
              /* the list of sections, for the template; their markup is in Storage (sectionsPath) */
              sectionsPath: sectionsDoc ? sectionsPath : null,
              sections: sectionsDoc ? sectionsDoc.sections.map(function (x) { return { id: x.id, name: x.name }; }) : null,
              /* what was put right or taken out at import, for the owner (site-checks.js repair) */
              importRepairs: importRepairs.slice(0, 200),
              /* what the safety step took out of the page's markup (sanitize.js), by kind */
              importRemoved: safeBody.removed.slice(0, 100),
              /* the pictures, fonts and films copied, and what was not and why (import-media.js) */
              importMedia: media.summary },
            docFields || {}
          ));
        })
        .then(function () { return { templateId: 'imported-' + importId, repairs: importRepairs, removed: safeBody.removed, media: media.summary }; });
  });
}

/* A failed import, recorded as one (BE-048): imports/<id> says importStatus 'failed' and why, and nothing else
   is written for it — no markup, no copies. GET /api/imported-template and /api/imported-section then answer with
   that reason instead of "not found". An import of that id that is already there (it worked) is left as it is.
   Never rejects: the person is answered whether or not the record could be written. */
function recordImportFailure(fb, importId, source, err) {
  try {
    if (!fb || !fb.db || !importId) return Promise.resolve();
    var ref = importStore.recordRef(fb, importId);
    var doc = { importStatus: 'failed', failedAt: new Date().toISOString(),
      importFailure: { code: (err && err.code) || 'failed', reason: String((err && err.message) || '').slice(0, 300) } };
    if (source && source.url) doc.sourceUrl = String(source.url).slice(0, 2000);
    if (source && source.by) doc.createdBy = String(source.by).slice(0, 200);
    var write = typeof ref.create === 'function' ? ref.create(doc)
      : ref.get().then(function (snap) { return snap.exists ? null : ref.set(doc); });
    return Promise.resolve(write).then(function () {}, function (e) {
      if (!(e && (e.code === 6 || /already exists/i.test(e.message || '')))) console.error('import-lovable: the failure of import-' + importId + ' was not recorded — ' + (e && e.message));
    });
  } catch (e) {
    console.error('import-lovable: the failure of import-' + importId + ' was not recorded — ' + e.message);
    return Promise.resolve();
  }
}
/* what the person is told when an import fails: the sentence a refusal carries, or a plain one */
function sendImportFailure(res, err) {
  if (err && err.code && importCheck.WORDS[err.code]) return sendJson(res, err.status || 422, { error: err.message, code: err.code });
  if (err && err.status && err.status < 500) return sendJson(res, err.status, { error: err.message, code: (err && err.code) || 'refused' });
  console.error('import-lovable: failed — ' + (err && (err.stack || err.message)));
  return sendJson(res, 500, { error: 'The design could not be imported. Try again in a minute.', code: 'import-failed' });
}
/* an import recorded as failed, for whoever opens it (the editor, the wizard) */
function sendFailedImport(res, data) {
  var why = data && data.importFailure && data.importFailure.reason ? String(data.importFailure.reason) : '';
  return sendJson(res, 422, { error: 'This design was not imported' + (why ? ': ' + why : '.'), code: 'import-failed',
    reason: (data && data.importFailure && data.importFailure.code) || 'failed' });
}

/* ---------- live-URL adapter — the processLovableImport() core ----------
   by: who asked for it (their sign-in e-mail), kept on the record for the clear-up of imports nobody took */
/* extra: what the answer says beside the import (a design file's missing pictures: handleImportDesign) */
function runImportLovableFromUrl(fb, res, importId, url, by, extra) {
  return importFromUrl(fb, importId, url, by)
    .then(function (result) { sendJson(res, 200, Object.assign({}, extra || {}, { templateId: result.templateId, repairs: result.repairs || [] })); }, function (err) { sendImportFailure(res, err); });
}
/* The capture and the import, answering nobody: -> Promise<processLovableImport's result>, rejected with the error
   once a failure that says why has been recorded on the import (POST /api/import-lovable, and "Import the design
   again" below) */
function importFromUrl(fb, importId, url, by) {
  return scrapeLovableUrl(url)
    .then(function (got) { return importRenderedPage(fb, importId, url, got.html, by, got.cookies); })
    .catch(function (err) {
      /* a capture that is not a site, or a service that could not make one: recorded as a failed import, with
         why, and the person told in one sentence (BE-048) */
      var failure = err && err.code && importCheck.WORDS[err.code] ? err : null;
      return (failure ? recordImportFailure(fb, importId, { url: url, by: by }, failure) : Promise.resolve()).then(function () { throw err; });
    });
}
/* Why an address is not one to import (this product's own; one that is not public), as importCheck.failure() makes
   it, or null -> Promise */
function urlRefusal(req, url) {
  if (importCheck.ownHost(url, [req.headers && req.headers.host, publicBase.publicSiteBase(), publicBase.HOSTED_ORIGIN])) {
    return Promise.resolve(importCheck.failure('own-address'));
  }
  return checkPublicUrl(url).then(function (r) {
    if (r.ok) return null;
    return importCheck.failure(r.code === 'blocked-address' ? 'blocked-address' : r.code === 'unreachable' ? 'unreachable' : 'bad-url');
  });
}

/* A page rendered and captured (lovable-scraper-service's capturePage) made into an import: its CSS and media
   fetched from where the page has them, and everything written as processLovableImport does. Also called by
   tools/reimport-lovable.js with a capture made on the operator's own Chrome.
   Every stylesheet and every picture, font and film is fetched through safeFetch (lib/safe-fetch.js): the page
   is someone else's, so each address in it is too, and must not reach this server's own network (the cloud's
   metadata service at 169.254.169.254, say). safeFetch resolves each name once and connects to exactly the
   address it checked, checks each redirect the same way, and stops at a time limit and a size cap (per kind of
   file for media: lib/import-media.js LIMITS). A refused or failed file is left out, never the whole import.
   cookies: the page's own cookies, as the browser that drew it was given them (the copier's siteCookies): each
   stylesheet and file on the page's own site is asked for with the ones a browser would send it, so a host that
   lets no file through until its own hop has set one (Google AI Studio's shared previews) gives the import what it
   gave the browser. Nothing of ours is ever sent, and no address on another site gets them (safe-fetch.js
   siteCookieJar). They are used for this import only, never kept. */
/* A stylesheet is asked for as the browser that drew the page asks for it. A font service answers each browser
   with the files that browser can use: Google Fonts sends a plain fetcher fixed-weight .ttf files with none of a
   variable font's settings, so a page set in Fraunces lost its optical size and its large headings came out wider
   and heavier than the original's (making-ai-work, 15 Dec 2026); a browser is sent the variable .woff2 the
   original shows. Anything else is answered the same either way. */
var STYLESHEET_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function importRenderedPage(fb, importId, url, rawHtml, by, cookies) {
  return Promise.resolve().then(function () {
    var html = stripAllScriptTags(rawHtml);
    var jar = siteCookieJar(cookies, url);
    var getCss = function (href) {
      /* The address is read out of markup, where "&" is written "&amp;": left like that, a fonts stylesheet
         asked for several families answers with the first one only, and the page's other fonts are lost. */
      var abs; try { abs = new URL(String(href).replace(/&amp;/g, '&'), url).href; } catch (e) { return Promise.resolve(null); }
      return safeFetch(abs, { timeoutMs: 15000, maxBytes: 3 * 1024 * 1024, accept: /^text\/(?:css|plain)$/, headers: { Accept: 'text/css,*/*;q=0.1' }, userAgent: STYLESHEET_UA, siteCookies: jar })
        .then(function (r) { return r.status >= 200 && r.status < 300 ? r.body.toString('utf8') : null; })
        .catch(function (err) {
          console.error('import-lovable: stylesheet "' + abs + '" not fetched — ' + ((err && err.code) || (err && err.message)));
          return null;
        });
    };
    var getAsset = function (abs, kind) {
      var lim = importMedia.LIMITS[kind] || importMedia.LIMITS.image;
      /* fetchBytes: a picture heavier than a copy may be is fetched, then made smaller (import-media.js o.shrink) */
      return safeFetch(abs, { timeoutMs: lim.timeoutMs, maxBytes: lim.fetchBytes || lim.maxBytes, accept: importMedia.ACCEPT[kind] || importMedia.ACCEPT.image, siteCookies: jar })
        .then(function (r) { return r.status >= 200 && r.status < 300 ? { body: r.body, contentType: r.headers['content-type'] } : null; });
    };
    return processLovableImport(fb, importId, html, getCss, getAsset, null, { sourceUrl: url, createdBy: by ? String(by).slice(0, 200) : null });
  });
}

function handleImportLovable(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      /* a ZIP export is no longer taken (BE-054): the import reads the published site itself */
      if (body.zipBase64 != null) {
        return sendJson(res, 400, { error: 'A ZIP file can no longer be imported. Paste the address of your published Lovable site instead.', code: 'zip-not-supported' });
      }
      var url = body.url ? String(body.url).trim() : '';
      if (!url) return sendJson(res, 400, { error: 'Paste the address of your published Lovable site.', code: 'url-required' });
      /* The import's id is made here (BE-049): an importId sent with the request is not read, so no request can
         name — and write over — another import. */
      var importId = importStore.newImportId();
      var by = decoded && (decoded.email || (decoded.access && decoded.access.email)) || null;

      /* this product's own address is not a site to import (its pages would come back as the sign-in page), nor
         one that is not public */
      urlRefusal(req, url).then(function (refused) {
        if (refused) return sendJson(res, refused.status, { error: refused.message, code: refused.code });
        runImportLovableFromUrl(fb, res, importId, url, by);
      });
    }, BODY_LIMITS.small);
  });
}

/* POST /api/import-design { files: [{ name, data (base64) }] } — the design as a file: its .html page and pictures,
   or a .zip of its folder (lib/import-design.js). Who may, and how often, as for a link. The answer is the link
   import's, with the pictures the page names that were not given (missing). */
function handleImportDesign(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      importDesign.readUpload(body.files).then(function (up) {
        if (up.code) return sendJson(res, 400, { error: up.error, code: up.code });
        var importId = importStore.newImportId();
        var by = decoded && (decoded.email || (decoded.access && decoded.access.email)) || null;
        return importDesign.store(fb, importId, up).then(function (url) {
          runImportLovableFromUrl(fb, res, importId, url, by, { missing: up.missing, fileName: String(up.name || '').slice(0, 200) });
        });
      }).catch(function (err) {
        console.error('import-design: not imported — ' + (err && (err.stack || err.message)));
        if (!res.headersSent) sendJson(res, 500, { error: 'The design file could not be imported. Please try again.', code: 'upload-failed' });
      });
    }, BODY_LIMITS.design);
  });
}

function handleImportedTemplate(req, res) {
  var qs = new URLSearchParams(req.url.split('?')[1] || '');
  var importId = String(qs.get('eventId') || '').trim();
  if (!importId) return sendJson(res, 400, { error: 'eventId is required.' });
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(importId)) return sendJson(res, 400, { error: 'Invalid eventId.' });

  var fb = getFirebase();
  if (fb.error) return sendJson(res, 503, { error: fb.error });

  /* imports/<id>, or an import from before the move still at events/import-<id> (lib/import-store.js) */
  importStore.readRecord(fb, importId).then(function (rec) {
    if (!rec.data) return sendJson(res, 404, { error: IMPORT_NOT_FOUND, code: 'import-not-found' });
    var data = rec.data;
    /* an import that did not work says so, and why (BE-048) */
    if (data.importStatus === 'failed') return sendFailedImport(res, data);
    /* named after its page's title, never its address (BE-053) */
    var name = importPage.templateName(data);
    /* an import cut into sections: the page's frame around them comes with their markup (imported-section) */
    var cut = data.sectionsPath && Array.isArray(data.sections) && data.sections.length >= 2 ? data.sections : null;
    if (cut) {
      var ids = cut.map(function (x) { return x.id; });
      return sendJson(res, 200, {
        id: 'imported-' + importId, name: name, title: name, shared: [], fonts: [], design: {},
        header: 'none.html', footer: 'none.html', frame: true,
        body: { id: 'imported', class: 'microsite imported-microsite', style: {} },
        content: { map: [] },
        layout: { pinStart: ids.indexOf('nav') === 0 ? ['nav'] : [], pinEnd: ids[ids.length - 1] === 'footer' ? ['footer'] : [] },
        sections: cut.map(function (x) { return { id: x.id, name: x.name, etId: null, script: false }; })
      });
    }
    sendJson(res, 200, {
      id: 'imported-' + importId,
      name: name,
      title: name,
      shared: [],
      fonts: [],
      design: {},
      /* header/footer: 'none.html' (see templates/_shared/none.html), not the default header.html/
         footer.html — those are a real, visible "Shared header/footer — design to come" placeholder banner
         every OTHER template shows while the real unified ET chrome design is still pending. An imported
         design already captured its own complete, real header/nav/footer as part of the one opaque section
         below; stacking the generic placeholder on top of an already-finished site is wrong, not pending —
         confirmed visible in a real published page (the banner text literally appeared above the real
         imported content). */
      header: 'none.html',
      footer: 'none.html',
      body: { id: 'imported', class: 'microsite imported-microsite', style: {} },
      content: { map: [{ from: 'imported', section: 'imported', fill: [] }] },
      layout: { pinStart: ['imported'], pinEnd: [] },
      sections: [{ id: 'imported', name: 'Imported design', etId: null, script: false }]
    });
  }).catch(function (err) { sendFailure(res, 'imported-template', err, 'The imported design could not be loaded. Please try again.'); });
}

function handleImportedSection(req, res) {
  var qs = new URLSearchParams(req.url.split('?')[1] || '');
  var importId = String(qs.get('eventId') || '').trim();
  if (!importId) return sendJson(res, 400, { error: 'eventId is required.' });
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(importId)) return sendJson(res, 400, { error: 'Invalid eventId.' });

  var fb = getFirebase();
  if (fb.error) return sendJson(res, 503, { error: fb.error });

  importStore.readRecord(fb, importId).then(function (rec) {
    var data = rec.data;
    if (data && data.importStatus === 'failed') return sendFailedImport(res, data);
    if (!data || !data.sectionHtmlPath) {
      return sendJson(res, 404, { error: IMPORT_NOT_FOUND, code: 'import-not-found' });
    }
    /* ?all=1 — an import cut into sections: { frameOpen, frameClose, sections: { <id>: html } } */
    if (qs.get('all') === '1') {
      if (!data.sectionsPath) return sendJson(res, 404, { error: 'This import was not cut into sections.' });
      return fb.bucket.file(data.sectionsPath).download().then(function (contents) {
        var doc = JSON.parse(contents[0].toString('utf8')), byId = {};
        (doc.sections || []).forEach(function (x) { if (x && typeof x.id === 'string') byId[x.id] = safeImportedMarkup(x.html); });
        var frame = safeImportedFrame(doc.frameOpen, doc.frameClose);
        sendJson(res, 200, { frameOpen: frame.open, frameClose: frame.close, sections: byId });
      });
    }
    /* as JSON { html }, never as an HTML document of this app's own address (template-loader.js reads both) */
    return fb.bucket.file(data.sectionHtmlPath).download().then(function (contents) {
      sendJson(res, 200, { html: safeImportedMarkup(contents[0].toString('utf8')) });
    });
  }).catch(function (err) { sendFailure(res, 'imported-section', err, 'The imported design could not be loaded. Please try again.'); });
}

/* ---------- an imported page, made safe as it is served (BE-050) ----------
   Whatever is stored — an import made before the safety step, or a file changed in Storage since — is read through
   sanitize.js again before it reaches the editor. The page's stylesheets stay <style> elements with their marks
   (data-rv-imported-css: et-runtime.js reads the page's own end states from them; data-rv-imported-frame: the frame's
   layout), first, each through sanitizeCss; the markup goes through sanitizeHtml, which takes every <style> out of
   it. A <style> found inside the markup is kept as one more stylesheet at the front, never where it was (inside an
   <svg> a <style>'s text is read as markup). */
function importedStyleTag(block) {
  var css = sanitize.sanitizeCss(block && block.css);
  if (!css) return '';
  var a = (block && block.attrs) || {};
  var mark = has(a, 'data-rv-imported-frame') ? ' data-rv-imported-frame' : ' data-rv-imported-css="' + escAttr(a['data-rv-imported-css'] || 'page') + '"';
  return '<style' + mark + '>\n' + css + '\n</style>';
}
function safeImportedMarkup(html) {
  try {
    var styles = sanitize.styleBlocks(html).map(importedStyleTag).filter(Boolean).join('\n');
    var body = sanitize.sanitizeHtml(html, { profile: 'imported' }).html;
    return (styles ? styles + '\n' : '') + body;
  } catch (e) {
    console.error('imported-section: the markup could not be made safe, so none is served — ' + e.message);
    return '';
  }
}
/* The frame is the page's wrappers around its sections: an opening half and a closing half that are only whole
   together. They are read as one, with a mark between them that only this request knows, and cut again at it. */
function safeImportedFrame(open, close) {
  try {
    var mark = 'rvframe' + crypto.randomBytes(12).toString('hex');
    var styles = sanitize.styleBlocks(open).map(importedStyleTag).filter(Boolean).join('\n');
    var whole = sanitize.sanitizeHtml(String(open || '') + mark + String(close || ''), { profile: 'imported' }).html;
    var at = whole.indexOf(mark);
    if (at === -1 || whole.indexOf(mark, at + mark.length) !== -1) return { open: styles, close: '' };
    return { open: (styles ? styles + '\n' : '') + whole.slice(0, at), close: whole.slice(at + mark.length) };
  } catch (e) {
    console.error('imported-section: the page frame could not be made safe, so none is served — ' + e.message);
    return { open: '', close: '' };
  }
}

/* =====================================================================================================
   "IMPORT THE DESIGN AGAIN" — from the event console (edit-event-reimport.js), for an event made from an imported
   design: the latest version of the design brought in from the address it was imported from, through the same
   capture and import as above (a new import, under a new id), and the event moved onto it by lib/import-replace.js
   (one implementation with tools/reimport-lovable.js): the page as it was is kept first and can be put back.
     GET  /api/import-lovable/reimport?eventId=          -> { imported, sourceUrl, kept: [{ stamp, keptAt, version }] }
     POST /api/import-lovable/reimport { eventId }        -> { templateId, importId, was, kept, sourceUrl, repairs }
          takes as long as an import (45–65 s); the console then asks for the look check of the new import
     POST /api/import-lovable/put-back { eventId, stamp }  -> { templateId, version, kept }
   Who: the people who may save the event's site (an Editor with the Site editor, in the event's portal:
   lib/access-control.js WRITE_SECTIONS, lib/http.js requireAdmin). Only the draft side changes — the saved site, the
   editor previews and the staged page; the live site changes when the site is published again.
   ===================================================================================================== */
var importReplace = require('./import-replace');
var EVENT_ID_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
var FROM_FILE_RE = /^https:\/\/storage\.googleapis\.com\/[^/]+\/imports-src\//;
function refusal(status, message, code) { return Object.assign(new Error(message), { status: status, code: code }); }
function liveEventOf(fb, eventId) {
  return fb.db.collection('events').doc(eventId).get().then(function (snap) {
    var d = snap.exists ? (snap.data() || {}) : null;
    if (!d || !d.createdAt || d.deletedAt) throw refusal(404, 'This event could not be found.', 'event-not-found');
    return d;
  });
}
/* the event's import and the address it came from -> { templateId, sourceUrl }; refused when there is none */
function importOfEvent(fb, ev) {
  var tpl = String(ev.templateId || '');
  if (!importReplace.isImported(tpl)) return Promise.reject(refusal(400, 'This site was not made from an imported design, so there is nothing to import again.', 'not-imported'));
  return importStore.readRecord(fb, tpl.slice(9)).then(function (rec) {
    var url = rec.data && typeof rec.data.sourceUrl === 'string' ? rec.data.sourceUrl : '';
    if (!/^https?:\/\//i.test(url)) throw refusal(400, 'The address this design was imported from is not known, so it cannot be imported again.', 'no-link');
    /* a design brought in as a file (POST /api/import-design) has no link of its own to bring a newer version from */
    if (FROM_FILE_RE.test(url)) throw refusal(400, 'This design was imported from a file, so there is no link to bring a newer version from. Import the changed file from Create Event (Import a design).', 'from-file');
    return { templateId: tpl, sourceUrl: url };
  });
}
function hostOf(url) { try { return new URL(url).host; } catch (e) { return 'its address'; } }
/* The import's page as the site editor builds it before anyone changes it (the markup made safe as GET
   /api/imported-section serves it; the page around it as api-look-check.js importDocument writes it, which reads it
   the same way) -> Promise<html | null> */
function importPageOf(fb, importId) {
  return importStore.readRecord(fb, importId).then(function (rec) {
    var data = rec.data;
    if (!data) return null;
    var parts;
    if (data.sectionsPath && Array.isArray(data.sections) && data.sections.length >= 2) {
      parts = fb.bucket.file(data.sectionsPath).download().then(function (c) {
        var doc = JSON.parse(c[0].toString('utf8')), byId = {};
        (doc.sections || []).forEach(function (x) { if (x && typeof x.id === 'string') byId[x.id] = safeImportedMarkup(x.html); });
        return { sections: data.sections.map(function (x) { return { id: x.id, html: byId[x.id] || '<div></div>' }; }), frame: safeImportedFrame(doc.frameOpen, doc.frameClose) };
      });
    } else if (data.sectionHtmlPath) {
      parts = fb.bucket.file(data.sectionHtmlPath).download().then(function (c) { return { sections: [{ id: 'imported', html: safeImportedMarkup(c[0].toString('utf8')) }], frame: null }; });
    } else return null;
    return parts.then(function (p) { return require('./api-look-check').importDocument(importId, (data.page && data.page.title) || '', p.sections, p.frame); });
  });
}
/* a refusal as written; the site lease's own answer (httpError: status and body); else the import's sentence */
function sendReplaceFailure(res, err, what, friendly) {
  if (err && err.status && err.body) return sendJson(res, err.status, err.body);
  if (err && err.status && err.status < 500 && err.message) return sendJson(res, err.status, { error: err.message, code: err.code || 'refused' });
  if (err && err.code && importCheck.WORDS[err.code]) return sendImportFailure(res, err);
  return sendFailure(res, what, err, friendly);
}
function emailOf(decoded) { return decoded && (decoded.email || (decoded.access && decoded.access.email)) || null; }
function noLease(res) { return sendJson(res, 503, { error: 'This part of the service is not available right now. Please try again shortly.', code: 'module-unavailable' }); }

function handleReimportInfo(req, res) {
  requireAdmin(req, res, function (fb) {
    var eventId = String(new URLSearchParams(String(req.url || '').split('?')[1] || '').get('eventId') || '').trim();
    if (!EVENT_ID_RE.test(eventId)) return sendJson(res, 400, { error: 'Invalid eventId.', code: 'event-id' });
    liveEventOf(fb, eventId).then(function (ev) {
      var imported = importReplace.isImported(ev.templateId);
      var link = imported ? importOfEvent(fb, ev).then(function (f) { return { url: f.sourceUrl }; }, function (err) { return { url: '', fromFile: !!(err && err.code === 'from-file') }; }) : Promise.resolve({ url: '' });
      return Promise.all([link, importReplace.listKept(fb, eventId, 5)]).then(function (got) {
        sendJson(res, 200, { imported: imported, sourceUrl: got[0].url, fromFile: !!got[0].fromFile, kept: got[1].map(function (k) { return { stamp: k.stamp, keptAt: k.keptAt, version: k.version }; }) });
      });
    }).catch(function (err) { sendReplaceFailure(res, err, 'reimport info', 'This could not be read just now. Please try again.'); });
  });
}

function handleReimport(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      var eventId = String(body.eventId || '').trim();
      if (!EVENT_ID_RE.test(eventId)) return sendJson(res, 400, { error: 'Invalid eventId.', code: 'event-id' });
      if (!siteLock) return noLease(res);
      var found = null, importId = '', result = null, page = null, locked = false;
      var token = crypto.randomBytes(12).toString('hex');
      liveEventOf(fb, eventId).then(function (ev) { return importOfEvent(fb, ev); }).then(function (f) {
        found = f;
        return urlRefusal(req, f.sourceUrl);
      }).then(function (refused) {
        if (refused) throw refused;
        importId = importStore.newImportId();
        return importFromUrl(fb, importId, found.sourceUrl, emailOf(decoded));
      }).then(function (r) {
        result = r;
        /* the preview shows the new import at once (the staged page); without it, it shows what Save makes */
        return importPageOf(fb, importId).then(null, function (err) {
          console.error('import-lovable: the page of import-' + importId + ' could not be built for the preview of ' + eventId + ' — ' + (err && err.message));
          return null;
        });
      }).then(function (p) {
        page = p;
        /* the event is changed only while nobody else writes its site, and only if it is still on the import that was
           brought in again (another re-import, or a design changed meanwhile, is not written over) */
        return siteLock.acquire(fb, eventId, token, function (data) {
          return String(data.templateId || '') === found.templateId ? null
            : refusal(409, 'The design of this site was changed while it was being imported. Nothing was replaced: please try again.', 'design-changed');
        });
      }).then(function (data) {
        locked = true;
        return importReplace.useImport(fb, eventId, data, result.templateId, {
          who: decoded, page: page,
          words: 'The design was imported again from ' + hostOf(found.sourceUrl) + ' (the page from before is kept)',
          commit: function (changes) { return siteLock.commit(fb, eventId, token, changes); }
        });
      }).then(function (out) {
        sendJson(res, 200, { templateId: out.templateId, importId: importId, was: out.was, kept: out.kept, sourceUrl: found.sourceUrl, repairs: result.repairs || [] });
      }).catch(function (err) {
        var release = locked ? Promise.resolve(siteLock.release(fb, eventId, token)).then(null, function () {}) : Promise.resolve();
        return release.then(function () { sendReplaceFailure(res, err, 'reimport', 'The design could not be imported again. Please try again in a minute.'); });
      });
    }, BODY_LIMITS.small);
  });
}

function handlePutBack(req, res) {
  requireAdmin(req, res, function (fb, decoded) {
    parseJsonBody(req, res, function (body) {
      var eventId = String(body.eventId || '').trim(), stamp = String(body.stamp || '').trim();
      if (!EVENT_ID_RE.test(eventId)) return sendJson(res, 400, { error: 'Invalid eventId.', code: 'event-id' });
      if (!importReplace.isStamp(stamp)) return sendJson(res, 400, { error: 'Choose the page to put back.', code: 'stamp' });
      if (!siteLock) return noLease(res);
      var token = crypto.randomBytes(12).toString('hex'), locked = false;
      liveEventOf(fb, eventId).then(function () {
        return importReplace.readKept(fb, eventId, stamp);
      }).then(function (kept) {
        if (!kept || !importReplace.isImported(kept.templateId)) throw refusal(404, 'That earlier page could not be found.', 'nothing-kept');
        return siteLock.acquire(fb, eventId, token, null);
      }).then(function (data) {
        locked = true;
        return importReplace.restoreSite(fb, eventId, data, stamp, {
          who: decoded, commit: function (changes) { return siteLock.commit(fb, eventId, token, changes); }
        });
      }).then(function (out) {
        sendJson(res, 200, { templateId: out.templateId, version: out.version, kept: out.kept });
      }).catch(function (err) {
        var release = locked ? Promise.resolve(siteLock.release(fb, eventId, token)).then(null, function () {}) : Promise.resolve();
        return release.then(function () { sendReplaceFailure(res, err, 'put back', 'The page from before could not be put back. Please try again.'); });
      });
    }, BODY_LIMITS.small);
  });
}

module.exports = { wire, handleImportLovable, handleImportDesign, handleImportedTemplate, handleImportedSection, safeImportedMarkup, safeImportedFrame,
  handleReimportInfo, handleReimport, handlePutBack };
/* how a stylesheet is asked for: tools/repair-import-fonts.js asks Google Fonts again the same way for the imports made before */
module.exports.STYLESHEET_UA = STYLESHEET_UA;
/* what lib/api.js's _testHooks hands the tests and tools/ from this file (read there on first use) */
module.exports._testHooks = { processLovableImport, runImportLovableFromUrl, importFromUrl, importRenderedPage, recordImportFailure, safeImportedMarkup, safeImportedFrame, handleImportedSection,
  importPageOf };
