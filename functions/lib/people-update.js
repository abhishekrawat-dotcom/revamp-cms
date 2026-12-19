/* A speaker's (or a sponsor's) own link: they fill in or correct their details and picture themselves, and what they
   send waits in Speakers / Sponsors for the team to accept (the owner, 11 Nov 2026: "a speaker self-service link").
   Nothing a link sends is ever shown by itself: the page changes only when someone on the team accepts it, through the
   same save as any change of the page (lib/people.js savePage: logged, and undone with "Undo the last change").

   The link is made like a shareable preview link (lib/share-preview.js, lib/share-token.js): 256 random bits, only
   their SHA-256 stored (the document's id), sent once in the answer that makes it and never logged. It works for
   7 days, or until someone stops it, or until the team has accepted or dismissed what it sent. The team copies it and
   sends it themselves: this module sends no email and no WhatsApp message.

     POST /api/people/<kind>/update-link         { slug }              -> { url, link, view }   (an editor of theirs)
     POST /api/people/<kind>/update-link/stop    { slug, id }          -> view
     POST /api/people/<kind>/update-link/decide  { slug, id, at, accept: [field] | dismiss: true } -> view
     GET  /api/people/<kind>/updates                                   -> { waiting: [{ slug, name, at }] }
     GET  /<kind>/update?t=<token>               PUBLIC: the form, holding what their page shows now
     POST /<kind>/update?t=<token>               PUBLIC: { name, designation, … , photo } -> { ok } | { error }
   (the token rides in the query, which no log line of this server writes: lib/http.js logs the path alone)

   STORED  peopleUpdates/<sha256 of the token>  (qaPeopleUpdates on a test server, as lib/people.js colName)
     { kind, slug, name, last4, createdAt, createdBy, expiresAt,
       status: open | sent | accepted | dismissed | stopped,
       submits, submittedAt, submission: { <field>: text, photo|logo: image text },   (only while it waits)
       decidedAt, decidedBy, accepted: [field] }

   WHAT A LINK MAY SEND is untrusted: a body of at most 700 KB; text cut and cleaned by the page's own cleanPage; links
   only to linkedin.com / x.com (a sponsor: any web address), always https; a picture only as a JPEG, PNG or WebP file
   of at most 290 KB whose bytes are what it says (never an address: a link must not make our pages load someone
   else's picture); at most 5 sends a link, 10 sends per 10 minutes an address. Every way a link can fail answers the
   same page: it never says whose it was, or why. Every answer is no-store and noindex. */
'use strict';

var crypto = require('crypto');
var shareToken = require('./share-token');
var http = require('./http');

function P() { return require('./people')._own; }
function H() { return P().helpers(); }

var DAYS = 7, DAY_MS = 24 * 60 * 60 * 1000, LIFETIME_MS = DAYS * DAY_MS;
var MAX_ACTIVE = 5, MAX_SUBMITS = 5, BODY_MAX = 700 * 1024, PICTURE_MAX = 290 * 1024;   // a picture: under lib/people.js CAPS.photo once written as image text
var KEEP_DEAD_MS = 30 * DAY_MS;
/* in memory, per instance (lib/http.js rateLimit: no window longer than 10 minutes); MAX_ACTIVE and MAX_SUBMITS are
   counted in Firestore, so they hold across instances */
var LIMITS = {
  createByPerson: { max: 30, ms: 10 * 60 * 1000 },
  viewByIp: { max: 60, ms: 60 * 1000 },
  sendByIp: { max: 10, ms: 10 * 60 * 1000 }
};
var ID_RE = /^[0-9a-f]{64}$/;
var FIELDS = { speakers: ['name', 'designation', 'company', 'bio', 'linkedin', 'x', 'photo'], sponsors: ['name', 'website', 'about', 'logo'] };
var LABELS = { name: 'Name', designation: 'Designation', company: 'Company', bio: 'About you', linkedin: 'LinkedIn', x: 'X', photo: 'Photo', website: 'Website', about: 'About the company', logo: 'Logo' };
var GONE_TITLE = 'This link has expired or was switched off';
var GONE_TEXT = 'Ask the person who sent it for a new link.';

function col(fb) { return fb.db.collection(P().colName('peopleUpdates')); }
function nowIso() { return new Date().toISOString(); }
function str(v) { return typeof v === 'string' ? v : ''; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function tagOf(last4) { return '\u2026' + String(last4 || ''); }
function oneWord(kind) { return P().KINDS[kind].one; }
function picField(kind) { return kind === 'speakers' ? 'photo' : 'logo'; }
function queryOf(req) { return new URLSearchParams(String(req.url || '').split('?')[1] || ''); }
function works(link, now) { return !!link && (link.status === 'open' || link.status === 'sent') && Date.parse(link.expiresAt) > now; }
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* "26 Dec 2026", in India time (a fixed +05:30) */
function istDay(iso) {
  var ms = Date.parse(iso);
  if (!(ms > 0)) return '';
  var d = new Date(ms + 330 * 60000);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

/* ---------- what a link may send ---------- */
/* the type the picture's bytes are: 'image/jpeg' | 'image/png' | 'image/webp' | '' */
function sniff(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG' && buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return '';
}
/* image text -> '' when it is a picture we take, else the sentence that says why not */
function pictureProblem(v, word) {
  if (!P().PHOTO_RE.test(v)) return 'The ' + word + ' must be a JPEG, PNG or WebP picture file.';
  var comma = v.indexOf(','), said = v.slice(5, v.indexOf(';')), buf;
  try { buf = Buffer.from(v.slice(comma + 1), 'base64'); } catch (e) { buf = Buffer.alloc(0); }
  if (!buf.length || sniff(buf) !== said) return 'The ' + word + ' must be a JPEG, PNG or WebP picture file.';
  if (buf.length > PICTURE_MAX) return 'That ' + word + ' is too large. Please use a smaller one.';
  return '';
}
/* body (anything) -> { fields: { <field>: text } } (only what is filled) | { error } */
function cleanSubmission(kind, body) {
  body = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  var names = FIELDS[kind], pf = picField(kind), set = {}, input = { set: set };
  for (var i = 0; i < names.length; i++) {
    var f = names[i], v = body[f];
    if (v == null || v === '') continue;
    if (typeof v !== 'string') return { error: 'Please check the ' + LABELS[f].toLowerCase() + ' and try again.' };
    if (f === pf) {
      v = v.trim();
      var why = pictureProblem(v, pf);
      if (why) return { error: why };
      set[f] = v;
    } else if (f === 'about') input.about = v;
    else set[f] = v;
  }
  var clean = P().cleanPage(kind, input);
  if (clean.error) return { error: clean.error };
  var out = {};
  names.forEach(function (f) {
    var v = f === 'about' ? clean.page.about : clean.page.set[f];
    if (!v) return;
    /* a link is always https: an http address typed here is not trusted to stay what it was */
    if (f === 'linkedin' || f === 'x' || f === 'website') v = v.replace(/^http:/i, 'https:');
    out[f] = v;
  });
  if (!out.name) return { error: kind === 'speakers' ? 'Please fill in your name.' : 'Please fill in the company\u2019s name.' };
  return { fields: out };
}

/* ---------- reading ---------- */
function publicLink(id, d) {
  return { id: id, tag: tagOf(d.last4), createdAt: d.createdAt, createdBy: d.createdBy || '', expiresAt: d.expiresAt, status: d.status, submittedAt: d.submittedAt || null };
}
/* what the console's page of one person shows: the links that still work, and what waits to be checked.
   Never rejects: a page must open when this cannot be read. -> { links, waiting: [{ id, tag, at, fields }], days } */
function forPerson(fb, kind, slug) {
  var now = Date.now();
  return Promise.resolve().then(function () { return col(fb).where('slug', '==', slug).where('kind', '==', kind).get(); }).then(function (s) {
    var links = [], waiting = [];
    s.docs.forEach(function (doc) {
      var d = doc.data() || {};
      if (d.status === 'sent' && d.submission) waiting.push({ id: doc.id, tag: tagOf(d.last4), at: d.submittedAt, fields: d.submission });
      if (works(d, now)) links.push(publicLink(doc.id, d));
    });
    links.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
    waiting.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return { links: links, waiting: waiting, days: DAYS, max: MAX_ACTIVE };
  }).catch(function (err) {
    console.error('people-update: links of ' + kind + '/' + slug + ' could not be read — ' + (err && err.message || err));
    return { links: [], waiting: [], days: DAYS, max: MAX_ACTIVE, unread: true };
  });
}
function sendView(fb, res, kind, slug, access, extra) {
  return P().readIndex(fb, kind).then(function (idx) { return P().viewOf(fb, kind, slug, idx, access); }).then(function (v) {
    H().sendJson(res, 200, extra ? Object.assign({ view: v }, extra) : v);
  });
}
/* the person a signed-in request names, when the caller may change them: -> entry | null (answered) */
function entryFor(fb, res, kind, slug, access) {
  return P().readIndex(fb, kind).then(function (idx) {
    var entry = P().SLUG_OK(slug) && idx.people[slug];
    if (!entry) { H().sendJson(res, 404, { error: 'There is no such ' + oneWord(kind) + ' page.', code: 'not-found' }); return null; }
    if (!P().mayChange(access, entry)) { H().sendJson(res, 403, { error: P().changeRefusal(access), code: 'no-access' }); return null; }
    return entry;
  });
}
function failed(res, what, kind, slug, err) {
  console.error('people-update: ' + what + ' ' + kind + '/' + slug + ' failed — ' + (err && err.stack || err));
  H().sendJson(res, 500, { error: 'That could not be done just now. Please try again.' });
}
function whoOf(decoded) { return String((decoded.access && decoded.access.email) || decoded.email || '').toLowerCase(); }

/* ---------- signed in: make, stop, decide, what waits ---------- */
function handleCreate(req, res) {
  var kind = P().kindFromUrl(req);
  H().withAdminBody(req, res, 16 * 1024, function (fb, decoded, body) {
    var slug = str(body.slug), by = whoOf(decoded);
    if (!http.rateLimit('people-update:make:' + by, LIMITS.createByPerson.max, LIMITS.createByPerson.ms)) {
      return H().sendJson(res, 429, { error: 'That is a lot of links in a short time. Please wait a few minutes.', code: 'rate-limited' });
    }
    entryFor(fb, res, kind, slug, decoded.access).then(function (entry) {
      if (!entry) return;
      var now = Date.now();
      return col(fb).where('slug', '==', slug).where('kind', '==', kind).get().then(function (s) {
        var active = 0, dead = [];
        s.docs.forEach(function (doc) {
          var d = doc.data() || {};
          if (works(d, now)) active++;
          /* a link long over is forgotten here (the page's Changes keep the record); one whose details still wait stays */
          else if (d.status !== 'sent' && now - Date.parse(d.decidedAt || d.expiresAt) > KEEP_DEAD_MS) dead.push(doc.ref);
        });
        dead.slice(0, 20).forEach(function (r) { if (typeof r.delete === 'function') r.delete().catch(function () {}); });
        if (active >= MAX_ACTIVE) {
          return H().sendJson(res, 409, { error: 'This ' + oneWord(kind) + ' already has ' + MAX_ACTIVE + ' links that work. Stop one you no longer need, then make a new one.', code: 'too-many' });
        }
        var token = shareToken.newToken(), id = shareToken.hashToken(token), at = new Date(now).toISOString();
        var link = { kind: kind, slug: slug, name: String(entry.n || '').slice(0, 120), last4: shareToken.last4(token), createdAt: at, createdBy: by,
          expiresAt: new Date(now + LIFETIME_MS).toISOString(), status: 'open', submits: 0 };
        return col(fb).doc(id).set(link).then(function () {
          return P().logChange(fb, kind, slug, { at: at, by: by, action: 'link', what: 'made a link (' + tagOf(link.last4) + ') for the ' + oneWord(kind) + ' to send their own details' }).catch(function () {});
        }).then(function () {
          return sendView(fb, res, kind, slug, decoded.access, { url: H().publicBaseFor(req, '') + '/' + kind + '/update?t=' + token, link: publicLink(id, link) });
        });
      });
    }).catch(function (err) { failed(res, 'make a link for', kind, slug, err); });
  });
}
function handleStop(req, res) {
  var kind = P().kindFromUrl(req);
  H().withAdminBody(req, res, 16 * 1024, function (fb, decoded, body) {
    var slug = str(body.slug), id = str(body.id), by = whoOf(decoded);
    if (!ID_RE.test(id)) return H().sendJson(res, 400, { error: 'Which link?', code: 'bad-input' });
    entryFor(fb, res, kind, slug, decoded.access).then(function (entry) {
      if (!entry) return;
      var ref = col(fb).doc(id), at = nowIso();
      return fb.db.runTransaction(function (tx) {
        return tx.get(ref).then(function (snap) {
          var d = snap.exists ? snap.data() || {} : null;
          if (!d || d.slug !== slug || d.kind !== kind) return null;
          /* details already sent keep waiting for the team: stopping only ends the link */
          if (d.status !== 'open') return d.status === 'sent' ? (tx.set(ref, Object.assign({}, d, { expiresAt: at })), d) : null;
          tx.set(ref, Object.assign({}, d, { status: 'stopped', decidedAt: at, decidedBy: by }));
          return d;
        });
      }).then(function (d) {
        return (d ? P().logChange(fb, kind, slug, { at: at, by: by, action: 'link', what: 'stopped the link ' + tagOf(d.last4) }).catch(function () {}) : Promise.resolve())
          .then(function () { return sendView(fb, res, kind, slug, decoded.access); });
      });
    }).catch(function (err) { failed(res, 'stop a link of', kind, slug, err); });
  });
}
/* The page as it would be with the chosen fields taken from what was sent. A value the records already hold is not
   kept as the team's change (as the console's own boxes do). -> cleanPage's { page } | { error } */
/* A web address sent back untouched is not a change: the form's cleaning writes it the standard way ("https://acme.com"
   comes back as "https://acme.com/", an http one as https), which is the same address as the records hold */
function sameValue(f, a, b) {
  if (a === b) return true;
  if (f !== 'website' && f !== 'linkedin' && f !== 'x') return false;
  try { return new URL(str(a)).href.replace(/^http:/i, 'https:') === new URL(str(b)).href.replace(/^http:/i, 'https:'); } catch (e) { return false; }
}
function pageWith(kind, page, person, sub, fields) {
  var next = JSON.parse(JSON.stringify(P().pageFields(page)));
  next.set = next.set || {};
  fields.forEach(function (f) {
    if (f === 'about') { next.about = sub.about; return; }
    if (person && person.auto && sameValue(f, person.auto[f], sub[f])) delete next.set[f]; else next.set[f] = sub[f];
  });
  return P().cleanPage(kind, next);
}
function handleDecide(req, res) {
  var kind = P().kindFromUrl(req);
  H().withAdminBody(req, res, 16 * 1024, function (fb, decoded, body) {
    var slug = str(body.slug), id = str(body.id), by = whoOf(decoded), access = decoded.access;
    var dismiss = body.dismiss === true;
    var accept = Array.isArray(body.accept) ? body.accept.filter(function (f, i, a) { return FIELDS[kind].indexOf(f) !== -1 && a.indexOf(f) === i; }) : [];
    if (!ID_RE.test(id) || (!dismiss && !accept.length)) return H().sendJson(res, 400, { error: dismiss ? 'Which details?' : 'Tick at least one detail to accept, or dismiss them all.', code: 'bad-input' });
    var one = oneWord(kind);
    entryFor(fb, res, kind, slug, access).then(function (entry) {
      if (!entry) return;
      var ref = col(fb).doc(id), at = nowIso();
      /* taken first, in one transaction: of two people deciding at once, one does; and details sent again since the
         reviewer read them (body.at) are not accepted unseen */
      return fb.db.runTransaction(function (tx) {
        return tx.get(ref).then(function (snap) {
          var d = snap.exists ? snap.data() || {} : null;
          if (!d || d.slug !== slug || d.kind !== kind || d.status !== 'sent' || !d.submission) return { gone: true };
          if (str(body.at) !== d.submittedAt) return { newer: true };
          var next = Object.assign({}, d, { status: dismiss ? 'dismissed' : 'accepted', decidedAt: at, decidedBy: by });
          if (!dismiss) next.accepted = accept.filter(function (f) { return d.submission[f]; });
          delete next.submission;                       // not kept once decided: the page holds what was accepted
          tx.set(ref, next);
          return { link: d };
        });
      }).then(function (got) {
        if (got.gone) return H().sendJson(res, 409, { error: 'Someone else has already dealt with these details. The page has been read again.', code: 'conflict' });
        if (got.newer) return H().sendJson(res, 409, { error: 'The ' + one + ' sent their details again just now. The page has been read again: check the newer ones.', code: 'conflict' });
        var d = got.link, sub = d.submission;
        if (dismiss) {
          return P().logChange(fb, kind, slug, { at: at, by: by, action: 'link', what: 'dismissed the details the ' + one + ' sent (link ' + tagOf(d.last4) + ')' }).catch(function () {})
            .then(function () { return sendView(fb, res, kind, slug, access); });
        }
        var fields = accept.filter(function (f) { return sub[f]; });
        function putBack(err) { return ref.set(d).then(function () { throw err; }, function () { throw err; }); }
        return P().pageRef(fb, kind, slug).get().then(function (snap) {
          var page = snap.exists ? snap.data() || {} : null;
          return P().personOf(fb, kind, slug, entry, page, { console: true }).then(function (person) {
            var clean = pageWith(kind, page, person, sub, fields);
            if (clean.error) { var e = new Error(clean.error); e.status = 400; e.body = { error: clean.error, code: 'bad-input' }; throw e; }
            return P().savePage(fb, kind, slug, entry, clean.page, by, null, null, 'accepted details the ' + one + ' sent (link ' + tagOf(d.last4) + '): ' + fields.map(function (f) { return LABELS[f].toLowerCase(); }).join(', '));
          });
        }).then(function () { return sendView(fb, res, kind, slug, access); }, putBack);
      });
    }).catch(function (err) {
      if (err && err.status && err.body) return H().sendJson(res, err.status, err.body);
      failed(res, 'decide the details of', kind, slug, err);
    });
  });
}
/* the people whose details wait to be checked, for the list's notice: only those the caller may change */
function handleWaiting(req, res) {
  var kind = P().kindFromUrl(req);
  H().requireAdmin(req, res, function (fb, decoded) {
    Promise.all([P().readIndex(fb, kind), col(fb).where('kind', '==', kind).where('status', '==', 'sent').select('slug', 'name', 'submittedAt').limit(200).get()]).then(function (r) {
      var idx = r[0], seen = {}, waiting = [];
      r[1].docs.forEach(function (doc) {
        var d = doc.data() || {}, slug = P().finalSlug(idx, d.slug) || '';
        var entry = slug && idx.people[slug];
        if (!entry || seen[slug] || !P().mayChange(decoded.access, entry)) return;
        seen[slug] = 1;
        waiting.push({ slug: slug, name: String(entry.n || d.name || ''), at: d.submittedAt || '' });
      });
      waiting.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
      H().sendJson(res, 200, { waiting: waiting });
    }).catch(function (err) { failed(res, 'list the waiting details of', kind, '', err); });
  });
}

/* ---------- public: the form ---------- */
/* the form's own script, the one script the page runs, allowed by its hash alone. It makes the chosen picture small
   in the browser (a photo: JPEG, 600px; a logo keeps its transparency: PNG, else WebP), and sends the form as JSON. */
var FORM_JS = "(function(){var f=document.getElementById('f'),m=document.getElementById('m'),b=document.getElementById('go'),pi=document.getElementById('pic'),pv=document.getElementById('pv'),K=f.getAttribute('data-pic'),MAX=" + PICTURE_MAX + ",data='';" +
  "function say(t,bad){m.textContent=t;m.className=bad?'msg bad':'msg';m.hidden=!t;}" +
  "function size(u){return Math.floor((u.length-u.indexOf(',')-1)*3/4);}" +
  "function small(file){return new Promise(function(ok,no){if(!/^image\\/(jpeg|png|webp)$/.test(file.type)||file.size>15*1048576)return no(new Error('Please choose a JPEG, PNG or WebP picture of up to 15 MB.'));" +
  "var u=URL.createObjectURL(file),im=new Image();im.onerror=function(){URL.revokeObjectURL(u);no(new Error('That file could not be read as a picture.'));};" +
  "im.onload=function(){URL.revokeObjectURL(u);var w=im.naturalWidth,h=im.naturalHeight;if(!w||!h)return no(new Error('That file could not be read as a picture.'));" +
  "var tries=K==='logo'?[['image/png',1,600],['image/webp',.9,600],['image/png',1,360],['image/webp',.8,360]]:[['image/jpeg',.86,600],['image/jpeg',.8,480],['image/jpeg',.7,360]];" +
  "for(var i=0;i<tries.length;i++){var t=tries[i],s=Math.min(1,t[2]/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));" +
  "var x=c.getContext('2d');if(t[0]==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);}x.drawImage(im,0,0,c.width,c.height);var d=c.toDataURL(t[0],t[1]);" +
  "if(d.indexOf('data:'+t[0])===0&&size(d)<=MAX)return ok(d);}no(new Error('That picture is too detailed to send. Please try a simpler one.'));};im.src=u;});}" +
  "pi.addEventListener('change',function(){var file=pi.files&&pi.files[0];if(!file)return;say('');small(file).then(function(d){data=d;pv.src=d;pv.hidden=false;},function(e){data='';pi.value='';say(e.message,true);});});" +
  "f.addEventListener('submit',function(e){e.preventDefault();if(b.disabled)return;var o={};Array.prototype.forEach.call(f.querySelectorAll('[data-k]'),function(n){o[n.getAttribute('data-k')]=n.value;});if(data)o[K]=data;" +
  "b.disabled=true;b.textContent='Sending\\u2026';say('');" +
  "fetch(location.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o),credentials:'omit',referrerPolicy:'no-referrer'}).then(function(r){return r.json().then(function(j){return{s:r.status,j:j};},function(){return{s:r.status,j:{}};});})" +
  ".then(function(r){if(r.s===200&&r.j.ok){f.hidden=true;document.getElementById('done').hidden=false;document.getElementById('done').focus();return;}b.disabled=false;b.textContent='Send to the ETB2B team';say(r.j.error||'That could not be sent just now. Please try again.',true);}," +
  "function(){b.disabled=false;b.textContent='Send to the ETB2B team';say('That could not be sent. Check your connection and try again.',true);});});})();";
var FORM_HASH = "'sha256-" + crypto.createHash('sha256').update(FORM_JS).digest('base64') + "'";
var CSS = 'html,body{margin:0}body{background:#f6f7f9;color:#191b1f;font:16px/1.5 Inter,-apple-system,"Segoe UI",Arial,sans-serif}' +
  'main{max-width:560px;margin:0 auto;padding:32px 20px 56px}.logo{height:28px;margin-bottom:24px}h1{font-size:24px;line-height:1.25;margin:0 0 8px}' +
  'p{margin:0 0 12px;color:#5b616b}.card{background:#fff;border:1px solid #e3e5e9;border-radius:12px;padding:20px;margin-top:20px}' +
  'label{display:block;font-weight:600;font-size:14px;margin:16px 0 6px;color:#191b1f}label:first-child{margin-top:0}' +
  'input[type=text],input[type=url],textarea{box-sizing:border-box;width:100%;padding:11px 12px;border:1px solid #c5c9d0;border-radius:8px;font:inherit;color:inherit;background:#fff}' +
  'textarea{min-height:140px;resize:vertical}input:focus-visible,textarea:focus-visible,button:focus-visible{outline:3px solid #191b1f;outline-offset:2px}' +
  '.hint{font-size:13px;color:#5b616b;margin:6px 0 0}.pic{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.pic img{width:84px;height:84px;border-radius:10px;object-fit:cover;background:#eef0f3;border:1px solid #e3e5e9}' +
  '.pic img.logo-pv{object-fit:contain;width:140px}button{margin-top:22px;width:100%;padding:13px 20px;border:0;border-radius:8px;background:#c8161d;color:#fff;font:inherit;font-weight:600;cursor:pointer}' +
  'button:hover{background:#a81219}button:disabled{opacity:.6;cursor:default}.msg{margin:16px 0 0;padding:10px 12px;border-radius:8px;background:#eef0f3;color:#191b1f}.msg.bad{background:#fdecec;color:#8f1016}' +
  '.done{outline:0}.done h2{font-size:20px;margin:0 0 8px}[hidden]{display:none!important}';

function headersFor(res, withScript) {
  var h = shareToken.shareHeaders();
  Object.keys(h).forEach(function (k) { res.setHeader(k, h[k]); });
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; " + (withScript ? 'script-src ' + FORM_HASH + "; connect-src 'self'; " : '') +
    "img-src 'self' https: data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
}
function sendGone(req, res) {
  headersFor(res, false);
  H().sendHtml(req, res, 404, H().messagePage(GONE_TITLE, GONE_TEXT), 'no-store');
}
function input(k, label, value, o) {
  o = o || {};
  var id = 'i-' + k;
  return '<label for="' + id + '">' + esc(label) + '</label>' +
    (o.area ? '<textarea id="' + id + '" data-k="' + k + '" maxlength="' + o.max + '">' + esc(value) + '</textarea>'
      : '<input id="' + id + '" data-k="' + k + '" type="' + (o.type || 'text') + '" maxlength="' + o.max + '" value="' + esc(value) + '"' + (o.required ? ' required' : '') + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + ' autocomplete="off">') +
    (o.hint ? '<p class="hint">' + esc(o.hint) + '</p>' : '');
}
/* person: what their page shows now (lib/people.js personOf); link: the stored link -> the page's HTML */
function formPage(kind, person, link) {
  var sp = kind === 'speakers', C = P().CAPS, pf = picField(kind);
  var picNow = P().photoUrl(str(person[pf]));
  if (!/^https:\/\//.test(picNow)) picNow = '';
  var title = sp ? 'Update your speaker details' : 'Update your company\u2019s details';
  var fields = sp
    ? input('name', 'Your name', person.name, { max: C.name, required: true }) +
      input('designation', 'Designation', person.designation, { max: C.designation, placeholder: 'e.g. Chief Information Officer' }) +
      input('company', 'Company', person.company, { max: C.company }) +
      input('bio', 'About you', person.bio, { area: true, max: C.bio, hint: 'A short biography, as you would like it read on your page.' }) +
      input('linkedin', 'LinkedIn', person.linkedin, { type: 'url', max: C.url, placeholder: 'https://www.linkedin.com/in/\u2026' }) +
      input('x', 'X', person.x, { type: 'url', max: C.url, placeholder: 'https://x.com/\u2026' })
    : input('name', 'Company name', person.name, { max: C.name, required: true }) +
      input('website', 'Website', person.website, { type: 'url', max: C.url, placeholder: 'https://\u2026' }) +
      input('about', 'About the company', person.about, { area: true, max: C.about, hint: 'A short description, as you would like it read on your page.' });
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>' + esc(title) + ' \u2014 ETB2B</title>' +
    '<style>' + CSS + '</style></head><body><main>' +
    '<img class="logo" src="/assets/et-b2b-wordmark.svg" alt="ETB2B">' +
    '<h1>' + esc(title) + '</h1>' +
    '<p>This is what ' + (sp ? 'your speaker page' : 'your company\u2019s page') + ' on ETB2B shows for <b>' + esc(person.name) + '</b>. Correct anything that is out of date and send it. The ETB2B team checks it before it appears.</p>' +
    '<form id="f" class="card" data-pic="' + pf + '" novalidate>' +
    '<label for="pic">' + (sp ? 'Your photo' : 'Logo') + '</label><div class="pic"><img id="pv" class="' + (sp ? '' : 'logo-pv') + '" alt=""' + (picNow ? ' src="' + esc(picNow) + '"' : ' hidden') + '>' +
    '<input id="pic" type="file" accept="image/jpeg,image/png,image/webp"></div>' +
    '<p class="hint">' + (sp ? 'A clear, recent photo of your face. Leave this empty to keep the one shown.' : 'Leave this empty to keep the one shown.') + '</p>' +
    fields +
    '<p id="m" class="msg" role="alert" hidden></p>' +
    '<button id="go" type="submit">Send to the ETB2B team</button>' +
    '<p class="hint">By sending, you agree that ETB2B may show these details on ' + (sp ? 'your speaker page' : 'your company\u2019s page') + ' and its event websites. This link works until ' + esc(istDay(link.expiresAt)) + '.</p>' +
    '<noscript><p class="msg bad">This form needs JavaScript. Please turn it on, or send your details to the person who gave you this link.</p></noscript>' +
    '</form>' +
    '<div id="done" class="card done" tabindex="-1" hidden><h2>Thank you. Your details were sent.</h2><p>The ETB2B team will check them before they appear on the page. To correct something, open this link again before ' + esc(istDay(link.expiresAt)) + '.</p></div>' +
    '</main><script>' + FORM_JS + '</script></body></html>\n';
}
/* the link a public request holds, when it works and its person is still there: -> { ref, link, entry, slug, idx } | null */
function linkOf(fb, kind, token) {
  if (!shareToken.TOKEN_RE.test(token)) return Promise.resolve(null);
  var ref = col(fb).doc(shareToken.hashToken(token));
  return ref.get().then(function (snap) {
    var link = snap.exists ? snap.data() || {} : null;
    if (!works(link, Date.now()) || link.kind !== kind) return null;
    return P().readIndex(fb, kind).then(function (idx) {
      /* a person joined into another since: the link follows them */
      var slug = P().finalSlug(idx, link.slug) || '';
      var entry = slug && idx.people[slug];
      return entry ? { ref: ref, link: link, entry: entry, slug: slug, idx: idx } : null;
    });
  });
}
function handlePublic(kind, req, res) {
  var method = String(req.method || 'GET').toUpperCase(), ip = http.clientIp(req);
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') { headersFor(res, false); res.writeHead(405, { Allow: 'GET, HEAD, POST' }); return res.end(); }
  var token = str(queryOf(req).get('t'));
  function json(status, body) { headersFor(res, false); http.sendJson(res, status, body); }
  var fb = H().firebase();
  if (method !== 'POST') {
    if (!http.rateLimit('people-update:view:' + ip, LIMITS.viewByIp.max, LIMITS.viewByIp.ms)) { headersFor(res, false); return H().sendHtml(req, res, 429, H().messagePage('Please try again in a minute', 'This page was opened too many times in a short while.'), 'no-store'); }
    if (fb.error) { headersFor(res, false); return H().sendHtml(req, res, 503, H().messagePage('Please try again in a moment', 'This page could not be loaded just now.'), 'no-store'); }
    return linkOf(fb, kind, token).then(function (got) {
      if (!got) return sendGone(req, res);
      return P().pageRef(fb, kind, got.slug).get().then(function (snap) {
        var page = snap.exists ? snap.data() || {} : null;
        return P().personOf(fb, kind, got.slug, got.entry, page, { idx: got.idx }).then(function (person) {
          /* a sponsor's About is the page's own (the team's words); what they sent last is not shown back */
          var shown = Object.assign({}, person, { about: str(page && page.about) });
          headersFor(res, true);
          H().sendHtml(req, res, 200, formPage(kind, shown, got.link), 'no-store');
        });
      });
    }).catch(function (err) {
      console.error('people-update: the form of a ' + oneWord(kind) + ' link failed — ' + (err && err.message || err));
      headersFor(res, false);
      H().sendHtml(req, res, 503, H().messagePage('Please try again in a moment', 'This page could not be loaded just now.'), 'no-store');
    });
  }
  if (!http.rateLimit('people-update:send:' + ip, LIMITS.sendByIp.max, LIMITS.sendByIp.ms)) return json(429, { error: 'That is a lot of tries in a short time. Please wait a few minutes.', code: 'rate-limited' });
  if (fb.error) return json(503, { error: 'That could not be sent just now. Please try again.' });
  headersFor(res, false);
  http.readBody(req, res, function (raw) {
    var body = null;
    try { body = JSON.parse(raw); } catch (e) { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'That could not be read. Please try again.', code: 'bad-input' });
    linkOf(fb, kind, token).then(function (got) {
      if (!got) return json(404, { error: GONE_TITLE + '. ' + GONE_TEXT, code: 'gone' });
      var clean = cleanSubmission(kind, body);
      if (clean.error) return json(400, { error: clean.error, code: 'bad-input' });
      var at = nowIso();
      return fb.db.runTransaction(function (tx) {
        return tx.get(got.ref).then(function (snap) {
          var d = snap.exists ? snap.data() || {} : null;
          if (!works(d, Date.now())) return 'gone';
          if ((d.submits || 0) >= MAX_SUBMITS) return 'full';
          tx.set(got.ref, Object.assign({}, d, { status: 'sent', submits: (d.submits || 0) + 1, submittedAt: at, submission: clean.fields }));
          return 'ok';
        });
      }).then(function (how) {
        if (how === 'gone') return json(404, { error: GONE_TITLE + '. ' + GONE_TEXT, code: 'gone' });
        if (how === 'full') return json(429, { error: 'This link has been used ' + MAX_SUBMITS + ' times, which is its limit. Ask the person who sent it for a new one.', code: 'full' });
        return P().logChange(fb, kind, got.slug, { at: at, by: 'the ' + oneWord(kind) + ' (link ' + tagOf(got.link.last4) + ')', action: 'link', what: 'sent their details for the team to check' }).catch(function () {})
          .then(function () { json(200, { ok: true }); });
      });
    }).catch(function (err) {
      console.error('people-update: a ' + oneWord(kind) + ' link\u2019s details could not be kept — ' + (err && err.message || err));
      json(500, { error: 'That could not be sent just now. Please try again.' });
    });
  }, BODY_MAX, 'That is too large to send. Please use a smaller picture.');
}

module.exports = { handleCreate: handleCreate, handleStop: handleStop, handleDecide: handleDecide, handleWaiting: handleWaiting, handlePublic: handlePublic, forPerson: forPerson,
  _test: { cleanSubmission: cleanSubmission, pictureProblem: pictureProblem, sniff: sniff, formPage: formPage, pageWith: pageWith, sameValue: sameValue, works: works, FORM_HASH: FORM_HASH, FORM_JS: FORM_JS, FIELDS: FIELDS, LABELS: LABELS,
    MAX_ACTIVE: MAX_ACTIVE, MAX_SUBMITS: MAX_SUBMITS, DAYS: DAYS, PICTURE_MAX: PICTURE_MAX }
};
