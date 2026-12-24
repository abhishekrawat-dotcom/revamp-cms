/* node functions/lib/editor-content.test.js — the site editor's "Speakers and content" panel (editor-content.js; the
   owner, 12 Dec 2026: "Speakers, agenda and sponsors edited in a side panel: no leaving the editor to add a speaker"),
   the part that needs no browser:
     1. the names: a tab, the event rail's item and the kind of record on the page all lead to the same tab;
     2. the lists as the panel shows them: a speaker's line, "Not on the site" for one who is Invited or Tentative,
        sessions by day and start time with their speakers' names, a record whose group is gone still listed;
     3. the form: what a new record starts as, the console's own checks in the console's words, the body the API is
        sent (the console's field names), a group, day or tier made on the way or found by its name, the order writes
        of a move;
     4. the journey through a stubbed RevampCore: one write path (createSub / updateSub / deleteSub / uploadImage on the
        console's resources), the picture uploaded before the record names it, the page told to draw again after
        every change (RevampTemplateUI.redrawRecords), a refusal under the field the server names, a 403 leaving the
        panel read-only with the server's own sentence, a Viewer never offered a button;
     5. the wording rules: ETB2B EventSphere's words only — never "Revamp CMS", never a bare "ET";
     6. the wiring, read from the sources: the script's place, the panel's place, the rail, the editor's hook and
        that it draws as on opening (ensureAutoSections, drawRecords) and brings the saved site up to date as the
        console does (stageSiteContent), the page's own "Edit this speaker" and the empty list's link.
   No network, no Firebase. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');

var failures = [], checks = 0;
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }

var SRC = fs.readFileSync(path.join(ROOT, 'editor-content.js'), 'utf8');
var EDITOR = fs.readFileSync(path.join(ROOT, 'custom_editor.html'), 'utf8');
var UI = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
var E = require('../../editor-content.js');

var LISTS = {
  speakers: [
    { id: 's2', name: 'Vikram Iyer', desig: '', comp: 'Titan', order: 1, status: 'invited', groupId: 'g1' },
    { id: 's1', name: 'Anita Rao', desig: 'CMO', comp: 'Lakme India', order: 0, status: 'confirmed', groupId: 'g1', photoUrl: 'https://files.example/a.jpg' },
    { id: 's3', name: 'Meera Nair', desig: 'Founder', comp: '', order: 2, groupId: 'gone' }
  ],
  'speaker-groups': [{ id: 'g1', name: 'Speakers', order: 0 }],
  sessions: [
    { id: 'x2', title: 'Panel: retail in the South', start: '11:00', end: '11:45', groupId: 'd1', speakerIds: ['s1', 's2', 'nobody'], order: 0 },
    { id: 'x1', title: 'Opening keynote', start: '09:30', end: '10:15', groupId: 'd1', speakerIds: ['s1'], order: 1 },
    { id: 'x3', title: 'Day two breakfast', start: '08:00', end: '', groupId: 'd2', speakerIds: [], order: 2 }
  ],
  'agenda-groups': [{ id: 'd1', name: 'Day 1', date: '2027-06-22', order: 0 }, { id: 'd2', name: 'Day 2', date: '2027-06-23', order: 1 }],
  partners: [{ id: 'p1', name: 'Tata Consumer', url: 'tataconsumer.com', logoUrl: '/files/logo.png', tierId: 't1', order: 0, status: 'tentative' }],
  'partner-tiers': [{ id: 't1', name: 'Presenting partner', order: 0 }],
  faqs: [{ id: 'f1', question: 'Who should attend?', answer: 'Marketing and brand leaders.', order: 0 }, { id: 'f2', question: 'Where is it?', answer: 'Chennai.', order: 1 }]
};

/* ---------- 1. the names ---------- */
check('1 a tab, the rail\'s item and the page\'s record kind lead to one tab',
  E.tabOf('speakers') === 'speakers' && E.tabOf('agenda') === 'agenda' && E.tabOf('sessions') === 'agenda' && E.tabOf('sponsors') === 'sponsors' && E.tabOf('partners') === 'sponsors' &&
  E.tabOf('faq') === 'faqs' && E.tabOf('faqs') === 'faqs' && E.tabOf('glimpses') === '' && E.tabOf('dashboard') === '' && E.tabOf(null) === '');
check('1 the tabs name the console\'s own resources', E.TABS.speakers.res === 'speakers' && E.TABS.speakers.groupRes === 'speaker-groups' && E.TABS.agenda.res === 'sessions' && E.TABS.agenda.groupRes === 'agenda-groups' &&
  E.TABS.sponsors.res === 'partners' && E.TABS.sponsors.groupRes === 'partner-tiers' && E.TABS.sponsors.gid === 'tierId' && E.TABS.faqs.res === 'faqs');
var RR = require('../../templates/_shared/rv-records.js');
check('1 each tab\'s kind is one the site\'s lists show, and its route is the console\'s', E.ORDER.every(function (id) {
  var T = E.TABS[id]; return RR.KINDS.indexOf(T.kind) !== -1 && RR.TABS[T.kind].route === T.route;
}));
check('1 nothing is handled before the page has given the panel its place', E.handles('speakers') === false && E.open('speakers') === false);

/* ---------- 2. the lists ---------- */
var rows = E.rowsOf('speakers', LISTS);
check('2 speakers come in the event\'s order, with designation and company', rows.map(function (r) { return r.id; }).join() === 's1,s2,s3' && rows[0].line === 'CMO · Lakme India' && rows[1].line === 'Titan', rows);
check('2 an Invited speaker is marked off the site; one with no status is on it', rows[0].off === false && rows[1].off === true && rows[2].off === false);
check('2 a speaker whose group is gone is still listed, last', rows[2].id === 's3' && rows[2].gid === '');
check('2 a photo is the row\'s picture, initials stand in for none', rows[0].thumb.url === 'https://files.example/a.jpg' && rows[1].thumb.text === 'VI');
var ag = E.rowsOf('agenda', LISTS);
check('2 sessions come by day, then by start time, under their day', ag.map(function (r) { return r.id; }).join() === 'x1,x2,x3' && ag[0].group === 'Day 1 — 22 Jun 2027' && ag[2].group === 'Day 2 — 23 Jun 2027', ag);
check('2 a session\'s line is its time and its speakers by name (an id nobody has is left out)', ag[1].line === '11:00 AM – 11:45 AM · Anita Rao, Vikram Iyer' && ag[0].thumb.text === '9:30 AM' && ag[2].line === '8:00 AM', ag);
var sp = E.rowsOf('sponsors', LISTS);
check('2 a sponsor\'s line is its tier and link; Tentative is off the site', sp[0].line === 'Presenting partner · tataconsumer.com' && sp[0].off === true && sp[0].thumb.shape === 'logo');
check('2 an FAQ\'s line is the start of its answer', E.rowsOf('faqs', LISTS)[0].line === 'Marketing and brand leaders.');
check('2 the line about who is not on the site', E.offLine('speakers', LISTS) === '1 of 3 speakers is Invited or Tentative: only Confirmed speakers are on the site.' &&
  E.offLine('sponsors', LISTS) === 'The sponsor is Invited or Tentative: only Confirmed sponsors are on the site.' && E.offLine('agenda', LISTS) === '' && E.offLine('speakers', { speakers: [LISTS.speakers[1]] }) === '' &&
  /^All 2 speakers are Invited or Tentative/.test(E.offLine('speakers', { speakers: [{ id: 'a', status: 'invited' }, { id: 'b', status: 'tentative' }] })));
var html = E.listHtml('speakers', LISTS, {});
check('2 the list: a row opens its record, moves within its group, deletes; "Not on the site" is said', /data-ecp-edit="s1"/.test(html) && /data-ecp-move="1" data-id="s1"/.test(html) && /data-ecp-del="s2"/.test(html) && /Not on the site/.test(html));
check('2 the first of a group cannot move up, nor the last down, nor across groups', /data-ecp-move="-1" data-id="s1"[^>]* disabled/.test(html) && /data-ecp-move="1" data-id="s2"[^>]* disabled/.test(html) && /data-ecp-move="-1" data-id="s3"[^>]* disabled/.test(html), html);
check('2 sessions are not moved by hand (the page orders them by time)', !/data-ecp-move/.test(E.listHtml('agenda', LISTS, {})));
check('2 read-only: nothing to press', !/<button/.test(E.listHtml('speakers', LISTS, { readOnly: true })) && /Anita Rao/.test(E.listHtml('speakers', LISTS, { readOnly: true })));
check('2 an empty list says how to start', /No sponsors yet/.test(E.listHtml('sponsors', {}, {})) && /shows on the page as soon as it is saved/.test(E.listHtml('sponsors', {}, {})));
check('2 the delete question is asked in the row', /Delete “Anita Rao”\? This speaker leaves the page, Content and the sessions they speak in\. This cannot be undone\./.test(E.listHtml('speakers', LISTS, { asking: 's1' })) &&
  /data-ecp-del-yes="s1"/.test(E.listHtml('speakers', LISTS, { asking: 's1' })));
check('2 what a person typed is never markup', E.listHtml('speakers', { speakers: [{ id: 'a"><i>', name: '<img src=x onerror=1>', comp: '"&' }] }, {}).indexOf('<img') === -1);

/* ---------- 3. the form ---------- */
var b = E.blank('speakers', {}, null);
check('3 a new speaker starts Confirmed, in a first group named as the console names it', b.status === 'confirmed' && b.group === E.NEW && b.newGroup === 'Speakers');
check('3 …and in the first group when there is one', E.blank('speakers', LISTS, null).group === 'g1' && E.blank('speakers', LISTS, null).newGroup === '');
var bs = E.blank('agenda', LISTS, null);
check('3 a new session starts where the day\'s last one ends, 45 minutes long', bs.group === 'd1' && bs.start === '11:45' && bs.end === '12:30' && bs.kind === 'session', bs);
var b0 = E.blank('agenda', {}, { eventStart: '2027-06-22T09:00:00.000Z' });
check('3 the first session of an event brings "Day 1" on the event\'s first day, at the event\'s start', b0.group === E.NEW && b0.newGroup === 'Day 1' && b0.newDate === '2027-06-22' && b0.start === '09:00' && b0.end === '09:45', b0);
/* the event's start time, not a made-up 9:00 (tester's report, 24 Dec 2026): an event that opens at 10 has its first session at 10 */
var b10 = E.blank('agenda', {}, { eventStart: '2027-02-18T10:00' });
check('3 an event starting at 10:00: its first session starts at 10:00, 45 minutes long', b10.start === '10:00' && b10.end === '10:45' && b10.newDate === '2027-02-18', b10);
var bDay = E.blank('agenda', { 'agenda-groups': [{ id: 'd9', name: 'Day 1', date: '2027-02-18', order: 0 }], sessions: [] }, { eventStart: '2027-02-18T14:30' });
check('3 a day with no session yet: its first one starts when the event does', bDay.group === 'd9' && bDay.start === '14:30' && bDay.end === '15:15', bDay);
check('3 a day with sessions: the next one still starts where the last one ended', E.blank('agenda', LISTS, { eventStart: '2027-06-22T14:30' }).start === '11:45');
check('3 with no start time the event\'s first session starts at 09:00: a date alone, midnight, nothing, something unreadable',
  ['2027-02-18', '2027-02-18T00:00', '', null, 'soon', '2027-02-18T25:00'].every(function (v) { var x = E.blank('agenda', {}, { eventStart: v }); return x.start === '09:00' && x.end === '09:45'; }));
check('3 the time is read as written, as the Basics box shows it', E.startClock('2027-02-18T18:05') === '18:05' && E.startClock('2027-02-18 07:45') === '07:45' && E.startClock('2027-02-18T10:00:00.000Z') === '10:00' && E.startClock('2027-02-18T00:00') === '');
/* the console's own session dialog (edit-event.html) has the same rule, run as it is written there */
var CONSOLE = fs.readFileSync(path.join(ROOT, 'edit-event.html'), 'utf8');
var agClock = (function () {
  var at = CONSOLE.indexOf('  function agStartClock(');
  if (at === -1) return null;
  var src = CONSOLE.slice(at, CONSOLE.indexOf('\n  }\n', at) + 4), box = {};
  vm.runInNewContext(src + '\nthis.f = agStartClock;', box);
  return box.f;
})();
check('3 the console: a day\'s first session starts at the event\'s start time (agStartClock), 09:00 without one',
  !!agClock && ['2027-02-18T10:00', '2027-02-18T18:05', '2027-02-18 07:45', '2027-02-18T00:00', '2027-02-18', '', null, 'soon'].every(function (v) { return agClock(v) === E.startClock(v); }) &&
  /var start = prev && prev\.end \? prev\.end : \(agStartClock\(EV && EV\.start\) \|\| '09:00'\);/.test(CONSOLE));
check('3 a new sponsor starts Confirmed, in "Sponsors"', E.blank('sponsors', {}, null).newGroup === 'Sponsors' && E.blank('sponsors', {}, null).status === 'confirmed');
var v1 = E.valuesOf('agenda', LISTS.sessions[0], LISTS);
check('3 a stored session in the form: its day, its times, only the speakers still in the line-up', v1.group === 'd1' && v1.start === '11:00' && v1.speakerIds.join() === 's1,s2', v1);
check('3 a record whose group is gone opens as "not in a group"', E.valuesOf('speakers', LISTS.speakers[2], LISTS).group === '');
function words(tab, v) { return E.problems(tab, v).map(function (p) { return p[0] + ': ' + p[1]; }); }
check('3 a speaker needs a name; an e-mail must be one; LinkedIn must be LinkedIn (the console\'s words)',
  words('speakers', { name: ' ', email: 'x@', li: 'example.com/in/x', group: 'g1' }).join(' | ') ===
  'name: Enter the speaker’s name. | email: This is not an email address. Check it, or leave it empty. | li: Paste the link to a LinkedIn profile (linkedin.com/in/…), or leave it empty.');
check('3 a good speaker has no problem', E.problems('speakers', { name: 'A', email: 'a@b.co', li: 'https://www.linkedin.com/in/a', group: 'g1' }).length === 0);
check('3 a sponsor needs a name, a real web address, a real phone', words('sponsors', { name: '', url: 'not a link', phone: '12', group: 't1' }).join(' | ') ===
  'name: Enter the company’s name. | url: This is not a web address. Use one like company.com, or leave it empty. | phone: A phone number has 7 to 15 digits. Check it, or leave it empty.');
check('3 a session needs a title and a start; its end comes after its start', words('agenda', { title: '', start: '', group: 'd1' }).join(' | ') === 'title: Enter a title for the session. | start: Enter the time the session starts.' &&
  words('agenda', { title: 'T', start: '10:00', end: '09:00', group: 'd1' })[0] === 'end: The end time has to be after 10:00 — or leave it empty.' && E.problems('agenda', { title: 'T', start: '10:00', end: '', group: 'd1' }).length === 0);
check('3 a new group needs its name', words('agenda', { title: 'T', start: '10:00', group: E.NEW, newGroup: ' ' })[0] === 'newGroup: Name the new day.');
check('3 an FAQ needs its question', words('faqs', { question: '', answer: 'x' })[0] === 'question: Enter the question.' && E.problems('faqs', { question: 'Q', answer: '' }).length === 0);
var body = E.bodyOf('speakers', { name: ' Anita Rao ', desig: 'CMO', comp: 'Lakme', photoUrl: 'https://f/a.jpg', status: 'invited', li: 'linkedin.com/in/anita/', bio: 'B', email: '', phone: '' }, 'g1');
check('3 a speaker\'s body: the console\'s field names', JSON.stringify(body) === JSON.stringify({ groupId: 'g1', name: 'Anita Rao', desig: 'CMO', comp: 'Lakme', photoUrl: 'https://f/a.jpg', status: 'invited',
  li: 'https://linkedin.com/in/anita', bio: 'B', email: '', phone: '' }), body);
var pbody = E.bodyOf('sponsors', { name: 'Tata', url: 'https://www.tata.com/', logoUrl: '', status: 'confirmed', contact: '', email: '', phone: '', note: '' }, 't1');
check('3 a sponsor\'s body: its tier, its link as the console stores it, no logo as null', pbody.tierId === 't1' && pbody.url === 'www.tata.com' && pbody.logoUrl === null && !('groupId' in pbody), pbody);
var sbody = E.bodyOf('agenda', { title: 'T', start: '09:00', end: '09:45', kind: 'keynote', speakerIds: ['s1'], desc: '', room: 'Hall A' }, 'd1');
check('3 a session\'s body', JSON.stringify(sbody) === JSON.stringify({ groupId: 'd1', title: 'T', start: '09:00', end: '09:45', kind: 'keynote', speakerIds: ['s1'], desc: '', room: 'Hall A' }), sbody);
check('3 an FAQ\'s body', JSON.stringify(E.bodyOf('faqs', { question: ' Q ', answer: ' A ' })) === '{"question":"Q","answer":"A"}');
check('3 a record made here gets the console\'s Normal priority, a speaker a colour; an FAQ nothing', E.createExtras('speakers', ['#D3141B']).weight === 'featured' && E.createExtras('speakers', ['#D3141B']).colour === '#D3141B' &&
  E.createExtras('sponsors').weight === 'featured' && Object.keys(E.createExtras('faqs')).length === 0);
check('3 a group picked is used as it is', E.groupFor('speakers', { group: 'g1' }, LISTS).id === 'g1' && E.groupFor('faqs', {}, LISTS).id === '');
check('3 a new group of a name there already is that group', E.groupFor('sponsors', { group: E.NEW, newGroup: 'presenting PARTNER' }, LISTS).id === 't1');
var day = E.groupFor('agenda', { group: E.NEW, newGroup: 'Day 3', newDate: '2027-06-24' }, LISTS).body;
check('3 a new day: its name, its date, after the others', day && day.name === 'Day 3' && day.date === '2027-06-24' && day.order === 2, day);
check('3 a new tier is Normal priority, as the console makes one', E.groupFor('sponsors', { group: E.NEW, newGroup: 'Gold' }, {}).body.weight === 'featured' && E.groupFor('sponsors', { group: E.NEW, newGroup: 'Gold' }, {}).body.order === 0);
var mv = E.movePlan('speakers', LISTS, 's2', -1);
check('3 a move changes two places and writes only the orders that changed', mv && mv.list.map(function (r) { return r.id; }).join() === 's2,s1,s3' && JSON.stringify(mv.writes) === '[{"id":"s2","order":0},{"id":"s1","order":1}]', mv);
check('3 no move past the ends, across groups, or of a session', E.movePlan('speakers', LISTS, 's1', -1) === null && E.movePlan('speakers', LISTS, 's2', 1) === null && E.movePlan('agenda', LISTS, 'x1', 1) === null && E.movePlan('speakers', LISTS, 'nobody', 1) === null);
check('3 the next order is after the highest there is', E.nextOrder(LISTS.speakers) === 3 && E.nextOrder([]) === 0 && E.nextOrder([{ order: 'x' }]) === 0);
var fh = E.formHtml({ tab: 'speakers', id: '', v: E.blank('speakers', LISTS, null), errs: [['name', 'Enter the speaker’s name.']] }, LISTS);
check('3 the speaker form asks name, designation, company and photo first; the rest is under More details',
  fh.indexOf('data-f="name"') < fh.indexOf('data-f="desig"') && fh.indexOf('data-f="desig"') < fh.indexOf('data-f="comp"') && fh.indexOf('data-f="comp"') < fh.indexOf('data-ecp-pick') &&
  fh.indexOf('data-ecp-pick') < fh.indexOf('<summary>More details</summary>') && fh.indexOf('<summary>More details</summary>') < fh.indexOf('data-f="status"') && /data-f="bio"/.test(fh) && /data-f="li"/.test(fh));
check('3 a problem is said under its field', /is-bad" aria-invalid="true" id="ecp-name"/.test(fh) && /<span class="ecp-err" role="alert">Enter the speaker’s name\.<\/span>/.test(fh));
var ph = E.formHtml({ tab: 'sponsors', id: 'p1', v: E.valuesOf('sponsors', LISTS.partners[0], LISTS), errs: [] }, LISTS);
check('3 the sponsor form asks name, logo, tier and link first', ph.indexOf('data-f="name"') < ph.indexOf('data-ecp-pick') && ph.indexOf('data-ecp-pick') < ph.indexOf('data-f="group"') && ph.indexOf('data-f="group"') < ph.indexOf('data-f="url"') &&
  ph.indexOf('data-f="url"') < ph.indexOf('More details') && /Change this sponsor/.test(ph) && /data-ecp-del-form/.test(ph) && /\+ New tier…/.test(ph));
var ah = E.formHtml({ tab: 'agenda', id: '', v: E.blank('agenda', LISTS, null), errs: [] }, LISTS);
check('3 the session form asks title, day, time and speakers first', ah.indexOf('data-f="title"') < ah.indexOf('data-f="group"') && ah.indexOf('data-f="group"') < ah.indexOf('data-f="start"') && ah.indexOf('data-f="start"') < ah.indexOf('data-ecp-person') &&
  ah.indexOf('data-ecp-person') < ah.indexOf('More details') && /Vikram Iyer <small>Titan<\/small> <small>· not on the site<\/small>/.test(ah));

/* ---------- 4. the journey, through a stubbed RevampCore ---------- */
/* o: { lists, role, fail: { 'POST speakers': err }, ui: false to leave the editor's hook out } */
function page(o) {
  o = o || {};
  var calls = [], redraws = [], store = JSON.parse(JSON.stringify(o.lists || {})), n = 0;
  var body = { innerHTML: '', listeners: {}, addEventListener: function (t, f) { this.listeners[t] = f; }, querySelector: function () { return null; }, querySelectorAll: function () { return []; } };
  var panel = { hidden: true };
  function fail(key) { var e = o.fail && o.fail[key]; if (!e) return null; var err = new Error(e.message); err.status = e.status; err.field = e.field; return Promise.reject(err); }
  var win = {
    console: { warn: function () {} },
    document: { documentElement: { getAttribute: function () { return o.role || 'editor'; } }, querySelectorAll: function () { return []; } },
    addEventListener: function () {},
    RevampCore: {
      AV: ['#D3141B'],
      errText: function (err) { return (err && err.message) || 'failed'; },
      fetchSub: function (res) { calls.push('GET ' + res); return fail('GET ' + res) || Promise.resolve(JSON.parse(JSON.stringify(store[res] || []))); },
      createSub: function (res, ev, data) { calls.push({ m: 'POST', res: res, ev: ev, data: data }); return fail('POST ' + res) || Promise.resolve({ id: 'new' + (++n), createdAt: '2026-12-12T00:00:00.000Z' }); },
      updateSub: function (res, ev, id, patch) { calls.push({ m: 'PATCH', res: res, ev: ev, id: id, data: patch }); return fail('PATCH ' + res) || Promise.resolve({ ok: true }); },
      deleteSub: function (res, ev, id) { calls.push({ m: 'DELETE', res: res, ev: ev, id: id }); return fail('DELETE ' + res) || Promise.resolve({ ok: true }); },
      uploadImage: function (ev, kind, file) { calls.push({ m: 'UPLOAD', ev: ev, kind: kind, file: file }); return fail('UPLOAD') || Promise.resolve({ url: 'https://files.example/' + kind + '/up.png' }); },
      fetchEvent: function () { return Promise.resolve(o.event || { start: '2027-06-22T04:00:00.000Z' }); }
    }
  };
  if (o.ui !== false) win.RevampTemplateUI = { redrawRecords: function (a) { redraws.push(a); return Promise.resolve({ drawn: true, added: o.added || [], placed: o.placed || { speakers: true, partners: true, sessions: true, faq: true }, imported: false }); } };
  win.window = win;
  vm.runInNewContext(SRC, win);
  var P = win.RevampEditorContent;
  P.init({ eventId: 'qa-x', body: body, panel: panel, openPanel: function () { panel.hidden = false; P.panelShown(); return true; }, closePanel: function () { panel.hidden = true; } });
  return { P: P, calls: calls, redraws: redraws, body: body, panel: panel, writes: function () { return calls.filter(function (c) { return typeof c !== 'string'; }); } };
}
function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }

var run = Promise.resolve();
function step(name, fn) { run = run.then(fn).then(null, function (err) { check(name + ' ran', false, String(err && err.stack || err)); }); }

step('4a', function () {
  var p = page({});
  check('4 once it has its place, the panel handles its tabs and the page\'s kinds only', p.P.handles('speakers') && p.P.handles('partners') && p.P.handles('faq') && !p.P.handles('glimpses') && !p.P.handles('contact'));
  check('4 open() shows the panel on the tab asked for', p.P.open('sponsors') === true && p.panel.hidden === false && p.P._state().tab === 'sponsors');
  return tick().then(tick).then(function () {
    check('4 …and reads that tab\'s lists once, from the console\'s resources', p.calls.join() === 'GET partners,GET partner-tiers', p.calls);
    check('4 an empty tab offers "Add sponsor" and the way to the full Content', /data-ecp-add/.test(p.body.innerHTML) && /Add sponsor/.test(p.body.innerHTML) &&
      /href="\/edit-event\.html\?event=qa-x#content\/sponsors" target="_blank" rel="noopener" data-ecp-full>Open full Content/.test(p.body.innerHTML), p.body.innerHTML);
    /* a first sponsor, with a logo: the tier, then the file, then the record */
    p.P._openForm('sponsors', '');
    var f = p.P._state().form;
    var logo = { name: 'logo.png', type: 'image/png' };
    f.v.name = 'Tata Consumer'; f.v.url = 'https://www.tataconsumer.com/'; f.file = logo;
    return p.P._save().then(function (ok) {
      var w = p.writes();
      check('4 a first sponsor: saved', ok === true, p.body.innerHTML);
      check('4 …the tier "Sponsors" is made first, as the console makes it', w[0].m === 'POST' && w[0].res === 'partner-tiers' && w[0].ev === 'qa-x' && JSON.stringify(w[0].data) === '{"name":"Sponsors","order":0,"weight":"featured"}', w[0]);
      check('4 …then the logo goes up as a file, through the console\'s upload', w[1].m === 'UPLOAD' && w[1].kind === 'partners' && w[1].file === logo, w[1]);
      check('4 …then the record names the tier and the file\'s address', w[2].m === 'POST' && w[2].res === 'partners' && w[2].data.tierId === 'new1' && w[2].data.logoUrl === 'https://files.example/partners/up.png' &&
        w[2].data.name === 'Tata Consumer' && w[2].data.url === 'www.tataconsumer.com' && w[2].data.status === 'confirmed' && w[2].data.weight === 'featured' && w[2].data.order === 0 && w.length === 3, w[2]);
      check('4 …and the page is told to draw again, on that record', p.redraws.length === 1 && p.redraws[0].reveal.kind === 'partners' && p.redraws[0].reveal.id === 'new2', p.redraws);
      check('4 …and the panel says where it shows, back on the list', /“Tata Consumer” added\. It is on the page now\./.test(p.body.innerHTML) && /data-ecp-edit="new2"/.test(p.body.innerHTML) && !p.P._state().form, p.body.innerHTML);
    });
  });
});

step('4b', function () {
  var p = page({ lists: LISTS });
  p.P.open('speakers', { id: 's1' });
  return tick().then(tick).then(function () {
    var f = p.P._state().form;
    check('4 open(kind, { id }) opens that record\'s form', !!f && f.id === 's1' && f.v.name === 'Anita Rao' && /Change this speaker/.test(p.body.innerHTML), p.body.innerHTML.slice(0, 300));
    f.v.desig = 'Chief Marketing Officer';
    return p.P._save().then(function () {
      var w = p.writes();
      check('4 a change is one PATCH of that record, on the console\'s route', w.length === 1 && w[0].m === 'PATCH' && w[0].res === 'speakers' && w[0].id === 's1' && w[0].data.desig === 'Chief Marketing Officer' &&
        w[0].data.groupId === 'g1' && w[0].data.photoUrl === 'https://files.example/a.jpg' && !('order' in w[0].data) && !('weight' in w[0].data), w);
      check('4 …and the page draws again', p.redraws.length === 1 && /“Anita Rao” saved\./.test(p.body.innerHTML));
      /* a move, then a delete */
      return p.P._move('speakers', 's2', -1);
    }).then(function () {
      var w = p.writes().slice(1);
      check('4 a move writes the orders that changed, and the page draws again', w.length === 2 && w.every(function (x) { return x.m === 'PATCH' && x.res === 'speakers' && Object.keys(x.data).join() === 'order'; }) && p.redraws.length === 2, w);
      return p.P._remove('speakers', 's1');
    }).then(function () {
      var w = p.writes().slice(3);
      check('4 a delete is one DELETE, and the page draws again', w.length === 1 && w[0].m === 'DELETE' && w[0].res === 'speakers' && w[0].id === 's1' && p.redraws.length === 3 && /“Anita Rao” deleted\. It is off the page now\./.test(p.body.innerHTML), w);
      check('4 …the speaker is off the list', !/data-ecp-edit="s1"/.test(p.body.innerHTML) && /data-ecp-edit="s2"/.test(p.body.innerHTML));
    });
  });
});

step('4-start', function () {
  /* the panel asks for the event and starts its first session when the event starts */
  var p = page({ lists: {}, event: { start: '2027-02-18T10:00', end: '2027-02-18T18:00' } });
  p.P.open('agenda', { add: true });
  return tick().then(tick).then(function () {
    var f = p.P._state().form;
    check('4 the panel: an event at 10:00 gets its first session at 10:00 on its first day', !!f && f.v.start === '10:00' && f.v.end === '10:45' && f.v.newDate === '2027-02-18', f && f.v);
  });
});

step('4c', function () {
  /* nothing is sent while the form has a problem */
  var p = page({ lists: LISTS });
  p.P.open('agenda', { add: true });
  return tick().then(tick).then(function () {
    var f = p.P._state().form;
    check('4 open(kind, { add: true }) opens a new record\'s form', !!f && f.id === '' && f.tab === 'agenda' && /Add a session/.test(p.body.innerHTML));
    return p.P._save().then(function (ok) {
      check('4 a form with a problem sends nothing and says it under the field', ok === false && p.writes().length === 0 && /Enter a title for the session\./.test(p.body.innerHTML));
      f.v.title = 'Closing remarks'; f.v.speakerIds = ['s1'];
      return p.P._save();
    }).then(function () {
      var w = p.writes();
      check('4 a session: one POST with its day, time and speakers', w.length === 1 && w[0].res === 'sessions' && w[0].data.groupId === 'd1' && w[0].data.start === '11:45' && w[0].data.speakerIds.join() === 's1' && w[0].data.order === 3, w);
    });
  });
});

step('4d', function () {
  /* the server refuses a value: said under the field it names, the form stays as typed */
  var p = page({ lists: LISTS, fail: { 'POST speakers': { status: 400, field: 'name', message: '"name" is too long (300 characters at most).' } } });
  p.P.open('speakers', { add: true });
  return tick().then(tick).then(function () {
    p.P._state().form.v.name = 'A long name';
    return p.P._save();
  }).then(function (ok) {
    check('4 a value the server refuses is said under the field it names, in its words', ok === false && !!p.P._state().form && /"name" is too long/.test(p.body.innerHTML.replace(/&quot;/g, '"')) && p.redraws.length === 0, p.body.innerHTML.slice(0, 400));
  });
});

step('4e', function () {
  /* a refused write: read-only from then on, in the server's sentence */
  var said = 'Your access does not include Speakers. Ask an admin if you need it.';
  var p = page({ lists: LISTS, fail: { 'POST speakers': { status: 403, message: said } } });
  p.P.open('speakers', { add: true });
  return tick().then(tick).then(function () {
    p.P._state().form.v.name = 'Somebody';
    return p.P._save();
  }).then(function () {
    check('4 a write the server refuses (403) leaves the list read-only, with the server\'s own reason', p.body.innerHTML.indexOf(said) !== -1 && !/data-ecp-add/.test(p.body.innerHTML) && !/data-ecp-edit/.test(p.body.innerHTML) &&
      !/data-ecp-del/.test(p.body.innerHTML) && /Anita Rao/.test(p.body.innerHTML), p.body.innerHTML.slice(0, 500));
    check('4 …and a record on the page then opens nothing to type in', p.P.open('speakers', { id: 's1' }) === true);
    return tick().then(tick).then(function () { check('4 …(the list stays)', !p.P._state().form); });
  });
});

step('4f', function () {
  var p = page({ lists: LISTS, role: 'viewer' });
  p.P.open('speakers', { add: true });
  return tick().then(tick).then(function () {
    check('4 a Viewer sees the list with nothing to press, and the server\'s sentence for why', p.body.innerHTML.indexOf(E.VIEWER_LINE.replace(/'/g, '&#39;')) !== -1 && !/data-ecp-add/.test(p.body.innerHTML) && !/data-ecp-edit/.test(p.body.innerHTML) &&
      !p.P._state().form && /Anita Rao/.test(p.body.innerHTML) && p.writes().length === 0, p.body.innerHTML.slice(0, 500));
  });
});

step('4g', function () {
  /* a list this person may not read: the server's reason in its place */
  var said = 'Your access does not include Agenda. Ask an admin if you need it.';
  var p = page({ lists: LISTS, fail: { 'GET sessions': { status: 403, message: said } } });
  p.P.open('agenda');
  return tick().then(tick).then(function () {
    check('4 a list the server will not give says its reason, with Try again', p.body.innerHTML.indexOf(said) !== -1 && /data-ecp-retry/.test(p.body.innerHTML) && !/data-ecp-add/.test(p.body.innerHTML), p.body.innerHTML.slice(0, 400));
  });
});

step('4h', function () {
  /* the page could not follow, a section was added, no section for the kind */
  check('4 the line after a change: on the page', E.doneLine('speakers', 'added', 'Anita Rao', { drawn: true, added: [], placed: { speakers: true } }, false) === '“Anita Rao” added. It is on the page now.');
  check('4 …a section added for it, on the page and on the saved site (the server adds it too: nothing to keep with Save)', E.doneLine('agenda', 'added', 'Keynote', { drawn: true, added: ['sessions'], placed: { sessions: true } }, false) ===
    '“Keynote” added. A section for your sessions was added to the page and to your saved site.');
  check('4 …no section for the kind', E.doneLine('sponsors', 'added', 'Tata', { drawn: false, added: [], placed: {} }, false) === '“Tata” added. This page has no section for sponsors: add one with Add section.');
  check('4 …not Confirmed', E.doneLine('speakers', 'added', 'V', { drawn: false, added: [], placed: { speakers: true } }, true) === '“V” added. Not on the page: only Confirmed speakers are on the site.');
  check('4 …an imported site', /imported with its own speakers/.test(E.doneLine('speakers', 'saved', 'V', { imported: true, added: [], placed: {} }, false)));
  check('4 …the editor could not be asked', E.doneLine('faqs', 'added', 'Q', null, false) === '“Q” added. Reload the editor to see it on the page.');
  check('4 the Viewer\'s sentence is the server\'s own', fs.readFileSync(path.join(__dirname, 'access-control.js'), 'utf8').indexOf("'" + E.VIEWER_LINE.replace(/'/g, "\\'") + "'") !== -1);
});

/* ---------- 5. the wording rules ---------- */
step('5', function () {
  var said = [SRC.replace(/\/\*[\s\S]*?\*\//g, ''), (EDITOR.match(/<aside class="side-panel" id="panel-content"[\s\S]*?<\/aside>/) || [''])[0]].join('\n');
  check('5 never "Revamp CMS"', !/Revamp CMS/i.test(SRC) && !/Revamp CMS/i.test(said));
  check('5 never a bare "ET" in what a person reads', !/(^|[^A-Za-z0-9])ET([^A-Za-z0-9B]|$)/.test(said.replace(/RevampEditorContent|RevampTemplateUI/g, '')), (said.match(/.{30}[^A-Za-z0-9]ET[^A-Za-z0-9B].{30}/) || [''])[0]);
  check('5 none of the build\'s own words in what a person reads', !/staged copy|subcollection|record kind|payload|endpoint/i.test(said));
});

/* ---------- 6. the wiring ---------- */
step('6', function () {
  check('6 the script is on the page, before the editor\'s own', EDITOR.indexOf('<script src="editor-content.js"></script>') !== -1 && EDITOR.indexOf('<script src="editor-content.js"></script>') < EDITOR.indexOf('<script src="editor-template-ui.js"></script>'));
  check('6 the script is a file the server sends', require('./access').isServableFile('editor-content.js') === true);
  check('6 the panel is a side panel like Theme and Forms, hidden until asked for', /<aside class="side-panel" id="panel-content" data-keep-selection hidden aria-labelledby="panel-content-title">/.test(EDITOR) &&
    /id="content-panel-body"/.test(EDITOR) && /data-close-panel aria-label="Close Speakers and content"/.test(EDITOR));
  check('6 it is one of the editor\'s panels (one at a time), told when shown', /panels\.content = document\.getElementById\('panel-content'\);/.test(EDITOR) && /if \(name === 'content' && window\.RevampEditorContent\) RevampEditorContent\.panelShown\(\);/.test(EDITOR) &&
    /RevampEditorContent\.init\(\{ eventId: editorEventId, body: document\.getElementById\('content-panel-body'\)/.test(EDITOR));
  check('6 the event rail\'s Speakers, Agenda and Sponsors open it instead of leaving', /if \(contentPanelHas\(section\)\)\{ window\.RevampEditorContent\.open\(section\); return; \}\s*window\.RevampTemplateUI\.leave\(/.test(EDITOR));
  check('6 …and are not marked as leaving', /if \(contentPanelHas\(section\)\)\{[\s\S]{0,400}?return;\s*\}\s*item\.setAttribute\('data-leaves', ''\);/.test(EDITOR));
  check('6 on a phone it is a sheet like the other panels, no longer put away (the one editor on a phone, 19 Dec 2026)', !/body\.ed-mode-ai/.test(EDITOR) && !/@media \(max-width: 720px\)\{ #panel-content\{ display:none !important; \} \}/.test(EDITOR) &&
    /\.ed-body > \.side-panel\{ position:fixed; left:0; right:0; bottom:0;/.test(EDITOR));
  var hook = (UI.match(/function redrawRecords\(o\) \{[\s\S]*?\n  \}\n/) || [''])[0];
  check('6 the editor exposes redrawRecords', /redrawRecords: redrawRecords,/.test(UI) && hook.length > 200);
  check('6 …which draws as on opening: a section for a kind that had none, then the records', hook.indexOf('ensureAutoSections()') !== -1 && hook.indexOf('drawRecords(added.length > 0)') > hook.indexOf('ensureAutoSections()') &&
    /addedAtOpening\.push\(kind\)/.test(hook));
  check('6 …waits for ETB2B AI, and brings the saved site up to date as the console does', hook.indexOf('whenAiIdle(') !== -1 && /RevampCore\.stageSiteContent\(eventId\)/.test(hook));
  check('6 …a page that stood as saved stands as the new version only when nothing else changed', /wasSaved && changed && !added\.length[^\n]*undoStack\[undoPtr\] === after\) \{\s*onSavedVersion\(staged\.version\);/.test(hook));
  check('6 a record on the page offers "Edit this speaker", opening the panel on it', /data-action="content-panel"/.test(UI) && /'Edit this ' \+ t\.one/.test(UI) && /action === 'content-panel'\) \{\s*openContentPanel\(recordOf\(selectedEl\)\);/.test(UI) &&
    /P\.open\(rec\.kind, rec\.state === 'record' \? \{ id: rec\.el\.getAttribute\('data-rv-id'\) \|\| '' \} : \{ add: !waiting \}\);/.test(UI));
  check('6 an empty list\'s link opens the panel, and says "here"', /if \(target\.closest\('\[data-rv-content-link\]'\) && openContentPanel\(rec\)\) href = '';/.test(UI) && /panel\.handles\(kind\)\) link\.textContent = \(waiting \? 'Confirm ' : 'Add '\) \+ tab\.many \+ ' here';/.test(UI));
  check('6 without the panel the page says what it said before', /link\.textContent = \(!waiting && tab\.hint \? tab\.hint : \(waiting \? 'Confirm ' : 'Add '\) \+ tab\.many \+ ' in ' \+ tab\.label\) \+ ' ↗';/.test(UI));
  check('6 one write path: the panel reaches the server only through RevampCore', !/authedFetch|XMLHttpRequest|fetch\(/.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '')) && /C\.createSub\(/.test(SRC) && /C\.updateSub\(/.test(SRC) && /C\.deleteSub\(/.test(SRC) && /C\.uploadImage\(/.test(SRC));
});

run.then(function () {
  if (failures.length) {
    console.error('editor-content.test.js: ' + failures.length + ' of ' + checks + ' checks failed');
    failures.forEach(function (f) { console.error('  ✗ ' + f); });
    process.exit(1);
  }
  console.log('editor-content.test.js: all ' + checks + ' checks passed');
});
