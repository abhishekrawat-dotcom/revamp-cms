/* window.RevampEditorContent (ES5; loaded before editor-template-ui.js) — the site editor's "Speakers and content"
   panel: the event's speakers, sessions, sponsors and FAQs added, changed, deleted and put in order beside the page
   being designed. The owner, 12 Dec 2026 ("not easy for a no-code user"): "Speakers, agenda and sponsors edited in a
   side panel: no leaving the editor to add a speaker." Before this, the event rail's Speakers, Agenda and Sponsors
   left the editor for the event console, and the page showed the new speaker only once the editor was opened again.

     RevampEditorContent.open(kind?, { id, add })   opens the panel: on a tab (speakers | agenda | sponsors | faqs, or a
                              record kind: sessions, partners, faq), on one record (id) or on a new one (add: true).
                              With no kind, the tab it was on last. -> true when it opened
     .close()                 puts the panel away
     .handles(name)           true for a tab or record kind the panel holds, once the page has given it its place
     .init({ eventId, body, panel, openPanel, closePanel })   custom_editor.html: where it draws, and how the editor
                              shows and hides a side panel (one at a time)
     .panelShown()            the editor has just shown the panel: the tab's lists are read again

   One write path. Every record is written through the console's own Content routes (RevampCore.createSub / updateSub /
   deleteSub on /api/event/<resource>, the same resources and field names edit-event.html sends), a photo or logo goes
   up first through the console's own upload (RevampCore.uploadImage, kind speakers | partners) and the record names
   its address, and a day, tier or group that is needed is made the way the console makes one ("Day 1", "Sponsors",
   "Speakers"). The server's checks are the checks: a value it refuses comes back with its own sentence, shown under
   the field it names (err.field). The few checks made here first are the console's own (a name, a start time, an
   e-mail that is one), so a wrong value costs no request.

   The page follows at once. After every add, change, delete or move the editor draws Content into the page again
   (RevampTemplateUI.redrawRecords: its own path, the one that runs as a site opens), so the new speaker is on the
   canvas without a reload; a section for a kind that had none is added exactly as on opening (the server adds the
   same one to the saved site: functions/lib/site-records.js addSections); and the saved site is brought up to date
   as the console does after a change.

   Access is the server's. A Viewer sees the lists with nothing to press and the server's sentence for why; anybody
   whose write the server refuses (403) is told in its words and the panel stays read-only for that visit; a list this
   person may not read says the server's reason in its place.

   What a non-technical person needs first is asked first (speaker: name, designation, company, photo; sponsor: name,
   logo, tier, link; session: title, day, time, speakers; FAQ: question, answer); the rest is under "More details".
   Bulk import, paste a list, the library, priorities and drag between groups stay in the console: "Open full Content".

   Also loads in Node (module.exports) for functions/lib/editor-content.test.js: everything above `draw` needs no page. */
(function (root) {
  'use strict';

  /* ---------- the four lists ----------
     kind      the kind of record a site's list shows (templates/_shared/rv-records.js KINDS)
     res       the console resource of its records; groupRes / gid: the resource of what groups them and the field
               that names the group (a speaker group, an agenda day, a sponsor tier)
     uses      every resource the tab reads, its own first
     section   Settings › Access section (auth.js sectionOk): a tab of a section this person was not given is not shown */
  var TABS = {
    speakers: { id: 'speakers', label: 'Speakers', kind: 'speakers', res: 'speakers', groupRes: 'speaker-groups', gid: 'groupId', uses: ['speakers', 'speaker-groups'],
      one: 'speaker', many: 'speakers', group: 'group', firstGroup: 'Speakers', picture: 'photoUrl', upload: 'speakers', status: true, moves: true,
      route: 'content/speakers', section: 'speakers', title: 'name' },
    agenda: { id: 'agenda', label: 'Agenda', kind: 'sessions', res: 'sessions', groupRes: 'agenda-groups', gid: 'groupId', uses: ['sessions', 'agenda-groups', 'speakers'],
      one: 'session', many: 'sessions', group: 'day', firstGroup: 'Day 1', status: false, moves: false,
      route: 'content/agenda', section: 'agenda', title: 'title' },
    sponsors: { id: 'sponsors', label: 'Sponsors', kind: 'partners', res: 'partners', groupRes: 'partner-tiers', gid: 'tierId', uses: ['partners', 'partner-tiers'],
      one: 'sponsor', many: 'sponsors', group: 'tier', firstGroup: 'Sponsors', picture: 'logoUrl', upload: 'partners', status: true, moves: true,
      route: 'content/sponsors', section: 'sponsors', title: 'name' },
    faqs: { id: 'faqs', label: 'FAQs', kind: 'faq', res: 'faqs', groupRes: '', gid: '', uses: ['faqs'],
      one: 'FAQ', many: 'FAQs', group: '', firstGroup: '', status: false, moves: true,
      route: 'content/faq', section: 'content', title: 'question' }
  };
  var ORDER = ['speakers', 'agenda', 'sponsors', 'faqs'];
  var ALIAS = { speakers: 'speakers', speaker: 'speakers', agenda: 'agenda', sessions: 'agenda', session: 'agenda', sponsors: 'sponsors', sponsor: 'sponsors',
    partners: 'sponsors', partner: 'sponsors', faqs: 'faqs', faq: 'faqs' };
  /* the tab a name leads to ('' for none): a tab's own id, the event rail's item, or the kind of record on the page */
  function tabOf(name) { return ALIAS[String(name == null ? '' : name).toLowerCase()] || ''; }

  /* the kinds of session the console offers (edit-event.html KINDS), in its order */
  var SESSION_KINDS = [['session', 'Session'], ['keynote', 'Keynote'], ['panel', 'Panel'], ['fireside', 'Fireside chat'], ['workshop', 'Workshop'], ['awards', 'Awards'],
    ['break', 'Break'], ['networking', 'Networking'], ['lunch', 'Lunch']];
  /* a speaker's or sponsor's status, in the console's words: only Confirmed ones are on the site (RevampRecords.isOnSite) */
  var STATUSES = [['confirmed', 'Confirmed — shown on the site'], ['invited', 'Invited — not on the site'], ['tentative', 'Tentative — not on the site']];
  /* what the server says to a Viewer who tries to change something (functions/lib/access-control.js refusedSentence;
     the test keeps the two the same). Said before anything is pressed, so nobody types a speaker in for nothing. */
  var VIEWER_LINE = 'You have view-only access (Viewer), so this can\'t be changed from your account. Ask an admin if you need Editor access.';
  var NEW = '__new';

  /* ---------- small things ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function str(v) { return String(v == null ? '' : v).trim(); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  /* the console's own order: by `order`, then the one made first, then by id (edit-event.html byOrder) */
  function orderOf(x) { return x && typeof x.order === 'number' && isFinite(x.order) ? x.order : 0; }
  function byOrder(a, b) {
    return (orderOf(a) - orderOf(b)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id || '').localeCompare(String(b.id || ''));
  }
  /* the order for a record added after everything in list (edit-event.html nextOrder) */
  function nextOrder(list) {
    var max = -1;
    (list || []).forEach(function (x) { if (x && typeof x.order === 'number' && isFinite(x.order) && x.order > max) max = x.order; });
    return max + 1;
  }
  /* the console's checks, word for word in what they accept (edit-event.html isEmail, isPhone, cleanWebUrl) */
  function isEmail(v) { return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(str(v)); }
  function isPhone(v) { return /^\+?\d{7,15}$/.test(String(v || '').replace(/[\s\-()]/g, '')); }
  /* a web address as it is stored: host and path, no scheme, no trailing slash; null for anything that is not one */
  function cleanWebUrl(v) {
    var s = str(v);
    if (!s) return '';
    s = s.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(:\d{1,5})?([\/?#]\S*)?$/i.test(s) ? s : null;
  }
  function mins(hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    return m && +m[1] < 24 && +m[2] < 60 ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function addMins(hhmm, n) {
    var x = mins(hhmm);
    if (x == null) return '';
    var t = (x + n) % 1440;
    return (t / 60 < 10 ? '0' : '') + Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60);
  }
  /* The time an event starts at, from its Starts ("2027-02-18T10:00" -> "10:00"), where the first session of a day
     begins; '' when it has none: a date alone, or midnight, which is what a date typed without a time becomes. Read
     as it is written, as the console's Basics box shows it (never moved to another time zone). The console's own
     session dialog has the same rule (edit-event.html agStartClock). */
  function startClock(v) {
    var m = /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):([0-5]\d)/.exec(str(v).trim());
    var t = m ? m[1] + ':' + m[2] : '';
    return t === '00:00' ? '' : t;
  }
  /* "09:30" -> "9:30 AM" (templates/_shared/rv-records.js clockLabel, as the page shows it) */
  function clock(v) {
    var x = mins(v);
    if (x == null) return str(v);
    var h = Math.floor(x / 60), m = x % 60;
    return ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* "2027-06-22" -> "22 Jun 2027" ('' for anything else) */
  function dayWords(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function initials(name) {
    var parts = str(name).split(/\s+/).filter(Boolean);
    return ((parts[0] || '').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
  }
  function onSite(r) { var s = r && r.status; return s == null || s === '' || s === 'confirmed'; }
  function oneLine(s, n) { s = str(s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /* ---------- the lists as the panel shows them ----------
     lists: { <resource>: [record] } as GET /api/event/<resource> gives them. */
  function groupsOf(tab, lists) { var T = TABS[tab]; return T && T.groupRes ? ((lists && lists[T.groupRes]) || []).slice().sort(byOrder) : []; }
  function itemsOf(tab, lists) { var T = TABS[tab]; return T ? ((lists && lists[T.res]) || []).slice().sort(byOrder) : []; }
  function groupLabel(tab, g) {
    if (!g) return '';
    var name = str(g.name) || ('Untitled ' + TABS[tab].group);
    return tab === 'agenda' && dayWords(g.date) ? name + ' — ' + dayWords(g.date) : name;
  }
  /* A record can name a group that is not there any more (edit-event.html markLoose): it is listed last, under no
     heading, never left out. Sessions come in the page's order: by day, then by start time. */
  function rowsOf(tab, lists) {
    var T = TABS[tab];
    if (!T) return [];
    var groups = groupsOf(tab, lists), items = itemsOf(tab, lists), at = {}, byId = {};
    groups.forEach(function (g, i) { at[g.id] = i; byId[g.id] = g; });
    function place(r) { return T.gid && r[T.gid] in at ? at[r[T.gid]] : 9999; }
    var sorted = items.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
      return (place(a.r) - place(b.r)) || (tab === 'agenda' ? String(a.r.start || '').localeCompare(String(b.r.start || '')) : 0) || (a.i - b.i);
    });
    var people = {};
    if (tab === 'agenda') ((lists && lists.speakers) || []).forEach(function (p) { people[p.id] = p; });
    var headed = groups.length > 1 || (tab === 'agenda' && groups.length > 0);
    return sorted.map(function (x, n) {
      var r = x.r, g = T.gid ? byId[r[T.gid]] : null, row = { id: String(r.id), gid: g ? String(g.id) : '', group: headed && g ? groupLabel(tab, g) : '', off: false, pos: n };
      if (tab === 'speakers') {
        row.title = str(r.name) || 'Unnamed ' + T.one;
        row.line = [str(r.desig), str(r.comp)].filter(Boolean).join(' · ');
        row.thumb = { url: r.photoUrl || '', text: initials(r.name), shape: 'face' };
        row.off = !onSite(r);
      } else if (tab === 'sponsors') {
        row.title = str(r.name) || 'Unnamed sponsor';
        row.line = [!headed && g ? str(g.name) : '', str(r.url)].filter(Boolean).join(' · ');
        row.thumb = { url: r.logoUrl || '', text: initials(r.name), shape: 'logo' };
        row.off = !onSite(r);
      } else if (tab === 'agenda') {
        var names = (r.speakerIds || []).map(function (id) { return people[id] && str(people[id].name); }).filter(Boolean);
        row.title = str(r.title) || 'Untitled session';
        row.line = [[clock(r.start), clock(r.end)].filter(Boolean).join(' – '), names.join(', ')].filter(Boolean).join(' · ');
        row.thumb = { url: '', text: clock(r.start) || '—', shape: 'time' };
      } else {
        row.title = str(r.question) || 'Untitled question';
        row.line = oneLine(r.answer, 90);
        row.thumb = null;
      }
      return row;
    });
  }
  /* "2 of 5 speakers are Invited or Tentative: not on the site" ('' when everyone is on it) */
  function offLine(tab, lists) {
    var T = TABS[tab];
    if (!T || !T.status) return '';
    var items = itemsOf(tab, lists), off = items.filter(function (r) { return !onSite(r); }).length;
    if (!off) return '';
    return (off === items.length ? (off === 1 ? 'The ' + T.one + ' is' : 'All ' + off + ' ' + T.many + ' are') : off + ' of ' + items.length + ' ' + T.many + (off === 1 ? ' is' : ' are')) +
      ' Invited or Tentative: only Confirmed ' + T.many + ' are on the site.';
  }

  /* ---------- a record in the form ----------
     The form's values, by the names its fields carry. A new record starts as the console starts one (edit-event.html
     blank()): Confirmed, Normal priority, a session after the day's last one, and a day's first session when the
     event starts (9:00 when the event has no start time). opts: { eventStart: the event's Starts, 'YYYY-MM-DDTHH:MM' } */
  function blank(tab, lists, opts) {
    var groups = groupsOf(tab, lists), first = groups[0] ? String(groups[0].id) : NEW;
    if (tab === 'speakers') return { name: '', desig: '', comp: '', photoUrl: '', group: first, newGroup: groups.length ? '' : TABS.speakers.firstGroup, status: 'confirmed', li: '', bio: '', email: '', phone: '' };
    if (tab === 'sponsors') return { name: '', url: '', logoUrl: '', group: first, newGroup: groups.length ? '' : TABS.sponsors.firstGroup, status: 'confirmed', contact: '', email: '', phone: '', note: '' };
    if (tab === 'agenda') {
      var last = groups.length ? itemsOf(tab, lists).filter(function (s) { return String(s.groupId) === first; }).sort(function (a, b) { return String(a.start || '').localeCompare(String(b.start || '')); }).slice(-1)[0] : null;
      var start = last && mins(last.end) != null ? last.end : (startClock(opts && opts.eventStart) || '09:00');
      return { title: '', group: first, newGroup: groups.length ? '' : TABS.agenda.firstGroup, newDate: groups.length ? '' : str(opts && opts.eventStart).slice(0, 10),
        start: start, end: addMins(start, 45), speakerIds: [], kind: 'session', room: '', desc: '' };
    }
    return { question: '', answer: '' };
  }
  /* a stored record as the form's values */
  function valuesOf(tab, r, lists) {
    var T = TABS[tab], v = blank(tab, lists, null), known = {};
    groupsOf(tab, lists).forEach(function (g) { known[g.id] = 1; });
    Object.keys(v).forEach(function (k) { if (r[k] != null && k !== 'group' && k !== 'newGroup' && k !== 'newDate') v[k] = Array.isArray(r[k]) ? r[k].slice() : r[k]; });
    /* a record whose group is not there any more stays "not in a group" until one is picked (edit-event.html markLoose) */
    if (T.gid) { v.group = known[r[T.gid]] ? String(r[T.gid]) : ''; v.newGroup = ''; v.newDate = ''; }
    if (tab === 'agenda') {
      /* only the people still in the line-up, so saving drops an id nobody has any more (as the console does) */
      var have = {};
      ((lists && lists.speakers) || []).forEach(function (p) { have[p.id] = 1; });
      v.speakerIds = (r.speakerIds || []).filter(function (id) { return have[id]; });
    }
    return v;
  }
  /* what stops the form from being saved: [[field, message], …], in the console's words */
  function problems(tab, v) {
    var errs = [], T = TABS[tab];
    if (tab === 'speakers') {
      if (!str(v.name)) errs.push(['name', 'Enter the ' + TABS.speakers.one + '’s name.']);
      if (str(v.email) && !isEmail(v.email)) errs.push(['email', 'This is not an email address. Check it, or leave it empty.']);
      if (str(v.li) && (cleanWebUrl(v.li) == null || !/(^|\.)linkedin\.com\//i.test(cleanWebUrl(v.li) + '/'))) errs.push(['li', 'Paste the link to a LinkedIn profile (linkedin.com/in/…), or leave it empty.']);
    } else if (tab === 'sponsors') {
      if (!str(v.name)) errs.push(['name', 'Enter the company’s name.']);
      if (cleanWebUrl(v.url) == null) errs.push(['url', 'This is not a web address. Use one like company.com, or leave it empty.']);
      if (str(v.email) && !isEmail(v.email)) errs.push(['email', 'This is not an email address. Check it, or leave it empty.']);
      if (str(v.phone) && !isPhone(v.phone)) errs.push(['phone', 'A phone number has 7 to 15 digits. Check it, or leave it empty.']);
    } else if (tab === 'agenda') {
      if (!str(v.title)) errs.push(['title', 'Enter a title for the session.']);
      if (mins(v.start) == null) errs.push(['start', 'Enter the time the session starts.']);
      else if (str(v.end) && mins(v.end) != null && mins(v.end) <= mins(v.start)) errs.push(['end', 'The end time has to be after ' + v.start + ' — or leave it empty.']);
    } else if (tab === 'faqs') {
      if (!str(v.question)) errs.push(['question', 'Enter the question.']);
    }
    if (T && T.gid && v.group === NEW && !str(v.newGroup)) errs.push(['newGroup', 'Name the new ' + T.group + '.']);
    return errs;
  }
  /* what the API stores for the form's values (the console's own field names: edit-event.html body()); gid: the group
     the record is in. A LinkedIn link keeps https:// as the page's link needs it; a sponsor's link is stored as the
     console stores it (host and path). */
  function bodyOf(tab, v, gid) {
    if (tab === 'speakers') {
      var li = cleanWebUrl(v.li);
      return { groupId: gid || null, name: str(v.name), desig: str(v.desig), comp: str(v.comp), photoUrl: v.photoUrl || null, status: v.status || 'confirmed',
        li: li ? 'https://' + li : '', bio: str(v.bio), email: str(v.email), phone: str(v.phone) };
    }
    if (tab === 'sponsors') {
      return { tierId: gid || null, name: str(v.name), url: cleanWebUrl(v.url) || '', logoUrl: v.logoUrl || null, status: v.status || 'confirmed',
        contact: str(v.contact), email: str(v.email), phone: str(v.phone), note: str(v.note) };
    }
    if (tab === 'agenda') {
      return { groupId: gid || null, title: str(v.title), start: str(v.start), end: str(v.end), kind: v.kind || 'session', speakerIds: (v.speakerIds || []).slice(),
        desc: str(v.desc), room: str(v.room) };
    }
    return { question: str(v.question), answer: str(v.answer) };
  }
  /* what a record made here gets besides the form's values, as one made in the console does: Normal priority (UX-068),
     and for a speaker the colour behind their initials */
  function createExtras(tab, colours) {
    if (tab === 'faqs') return {};
    var out = { weight: 'featured' };
    if (tab === 'speakers' && colours && colours.length) out.colour = colours[Math.floor(Math.random() * colours.length)];
    return out;
  }
  /* a group made on the way: its name, its place after the others, and what the console gives one (a day's date, a
     tier's priority). An existing group of that name is used instead (edit-event.html makeDraftGroups): -> { id } | { body } */
  function groupFor(tab, v, lists) {
    var T = TABS[tab], groups = groupsOf(tab, lists);
    if (!T.gid) return { id: '' };
    if (v.group !== NEW) return { id: v.group || '' };
    var name = str(v.newGroup), same = groups.filter(function (g) { return str(g.name).toLowerCase() === name.toLowerCase(); })[0];
    if (same) return { id: String(same.id) };
    var body = { name: name, order: nextOrder(groups) };
    if (tab === 'agenda') body.date = str(v.newDate);
    if (tab === 'sponsors') body.weight = 'featured';
    return { body: body };
  }
  /* One place up or down among the records of its own group, as the list shows them: the two change places in the
     event's one order and every record whose place is no longer its stored `order` is written (edit-event.html
     orderWrites). -> { list: the records in the new order, writes: [{ id, order }] }, or null when it cannot move */
  function movePlan(tab, lists, id, by) {
    var T = TABS[tab];
    if (!T || !T.moves) return null;
    var flat = itemsOf(tab, lists), rows = rowsOf(tab, lists), at = -1;
    rows.forEach(function (r, i) { if (r.id === String(id)) at = i; });
    var other = rows[at + by];
    if (at === -1 || !other || other.gid !== rows[at].gid) return null;
    var a = -1, b = -1;
    flat.forEach(function (r, i) { if (String(r.id) === rows[at].id) a = i; if (String(r.id) === other.id) b = i; });
    if (a === -1 || b === -1) return null;
    var list = flat.slice(), held = list[a];
    list[a] = list[b]; list[b] = held;
    var writes = [];
    list.forEach(function (r, i) { if (r.order !== i) writes.push({ id: String(r.id), order: i }); });
    return { list: list.map(function (r, i) { var c = {}; for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k]; c.order = i; return c; }), writes: writes };
  }

  /* ---------- what is said ---------- */
  /* why something was not done, for a person: RevampCore.errText when the page has it (the console's own words for a
     lost connection or sign-in), else the server's sentence */
  function whyNot(err, core) {
    if (core && typeof core.errText === 'function') return core.errText(err);
    return (err && err.message) || 'That could not be done. Please try again.';
  }
  function refused(err) { return !!err && err.status === 403; }
  /* after a change: what was done, and where it shows. out: redrawRecords' answer (null when the page could not follow) */
  function doneLine(tab, verb, name, out, off) {
    var T = TABS[tab], what = name ? '“' + oneLine(name, 60) + '”' : cap(T.one), line = what + ' ' + verb + '.';
    if (verb === 'deleted') return line + (out && out.drawn ? ' It is off the page now.' : '');
    if (off) return line + ' Not on the page: only Confirmed ' + T.many + ' are on the site.';
    if (!out) return line + ' Reload the editor to see it on the page.';
    if (out.imported) return line + ' This site was imported with its own ' + T.many + ', so the page keeps showing those.';
    if (out.added && out.added.indexOf(T.kind) !== -1) return line + ' A section for your ' + T.many + ' was added to the page and to your saved site.';
    if (!out.placed || !out.placed[T.kind]) return line + ' This page has no section for ' + T.many + ': add one with Add section.';
    return line + ' It is on the page now.';
  }
  /* the delete question, in the row itself */
  function askLine(tab, name) {
    var T = TABS[tab];
    return 'Delete “' + oneLine(name, 60) + '”? ' + (tab === 'speakers' ? 'This ' + T.one + ' leaves the page, Content and the sessions they ' + (T.one === 'speaker' ? 'speak in.' : 'are in.')
      : 'This ' + T.one + ' leaves the page and Content.') + ' This cannot be undone.';
  }

  /* ---------- the panel's pieces, as HTML ---------- */
  var ICON = {
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    up: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    bin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    back: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'
  };
  /* a picture's address inside a style attribute: never anything but an address this app made or an http(s) one */
  function cssUrl(u) {
    u = String(u || '').replace(/["'()\\\s]/g, function (c) { return '%' + ('0' + c.charCodeAt(0).toString(16)).slice(-2); });
    return /^(https?:\/\/|\/|blob:)/i.test(u) ? 'url(&quot;' + esc(u) + '&quot;)' : '';
  }
  function thumbHtml(t) {
    if (!t) return '';
    var cls = 'ecp-thumb' + (t.shape === 'logo' ? ' is-logo' : t.shape === 'time' ? ' is-time' : ''), pic = t.url ? cssUrl(t.url) : '';
    return '<span class="' + cls + '"' + (pic ? ' style="background-image:' + pic + '"' : '') + ' aria-hidden="true">' + (pic ? '' : esc(t.text || '')) + '</span>';
  }
  function tabsHtml(tab, shown, counts) {
    return '<div class="ecp-tabs" role="tablist" aria-label="What to change">' + shown.map(function (id) {
      var n = counts && counts[id] != null ? '<small>' + counts[id] + '</small>' : '';
      return '<button type="button" role="tab" data-ecp-tab="' + id + '" aria-selected="' + (id === tab ? 'true' : 'false') + '">' + TABS[id].label + n + '</button>';
    }).join('') + '</div>';
  }
  /* o: { readOnly, asking: id, busy } */
  function listHtml(tab, lists, o) {
    o = o || {};
    var T = TABS[tab], rows = rowsOf(tab, lists), html = '', group = null;
    if (!rows.length) {
      return '<div class="ecp-empty"><b>No ' + T.many + ' yet</b>' + (o.readOnly ? 'Nothing has been added.' : 'Add the first one: it shows on the page as soon as it is saved.') + '</div>';
    }
    rows.forEach(function (r, i) {
      if (r.group !== group && r.group) html += '<li class="ecp-group" role="presentation">' + esc(r.group) + '</li>';
      group = r.group;
      var words = '<span class="ecp-words"><b>' + esc(r.title) + '</b>' + (r.line ? '<span>' + esc(r.line) + '</span>' : '') +
        (r.off ? '<em class="ecp-off">Not on the site</em>' : '') + '</span>';
      if (o.asking === r.id) {
        html += '<li class="ecp-row" data-ecp-row="' + esc(r.id) + '"><div class="ecp-ask" role="alertdialog" aria-label="Delete this ' + T.one + '?"><span>' + esc(askLine(tab, r.title)) + '</span>' +
          '<div><button type="button" class="btn btn-danger btn-sm" data-ecp-del-yes="' + esc(r.id) + '"' + (o.busy ? ' disabled' : '') + '>' + (o.busy ? 'Deleting…' : 'Delete') + '</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-ecp-del-no' + (o.busy ? ' disabled' : '') + '>Keep</button></div></div></li>';
        return;
      }
      if (o.readOnly) { html += '<li class="ecp-row" data-ecp-row="' + esc(r.id) + '"><span class="ecp-open">' + thumbHtml(r.thumb) + words + '</span></li>'; return; }
      var prev = rows[i - 1], next = rows[i + 1], dis = o.busy ? ' disabled' : '';
      var moves = T.moves ? '<button type="button" data-ecp-move="-1" data-id="' + esc(r.id) + '" title="Move up" aria-label="Move ' + esc(r.title) + ' up"' + (prev && prev.gid === r.gid && !o.busy ? '' : ' disabled') + '>' + ICON.up + '</button>' +
        '<button type="button" data-ecp-move="1" data-id="' + esc(r.id) + '" title="Move down" aria-label="Move ' + esc(r.title) + ' down"' + (next && next.gid === r.gid && !o.busy ? '' : ' disabled') + '>' + ICON.down + '</button>' : '';
      html += '<li class="ecp-row" data-ecp-row="' + esc(r.id) + '"><button type="button" class="ecp-open" data-ecp-edit="' + esc(r.id) + '" title="Change this ' + T.one + '"' + dis + '>' + thumbHtml(r.thumb) + words + '</button>' +
        '<span class="ecp-acts">' + moves + '<button type="button" data-ecp-del="' + esc(r.id) + '" title="Delete" aria-label="Delete ' + esc(r.title) + '"' + dis + '>' + ICON.bin + '</button></span></li>';
    });
    return '<ul class="ecp-list">' + html + '</ul>';
  }
  function field(name, label, control, errs, hint) {
    var err = (errs || []).filter(function (e) { return e[0] === name; })[0];
    return '<div class="field"><label for="ecp-' + name + '">' + label + '</label>' + control +
      (err ? '<span class="ecp-err" role="alert">' + esc(err[1]) + '</span>' : hint ? '<span class="hint">' + esc(hint) + '</span>' : '') + '</div>';
  }
  function bad(name, errs) { return (errs || []).some(function (e) { return e[0] === name; }) ? ' is-bad" aria-invalid="true' : ''; }
  function text(name, v, errs, extra) {
    return '<input class="inp' + bad(name, errs) + '" id="ecp-' + name + '" data-f="' + name + '" type="text" value="' + esc(v[name]) + '" autocomplete="off"' + (extra || '') + '>';
  }
  function area(name, v, errs, rows) {
    return '<textarea class="inp' + bad(name, errs) + '" id="ecp-' + name + '" data-f="' + name + '" rows="' + (rows || 3) + '">' + esc(v[name]) + '</textarea>';
  }
  function select(name, value, options) {
    return '<select class="inp" id="ecp-' + name + '" data-f="' + name + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  /* the group, day or tier a record is in: the ones there are, and "New …", which asks its name (and a day's date) */
  function groupPick(tab, v, lists, errs) {
    var T = TABS[tab], groups = groupsOf(tab, lists), html = '';
    if (!T.gid) return '';
    /* speakers and sponsors with no group yet: the first one is made by itself, as in the console, and nothing is asked */
    if (!groups.length && tab !== 'agenda') return '';
    if (groups.length) {
      var options = groups.map(function (g) { return [g.id, groupLabel(tab, g)]; });
      if (v.group === '') options.unshift(['', 'Not in a ' + T.group]);
      options.push([NEW, '+ New ' + T.group + '…']);
      html += field('group', cap(T.group), select('group', v.group, options), errs);
    }
    if (v.group === NEW) {
      var name = field('newGroup', groups.length ? 'New ' + T.group + '’s name' : cap(T.group), text('newGroup', v, errs), errs);
      html += tab === 'agenda' ? '<div class="ecp-two">' + name + field('newDate', 'Its date <span>(optional)</span>',
        '<input class="inp" id="ecp-newDate" data-f="newDate" type="date" value="' + esc(v.newDate) + '">', errs) + '</div>' : name;
    }
    return html;
  }
  /* f: { tab, id, v, errs, err, busy, more, preview (a new picture's address in this browser) }, o: { readOnly } */
  function formHtml(f, lists) {
    var T = TABS[f.tab], v = f.v, errs = f.errs || [], main = '', more = '';
    if (f.tab === 'speakers' || f.tab === 'sponsors') {
      var face = f.tab === 'speakers', pic = f.preview || v[T.picture] || '';
      var picture = '<div class="field"><label>' + (face ? 'Photo' : 'Logo') + ' <span>(optional)</span></label><div class="ecp-pic">' +
        thumbHtml({ url: pic, text: face ? initials(v.name) || '?' : 'Logo', shape: face ? 'face' : 'logo' }) +
        '<div><button type="button" class="btn btn-secondary btn-sm" data-ecp-pick>' + (pic ? 'Replace' : 'Choose a ' + (face ? 'photo' : 'logo')) + '</button>' +
        (pic ? '<button type="button" class="btn btn-ghost btn-sm" data-ecp-unpick>Remove</button>' : '') + '</div></div>' +
        '<input type="file" data-ecp-file accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden>' +
        ((errs.filter(function (e) { return e[0] === T.picture; })[0]) ? '<span class="ecp-err" role="alert">' + esc(errs.filter(function (e) { return e[0] === T.picture; })[0][1]) + '</span>' : '') + '</div>';
      if (face) {
        main = field('name', 'Name', text('name', v, errs), errs) + field('desig', 'Designation <span>(optional)</span>', text('desig', v, errs), errs) +
          field('comp', 'Company <span>(optional)</span>', text('comp', v, errs), errs) + picture;
        more = field('status', 'Status', select('status', v.status || 'confirmed', STATUSES), errs) + groupPick('speakers', v, lists, errs) +
          field('li', 'LinkedIn', text('li', v, errs, ' placeholder="linkedin.com/in/…"'), errs) + field('bio', 'About', area('bio', v, errs, 4), errs, 'Shown when a visitor opens the ' + TABS.speakers.one + '.') +
          field('email', 'Email', text('email', v, errs), errs, 'For your team only: never shown on the site.') + field('phone', 'Phone', text('phone', v, errs), errs);
      } else {
        main = field('name', 'Company name', text('name', v, errs), errs) + picture + groupPick('sponsors', v, lists, errs) +
          field('url', 'Link <span>(optional)</span>', text('url', v, errs, ' placeholder="company.com"'), errs, 'Where the logo leads when a visitor clicks it.');
        more = field('status', 'Status', select('status', v.status || 'confirmed', STATUSES), errs) + field('contact', 'Contact person', text('contact', v, errs), errs, 'For your team only: never shown on the site.') +
          field('email', 'Email', text('email', v, errs), errs) + field('phone', 'Phone', text('phone', v, errs), errs) + field('note', 'Note', area('note', v, errs, 3), errs);
      }
    } else if (f.tab === 'agenda') {
      var people = ((lists && lists.speakers) || []).slice().sort(byOrder), picked = {};
      (v.speakerIds || []).forEach(function (id) { picked[id] = 1; });
      var who = people.length ? '<div class="ecp-people" role="group" aria-label="Speakers of this session">' + people.map(function (p) {
        return '<label><input type="checkbox" data-ecp-person value="' + esc(p.id) + '"' + (picked[p.id] ? ' checked' : '') + '><span>' + esc(str(p.name) || 'Unnamed ' + TABS.speakers.one) +
          (str(p.comp) ? ' <small>' + esc(str(p.comp)) + '</small>' : '') + (onSite(p) ? '' : ' <small>· not on the site</small>') + '</span></label>';
      }).join('') + '</div>' : '<span class="hint">No ' + TABS.speakers.many + ' yet. Add them in the ' + TABS.speakers.label + ' tab, then pick them here.</span>';
      main = field('title', 'Title', text('title', v, errs), errs) + groupPick('agenda', v, lists, errs) +
        '<div class="ecp-two">' + field('start', 'Starts', '<input class="inp' + bad('start', errs) + '" id="ecp-start" data-f="start" type="time" value="' + esc(v.start) + '">', errs) +
        field('end', 'Ends <span>(optional)</span>', '<input class="inp' + bad('end', errs) + '" id="ecp-end" data-f="end" type="time" value="' + esc(v.end) + '">', errs) + '</div>' +
        '<div class="field"><label>Speakers <span>(optional)</span></label>' + who + '</div>';
      more = field('kind', 'Type', select('kind', v.kind || 'session', SESSION_KINDS), errs) + field('room', 'Room or hall', text('room', v, errs), errs) +
        field('desc', 'What it covers', area('desc', v, errs, 4), errs);
    } else {
      main = field('question', 'Question', text('question', v, errs), errs) + field('answer', 'Answer', area('answer', v, errs, 6), errs);
    }
    var moreOpen = f.more || errs.some(function (e) { return more.indexOf('data-f="' + e[0] + '"') !== -1; });
    return '<button type="button" class="ecp-back" data-ecp-back>' + ICON.back + ' All ' + T.many + '</button>' +
      '<form class="ecp-form" data-ecp-form novalidate><h4>' + (f.id ? 'Change this ' + T.one : 'Add a ' + T.one) + '</h4>' + main +
      (more ? '<details class="ecp-more"' + (moreOpen ? ' open' : '') + '><summary>More details</summary><div>' + more + '</div></details>' : '') +
      (f.err ? '<div class="ecp-note is-bad" role="alert">' + esc(f.err) + '</div>' : '') +
      '<div class="ecp-save"><button type="submit" class="btn btn-primary btn-sm"' + (f.busy ? ' disabled' : '') + '>' + (f.busy ? esc(f.busy) : f.id ? 'Save' : 'Add ' + T.one) + '</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-ecp-back' + (f.busy ? ' disabled' : '') + '>Cancel</button>' +
      (f.id ? '<button type="button" class="btn btn-ghost btn-sm ecp-del" data-ecp-del-form' + (f.busy ? ' disabled' : '') + '>Delete</button>' : '') + '</div></form>';
  }

  /* ---------- the panel on the page ---------- */
  var ctx = null;                   // { eventId, body, panel, openPanel, closePanel }
  var st = { tab: 'speakers', lists: {}, read: {}, loading: {}, failed: {}, form: null, asking: '', busy: false, said: null, readOnly: '', eventStart: '', leftFor: '' };
  function core() { return root.RevampCore || null; }
  function ui() { var U = root.RevampTemplateUI; return U && typeof U.redrawRecords === 'function' ? U : null; }
  function ready() { return !!(ctx && ctx.body && ctx.eventId && core()); }
  function handles(name) { return ready() && !!tabOf(name); }
  function shownTabs() {
    var A = root.RevampAuth;
    return ORDER.filter(function (id) { return !(A && typeof A.sectionOk === 'function') || A.sectionOk(TABS[id].section) !== false; });
  }
  function viewer() {
    var d = root.document && root.document.documentElement;
    return !!d && d.getAttribute('data-rv-role') === 'viewer';
  }
  function readOnlyLine() { return st.readOnly || (viewer() ? VIEWER_LINE : ''); }
  function say(text, kind) { st.said = text ? { text: text, kind: kind || 'ok' } : null; }
  function fullHref(tab) {
    var href = '/edit-event.html?event=' + encodeURIComponent(ctx.eventId) + '#' + TABS[tab].route, A = root.RevampAuth;
    return A && typeof A.urlOk === 'function' && !A.urlOk(href) ? '' : href;
  }

  /* the tab's lists, read from the server (always afresh: Content may have changed in the console meanwhile) */
  function load(tab) {
    var C = core(), T = TABS[tab];
    if (!C || !T) return Promise.resolve(false);
    if (st.loading[tab]) return st.loading[tab];
    var job = Promise.all(T.uses.map(function (res) { return C.fetchSub(res, ctx.eventId); })).then(function (got) {
      T.uses.forEach(function (res, i) { st.lists[res] = got[i] || []; });
      st.read[tab] = true; st.failed[tab] = '';
      return true;
    }, function (err) {
      st.failed[tab] = whyNot(err, C);
      return false;
    }).then(function (ok) {
      st.loading[tab] = null;
      if (st.form && !st.form.busy) readForm();          // what is being typed stays as typed
      draw();
      return ok;
    });
    st.loading[tab] = job;
    return job;
  }
  /* An award's speakers are its jury, and the event console's Content says so ("Jury", "Add a jury member"): the
     panel says the same, so one list is not called two things. The words of the Speakers tab are the only thing that
     changes: the records, their addresses and the tab's id stay "speakers". */
  var SPEAKER_WORDS = { label: 'Speakers', one: 'speaker', many: 'speakers', firstGroup: 'Speakers' };
  var JURY_WORDS = { label: 'Jury', one: 'jury member', many: 'jury members', firstGroup: 'Jury' };
  function isAward(ev) { return str(ev && ev.category).toLowerCase() === 'awards'; }
  function setAward(on) {
    var words = on ? JURY_WORDS : SPEAKER_WORDS, k;
    for (k in words) if (Object.prototype.hasOwnProperty.call(words, k)) TABS.speakers[k] = words[k];
    st.award = !!on;
  }
  /* what the panel needs of the event itself, asked once and never needed: when it starts, for the date and the
     time of a first agenda day's first session (as the console offers them), and whether it is an award */
  function eventFacts() {
    var C = core();
    if (st.eventStart !== '' || !C || typeof C.fetchEvent !== 'function') return;
    st.eventStart = null;
    C.fetchEvent(ctx.eventId).then(function (ev) {
      st.eventStart = str(ev && ev.start) || null;
      if (isAward(ev) === !!st.award) return;
      setAward(isAward(ev));
      if (!st.form) draw();          // a form being filled in is not drawn again under the person: its words follow at the next step
    }, function () { st.eventStart = null; });
  }

  function draw() {
    if (!ready()) return;
    var tab = st.tab, T = TABS[tab], body = ctx.body, shown = shownTabs(), ro = readOnlyLine(), html;
    if (st.form) {
      html = formHtml(st.form, st.lists);
    } else {
      var counts = {};
      shown.forEach(function (id) { if (st.read[id]) counts[id] = itemsOf(id, st.lists).length; });
      html = tabsHtml(tab, shown, counts);
      if (st.said) html += '<div class="ecp-note is-' + (st.said.kind === 'bad' ? 'bad' : 'ok') + '" role="status">' + esc(st.said.text) + '</div>';
      if (ro) html += '<div class="ecp-note" role="note">' + esc(ro) + '</div>';
      if (!st.read[tab] && st.failed[tab]) {
        html += '<div class="ecp-note is-bad" role="alert">' + esc(cap(T.many) + ' could not be loaded. ' + st.failed[tab]) + ' <button type="button" data-ecp-retry>Try again</button></div>';
      } else if (!st.read[tab]) {
        html += '<div class="ecp-loading" role="status">Loading ' + T.many + '…</div>';
      } else {
        if (!ro) html += '<button type="button" class="btn btn-primary btn-sm ecp-add" data-ecp-add' + (st.busy ? ' disabled' : '') + '>' + ICON.plus + ' Add ' + T.one + '</button>';
        var off = offLine(tab, st.lists);
        if (off) html += '<div class="ecp-note" role="note">' + esc(off) + '</div>';
        html += listHtml(tab, st.lists, { readOnly: !!ro, asking: st.asking, busy: st.busy });
      }
      var href = fullHref(tab);
      if (href) {
        html += '<div class="ecp-foot">Many at once, a pasted list, the library and priorities: <a href="' + esc(href) + '" target="_blank" rel="noopener" data-ecp-full>Open full Content ↗</a></div>';
      }
    }
    body.innerHTML = html;
    markRail();
  }
  /* the event rail's item of the tab that is open, marked while the panel shows it */
  function markRail() {
    var d = root.document;
    if (!d || !d.querySelectorAll) return;
    var open = !!(ctx && ctx.panel && !ctx.panel.hidden);
    Array.prototype.forEach.call(d.querySelectorAll('#global-rail .rail-item[data-section]'), function (item) {
      var on = open && !!TABS[item.getAttribute('data-section')] && item.getAttribute('data-section') === st.tab;
      if (on) item.setAttribute('data-ecp-open', ''); else item.removeAttribute('data-ecp-open');
    });
  }
  function focusFirst() {
    var el = ctx && ctx.body && ctx.body.querySelector ? ctx.body.querySelector('[data-ecp-form] .inp') : null;
    if (el && typeof el.focus === 'function') { try { el.focus(); } catch (e) { /* not focusable just now */ } }
  }

  /* ---------- the form ---------- */
  function openForm(tab, id) {
    var rec = id ? itemsOf(tab, st.lists).filter(function (r) { return String(r.id) === String(id); })[0] : null;
    if (id && !rec) { say('That ' + TABS[tab].one + ' is not in Content any more.', 'bad'); st.form = null; draw(); return; }
    st.form = { tab: tab, id: rec ? String(rec.id) : '', v: rec ? valuesOf(tab, rec, st.lists) : blank(tab, st.lists, { eventStart: st.eventStart || '' }), errs: [], err: '', busy: '', more: false, file: null, preview: '' };
    st.form.was = JSON.stringify(st.form.v);
    st.asking = ''; say('');
    draw();
    focusFirst();
  }
  function dropPreview(f) {
    if (f && f.preview && root.URL && root.URL.revokeObjectURL) { try { root.URL.revokeObjectURL(f.preview); } catch (e) { /* gone already */ } }
    if (f) { f.preview = ''; f.file = null; }
  }
  function closeForm() { dropPreview(st.form); st.form = null; draw(); }
  /* what is typed, read from the fields into the form's values (before every redraw of the form, and before a save) */
  function readForm() {
    var f = st.form, body = ctx && ctx.body;
    if (!f || !body || !body.querySelectorAll) return;
    Array.prototype.forEach.call(body.querySelectorAll('[data-f]'), function (el) { f.v[el.getAttribute('data-f')] = el.value; });
    if (f.tab === 'agenda') {
      var boxes = body.querySelectorAll('[data-ecp-person]');
      if (boxes.length) f.v.speakerIds = Array.prototype.filter.call(boxes, function (b) { return b.checked; }).map(function (b) { return b.value; });
    }
    var more = body.querySelector('.ecp-more');
    if (more) f.more = !!more.open;
  }
  /* A photo is made smaller before it goes up when it is far larger than a card shows it (1200px on its longer side):
     a phone's 6 MB portrait is then a quick upload and a quick page. A logo, an SVG, a GIF and anything this browser
     cannot draw goes up as it is. -> Promise<Blob> */
  function fitPhoto(file) {
    var d = root.document;
    if (!d || !root.URL || !/^image\/(jpeg|png|webp)$/i.test(file.type || '')) return Promise.resolve(file);
    return new Promise(function (done) {
      var img = new root.Image(), url = root.URL.createObjectURL(file);
      function as(out) { try { root.URL.revokeObjectURL(url); } catch (e) { /* gone */ } done(out || file); }
      img.onerror = function () { as(null); };
      img.onload = function () {
        try {
          var max = 1200, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
          if (k >= 1) { as(null); return; }
          var c = d.createElement('canvas');
          c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          var type = /png/i.test(file.type) ? 'image/png' : 'image/jpeg';
          c.toBlob(function (blob) {
            if (!blob || blob.size >= file.size) { as(null); return; }
            try { as(new root.File([blob], String(file.name || 'photo').replace(/\.[A-Za-z0-9]+$/, '') + (type === 'image/png' ? '.png' : '.jpg'), { type: type })); } catch (e) { as(blob); }
          }, type, 0.9);
        } catch (e) { as(null); }
      };
      img.src = url;
    });
  }
  /* Saves the form: a group made on the way first, then the picture as a file, then the record itself. Each step
     that was done is kept in the form (the group's id, the picture's address), so a second try after a refusal
     repeats nothing. Resolves once the panel shows the outcome; never rejects. */
  function saveForm() {
    var f = st.form, C = core();
    if (!f || f.busy || !C) return Promise.resolve(false);
    readForm();
    f.errs = problems(f.tab, f.v); f.err = '';
    if (f.errs.length) { draw(); focusBad(); return Promise.resolve(false); }
    var T = TABS[f.tab], id = f.id, made = null;
    f.busy = id ? 'Saving…' : 'Adding…';
    draw();
    var group = groupFor(f.tab, f.v, st.lists);
    var step = group.body ? C.createSub(T.groupRes, ctx.eventId, group.body).then(function (res) {
      var g = {}; for (var k in group.body) g[k] = group.body[k];
      g.id = res.id;
      st.lists[T.groupRes] = (st.lists[T.groupRes] || []).concat([g]);
      f.v.group = String(res.id); f.v.newGroup = ''; f.v.newDate = '';
      return String(res.id);
    }) : Promise.resolve(group.id);
    return step.then(function (gid) {
      if (!f.file || !T.upload) return gid;
      return (T.picture === 'photoUrl' ? fitPhoto(f.file) : Promise.resolve(f.file)).then(function (file) {
        return C.uploadImage(ctx.eventId, T.upload, file);
      }).then(function (up) {
        f.v[T.picture] = up.url;
        dropPreview(f);
        return gid;
      }, function (err) {
        var e = new Error('The ' + (T.picture === 'photoUrl' ? 'photo' : 'logo') + ' could not be uploaded. ' + whyNot(err, C));
        e.status = err && err.status; e.field = T.picture;
        throw e;
      });
    }).then(function (gid) {
      var body = bodyOf(f.tab, f.v, gid);
      if (id) return C.updateSub(T.res, ctx.eventId, id, body).then(function () { made = body; made.id = id; });
      var extras = createExtras(f.tab, C.AV);
      for (var k in extras) body[k] = extras[k];
      body.order = nextOrder(st.lists[T.res]);
      return C.createSub(T.res, ctx.eventId, body).then(function (res) { made = body; made.id = res.id; made.createdAt = res.createdAt; });
    }).then(function () {
      var list = st.lists[T.res] || [];
      st.lists[T.res] = id ? list.map(function (r) { if (String(r.id) !== id) return r; var c = {}; for (var k in r) c[k] = r[k]; for (var j in made) c[j] = made[j]; return c; }) : list.concat([made]);
      var name = made[T.title], off = T.status && !onSite(made);
      st.form = null;
      say(cap(T.one) + ' saved. Updating the page…');
      draw();
      return follow({ kind: T.kind, id: String(made.id) }).then(function (out) {
        say(doneLine(f.tab, id ? 'saved' : 'added', name, out, off));
        draw();
        return true;
      });
    }).then(null, function (err) {
      if (root.console) console.warn('[editor-content] not saved:', err && err.status, err && err.message);
      f.busy = '';
      if (refused(err)) { st.readOnly = whyNot(err, C); dropPreview(f); st.form = null; say(''); draw(); return false; }
      var why = whyNot(err, C), fname = err && err.field ? formField(f.tab, err.field) : '';
      if (fname) { f.errs = [[fname, why]]; f.err = ''; } else f.err = 'Not saved. ' + why;
      draw(); focusBad();
      return false;
    });
  }
  /* the form's field for a field the server names (the group's id is the pick; a picture's field is its own) */
  function formField(tab, field) {
    var T = TABS[tab];
    if (field === T.gid) return 'group';
    return field;
  }
  function focusBad() {
    var el = ctx.body.querySelector ? ctx.body.querySelector('.inp.is-bad') : null;
    if (el && typeof el.focus === 'function') { try { el.focus(); } catch (e) { /* stays where it is */ } }
  }
  /* the page draws Content again (the editor's own path); -> its answer, or null when the editor could not be asked */
  function follow(reveal) {
    var U = ui();
    if (!U) return Promise.resolve(null);
    return Promise.resolve(U.redrawRecords({ reveal: reveal })).then(function (out) { return out || null; }, function () { return null; });
  }

  /* ---------- delete and move ---------- */
  function removeRecord(tab, id) {
    var C = core(), T = TABS[tab], rec = (st.lists[T.res] || []).filter(function (r) { return String(r.id) === String(id); })[0];
    if (!C || !rec || st.busy) return Promise.resolve(false);
    st.busy = true;
    draw();
    return C.deleteSub(T.res, ctx.eventId, id).then(function () {
      st.lists[T.res] = (st.lists[T.res] || []).filter(function (r) { return String(r.id) !== String(id); });
      /* the server took the speaker off their sessions too (functions/lib/api.js removeSpeaker) */
      if (tab === 'speakers' && st.lists.sessions) st.lists.sessions = st.lists.sessions.map(function (s) {
        if (!s.speakerIds || s.speakerIds.indexOf(id) === -1) return s;
        var c = {}; for (var k in s) c[k] = s[k];
        c.speakerIds = s.speakerIds.filter(function (x) { return x !== id; });
        return c;
      });
      st.busy = false; st.asking = ''; dropPreview(st.form); st.form = null;
      say(cap(T.one) + ' deleted. Updating the page…');
      draw();
      return follow({ kind: T.kind }).then(function (out) { say(doneLine(tab, 'deleted', rec[T.title], out, false)); draw(); return true; });
    }, function (err) {
      if (root.console) console.warn('[editor-content] not deleted:', err && err.status, err && err.message);
      st.busy = false; st.asking = '';
      if (refused(err)) { st.readOnly = whyNot(err, C); st.form = null; say(''); }
      else if (st.form) st.form.err = 'Not deleted. ' + whyNot(err, C);
      else say('Not deleted. ' + whyNot(err, C), 'bad');
      draw();
      return false;
    });
  }
  function moveRecord(tab, id, by) {
    var C = core(), T = TABS[tab], plan = movePlan(tab, st.lists, id, by);
    if (!C || !plan || st.busy) return Promise.resolve(false);
    var before = st.lists[T.res];
    st.lists[T.res] = plan.list;                 // shown at once; put back if the server does not take it
    st.busy = true; say('');
    draw();
    return Promise.all(plan.writes.map(function (w) { return C.updateSub(T.res, ctx.eventId, w.id, { order: w.order }); })).then(function () {
      st.busy = false;
      draw();
      refocus('[data-ecp-move="' + by + '"][data-id="' + String(id).replace(/["\\]/g, '\\$&') + '"]');
      return follow({ kind: T.kind, id: String(id) }).then(function () { return true; });
    }, function (err) {
      if (root.console) console.warn('[editor-content] order not saved:', err && err.status, err && err.message);
      st.busy = false;
      st.lists[T.res] = before;
      if (refused(err)) st.readOnly = whyNot(err, C); else say('The new order was not saved. ' + whyNot(err, C), 'bad');
      /* some of the writes may have landed: the list is read again, so nothing shows that is not stored */
      draw();
      return load(tab).then(function () { return false; });
    });
  }
  function refocus(sel) {
    var el = ctx.body.querySelector ? ctx.body.querySelector(sel) : null;
    if (el && !el.disabled && typeof el.focus === 'function') { try { el.focus(); } catch (e) { /* stays */ } }
  }

  /* ---------- opening ---------- */
  function showTab(tab, o) {
    o = o || {};
    if (st.form) { dropPreview(st.form); st.form = null; }
    st.tab = tab; st.asking = '';
    if (!o.keepSaid) say('');
    eventFacts();
    draw();
    return load(tab).then(function (ok) {
      if (!ok || st.tab !== tab) return ok;
      if (o.id && !readOnlyLine()) openForm(tab, o.id);
      else if (o.add && !readOnlyLine()) openForm(tab, '');
      else if (o.id) highlight(o.id);
      return ok;
    });
  }
  function highlight(id) {
    var row = ctx.body.querySelector ? ctx.body.querySelector('[data-ecp-row="' + String(id).replace(/["\\]/g, '\\$&') + '"]') : null;
    if (row && typeof row.scrollIntoView === 'function') { try { row.scrollIntoView({ block: 'center' }); } catch (e) { /* stays */ } }
  }
  /* open(kind?, { id, add }) -> true when the panel opened */
  function open(kind, o) {
    if (!ready()) return false;
    var shown = shownTabs(), tab = tabOf(kind) || st.tab;
    if (shown.indexOf(tab) === -1) tab = shown[0];
    if (!tab) return false;
    /* something typed into the form and not saved is not thrown away by a click elsewhere: the panel comes forward as it is */
    var keep = !!st.form && formDirty() && !(o && (o.id || o.add)) && tab === st.form.tab;
    st.shownFor = keep ? '' : tab;
    if (ctx.openPanel() === false) { st.shownFor = ''; return false; }
    st.shownFor = '';
    if (!keep) showTab(tab, o);
    return true;
  }
  function close() { if (ctx && ctx.closePanel) ctx.closePanel(); markRail(); }
  /* the editor has shown the panel (the tools row's button, or open() above): the tab is read again unless open() is
     doing so, or a form holds something typed */
  function panelShown() {
    if (!ready()) return;
    if (st.shownFor) { st.shownFor = ''; return; }
    if (st.form) { draw(); return; }
    var shown = shownTabs();
    if (shown.indexOf(st.tab) === -1) st.tab = shown[0] || st.tab;
    showTab(st.tab, {});
  }
  function formDirty() {
    var f = st.form;
    if (!f) return false;
    if (!f.busy) readForm();
    return !!f.file || JSON.stringify(f.v) !== f.was;
  }

  function onClick(e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    var hit;
    if ((hit = t.closest('[data-ecp-tab]'))) { showTab(hit.getAttribute('data-ecp-tab'), {}); return; }
    if (t.closest('[data-ecp-retry]')) { draw(); load(st.tab); return; }
    if (t.closest('[data-ecp-full]')) { st.leftFor = st.tab; return; }           // the link opens Content in another tab by itself
    if (t.closest('[data-ecp-add]')) { openForm(st.tab, ''); return; }
    if ((hit = t.closest('[data-ecp-edit]'))) { openForm(st.tab, hit.getAttribute('data-ecp-edit')); return; }
    if ((hit = t.closest('[data-ecp-move]'))) { moveRecord(st.tab, hit.getAttribute('data-id'), +hit.getAttribute('data-ecp-move')); return; }
    if ((hit = t.closest('[data-ecp-del]'))) { st.asking = hit.getAttribute('data-ecp-del'); say(''); draw(); refocus('[data-ecp-del-no]'); return; }
    if (t.closest('[data-ecp-del-no]')) { st.asking = ''; draw(); return; }
    if ((hit = t.closest('[data-ecp-del-yes]'))) { removeRecord(st.tab, hit.getAttribute('data-ecp-del-yes')); return; }
    if (!st.form) return;
    if (t.closest('[data-ecp-back]')) { closeForm(); return; }
    if (t.closest('[data-ecp-pick]')) { var input = ctx.body.querySelector('[data-ecp-file]'); if (input) input.click(); return; }
    if (t.closest('[data-ecp-unpick]')) { readForm(); dropPreview(st.form); st.form.v[TABS[st.form.tab].picture] = ''; draw(); return; }
    if (t.closest('[data-ecp-del-form]')) {
      /* asked in the list, on the record's own row, where the answer is one press away */
      var id = st.form.id, tab = st.form.tab;
      dropPreview(st.form); st.form = null; st.asking = id; say('');
      draw(); highlight(id); refocus('[data-ecp-del-no]');
      return;
    }
  }
  function onChange(e) {
    var t = e.target, f = st.form;
    if (!t || !f || !t.getAttribute) return;
    if (t.hasAttribute('data-ecp-file')) {
      var file = t.files && t.files[0];
      if (!file) return;
      readForm();
      dropPreview(f);
      f.file = file;
      f.preview = root.URL && root.URL.createObjectURL ? root.URL.createObjectURL(file) : '';
      f.errs = (f.errs || []).filter(function (x) { return x[0] !== TABS[f.tab].picture; });
      draw();
      return;
    }
    /* "New day…" shows its name and date; back to an existing one puts them away */
    if (t.getAttribute('data-f') === 'group') {
      readForm();
      if (f.v.group === NEW && !str(f.v.newGroup) && f.tab === 'agenda') f.v.newGroup = 'Day ' + (groupsOf('agenda', st.lists).length + 1);
      draw();
      refocus(f.v.group === NEW ? '#ecp-newGroup' : '#ecp-group');
      return;
    }
    /* a start moved later than the end takes the end with it, keeping the session's length (as a calendar does) */
    if (t.getAttribute('data-f') === 'start' && f.tab === 'agenda') {
      var was = f.v.start, end = ctx.body.querySelector('#ecp-end');
      if (end && mins(was) != null && mins(end.value) != null && mins(t.value) != null && mins(end.value) > mins(was)) end.value = addMins(t.value, mins(end.value) - mins(was));
      f.v.start = t.value;
    }
  }
  function onSubmit(e) {
    if (!e.target || !e.target.hasAttribute || !e.target.hasAttribute('data-ecp-form')) return;
    e.preventDefault();
    saveForm();
  }
  /* Back from the console's Content (the panel's own link opened it in another tab): the lists are read again, and
     the page draws them when they changed there */
  function onFocus() {
    if (!ready() || !st.leftFor || st.form || st.busy || !ctx.panel || ctx.panel.hidden) return;
    var tab = st.leftFor, T = TABS[tab], before = JSON.stringify(T.uses.map(function (r) { return st.lists[r] || []; }));
    st.leftFor = '';
    load(tab).then(function (ok) {
      if (ok && JSON.stringify(T.uses.map(function (r) { return st.lists[r] || []; })) !== before) follow({ kind: T.kind });
    });
  }

  function init(o) {
    o = o || {};
    if (!o.body || !o.eventId) return false;
    ctx = { eventId: String(o.eventId), body: o.body, panel: o.panel || null, openPanel: o.openPanel || function () { return true; }, closePanel: o.closePanel || function () {} };
    o.body.addEventListener('click', onClick);
    o.body.addEventListener('change', onChange);
    o.body.addEventListener('submit', onSubmit);
    if (root.addEventListener) root.addEventListener('focus', onFocus);
    /* the rail's mark follows the panel however it is shown or hidden (another panel opened over it, its own ×) */
    if (o.panel && root.MutationObserver) new root.MutationObserver(markRail).observe(o.panel, { attributes: true, attributeFilter: ['hidden'] });
    /* something typed into the form and not saved is lost with the page: the browser asks first, as for a form in the Forms panel */
    if (root.addEventListener) root.addEventListener('beforeunload', function (e) {
      if (!st.form || !formDirty()) return;
      e.preventDefault();
      e.returnValue = '';
    });
    return true;
  }

  var api = {
    open: open, close: close, handles: handles, init: init, panelShown: panelShown,
    /* the parts that need no page (functions/lib/editor-content.test.js) */
    TABS: TABS, ORDER: ORDER, NEW: NEW, VIEWER_LINE: VIEWER_LINE, tabOf: tabOf, byOrder: byOrder, nextOrder: nextOrder, cleanWebUrl: cleanWebUrl, isEmail: isEmail, isPhone: isPhone,
    isAward: isAward, setAward: setAward, rowsOf: rowsOf, offLine: offLine, startClock: startClock, blank: blank, valuesOf: valuesOf, problems: problems, bodyOf: bodyOf, createExtras: createExtras, groupFor: groupFor, movePlan: movePlan,
    doneLine: doneLine, askLine: askLine, whyNot: whyNot, listHtml: listHtml, formHtml: formHtml, tabsHtml: tabsHtml,
    /* for the test's stubbed journey: the panel's state, and its steps by name */
    _state: function () { return st; }, _save: saveForm, _remove: removeRecord, _move: moveRecord, _openForm: openForm, _showTab: showTab
  };
  if (root) root.RevampEditorContent = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
