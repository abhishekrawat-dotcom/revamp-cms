/* A heading another event's design left on a page, naming that event or its audience — it holds the version back.

   WHY (a tester's report, 24 Dec 2026). A site went live still headed "Quotes from CX Leaders": the heading of the
   quotes section of the CX Leaders Forum design (templates/cx-leaders-forum/sections/leaders), which is the design's
   own words, not marked as a sample (data-rv-sample), so the check before publishing let it through and said only
   that the section had nothing but its heading. The samples' check learns only from the event's own template, and an
   AI-designed or imported site learns nothing; a section added from the template gallery brings the words of the
   event it was saved from.

   WHAT IS KNOWN, read once per file version (templates) or every few minutes (the gallery):
     - every heading (h1–h6) of every real template's section files, templates/<id>/sections/<section>/index.html,
       whichever design the site has, with the words that name the event the design was made for: the words of its
       template.json name and id ("CX Leaders Forum": cx; "Retail Leadership Summit": retail; "TECH500": tech500;
       "Making AI Work": ai), less the words any event or section shares (GENERIC);
     - every heading of the sections kept in the template gallery (lib/section-gallery.js), with the words of the
       event each was saved from.
   A HEADING ON THE PAGE is one of them when it has exactly a known heading's words (case, spacing and punctuation
   aside) and one of that heading's naming words is in it — and that word is not one of THIS event's own (its name,
   tagline, description, category, client, portal, search title and description: an ETRetail event may well say
   "Factoids of the Retail Industry"). So a heading every site has ("Speakers", "Agenda", "Partners", "FAQs",
   "Gallery", "About Us") never counts: none of its words names anything. A heading of a section saved to the gallery
   from this same event is its own. A heading inside an element its own design marks as a sample is left to the
   samples' check, which lists it already.

     find(fb, o) -> Promise<{ hits, onLive }>, never rejects
        o: { event (the event's record), eventId, kit (lib/api.js TOKEN_KIT, with the site's section names), page,
             livePage (the page live now, or null) }
        hits: [{ text, count, sections, places: [{ key, section }], from: ['CX Leaders Forum'] }] in page order
        onLive(hit): the live page shows that heading already (lib/api.js blockUnlessLive)
     findIn(page, kit, known, o)  -> hits, for known (learnTemplates() + learnGallery()) and o { own, templateId, eventId }
     learnTemplates(kit)          -> known, every real template's headings
     learnGallery(items, kit)     -> known, the gallery's: items [{ html, fromEvent: { id, name } }]
     ownWords(event)              -> [word]   THIS event's own words
     namingWords(name)            -> [word]   the words of a name that name something
   No network; Firestore only through fb (the gallery's collection, read with the Admin SDK as section-gallery.js
   reads it). See template-headings.test.js. */
'use strict';
var fs = require('fs');
var path = require('path');
var siteChecks = require('./site-checks');
var etEvents = require('./et-events');

var TEMPLATES_DIR = path.join(__dirname, '..', '..', 'templates');
var GALLERY_MS = 10 * 60 * 1000;          // the gallery is read again after this long
var GALLERY_MAX = 300;                    // as many as its list shows (section-gallery.js LIST_MAX)

/* the words any event, format or section shares: they name nothing of one event's own */
var GENERIC = {};
('a an and are as at be by for from how in into is it its of on or our the their this to was we what when where who ' +
 'why with you your us me my all one more not than that these those which will can do new next live now year ' +
 'et etb2b economic times business vertical verticals edition editions annual series ' +
 'summit summits forum forums conclave conference conferences congress convention symposium meet meetup awards award ' +
 'festival fest expo exhibition show week day days night evening gala roundtable masterclass workshop event events ' +
 'leader leaders leadership council club league premier india indian national global world international asia ' +
 'speaker speakers agenda partner partners sponsor sponsors faq faqs question questions frequently asked contact ' +
 'gallery glimpse glimpses about overview highlights testimonial testimonials venue register registration programme ' +
 'program schedule team jury winners categories category nominations nominate attend attending attendees should join ' +
 'key topic topics theme themes discussion points insights quote quotes news media press stats numbers figures ' +
 'await awaits expect previous past photos moments resources downloads session sessions making work works future').split(' ')
  .forEach(function (w) { GENERIC[w] = 1; });

function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
/* a heading's words, compared as a visitor reads them: case, spacing and punctuation aside */
function words(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/&/g, ' and ').replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
function keyOf(s) { return words(s).join(' '); }
/* the words of a name that name something: not GENERIC, not a number or a year, at least two letters */
function namingWords(name) {
  var out = [];
  words(name).forEach(function (w) {
    if (w.length < 2 || own(GENERIC, w) || /^\d+$/.test(w) || out.indexOf(w) !== -1) return;
    out.push(w);
  });
  return out;
}

/* ---------- what is known ---------- */
/* A heading's words, and those of each of its parts the editor edits one at a time (site-checks.js headingsOf) that is
   a phrase of its own (PART_WORDS words or more): rewriting one part leaves the other on the page ("About ETCFO Summit"
   written over "Overview", "Retail. Revolution. Resilience." still beside it). Never a word or two, which another
   heading may share. */
var PART_WORDS = 3;
function textsOf(h) {
  return [h.text].concat((h.parts || []).filter(function (p) { return words(p).length >= PART_WORDS; }));
}
/* known: { [heading key]: [{ text, from, words, template, eventId, sample }] } */
function add(known, text, entry) {
  var key = keyOf(text);
  if (!key || !entry.words.length) return;
  /* only a heading that has one of the words naming its event can ever count: the rest are never kept */
  var ws = words(text);
  if (!entry.words.some(function (w) { return ws.indexOf(w) !== -1; })) return;
  (known[key] = known[key] || []).push(Object.assign({ text: text }, entry));
}
function merge(a, b) {
  var out = {};
  [a, b].forEach(function (k) { Object.keys(k || {}).forEach(function (key) { out[key] = (out[key] || []).concat(k[key]); }); });
  return out;
}

var TEMPLATES = { stamp: null, known: {} };
/* every real template's headings: each templates/<id> with a template.json and sections (not _shared) */
function learnTemplates(kit) {
  var files = [], ids = [];
  try {
    fs.readdirSync(TEMPLATES_DIR).forEach(function (id) {
      if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(id)) return;
      var json = path.join(TEMPLATES_DIR, id, 'template.json'), dir = path.join(TEMPLATES_DIR, id, 'sections');
      if (!fs.existsSync(json) || !fs.existsSync(dir)) return;
      ids.push(id);
      files.push(json);
      fs.readdirSync(dir).forEach(function (d) { var f = path.join(dir, d, 'index.html'); if (fs.existsSync(f)) files.push(f); });
    });
  } catch (e) { return {}; }
  var stamp = files.map(function (f) { try { return f + ':' + fs.statSync(f).mtimeMs; } catch (e) { return f; } }).join('|');
  if (TEMPLATES.stamp === stamp) return TEMPLATES.known;
  var known = {};
  ids.forEach(function (id) {
    var name = id;
    try { name = String(JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, id, 'template.json'), 'utf8')).name || id); } catch (e) { /* its id, then */ }
    var naming = namingWords(name + ' ' + id);
    var dir = path.join(TEMPLATES_DIR, id, 'sections');
    fs.readdirSync(dir).forEach(function (d) {
      var f = path.join(dir, d, 'index.html');
      if (!fs.existsSync(f)) return;
      try {
        siteChecks.headingsOf(fs.readFileSync(f, 'utf8'), kit).forEach(function (h) {
          textsOf(h).forEach(function (text) { add(known, text, { from: name, words: naming, template: id, eventId: '', sample: h.sample }); });
        });
      } catch (e) { /* a file that cannot be read teaches nothing */ }
    });
  });
  TEMPLATES = { stamp: stamp, known: known };
  return known;
}
/* the gallery's headings, each with the words of the event its section was saved from */
function learnGallery(items, kit) {
  var known = {};
  (items || []).forEach(function (it) {
    var from = it && it.fromEvent && typeof it.fromEvent.name === 'string' ? it.fromEvent.name.replace(/\s+/g, ' ').trim() : '';
    var naming = namingWords(from);
    if (!naming.length || typeof it.html !== 'string') return;
    try {
      siteChecks.headingsOf(it.html, kit).forEach(function (h) {
        textsOf(h).forEach(function (text) { add(known, text, { from: from, words: naming, template: '', eventId: String(it.fromEvent.id || ''), sample: false }); });
      });
    } catch (e) { /* a section that cannot be read teaches nothing */ }
  });
  return known;
}
/* the gallery, read every GALLERY_MS at most, per database (a test's fake never sees another's). Never rejects:
   what cannot be read is logged, and the templates' headings are still known. */
var GALLERY = { db: null, at: 0, known: {} };
function galleryCollection() {
  try { return require('./section-gallery').col(); } catch (e) { return process.env.SECTION_GALLERY_COL || 'sectionGallery'; }
}
function galleryKnown(fb, kit) {
  if (!fb || !fb.db || typeof fb.db.collection !== 'function') return Promise.resolve({});
  if (GALLERY.db === fb.db && Date.now() - GALLERY.at < GALLERY_MS) return Promise.resolve(GALLERY.known);
  return Promise.resolve().then(function () {
    var q = fb.db.collection(galleryCollection());
    if (typeof q.select === 'function') q = q.select('html', 'fromEvent');
    if (typeof q.limit === 'function') q = q.limit(GALLERY_MAX);
    return q.get();
  }).then(function (snap) {
    var items = [];
    (snap && snap.docs || []).forEach(function (d) { var v = d.data() || {}; items.push({ html: v.html, fromEvent: v.fromEvent || {} }); });
    GALLERY = { db: fb.db, at: Date.now(), known: learnGallery(items, kit) };
    return GALLERY.known;
  }, function (err) {
    console.error('template-headings: the template gallery could not be read — ' + (err && err.message));
    return GALLERY.db === fb.db ? GALLERY.known : {};
  });
}

/* ---------- THIS event's own words ---------- */
function ownWords(event) {
  event = event || {};
  var seo = (event.settings && event.settings.seo) || {};
  var texts = [event.name, event.shortName, event.tagline, event.description, event.category, event.categoryLabel, event.client,
    event.portal, etEvents.isPortal(event.portal) ? etEvents.PORTALS[event.portal] : '', seo.title, seo.description, seo.keywords];
  var out = {};
  texts.forEach(function (t) {
    if (Array.isArray(t)) t = t.join(' ');
    if (typeof t !== 'string') return;
    words(t).forEach(function (w) {
      out[w] = 1;
      /* a portal's name read as one word ("ETRetail", "ETCIO"): what follows ET is the event's own too */
      if (/^et[a-z0-9]{2,}$/.test(w)) out[w.slice(2)] = 1;
    });
  });
  return Object.keys(out);
}
/* a naming word is this event's own when the event says it, or a longer word of its ("retail" in "retailers") */
function isOwnWord(w, ownList) {
  return ownList.some(function (o) { return o === w || (w.length >= 4 && o.indexOf(w) === 0); });
}

/* ---------- on the page ---------- */
function findIn(page, kit, known, o) {
  o = o || {};
  var ownList = o.own || [], found = {}, order = [];
  siteChecks.headingsOf(String(page == null ? '' : page), kit).forEach(function (h) {
    var list = [];
    textsOf(h).forEach(function (t) { if (own(known, keyOf(t))) list = list.concat(known[keyOf(t)]); });
    if (!list.length) return;
    var ws = words(h.text), from = [];
    list.forEach(function (e) {
      /* its own design's samples are the samples' check's; a section the gallery has from this event is its own */
      if (e.sample && e.template && e.template === o.templateId) return;
      if (e.eventId && e.eventId === o.eventId) return;
      var names = e.words.filter(function (w) { return ws.indexOf(w) !== -1 && !isOwnWord(w, ownList); });
      if (names.length && from.indexOf(e.from) === -1) from.push(e.from);
    });
    if (!from.length) return;
    var k = keyOf(h.text);
    if (!found[k]) { found[k] = { text: h.text, count: 0, sections: [], places: [], from: [] }; order.push(k); }
    var f = found[k];
    f.count++;
    if (f.sections.indexOf(h.name) === -1) f.sections.push(h.name);
    if (h.key && !f.places.some(function (p) { return p.key === h.key; })) f.places.push({ key: h.key, section: h.name });
    from.forEach(function (x) { if (f.from.indexOf(x) === -1) f.from.push(x); });
  });
  return order.map(function (k) { return found[k]; });
}

function find(fb, o) {
  o = o || {};
  var none = { hits: [], onLive: function () { return false; } };
  return galleryKnown(fb, o.kit).then(function (gallery) {
    var known = merge(learnTemplates(o.kit), gallery);
    var ev = o.event || {};
    var opts = { own: ownWords(ev), templateId: String((ev.site && ev.site.templateId) || ev.templateId || ''), eventId: String(o.eventId || '') };
    var hits = findIn(o.page, o.kit, known, opts);
    var live = hits.length && o.livePage != null ? findIn(o.livePage, o.kit, known, opts).map(function (h) { return keyOf(h.text); }) : [];
    return { hits: hits, onLive: function (h) { return live.indexOf(keyOf(h.text)) !== -1; } };
  }).then(null, function (err) {
    console.error('template-headings: the check of headings from other events failed — ' + (err && err.message));
    return none;
  });
}

module.exports = {
  find: find, findIn: findIn, learnTemplates: learnTemplates, learnGallery: learnGallery, ownWords: ownWords, namingWords: namingWords,
  _test: { keyOf: keyOf, isOwnWord: isOwnWord, merge: merge, GENERIC: GENERIC, forgetGallery: function () { GALLERY = { db: null, at: 0, known: {} }; } }
};
