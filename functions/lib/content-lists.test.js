/* node functions/lib/content-lists.test.js — Content › Lists in the event console (edit-event-lists.js; the owner,
   19 Dec 2026): its rules (a column's key, the rows as they are sent, what is wrong with a cell, the columns a dialog
   was left with), the table it draws, and its place in the console (edit-event.html): a tab only when the event has
   a list. The routes and the drawing are in site-records.test.js. No browser, no network. Exits 1 listing failures. */
'use strict';

var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }

var RR = require('../../templates/_shared/rv-records.js');
var win = { RevampCore: { fetchSub: function () { return Promise.resolve([]); } } };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'edit-event-lists.js'), 'utf8'), { window: win, document: {}, setTimeout: setTimeout, clearTimeout: clearTimeout, Promise: Promise, Date: Date, Math: Math, JSON: JSON });
var L = win.EditEventLists, R = L._rules;

/* ---------- 1. the rules ---------- */
check('1.1 a column\'s key comes from its name', R.keyFor('Team Name', []) === 'team-name' && R.keyFor('  Points (2027) ', []) === 'points-2027');
check('1.2 never one that is taken, never "id", never empty', R.keyFor('Team', ['team', 'team-2']) === 'team-3' && R.keyFor('ID', []) === 'id-column' && R.keyFor('टीम', []) === 'column' && R.keyFor('टीम', ['column']) === 'column-2');
check('1.3 a key is one the server and the page accept', ['Team Name', 'ID', '???', 'A very long column name that goes on and on and on'].every(function (n) { return /^[a-z0-9][a-z0-9-]{0,39}$/.test(R.keyFor(n, [])); }));
var F = [{ key: 'team', label: 'Team', type: 'text' }, { key: 'site', label: 'Website', type: 'link' }];
var sent = R.rowsFor(F, [{ id: 'r1', team: 'Red Hawks', site: null, gone: 'x', _t: 1 }]);
check('1.4 rows are sent with their id and the list\'s own columns only, every value text', JSON.stringify(sent) === '[{"id":"r1","team":"Red Hawks","site":""}]', sent);
check('1.5 a link is a web address; words are words', R.cellProblem(F[1], 'hawks.test') !== '' && R.cellProblem(F[1], 'javascript:alert(1)') !== '' && R.cellProblem(F[1], 'https://hawks.test') === '' &&
  R.cellProblem(F[1], '') === '' && R.cellProblem(F[0], 'Final: Red v Blue') === '');
check('1.6 a value longer than the server keeps is said so', R.cellProblem(F[0], new Array(302).join('x')) !== '');
var cols = R.columnsFrom([{ key: 'team', label: ' The team ', type: 'text' }, { key: '', label: 'Team', type: 'image' }, { key: '', label: 'Points', type: 'what' }]);
check('1.7 columns: a kept column keeps its key under a new name; a new one gets a key of its own; an unknown kind is words',
  cols.fields && cols.fields.map(function (f) { return f.key + ':' + f.label + ':' + f.type; }).join('|') === 'team:The team:text|team-2:Team:image|points:Points:text', cols);
check('1.8 columns: none, a nameless one and a ninth are refused, saying which', R.columnsFrom([]).error && R.columnsFrom([{ key: '', label: ' ', type: 'text' }]).at === 0 &&
  !!R.columnsFrom('123456789'.split('').map(function (n) { return { key: '', label: 'C' + n, type: 'text' }; })).error);

/* ---------- 2. what the site shows of a list ---------- */
var items = RR.listItems({ id: 'teams', fields: F, rows: [{ id: 'r1', team: 'Red Hawks' }, { id: 'r2', team: '', site: ' ' }, { id: 'r3', site: 'https://x.test' }] });
check('2.1 a row with nothing in it is not on the site', items.map(function (i) { return i.id; }).join() === 'r1,r3', items);
check('2.2 a link column is shown as a link, the rest as words', RR.shows('list:teams', 'site', items[0]._types) === 'link' && RR.shows('list:teams', 'team', items[0]._types) === 'text' && RR.shows('partners', 'url') === 'link');

/* ---------- 3. the tab ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var ctx = { EV: { id: 'e1' }, esc: esc, svg: function () { return '<svg></svg>'; }, IC: {}, vhead: function (t) { return '<h2>' + t + '</h2>'; },
  panel: function (t, s, b) { return '<section>' + b + '</section>'; }, panelFlush: function (t, s, b) { return '<section><h3>' + esc(t) + '</h3><i>' + s + '</i>' + b + '</section>'; },
  emptyState: function (i, t, s) { return '<p>' + t + ' ' + s + '</p>'; }, lists: { imgTag: function (u) { return u ? '<img src="' + esc(u) + '">' : ''; } } };
check('3.1 before the lists are read: no tab, no count', L.has() === false && L.count() === null && /Loading the lists/.test(L.view(ctx)));
R.set([]);
check('3.2 an event with no list: no tab; the address itself says where lists come from', L.has() === false && L.count() === 0 && /This event has no lists/.test(L.view(ctx)));
R.set([{ id: 'teams', name: 'Teams <2027>', fields: [{ key: 'team', label: 'Team', type: 'text' }, { key: 'logo', label: 'Logo', type: 'image' }, { key: 'site', label: 'Website', type: 'link' }],
  rows: [{ id: 'r1', team: 'Red "Hawks"', logo: 'https://x.test/a.png', site: 'https://hawks.test' }, { id: 'r2', team: 'Blue Owls', logo: '', site: '' }] }]);
var html = L.view(ctx);
check('3.3 an event with a list: the tab, and one table for it', L.has() === true && L.count() === 1 && /<h3>Teams &lt;2027&gt;<\/h3><i>2 rows<\/i>/.test(html) && (html.match(/data-ls-row=/g) || []).length === 2, html);
check('3.4 a column of words is a box, a link a web-address box, a picture its picture and a button', /data-ls-cell="team" value="Red &quot;Hawks&quot;"/.test(html) &&
  /data-ls-cell="site" value="https:\/\/hawks\.test"[^>]*type="url"/.test(html) && /<img src="https:\/\/x\.test\/a\.png">/.test(html) && />Change<\/button>/.test(html) && />Add picture<\/button>/.test(html), html);
check('3.5 every box and button is named for a screen reader', (html.match(/aria-label="Team, row [12]"/g) || []).length === 2 && /aria-label="Move row 2 up"/.test(html) && /aria-label="Remove row 1"/.test(html));
check('3.6 the first row cannot go up, the last cannot go down', /aria-label="Move row 1 up" disabled/.test(html) && /aria-label="Move row 2 down" disabled/.test(html));
check('3.7 rows are added and columns changed from the table\'s foot', /data-ls-add/.test(html) && /data-ls-cols/.test(html) && /data-ls-state="teams"/.test(html));

/* ---------- 4. its place in the console ---------- */
var CONSOLE = fs.readFileSync(path.join(ROOT, 'edit-event.html'), 'utf8');
check('4.1 the console loads the file', /<script src="edit-event-lists\.js"><\/script>/.test(CONSOLE));
check('4.2 Lists is a tab of Content only when the event has one', /t\.id !== 'lists' \|\| hasOwnLists\(\) \|\| cur\.tab === 'lists'/.test(CONSOLE) && /function hasOwnLists\(\)\{ return !!\(window\.EditEventLists && window\.EditEventLists\.has\(\)\); \}/.test(CONSOLE));
check('4.3 its address, its section and its wiring', /'content\/lists':\s+viewLists/.test(CONSOLE) && /'content\/lists': 'content'/.test(CONSOLE) && /r === 'content\/lists' && window\.EditEventLists\) window\.EditEventLists\.wire\(CTX\)/.test(CONSOLE));
check('4.4 the lists are read as the console opens, and the strip drawn again', /window\.EditEventLists\.load\(CTX\)\.then\(refreshTabStrip/.test(CONSOLE));
check('4.5 the bar that says where a change is stands above the tab', /r === 'content\/testimonials' \|\| r === 'content\/lists' \? siteBarHTML\(\)/.test(CONSOLE));
check('4.6 a change tells the site', /CTX\.lists = \{[\s\S]{0,200}contentChanged: function\(\)\{ contentChanged\(\); \}/.test(CONSOLE));
var SRC = fs.readFileSync(path.join(ROOT, 'edit-event-lists.js'), 'utf8');
check('4.7 the limits are the server\'s', /MAX_ROWS = 200, MAX_FIELDS = 8, MAX_VALUE = 300, MAX_LABEL = 60/.test(SRC) &&
  /var LIST_LIMITS = \{ fields: 8, rows: 200, value: 300, label: 60 \};/.test(fs.readFileSync(path.join(__dirname, 'api.js'), 'utf8')));
check('4.8 there is no button that makes a list: one comes with its section', !/New list|Add a list|createSub\(/.test(SRC));

if (failures.length) { console.error('content-lists: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('content-lists: all ' + checks + ' checks passed');
