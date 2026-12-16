/* node functions/lib/repair-import-fonts.test.js — exits 1 on any failure. No network, no Firebase (a bucket in memory).
   tools/repair-import-fonts.js: the fixed-weight Google Fonts blocks of the Lovable imports made before 15 Dec 2026
   (Google Fonts answered the import's plain fetcher with one static .ttf per weight) replaced by what a browser gets,
   asked by the page's own fonts link; every other byte of each file as it was; nothing written for a family whose
   answer does not do; undo puts each file back byte for byte. */
var tool = require('../../tools/repair-import-fonts.js');
var STYLESHEET_UA = require('./api-import').STYLESHEET_UA;
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }

/* ---------- what the old import stored (as on test-event-5 and trendies-award) ---------- */
function oldBlock(family, weight, style, display, extra) {
  return '@font-face {\n  font-family: \'' + family + '\';\n  font-style: ' + (style || 'normal') + ';\n  font-weight: ' + weight + ';\n' + (extra || '') +
    (display ? '  font-display: ' + display + ';\n' : '') + '  src: url(https://fonts.gstatic.com/s/' + family.toLowerCase().replace(/ /g, '') + '/v15/' + weight + (style === 'italic' ? 'i' : '') + '.ttf) format(\'truetype\');\n}';
}
var LINK = 'https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,300;8..60,700&amp;amp;family=Inter:wght@300;400&amp;amp;display=swap';
var SERIF_OLD = [oldBlock('Source Serif 4', 300), oldBlock('Source Serif 4', 700)].join('\n');
var BEFORE_CSS = '<style data-rv-imported-css="/assets/index.css">\nh1{font-family:\'Source Serif 4\'}\n</style>\n<style data-rv-imported-css="' + LINK + '">\n';
var AFTER_CSS = '\n\n</style>\n<div class="rv-imported"><h1 class="font-serif">Edited by people — “kept”</h1><p>Words &amp; more</p></div>';
var PAGE = BEFORE_CSS + SERIF_OLD + AFTER_CSS;

/* ---------- Google's answer to a browser (comments and subsets as it sends them) ---------- */
function newBlocks(family, weights, style, display) {
  return ['latin-ext', 'latin'].map(function (sub) {
    return '/* ' + sub + ' */\n@font-face {\n  font-family: \'' + family + '\';\n  font-style: ' + (style || 'normal') + ';\n  font-weight: ' + weights + ';\n' +
      (display ? '  font-display: ' + display + ';\n' : '') + '  src: url(https://fonts.gstatic.com/s/x/v1/' + sub + (style === 'italic' ? 'i' : '') + '.woff2) format(\'woff2\');\n  unicode-range: U+0000-00FF;\n}\n';
  }).join('');
}

/* 1. block detection */
var blocks = tool.findBlocks(PAGE);
ok(blocks.length === 2 && blocks.every(function (b) { return b.old && b.level === 0 && b.family === 'Source Serif 4'; }), 'both fixed-weight blocks found as old, at level 0', JSON.stringify(blocks.map(function (b) { return [b.family, b.old, b.level]; })));
var plan = tool.planText(PAGE);
ok(plan.groups.length === 1 && plan.groups[0].blocks.length === 2, 'one run of the family', JSON.stringify(plan.groups.map(function (g) { return g.family; })));
ok(plan.groups[0].link === 'https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,300;8..60,700&family=Inter:wght@300;400&display=swap', 'the page\'s own fonts link read off its <style> (&amp;amp; read as the import read it)', plan.groups[0].link);
var spec = tool.specFromLink(plan.groups[0].link, 'Source Serif 4');
ok(spec === 'Source+Serif+4:opsz,wght@8..60,300;8..60,700', 'the family\'s part of the link, axes as the original asked', spec);
ok(tool.specFromLink(plan.groups[0].link, 'Inter') === 'Inter:wght@300;400', 'another family of the same link');
ok(tool.specFromLink(plan.groups[0].link, 'Roboto') === '', 'a family the link does not name: no spec');
/* a page the editor saved escaped the attribute once more (trendies-award, making-ai-work: &amp;amp;amp;) */
var SAVED = PAGE.replace(LINK, LINK.replace(/&amp;amp;/g, '&amp;amp;amp;'));
ok(tool.planText(SAVED).groups[0].link === plan.groups[0].link, 'a link escaped once more by the editor is read the same', tool.planText(SAVED).groups[0].link);
ok(tool.requestUrl(spec, '') === 'https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,300;8..60,700', 'the request keeps the old blocks\' font-display (none here)');
var woffAlready = tool.findBlocks(newBlocks('Inter', '300 700', 'normal', 'swap'));
ok(woffAlready.length === 2 && woffAlready.every(function (b) { return !b.old && !b.odd; }), 'a variable .woff2 block is not old');

/* 2. replacement, byte-identical elsewhere */
var g = plan.groups[0];
var keyOf = function (fam, sp, disp) { return fam + '|' + sp + '|' + (disp || ''); };
var answer = tool.checkAnswer(newBlocks('Source Serif 4', '300', 'normal') + newBlocks('Source Serif 4', '700', 'normal'), 'Source Serif 4', g.blocks, '');
ok(answer.css && answer.blocks === 4 && !/\/\*/.test(answer.css), 'the answer passes and is kept as the import keeps CSS (comments out)', JSON.stringify(answer).slice(0, 200));
var answers = {}; answers[keyOf('Source Serif 4', spec, '')] = answer;
var r = tool.repairText('events/x/site/page.html', PAGE, answers, null);
ok(r.changed && r.replaced.join() === 'Source Serif 4', 'the file changes for that family', JSON.stringify(r.notes));
ok(r.text.indexOf(BEFORE_CSS) === 0 && r.text.slice(-AFTER_CSS.length) === AFTER_CSS, 'every byte before and after the old blocks as it was');
ok(r.text === BEFORE_CSS + answer.css + AFTER_CSS, 'exactly the old blocks replaced by the new ones');
ok(!/\.ttf/.test(r.text) && (r.text.match(/\.woff2/g) || []).length === 4, 'no fixed-weight file left; the variable files named');
ok(tool.planText(r.text).groups.length === 0, 'run again, nothing left to do');

/* 3. italics kept; an answer without them refused */
var ITAL_LINK = 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&amp;amp;display=swap';
var ITAL_PAGE = '<style data-rv-imported-css="' + ITAL_LINK + '">\n' + [oldBlock('Playfair Display', 400, 'italic', 'swap'), oldBlock('Playfair Display', 400, 'normal', 'swap'), oldBlock('Playfair Display', 700, 'normal', 'swap')].join('\n') + '\n</style><p>x</p>';
var ip = tool.planText(ITAL_PAGE).groups[0];
ok(ip && ip.display === 'swap' && ip.blocks.length === 3, 'italic and upright blocks one run, font-display swap');
var ispec = tool.specFromLink(ip.link, 'Playfair Display');
ok(ispec === 'Playfair+Display:ital,wght@0,400;0,700;1,400', 'the italic axis asked for as the original did', ispec);
var noItal = tool.checkAnswer(newBlocks('Playfair Display', '400 700', 'normal', 'swap'), 'Playfair Display', ip.blocks, 'swap');
ok(!noItal.css && /400 italic/.test(noItal.why), 'an answer without the italic is refused', JSON.stringify(noItal));
var withItal = tool.checkAnswer(newBlocks('Playfair Display', '400', 'italic', 'swap') + newBlocks('Playfair Display', '400 700', 'normal', 'swap'), 'Playfair Display', ip.blocks, 'swap');
ok(withItal.css, 'an answer with the italic passes', withItal.why);
var ia = {}; ia[keyOf('Playfair Display', ispec, 'swap')] = withItal;
var ir = tool.repairText('p.html', ITAL_PAGE, ia, null);
ok(ir.changed && /font-style: italic;/.test(ir.text) && /font-display: swap;/.test(ir.text), 'the italic and font-display kept');
var noDisplay = tool.checkAnswer(newBlocks('Playfair Display', '400', 'italic') + newBlocks('Playfair Display', '400 700', 'normal'), 'Playfair Display', ip.blocks, 'swap');
ok(!noDisplay.css && /font-display/.test(noDisplay.why), 'an answer that drops font-display is refused');
ok(!tool.checkAnswer('@font-face {\n  font-family: \'Playfair Display\';\n  font-style: normal;\n  font-weight: 400;\n  font-display: swap;\n  src: url(https://fonts.gstatic.com/s/p/v1/a.ttf) format(\'truetype\');\n}', 'Playfair Display', ip.blocks.slice(1, 2), 'swap').css, 'a fixed-weight answer is refused');
ok(!tool.checkAnswer('<html>blocked</html>', 'Playfair Display', ip.blocks, 'swap').css, 'an answer that is not CSS is refused');
ok(!tool.checkAnswer(newBlocks('Lora', '400', 'normal', 'swap'), 'Playfair Display', ip.blocks.slice(1, 2), 'swap').css, 'an answer for another family is refused');

/* 4. a failure leaves the file untouched */
var bad = {}; bad[keyOf('Source Serif 4', spec, '')] = { why: 'Google Fonts answered 500' };
var fr = tool.repairText('events/x/site/page.html', PAGE, bad, null);
ok(!fr.changed && fr.text === PAGE && /500/.test(fr.families['Source Serif 4'].why), 'a failed request: the file exactly as it was, and why', JSON.stringify(fr.families));
var fr2 = tool.repairText('events/x/site/page.html', PAGE, {}, null);
ok(!fr2.changed && fr2.text === PAGE, 'no answer: the file as it was');
var ODD = PAGE.replace("  font-weight: 700;\n", "  font-weight: 700;\n  font-feature-settings: 'liga';\n");
var or = tool.repairText('p.html', ODD, answers, null);
ok(!or.changed && or.text === ODD && or.notes.some(function (n) { return /not of the expected shape/.test(n); }), 'a block not understood: its family left as it is, and said', JSON.stringify(or.notes));

/* several families one after another (trendies-award: Anton, Archivo, Montserrat): each replaced in its place */
var MULTI_LINK = 'https://fonts.googleapis.com/css2?family=Anton&amp;amp;family=Archivo:wght@400;700&amp;amp;display=swap';
var MULTI = '<style data-rv-imported-css="' + MULTI_LINK + '">\n' + [oldBlock('Anton', 400, 'normal', 'swap'), oldBlock('Archivo', 400, 'normal', 'swap', '  font-stretch: normal;\n'), oldBlock('Archivo', 700, 'normal', 'swap', '  font-stretch: normal;\n')].join('\n') + '\n</style>';
var mp = tool.planText(MULTI);
ok(mp.groups.length === 2 && mp.groups[0].family === 'Anton' && mp.groups[1].family === 'Archivo', 'two families, two runs in order', JSON.stringify(mp.groups.map(function (x) { return x.family; })));
var ma = {};
ma[keyOf('Anton', 'Anton', 'swap')] = tool.checkAnswer(newBlocks('Anton', '400', 'normal', 'swap'), 'Anton', mp.groups[0].blocks, 'swap');
ma[keyOf('Archivo', 'Archivo:wght@400;700', 'swap')] = { why: 'the request failed (ETIMEDOUT)' };
var mr = tool.repairText('p.html', MULTI, ma, null);
ok(mr.changed && mr.replaced.join() === 'Anton' && (mr.text.match(/archivo\/v15\/\d+\.ttf/g) || []).length === 2, 'one family repaired, the one whose request failed left whole', mr.text.slice(0, 300));
ok(mr.text.slice(mr.text.indexOf('@font-face {\n  font-family: \'Archivo\'')) === MULTI.slice(MULTI.indexOf('@font-face {\n  font-family: \'Archivo\'')), 'the failed family\'s blocks byte for byte');

/* the same in a JSON file (site/snapshot.json, sections.json): read and written inside the string */
var JSON_TEXT = JSON.stringify({ v: 2, frameOpen: PAGE, n: 1 });
var jp = tool.planText(JSON_TEXT, true);
ok(jp.groups.length === 1 && jp.groups[0].level === 1 && jp.groups[0].link === plan.groups[0].link, 'in JSON: found inside the string, link read the same', JSON.stringify(jp.groups.map(function (x) { return [x.level, x.link]; })));
var jr = tool.repairText('events/x/site/snapshot.json', JSON_TEXT, answers, null);
ok(jr.changed && JSON.parse(jr.text).frameOpen === r.text && JSON.parse(jr.text).n === 1, 'in JSON: still parses, its string repaired exactly as the page is');
var jStart = JSON_TEXT.indexOf('@font-face'), jEnd = JSON_TEXT.lastIndexOf('}', JSON_TEXT.lastIndexOf('</style>')) + 1;
ok(jr.text.slice(0, jStart) === JSON_TEXT.slice(0, jStart) && jr.text.slice(jr.text.length - (JSON_TEXT.length - jEnd)) === JSON_TEXT.slice(jEnd), 'in JSON: every byte outside the blocks as it was');

/* families the link names that the page has no font for (lost before the import read "&amp;" right): only with --add-lost */
var lost = tool.lostIn(PAGE, false);
ok(lost.length === 1 && lost[0].families.map(function (f) { return f.family; }).join() === 'Inter' && lost[0].display === 'swap' && lost[0].at === PAGE.indexOf(AFTER_CSS), 'a lost family found, to go after the last block of its <style>', JSON.stringify(lost));
ok(r.lost.join() === 'Inter' && r.added.length === 0, 'without --add-lost a lost family is reported, not added');
var la = {}; la[keyOf('Source Serif 4', spec, '')] = answer;
var interCss = tool.checkAnswer(newBlocks('Inter', '300 400', 'normal', 'swap'), 'Inter', [], 'swap');
la[keyOf('Inter', 'Inter:wght@300;400', 'swap')] = interCss;
var lr = tool.repairText('p.html', PAGE, la, null, { addLost: true });
ok(lr.changed && lr.added.join() === 'Inter' && lr.text === BEFORE_CSS + answer.css + '\n' + interCss.css + AFTER_CSS, 'with --add-lost: the lost family added after the repaired blocks, nothing else changed', lr.text.slice(BEFORE_CSS.length, BEFORE_CSS.length + 120));
var reqsL = tool.requestsFor([{ name: 'p.html', text: PAGE }], null, { addLost: true });
ok(reqsL.some(function (q) { return q.lost && q.url === 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400&display=swap'; }), 'a lost family asked by the page\'s own link, with its display', JSON.stringify(reqsL.map(function (q) { return q.url; })));
la[keyOf('Inter', 'Inter:wght@300;400', 'swap')] = { why: 'Google Fonts answered 404' };
var lr2 = tool.repairText('p.html', PAGE, la, null, { addLost: true });
ok(lr2.text === r.text && lr2.added.length === 0 && /404/.test(lr2.families.Inter.why), 'a lost family whose request fails is not added; the rest goes ahead');
la[keyOf('Inter', 'Inter:wght@300;400', 'swap')] = interCss;
var ljr = tool.repairText('events/x/site/snapshot.json', JSON_TEXT, la, null, { addLost: true });
ok(ljr.changed && JSON.parse(ljr.text).frameOpen === lr.text, 'with --add-lost in JSON: the same, inside the string');
ok(tool.lostIn(lr.text, false).length === 0, 'run again: nothing lost any more');

/* the family list, when the page's link does not name the family: every axis, registered ones first */
var META = { familyMetadataList: [
  { family: 'Source Serif 4', axes: [{ tag: 'wght', min: 200, max: 900 }, { tag: 'opsz', min: 8, max: 60 }], fonts: { 400: {}, '400i': {} } },
  { family: 'Fraunces', axes: [{ tag: 'SOFT', min: 0, max: 100 }, { tag: 'WONK', min: 0, max: 1 }, { tag: 'opsz', min: 9, max: 144 }, { tag: 'wght', min: 100, max: 900 }], fonts: {} },
  { family: 'Anton', axes: [], fonts: { 400: {} } }, { family: 'Lora', axes: [], fonts: { 400: {}, 700: {}, '400i': {} } }] };
ok(tool.specFromMetadata(META, 'Source Serif 4', false) === 'Source+Serif+4:opsz,wght@8..60,200..900', 'metadata: every axis at its full range', tool.specFromMetadata(META, 'Source Serif 4', false));
ok(tool.specFromMetadata(META, 'Fraunces', true) === 'Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,100..900,0..100,0..1;1,9..144,100..900,0..100,0..1', 'metadata: italics, custom axes after the registered ones', tool.specFromMetadata(META, 'Fraunces', true));
ok(tool.specFromMetadata(META, 'Anton', false) === 'Anton' && tool.specFromMetadata(META, 'Lora', true) === 'Lora:ital,wght@0,400;0,700;1,400', 'metadata: a family with no axes by its weights');
var NOLINK = PAGE.replace(' data-rv-imported-css="' + LINK + '"', '');
var reqs = tool.requestsFor([{ name: 'a.html', text: NOLINK }], META);
ok(reqs.length === 1 && reqs[0].source === 'metadata' && /opsz,wght@8\.\.60,200\.\.900$/.test(reqs[0].url), 'no link: asked by the family list', JSON.stringify(reqs.map(function (q) { return q.url; })));

/* ---------- the requests: as a browser asks ---------- */
var asked = [];
function fakeFetch(url, opts) {
  asked.push({ url: url, opts: opts });
  if (/Archivo/.test(url)) return Promise.reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
  var fam = /Source\+Serif/.test(url) ? 'Source Serif 4' : 'Anton';
  return Promise.resolve({ status: 200, headers: { 'content-type': 'text/css' }, body: Buffer.from(newBlocks(fam, fam === 'Anton' ? '400' : '300 700', 'normal', /display=swap/.test(url) ? 'swap' : '')) });
}

/* an answer that does not do is asked for once more (Google Fonts now and then names a font by its dynamic address) */
var tries = 0;
function flaky(url) {
  tries++;
  var css = tries === 1 ? newBlocks('Inter', '300 400', 'normal', 'swap').replace(/https:\/\/fonts\.gstatic\.com\/s\/x\/v1\/[a-z-]+\.woff2/g, 'https://fonts.gstatic.com/l/font?kit=abc&skey=def&v=v8') : newBlocks('Inter', '300 400', 'normal', 'swap');
  return Promise.resolve({ status: 200, headers: { 'content-type': 'text/css' }, body: Buffer.from(css) });
}
var retryQ = [{ key: 'k', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400&display=swap', family: 'Inter', display: 'swap', oldBlocks: [] }];
var retried = tool.askAll(retryQ, flaky, 0).then(function (a) {
  ok(tries === 2 && a.k && a.k.css && !/l\/font/.test(a.k.css), 'a dynamic-address answer is asked for again; the second, usual one is taken', JSON.stringify(a.k).slice(0, 160));
  tries = 0;
  return tool.askAll(retryQ, function () { tries++; return Promise.reject(Object.assign(new Error('x'), { code: 'ECONNRESET' })); }, 0);
}).then(function (a) {
  ok(tries === 2 && !a.k.css && /ECONNRESET/.test(a.k.why), 'a request that fails twice: no answer, and why');
});

/* ---------- a bucket in memory: undo, generations ---------- */
function memBucket() {
  var store = {}, gen = 1;
  function file(name) {
    return {
      name: name,
      save: function (buf, opts) {
        var want = opts && opts.preconditionOpts && opts.preconditionOpts.ifGenerationMatch;
        var have = store[name] ? store[name].md.generation : '0';
        if (want !== undefined && String(want) !== String(have)) return Promise.reject(Object.assign(new Error('precondition'), { code: 412 }));
        store[name] = { buf: Buffer.from(buf), md: Object.assign({ name: name, generation: String(++gen) }, (opts && opts.metadata) || {}), acl: opts && opts.predefinedAcl };
        return Promise.resolve();
      },
      download: function () { return store[name] ? Promise.resolve([Buffer.from(store[name].buf)]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      getMetadata: function () { return store[name] ? Promise.resolve([store[name].md]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      isPublic: function () { return Promise.resolve([store[name] && store[name].acl === 'publicRead']); }
    };
  }
  return { store: store, file: file, getFiles: function (q) { return Promise.resolve([Object.keys(store).filter(function (n) { return n.indexOf(q.prefix) === 0; }).map(file)]); } };
}
var bucket = memBucket(), fb = { bucket: bucket };
function put(name, text, opts) { return bucket.file(name).save(Buffer.from(text, 'utf8'), Object.assign({ metadata: { contentType: /json$/.test(name) ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', cacheControl: 'private, no-store' } }, opts || {})); }
var MULTI2 = MULTI.replace(MULTI_LINK, MULTI_LINK);
var files = {
  'events/qa-ev/site/page.html': PAGE, 'events/qa-ev/site/snapshot.json': JSON_TEXT, 'events/qa-ev/published/index.html': PAGE,
  'events/qa-ev/staging/index.html': MULTI2, 'events/qa-ev/site/other.html': '<p>no fonts here</p>',
  'events/import-imp-1/section.html': PAGE, 'events/import-imp-1/sections.json': JSON_TEXT, 'events/import-imp-2/section.html': PAGE
};
var silent = console.log;
retried.then(function () { return Promise.all(Object.keys(files).map(function (n) { return put(n, files[n], /published/.test(n) ? { predefinedAcl: 'publicRead' } : null); })); })
  .then(function () { return tool.examineEvent(fb, 'qa-ev', { templateId: 'imported-imp-1' }, fakeFetch); })
  .then(function (ev) {
    ok(asked.length && asked.every(function (a) { return a.opts.userAgent === STYLESHEET_UA && /text\/css/.test(a.opts.headers.Accept); }), 'every font request asked for as a browser asks (STYLESHEET_UA)', JSON.stringify(asked.map(function (a) { return a.opts.userAgent; })));
    ok(asked.some(function (a) { return a.url === 'https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,300;8..60,700'; }), 'the page\'s own request for the family', JSON.stringify(asked.map(function (a) { return a.url; })));
    var names = ev.files.map(function (f) { return f.name; }).sort();
    ok(names.indexOf('events/import-imp-2/section.html') === -1 && names.indexOf('events/qa-ev/site/other.html') === -1 && names.length === 6, 'the event\'s files and its own import\'s, only those with old fonts', JSON.stringify(names));
    var staging = ev.files.filter(function (f) { return /staging/.test(f.name); })[0];
    ok(staging.changed && staging.replaced.join() === 'Anton' && /Archivo/.test(staging.families.Archivo.why || '') === false && /ETIMEDOUT/.test(staging.families.Archivo.why), 'a family whose request failed is left, and why', JSON.stringify(staging.families));
    console.log = function () {};
    return tool.writeEvent(fb, ev, '2026-12-16T10-00-00-000Z', 'test').then(function (w) { console.log = silent; return { ev: ev, w: w }; });
  })
  .then(function (x) {
    ok(x.w.written === 6 && !x.w.failed.length, 'six files written', JSON.stringify(x.w));
    var base = 'events/qa-ev/font-repair/2026-12-16T10-00-00-000Z/';
    ok(bucket.store[base + 'manifest.json'] && bucket.store[base + 'files/events/import-imp-1/section.html'], 'kept copies and the manifest under the event');
    ok(bucket.store[base + 'files/events/qa-ev/site/page.html'].buf.toString() === PAGE, 'the kept copy is the file as it was');
    var fetched = tool.checkAnswer(newBlocks('Source Serif 4', '300 700', 'normal', ''), 'Source Serif 4', g.blocks, '').css;
    ok(bucket.store['events/qa-ev/site/page.html'].buf.toString() === BEFORE_CSS + fetched + AFTER_CSS, 'the page now has the new blocks, nothing else changed');
    ok(bucket.store['events/qa-ev/published/index.html'].acl === 'publicRead' && bucket.store['events/qa-ev/published/index.html'].md.cacheControl === 'private, no-store', 'a file is written back stored as it was (its access, type, cache)');
    ok(bucket.store['events/import-imp-2/section.html'].buf.toString() === PAGE, 'another import is not touched');
    /* run again: nothing left to do, nothing written */
    return tool.examineEvent(fb, 'qa-ev', { templateId: 'imported-imp-1' }, fakeFetch).then(function (ev2) {
      ok(ev2.files.filter(function (f) { return f.changed; }).length === 0, 'a second run changes nothing (the failed family still waits)', JSON.stringify(ev2.files.map(function (f) { return [f.name, f.changed]; })));
    });
  })
  .then(function () {
    /* a file saved again after the repair is not put back unless --force */
    return put('events/qa-ev/site/page.html', bucket.store['events/qa-ev/site/page.html'].buf.toString() + '<!-- saved again -->').then(function () {
      console.log = function () {};
      return tool.restoreEvent(fb, 'qa-ev', '2026-12-16T10-00-00-000Z', true, false);
    }).then(function (res) {
      console.log = silent;
      ok(res.back === 5 && res.left.length === 1 && /site\/page\.html/.test(res.left[0]), 'restore: five put back, the file saved again since left alone', JSON.stringify(res));
      Object.keys(files).forEach(function (n) {
        if (n === 'events/qa-ev/site/page.html') return;
        ok(bucket.store[n].buf.toString() === files[n], 'restore: back byte for byte — ' + n);
      });
      ok(bucket.store['events/qa-ev/published/index.html'].acl === 'publicRead', 'restore: stored as it was');
      console.log = function () {};
      return tool.restoreEvent(fb, 'qa-ev', '2026-12-16T10-00-00-000Z', true, true);
    }).then(function (res) {
      console.log = silent;
      ok(bucket.store['events/qa-ev/site/page.html'].buf.toString() === PAGE, 'restore --force: that one back too');
    });
  })
  .then(function () {
    /* a file saved again between reading and writing is not written over */
    bucket.store['events/qa-ev/site/page.html'].buf = Buffer.from(PAGE);
    return tool.examineEvent(fb, 'qa-ev', { templateId: 'imported-imp-1' }, fakeFetch).then(function (ev) {
      return put('events/qa-ev/site/page.html', PAGE + '<!-- a save meanwhile -->').then(function () {
        console.log = function () {};
        return tool.writeEvent(fb, ev, '2026-12-16T11-00-00-000Z', 'test');
      }).then(function (w) {
        console.log = silent;
        ok(w.failed.length === 1 && /saved again/.test(w.failed[0]) && bucket.store['events/qa-ev/site/page.html'].buf.toString() === PAGE + '<!-- a save meanwhile -->', 'a file saved meanwhile is left as it was', JSON.stringify(w));
      });
    });
  })
  .then(function () {
    var a = tool.parseArgs(['--all']), b = tool.parseArgs(['--event', 'x', '--dry', '--write']), c = tool.parseArgs(['--event', 'x', '--restore', '2026-12-16T10-00-00-000Z']);
    ok(!a.bad && !a.write && !a.qa, '--all is a dry run by default, qa- events left out');
    ok(!!b.bad && !c.bad && c.restore, 'arguments: --dry with --write refused; --restore <stamp> with one event');
  })
  .catch(function (e) { console.log = silent; failures.push('threw: ' + (e && e.stack || e)); })
  .then(function () {
    if (failures.length) { console.log('repair-import-fonts: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
    console.log('repair-import-fonts: all ' + checks + ' checks passed');
  });
