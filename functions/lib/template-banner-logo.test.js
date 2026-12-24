/* node functions/lib/template-banner-logo.test.js — a very tall logo no longer fills the banner of a site made from one of
   the four ETB2B designs (tester's report, 24 Dec 2026: Bold maroon had no height cap at all, Warm retreat capped only
   the width, tech500 and making-ai-work allowed 367px). One shared rule in templates/_shared/et-platform.css, which
   every one of them loads, caps the banner logo's height as an AI-made site's logo is capped (gen-base.css
   .rv-lu-img), keeps its shape (width auto, object-fit contain) and never boxes it; no design's own CSS sets a height
   that would win over it, and the editor's canvas adds nothing of its own. Reads the files only. Exits 1 on failure. */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function noComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }
/* every rule of a sheet as { media, sel, body } (one level of @media, as these sheets have) */
function rules(css) {
  var out = [], re = /(@media[^{]*)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+)\{([^{}]*)\}/g, m;
  css = noComments(css);
  while ((m = re.exec(css))) {
    if (m[1]) { var inner = /([^{}]+)\{([^{}]*)\}/g, n; while ((n = inner.exec(m[2]))) out.push({ media: m[1].trim(), sel: n[1].trim(), body: n[2] }); }
    else out.push({ media: '', sel: m[3].trim(), body: m[4] });
  }
  return out;
}
function decl(body, prop) { var m = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;]+)').exec(body); return m ? m[1].trim() : null; }

var PLATFORM = rules(read('templates/_shared/et-platform.css'));
var SEL = '#banner .cntnd img.logo';
var desk = PLATFORM.filter(function (r) { return r.sel === SEL && !r.media; }).map(function (r) { return r.body; }).join(';');
var phone = PLATFORM.filter(function (r) { return r.sel === SEL && /max-width:\s*640px/.test(r.media); }).map(function (r) { return r.body; }).join(';');
check('the shared rule caps the banner logo\'s height: a third of the screen, 300px at most', decl(desk, 'max-height') === 'min(300px,36vh)', desk);
check('…its width follows its height and its shape is kept', decl(desk, 'width') === 'auto' && decl(desk, 'height') === 'auto' && decl(desk, 'object-fit') === 'contain', desk);
check('…a little less on a phone', decl(phone, 'max-height') === 'min(220px,32vh)', phone);
check('…and it is never boxed: no background, border, padding or shadow round the picture', !/background|border|padding|box-shadow/.test(desk + phone), desk + phone);

/* the same cap as an AI-made site's logo */
var GEN = rules(read('templates/_shared/gen-base.css'));
var genDesk = GEN.filter(function (r) { return r.sel === '.rv-lu-img' && !r.media; }).map(function (r) { return r.body; }).join(';');
var genPhone = GEN.filter(function (r) { return r.sel === '.rv-lu-img' && /max-width:\s*640px/.test(r.media); }).map(function (r) { return r.body; }).join(';');
check('the cap is the one an AI-made site\'s logo has (gen-base.css .rv-lu-img)', decl(genDesk, 'max-height') === decl(desk, 'max-height') && decl(genPhone, 'max-height') === decl(phone, 'max-height'), [genDesk, genPhone]);

/* every design loads it, and none of its own sheets sets a height that would win */
var TEMPLATES = ['tech500', 'retail-leadership-summit', 'cx-leaders-forum', 'making-ai-work'];
function cssFiles(dir) {
  var out = [];
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach(function (e) {
    var rel = dir + '/' + e.name;
    if (e.isDirectory()) out = out.concat(cssFiles(rel));
    else if (/\.css$/.test(e.name)) out.push(rel);
  });
  return out;
}
TEMPLATES.forEach(function (id) {
  var t = JSON.parse(read('templates/' + id + '/template.json'));
  check(id + ' loads the shared rule', (t.shared || []).indexOf('et-platform.css') !== -1, t.shared);
  var set = [];
  cssFiles('templates/' + id).forEach(function (f) {
    rules(read(f)).forEach(function (r) {
      if (/img\.logo|\.cntnd\s+img\b|#banner\s+img\b/.test(r.sel) && /(^|;)\s*(max-)?height\s*:/.test(r.body)) set.push(f + ': ' + r.sel + '{' + r.body.trim() + '}');
    });
  });
  check(id + ': none of its own sheets sets the banner logo\'s height (the shared cap is the one)', set.length === 0, set);
});
check('tech500 and making-ai-work no longer allow 367px', !/367px/.test(read('templates/tech500/sections/banner/style.css')) && !/367px/.test(read('templates/making-ai-work/sections/banner/style.css')));
check('Warm retreat keeps its own width (420px, 70% on a phone): width auto works with it',
  /#banner \.cntnd img\.logo \{\s*max-width: 420px;\s*\}/.test(read('templates/cx-leaders-forum/sections/banner/style.css')));
var GLOBAL = rules(read('templates/_shared/et-global.css')).filter(function (r) { return r.sel === SEL; });
check('the platform\'s own sheet (et-global.css, loaded first) sets no height on it either', GLOBAL.length >= 1 && GLOBAL.every(function (r) { return !/height/.test(r.body); }), GLOBAL);
check('the editor\'s canvas adds no rule of its own to the banner logo', !/img\.logo/.test(read('editor-canvas.css')));

if (failed) { console.error('template-banner-logo: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
console.log('template-banner-logo: all ' + passed + ' checks passed');
