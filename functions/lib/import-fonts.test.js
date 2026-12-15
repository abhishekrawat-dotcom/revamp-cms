/* node functions/lib/import-fonts.test.js — exits 1 on any failure. No network, no Firebase.
   An import asks for each stylesheet as a browser does, so a font service sends the files the original page shows
   (Google Fonts sends a plain fetcher fixed-weight .ttf files without a variable font's settings — making-ai-work,
   15 Dec 2026: its Fraunces headings came out wider and heavier than the original's). */
var path = require('path');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }

/* safeFetch stood in for, before lib/api-import.js reads it */
var calls = [];
var sfPath = require.resolve('./safe-fetch');
var real = require('./safe-fetch');
require.cache[sfPath].exports = Object.assign({}, real, {
  safeFetch: function (url, opts) { calls.push({ url: url, opts: opts || {} }); return Promise.resolve({ status: 200, headers: { 'content-type': 'text/css' }, body: Buffer.from('h1{color:red}') }); }
});
var api = require('./api-import');
api.wire({
  BODY_LIMITS: {}, TOKEN_KIT: {}, has: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); },
  scrapeLovableUrl: function () {}, sendFailure: function () {}, stripAllScriptTags: function (s) { return s; },
  extractStylesheetLinks: function (html) {
    var hrefs = [], re = /<link[^>]+href="([^"]+)"[^>]*>/g, m;
    while ((m = re.exec(html))) hrefs.push(m[1]);
    return { html: html.replace(re, ''), cssHrefs: hrefs };
  }
});
/* just enough of a database for the import to reach its stylesheets (what comes after is not this test's) */
var doc = { get: function () { return Promise.resolve({ exists: false }); }, set: function () { return Promise.resolve(); }, update: function () { return Promise.resolve(); }, collection: function () { return col; } };
var col = { doc: function () { return doc; }, add: function () { return Promise.resolve(doc); } };
var fb = { db: { collection: function () { return col; } }, bucket: { name: 'b', file: function () { return { save: function () { return Promise.resolve(); } }; } } };

var page = '<html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,200..500&amp;family=Inter+Tight:wght@400;500&amp;display=swap">' +
  '<link rel="stylesheet" href="/assets/index.css"></head><body><section><h1>Making AI Work</h1><p>' + 'Words. '.repeat(40) + '</p></section></body></html>';

api._testHooks.importRenderedPage(fb, 'imp-test', 'https://example.lovable.app/', page, 'qa').catch(function () { /* later steps need more than this stand-in */ })
  .then(function () {
    var css = calls.filter(function (c) { return /\.css|css2/.test(c.url); });
    ok(css.length === 2, 'both stylesheets are asked for', JSON.stringify(calls.map(function (c) { return c.url; })));
    var fonts = css.filter(function (c) { return /fonts\.googleapis\.com/.test(c.url); })[0] || { opts: {} };
    ok(/family=Inter\+Tight/.test(fonts.url || '') && !/&amp;/.test(fonts.url || ''), 'the fonts address keeps every family ("&amp;" read as "&")', fonts.url);
    css.forEach(function (c) {
      var ua = c.opts.userAgent || '';
      ok(/^Mozilla\/5\.0 /.test(ua) && /Chrome\/\d{3}\./.test(ua) && /Safari\//.test(ua), 'asked for as a current Chrome asks: ' + c.url, ua);
      ok(/text\/css/.test((c.opts.headers || {}).Accept || ''), 'still says it wants CSS: ' + c.url);
      ok(String(c.opts.accept) === String(/^text\/(?:css|plain)$/), 'still takes CSS only: ' + c.url);
    });
    /* the files the page links to (pictures, fonts, films) are not asked for as a browser: only stylesheets */
    calls.filter(function (c) { return !/\.css|css2/.test(c.url); }).forEach(function (c) {
      ok(!c.opts.userAgent, 'a file that is not a stylesheet is fetched as before: ' + c.url);
    });
    if (failures.length) { console.log('import-fonts: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
    console.log('import-fonts: all ' + checks + ' checks passed');
  });
