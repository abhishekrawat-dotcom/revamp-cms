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
   The server decides all of it (functions/lib/access-control.js, api-access.js); this page only shows and asks.
   Data: GET /api/access, POST /api/access/member|remove|default (RevampCore.fetchAccess …). ES5. */
(function () {
  'use strict';
  var C = window.RevampCore;
  var body = document.getElementById('ac-body');
  if (!body || !C) return;
  var data = null, editing = null, confirming = '';

  var ROLE_TEXT = {
    admin: 'Everything, on every portal, and managing who has access.',
    approver: 'Approves publishing, deletes events and takes sites offline — and all an Editor does.',
    editor: 'Creates and edits events, sites and promotions, and sends them for approval.',
    viewer: 'Sees everything in their portals and changes nothing.',
    books: 'Opens Books, the coffee table book editor, and nothing else — no events, speakers, sponsors or promotions.',
    blocked: 'Cannot sign in at all — a company account included.'
  };
  var ORDER = ['admin', 'approver', 'editor', 'viewer', 'books', 'blocked'];
  /* Books only: why "No access" cannot be its Books role, and what Save says when none is chosen */
  var BOOKS_ONLY_WHY = 'Someone with Books only needs a role in Books: choose Designer or Content editor.';
  var BOOKS_ONLY_NEEDS = 'Choose Designer or Content editor for someone with Books only.';
  /* roles that keep no portals and no sections */
  function unscoped(role) { return role === 'admin' || role === 'blocked' || role === 'books'; }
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
    return x.role === 'admin' ? BOOKS_ADMIN : booksLabel(booksOf(x));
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
      (unscoped(m.role) || allSections(m.sections) ? '' : '<div class="meta">Sections: ' + esc(sectionWords(m.sections)) + '</div>') +
      (booksWords(m) ? '<div class="meta">Books: ' + esc(booksWords(m)) + '</div>' : '') +
      '<div class="meta">' + esc(meta.join(' · ')) + '</div></div>' +
      '<div class="ac-acts">' + acts + '</div>' + ask + '</li>';
  }
  function form() {
    var m = editing || { email: '', name: '', role: 'editor', portals: ['*'], sections: ['*'], books: '' };
    var isNew = !editing;
    var roles = ORDER.map(function (r) {
      return '<label class="pa-check"><input type="radio" name="ac-role" value="' + r + '"' + (m.role === r ? ' checked' : '') + '>' +
        '<span><b>' + esc(label(r)) + '</b> — ' + esc(ROLE_TEXT[r]) + '</span></label>';
    }).join('');
    var all = every(m.portals);
    var boxes = (data.portals || []).map(function (p) {
      return '<label class="ac-portal"><input type="checkbox" name="ac-portal" value="' + esc(p.slug) + '"' + (!all && m.portals.indexOf(p.slug) !== -1 ? ' checked' : '') + '><span>' + esc(p.name) + '</span></label>';
    }).join('');
    return '<div class="panel" style="margin-top:14px" id="ac-form-panel"><div class="panel-head"><h3 id="ac-form-h" tabindex="-1">' + (isNew ? 'Give someone access' : 'Change ' + esc(m.email) + '’s access') + '</h3></div><div class="panel-body">' +
      '<div class="frow ac-frow"><div class="field"><label for="ac-email">Google account e-mail</label>' +
        '<input class="inp" id="ac-email" type="email" autocomplete="off" spellcheck="false" value="' + esc(m.email) + '"' + (isNew ? '' : ' readonly') + ' placeholder="name@timesinternet.in or name@gmail.com">' +
        '<p class="hint">They sign in with Google using exactly this address.</p></div>' +
      '<div class="field"><label for="ac-name">Name <span class="ac-opt">(optional)</span></label><input class="inp" id="ac-name" type="text" autocomplete="off" maxlength="120" value="' + esc(m.name || '') + '"></div></div>' +
      '<fieldset class="ac-set"><legend>Role</legend>' + roles + '</fieldset>' +
      '<fieldset class="ac-set" id="ac-portals"' + (unscoped(m.role) ? ' hidden' : '') + '><legend>Portals they work in</legend>' +
        '<label class="pa-check"><input type="checkbox" id="ac-all"' + (all ? ' checked' : '') + '><span><b>All portals</b>, including ones added later</span></label>' +
        /* the roster (some sixty portals) only once All portals is unticked */
        '<div class="ac-grid" id="ac-grid"' + (all ? ' hidden' : '') + '>' + boxes + '</div></fieldset>' +
      '<p class="pa-msg" id="ac-portals-note"' + (m.role === 'admin' ? '' : ' hidden') + '>An admin works on every portal and opens every section.</p>' +
      '<p class="pa-msg" id="ac-books-only-note"' + (m.role === 'books' ? '' : ' hidden') + '>Books only: no portals or sections — they sign in straight to Books.</p>' +
      sectionsBox(m) + booksBox(m) +
      '<div id="ac-form-msg"></div>' +
      '<div class="pa-acts"><button class="btn btn-primary" type="button" id="ac-save">' + (isNew ? 'Give access' : 'Save changes') + '</button>' +
        (isNew ? '' : '<button class="btn btn-secondary" type="button" id="ac-cancel">Cancel</button>') + '</div>' +
      '</div></div>';
  }
  /* the parts of the app this person can open: all of them, a preset, or a choice */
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
    return '<fieldset class="ac-set" id="ac-sections"' + (unscoped(m.role) ? ' hidden' : '') + '><legend>Sections they can open</legend>' +
      '<label class="pa-check"><input type="checkbox" id="ac-sec-all"' + (all ? ' checked' : '') + '><span><b>All sections</b>, including ones added later</span></label>' +
      '<div id="ac-sec-pick"' + (all ? ' hidden' : '') + '>' +
        (presets ? '<p class="hint" style="margin:6px 0">Ready-made: ' + presets + '</p>' : '') +
        group('event', 'In each event') + group('main', 'Main pages') + group('ai', 'Assistant') +
        '<p class="hint">The sections not ticked are hidden from them, and the server refuses them too.</p></div></fieldset>';
  }
  /* their role in Books (books.html): No access (the default), Designer or Content editor; an admin is always a
     Designer, and a blocked person has none, so it is not asked */
  function booksBox(m) {
    var b = booksOf(m), only = m.role === 'books';
    /* Books only: "No access" is not offered (disabled, never checked), and one line says why */
    var opts = BOOKS.map(function (x) {
      var off = only && x.id === '';
      return '<label class="ac-portal"><input type="radio" name="ac-books" value="' + esc(x.id) + '"' + (b === x.id && !off ? ' checked' : '') + (off ? ' disabled' : '') + '><span>' + esc(x.label) + '</span></label>';
    }).join('');
    return '<fieldset class="ac-set" id="ac-books" aria-describedby="ac-books-help"' + (m.role === 'blocked' ? ' hidden' : '') + '><legend>Their role in Books, the coffee table book editor</legend>' +
      '<p class="ac-books-admin" id="ac-books-admin"' + (m.role === 'admin' ? '' : ' hidden') + '>' + esc(BOOKS_ADMIN) + '</p>' +
      '<div class="ac-books-opts" id="ac-books-pick"' + (m.role === 'admin' ? ' hidden' : '') + '>' + opts + '</div>' +
      '<p class="hint ac-books-why" id="ac-books-why"' + (only ? '' : ' hidden') + '>' + esc(BOOKS_ONLY_WHY) + '</p>' +
      '<p class="hint" id="ac-books-help">' + esc(BOOKS_HELP) + '</p></fieldset>';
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
      html += form() +
        '<div class="panel" style="margin-top:14px"><div class="panel-head"><h3>People with access</h3><span class="sub">' + members.length + ' on the list</span></div><div class="panel-body">' +
          defaultBox() + '<div id="ac-default-msg"></div>' +
          '<ul class="ac-list">' + members.map(memberRow).join('') + '</ul></div></div>' +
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
    var bk = body.querySelector('input[name="ac-books"]:checked');
    /* Books only: no portals and no sections; its Books role as chosen ('' when none is: Save says so) */
    if (role === 'books') return { email: el('ac-email').value.trim().toLowerCase(), name: el('ac-name').value.trim(), role: role,
      portals: [], sections: [], books: booksOf({ books: bk ? bk.value : '' }) };
    return { email: el('ac-email').value.trim().toLowerCase(), name: el('ac-name').value.trim(), role: role,
      portals: role === 'admin' || role === 'blocked' ? ['*'] : portals, sections: role === 'admin' || role === 'blocked' ? ['*'] : sections,
      books: role === 'admin' ? 'designer' : role === 'blocked' ? '' : booksOf({ books: bk ? bk.value : '' }) };
  }
  function formMsg(text, isErr) { el('ac-form-msg').innerHTML = text ? '<p class="pa-msg' + (isErr ? ' err' : '') + '" role="' + (isErr ? 'alert' : 'status') + '">' + esc(text) + '</p>' : ''; }

  function wire() {
    if (!data.canManage) return;
    Array.prototype.forEach.call(body.querySelectorAll('input[name="ac-role"]'), function (r) {
      r.onchange = function () {
        var only = r.value === 'books';
        el('ac-portals').hidden = unscoped(r.value);
        el('ac-portals-note').hidden = r.value !== 'admin';
        el('ac-books-only-note').hidden = !only;
        el('ac-sections').hidden = unscoped(r.value);
        el('ac-books').hidden = r.value === 'blocked';
        el('ac-books-pick').hidden = r.value === 'admin';
        el('ac-books-admin').hidden = r.value !== 'admin';
        /* Books only: "No access" is no choice for them (unticked and disabled), and the line says why */
        el('ac-books-why').hidden = !only;
        Array.prototype.forEach.call(body.querySelectorAll('input[name="ac-books"]'), function (b) {
          if (b.value !== '') return;
          b.disabled = only;
          if (only) b.checked = false;
        });
      };
    });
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
      if (m.role === 'books' && !m.books) { formMsg(BOOKS_ONLY_NEEDS, true); return; }
      if (m.role !== 'books' && !m.portals.length) { formMsg('Choose the portals they work in, or All portals.', true); return; }
      if (m.role !== 'books' && !m.sections.length) { formMsg('Choose the sections they can open, or All sections.', true); return; }
      busy(true); formMsg('Saving…');
      C.saveAccessMember(m).then(function (d) {
        var isNew = !editing;
        editing = null;
        take(d, (isNew ? 'Gave ' + m.email + ' access: ' : m.email + ' is now ') + roleWhere(m) +
          (unscoped(m.role) || allSections(m.sections) ? '' : ', with ' + sectionWords(m.sections)) + '.' +
          (unscoped(m.role) ? '' : ' Books: ' + booksWords(m) + '.'));
      }, function (err) { busy(false); formMsg(C.errText(err), true); });
    };
    if (el('ac-cancel')) el('ac-cancel').onclick = function () { editing = null; render(); };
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
        /* Books only keeps no portals or sections: the form starts from all of them, should another role be chosen */
        var only = m.role === 'books';
        editing = { email: m.email, name: m.name, role: m.role, portals: only ? ['*'] : m.portals.slice(), sections: only ? ['*'] : (m.sections || ['*']).slice(), books: booksOf(m) };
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
