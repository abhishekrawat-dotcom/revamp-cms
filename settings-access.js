/* Settings › Access (settings.html): who may use ETB2B EventSphere, as what, and in which portals — the owner's
   request of 10 Nov 2026 ("an access management section … where I can give access to other users").

   Everyone with a company Google account can sign in; those not on the list are the default role (Editor, or
   Viewer) on every portal. An admin invites anyone else by their Google account's address, gives anyone a role —
   Admin, Approver, Editor, Viewer, or No access (blocked, a colleague too) — and the portals they work in, and
   sees every change, with who made it. Everybody else sees their own access and who to ask.
   Sections (the owner, 17 Nov 2026): an admin can also give someone only some parts of the app — the event's own
   sections and the main pages' functions — all of them by default, or the Developer preset.
   Books (the owner, 26 Nov 2026; docs/bookstudio/PLAN.md, Phase 2): each person's role in the coffee table book
   editor (books.html) — Designer, Content editor, or No access (everyone's default). An admin is always a Designer;
   a blocked person has none. Saving sends `books` ('designer' | 'content' | '').
   Books only (the owner, 30 Nov 2026: "If I have given access for designer or editor only, the after login screen
   should be book page directly"): a role of its own, below Viewer — Books and nothing of the events side. Portals and
   sections do not apply (hidden), and the Books role must be Designer or Content editor ("No access" is not offered).
   Its row reads "Books only · Designer". Saving sends role 'books' with portals and sections [] and the Books role.
   Products (the owner, 1 Dec 2026: "In Access Management, categorised - Events, Sponsors, Speakers, Books as
   individual products and Whatever product I have selected for a user in the backend that will be only visible on
   their dashboard and not all"): the form is laid out by product — Events (with its sections), Speakers, Sponsors and
   Books (with its role) — each ticked or not, and the portals for the first three. Books ticked alone is Books only.
   Saving sends `products` (the ids ticked) with the rest; each row names its products, and the list can be narrowed
   to one product. An admin opens every product.
   The server decides all of it (functions/lib/access-control.js, api-access.js); this page only shows and asks.
   Data: GET /api/access, POST /api/access/member|remove|default (RevampCore.fetchAccess …). ES5. */
(function () {
  'use strict';
  var C = window.RevampCore;
  var body = document.getElementById('ac-body');
  if (!body || !C) return;
  var data = null, editing = null, confirming = '', showing = '';

  var ROLE_TEXT = {
    admin: 'Every product, on every portal, and managing who has access.',
    approver: 'Approves publishing, deletes events and takes sites offline — and all an Editor does.',
    editor: 'Creates and changes what their products hold — events, sites, promotions, speaker and sponsor pages — and sends events for approval.',
    viewer: 'Sees what their products hold, in their portals, and changes nothing.',
    books: 'Opens Books, the coffee table book editor, and nothing else — no events, speakers, sponsors or promotions.',
    blocked: 'Cannot sign in at all — a company account included.'
  };
  /* Books only is not chosen here: it is Books ticked alone among the products (the server makes it so) */
  var ORDER = ['admin', 'approver', 'editor', 'viewer', 'blocked'];
  /* the products, in the server's order (data.products); these are the names and lines when it has not said */
  var PRODUCTS = [
    { id: 'events', label: 'Events', about: 'Every event in their portals: its site, content, promotions and reports. The sections below are the parts of it they open.' },
    { id: 'speakers', label: 'Speakers', about: 'The speaker pages of every ETB2B portal.' },
    { id: 'sponsors', label: 'Sponsors', about: 'The sponsor pages of every ETB2B portal.' },
    { id: 'books', label: 'Books', about: 'Books, the coffee table book editor.' }
  ];
  var SCOPED = ['events', 'speakers', 'sponsors'];
  function products() { return Array.isArray(data.products) && data.products.length ? data.products : PRODUCTS; }
  function productName(id) { var x = products().filter(function (p) { return p.id === id; })[0]; return x ? x.label : id; }
  /* the products someone opens, as the server holds them (an answer from before products: Events, Speakers and
     Sponsors, and Books by its role) */
  function productsOf(x) {
    if (!x || x.role === 'blocked') return [];
    if (x.role === 'admin') return products().map(function (p) { return p.id; });
    if (Array.isArray(x.products)) return x.products.slice();
    return (x.role === 'books' ? [] : SCOPED.slice()).concat(booksOf(x) ? ['books'] : []);
  }
  function productWords(list) { return list.length ? list.map(productName).join(', ') : 'none'; }
  /* roles that keep no portals and no sections */
  function unscoped(role) { return role === 'admin' || role === 'blocked' || role === 'books'; }
  /* someone whose products hold none of Events, Speakers and Sponsors keeps no portals; without Events, no sections */
  function scopedIn(list) { return list.some(function (id) { return SCOPED.indexOf(id) !== -1; }); }
  /* the Books role: '' (No access, the default), 'designer' or 'content' — the server's two labels, kept here */
  var BOOKS = [{ id: '', label: 'No access' }, { id: 'designer', label: 'Designer' }, { id: 'content', label: 'Content editor' }];
  var BOOKS_HELP = 'Designers set up books and their design; Content editors change pages, text, photos and infographics, not the design.';
  var BOOKS_ADMIN = 'Designer (admins always are)';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function when(iso) { return iso ? C.fmtDate(iso, { time: true }) : ''; }
  function label(role) { var r = (data.roles || []).filter(function (x) { return x.id === role; })[0]; return r ? r.label : role; }
  function portalName(slug) { var p = (data.portals || []).filter(function (x) { return x.slug === slug; })[0]; return p ? p.name : slug; }
  function every(portals) { return !portals || portals.indexOf('*') !== -1; }
  function allSections(list) { return !list || !list.length || list.indexOf('*') !== -1; }
  function sectionName(id) { var x = (data.sections || []).filter(function (s) { return s.id === id; })[0]; return x ? x.label : id; }
  function presetOf(list) {
    if (allSections(list)) return null;
    var key = list.slice().sort().join(',');
    return (data.presets || []).filter(function (p) { return p.sections.slice().sort().join(',') === key; })[0] || null;
  }
  function sectionWords(list) {
    if (allSections(list)) return 'every section';
    var p = presetOf(list);
    return (p ? p.label + ': ' : '') + list.map(sectionName).join(', ');
  }
  function where(portals) { return every(portals) ? 'every portal' : portals.map(portalName).join(', '); }
  function roleWhere(x) {
    if (!x) return 'nothing';
    if (x.role === 'blocked') return 'No access';
    /* "Books only · Designer": no portals to name */
    if (x.role === 'books') return label('books') + ' · ' + booksLabel(booksOf(x));
    return label(x.role) + ' on ' + (x.role === 'admin' ? 'every portal' : where(x.portals));
  }
  /* someone's Books role as the server holds it: anything else (missing included) is No access */
  function booksOf(x) { var b = x && x.books; return b === 'designer' || b === 'content' ? b : ''; }
  function booksLabel(id) { var b = BOOKS.filter(function (x) { return x.id === id; })[0]; return b ? b.label : 'No access'; }
  /* in words, for a row or a note: an admin always a Designer, a blocked person nothing to say, Books only already
     said by roleWhere */
  function booksWords(x) {
    if (!x || x.role === 'blocked' || x.role === 'books') return '';
    /* without Books there is nothing to say: the products say it */
    return x.role === 'admin' ? BOOKS_ADMIN : booksOf(x) ? booksLabel(booksOf(x)) : '';
  }
  function el(id) { return document.getElementById(id); }
  function busy(on) { Array.prototype.forEach.call(body.querySelectorAll('button, input, select'), function (b) { b.disabled = on; }); }

  /* the Books role someone really has: an admin a Designer, a blocked person none */
  function booksIn(x) { return !x || x.role === 'blocked' ? '' : x.role === 'admin' ? 'designer' : booksOf(x); }
  /* what an added or changed entry records beside the role: the sections, and the Books role when the entry has it
     (entries from before Books roles do not) */
  function logExtras(before, after) {
    if (!after) return '';
    var parts = [];
    /* the products, when the entry has them (entries from before products do not) and they changed */
    if (after.products !== undefined && after.role !== 'admin' && after.role !== 'blocked' && after.role !== 'books') {
      var p0 = before && before.products !== undefined ? productsOf(before) : null, p1 = productsOf(after);
      if (!p0 || p0.join() !== p1.join()) parts.push('products: ' + productWords(p1));
    }
    /* Books only keeps no sections: nothing to say of them, to it or from it (unless sections were really chosen) */
    var wasBooks = !!before && before.role === 'books';
    if (after.role !== 'books' && (before && !wasBooks ? JSON.stringify(before.sections || ['*']) !== JSON.stringify(after.sections || ['*']) : !allSections(after.sections))) parts.push('sections: ' + sectionWords(after.sections));
    if (after.books !== undefined || (before && before.books !== undefined)) {
      var b0 = booksIn(before), b1 = booksIn(after);
      /* an admin, a blocked person or Books only: the role already says it */
      if (after.role !== 'admin' && after.role !== 'blocked' && after.role !== 'books' && b0 !== b1) parts.push('Books: ' + (before ? booksLabel(b0) + ' → ' : '') + booksLabel(b1));
    }
    return parts.length ? ' (' + parts.join('; ') + ')' : '';
  }
  /* one recorded change, in words */
  function logWords(h) {
    if (h.action === 'added') return 'Gave ' + h.email + ' access: ' + roleWhere(h.after) + logExtras(null, h.after);
    if (h.action === 'changed') return h.email + ': ' + roleWhere(h.before) + ' → ' + roleWhere(h.after) + logExtras(h.before, h.after);
    if (h.action === 'removed') return 'Took ' + h.email + ' off the list (was ' + roleWhere(h.before) + ')' + (h.after ? ' — now ' + roleWhere(h.after) + ', the company default' : ' — can no longer sign in');
    if (h.action === 'default') return 'Company accounts not on the list: ' + label(h.before && h.before.role) + ' → ' + label(h.after && h.after.role);
    return 'Changed the access list';
  }

  /* ---------- for everybody: their own access ---------- */
  function yours() {
    var you = data.you || {};
    var ask = (data.admins || []).filter(function (a) { return a !== you.email; });
    return '<div class="panel" style="margin-top:14px"><div class="panel-head"><h3>Your access</h3></div><div class="panel-body">' +
      '<p class="ac-you"><b>' + esc(roleWhere(you)) + '</b><br><span>' + esc(ROLE_TEXT[you.role] || '') + '</span>' +
        (you.role === 'blocked' ? '' : '<br><span>Products: ' + esc(productWords(productsOf(you))) + '</span>') +
        (allSections(you.sections) ? '' : '<br><span>Sections you can open: ' + esc(sectionWords(you.sections)) + '</span>') +
        (booksWords(you) ? '<br><span>Books: ' + esc(booksWords(you)) + '</span>' : '') + '</p>' +
      (data.canManage ? '' : '<p class="pa-msg">Only an admin can change who has access' + (ask.length ? ': ask ' + esc(ask.join(', ')) + '.' : '.') + '</p>') +
      '</div></div>';
  }

  /* ---------- for an admin ---------- */
  function defaultBox() {
    return '<div class="field" style="margin-top:4px"><label for="ac-default">Company accounts not on the list below</label>' +
      '<select class="inp" id="ac-default" style="max-width:340px">' +
      ['editor', 'viewer'].map(function (r) { return '<option value="' + r + '"' + (data.defaultRole === r ? ' selected' : '') + '>' + esc(label(r)) + ' on every portal</option>'; }).join('') +
      '</select><p class="hint">Everyone with an @' + esc(data.domain) + ' Google account can sign in, at this role, unless the list below says otherwise.</p></div>';
  }
  function memberRow(m) {
    var you = data.you && m.email === data.you.email;
    var meta = [m.company ? 'Company account' : 'Invited Google account'];
    if (m.addedBy) meta.push('added by ' + m.addedBy + (m.addedAt ? ', ' + when(m.addedAt) : ''));
    if (m.updatedBy && m.updatedAt && m.updatedAt !== m.addedAt) meta.push('changed by ' + m.updatedBy + ', ' + when(m.updatedAt));
    var acts = you ? '<span class="ac-tag">You</span>'
      : '<button class="btn btn-secondary btn-sm" type="button" data-edit="' + esc(m.email) + '">Change</button>' +
        '<button class="btn btn-danger btn-sm" type="button" data-remove="' + esc(m.email) + '">Remove</button>';
    var ask = confirming === m.email
      ? '<div class="pa-msg err" role="alertdialog" aria-labelledby="ac-ask-t"><p id="ac-ask-t" style="margin:0">Take ' + esc(m.email) + ' off the list? ' +
          esc(m.company ? 'They will be ' + label(data.defaultRole) + ' on every portal, like other company accounts.' : 'They will no longer be able to sign in.') + '</p>' +
          '<div class="pa-acts"><button class="btn btn-secondary" type="button" id="ac-keep">Keep</button><button class="btn btn-danger" type="button" id="ac-remove-yes">Remove</button></div></div>'
      : '';
    return '<li class="ac-row' + (m.role === 'blocked' ? ' ac-blocked' : '') + '">' +
      '<div class="ac-who"><div class="ac-name">' + esc(m.name || m.email) + '</div>' + (m.name ? '<div class="ac-mail">' + esc(m.email) + '</div>' : '') +
      '<div class="ac-role"><span class="ac-chip ac-' + esc(m.role) + '">' + esc(m.role === 'books' ? roleWhere(m) : label(m.role)) + '</span>' + (unscoped(m.role) ? '' : ' <span>' + esc(where(m.portals)) + '</span>') + '</div>' +
      (m.role === 'blocked' ? '' : '<div class="ac-prodchips" aria-label="Products">' + productsOf(m).map(function (id) {
        return '<span class="ac-prodchip">' + esc(productName(id)) + '</span>';
      }).join('') + '</div>') +
      (unscoped(m.role) || allSections(m.sections) ? '' : '<div class="meta">Sections: ' + esc(sectionWords(m.sections)) + '</div>') +
      (booksWords(m) ? '<div class="meta">Books: ' + esc(booksWords(m)) + '</div>' : '') +
      '<div class="meta">' + esc(meta.join(' · ')) + '</div></div>' +
      '<div class="ac-acts">' + acts + '</div>' + ask + '</li>';
  }
  function form() {
    var m = editing || { email: '', name: '', role: 'editor', portals: ['*'], sections: ['*'], books: '', products: SCOPED.slice() };
    var isNew = !editing;
    var prods = m.products || productsOf(m);
    var roles = ORDER.map(function (r) {
      return '<label class="pa-check"><input type="radio" name="ac-role" value="' + r + '"' + (m.role === r ? ' checked' : '') + '>' +
        '<span><b>' + esc(label(r)) + '</b> — ' + esc(ROLE_TEXT[r]) + '</span></label>';
    }).join('');
    var all = every(m.portals);
    var boxes = (data.portals || []).map(function (p) {
      return '<label class="ac-portal"><input type="checkbox" name="ac-portal" value="' + esc(p.slug) + '"' + (!all && m.portals.indexOf(p.slug) !== -1 ? ' checked' : '') + '><span>' + esc(p.name) + '</span></label>';
    }).join('');
    var wide = m.role === 'admin' || m.role === 'blocked';
    return '<div class="panel" style="margin-top:14px" id="ac-form-panel"><div class="panel-head"><h3 id="ac-form-h" tabindex="-1">' + (isNew ? 'Give someone access' : 'Change ' + esc(m.email) + '’s access') + '</h3></div><div class="panel-body">' +
      '<div class="frow ac-frow"><div class="field"><label for="ac-email">Google account e-mail</label>' +
        '<input class="inp" id="ac-email" type="email" autocomplete="off" spellcheck="false" value="' + esc(m.email) + '"' + (isNew ? '' : ' readonly') + ' placeholder="name@timesinternet.in or name@gmail.com">' +
        '<p class="hint">They sign in with Google using exactly this address.</p></div>' +
      '<div class="field"><label for="ac-name">Name <span class="ac-opt">(optional)</span></label><input class="inp" id="ac-name" type="text" autocomplete="off" maxlength="120" value="' + esc(m.name || '') + '"></div></div>' +
      '<fieldset class="ac-set"><legend>Role</legend>' + roles + '</fieldset>' +
      '<p class="pa-msg" id="ac-portals-note"' + (m.role === 'admin' ? '' : ' hidden') + '>An admin opens every product and every section, on every portal, and is a Designer in Books.</p>' +
      productsBox(m, prods, wide) +
      '<fieldset class="ac-set" id="ac-portals"' + (wide || !scopedIn(prods) ? ' hidden' : '') + '><legend>Portals they work in</legend>' +
        '<p class="hint" style="margin:2px 0 6px">For Events, Speakers and Sponsors: the events they open, and the speaker and sponsor pages they can change.</p>' +
        '<label class="pa-check"><input type="checkbox" id="ac-all"' + (all ? ' checked' : '') + '><span><b>All portals</b>, including ones added later</span></label>' +
        /* the roster (some sixty portals) only once All portals is unticked */
        '<div class="ac-grid" id="ac-grid"' + (all ? ' hidden' : '') + '>' + boxes + '</div></fieldset>' +
      '<div id="ac-form-msg"></div>' +
      '<div class="pa-acts"><button class="btn btn-primary" type="button" id="ac-save">' + (isNew ? 'Give access' : 'Save changes') + '</button>' +
        (isNew ? '' : '<button class="btn btn-secondary" type="button" id="ac-cancel">Cancel</button>') + '</div>' +
      '</div></div>';
  }
  /* the products, one block each (the owner, 1 Dec 2026): Events with its sections, Speakers, Sponsors, Books with its
     role; a product not ticked is not on their dashboard, and the server refuses it */
  function productsBox(m, prods, wide) {
    var blocks = products().map(function (p) {
      var on = prods.indexOf(p.id) !== -1;
      var inner = p.id === 'events' ? sectionsBox(m) : p.id === 'books' ? booksBox(m) : '';
      return '<div class="ac-prod' + (on ? ' on' : '') + '" data-product="' + esc(p.id) + '">' +
        '<label class="ac-prod-h"><input type="checkbox" name="ac-product" value="' + esc(p.id) + '"' + (on ? ' checked' : '') + '>' +
          '<span><b>' + esc(p.label) + '</b><small>' + esc(p.about) + '</small></span></label>' +
        (inner ? '<div class="ac-prod-body" id="ac-prod-' + esc(p.id) + '"' + (on ? '' : ' hidden') + '>' + inner + '</div>' : '') +
        '</div>';
    }).join('');
    var only = prods.length === 1 && prods[0] === 'books';
    return '<fieldset class="ac-set" id="ac-products"' + (wide ? ' hidden' : '') + '><legend>Products they can open</legend>' +
      '<p class="hint" style="margin:2px 0 8px">Only the products ticked are on their dashboard; the others are hidden, and the server refuses them too.</p>' +
      '<div class="ac-prods">' + blocks + '</div>' +
      '<p class="pa-msg" id="ac-books-only-note"' + (only ? '' : ' hidden') + '>Books alone: they sign in straight to Books, and the role above does not apply.</p>' +
      '</fieldset>';
  }
  /* the parts of Events this person can open: all of them, a preset, or a choice */
  function sectionsBox(m) {
    var all = allSections(m.sections);
    var group = function (g, title) {
      return '<div class="ac-secgroup"><div class="ac-secgroup-h">' + esc(title) + '</div><div class="ac-grid">' +
        (data.sections || []).filter(function (x) { return x.group === g; }).map(function (x) {
          return '<label class="ac-portal"><input type="checkbox" name="ac-section" value="' + esc(x.id) + '"' + (all || m.sections.indexOf(x.id) !== -1 ? ' checked' : '') + '><span>' + esc(x.label) + '</span></label>';
        }).join('') + '</div></div>';
    };
    var presets = (data.presets || []).map(function (p) {
      return '<button class="btn btn-secondary btn-sm" type="button" data-preset="' + esc(p.id) + '">' + esc(p.label) + '</button>';
    }).join(' ');
    return '<div class="ac-sub" id="ac-sections"><div class="ac-sub-h">Sections they can open</div>' +
      '<label class="pa-check"><input type="checkbox" id="ac-sec-all"' + (all ? ' checked' : '') + '><span><b>All sections</b>, including ones added later</span></label>' +
      '<div id="ac-sec-pick"' + (all ? ' hidden' : '') + '>' +
        (presets ? '<p class="hint" style="margin:6px 0">Ready-made: ' + presets + '</p>' : '') +
        group('event', 'In each event') + group('main', 'Main pages') + group('ai', 'Assistant') +
        '<p class="hint">The sections not ticked are hidden from them, and the server refuses them too.</p></div></div>';
  }
  /* their role in Books (books.html): Designer or Content editor (Books not ticked is no access) */
  function booksBox(m) {
    var b = booksOf(m);
    var opts = BOOKS.filter(function (x) { return x.id; }).map(function (x) {
      return '<label class="ac-portal"><input type="radio" name="ac-books" value="' + esc(x.id) + '"' + (b === x.id ? ' checked' : '') + '><span>' + esc(x.label) + '</span></label>';
    }).join('');
    return '<div class="ac-sub" id="ac-books" role="radiogroup" aria-labelledby="ac-books-h" aria-describedby="ac-books-help"><div class="ac-sub-h" id="ac-books-h">Their role in Books</div>' +
      '<div class="ac-books-opts" id="ac-books-pick">' + opts + '</div>' +
      '<p class="hint" id="ac-books-help">' + esc(BOOKS_HELP) + '</p></div>';
  }
  function logBox() {
    var log = data.log || [];
    return '<div class="panel" style="margin-top:14px"><div class="panel-head"><h3>Changes to access</h3></div><div class="panel-body">' +
      (log.length ? '<ul class="pa-log">' + log.map(function (h) {
        return '<li>' + esc(logWords(h)) + '<div class="meta">' + esc(h.by) + ' · ' + esc(when(h.at)) + '</div></li>';
      }).join('') + '</ul>' : '<p class="pa-msg">No change has been made yet. Until the first one, the list is the first admin and the approvers named before.</p>') +
      '</div></div>';
  }

  function render(note) {
    var html = (note ? '<p class="pa-msg" role="status" id="ac-note">' + esc(note) + '</p>' : '') + yours();
    if (data.canManage) {
      var members = data.members || [];
      /* the list by product (the owner: "categorised"): everyone, or those who open one product */
      var shown = showing ? members.filter(function (m) { return productsOf(m).indexOf(showing) !== -1; }) : members;
      var filter = '<div class="ac-filter" role="group" aria-label="Show people by product">' +
        [{ id: '', label: 'Everyone', n: members.length }].concat(products().map(function (p) {
          return { id: p.id, label: p.label, n: members.filter(function (m) { return productsOf(m).indexOf(p.id) !== -1; }).length };
        })).map(function (f) {
          return '<button type="button" class="ac-fbtn" data-show="' + esc(f.id) + '" aria-pressed="' + (showing === f.id ? 'true' : 'false') + '">' + esc(f.label) + ' <span>' + f.n + '</span></button>';
        }).join('') + '</div>';
      html += form() +
        '<div class="panel" style="margin-top:14px"><div class="panel-head"><h3>People with access</h3><span class="sub">' + members.length + ' on the list</span></div><div class="panel-body">' +
          defaultBox() + '<div id="ac-default-msg"></div>' + filter +
          (shown.length ? '<ul class="ac-list">' + shown.map(memberRow).join('') + '</ul>'
            : '<p class="pa-msg">Nobody on the list opens ' + esc(productName(showing)) + '.' + (showing === 'books' ? '' : ' Company accounts not on the list open Events, Speakers and Sponsors.') + '</p>') +
        '</div></div>' +
        logBox();
    }
    body.innerHTML = html;
    wire();
  }

  function chosen() {
    var r = body.querySelector('input[name="ac-role"]:checked');
    var role = r ? r.value : '';
    var portals = el('ac-all') && el('ac-all').checked ? ['*'] : Array.prototype.map.call(body.querySelectorAll('input[name="ac-portal"]:checked'), function (b) { return b.value; });
    var sections = el('ac-sec-all') && el('ac-sec-all').checked ? ['*'] : Array.prototype.map.call(body.querySelectorAll('input[name="ac-section"]:checked'), function (b) { return b.value; });
    var prods = Array.prototype.map.call(body.querySelectorAll('input[name="ac-product"]:checked'), function (b) { return b.value; });
    var bk = body.querySelector('input[name="ac-books"]:checked');
    var base = { email: el('ac-email').value.trim().toLowerCase(), name: el('ac-name').value.trim() };
    if (role === 'admin' || role === 'blocked') {
      return Object.assign(base, { role: role, portals: ['*'], sections: ['*'], books: role === 'admin' ? 'designer' : '', products: role === 'admin' ? products().map(function (p) { return p.id; }) : [] });
    }
    var books = prods.indexOf('books') !== -1 ? booksOf({ books: bk ? bk.value : '' }) : '';
    /* Books alone: Books only (the server makes it so), with no portals or sections */
    if (prods.length === 1 && prods[0] === 'books') return Object.assign(base, { role: role, portals: [], sections: [], books: books, products: prods });
    return Object.assign(base, { role: role, portals: portals, sections: prods.indexOf('events') !== -1 ? sections : ['*'], books: books, products: prods });
  }
  /* what is saved, in words (for the line after Save) */
  function savedWords(m) {
    if (m.role === 'admin' || m.role === 'blocked') return roleWhere(m);
    var only = m.products.length === 1 && m.products[0] === 'books';
    if (only) return label('books') + ' · ' + booksLabel(m.books);
    return roleWhere(m) + '. Products: ' + productWords(m.products) + (m.books ? ' (Books: ' + booksLabel(m.books) + ')' : '') +
      (m.products.indexOf('events') !== -1 && !allSections(m.sections) ? '. Sections: ' + sectionWords(m.sections) : '');
  }
  function formMsg(text, isErr) { el('ac-form-msg').innerHTML = text ? '<p class="pa-msg' + (isErr ? ' err' : '') + '" role="' + (isErr ? 'alert' : 'status') + '">' + esc(text) + '</p>' : ''; }

  function wire() {
    if (!data.canManage) return;
    /* what shows follows the role and the products ticked: an admin's or a blocked person's products are not asked;
       the portals only with Events, Speakers or Sponsors; the sections inside Events, the Books role inside Books */
    var follow = function () {
      var r = body.querySelector('input[name="ac-role"]:checked');
      var role = r ? r.value : '';
      var wide = role === 'admin' || role === 'blocked';
      var prods = Array.prototype.map.call(body.querySelectorAll('input[name="ac-product"]:checked'), function (b) { return b.value; });
      el('ac-portals-note').hidden = role !== 'admin';
      el('ac-products').hidden = wide;
      el('ac-portals').hidden = wide || !scopedIn(prods);
      el('ac-books-only-note').hidden = !(prods.length === 1 && prods[0] === 'books');
      Array.prototype.forEach.call(body.querySelectorAll('.ac-prod'), function (blk) {
        var on = prods.indexOf(blk.getAttribute('data-product')) !== -1;
        blk.classList.toggle('on', on);
        var inner = blk.querySelector('.ac-prod-body');
        if (inner) inner.hidden = !on;
      });
    };
    Array.prototype.forEach.call(body.querySelectorAll('input[name="ac-role"], input[name="ac-product"]'), function (b) { b.onchange = follow; });
    el('ac-all').onchange = function () { el('ac-grid').hidden = el('ac-all').checked; };
    el('ac-sec-all').onchange = function () {
      el('ac-sec-pick').hidden = el('ac-sec-all').checked;
      if (el('ac-sec-all').checked) Array.prototype.forEach.call(body.querySelectorAll('input[name="ac-section"]'), function (b) { b.checked = true; });
    };
    Array.prototype.forEach.call(body.querySelectorAll('[data-preset]'), function (b) {
      b.onclick = function () {
        var p = (data.presets || []).filter(function (x) { return x.id === b.getAttribute('data-preset'); })[0];
        if (!p) return;
        Array.prototype.forEach.call(body.querySelectorAll('input[name="ac-section"]'), function (box) { box.checked = p.sections.indexOf(box.value) !== -1; });
      };
    });
    el('ac-save').onclick = function () {
      var m = chosen();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) { formMsg('Type the full e-mail address of their Google account.', true); el('ac-email').focus(); return; }
      if (!m.role) { formMsg('Choose a role.', true); return; }
      var wide = m.role === 'admin' || m.role === 'blocked';
      if (!wide && !m.products.length) { formMsg('Choose at least one product for them: Events, Speakers, Sponsors or Books.', true); return; }
      if (!wide && m.products.indexOf('books') !== -1 && !m.books) { formMsg('Choose Designer or Content editor for their Books role.', true); return; }
      if (!wide && scopedIn(m.products) && !m.portals.length) { formMsg('Choose the portals they work in, or All portals.', true); return; }
      if (!wide && m.products.indexOf('events') !== -1 && !m.sections.length) { formMsg('Choose the sections they can open in Events, or All sections.', true); return; }
      busy(true); formMsg('Saving…');
      C.saveAccessMember(m).then(function (d) {
        var isNew = !editing;
        editing = null;
        take(d, (isNew ? 'Gave ' + m.email + ' access: ' : m.email + ' is now ') + savedWords(m) + '.');
      }, function (err) { busy(false); formMsg(C.errText(err), true); });
    };
    if (el('ac-cancel')) el('ac-cancel').onclick = function () { editing = null; render(); };
    Array.prototype.forEach.call(body.querySelectorAll('[data-show]'), function (b) {
      b.onclick = function () {
        showing = b.getAttribute('data-show') || '';
        render();
        var again = body.querySelector('[data-show="' + showing + '"]');
        if (again) again.focus();
      };
    });
    el('ac-default').onchange = function () {
      var role = el('ac-default').value;
      busy(true);
      el('ac-default-msg').innerHTML = '<p class="pa-msg">Saving…</p>';
      C.saveAccessDefault(role).then(function (d) { take(d, 'Company accounts not on the list are now ' + label(role) + 's on every portal.'); },
        function (err) { busy(false); el('ac-default-msg').innerHTML = '<p class="pa-msg err" role="alert">' + esc(C.errText(err)) + '</p>'; });
    };
    Array.prototype.forEach.call(body.querySelectorAll('[data-edit]'), function (b) {
      b.onclick = function () {
        var m = (data.members || []).filter(function (x) { return x.email === b.getAttribute('data-edit'); })[0];
        if (!m) return;
        /* Books only keeps no portals or sections: the form starts from all of them, should another product be ticked;
           it is Books ticked alone here, with the role an Editor's should Events, Speakers or Sponsors be added */
        var only = m.role === 'books';
        editing = { email: m.email, name: m.name, role: only ? 'editor' : m.role, portals: only ? ['*'] : m.portals.slice(), sections: only ? ['*'] : (m.sections || ['*']).slice(),
          books: booksOf(m), products: productsOf(m) };
        confirming = '';
        render();
        el('ac-form-panel').scrollIntoView({ block: 'start', behavior: 'smooth' });
        el('ac-form-h').focus({ preventScroll: true });
      };
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-remove]'), function (b) {
      b.onclick = function () { confirming = b.getAttribute('data-remove'); render(); el('ac-keep').focus(); };
    });
    if (el('ac-keep')) {
      el('ac-keep').onclick = function () { var who = confirming; confirming = ''; render(); var again = body.querySelector('[data-remove="' + who + '"]'); if (again) again.focus(); };
      el('ac-remove-yes').onclick = function () {
        var who = confirming;
        busy(true);
        C.removeAccessMember(who).then(function (d) { confirming = ''; take(d, 'Took ' + who + ' off the list.'); }, function (err) {
          busy(false);
          var ask = el('ac-ask-t');
          if (ask) ask.textContent = C.errText(err);
        });
      };
    }
  }

  function take(d, note) {
    data = d;
    render(note);
    var n = el('ac-note');
    if (n) { n.setAttribute('tabindex', '-1'); n.focus(); }
  }
  function load() {
    return C.fetchAccess().then(function (d) { data = d; render(); }, function (err) { C.renderLoadError(body, err, { onRetry: function () { load(); } }); });
  }
  load();
})();
