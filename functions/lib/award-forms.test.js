/* node functions/lib/award-forms.test.js — exits 1 on any failure. No network, no Firebase: a small in-memory
   stand-in for Firestore. An award event's two forms (lib/api-forms.js createAwardForms): made once, with the
   award's categories; reused when called again; the categories brought up to date; the rules every new form
   follows (the event must be live, the forms limit, names and ids never shared). And the forms of a main action
   that offers two sign-ups (createActionForms): one per choice, made once, reused however they are renamed. */
'use strict';
const F = require('./forms');
const AF = require('./api-forms');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }
function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

/* ---------- an in-memory Firestore: documents by path ---------- */
function fakeFb(seed) {
  var docs = {};
  Object.keys(seed || {}).forEach(function (p) { docs[p] = clone(seed[p]); });
  var addN = 0;
  function snapOf(path) {
    var id = path.split('/').pop();
    return { id: id, exists: Object.prototype.hasOwnProperty.call(docs, path), data: function () { return clone(docs[path]); }, ref: docRef(path) };
  }
  function listOf(path, n) {
    var pre = path + '/';
    var ids = Object.keys(docs).filter(function (p) { return p.indexOf(pre) === 0 && p.slice(pre.length).indexOf('/') === -1; }).sort();
    if (n != null) ids = ids.slice(0, n);
    var list = ids.map(snapOf);
    return { docs: list, empty: !list.length, size: list.length };
  }
  function query(path, n) {
    return { _q: true, limit: function (m) { return query(path, m); }, get: function () { return Promise.resolve(listOf(path, n)); },
      select: function () { return query(path, n); } };
  }
  function col(path) {
    var q = query(path, null);
    q.doc = function (id) { return docRef(path + '/' + id); };
    q.add = function (d) { var id = 'auto' + (++addN); docs[path + '/' + id] = clone(d); return Promise.resolve(docRef(path + '/' + id)); };
    return q;
  }
  function setPath(obj, dotted, value) {
    var keys = dotted.split('.'), o = obj;
    for (var i = 0; i < keys.length - 1; i++) { if (!o[keys[i]] || typeof o[keys[i]] !== 'object') o[keys[i]] = {}; o = o[keys[i]]; }
    o[keys[keys.length - 1]] = clone(value);
  }
  function docRef(path) {
    return {
      _path: path, id: path.split('/').pop(),
      collection: function (name) { return col(path + '/' + name); },
      get: function () { return Promise.resolve(snapOf(path)); },
      set: function (d) { docs[path] = clone(d); return Promise.resolve(); },
      update: function (patch) { var d = docs[path] || {}; Object.keys(patch).forEach(function (k) { setPath(d, k, patch[k]); }); docs[path] = d; return Promise.resolve(); }
    };
  }
  var db = {
    collection: function (name) { return col(name); },
    runTransaction: function (work) {
      var writes = [];
      var tx = {
        get: function (r) { return r.get(); },
        set: function (r, d) { writes.push(function () { docs[r._path] = clone(d); }); },
        update: function (r, patch) { writes.push(function () { r.update(patch); }); }
      };
      return Promise.resolve(work(tx)).then(function (out) { writes.forEach(function (w) { w(); }); return out; });
    }
  };
  return { db: db, docs: docs };
}
function formsOf(fb, eventId) {
  var pre = 'events/' + eventId + '/forms/';
  return Object.keys(fb.docs).filter(function (p) { return p.indexOf(pre) === 0; }).map(function (p) { return F.storedForm(p.slice(pre.length), fb.docs[p]); }).sort(F.byOrder);
}
function activity(fb, eventId) {
  var pre = 'events/' + eventId + '/activity/';
  return Object.keys(fb.docs).filter(function (p) { return p.indexOf(pre) === 0; }).map(function (p) { return fb.docs[p]; });
}
var EV = { name: 'ETHR Awards 2027', createdAt: '2026-10-01T00:00:00.000Z', createdBy: 'qa' };
var CATS = ['Technology › AI Leader', { master: 'People', name: 'CHRO of the Year' }];

function run() {
  var steps = [];

  /* a new award event: both forms made, the original "Register now" kept */
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-award': EV });
    return AF.createAwardForms(fb, 'qa-award', { categories: CATS, nominateTitle: 'Nominate for ETHR Awards 2027', by: 'qa-agent@timesinternet.in' }).then(function (r) {
      ok(r.nominateFormId === 'nomination' && r.interestFormId === 'express-interest', 'the two forms get readable ids', JSON.stringify(r));
      ok(JSON.stringify(r.created) === '["nomination","express-interest"]' && !r.updated.length && r.needsCategories === false && r.skippedCategories === 0, 'both were made', JSON.stringify(r));
      var list = formsOf(fb, 'qa-award');
      ok(list.map(function (f) { return f.id; }).join() === 'register,nomination,express-interest', 'the event\'s "Register now" is stored first and kept', list.map(function (f) { return f.id; }).join());
      var nom = list[1], ei = list[2];
      ok(nom.purpose === 'nomination' && nom.title === 'Nominate for ETHR Awards 2027' && nom.template === 'nomination' && nom.rev === 1 && nom.createdBy === 'qa-agent@timesinternet.in', 'the nomination form as stored', JSON.stringify(nom).slice(0, 300));
      ok(JSON.stringify(nom.fields[0].options) === '["Technology › AI Leader","People › CHRO of the Year"]', 'with the award\'s categories');
      ok(nom.fields.filter(function (f) { return f.id === 'entry_summary'; })[0].maxWords === 300, 'the word limit is stored');
      ok(nom.fields.filter(function (f) { return f.id === 'designation'; })[0].requiredWhen.equals === 'Individual', 'the condition is stored');
      ok(nom.fields[nom.fields.length - 1].type === 'consent' && ei.fields[ei.fields.length - 1].type === 'consent', 'both end with the consent box');
      ok(ei.purpose === 'interest' && ei.fields.length === 8, 'the interest form: seven questions and the consent box');
      ok(fb.docs['events/qa-award'].settings.registration.defaultFormId === 'register', 'the default form is still "Register now"');
      var log = activity(fb, 'qa-award');
      ok(log.length === 2 && log.every(function (l) { return l.action === 'form-created' && l.by === 'qa-agent@timesinternet.in'; }), 'each is in the activity log', JSON.stringify(log));
      var pub = F.publicFormsPayload('qa-award', fb.docs['events/qa-award'], list, F.consentFor('hr'));
      var pn = pub.forms.filter(function (f) { return f.id === 'nomination'; })[0];
      ok(pn && pn.fields.some(function (f) { return f.maxWords === 300; }) && pn.fields.some(function (f) { return f.requiredWhen; }), 'a visitor\'s page is told both');

      /* again: nothing new, the same ids */
      return AF.createAwardForms(fb, 'qa-award', { categories: CATS }).then(function (r2) {
        ok(r2.nominateFormId === 'nomination' && r2.interestFormId === 'express-interest' && !r2.created.length && !r2.updated.length, 'called again: the same forms, nothing made', JSON.stringify(r2));
        ok(formsOf(fb, 'qa-award').length === 3, 'still three forms');
        /* the organiser edits the nomination form; then the award's categories change */
        var p = 'events/qa-award/forms/nomination';
        fb.docs[p].title = 'Organiser\'s own heading';
        return AF.createAwardForms(fb, 'qa-award', { categories: CATS.concat(['Leadership › CEO']) }).then(function (r3) {
          var n3 = formsOf(fb, 'qa-award').filter(function (f) { return f.id === 'nomination'; })[0];
          ok(JSON.stringify(r3.updated) === '["nomination"]' && !r3.created.length, 'new categories: the nomination form is updated', JSON.stringify(r3));
          ok(n3.fields[0].options.length === 3 && n3.fields[0].options[2] === 'Leadership › CEO' && n3.rev === 2, 'its Category options and rev', JSON.stringify(n3.fields[0]));
          ok(n3.title === 'Organiser\'s own heading', 'what the organiser changed is kept');
          return AF.createAwardForms(fb, 'qa-award', {}).then(function (r4) {
            ok(r4.nominateFormId === 'nomination' && !r4.updated.length && r4.needsCategories === false, 'no categories given: the existing form as it is');
          });
        });
      });
    });
  });

  /* forms the event already has are reused; a name already taken gets a number */
  steps.push(function () {
    var ei = Object.assign(F.awardInterestForm(), { id: 'my-interest', order: 0, rev: 3, createdAt: 'x', updatedAt: 'x' });
    ei.name = 'Keep me posted';
    var other = Object.assign(F.cleanFormInput({ name: 'Nomination', fields: F.defaultFields(), submitLabel: 'Go', successMessage: 'Ok', purpose: 'custom' }, { creating: true }).value, { id: 'nomination', order: 1, rev: 1, createdAt: 'x', updatedAt: 'x' });
    var fb = fakeFb({ 'events/qa-award2': Object.assign({}, EV, { counters: { audienceV: 2, forms: { 'nomination-2': { n: 4 } } } }),
      'events/qa-award2/forms/my-interest': ei, 'events/qa-award2/forms/nomination': other });
    return AF.createAwardForms(fb, 'qa-award2', { categories: ['A'] }).then(function (r) {
      ok(r.interestFormId === 'my-interest' && r.created.length === 1, 'an interest form the event has is used', JSON.stringify(r));
      ok(r.nominateFormId === 'nomination-2-2', 'ids never reuse a form\'s, nor a deleted form\'s that still has responses', r.nominateFormId);
      var made = formsOf(fb, 'qa-award2').filter(function (f) { return f.id === r.nominateFormId; })[0];
      ok(made && made.name === 'Nomination 2', 'a name another form has gets a number', made && made.name);
    });
  });

  /* no categories yet: the interest form only, and the caller is told */
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-award3': EV });
    return AF.createAwardForms(fb, 'qa-award3', { categories: [] }).then(function (r) {
      ok(r.nominateFormId === '' && r.needsCategories === true && r.interestFormId === 'express-interest', 'no categories: no nomination form yet, said so', JSON.stringify(r));
      return AF.createAwardForms(fb, 'qa-award3', { categories: ['Only one'] }).then(function (r2) {
        ok(r2.nominateFormId === 'nomination' && JSON.stringify(r2.created) === '["nomination"]' && r2.interestFormId === 'express-interest', 'categories later: the nomination form is made then', JSON.stringify(r2));
      });
    });
  });

  /* the gates */
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-gone': Object.assign({}, EV, { deletedAt: 'x' }) });
    return AF.createAwardForms(fb, 'qa-gone', { categories: CATS }).then(function () { ok(false, 'a deleted event is refused'); }, function (err) {
      ok(err && err.status === 404, 'a deleted event: 404', err && err.message);
    });
  });
  steps.push(function () {
    return AF.createAwardForms(fakeFb({}), '../x', { categories: CATS }).then(function () { ok(false, 'a bad id is refused'); }, function (err) {
      ok(err && err.status === 400, 'a bad event id: 400');
    });
  });
  steps.push(function () {
    var seed = { 'events/qa-full': EV };
    for (var i = 0; i < F.LIMITS.maxForms - 1; i++) seed['events/qa-full/forms/f' + i] = { name: 'F' + i, purpose: 'custom', order: i, fields: F.defaultFields() };
    var fb = fakeFb(seed);
    return AF.createAwardForms(fb, 'qa-full', { categories: CATS }).then(function () { ok(false, 'the forms limit is kept'); }, function (err) {
      ok(err && err.status === 409 && err.extra && err.extra.code === 'limit', 'the forms limit is kept: 409 limit', err && err.message);
      ok(formsOf(fb, 'qa-full').length === F.LIMITS.maxForms - 1, 'and nothing was half made (one transaction)');
    });
  });

  /* ---------- the main action's forms: one per choice (owner's point 7, 18 Dec 2026) ---------- */
  var CPL = { name: 'Cyber Premier League 2027', createdAt: '2026-10-01T00:00:00.000Z', createdBy: 'qa' };
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-cpl': CPL });
    return AF.createActionForms(fb, 'qa-cpl', { labels: ['Own a franchise', 'Play as a CISO'], by: 'qa-agent@timesinternet.in' }).then(function (r) {
      ok(JSON.stringify(r) === '{"Own a franchise":"own-a-franchise","Play as a CISO":"play-as-a-ciso"}', 'a form for each choice, by its words', JSON.stringify(r));
      var list = formsOf(fb, 'qa-cpl');
      ok(list.map(function (f) { return f.id; }).join() === 'register,own-a-franchise,play-as-a-ciso', 'the event\'s "Register now" is stored first and kept', list.map(function (f) { return f.id; }).join());
      var own = list[1], play = list[2];
      ok(own.name === 'Own a franchise' && own.purpose === 'action' && own.action === 'Own a franchise' && play.action === 'Play as a CISO' && own.rev === 1 && own.createdBy === 'qa-agent@timesinternet.in',
        'named by the button, marked with it', JSON.stringify(own).slice(0, 300));
      ok(own.fields.length === 8 && own.fields[0].id === 'email' && own.fields[7].type === 'consent' && own.countsAsRegistration === true, 'the seven standard questions and the consent box');
      ok(fb.docs['events/qa-cpl'].settings.registration.defaultFormId === 'register', 'the default form is still "Register now"');
      var log = activity(fb, 'qa-cpl');
      ok(log.length === 2 && log.every(function (l) { return l.action === 'form-created' && /^“(Own a franchise|Play as a CISO)” — 7 fields — for the “\1” button$/.test(l.detail); }), 'each is in the activity log', JSON.stringify(log));
      var pub = F.publicFormsPayload('qa-cpl', fb.docs['events/qa-cpl'], list, F.consentFor('ciso'));
      ok(pub.forms.some(function (f) { return f.id === 'own-a-franchise'; }) && pub.forms.some(function (f) { return f.id === 'play-as-a-ciso'; }), 'a visitor\'s page is told both');

      /* the site written again: nothing new, the same ids */
      return AF.createActionForms(fb, 'qa-cpl', { labels: ['Own a franchise', 'Play as a CISO'] }).then(function (r2) {
        ok(JSON.stringify(r2) === JSON.stringify(r), 'called again: the same forms', JSON.stringify(r2));
        ok(formsOf(fb, 'qa-cpl').length === 3 && activity(fb, 'qa-cpl').length === 2, 'nothing made, nothing logged');
        /* the organiser renames one; the brief's words come back in another case */
        fb.docs['events/qa-cpl/forms/own-a-franchise'].name = 'Franchise owners';
        return AF.createActionForms(fb, 'qa-cpl', { labels: ['own a FRANCHISE!', 'Play as a  CISO'] }).then(function (r3) {
          ok(r3['own a FRANCHISE!'] === 'own-a-franchise' && r3['Play as a CISO'] === 'play-as-a-ciso' && formsOf(fb, 'qa-cpl').length === 3,
            'renamed, or the words written differently: still the same forms (by the words, their spacing tidied)', JSON.stringify(r3));
        });
      });
    });
  });
  /* a form the organiser made by hand with the button's words is used; the same words twice are one form */
  steps.push(function () {
    var mine = Object.assign(F.cleanFormInput({ name: 'Play as a CISO', fields: F.defaultFields(), submitLabel: 'Go', successMessage: 'Ok', purpose: 'custom' }, { creating: true }).value,
      { id: 'ciso-players', order: 0, rev: 2, createdAt: 'x', updatedAt: 'x' });
    var fb = fakeFb({ 'events/qa-cpl2': CPL, 'events/qa-cpl2/forms/ciso-players': mine });
    return AF.createActionForms(fb, 'qa-cpl2', { labels: ['Own a franchise', 'play as a ciso.', 'Own a Franchise'] }).then(function (r) {
      ok(JSON.stringify(r) === '{"Own a franchise":"own-a-franchise","play as a ciso.":"ciso-players"}', 'the organiser\'s own form is used; one form for the same words', JSON.stringify(r));
      ok(formsOf(fb, 'qa-cpl2').length === 2 && fb.docs['events/qa-cpl2/forms/ciso-players'].rev === 2, 'only the missing one is made; the organiser\'s is not touched');
    });
  });
  /* no choices: nothing read, nothing written */
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-one': CPL });
    return AF.createActionForms(fb, 'qa-one', { labels: [] }).then(function (r) {
      ok(JSON.stringify(r) === '{}' && !formsOf(fb, 'qa-one').length, 'no labels: {} and no form stored');
    });
  });
  /* ---------- the banner's partner button (owner, 19 Dec 2026: "Join as Partner" only jumped to the footer) ---------- */
  /* no form for it yet: one is made, an enquiry and not a registration; written again, the same one */
  steps.push(function () {
    var fb = fakeFb({ 'events/qa-partner': CPL });
    return AF.createActionForms(fb, 'qa-partner', { labels: ['Join as Partner'], partners: ['Join as Partner'], by: 'qa-agent@timesinternet.in' }).then(function (r) {
      ok(JSON.stringify(r) === '{"Join as Partner":"join-as-partner"}', 'a partner button alone gets a form', JSON.stringify(r));
      var f = formsOf(fb, 'qa-partner').filter(function (x) { return x.id === 'join-as-partner'; })[0];
      ok(f && f.purpose === 'action' && f.action === 'Join as Partner' && f.name === 'Join as Partner' && f.countsAsRegistration === false && f.open === true,
        'made as the main action\'s forms are (purpose "action", marked with the button), but never counted as a registration', JSON.stringify(f).slice(0, 300));
      ok(f.intro === F.ENQUIRIES.partner.note && f.successMessage === F.ENQUIRIES.partner.done && f.submitLabel === 'Send enquiry' && f.fields.length === 8,
        'it says it is a partner enquiry, and thanks the visitor as one', JSON.stringify([f.intro, f.successMessage, f.submitLabel]));
      ok(fb.docs['events/qa-partner'].settings.registration.defaultFormId === 'register', 'the event\'s main form is still "Register now"');
      var pub = F.publicFormsPayload('qa-partner', fb.docs['events/qa-partner'], formsOf(fb, 'qa-partner'), F.consentFor('ciso'));
      ok(pub.forms.some(function (x) { return x.id === 'join-as-partner'; }), 'a visitor\'s page is told of it');
      return AF.createActionForms(fb, 'qa-partner', { labels: ['join as partner'], partners: ['Join as Partner'] }).then(function (r2) {
        ok(r2['join as partner'] === 'join-as-partner' && formsOf(fb, 'qa-partner').length === 2 && activity(fb, 'qa-partner').length === 1, 'the site written again: the same form, nothing made, nothing logged', JSON.stringify(r2));
      });
    });
  });
  /* the organiser's own partner enquiry form is used, and no new one is made; the sign-up choices still get theirs */
  steps.push(function () {
    var mine = Object.assign(F.cleanFormInput({ name: 'Sponsorship enquiries', fields: F.defaultFields(), submitLabel: 'Send enquiry', successMessage: 'Ok', purpose: 'partner', countsAsRegistration: false }, { creating: true }).value, { id: 'sponsorship-enquiries', order: 0, rev: 3, createdAt: 'x', updatedAt: 'x' });
    var fb = fakeFb({ 'events/qa-partner2': CPL, 'events/qa-partner2/forms/sponsorship-enquiries': mine });
    ok(mine.purpose === 'partner' && F.findPartnerForm([mine]) === mine && F.findPartnerForm([{ purpose: 'custom' }, null]) === null && F.findPartnerForm([Object.assign({}, mine, { open: false })]) === null && F.findPartnerForm(null) === null,
      'findPartnerForm: the event\'s open partner enquiry form, else none');
    return AF.createActionForms(fb, 'qa-partner2', { labels: ['Own a franchise', 'Play as a CISO', 'Become a Partner'], partners: ['Become a Partner'] }).then(function (r) {
      ok(r['Become a Partner'] === 'sponsorship-enquiries' && r['Own a franchise'] === 'own-a-franchise' && r['Play as a CISO'] === 'play-as-a-ciso', 'the partner button opens the event\'s own partner form', JSON.stringify(r));
      ok(formsOf(fb, 'qa-partner2').length === 3 && fb.docs['events/qa-partner2/forms/sponsorship-enquiries'].rev === 3, 'no partner form is made, the organiser\'s is not touched');
      ok(formsOf(fb, 'qa-partner2').filter(function (x) { return x.id === 'own-a-franchise'; })[0].countsAsRegistration === true, 'a sign-up choice beside it still counts as a registration');
    });
  });
  /* a form made for the button's words wins over the event's partner form */
  steps.push(function () {
    var theirs = Object.assign(F.cleanFormInput({ name: 'Sponsorship enquiries', fields: F.defaultFields(), submitLabel: 'Send enquiry', successMessage: 'Ok', purpose: 'partner', countsAsRegistration: false }, { creating: true }).value, { id: 'sponsorship-enquiries', order: 0, rev: 1, createdAt: 'x', updatedAt: 'x' });
    var made = Object.assign(F.cleanFormInput(F.actionForm({ label: 'Join as Partner', partner: true }), { creating: true }).value, { id: 'partners-2027', name: 'Partners 2027', action: 'Join as Partner', order: 1, rev: 1, createdAt: 'x', updatedAt: 'x' });
    var fb = fakeFb({ 'events/qa-partner3': CPL, 'events/qa-partner3/forms/sponsorship-enquiries': theirs, 'events/qa-partner3/forms/partners-2027': made });
    return AF.createActionForms(fb, 'qa-partner3', { labels: ['Join as Partner'], partners: ['Join as Partner'] }).then(function (r) {
      ok(r['Join as Partner'] === 'partners-2027' && formsOf(fb, 'qa-partner3').length === 2, 'the form made for the button (however renamed) comes first', JSON.stringify(r));
    });
  });
  /* the same gates as the award's */
  steps.push(function () {
    var seed = { 'events/qa-cplfull': CPL };
    for (var i = 0; i < F.LIMITS.maxForms - 1; i++) seed['events/qa-cplfull/forms/f' + i] = { name: 'F' + i, purpose: 'custom', order: i, fields: F.defaultFields() };
    var fb = fakeFb(seed);
    return AF.createActionForms(fb, 'qa-cplfull', { labels: ['Own a franchise', 'Play as a CISO'] }).then(function () { ok(false, 'the forms limit is kept for the choices too'); }, function (err) {
      ok(err && err.status === 409 && err.extra && err.extra.code === 'limit', 'the forms limit: 409 limit', err && err.message);
      ok(formsOf(fb, 'qa-cplfull').length === F.LIMITS.maxForms - 1, 'and neither form was made (one transaction)');
    });
  });
  steps.push(function () {
    return AF.createActionForms(fakeFb({ 'events/qa-cplgone': Object.assign({}, CPL, { deletedAt: 'x' }) }), 'qa-cplgone', { labels: ['A one', 'B two'] }).then(function () { ok(false, 'a deleted event is refused'); }, function (err) {
      ok(err && err.status === 404, 'a deleted event: 404', err && err.message);
      return AF.createActionForms(fakeFb({}), '../x', { labels: ['A one', 'B two'] }).then(function () { ok(false, 'a bad id is refused'); }, function (e2) { ok(e2 && e2.status === 400, 'a bad event id: 400'); });
    });
  });

  return steps.reduce(function (p, s) { return p.then(s); }, Promise.resolve());
}

/* how writing a site uses them (lib/api-generate.js runGenerateDesignedContent) */
(function () {
  var SRC = require('fs').readFileSync(require('path').join(__dirname, 'api-generate.js'), 'utf8');
  var at = SRC.indexOf('function runGenerateDesignedContent('), gen = SRC.slice(at, SRC.indexOf('\n}\n', at));
  ok(/var actionLabels = designPlan\.siteMode === 'award' \? \[\] : ownerBrief\.signUpChoices\(designPlan\.owner \|\| \(brief && brief\.owner\)\);/.test(gen) &&
    /actionLabels\.length >= 2\s*\? writingMarked\.then/.test(gen), 'generation makes the forms only for two or more sign-up choices, never on an award site');
  ok(/var partnerLabels = designPlan\.siteMode === 'award' \? \[\] : ownerBrief\.partnerButtons\(designPlan\.owner \|\| \(brief && brief\.owner\)\);/.test(gen) &&
    /createActionForms\(fb, eventId, \{ labels: partnerLabels, partners: partnerLabels, by: by \}\)/.test(gen) && /return partnerRead\(answers\)\.then\(function \(partnerForms\)/.test(gen) &&
    /if \(missingSectionIds\(came, designPlan\)\.length\) return Promise\.resolve\(null\);/.test(gen),
    'the partner button\'s form is made too, never on an award site, and only once every planned section has come back (a failed generation leaves the event as it was)');
  ok(/withPartnerForm\(heroButtons\.primary, partnerKeys\), secondary: genDesign\.withPartnerForm\(heroButtons\.secondary, partnerKeys\)/.test(gen) &&
    gen.indexOf('genDesign.withPartnerForm(') > gen.indexOf('genDesign.withActionForm(') && gen.indexOf('genDesign.withPartnerForm(') < gen.indexOf('genDesign.heroHtml(heroOpts)'),
    'a partner button left without a form of its own opens the main form as an enquiry, before the banner is written');
  ok(/createActionForms\(fb, eventId, \{ labels: actionLabels, by: by \}\); \}, function \(\) \{ return 'busy'; \}\)\s*\.then\(function \(ids\) \{ return ids === 'busy' \? null : ids; \}, function \(err\) \{[\s\S]{0,240}return null;/.test(gen),
    'forms that cannot be made never fail the site (even a throw): logged, and the buttons open the main form');
  ok(/Promise\.all\(\[footerRead, awardRead, actionRead\]\)/.test(gen) && /actionForms: partnerForms \? Object\.assign\(\{\}, both\[2\] \|\| \{\}, partnerForms\) : both\[2\]/.test(gen), 'made beside the writing, waited for with the footer and the award');
  ok(/heroButtons = \{ primary: genDesign\.withActionForm\(heroButtons\.primary, actionIds\), secondary: genDesign\.withActionForm\(heroButtons\.secondary, actionIds\) \}/.test(gen) &&
    gen.indexOf('genDesign.withActionForm(') < gen.indexOf('genDesign.heroHtml(heroOpts)'), 'the hero\'s buttons open their own forms');
  ok(/if \(ownForms\) sections\.forEach\(function \(sec\) \{\s*if \(\/\^\(nav\|hero\|footer\)\$\/\.test\(sec\.id\)\) return;\s*sec\.html = genDesign\.linkActionForms\(sec\.html, actionIds\);/.test(gen), 'so do the written sections\' buttons with the same words');
  ok(/if \(ownForms && heroButtons\.primary && heroButtons\.primary\.formId\) navFor\.cta = heroButtons\.primary;/.test(gen) && /button: heroButtons\.primary/.test(gen), 'and the bar\'s and the footer\'s');
})();

run().then(function () {
  if (failures.length) {
    console.error('award-forms: ' + failures.length + ' of ' + checks + ' checks failed');
    failures.forEach(function (f) { console.error('  - ' + f); });
    process.exit(1);
  }
  console.log('award-forms: all ' + checks + ' checks passed');
}, function (err) { console.error('award-forms: crashed — ' + (err && err.stack || err)); process.exit(1); });
