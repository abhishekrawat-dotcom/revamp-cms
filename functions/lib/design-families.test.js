/* design-families.test.js — the design families of generated sites (design-families.js), on their own: no network, no
   Firebase, no model. The same families through the real routes (plan-structure, the writer's prompt) are checked in
   deck-follow.test.js, part 8.   node design-families.test.js */
'use strict';
var F = require('./design-families');
var googleFonts = require('./google-fonts');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + JSON.stringify(detail).slice(0, 600) : '')); }

/* ---------- the families ---------- */
ok(F.FAMILIES.length >= 5 && F.FAMILIES[0].id === 'classic' && !F.sets(F.CLASSIC) && !F.sets(null) && !F.sets({ id: 'nope' }), 'classic is today\'s design and sets nothing');
var heroes = {};
F.FAMILIES.forEach(function (f) {
  heroes[f.hero] = 1;
  ok(F.HEROES.indexOf(f.hero) !== -1 && (f.kind === 'serif' || f.kind === 'sans') && f.suits.length, f.id + ': a banner layout, a type kind, where it suits');
  if (!F.sets(f)) return;
  ok(f.heading.concat(f.body).every(function (n) { return googleFonts.family(n) === n; }), f.id + ': every face is a real Google Fonts family', f.heading.concat(f.body));
  ok(f.heading.every(function (n) { return googleFonts.categoryOf(n) === f.kind; }), f.id + ': its heading faces are of its kind');
  ok(['0', '6', '12', '20'].indexOf(f.radius) !== -1, f.id + ': a corner radius the plan allows');
  ok(['overview', 'by-the-numbers', 'what-awaits', 'why-join-us', 'who-should-attend', 'key-discussion-points', 'closing-cta'].every(function (id) { return f.sections[id]; }), f.id + ': a layout for each main kind of section');
  var words = [f.label, f.type, f.shape, f.banner, f.headings, f.writer].concat(Object.keys(f.sections).map(function (k) { return f.sections[k]; })).join(' ');
  ok(!/Revamp CMS/.test(words) && !/\bET\b/.test(words), f.id + ': never "Revamp CMS", never a bare "ET"');
});
ok(Object.keys(heroes).length >= 4, 'at least four banner layouts among the families', Object.keys(heroes));

/* ---------- choosing ---------- */
var a = F.pick({ eventId: 'ev-1', portal: 'cio', siteMode: 'standard' });
ok(a && a.id === F.pick({ eventId: 'ev-1', portal: 'cio', siteMode: 'standard' }).id, 'the same event is given the same family again');
var seen = {};
for (var i = 0; i < 200; i++) seen[F.pick({ eventId: 'event-' + i, portal: 'cio', siteMode: 'standard' }).id] = (seen[F.pick({ eventId: 'event-' + i, portal: 'cio', siteMode: 'standard' }).id] || 0) + 1;
ok(Object.keys(seen).length === F.FAMILIES.length && Object.keys(seen).every(function (k) { return seen[k] >= 12; }), 'events are spread over every family', seen);
var award = {};
for (i = 0; i < 100; i++) award[F.pick({ eventId: 'aw-' + i, portal: 'hr', siteMode: 'award' }).id] = 1;
ok(Object.keys(award).every(function (id) { return F.byId(id).suits.indexOf('award') !== -1; }) && !award.atelier && !award.signal && Object.keys(award).length >= 3, 'an award site keeps to the families that suit a ceremony', Object.keys(award));
var serif = {}, sans = {};
for (i = 0; i < 60; i++) { serif[F.pick({ eventId: 's-' + i, siteMode: 'standard', typeFeel: 'serif' }).kind] = 1; sans[F.pick({ eventId: 's-' + i, siteMode: 'standard', typeFeel: 'sans' }).kind] = 1; }
ok(Object.keys(serif).join() === 'serif' && Object.keys(sans).join() === 'sans', 'a previous edition\'s type feel is kept: serif stays serif, sans stays sans');
for (i = 0; i < 40; i++) {
  var first = F.pick({ eventId: 'p-' + i, portal: 'auto', siteMode: 'standard' });
  var next = F.pick({ eventId: 'p-' + i, portal: 'auto', siteMode: 'standard', recent: [first.id] });
  if (next.id === first.id) { ok(false, 'a family the portal\'s latest site has is not given to the next', [first.id, next.id]); break; }
}
checks++;
var all = F.FAMILIES.map(function (f) { return f.id; });
ok(F.pick({ eventId: 'x', portal: 'auto', siteMode: 'standard', recent: all }).id === all[all.length - 1], 'every family used lately: the one used longest ago');
ok(F.pick({ eventId: 'x', siteMode: 'standard', only: ['ledger'] }).id === 'ledger' && F.pick({ eventId: 'x', siteMode: 'standard', only: ['nope'] }).id, 'the switch can limit the families; a name it does not know is ignored');
ok(F.pick({ eventId: 'x', siteMode: 'award', only: ['atelier'] }).id === 'classic', 'nothing suitable left: classic');
ok(JSON.stringify(F.record(F.byId('ledger'))) === '{"id":"ledger","label":"Editorial ledger","hero":"split"}' && F.record({ id: 'nope' }) === null, 'the record kept on the plan');

/* ---------- the prompts ---------- */
ok(F.planLines(F.CLASSIC).length === 0 && F.planLines(null).length === 0 && F.writerLines({ id: 'classic' }).length === 0 && F.writerLines(undefined).length === 0, 'classic or none: no prompt line at all');
var pl = F.planLines(F.byId('signal')).join('\n');
ok(/THIS SITE'S DESIGN FAMILY — "Bold signal"/.test(pl) && /design\.headingFont is Space Grotesk, Sora or Archivo/.test(pl) && /design\.cornerRadius is "6"/.test(pl) && /which sections there are and their order/.test(pl) &&
  /the owner's own instructions win over both/.test(pl) && /why-join-us \(or why-enter\) — /.test(pl) && /art direction above/.test(pl), 'the plan lines: type, corners, ETB2B\'s rules kept, the owner first', pl.slice(0, 300));
ok(/The previous edition above still gives the section order and the feel/.test(F.planLines(F.byId('ledger'), { edition: true }).join('\n')) && !/art direction/.test(F.planLines(F.byId('ledger'), { edition: true }).join('\n')), 'beside a previous edition: it keeps the order and the feel');
var wl = F.writerLines({ id: 'atelier' });
ok(wl.length === 1 && /^- DESIGN FAMILY "Soft atelier"/.test(wl[0]) && /border-radius: 999px/.test(wl[0]) && /never write the family's name on the site/.test(wl[0]), 'the writer\'s line');

/* ---------- type and corners ---------- */
var cat = googleFonts.categoryOf;
var d = F.applyType({ headingFont: 'Playfair Display', bodyFont: 'Roboto', cornerRadius: '12' }, F.byId('signal'), { eventId: 'e1', categoryOf: cat });
ok(F.byId('signal').heading.indexOf(d.headingFont) !== -1 && F.byId('signal').body.indexOf(d.bodyFont) !== -1 && d.cornerRadius === '6', 'a face outside the family is replaced by one of its own', d);
d = F.applyType({ headingFont: 'sora', bodyFont: 'DM Sans', cornerRadius: '0' }, F.byId('signal'), { eventId: 'e1', categoryOf: cat });
ok(d.headingFont === 'sora' && d.bodyFont === 'DM Sans', 'the model\'s own choice from the family stands', d);
d = F.applyType({ headingFont: 'Lora', bodyFont: 'Work Sans', cornerRadius: '12' }, F.byId('ledger'), { eventId: 'e1', categoryOf: cat, edition: true, avoid: ['Fraunces'] });
ok(d.headingFont === 'Lora' && d.bodyFont === 'Work Sans' && d.cornerRadius === '0', 'inspired by a previous edition: a face of the family\'s kind stands, the body is left alone', d);
d = F.applyType({ headingFont: 'Inter', bodyFont: 'Work Sans' }, F.byId('ledger'), { eventId: 'e1', categoryOf: cat, edition: true, avoid: ['Fraunces', 'Newsreader'] });
ok(d.headingFont === 'Libre Baskerville', '…and one of the wrong kind becomes the family\'s, never the previous edition\'s own face', d);
d = F.applyType({ headingFont: 'Roboto', bodyFont: 'Roboto', cornerRadius: '12' }, F.byId('ledger'), { eventId: 'e1', categoryOf: cat, ownerSets: true });
ok(d.headingFont === 'Roboto' && d.cornerRadius === '12', 'the owner\'s own words about the look: nothing is changed', d);
d = F.applyType({ headingFont: 'Roboto', cornerRadius: '12' }, F.CLASSIC, { eventId: 'e1' });
ok(d.headingFont === 'Roboto' && d.cornerRadius === '12', 'classic changes nothing');

/* ---------- the banner ---------- */
ok(F.heroCss({ id: 'classic' }, { mode: 'dark', image: 'x' }) === '' && F.heroCss(null, {}) === '' && F.heroCss({ id: 'nope' }, {}) === '', 'classic or none: no banner CSS');
F.FAMILIES.filter(F.sets).forEach(function (f) {
  ['dark', 'light'].forEach(function (mode) {
    [true, false].forEach(function (img) {
      var css = F.heroCss(F.record(f), { mode: mode, image: img ? 'https://x/y.jpg' : '', cornerRadius: f.radius });
      var open = (css.match(/\{/g) || []).length, close = (css.match(/\}/g) || []).length, po = (css.match(/\(/g) || []).length, pc = (css.match(/\)/g) || []).length;
      ok(/^@media \(min-width:821px\)\{/.test(css) && open === close && po === pc && !/undefined|NaN/.test(css), f.id + ' ' + mode + (img ? ' picture' : ' plain') + ': well-formed, wider screens only', css.slice(0, 200));
      ok(img ? /\.hero-root \.hero-veil\{background:linear-gradient/.test(css) : !/hero-veil/.test(css), f.id + ' ' + mode + ': a veil only over a picture');
      if (img && mode === 'light') ok(/\.hero-root\.hero-on-light:is\(body\[data-rv-mode="dark"\] \.hero-root\):has\(\.rv-lu-dark\) \.hero-veil\{background:linear-gradient\([^}]*rgba\(8,10,16/.test(css), f.id + ': a light banner a dark theme turns dark gets the dark veil');
      if (img && mode === 'dark') ok(!/data-rv-mode/.test(css) && !/rgba\(255,255,255/.test(css.replace(/box-shadow[^;}]*/g, '')), f.id + ': a dark banner has only dark veils');
    });
  });
});
/* confined to its section as every written section's CSS is, the dark-theme rules still ask for the dark theme */
(function () {
  var scoped = require('./gen-markup').scopeSectionCss(F.heroCss({ id: 'gallery' }, { mode: 'light', image: 'u', cornerRadius: '6' }), 'hero', { tag: 'section', classes: ['hero-root', 'hero-on-light'] });
  var css = typeof scoped === 'string' ? scoped : (scoped && scoped.css) || '';
  var darkRules = css.split('}').filter(function (r) { return /rgba\(8,10,16/.test(r.split('{').pop()); });
  ok(darkRules.length === 2 && darkRules.every(function (r) { var sel = r.split('{'); sel = sel[sel.length - 2]; return sel.split(',').every(function (x) { return /body\[data-rv-mode="dark"\]/.test(x); }); }),
    'gallery, light: once confined to the banner, the dark panel and veil still hold only under the dark theme');
})();
var left = F.heroCss({ id: 'signal' }, { mode: 'dark', image: 'u' }), split = F.heroCss({ id: 'ledger' }, { mode: 'light', image: 'u' }), panel = F.heroCss({ id: 'atelier' }, { mode: 'light', image: 'u', cornerRadius: '20' }), wide = F.heroCss({ id: 'marquee' }, { mode: 'dark', image: 'u' });
ok(/text-align:left/.test(left) && /max-width:760px/.test(left) && /justify-content:flex-start/.test(left), 'left: the words on the left');
ok(/background-position:right center/.test(split) && /max-width:min\(44%,600px\)/.test(split) && /rgba\(255,255,255,1\) 42%/.test(split), 'split: a plain column on the left, the picture on the right');
ok(/border-radius:28px;background:rgba\(255,255,255,\.9\)/.test(panel) && /\.hero-btn\{border-radius:999px\}/.test(panel) && /:has\(\.rv-lu-dark\) \.hero-inner\{background:rgba\(8,10,16,\.84\)\}/.test(panel), 'panel: the words on one panel, pill buttons, dark when the theme is');
ok(/text-transform:uppercase/.test(wide) && /max-width:1180px/.test(wide), 'wide: the line in capitals across the banner');

/* ---------- the switch and the portal's recent sites ---------- */
function fakeFb(docs, o) {
  o = o || {};
  var reads = [];
  function snapOf(path) { return { id: path.split('/').pop(), exists: !!docs[path], data: function () { return docs[path]; } }; }
  function col(name, filters) {
    return {
      doc: function (id) { return { get: function () { reads.push(name + '/' + id); if (o.fail === name) return Promise.reject(new Error('boom')); return Promise.resolve(snapOf(name + '/' + id)); } }; },
      where: function (f, op, v) { return col(name, (filters || []).concat([[f, v]])); },
      limit: function () { return this; }, select: function () { return this; },
      get: function () {
        reads.push(name + '?');
        if (o.failQuery) return Promise.reject(new Error('no index'));
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(name + '/') === 0 && k.split('/').length === 2 && (filters || []).every(function (x) { return (docs[k] || {})[x[0]] === x[1]; }); });
        return Promise.resolve({ docs: list.map(snapOf) });
      }
    };
  }
  return { db: { collection: function (n) { return col(n); } }, reads: reads };
}
function plan(at, fam) { return { generatedAt: at, design: fam ? { family: { id: fam } } : {} }; }
var DOCS = {
  'events/new': { portal: 'cio' },
  'events/a': { portal: 'cio', designPlan: plan('2026-12-01T00:00:00Z', 'ledger') },
  'events/b': { portal: 'cio', designPlan: plan('2026-12-05T00:00:00Z') },
  'events/c': { portal: 'cio', designPlan: plan('2026-12-03T00:00:00Z', 'marquee') },
  'events/d': { portal: 'cio' },
  'events/e': { portal: 'hr', designPlan: plan('2026-12-09T00:00:00Z', 'atelier') },
  'events/f': { portal: 'cio', designPlan: plan('2026-11-01T00:00:00Z', 'gallery') },
  'events/g': { portal: 'cio', designPlan: plan('2026-10-01T00:00:00Z', 'signal') }
};
(async function () {
  var fb = fakeFb(DOCS);
  F.forget();
  var c = await F.context(fb, 'new');
  ok(c.on === false && fb.reads.join() === 'config/designFamilies', 'no switch document: off, and nothing else is read', [c, fb.reads]);
  ok((await F.context(null, 'new')).on === false, 'no database: off');
  ok(JSON.stringify(F.normalise({ on: 'yes' })) === '{"on":false,"only":[]}' && JSON.stringify(F.normalise({ on: true, only: ['ledger', 'x', 5] })) === '{"on":true,"only":["ledger"]}', 'only on === true switches it on; unknown names are dropped');

  DOCS['config/designFamilies'] = { on: true, only: [] };
  fb = fakeFb(DOCS); F.forget();
  c = await F.context(fb, 'new');
  ok(c.on === true && c.portal === 'cio' && c.recent.join() === 'classic,marquee,ledger,gallery', 'on: the portal\'s four latest sites, newest first; a site made before families is classic; other portals and unmade sites left out', c);
  var chosen = F.pick(Object.assign({ eventId: 'new', siteMode: 'standard' }, c));
  ok(['signal', 'atelier'].indexOf(chosen.id) !== -1, '…so the new site is given one of the two families not just used', chosen.id);
  await F.context(fb, 'new');
  ok(fb.reads.filter(function (r) { return r === 'config/designFamilies'; }).length === 1, 'the switch is read once a minute, not on every request', fb.reads);

  fb = fakeFb(DOCS, { failQuery: true }); F.forget();
  c = await F.context(fb, 'new');
  ok(c.on === true && c.recent.length === 0, 'the recent sites cannot be read: chosen without them, never an error', c);
  fb = fakeFb(DOCS, { fail: 'config' }); F.forget();
  c = await F.context(fb, 'new');
  ok(c.on === false, 'the switch cannot be read: off');
  fb = fakeFb(DOCS, { fail: 'events' }); F.forget();
  DOCS['config/designFamilies'] = { on: true };
  /* the event's own document failing: config is read through the same fake, so let it through first */
  fb.db.collection = (function (orig) { return function (n) { var cl = orig(n); if (n === 'config') { cl.doc = function (id) { return { get: function () { return Promise.resolve({ exists: true, data: function () { return { on: true }; } }); } }; }; } return cl; }; })(fb.db.collection);
  c = await F.context(fb, 'new');
  ok(c.on === false, 'the event cannot be read: made as before');
  F.forget();

  if (failures.length) { console.error('design-families: ' + failures.length + ' of ' + checks + ' checks FAILED:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('design-families: all ' + checks + ' checks passed');
})().catch(function (err) { console.error('design-families: crashed — ' + (err && err.stack || err)); process.exit(1); });
