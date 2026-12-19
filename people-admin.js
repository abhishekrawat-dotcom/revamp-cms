/* Speakers and Sponsors across ET (people.html; the owner, 11 Nov 2026: "a global speaker section can be added in the
   backend to manage that page … Same for the sponsor"). One page for each speaker and each sponsor of every ET
   portal (functions/lib/people.js); here the team finds one by name and adds to it what ET's records do not say.
   What is saved is on the page at once (the owner's choice), and every change can be undone.

     the list   search by name; All, Changed by the team, Hidden, and Same name (two pages that may be one person)
     one page   (#<slug>) the picture, name, designation, company, LinkedIn and X (a sponsor: logo, name, website)
                over what ET's records say; About; sections of the team's own; links; which events are shown;
                Hide this page; the records it is made of (some can become another person: Split); other pages of
                the same name (Join); the changes made, and Undo.
                "Copy a link for the speaker to fill in": a private 7-day link they send their own details through;
                what they send shows first on this page ("Sent by the speaker"), to accept or dismiss.
   Only an editor who works in one of the person's portals (an admin: anyone) changes a page; the others read it.
   Data: RevampCore.listPeople / fetchPerson / savePerson / mergePeople / splitPerson / undoPerson. ES5. */
(function () {
  'use strict';
  var C = window.RevampCore;
  var root = document.getElementById('pp-root');
  var qs = new URLSearchParams(location.search);
  var KIND = qs.get('kind') === 'sponsors' ? 'sponsors' : 'speakers';
  var SP = KIND === 'speakers';
  var WORDS = SP ? { one: 'speaker', many: 'speakers', One: 'Speaker', Many: 'Speakers', pic: 'photo' } : { one: 'sponsor', many: 'sponsors', One: 'Sponsor', Many: 'Sponsors', pic: 'logo' };
  /* typed: what the search box holds now (kept when the list is drawn again mid-typing); q: what was searched */
  var state = { q: '', typed: '', filter: 'all', list: null, view: null, draft: null, busy: false, asking: null, err: '', note: '' };
  /* listSeq / oneSeq: the latest list and the latest page asked for; an older answer is not drawn */
  var listSeq = 0, oneSeq = 0, searchTimer = null;

  document.title = WORDS.Many + ' — EventSphere';
  document.getElementById('pp-title').textContent = WORDS.Many;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function initials(n) { return String(n || '').split(/\s+/).filter(Boolean).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase(); }
  function pic(src, name, logo) {
    var ok = /^(https:\/\/|data:image\/)/.test(String(src || ''));
    return '<span class="pp-av' + (logo ? ' logo' : '') + '" aria-hidden="true">' + (ok ? '<img src="' + esc(src) + '" alt="">' : esc(initials(name))) + '</span>';
  }
  function comma(n) { return C.comma ? C.comma(n) : String(n); }
  function when(iso) { try { return C.fmtDate(iso, { time: true }); } catch (e) { return String(iso || ''); } }
  function errText(e) { return C.errText ? C.errText(e) : String(e && e.message || e); }
  function clone(v) { return JSON.parse(JSON.stringify(v == null ? null : v)); }
  function slugNow() { return decodeURIComponent(String(location.hash || '').replace(/^#/, '')); }
  /* the same content, whatever order its fields are in, and an empty field the same as a missing one */
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter(function (k) { return v[k] !== '' && v[k] != null; }).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v == null ? '' : v);
  }
  function dirty() { return !!(state.view && state.draft && canon(state.draft) !== canon(state.view.page)); }
  function publicHref(path) { return (C.publicBase ? C.publicBase() : location.origin) + path; }

  /* ---------- the list ----------
     Everyone, a page at a time, most events first (or the newest, or by name); found by name, and narrowed by company,
     designation, portal, what the page lacks, an award jury, sessions. What is chosen is kept in the address, so Back
     and a link bring the same list. */
  var FILTERS = [['all', 'All'], ['edited', 'Changed by the team'], ['hidden', 'Hidden'], ['same-name', 'Same name']];
  var SORTS = [['events', 'Most events first'], ['recent', 'Most recent first'], ['name', 'Name, A to Z'], ['complete-asc', 'Least complete first'], ['complete-desc', 'Most complete first']];
  var COMPLETES = [['', 'Any completeness'], ['100', '100% complete'], ['80', '80% or more'], ['60', '60% or more'], ['lt50', 'Below 50%']];
  /* the fields a profile is made of (functions/lib/people.js FIELDS): each may be asked for, or asked to be missing */
  var FIELDS = SP ? [['photo', 'Photo'], ['designation', 'Designation'], ['company', 'Company'], ['bio', 'Bio'], ['linkedin', 'LinkedIn']]
    : [['logo', 'Logo'], ['website', 'Website'], ['about', 'About']];
  function fieldOk(f) { return FIELDS.some(function (x) { return x[0] === f; }); }
  (function readListState() {
    state.list = null;
    state.filter = 'all'; state.sort = 'events'; state.page = 1; state.company = ''; state.designation = ''; state.portal = ''; state.has = []; state.lacks = []; state.complete = ''; state.jury = false; state.sessions = false;
    var u = new URLSearchParams(location.search);
    if (u.get('q')) { state.q = u.get('q'); state.typed = state.q; }
    if (FILTERS.some(function (f) { return f[0] === u.get('filter'); })) state.filter = u.get('filter');
    if (SORTS.some(function (f) { return f[0] === u.get('sort'); })) state.sort = u.get('sort');
    state.has = String(u.get('has') || '').split(',').filter(fieldOk);
    state.lacks = String(u.get('lacks') || '').split(',').filter(fieldOk);
    if (COMPLETES.some(function (f) { return f[0] && f[0] === u.get('complete'); })) state.complete = u.get('complete');
    /* an address from before: profile=complete | no-<field> */
    var old = String(u.get('profile') || '');
    if (old === 'complete') state.complete = '100'; else if (/^no-/.test(old) && fieldOk(old.slice(3)) && state.lacks.indexOf(old.slice(3)) === -1) state.lacks.push(old.slice(3));
    state.page = Math.max(1, parseInt(u.get('page'), 10) || 1);
    state.company = u.get('company') || ''; state.designation = u.get('designation') || ''; state.portal = u.get('portal') || '';
    state.jury = u.get('jury') === '1'; state.sessions = u.get('sessions') === '1';
  })();
  function writeListState() {
    var u = new URLSearchParams();
    u.set('kind', KIND);
    if (state.q) u.set('q', state.q);
    if (state.filter !== 'all') u.set('filter', state.filter);
    if (state.sort !== 'events') u.set('sort', state.sort);
    if (state.page > 1) u.set('page', String(state.page));
    ['company', 'designation', 'portal'].forEach(function (k) { if (state[k]) u.set(k, state[k]); });
    if (state.has.length) u.set('has', state.has.join(','));
    if (state.lacks.length) u.set('lacks', state.lacks.join(','));
    if (state.complete) u.set('complete', state.complete);
    if (state.jury) u.set('jury', '1');
    if (state.sessions) u.set('sessions', '1');
    try { history.replaceState(null, '', location.pathname + '?' + u.toString() + location.hash); } catch (e) { /* an old browser: the list still works */ }
  }
  function narrowed() { return !!(state.q || state.company || state.designation || state.portal || state.has.length || state.lacks.length || state.complete || state.jury || state.sessions || state.filter !== 'all'); }
  /* how complete a page is, as a short bar and its percentage */
  function meter(pct, big) {
    pct = Math.max(0, Math.min(100, +pct || 0));
    var tone = pct === 100 ? 'full' : pct >= 60 ? 'mid' : 'low';
    return '<span class="pp-pct ' + tone + (big ? ' big' : '') + '"><span class="bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' + pct + '%</span>';
  }
  function fieldsPanel() {
    var set = state.has.length + state.lacks.length;
    return '<details class="pp-fields"' + (set ? ' open' : '') + '><summary>Profile fields' + (set ? ' (' + set + ')' : '') + '</summary><div class="pp-fgrid">' +
      FIELDS.map(function (f) {
        var v = state.has.indexOf(f[0]) !== -1 ? 'with' : state.lacks.indexOf(f[0]) !== -1 ? 'without' : '';
        return '<label class="pp-fld"><span>' + f[1] + '</span><select class="inp" data-field="' + f[0] + '" aria-label="' + f[1] + '">' +
          '<option value=""' + (!v ? ' selected' : '') + '>Any</option><option value="with"' + (v === 'with' ? ' selected' : '') + '>With ' + (f[0] === 'linkedin' ? 'LinkedIn' : f[1] === 'About' ? 'About' : f[1].toLowerCase()) + '</option>' +
          '<option value="without"' + (v === 'without' ? ' selected' : '') + '>Without ' + (f[0] === 'linkedin' ? 'LinkedIn' : f[1] === 'About' ? 'About' : f[1].toLowerCase()) + '</option></select></label>';
      }).join('') + '</div></details>';
  }
  /* the products this person opens (Settings › Access products; RevampAuth.productOk is true until the server has said) */
  function productOk(id) { var A = window.RevampAuth; return !A || typeof A.productOk !== 'function' || A.productOk(id); }
  function tabs() {
    /* only the kinds this person was given; with one, no tabs at all */
    if (!productOk('speakers') || !productOk('sponsors')) return '';
    return '<nav class="pp-tabs" aria-label="Speakers or sponsors">' +
      '<a href="/people.html?kind=speakers"' + (SP ? ' aria-current="page"' : '') + '>Speakers</a>' +
      '<a href="/people.html?kind=sponsors"' + (!SP ? ' aria-current="page"' : '') + '>Sponsors</a></nav>';
  }
  /* Books beside the top bar's links, for someone who has it (the back link to the events shows only with Events:
     auth.js hides it otherwise) */
  if (window.RevampAuth && typeof window.RevampAuth.access === 'function') {
    window.RevampAuth.access().then(function (a) {
      var y = a && a.you, slot = document.getElementById('pp-products');
      if (!y || !slot) return;
      var books = y.role === 'admin' || (Array.isArray(y.products) ? y.products.indexOf('books') !== -1 : y.books === 'designer' || y.books === 'content');
      if (books) slot.innerHTML = '<a class="btn btn-secondary btn-sm" href="/books.html">Books</a>';
    }, function () { /* no Books link: the page still works */ });
  }
  function select(id, label, list, value) {
    return '<label class="pp-sel"><span class="sr">' + esc(label) + '</span><select class="inp" id="' + id + '" aria-label="' + esc(label) + '">' +
      list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function pager(L) {
    if (!L || L.pages <= 1) return '';
    function b(label, page, aria, off) { return '<button type="button" class="btn btn-secondary btn-sm" data-page="' + page + '"' + (off ? ' disabled' : '') + ' aria-label="' + esc(aria) + '">' + label + '</button>'; }
    return '<nav class="pp-pager" aria-label="Pages">' + b('« First', 1, 'First page', L.page <= 1) + b('‹ Previous', L.page - 1, 'Previous page', L.page <= 1) +
      '<span class="pp-pg">Page <b>' + comma(L.page) + '</b> of ' + comma(L.pages) + '</span>' +
      b('Next ›', L.page + 1, 'Next page', L.page >= L.pages) + b('Last »', L.pages, 'Last page', L.page >= L.pages) + '</nav>';
  }
  var EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var MISSING_WORDS = { photo: 'photo', designation: 'designation', company: 'company', bio: 'bio', linkedin: 'LinkedIn', logo: 'logo', website: 'website', about: 'About' };
  /* the people whose own details wait to be checked (sent through a link made here): one line over the list */
  var waitingCount = null;
  function waitingNote() {
    var w = state.waiting || [];
    if (!w.length) return '';
    return '<p class="pp-note" role="status"><b>' + w.length + ' ' + (w.length === 1 ? WORDS.one + ' has' : WORDS.many + ' have') + ' sent their own details.</b> Check them: ' +
      w.slice(0, 5).map(function (x) { return '<a href="#' + encodeURIComponent(x.slug) + '">' + esc(x.name) + '</a>'; }).join(', ') + (w.length > 5 ? ' and ' + (w.length - 5) + ' more' : '') + '.</p>';
  }
  function loadWaiting() {
    if (waitingCount !== null || typeof C.peopleWaiting !== 'function') return;
    waitingCount = 0;
    C.peopleWaiting(KIND).then(function (d) {
      state.waiting = (d && d.waiting) || [];
      waitingCount = state.waiting.length;
      if (!slugNow() && state.list) renderList();
    }, function () { state.waiting = []; });
  }
  function renderList() {
    var L = state.list;
    var html = '<div class="vhead"><div class="crumb">Every ETB2B portal</div><h2 id="pp-h" tabindex="-1">' + WORDS.Many + '</h2>' +
      '<div class="sub">' + (SP
        ? 'One page for each speaker, whichever portals they spoke on: the ETB2B events they spoke at and their sessions, and what the team adds. Event sites open it from a speaker’s card.'
        : 'One page for each sponsor: the ETB2B events they partnered, at which tier, and what the team adds. Event sites open it from a sponsor’s logo.') + '</div></div>' + waitingNote() + tabs() +
      '<div class="pp-bar"><label class="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>' +
      '<input id="pp-q" type="search" autocomplete="off" placeholder="Search ' + WORDS.many + ' by name" aria-label="Search ' + WORDS.many + ' by name" value="' + esc(state.typed) + '"></label>' +
      select('pp-sort', 'Order', SORTS, state.sort) + '</div>' +
      '<div class="pp-bar pp-more-f">' +
      (SP ? '<input class="inp pp-f" id="pp-company" type="search" autocomplete="off" placeholder="Company" aria-label="Company" value="' + esc(state.company) + '">' +
        '<input class="inp pp-f" id="pp-designation" type="search" autocomplete="off" placeholder="Designation, e.g. CISO" aria-label="Designation" value="' + esc(state.designation) + '">' : '') +
      select('pp-portal', 'Portal', [['', 'Every portal']].concat(((L && L.portals) || []).map(function (p) { return [p.slug, p.name + ' (' + comma(p.count) + ')']; })).concat(state.portal && !(L && (L.portals || []).some(function (p) { return p.slug === state.portal; })) ? [[state.portal, state.portal]] : []), state.portal) +
      select('pp-complete', 'Completeness', COMPLETES, state.complete) +
      (SP ? '<label class="pp-chk"><input type="checkbox" id="pp-jury"' + (state.jury ? ' checked' : '') + '><span>Award jury</span></label>' +
        '<label class="pp-chk"><input type="checkbox" id="pp-sessions"' + (state.sessions ? ' checked' : '') + '><span>Has sessions</span></label>' : '') +
      (narrowed() ? '<button type="button" class="btn btn-ghost btn-sm" id="pp-clear">Clear filters</button>' : '') + '</div>' + fieldsPanel() +
      '<div class="pp-filters" role="group" aria-label="Show">' + FILTERS.map(function (f) {
        return '<button type="button" data-filter="' + f[0] + '" aria-pressed="' + (state.filter === f[0]) + '">' + f[1] + '</button>';
      }).join('') + '</div>';
    if (state.err) html += '<p class="pa-msg err" role="alert">' + esc(state.err) + '</p>';
    if (!L) html += '<p class="pa-msg">Reading the ' + WORDS.many + '…</p>';
    else if (!L.ready) html += '<p class="pa-msg">The ' + WORDS.many + '’ pages are being prepared. Please look again in a few minutes.</p>';
    else {
      var from = L.total ? (L.page - 1) * L.per + 1 : 0, to = Math.min(L.total, L.page * L.per);
      html += '<p class="pp-count" aria-live="polite">' + (L.total
        ? 'Showing <b>' + comma(from) + '–' + comma(to) + '</b> of <b>' + comma(L.total) + '</b> ' + (L.total === 1 ? WORDS.one : WORDS.many) + (narrowed() ? ' that fit' : ' across every ETB2B portal, each once') + '.'
        : 'No ' + WORDS.many + ' fit these filters.') + '</p>';
      if (L.items.length) {
        html += '<ul class="pp-list">' + L.items.map(function (it) {
          var line = [SP ? [it.designation, it.company].filter(Boolean).join(', ') : '', (it.portals || []).slice(0, 3).join(', ') + ((it.portals || []).length > 3 ? '…' : '')].filter(Boolean).join(' · ');
          var facts = [it.editions ? it.editions + (it.editions === 1 ? ' event' : ' events') : '', it.sessions ? it.sessions + (it.sessions === 1 ? ' session' : ' sessions') : '',
            it.juries ? it.juries + (it.juries === 1 ? ' award jury' : ' award juries') : '', it.year ? 'last ' + it.year : ''].filter(Boolean).join(' · ');
          var miss = (it.missing || []).map(function (m) { return MISSING_WORDS[m] || m; });
          var preview = it.hidden
            ? '<span class="pp-prev off" title="Hidden: this page has no public view">' + EYE + '<span class="sr">' + esc(it.name) + '\u2019s page is hidden</span></span>'
            : '<a class="pp-prev" href="' + esc(publicHref('/' + KIND + '/' + encodeURIComponent(it.slug))) + '" target="_blank" rel="noopener" title="Preview the page">' + EYE +
              '<span class="sr">Preview ' + esc(it.name) + '\u2019s page (opens in a new tab)</span></a>';
          return '<li class="pp-li"><a class="pp-row" href="#' + encodeURIComponent(it.slug) + '">' + pic(it.photo, it.name, !SP) +
            '<span class="pp-txt"><b>' + esc(it.name) + '</b><span>' + esc(line) + '</span><span class="pp-facts">' + esc(facts) +
            (miss.length ? ' <i class="pp-miss">No ' + esc(miss.join(', ')) + '</i>' : '') + '</span></span>' +
            meter(it.complete) +
            '<span class="pp-ev" aria-hidden="true"><b>' + comma(it.editions || 0) + '</b>events</span>' +
            (it.hidden ? '<span class="pp-tag warn">Hidden</span>' : '') + (it.edited ? '<span class="pp-tag">Changed</span>' : '') + '</a>' + preview + '</li>';
        }).join('') + '</ul>' + pager(L);
      }
    }
    root.innerHTML = html;
    wireList();
  }
  function wireList() {
    function again(resetPage) { if (resetPage) state.page = 1; writeListState(); loadList(); }
    var q = document.getElementById('pp-q');
    q.addEventListener('input', function () {
      state.typed = q.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.q = state.typed.trim(); state.page = 1; writeListState(); loadList(true); }, 260);
    });
    ['company', 'designation'].forEach(function (k) {
      var n = document.getElementById('pp-' + k);
      if (!n) return;
      n.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { state[k] = n.value.trim(); state.page = 1; writeListState(); loadList(false, 'pp-' + k); }, 320);
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-field]'), function (n) {
      n.addEventListener('change', function () {
        var f = n.getAttribute('data-field');
        state.has = state.has.filter(function (x) { return x !== f; });
        state.lacks = state.lacks.filter(function (x) { return x !== f; });
        if (n.value === 'with') state.has.push(f);
        if (n.value === 'without') state.lacks.push(f);
        again(true);
      });
    });
    [['pp-sort', 'sort'], ['pp-portal', 'portal'], ['pp-complete', 'complete']].forEach(function (x) {
      var n = document.getElementById(x[0]);
      n.addEventListener('change', function () { state[x[1]] = n.value; again(true); });
    });
    ['jury', 'sessions'].forEach(function (k) {
      var n = document.getElementById('pp-' + k);
      if (n) n.addEventListener('change', function () { state[k] = n.checked; again(true); });
    });
    var clear = document.getElementById('pp-clear');
    if (clear) clear.addEventListener('click', function () {
      state.q = ''; state.typed = ''; state.company = ''; state.designation = ''; state.portal = ''; state.has = []; state.lacks = []; state.complete = ''; state.jury = false; state.sessions = false; state.filter = 'all';
      again(true);
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-filter]'), function (b) {
      b.addEventListener('click', function () { state.filter = b.getAttribute('data-filter'); again(true); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-page]'), function (b) {
      b.addEventListener('click', function () {
        state.page = Math.max(1, +b.getAttribute('data-page') || 1);
        writeListState();
        loadList().then(function () { var h = document.getElementById('pp-h'); if (h) { h.focus(); try { h.scrollIntoView({ block: 'start' }); } catch (e) { /* old */ } } });
      });
    });
  }
  function loadList(keepFocus, focusId) {
    var my = ++listSeq;
    state.err = '';
    return C.listPeople(KIND, { q: state.q, filter: state.filter, sort: state.sort, page: state.page, per: 50, company: state.company, designation: state.designation,
      portal: state.portal, has: state.has.join(','), lacks: state.lacks.join(','), complete: state.complete, jury: state.jury, sessions: state.sessions }).then(function (d) {
      if (my !== listSeq || slugNow()) return;
      state.list = d;
      state.page = d.page || 1;
      var had = document.activeElement && document.activeElement.id;
      renderList();
      var again = document.getElementById(focusId || (keepFocus ? 'pp-q' : had));
      if (again && (keepFocus || focusId || /^pp-(q|company|designation)$/.test(had || ''))) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { /* a select */ } }
    }, function (e) {
      if (my !== listSeq || slugNow()) return;
      state.err = errText(e);
      renderList();
    });
  }

  /* ---------- one page ---------- */
  function field(id, label, value, auto, o) {
    o = o || {};
    var input = o.area
      ? '<textarea class="inp" id="' + id + '" rows="' + (o.rows || 5) + '" maxlength="' + (o.max || 4000) + '" placeholder="' + esc(auto || o.placeholder || '') + '">' + esc(value) + '</textarea>'
      : '<input class="inp" id="' + id + '" type="' + (o.type || 'text') + '" maxlength="' + (o.max || 200) + '" value="' + esc(value) + '" placeholder="' + esc(auto || o.placeholder || '') + '"' + (o.type === 'url' ? ' inputmode="url"' : '') + '>';
    var hint = auto ? (SP ? 'Left empty, ETB2B’s records say: ' : 'Left empty: ') + '“' + String(auto).slice(0, 140) + (String(auto).length > 140 ? '…' : '') + '”' : (o.hint || '');
    return '<div class="field ' + (o.c || 'c6') + '"><label for="' + id + '">' + label + '</label>' + input + (hint ? '<p class="hint">' + esc(hint) + '</p>' : '') + '</div>';
  }
  /* The five common questions (the owner, 25 Nov 2026: "Sharing the common FAQs that can be displayed on the Speaker
     page, replace the variables with their values for that speaker"): answered from the page itself
     (functions/lib/people-page.js commonFaqs); these boxes give what the records do not say — the industry (else their
     verticals'), up to three areas of expertise, what they have contributed to — with ETB2B AI's suggestion to check.
     The list shows the questions as the saved page has them. */
  function commonBlock(v, d, ro) {
    var c = d.common || {}, on = !c.off, view = v.common || {}, ex = c.expertise || [];
    var dis = ro || state.cmBusy ? ' disabled' : '';
    var html = '<div class="pp-sec pp-common"><h4>Common questions</h4>' +
      '<label class="pp-check"><input type="checkbox" id="pp-cm-on"' + (on ? ' checked' : '') + (ro ? ' disabled' : '') + '> Show the five common questions first: who they are, their expertise, their ETB2B events, their topics, and where to watch</label>' +
      '<p class="hint">Each is answered from this page\u2019s records; a question with nothing on record is left out, never guessed. Fill in below what the records do not say.</p>';
    if (on) {
      html += '<div class="frow">' +
        field('pp-cm-ind', 'Industry or domain', c.industry || '', '', { max: 120, c: 'c12', placeholder: 'e.g. ' + (view.industry || 'banking and financial services'),
          hint: 'Completes \u201cwith expertise in \u2026\u201d in \u201cWho is\u2026?\u201d; left empty, that part is left out.' + (view.industry ? ' The verticals they spoke at: ' + view.industry + ' (their own field may differ).' : '') }) +
        [0, 1, 2].map(function (i) { return field('pp-cm-ex' + i, 'Area of expertise ' + (i + 1), ex[i] || '', '', { max: 80, c: 'c4', placeholder: ['e.g. cloud security', 'e.g. digital lending', 'e.g. data governance'][i] }); }).join('') +
        field('pp-cm-con', 'Has contributed to', c.contributed || '', '', { max: 240, c: 'c12', placeholder: 'e.g. the digitisation of public health records',
          hint: 'Completes \u201c' + (v.person.name || 'They') + ' has contributed to \u2026\u201d in \u201cWho is\u2026?\u201d. Left empty, that sentence is left out.' }) + '</div>' +
        '<div class="pp-ai"><button class="btn btn-secondary btn-sm" type="button" id="pp-cm-ai"' + dis + '>' + (state.cmBusy ? 'Suggesting\u2026' : 'Suggest with ETB2B AI') + '</button></div>' +
        '<p class="hint">ETB2B AI suggests them only from this page\u2019s records: their role, biography, About and session titles. It fills the empty boxes; nothing is saved until you Save.</p>' +
        (state.cmDone ? '<p class="hint pp-ai-done" role="status">' + esc(state.cmDone) + '</p>' : '');
      var list = view.faqs || [];
      html += '<h5>As the saved page shows them' + (list.length ? '' : ': none yet') + '</h5>' +
        (list.length ? '<ol class="pp-cm-list">' + list.map(function (f) { return '<li><b>' + esc(f.q) + '</b><span>' + esc(f.a) + '</span></li>'; }).join('') + '</ol>' : '<p class="hint">They appear as this speaker gets a designation, events and sessions on record.</p>');
    }
    return html + '</div>';
  }
  /* A box the page fills from ETB2B's records unless the team changes it (the owner, 25 Nov 2026: "All the speaker's
     details are coming blank when I try to edit something of that speaker. And the visible content are help text
     only"). It holds what the page shows — the team's words, else the records' — so it reads and edits as any form
     does. On Save a value the same as the records' is no change (later updates to the records keep coming: readInputs
     put), and an emptied box goes back to the records. A changed one says what the records say, with the way back. */
  function shortText(t) { t = String(t || ''); return t.length > 140 ? t.slice(0, 140) + '\u2026' : t; }
  function recField(id, label, key, set, rec, o) {
    o = o || {};
    var mine = String(set[key] || ''), recs = String(rec || ''), changed = !!mine && mine !== recs;
    var input = '<input class="inp" id="' + id + '" type="' + (o.type || 'text') + '" maxlength="' + (o.max || 200) + '" value="' + esc(mine || recs) + '" placeholder="' + esc(o.placeholder || '') + '"' + (o.type === 'url' ? ' inputmode="url"' : '') + '>';
    var hint = !recs ? esc(o.hint || '')
      : changed ? esc('Changed by your team. ETB2B\u2019s records say \u201c' + shortText(recs) + '\u201d.') + ' <button type="button" class="pp-revert" data-revert="' + esc(key) + '"' + (o.ro ? ' disabled' : '') + '>Use ETB2B\u2019s records</button>'
      : 'From ETB2B\u2019s records' + (o.empty === false ? '.' : '; emptied, the page keeps showing them.');
    return '<div class="field ' + (o.c || 'c6') + '"><label for="' + id + '">' + label + '</label>' + input + (hint ? '<p class="hint">' + hint + '</p>' : '') + '</div>';
  }
  /* About: written by hand, or by ETB2B AI from what this page shows (a draft to read and change, then Save) */
  function aboutField(p, d, ro) {
    var ai = state.aboutMode === 'ai';
    var dis = ro || state.aiBusy ? ' disabled' : '';
    var auto = SP ? (p.auto.bio || '') : '';
    return '<div class="field c12"><div class="pp-about-head"><label for="pp-about">About</label>' +
      '<div class="pp-mode" role="group" aria-label="How to write the About">' +
      '<button type="button" data-mode="me" aria-pressed="' + !ai + '"' + (ro ? ' disabled' : '') + '>Edit myself</button>' +
      '<button type="button" data-mode="ai" aria-pressed="' + ai + '"' + (ro ? ' disabled' : '') + '>Edit with ETB2B AI</button></div></div>' +
      (ai ? '<div class="pp-ai"><input class="inp" id="pp-ai-note" maxlength="300" placeholder="Anything to stress? (optional), e.g. their work on cloud security" value="' + esc(state.aiNoteText || '') + '"' + dis + '>' +
        '<button class="btn btn-secondary btn-sm" type="button" id="pp-ai-go"' + dis + '>' + (state.aiBusy ? 'Writing\u2026' : (d.about ? 'Write it again' : 'Write it')) + '</button></div>' +
        '<p class="hint">ETB2B AI writes only from what this page shows: its events, roles and sessions, and what the team added. It puts a draft in the box below; nothing is saved until you Save.</p>' : '') +
      (state.aiDone ? '<p class="hint pp-ai-done" role="status">' + esc(state.aiDone) + '</p>' : '') +
      '<textarea class="inp" id="pp-about" rows="6" maxlength="4000" placeholder="' + esc(SP ? 'A few lines about them, for the page.' : 'A few lines about the company, for the page.') + '">' + esc(d.about || auto) + '</textarea>' +
      (auto ? '<p class="hint">' + (d.about && d.about !== auto
        ? esc('Written by your team. ETB2B\u2019s records say \u201c' + shortText(auto) + '\u201d.') + ' <button type="button" class="pp-revert" data-revert="about"' + (ro ? ' disabled' : '') + '>Use ETB2B\u2019s records</button>'
        : 'Their biography from ETB2B\u2019s records; emptied, the page keeps showing it.') + '</p>'
        : (!d.about ? '<p class="hint">' + (SP ? 'No biography on record, so the page has no About yet: write one here, or let ETB2B AI write it from their events and sessions.' : 'Nothing on record yet: write a few lines here, or let ETB2B AI write them.') + '</p>' : '')) + '</div>';
  }
  function wikiPanel(p, ro) {
    var w = p.wiki, st = p.wikiState || null, dis = ro || state.wikiBusy ? ' disabled' : '';
    var html = '<section class="panel"><div class="panel-head"><h3>Wikipedia</h3><span class="sub">' + (SP
      ? 'Shown only when Wikipedia names their company as their employer, or the team confirms it is them, with its credit line.'
      : 'Shown only when Wikipedia gives the sponsor\u2019s own website, or the team confirms it, with its credit line.') + '</span></div><div class="panel-body">';
    if (state.wikiBusy) html += '<p class="pa-msg">Looking on Wikipedia\u2026</p>';
    else if (w) {
      html += '<p class="pp-txt"><b><a href="' + esc(w.url) + '" target="_blank" rel="noopener">' + esc(w.title) + '</a></b><span>' + esc((st && st.why) || w.matchedOn || '') + '</span></p>' +
        '<p class="hint" style="margin:8px 0 10px">' + esc(String(w.extract || '').slice(0, 260) + (String(w.extract || '').length > 260 ? '\u2026' : '')) + '</p>' +
        '<div class="pp-acts"><button class="btn btn-secondary btn-sm" type="button" data-wiki="off"' + dis + '>Don\u2019t show it on the page</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-wiki="find"' + dis + '>Look again</button></div>';
    } else if (st && st.status === 'off') {
      html += '<p class="pa-msg">Not shown on the page: the team turned it off.</p><div class="pp-acts" style="margin-top:8px"><button class="btn btn-secondary btn-sm" type="button" data-wiki="on"' + dis + '>Show it again</button></div>';
    } else {
      if (st && st.status === 'none') {
        var c = (st.candidates || []).filter(function (x) { return x.title; });
        html += '<p class="pa-msg">Not shown: ' + (c.length ? 'Wikipedia has ' + (c.length === 1 ? 'a page' : 'pages') + ' of that name, but none names ' + (SP ? 'their company' : 'their website') + '.' : 'Wikipedia has no page for them.') + '</p>';
        if (c.length) html += '<ul class="pp-j" style="margin-top:8px">' + c.map(function (x) {
          return '<li><span class="pp-txt"><b>' + esc(x.label) + '</b><span>' + esc([x.description, x.why].filter(Boolean).join(' \u00b7 ')) + '</span></span>' +
            '<button class="btn btn-secondary btn-sm" type="button" data-wiki="use" data-qid="' + esc(x.qid) + '"' + dis + '>It is them: use it</button></li>';
        }).join('') + '</ul>';
      }
      html += '<div class="pp-acts" style="margin-top:8px"><button class="btn btn-secondary btn-sm" type="button" data-wiki="find"' + dis + '>' + (st ? 'Look again' : 'Look for them on Wikipedia') + '</button></div>';
    }
    return html + '</div></section>';
  }
  function journeyLine(j) {
    var bits = [j.date ? C.fmtDate(j.date) : j.year, j.portalName, SP && j.company ? 'as ' + j.company : '', !SP && j.tier ? j.tier : ''].filter(Boolean).join(' · ');
    return bits;
  }
  /* Details the speaker (or the sponsor) sent through their own link (functions/lib/people-update.js): nothing of it
     is on the page until someone here accepts it. Only what differs from the page is listed, each with a tick. */
  var THEIR = SP ? [['photo', 'Photo'], ['name', 'Name'], ['designation', 'Designation'], ['company', 'Company'], ['bio', 'About them'], ['linkedin', 'LinkedIn'], ['x', 'X']]
    : [['logo', 'Logo'], ['name', 'Name'], ['website', 'Website'], ['about', 'About']];
  function nowValue(v, k) { return k === 'about' ? String(v.page.about || '') : String(v.person[k] || ''); }
  /* a web address sent back untouched is not a difference: the form writes it the standard way ("https://acme.com" comes
     back as "https://acme.com/", an http one as https) — as lib/people-update.js sameValue */
  function sameNow(k, a, b) {
    if (a === b) return true;
    if (k !== 'website' && k !== 'linkedin' && k !== 'x') return false;
    try { return new URL(a).href.replace(/^http:/i, 'https:') === new URL(b).href.replace(/^http:/i, 'https:'); } catch (e) { return false; }
  }
  function theirDetails(v, ro) {
    var list = (v.update && v.update.waiting) || [];
    if (!list.length) return '';
    var w = list[0], f = w.fields || {}, p = v.person, off = ro || dirty();
    var rows = THEIR.filter(function (x) { return f[x[0]] && !sameNow(x[0], f[x[0]], nowValue(v, x[0])); });
    var html = '<section class="panel pp-their"><div class="panel-head"><h3>Sent by the ' + WORDS.one + '</h3><span class="sub">' + esc(when(w.at)) + ', through their own link. Nothing is on the page until you accept it.</span></div><div class="panel-body">';
    if (!rows.length) html += '<p class="pa-msg">They checked their details and changed nothing.</p>';
    else html += '<ul class="pp-j">' + rows.map(function (x) {
      var k = x[0], isPic = k === 'photo' || k === 'logo', was = nowValue(v, k);
      return '<li><input type="checkbox" id="pp-th-' + k + '" data-their="' + k + '" checked' + (off ? ' disabled' : '') + '>' +
        '<label class="pp-txt" for="pp-th-' + k + '"><b>' + x[1] + '</b>' +
        (isPic ? '<span class="pp-their-pics">' + (was ? pic(was, p.name, !SP) + '<span aria-hidden="true">→</span>' : '') + pic(f[k], p.name, !SP) + '</span>'
          : '<span class="pp-their-new">' + esc(f[k]) + '</span>' + '<span>' + (was ? 'Now: ' + esc(shortText(was)) : 'Empty now') + '</span>') + '</label></li>';
    }).join('') + '</ul>';
    html += '<div class="pp-acts" style="margin-top:12px">' + (rows.length ? '<button class="btn btn-primary" type="button" id="pp-th-yes"' + (off ? ' disabled' : '') + '>Accept the ticked ones</button>' : '') +
      '<button class="btn btn-ghost" type="button" id="pp-th-no"' + (off ? ' disabled' : '') + '>' + (rows.length ? 'Dismiss them' : 'Done') + '</button></div>' +
      (dirty() && !ro ? '<p class="hint">Save or discard your own changes first.</p>' : '<p class="hint">What you accept shows on the page at once, and “Undo the last change” takes it back.</p>') +
      '</div></section>';
    return html;
  }
  /* their links that still work, each with Stop */
  function theirLinks(v, ro) {
    var links = (v.update && v.update.links) || [];
    if (!links.length) return '';
    return '<section class="panel"><div class="panel-head"><h3>Links for the ' + WORDS.one + '</h3><span class="sub">Private links you made for them to send their own details. A link’s address is shown once, when it is made.</span></div><div class="panel-body"><ul class="pp-j">' +
      links.map(function (l) {
        return '<li><span class="pp-txt"><b>Link ' + esc(l.tag) + '</b><span>' + esc('Made ' + when(l.createdAt) + (l.createdBy ? ' by ' + l.createdBy : '') + ' · works until ' + when(l.expiresAt) + (l.status === 'sent' ? ' · details sent' : ' · nothing sent yet')) + '</span></span>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-stop-link="' + esc(l.id) + '"' + (ro ? ' disabled' : '') + '>Stop this link</button></li>';
      }).join('') + '</ul></div></section>';
  }
  /* an answer that changed only the links and the log (the page itself is as it was): the boxes keep what was typed */
  function linksChanged(view) { state.view.update = view.update; state.view.log = view.log; }

  function renderOne() {
    var v = state.view, p = v.person, d = state.draft, set = d.set || {};
    var ro = !v.canChange || state.busy;
    var dis = ro ? ' disabled' : '';
    var picNow = set[SP ? 'photo' : 'logo'] || p.auto[SP ? 'photo' : 'logo'];
    var shown = (p.journey || []).filter(function (j) { return !j.why && d.hideEvents.indexOf(j.key) === -1; });
    var html = '<p style="margin:0 0 12px"><a href="#" id="pp-tolist" class="btn btn-ghost btn-sm">← All ' + WORDS.many + '</a></p>' +
      '<div class="pp-head">' + pic(picNow, p.name, !SP) + '<div class="grow"><h2 id="pp-h" tabindex="-1">' + esc(set.name || p.name) + '</h2>' +
      '<p class="sub">' + esc([SP ? (set.designation || p.auto.designation) : '', SP ? (set.company || p.auto.company) : ''].filter(Boolean).join(', ')) + '</p>' +
      '<p class="sub">' + esc(shown.length + (shown.length === 1 ? ' event' : ' events') + ' on the page' + (p.stats && p.stats.sessions ? ', ' + p.stats.sessions + (p.stats.sessions === 1 ? ' session' : ' sessions') : '') + (v.hidden ? ' · hidden' : '')) + '</p>' +
      '<p class="sub pp-comp">Profile ' + meter(v.complete, true) + ' complete' + ((v.missing || []).length ? '. Missing: ' + esc((v.missing || []).map(function (m) { return MISSING_WORDS[m] || m; }).join(', ')) + '.' : '.') + '</p></div>' +
      '<div class="pp-acts">' + (v.hidden || !p.hasPage ? '' : '<a class="btn btn-secondary" href="' + esc(publicHref(v.path)) + '" target="_blank" rel="noopener">Open the page</a>') +
      '<button class="btn btn-ghost" type="button" id="pp-copy"' + (v.hidden ? ' disabled' : '') + '>Copy its link</button>' +
      (v.canChange ? '<button class="btn btn-ghost" type="button" id="pp-ask"' + dis + ' title="A private link that works for ' + ((v.update && v.update.days) || 7) + ' days. What they send waits here for you to accept.">Copy a link for the ' + WORDS.one + ' to fill in</button>' : '') + '</div></div>';
    if (state.note) html += '<p class="pp-note" role="status">' + state.note + '</p>';
    if (state.err) html += '<p class="pp-note err" role="alert">' + esc(state.err) + '</p>';
    if (!v.canChange) html += '<p class="pp-note">' + esc(v.whyNot || 'You can read this page but not change it.') + '</p>';
    if (v.hidden) html += '<p class="pp-note err">This page is hidden: its address answers “not available”, and event sites do not lead to it.</p>';
    else if (!p.hasPage) html += '<p class="pp-note">This page has nothing public to show yet (no ETB2B edition, and no live event), so its address answers “not available”.</p>';

    html += theirDetails(v, ro);

    /* what the page says */
    html += '<section class="panel"><div class="panel-head"><h3>On the page</h3><span class="sub">Each box holds what the page shows: ETB2B’s records, unless your team changed it.</span></div><div class="panel-body">' +
      '<div class="field" style="margin-bottom:14px"><span class="flabel">' + (SP ? 'Photo' : 'Logo') + '</span><div class="pp-pic">' + pic(picNow, p.name, !SP) +
      '<div class="pp-acts"><label class="btn btn-secondary"' + (ro ? ' aria-disabled="true"' : '') + '>Upload a ' + WORDS.pic + '<input type="file" id="pp-file" accept="image/jpeg,image/png,image/webp" hidden' + dis + '></label>' +
      (set[SP ? 'photo' : 'logo'] ? '<button class="btn btn-ghost" type="button" id="pp-pic-auto"' + dis + '>Use ETB2B’s ' + WORDS.pic + '</button>' : '') + '</div></div>' +
      '<p class="hint">' + (set[SP ? 'photo' : 'logo'] ? 'The team’s ' + WORDS.pic + ' is shown.' : p.auto[SP ? 'photo' : 'logo'] ? 'ETB2B’s ' + WORDS.pic + ' is shown.' : 'No ' + WORDS.pic + ' yet: ' + (SP ? 'initials are shown.' : 'the name is shown.')) + '</p></div>' +
      '<div class="frow">' + recField('pp-name', 'Name', 'name', set, p.auto.name, { max: 120, c: SP ? 'c12' : 'c6', ro: ro, empty: true }) +
      (SP ? recField('pp-desig', 'Designation', 'designation', set, p.auto.designation, { max: 200, ro: ro, placeholder: 'e.g. Chief Information Officer' }) +
        recField('pp-co', 'Company', 'company', set, p.auto.company, { max: 160, ro: ro, placeholder: 'e.g. Acme Bank' }) +
        recField('pp-li', 'LinkedIn', 'linkedin', set, p.auto.linkedin, { type: 'url', max: 500, ro: ro, placeholder: 'e.g. https://www.linkedin.com/in/…', hint: 'Their LinkedIn profile, if they have one.' }) +
        recField('pp-x', 'X', 'x', set, '', { type: 'url', max: 500, ro: ro, placeholder: 'e.g. https://x.com/…', hint: 'Their profile on X, if they have one.' })
        : recField('pp-web', 'Website', 'website', set, p.auto.website, { type: 'url', max: 500, ro: ro, placeholder: 'e.g. https://…' })) +
      aboutField(p, d, ro) + '</div></div></section>';

    /* the team's sections and links */
    html += '<section class="panel"><div class="panel-head"><h3>More on the page</h3><span class="sub">Anything else worth saying: awards, books, a quote, a talk to watch.</span></div><div class="panel-body">' +
      (d.sections || []).map(function (s, i) {
        return '<div class="pp-sec"><div class="frow">' + field('pp-sh-' + i, 'Heading', s.heading, '', { max: 120, c: 'c12', placeholder: 'e.g. Recognition' }) +
          field('pp-st-' + i, 'Text', s.text, '', { area: true, rows: 4, c: 'c12', max: 4000 }) + '</div>' +
          '<div class="pp-sec-acts">' + (i > 0 ? '<button class="btn btn-ghost btn-sm" type="button" data-up="' + i + '"' + dis + '>Move up</button>' : '') +
          '<button class="btn btn-ghost btn-sm" type="button" data-del-sec="' + i + '"' + dis + '>Remove this section</button></div></div>';
      }).join('') +
      ((d.sections || []).length < 8 ? '<button class="btn btn-secondary btn-sm" type="button" id="pp-add-sec"' + dis + '>Add a section</button>' : '') +
      '<h4 style="margin:18px 0 8px;font-size:13px">Links</h4>' +
      (d.links || []).map(function (l, i) {
        return '<div class="pp-sec"><div class="frow">' + field('pp-ll-' + i, 'Words shown', l.label, '', { max: 80, placeholder: 'e.g. Keynote at ETCIO Annual Conclave' }) +
          field('pp-lu-' + i, 'Address', l.url, '', { type: 'url', max: 500, placeholder: 'https://…' }) + '</div>' +
          '<div class="pp-sec-acts"><button class="btn btn-ghost btn-sm" type="button" data-del-link="' + i + '"' + dis + '>Remove this link</button></div></div>';
      }).join('') +
      ((d.links || []).length < 10 ? '<button class="btn btn-secondary btn-sm" type="button" id="pp-add-link"' + dis + '>Add a link</button>' : '') + '</div></section>';

    /* a speaker's questions and answers, shown at the foot of their page (the owner, 19 Nov 2026: "Add FAQs section which will
       be displayed in the bottom of the page. can be managed from edit speaker section") */
    if (SP) html += '<section class="panel"><div class="panel-head"><h3>Questions and answers</h3><span class="sub">Shown at the foot of the page as “Frequently asked questions”: the common questions first, then your own (up to 12). Your own question with the same words replaces the common one.</span></div><div class="panel-body">' +
      commonBlock(v, d, ro) + '<h4 class="pp-own-h">Your own questions</h4>' +
      (d.faqs || []).map(function (f, i) {
        return '<div class="pp-sec"><div class="frow">' + field('pp-fq-' + i, 'Question', f.q, '', { max: 200, c: 'c12', placeholder: 'e.g. Where will ' + (p.name || 'they') + ' speak next?' }) +
          field('pp-fa-' + i, 'Answer', f.a, '', { area: true, rows: 3, c: 'c12', max: 1500 }) + '</div>' +
          '<div class="pp-sec-acts">' + (i > 0 ? '<button class="btn btn-ghost btn-sm" type="button" data-fup="' + i + '"' + dis + '>Move up</button>' : '') +
          '<button class="btn btn-ghost btn-sm" type="button" data-del-faq="' + i + '"' + dis + '>Remove this question</button></div></div>';
      }).join('') +
      ((d.faqs || []).length < 12 ? '<button class="btn btn-secondary btn-sm" type="button" id="pp-add-faq"' + dis + '>Add a question</button>' : '') + '</div></section>';

    /* Wikipedia, for the well-known: used only when it names their company (or the team confirms it is them) */
    html += wikiPanel(p, ro);

    /* the journey */
    var j = p.journey || [];
    html += '<section class="panel"><div class="panel-head"><h3>' + (SP ? 'Journey with ETB2B' : 'Partnerships with ETB2B') + '</h3><span class="sub">Untick an event to leave it off the page.</span></div><div class="panel-body">' +
      (j.length ? '<ul class="pp-j">' + j.map(function (x) {
        var off = !!x.why;
        return '<li><input type="checkbox" id="pp-ev-' + esc(x.key) + '" data-ev="' + esc(x.key) + '"' + (!off && d.hideEvents.indexOf(x.key) === -1 ? ' checked' : '') + (off || ro ? ' disabled' : '') + '>' +
          '<label class="pp-txt" for="pp-ev-' + esc(x.key) + '"><b>' + esc(x.title) + '</b><span>' + esc(journeyLine(x)) + (x.src === 'own' ? ' · EventSphere' : ' · ETB2B’s records') + '</span>' +
          (off ? '<span class="why">Not on the page: ' + esc(x.why) + '</span>' : '') +
          (x.sessions && x.sessions.length ? '<ul>' + x.sessions.map(function (s) { return '<li>' + esc(s.title) + '</li>'; }).join('') + '</ul>' : '') + '</label></li>';
      }).join('') + '</ul>' : '<p class="pa-msg">No events yet.</p>') + '</div></section>';

    html += '<div class="pp-save"><span class="grow" id="pp-dirty">' + (dirty() ? 'Changes not saved yet.' : (v.updatedAt ? 'Last changed ' + esc(when(v.updatedAt)) + (v.updatedBy ? ' by ' + esc(v.updatedBy) : '') + '.' : 'Nothing changed by the team yet.')) + '</span>' +
      '<button class="btn btn-ghost" type="button" id="pp-reset"' + (dirty() && !ro ? '' : ' disabled') + '>Discard changes</button>' +
      '<button class="btn btn-primary" type="button" id="pp-save"' + (dirty() && !ro ? '' : ' disabled') + '>' + (state.busy ? 'Saving…' : 'Save') + '</button></div>';

    /* who this is: the records, the same name, hiding */
    var rows = p.rows || [];
    html += '<section class="panel" style="margin-top:18px"><div class="panel-head"><h3>Who this is</h3><span class="sub">The records this page is made of: ' + (SP ? 'the same name and company on every portal.' : 'the same name on every portal.') + '</span></div><div class="panel-body">' +
      '<ul class="pp-j">' + rows.map(function (r) {
        return '<li><input type="checkbox" data-row="' + esc(r.key) + '" id="pp-row-' + esc(r.key) + '"' + (ro || rows.length < 2 ? ' disabled' : '') + '>' +
          '<label class="pp-txt" for="pp-row-' + esc(r.key) + '"><b>' + esc(r.label) + '</b><span>' + esc([r.company, r.at ? String(r.at).slice(0, 4) : '', r.src === 'own' ? 'EventSphere' : 'ETB2B’s records'].filter(Boolean).join(' · ')) + '</span>' +
          (r.why ? '<span class="why">Not on the page: ' + esc(r.why) + '</span>' : '') + '</label></li>';
      }).join('') + '</ul>' +
      (rows.length > 1 ? '<div class="pp-acts" style="margin-top:10px"><button class="btn btn-secondary btn-sm" type="button" id="pp-split" disabled>The ticked ones are another ' + (SP ? 'person' : 'company') + '</button></div>' : '') +
      (state.asking && state.asking.what === 'split' ? '<div class="pp-confirm" role="alertdialog" aria-label="Move these records">Move the ' + state.asking.rows.length + ' ticked ' + (state.asking.rows.length === 1 ? 'record' : 'records') + ' to a page of their own? This page keeps the rest.' +
        '<div class="pp-acts"><button class="btn btn-primary btn-sm" type="button" id="pp-yes">Move them</button><button class="btn btn-ghost btn-sm" type="button" id="pp-no">Cancel</button></div></div>' : '') +
      (v.sameName && v.sameName.length ? '<h4 style="margin:18px 0 8px;font-size:13px">Other pages with this name</h4><ul class="pp-j">' + v.sameName.map(function (o) {
        return '<li>' + pic(o.photo, o.name, !SP) + '<span class="pp-txt"><b><a href="#' + encodeURIComponent(o.slug) + '">' + esc(o.name) + '</a></b><span>' + esc([o.company, (o.portals || []).join(', '), o.editions ? o.editions + ' editions' : '', o.year].filter(Boolean).join(' · ')) + '</span></span>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-join="' + esc(o.slug) + '" data-join-name="' + esc(o.name) + '"' + dis + '>Same ' + (SP ? 'person' : 'company') + ': join here</button></li>';
      }).join('') + '</ul>' : '') +
      '<h4 style="margin:18px 0 8px;font-size:13px">Join another page into this one</h4>' +
      '<div class="pp-bar"><label class="search"><input id="pp-find" type="search" autocomplete="off" placeholder="Find a page by name (another spelling, a new company)" aria-label="Find another page by name"' + dis + '></label></div><ul class="pp-j" id="pp-found"></ul>' +
      (state.asking && state.asking.what === 'join' ? '<div class="pp-confirm" role="alertdialog" aria-label="Join two pages">Join “' + esc(state.asking.name) + '” into this page? Their events and anything the team added come here, and their address will lead here.' +
        '<div class="pp-acts"><button class="btn btn-primary btn-sm" type="button" id="pp-yes">Join them</button><button class="btn btn-ghost btn-sm" type="button" id="pp-no">Cancel</button></div></div>' : '') +
      '<h4 style="margin:18px 0 8px;font-size:13px">Visibility</h4>' +
      (state.asking && state.asking.what === 'hide' ? '<div class="pp-confirm" role="alertdialog" aria-label="Hide this page">Hide this page? Its address will answer “not available” and event sites will not lead to it, until it is shown again.' +
        '<div class="pp-acts"><button class="btn btn-primary btn-sm" type="button" id="pp-yes">Hide it</button><button class="btn btn-ghost btn-sm" type="button" id="pp-no">Cancel</button></div></div>'
        : '<button class="btn btn-secondary btn-sm" type="button" id="pp-hide"' + dis + '>' + (v.hidden ? 'Show this page again' : 'Hide this page') + '</button>') +
      '</div></section>';

    html += theirLinks(v, ro);

    /* changes */
    var log = v.log || [];
    html += '<section class="panel"><div class="panel-head"><h3>Changes</h3>' + (log.some(function (l) { return !l.undone && l.action !== 'undo' && l.action !== 'link'; }) ? '<button class="btn btn-secondary btn-sm" type="button" id="pp-undo"' + dis + '>Undo the last change</button>' : '') + '</div><div class="panel-body">' +
      (log.length ? '<ul class="pp-log">' + log.map(function (l) {
        var words = { edit: l.what || 'changed the page', link: l.what || 'made a link for the ' + WORDS.one, hide: 'hid the page', show: 'showed the page again', merge: l.what || 'joined another page here', split: l.what || 'moved records to another page', undo: l.what || 'undid a change' };
        return '<li>' + esc(when(l.at)) + ' · ' + esc(l.by || 'someone') + ' ' + esc(String(l.action || '').split('+').map(function (a) { return words[a] || a; }).join(' and ')) + (l.undone ? ' (undone)' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="pa-msg">No changes yet.</p>') + '</div></section>';

    root.innerHTML = html;
    wireOne();
  }
  function readInputs() {
    var d = state.draft, set = d.set || (d.set = {});
    function val(id) { var n = document.getElementById(id); return n ? n.value : ''; }
    var recs = (state.view && state.view.person && state.view.person.auto) || {};
    /* a value the same as the records' is no change: the records' later updates keep coming (recField) */
    function put(k, id) { var v = val(id).trim(); if (v && v !== String(recs[k] || '').trim()) set[k] = v; else delete set[k]; }
    put('name', 'pp-name');
    if (SP) { put('designation', 'pp-desig'); put('company', 'pp-co'); put('linkedin', 'pp-li'); put('x', 'pp-x'); }
    else put('website', 'pp-web');
    d.about = val('pp-about').trim();
    if (SP && d.about === String(recs.bio || '').trim()) d.about = '';    // the biography on record, unchanged
    d.sections = (d.sections || []).map(function (s, i) { return { heading: val('pp-sh-' + i), text: val('pp-st-' + i) }; });
    d.links = (d.links || []).map(function (l, i) { return { label: val('pp-ll-' + i), url: val('pp-lu-' + i) }; });
    if (SP) d.faqs = (d.faqs || []).map(function (f, i) { return { q: val('pp-fq-' + i), a: val('pp-fa-' + i) }; });
    if (SP && document.getElementById('pp-cm-on')) {
      var cm = {};
      if (!document.getElementById('pp-cm-on').checked) cm.off = true;
      var keep = d.common || {};
      if (document.getElementById('pp-cm-ind')) {
        var ind = val('pp-cm-ind').trim(); if (ind) cm.industry = ind;
        var ex = [0, 1, 2].map(function (i) { return val('pp-cm-ex' + i).trim(); }).filter(Boolean); if (ex.length) cm.expertise = ex;
        var con = val('pp-cm-con').trim(); if (con) cm.contributed = con;
      } else {          /* switched off: the words stay for when they are switched on again */
        ['industry', 'expertise', 'contributed'].forEach(function (k) { if (keep[k]) cm[k] = keep[k]; });
      }
      /* an empty record only to clear words the saved page has (the server keeps them when none is sent) */
      if (Object.keys(cm).length || (state.view.page && state.view.page.common)) d.common = cm; else delete d.common;
    }
  }
  function noteDirty() {
    var n = document.getElementById('pp-dirty'), on = dirty() && state.view.canChange && !state.busy;
    if (n) n.textContent = dirty() ? 'Changes not saved yet.' : 'No changes.';
    ['pp-save', 'pp-reset'].forEach(function (id) { var b = document.getElementById(id); if (b) b.disabled = !on; });
  }
  /* an uploaded picture: a photo square (320 px, the top of a portrait kept), a logo whole (at most 480 px). It is held
     as image text in the draft only, to show it: on Save the server stores it as a file and the page keeps the
     file's address (functions/lib/people.js storePagePicture). */
  function readPicture(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Choose a JPEG, PNG or WebP picture.'));
      if (file.size > 15 * 1024 * 1024) return reject(new Error('That picture is larger than 15 MB.'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, cv = document.createElement('canvas'), out;
        if (SP) {
          var side = Math.min(w, h), sx = (w - side) / 2, sy = h > w ? Math.min((h - side) * 0.15, h - side) : 0;
          cv.width = cv.height = 320;
          var g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 320);
          g.drawImage(img, sx, sy, side, side, 0, 0, 320, 320);
          out = cv.toDataURL('image/jpeg', 0.86);
        } else {
          var k = Math.min(1, 480 / Math.max(w, h));
          cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          out = cv.toDataURL('image/png');
          if (out.length > 280 * 1024) {
            var g2 = cv.getContext('2d'); g2.globalCompositeOperation = 'destination-over'; g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, cv.width, cv.height);
            out = cv.toDataURL('image/jpeg', 0.88);
          }
        }
        URL.revokeObjectURL(url);
        if (out.length > 300 * 1024) return reject(new Error('That picture is still too large once made smaller. Try another.'));
        resolve(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file could not be read as a picture.')); };
      img.src = url;
    });
  }
  function act(promise, okNote) {
    state.busy = true; state.err = ''; state.note = '';
    renderOne();
    return promise.then(function (v) {
      state.busy = false; state.asking = null;
      setView(v);
      state.note = okNote ? okNote(v) : '';
      renderOne();
      var h = document.getElementById('pp-h'); if (h) h.focus();
      return v;
    }, function (e) {
      state.busy = false;
      state.err = errText(e);
      if (e && e.status === 409) return openOne(state.view.slug, true).then(function () { state.err = errText(e); renderOne(); });
      renderOne();
    });
  }
  function setView(v) {
    if (!state.view || state.view.slug !== v.slug) { state.aboutMode = 'me'; state.aiDone = ''; state.aiNoteText = ''; state.cmDone = ''; }
    state.view = v; state.draft = clone(v.page); if (!state.draft.hideEvents) state.draft.hideEvents = []; if (!state.draft.faqs) state.draft.faqs = [];
  }
  function wireOne() {
    var v = state.view, d = state.draft;
    document.getElementById('pp-tolist').addEventListener('click', function (e) { e.preventDefault(); location.hash = ''; });
    document.getElementById('pp-copy').addEventListener('click', function () {
      var href = publicHref(v.path);
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(href) : Promise.reject()).then(function () { C.toast('Link copied: ' + href); }, function () { window.prompt('The page’s link:', href); });
    });
    var ask = document.getElementById('pp-ask');
    if (ask) ask.addEventListener('click', function () {
      readInputs();
      ask.disabled = true;
      C.makePersonLink(KIND, v.slug).then(function (r) {
        linksChanged(r.view);
        var days = (r.view.update && r.view.update.days) || 7;
        state.err = '';
        state.note = 'A link for the ' + WORDS.one + ' is ready. Send it to them: it works for ' + days + ' days, and what they send waits here for you to accept.' +
          '<input class="inp pp-linkbox" id="pp-linkbox" type="text" readonly aria-label="The link for the ' + WORDS.one + '" value="' + esc(r.url) + '">';
        renderOne();
        (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(r.url) : Promise.reject()).then(function () { C.toast('Link copied. Send it to the ' + WORDS.one + '.'); },
          function () { var box = document.getElementById('pp-linkbox'); if (box) { box.focus(); box.select(); } });
      }, function (e) { state.err = errText(e); state.note = ''; renderOne(); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-stop-link]'), function (btn) {
      btn.addEventListener('click', function () {
        readInputs();
        btn.disabled = true;
        C.stopPersonLink(KIND, v.slug, btn.getAttribute('data-stop-link')).then(function (view) { linksChanged(view); state.err = ''; state.note = 'That link no longer works.'; renderOne(); },
          function (e) { state.err = errText(e); renderOne(); });
      });
    });
    var waitingNow = ((v.update && v.update.waiting) || [])[0];
    var thYes = document.getElementById('pp-th-yes'), thNo = document.getElementById('pp-th-no');
    function ownFirst() { readInputs(); if (!dirty()) return false; state.err = 'Save or discard your own changes first.'; renderOne(); return true; }
    if (thYes) thYes.addEventListener('click', function () {
      if (ownFirst()) return;
      var ticked = Array.prototype.map.call(root.querySelectorAll('[data-their]:checked'), function (n) { return n.getAttribute('data-their'); });
      if (!ticked.length) { state.err = 'Tick at least one detail to accept, or dismiss them.'; renderOne(); return; }
      act(C.decidePersonDetails(KIND, { slug: v.slug, id: waitingNow.id, at: waitingNow.at, accept: ticked }), function () { waitingCount = null; return 'Accepted: the page shows it now.'; });
    });
    if (thNo) thNo.addEventListener('click', function () {
      if (ownFirst()) return;
      act(C.decidePersonDetails(KIND, { slug: v.slug, id: waitingNow.id, at: waitingNow.at, dismiss: true }), function () { waitingCount = null; return 'Dismissed: the page is as it was.'; });
    });
    Array.prototype.forEach.call(root.querySelectorAll('.pp-main input.inp, .pp-main textarea.inp'), function (n) {
      n.addEventListener('input', function () { readInputs(); noteDirty(); });
    });
    var file = document.getElementById('pp-file');
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      readInputs();
      readPicture(f).then(function (data) { d.set[SP ? 'photo' : 'logo'] = data; renderOne(); }, function (e) { state.err = e.message; renderOne(); });
    });
    var auto = document.getElementById('pp-pic-auto');
    if (auto) auto.addEventListener('click', function () { readInputs(); delete d.set[SP ? 'photo' : 'logo']; renderOne(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-mode]'), function (b) {
      b.addEventListener('click', function () { readInputs(); state.aboutMode = b.getAttribute('data-mode'); state.aiDone = ''; renderOne(); var n = document.getElementById(state.aboutMode === 'ai' ? 'pp-ai-note' : 'pp-about'); if (n) n.focus(); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-revert]'), function (btn) {
      btn.addEventListener('click', function () {
        readInputs();
        var k = btn.getAttribute('data-revert');
        if (k === 'about') d.about = ''; else if (d.set) delete d.set[k];
        renderOne();
      });
    });
    var cmOn = document.getElementById('pp-cm-on');
    if (cmOn) cmOn.addEventListener('change', function () { readInputs(); state.cmDone = ''; renderOne(); });
    var cmAi = document.getElementById('pp-cm-ai');
    if (cmAi) cmAi.addEventListener('click', function () {
      readInputs();
      state.cmBusy = true; state.cmDone = ''; state.err = '';
      renderOne();
      C.suggestPersonCommon(v.slug).then(function (r) {
        state.cmBusy = false;
        var c = d.common || (d.common = {}), filled = [];
        if (!c.industry && r.industry) { c.industry = r.industry; filled.push('the industry'); }
        var ex = (c.expertise || []).slice();
        (r.expertise || []).forEach(function (x) { if (ex.length < 3 && ex.map(function (e) { return e.toLowerCase(); }).indexOf(String(x).toLowerCase()) === -1) { ex.push(x); filled.push('an area of expertise'); } });
        if (ex.length) c.expertise = ex;
        if (!c.contributed && r.contributed) { c.contributed = r.contributed; filled.push('what they have contributed to'); }
        state.cmDone = filled.length ? 'Suggested by ETB2B AI from this page\u2019s records. Check them, change anything, then Save.' : 'ETB2B AI had nothing to add to what the boxes already say.';
        renderOne();
      }, function (e) { state.cmBusy = false; state.err = errText(e); renderOne(); });
    });
    var aiGo = document.getElementById('pp-ai-go');
    if (aiGo) aiGo.addEventListener('click', function () {
      readInputs();
      var noteEl = document.getElementById('pp-ai-note');
      state.aiNoteText = noteEl ? noteEl.value : '';
      state.aiBusy = true; state.aiDone = ''; state.err = '';
      renderOne();
      C.writePersonAbout(KIND, v.slug, state.aiNoteText).then(function (r) {
        state.aiBusy = false;
        d.about = r.about;
        state.aiDone = 'Written by ETB2B AI from this page\u2019s records. Read it, change anything, then Save.';
        renderOne();
        var t = document.getElementById('pp-about'); if (t) t.focus();
      }, function (e) { state.aiBusy = false; state.err = errText(e); renderOne(); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-wiki]'), function (b) {
      b.addEventListener('click', function () {
        readInputs();
        var action = b.getAttribute('data-wiki'), qid = b.getAttribute('data-qid') || '';
        var keep = clone(state.draft), was = dirty();
        state.wikiBusy = true; state.err = ''; state.note = '';
        renderOne();
        C.personWiki(KIND, v.slug, action, qid).then(function (r) {
          state.wikiBusy = false;
          var draft = was ? keep : null;
          setView(r);
          if (draft) state.draft = draft;   /* what the person was typing stays */
          state.note = action === 'find' ? (r.person.wiki ? 'Found on Wikipedia, and shown on the page.' : 'Not shown: no Wikipedia page that is surely them.') :
            action === 'use' ? 'Their Wikipedia summary is on the page now.' : action === 'off' ? 'Wikipedia is not shown on the page now.' : 'Wikipedia is shown again.';
          renderOne();
        }, function (e) { state.wikiBusy = false; state.err = errText(e); renderOne(); });
      });
    });
    var addSec = document.getElementById('pp-add-sec');
    if (addSec) addSec.addEventListener('click', function () { readInputs(); d.sections.push({ heading: '', text: '' }); renderOne(); var n = document.getElementById('pp-sh-' + (d.sections.length - 1)); if (n) n.focus(); });
    var addLink = document.getElementById('pp-add-link');
    if (addLink) addLink.addEventListener('click', function () { readInputs(); d.links.push({ label: '', url: '' }); renderOne(); var n = document.getElementById('pp-ll-' + (d.links.length - 1)); if (n) n.focus(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-del-sec]'), function (b) { b.addEventListener('click', function () { readInputs(); d.sections.splice(+b.getAttribute('data-del-sec'), 1); renderOne(); }); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-up]'), function (b) { b.addEventListener('click', function () { readInputs(); var i = +b.getAttribute('data-up'); var x = d.sections[i]; d.sections[i] = d.sections[i - 1]; d.sections[i - 1] = x; renderOne(); }); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-del-link]'), function (b) { b.addEventListener('click', function () { readInputs(); d.links.splice(+b.getAttribute('data-del-link'), 1); renderOne(); }); });
    var addFaq = document.getElementById('pp-add-faq');
    if (addFaq) addFaq.addEventListener('click', function () { readInputs(); (d.faqs = d.faqs || []).push({ q: '', a: '' }); renderOne(); var n = document.getElementById('pp-fq-' + (d.faqs.length - 1)); if (n) n.focus(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-del-faq]'), function (b) { b.addEventListener('click', function () { readInputs(); d.faqs.splice(+b.getAttribute('data-del-faq'), 1); renderOne(); }); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-fup]'), function (b) { b.addEventListener('click', function () { readInputs(); var i = +b.getAttribute('data-fup'); var x = d.faqs[i]; d.faqs[i] = d.faqs[i - 1]; d.faqs[i - 1] = x; renderOne(); }); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-ev]'), function (c) {
      c.addEventListener('change', function () {
        var k = c.getAttribute('data-ev'), at = d.hideEvents.indexOf(k);
        if (c.checked && at !== -1) d.hideEvents.splice(at, 1);
        if (!c.checked && at === -1) d.hideEvents.push(k);
        noteDirty();
      });
    });
    var save = document.getElementById('pp-save');
    save.addEventListener('click', function () {
      readInputs();
      act(C.savePerson(KIND, { slug: v.slug, base: v.version, page: d }), function () { return 'Saved. The page shows it now.'; });
    });
    document.getElementById('pp-reset').addEventListener('click', function () { state.draft = clone(v.page); renderOne(); });
    var split = document.getElementById('pp-split');
    function ticked() { return Array.prototype.filter.call(root.querySelectorAll('[data-row]'), function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-row'); }); }
    Array.prototype.forEach.call(root.querySelectorAll('[data-row]'), function (c) {
      c.addEventListener('change', function () { var t = ticked(); if (split) split.disabled = !t.length || t.length === (v.person.rows || []).length; });
    });
    if (split) split.addEventListener('click', function () { state.asking = { what: 'split', rows: ticked() }; readInputs(); renderOne(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-join]'), function (b) {
      b.addEventListener('click', function () { readInputs(); state.asking = { what: 'join', slug: b.getAttribute('data-join'), name: b.getAttribute('data-join-name') }; renderOne(); });
    });
    var hide = document.getElementById('pp-hide');
    if (hide) hide.addEventListener('click', function () {
      if (v.hidden) return act(C.savePerson(KIND, { slug: v.slug, base: v.version, hidden: false }), function () { return 'The page is shown again.'; });
      readInputs(); state.asking = { what: 'hide' }; renderOne();
    });
    var yes = document.getElementById('pp-yes'), no = document.getElementById('pp-no');
    if (no) no.addEventListener('click', function () { state.asking = null; renderOne(); });
    if (yes) yes.addEventListener('click', function () {
      var a = state.asking;
      if (a.what === 'hide') return act(C.savePerson(KIND, { slug: v.slug, base: v.version, hidden: true }), function () { return 'The page is hidden.'; });
      if (a.what === 'join') return act(C.mergePeople(KIND, v.slug, a.slug), function () { return '“' + esc(a.name) + '” is joined into this page; their address leads here now.'; });
      if (a.what === 'split') return act(C.splitPerson(KIND, v.slug, a.rows), function (r) { return 'Moved to a page of their own: <a href="#' + encodeURIComponent(r.made) + '">open it</a>.'; });
    });
    var undo = document.getElementById('pp-undo');
    if (undo) undo.addEventListener('click', function () { act(C.undoPerson(KIND, v.slug), function () { return 'The last change is undone.'; }); });
    var find = document.getElementById('pp-find'), found = document.getElementById('pp-found'), t = null;
    if (find) find.addEventListener('input', function () {
      clearTimeout(t);
      var q = find.value.trim();
      if (q.length < 2) { found.innerHTML = ''; return; }
      t = setTimeout(function () {
        C.listPeople(KIND, q, 'all').then(function (r) {
          var list = (r.items || []).filter(function (o) { return o.slug !== v.slug; }).slice(0, 6);
          found.innerHTML = list.length ? list.map(function (o) {
            return '<li>' + pic(o.photo, o.name, !SP) + '<span class="pp-txt"><b>' + esc(o.name) + '</b><span>' + esc([o.company, (o.portals || []).join(', '), o.year].filter(Boolean).join(' · ')) + '</span></span>' +
              '<button class="btn btn-secondary btn-sm" type="button" data-join="' + esc(o.slug) + '" data-join-name="' + esc(o.name) + '">Join here</button></li>';
          }).join('') : '<li><span class="pp-txt"><span>No other page by that name.</span></span></li>';
          Array.prototype.forEach.call(found.querySelectorAll('[data-join]'), function (b) {
            b.addEventListener('click', function () { readInputs(); state.asking = { what: 'join', slug: b.getAttribute('data-join'), name: b.getAttribute('data-join-name') }; renderOne(); });
          });
        }, function () { found.innerHTML = ''; });
      }, 260);
    });
  }
  function openOne(slug, keep) {
    /* a search still waiting to be made is not made once a page is opened */
    clearTimeout(searchTimer);
    var my = ++oneSeq;
    if (!keep) { state.err = ''; state.note = ''; state.asking = null; }
    root.innerHTML = '<p class="pa-msg">Reading the page…</p>';
    return C.fetchPerson(KIND, slug).then(function (v) {
      if (my !== oneSeq || slugNow() !== slug && slugNow() !== v.slug) return;
      setView(v);
      if (v.slug !== slug) { history.replaceState(null, '', '#' + encodeURIComponent(v.slug)); }
      renderOne();
      var h = document.getElementById('pp-h'); if (h) h.focus();
    }, function (e) {
      if (my !== oneSeq) return;
      root.innerHTML = '<p style="margin:0 0 12px"><a href="#" class="btn btn-ghost btn-sm" onclick="location.hash=\'\';return false;">← All ' + WORDS.many + '</a></p><p class="pa-msg err" role="alert">' + esc(errText(e)) + '</p>';
    });
  }

  /* ---------- where we are ---------- */
  var lastHash = location.hash;
  function route() {
    var slug = slugNow();
    if (slug) return openOne(slug);
    state.view = null; state.draft = null;
    if (state.list) renderList(); else root.innerHTML = '<p class="pa-msg">Reading the ' + WORDS.many + '…</p>';
    loadWaiting();
    loadList();
    var h = document.getElementById('pp-h'); if (h) h.focus();
  }
  window.addEventListener('hashchange', function () {
    if (dirty() && !window.confirm('Leave this page without saving your changes?')) { history.replaceState(null, '', lastHash || '#'); return; }
    lastHash = location.hash;
    route();
  });
  window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
  route();
})();
