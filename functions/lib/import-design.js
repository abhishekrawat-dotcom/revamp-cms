/* A design brought as a file (owner, 18 Dec 2026: Cyber Premier League's design came as a downloaded HTML file, and
   only a link could be imported, so it was moved across by hand, section by section — and the first try kept the
   old header and backgrounds). Create Event's "Import a design" now takes the file too: the .html page and its
   pictures, or a .zip of its folder. It goes through the same import as a link (lib/api-import.js): the files are
   put where a browser can open them, at an address nobody can guess (under the import's own new id), and that
   address is imported like a published site — the copier draws it, presses its buttons, records its motion, and
   the look check later compares the copy with it. They stay there: they are the design's original.

     readUpload(files)  -> Promise<{ html: path, files: [{ path, data: Buffer, type }], missing: [names], name } | { error, code }>
                          files: [{ name, data: base64 }] as Create Event sends them
     store(fb, importId, upload) -> Promise<url of the page>
     LIMITS, typeOf(path)
   A loose picture is put where the page asks for it: its references (src, href, srcset, url(…), in the page and in
   its stylesheets) are matched to the files given by name, so a person need not rebuild the folder. A picture the
   page names but that was not given is listed (missing), so the person knows what to add. */
'use strict';

var path = require('path').posix;

var MB = 1024 * 1024;
var LIMITS = { files: 400, fileBytes: 15 * MB, totalBytes: 20 * MB, unzippedBytes: 60 * MB };
var TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg'
};
/* what a page names that a person would have to add (a stylesheet or script it names is said too) */
var NAMED = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|mp3|css|m?js)$/i;

function extOf(p) { var m = /\.([a-z0-9]+)$/i.exec(String(p)); return m ? m[1].toLowerCase() : ''; }
function typeOf(p) { return TYPES[extOf(p)] || ''; }
function fail(code, error) { return { code: code, error: error }; }

/* a path inside the upload: forward slashes, no leading slash, no "..", no hidden or system files */
function cleanPath(p) {
  var s = String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!s || /(^|\/)\.\.(\/|$)/.test(s)) return '';
  var n = path.normalize(s);
  if (n.startsWith('..') || /(^|\/)(__MACOSX|\.[^/]*)(\/|$)/.test(n)) return '';
  return n;
}

/* the addresses a page or stylesheet names that point at files of its own (not another site, not data:) */
function references(text, isCss) {
  var out = [], t = String(text || '');
  function add(u) {
    u = String(u || '').trim().replace(/^['"]|['"]$/g, '').replace(/&amp;/g, '&');
    if (!u || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\{|\$)/i.test(u)) return;
    u = u.split('#')[0].split('?')[0];
    try { u = decodeURIComponent(u); } catch (e) { /* as written */ }
    if (u && out.indexOf(u) === -1) out.push(u);
  }
  var m, re;
  if (!isCss) {
    re = /\s(?:src|href|poster|data-src|data-background|content)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
    while ((m = re.exec(t))) add(m[1]);
    re = /\ssrcset\s*=\s*("[^"]*"|'[^']*')/gi;
    while ((m = re.exec(t))) m[1].slice(1, -1).split(',').forEach(function (part) { add(part.trim().split(/\s+/)[0]); });
  }
  re = /url\(\s*("[^"]*"|'[^']*'|[^)]*)\s*\)/gi;
  while ((m = re.exec(t))) add(m[1]);
  re = /@import\s+("[^"]*"|'[^']*')/gi;
  while ((m = re.exec(t))) add(m[1]);
  return out;
}

function fromZip(buf) {
  var JSZip;
  try { JSZip = require('jszip'); } catch (e) { return Promise.resolve(fail('zip-unreadable', 'A .zip file cannot be read here. Choose the page file and its pictures instead.')); }
  return JSZip.loadAsync(buf).then(function (zip) {
    var entries = [];
    zip.forEach(function (rel, entry) { if (!entry.dir) entries.push(entry); });
    if (entries.length > LIMITS.files) return fail('too-many-files', 'The .zip holds more than ' + LIMITS.files + ' files. Keep only the page and what it uses.');
    var total = 0, files = [];
    return entries.reduce(function (p, entry) {
      return p.then(function (stop) {
        if (stop) return stop;
        var at = cleanPath(entry.name);
        if (!at || !typeOf(at)) return null;
        return entry.async('nodebuffer').then(function (data) {
          total += data.length;
          if (data.length > LIMITS.fileBytes || total > LIMITS.unzippedBytes) return fail('too-large', 'The design is too large to import (at most ' + (LIMITS.unzippedBytes / MB) + ' MB unpacked).');
          files.push({ path: at, data: data });
          return null;
        });
      });
    }, Promise.resolve(null)).then(function (stop) { return stop || { files: files }; });
  }, function () { return fail('zip-unreadable', 'That .zip file could not be opened. Choose it again, or choose the page file and its pictures.'); });
}

/* the page of an upload: index.html nearest the top, else the only page */
function pickPage(files) {
  var pages = files.filter(function (f) { return /\.html?$/i.test(f.path); });
  if (!pages.length) return null;
  var idx = pages.filter(function (f) { return /(^|\/)index\.html?$/i.test(f.path); });
  var pool = idx.length ? idx : pages.length === 1 ? pages : null;
  if (!pool) return 'many';
  pool.sort(function (a, b) { return a.path.split('/').length - b.path.split('/').length; });
  return pool[0];
}

function readUpload(list) {
  return Promise.resolve().then(function () {
    if (!Array.isArray(list) || !list.length) return fail('no-files', 'Choose the design file.');
    if (list.length > LIMITS.files) return fail('too-many-files', 'Choose at most ' + LIMITS.files + ' files.');
    var given = [], total = 0;
    for (var i = 0; i < list.length; i++) {
      var f = list[i] || {}, name = cleanPath(path.basename(String(f.name || '').replace(/\\/g, '/')));
      var data = typeof f.data === 'string' ? Buffer.from(f.data, 'base64') : null;
      if (!name || !data) continue;
      total += data.length;
      if (data.length > LIMITS.fileBytes || total > LIMITS.totalBytes) return fail('too-large', 'The files are too large to import together (at most ' + (LIMITS.totalBytes / MB) + ' MB). Make the pictures smaller, or leave the largest out.');
      given.push({ path: name, data: data });
    }
    var zips = given.filter(function (f) { return /\.zip$/i.test(f.path); });
    if (zips.length > 1) return fail('many-zips', 'Choose one .zip file.');
    return (zips.length ? fromZip(zips[0].data).then(function (z) {
      if (z.code) return z;
      /* loose files chosen beside the .zip are added where the page asks for them, like any loose file */
      return { files: z.files, loose: given.filter(function (f) { return f !== zips[0] && typeOf(f.path); }), zipped: true, name: zips[0].path };
    }) : Promise.resolve({ files: [], loose: given.filter(function (f) { return typeOf(f.path); }), zipped: false })).then(function (u) {
      if (u.code) return u;
      var all = u.files.concat(u.loose);
      var page = pickPage(all);
      if (!page) return fail('no-page', 'No web page (.html file) was chosen. Choose the design\u2019s .html file, or a .zip that holds it.');
      if (page === 'many') return fail('many-pages', 'More than one web page was chosen. Choose the design\u2019s main .html file (or name it index.html).');
      var root = path.dirname(page.path) === '.' ? '' : path.dirname(page.path) + '/';
      var out = {}, missing = [];
      u.files.forEach(function (f) { out[f.path] = f; });
      /* every file the page names, and every file a stylesheet it uses names, read relative to where each one
         ends up (a loose stylesheet is placed first, then what it names is looked for from there) */
      var loose = {}, placed = {}, seen = {}, queue = [];
      u.loose.forEach(function (f) { if (f !== page) loose[path.basename(f.path).toLowerCase()] = f; });
      function want(from, text, isCss) {
        var base = path.dirname(from) === '.' ? '' : path.dirname(from) + '/';
        references(text, isCss).forEach(function (r) {
          /* "../fonts/x.woff2" from css/ is fonts/x.woff2; only a path that leaves the design's folder is refused */
          var rel = r.charAt(0) === '/' ? r.slice(1) : base + r, n = path.normalize(rel);
          var at = n.startsWith('..') ? '' : cleanPath(n);
          if (at && !seen[at]) { seen[at] = true; queue.push(at); }
        });
      }
      want(page.path, page.data.toString('utf8'), false);
      for (var q = 0; q < queue.length; q++) {
        var at = queue[q], f = out[at];
        if (!f) {
          var lf = loose[path.basename(at).toLowerCase()];
          if (lf) { f = out[at] = { path: at, data: lf.data }; placed[lf.path] = true; }
          else if (NAMED.test(at)) missing.push(path.basename(at));
        }
        if (f && /\.css$/i.test(at)) want(at, f.data.toString('utf8'), true);
      }
      /* a loose file the page does not name sits beside the page (a script may still ask for it) */
      u.loose.forEach(function (f) { if (f === page || placed[f.path]) return; var at = root + f.path; if (!out[at]) out[at] = { path: at, data: f.data }; });
      if (!out[page.path]) out[page.path] = page;
      var files = Object.keys(out).map(function (k) { return { path: k, data: out[k].data, type: typeOf(k) }; });
      return { html: page.path, files: files, missing: missing.filter(function (n, i, a) { return a.indexOf(n) === i; }).slice(0, 40), name: u.name || path.basename(page.path) };
    });
  });
}

/* the files saved under imports-src/<importId>/, each readable by anyone who has the address (it holds the import's
   own unguessable id), as a published site is -> the page's address */
function store(fb, importId, upload) {
  var prefix = 'imports-src/' + importId + '/';
  return Promise.all(upload.files.map(function (f) {
    return fb.bucket.file(prefix + f.path).save(f.data, {
      resumable: false, predefinedAcl: 'publicRead', metadata: { contentType: f.type || 'application/octet-stream', cacheControl: 'public, max-age=300' }
    });
  })).then(function () {
    return 'https://storage.googleapis.com/' + fb.bucket.name + '/' + prefix + upload.html.split('/').map(encodeURIComponent).join('/');
  });
}

module.exports = { readUpload, store, references, cleanPath, typeOf, LIMITS };
