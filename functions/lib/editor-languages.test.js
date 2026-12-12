/* node functions/lib/editor-languages.test.js — the site editor's "Languages…" and the approval page for a language,
   the part that needs no browser (editor-languages.js, custom_editor.html, editor-template-ui.js, review.html):
     1. the switch: with `languagesOn` absent from the saved site's answer the entry stays hidden, nothing opens and
        not one request is made; with it true the entry shows;
     2. the words: what a language still needs, its state, a section's name, the rows, the list, a text's row (its box
        always editable, its direction the language's), and what a failure says;
     3. the journey through a stubbed server: the list asks once, adding sends the language, an ETB2B AI failure leaves
        "Add it anyway and type the words myself" ({ byHand: true });
     4. the wording rules: ETB2B AI and ETB2B EventSphere by name, never a bare "ET", never "Revamp CMS", and none of
        the build's own words in what a person reads;
     5. the wiring, read from the sources: the menu entry (hidden until the switch says so), the script's place, the
        editor keeping the switch; the approval page's language branch only with &lang=.
   No network, no Firebase. Exits 1 listing every failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');

var failures = [], checks = 0, pending = [];
function check(name, ok, detail) { checks++; if (!ok) failures.push(name + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }

var SRC = fs.readFileSync(path.join(ROOT, 'editor-languages.js'), 'utf8');
var EDITOR = fs.readFileSync(path.join(ROOT, 'custom_editor.html'), 'utf8');
var UI = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
var REVIEW = fs.readFileSync(path.join(ROOT, 'review.html'), 'utf8');
var EL = require('../../editor-languages.js');

/* the script as the editor runs it, on a page made of just what it touches. o: { on, search } */
function page(o) {
  var entry = { hidden: true }, calls = [], dialogs = [];
  var win = {
    document: { getElementById: function (id) { return id === 'rail-more-languages' ? entry : null; }, contains: function () { return true; } },
    location: { search: o.search || '', origin: 'https://cms.example' },
    RevampTemplateUI: { languagesOn: function () { return o.on; } }
  };
  win.window = win;
  vm.runInNewContext(SRC, win);
  function node() { return { innerHTML: '', textContent: '', hidden: false, checked: false, disabled: false, insertAdjacentHTML: function () {}, querySelector: function () { return null; }, focus: function () {} }; }
  function el() {
    var listeners = {}, body = { innerHTML: '' }, status = { textContent: '', hidden: true, insertAdjacentHTML: function (w, h) { this.extra = h; } };
    return { classList: { add: function () {} }, listeners: listeners, body: body, status: status,
      addEventListener: function (t, f) { listeners[t] = f; },
      querySelector: function (s) { return s === '.ed-dialog-body' ? body : s === '[data-lang-status]' ? status : node(); },
      querySelectorAll: function (s) { return s === '.modal-foot button' ? [node(), node(), node(), node()] : []; } };
  }
  var core = {
    answers: o.answers || [],
    authedFetch: function (url, opts) {
      calls.push({ url: url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : undefined });
      var a = core.answers.shift() || { status: 200, body: {} };
      return Promise.resolve({ ok: a.status < 400, status: a.status, text: function () { return Promise.resolve(JSON.stringify(a.body)); } });
    },
    errText: function () { return 'Something went wrong on our side. Please try again.'; }
  };
  var host = { openDialog: function (opts) { var d = { el: el(), opts: opts, closed: false, close: function () { d.closed = true; } }; dialogs.push(d); return d; }, showToast: function () {} };
  return { win: win, L: win.RevampLanguages, entry: entry, calls: calls, dialogs: dialogs, ctx: { eventId: 'qa-lang-1', core: core, host: host, state: function () { return { dirty: false }; } } };
}
function tick() { return new Promise(function (r) { setTimeout(r, 5); }); }

/* ---------- 1. the switch ---------- */
check('1 only `languagesOn: true` is on', EL.isOn({ languagesOn: true }) === true && EL.isOn({}) === false && EL.isOn(null) === false && EL.isOn({ languagesOn: 'true' }) === false && EL.isOn({ languagesOn: 1 }) === false);
var off = page({ on: false, search: '?event=qa-lang-1&lang=hi' });
check('1 off: ready() does nothing', off.L.ready(off.ctx) === false && off.entry.hidden === true && off.dialogs.length === 0 && off.calls.length === 0, { hidden: off.entry.hidden, dialogs: off.dialogs.length, calls: off.calls });
check('1 off: the menu entry opens nothing and asks nothing', off.L.openFromMenu() === null && off.L.syncEntry() === false && off.entry.hidden === true && off.calls.length === 0);
var undef = page({ on: undefined });
check('1 the switch not said at all is off', undef.L.ready(undef.ctx) === false && undef.entry.hidden === true && undef.calls.length === 0);
var noUi = page({ on: true }); delete noUi.win.RevampTemplateUI;
check('1 an editor that does not know the switch is off', noUi.L.ready(noUi.ctx) === false && noUi.entry.hidden === true && noUi.calls.length === 0);

/* ---------- 2. the words ---------- */
check('2 what a language still needs', EL.needWords({ total: 140, changed: 12 }) === '12 of 140 texts need translating' && EL.needWords({ total: 140, changed: 1 }) === '1 of 140 texts needs translating' &&
  EL.needWords({ total: 140, changed: 0 }) === 'All 140 texts are translated' && EL.needWords({ total: null }) === '' && EL.needWords({ total: 1, changed: 1 }) === '1 of 1 text needs translating',
  [EL.needWords({ total: 140, changed: 12 }), EL.needWords({ total: 1, changed: 1 })]);
check('2 a language\'s state', EL.stateWords({ pending: { id: 'a' }, published: true }).text === 'Waiting for approval' && EL.stateWords({ published: true, version: 3, publishedVersion: 3 }).text === 'Live' &&
  /^Live · newer words/.test(EL.stateWords({ published: true, version: 4, publishedVersion: 3 }).text) && EL.stateWords({ published: false }).text === 'Not live');
check('2 a section by a person\'s name for it', EL.sectionName('award-categories') === 'Award categories' && EL.sectionName('') === 'Other texts' && EL.sectionName('Search and sharing') === 'Search and sharing');
var units = [
  { key: 'Join <1>500+</1> leaders', text: '', by: '', state: 'changed', what: '', section: 'hero', count: 1 },
  { key: 'Register', text: 'पंजीकरण करें', by: 'ai', state: 'ok', what: 'Button', section: 'hero', count: 3 },
  { key: 'About the event', text: 'आयोजन के बारे में', by: 'person', state: 'ok', what: '', section: 'about', count: 1 }
];
var groups = EL.rowsOf(units);
check('2 the texts in groups of one section, in page order', groups.length === 2 && groups[0].name === 'Hero' && groups[0].units.length === 2 && groups[1].name === 'About', groups);
var hi = { code: 'hi', dir: 'ltr', name: 'Hindi' }, ar = { code: 'ar', dir: 'rtl', name: 'Arabic' };
var need = EL.unitHtml(units[0], 0, hi), done = EL.unitHtml(units[1], 1, hi), own = EL.unitHtml(units[2], 2, ar);
check('2 a text that needs translating says so, with its marks shown as they are', /class="lang-unit is-need"/.test(need) && /data-lang-need>Needs translating/.test(need) && need.indexOf('Join &lt;1&gt;500+&lt;/1&gt; leaders') !== -1, need);
check('2 a translated text carries its words in a box a person can change', /<textarea [^>]*lang="hi" dir="ltr"[^>]*>पंजीकरण करें<\/textarea>/.test(done) && !/readonly|disabled/.test(done) && /data-lang-need hidden/.test(done) && /On the site 3 times/.test(done) && /Button/.test(done), done);
check('2 a person\'s own words are marked, and a right-to-left language\'s box reads that way', /data-lang-own>Your words/.test(own) && /lang="ar" dir="rtl"/.test(own), own);
check('2 every row has its box (nothing is read-only)', (EL.unitsHtml(units, hi).match(/<textarea/g) || []).length === 3);
var list = EL.listHtml({ siteSaved: true, main: { code: 'en', name: 'English' }, choices: [{ code: 'hi', name: 'Hindi', native: 'हिन्दी' }, { code: 'ta', name: 'Tamil', native: 'தமிழ்' }],
  languages: [{ code: 'mr', name: 'Marathi', native: 'मराठी', total: 140, changed: 12, published: false, pending: null }] }, { dirty: true });
check('2 the list: each language, what it needs, its state, and the choices to add', /Marathi/.test(list) && /12 of 140 texts need translating/.test(list) && /Not live/.test(list) && /data-lang-add="hi"/.test(list) && /data-lang-add="ta"/.test(list) &&
  /Other…/.test(list) && /data-lang-open="mr"/.test(list), list);
check('2 unsaved changes in the editor are said', list.indexOf(esc(EL.UNSAVED_LINE)) !== -1 && EL.listHtml({ siteSaved: true, choices: [], languages: [] }, {}).indexOf('not saved yet') === -1);
check('2 a site never saved says to save first, and offers nothing to add', /Save the site first/.test(EL.listHtml({ siteSaved: false, choices: [{ code: 'hi', name: 'Hindi' }] }, {})) && !/data-lang-add/.test(EL.listHtml({ siteSaved: false, choices: [{ code: 'hi', name: 'Hindi' }] }, {})));
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
var core = { errText: function () { return 'Something went wrong on our side. Please try again.'; } };
check('2 a refusal the server explains is said as it is', EL.sayErr({ status: 409, message: 'The site itself is not live yet.' }, core) === 'The site itself is not live yet.');
check('2 ETB2B AI\'s own failure is said in the server\'s plain words', EL.sayErr({ status: 503, code: 'ai-unavailable', message: 'ETB2B AI is busy right now. Please try again in a minute.' }, core) === 'ETB2B AI is busy right now. Please try again in a minute.' &&
  /translated a lot/.test(EL.sayErr({ status: 429, code: 'translate-budget', message: 'ETB2B AI has translated a lot for this event today.' }, core)));
check('2 a server fault never shows its own words', EL.sayErr({ status: 500, message: 'Internal error: Firestore DEADLINE_EXCEEDED' }, core) === 'Something went wrong on our side. Please try again.');
check('2 which failures offer typing by hand', EL.aiFailed({ status: 503, code: 'ai-unavailable' }) && EL.aiFailed({ status: 429, code: 'translate-budget' }) && EL.aiFailed({ status: 0 }) && !EL.aiFailed({ status: 400, code: 'language-unknown' }) && !EL.aiFailed({ status: 409, code: 'language-page-clash' }));
check('2 the preview of a language', EL.previewUrl('qa-lang-1', 'hi') === '/preview/qa-lang-1?lang=hi');

/* ---------- 3. the journey, through a stubbed server ---------- */
pending.push((function () {
  var p = page({ on: true, answers: [
    { status: 200, body: { siteSaved: true, main: { code: 'en', name: 'English' }, choices: [{ code: 'hi', name: 'Hindi', native: 'हिन्दी' }], languages: [] } },
    { status: 503, body: { error: 'ETB2B AI is busy right now. Please try again in a minute.', code: 'ai-unavailable', retryable: true } },
    { status: 200, body: { lang: 'hi', name: 'Hindi', version: 1, total: 3, translated: 0, changed: 3, message: '' } },
    { status: 200, body: { code: 'hi', name: 'Hindi', native: 'हिन्दी', dir: 'ltr', version: 1, units: [] } }
  ] });
  check('3 on: the entry shows, and nothing is asked until it is opened', p.L.ready(p.ctx) === true && p.entry.hidden === false && p.calls.length === 0 && p.dialogs.length === 0);
  p.L.openFromMenu();
  return tick().then(function () {
    var d = p.dialogs[0];
    check('3 the list is asked for once, for this event only', p.calls.length === 1 && p.calls[0].method === 'GET' && p.calls[0].url === '/api/event/site/languages?eventId=qa-lang-1', p.calls);
    check('3 the list is on screen', /data-lang-add="hi"/.test(d.el.body.innerHTML), d.el.body.innerHTML.slice(0, 300));
    function target(attrs) { return { closest: function () { return { hasAttribute: function (a) { return a in attrs; }, getAttribute: function (a) { return attrs[a]; } }; } }; }
    d.el.listeners.click({ target: target({ 'data-lang-add': 'hi', 'data-lang-name': 'Hindi' }) });
    check('3 while ETB2B AI works, it says so', d.el.status.textContent === EL.BUSY_ADD, d.el.status.textContent);
    return tick().then(function () {
      check('3 adding sends the event and the language, nothing else', p.calls[1].method === 'POST' && p.calls[1].url === '/api/event/site/language' && JSON.stringify(p.calls[1].body) === '{"eventId":"qa-lang-1","lang":"hi"}', p.calls[1]);
      check('3 ETB2B AI did not answer: its plain sentence, the language not added, and the way on by hand', /ETB2B AI is busy right now/.test(d.el.status.textContent) && /Hindi was not added/.test(d.el.status.textContent) &&
        d.el.status.extra.indexOf(EL.BY_HAND) !== -1 && /data-lang-byhand="hi"/.test(d.el.status.extra) && d.closed === false, [d.el.status.textContent, d.el.status.extra]);
      d.el.listeners.click({ target: target({ 'data-lang-byhand': 'hi', 'data-lang-name': 'Hindi' }) });
      return tick();
    }).then(function () {
      check('3 "Add it anyway" adds the language without ETB2B AI', JSON.stringify(p.calls[2].body) === '{"eventId":"qa-lang-1","lang":"hi","byHand":true}', p.calls[2]);
      check('3 and opens the language, where every word can be typed', d.closed === true && p.dialogs.length === 2 && p.calls[3] && p.calls[3].url === '/api/event/site/language?eventId=qa-lang-1&lang=hi', p.calls.slice(3));
    });
  });
})());
pending.push((function () {
  var p = page({ on: true, search: '?event=qa-lang-1&lang=hi', answers: [{ status: 200, body: { code: 'hi', name: 'Hindi', dir: 'ltr', version: 1, units: [] } }] });
  p.L.ready(p.ctx);
  return tick().then(function () {
    check('3 ?lang=hi on the editor\'s address opens Hindi straight away', p.dialogs.length === 1 && p.calls.length === 1 && p.calls[0].url === '/api/event/site/language?eventId=qa-lang-1&lang=hi', p.calls);
    check('3 a language\'s screen does not close on Escape or a click outside (typed words are kept)', p.dialogs[0].opts.modal === true);
  });
})());

/* ---------- 4. the wording ---------- */
var words = SRC.replace(/\/\*[\s\S]*?\*\//g, '');
var said = (words.match(/'(?:[^'\\\n]|\\.)*'/g) || []).filter(function (s) { return /[A-Za-z]{3,} [A-Za-z]{2,}/.test(s) && !/^'[\[.#]|data-|class=|<\w+ /.test(s); }).join('\n') +
  [EL.LEAD, EL.LIST_LEAD, EL.MARK_LINE, EL.UNSAVED_LINE, EL.BUSY_ADD, EL.BY_HAND].join('\n');
check('4 never a bare "ET", never "Revamp CMS"', !/\bET\b/.test(words) && words.indexOf('Revamp CMS') === -1 && !/\bET\b/.test(list));
check('4 the AI is ETB2B AI by name', /ETB2B AI is translating/.test(EL.BUSY_ADD) && !/\bthe AI\b|\bAI model\b|Gemini|Claude|GPT/i.test(said));
check('4 none of the build\'s own words in what a person reads', !/\b(dictionary|locale|unit|units|key|keys|token|JSON|payload|string|strings|i18n|l10n)\b/i.test(said), (said.match(/.*\b(dictionary|locale|unit|units|key|keys|token|JSON|payload|string|strings|i18n|l10n)\b.*/i) || [''])[0]);
check('4 the marks are explained once, in plain words', /Keep them around the same words: they are the page’s formatting/.test(EL.MARK_LINE));
check('4 the menu entry\'s words', /id="rail-more-languages" hidden>Languages…<small>Offer the site in Hindi and other languages<\/small>/.test(EDITOR));

/* ---------- 5. the wiring ---------- */
check('5 the entry is in More, hidden until the switch says so', /<button type="button" role="menuitem" id="rail-more-languages" hidden>/.test(EDITOR) &&
  EDITOR.indexOf('id="rail-more-menu"') < EDITOR.indexOf('id="rail-more-languages"') && EDITOR.indexOf('id="rail-more-languages"') < EDITOR.indexOf('id="rail-more-versions"') && (EDITOR.match(/id="rail-more-languages"/g) || []).length === 1);
check('5 the script is on the page, before the editor\'s own', EDITOR.indexOf('<script src="editor-languages.js"></script>') !== -1 && EDITOR.indexOf('<script src="editor-languages.js"></script>') < EDITOR.indexOf('<script src="editor-template-ui.js"></script>'));
check('5 More asks the switch each time it opens; the entry opens the list', /window\.RevampLanguages\.syncEntry\(\)/.test(EDITOR) && /getElementById\('rail-more-languages'\)\.addEventListener\('click'[\s\S]{0,120}RevampLanguages\.openFromMenu\(\)/.test(EDITOR));
check('5 the editor hands it the event, once the site is open', /window\.RevampLanguages\.ready\(\{ eventId: editorEventId, core: window\.RevampCore/.test(EDITOR));
check('5 the editor keeps the switch from the saved site\'s answer, off unless it says true', /languagesOn = !!site && site\.languagesOn === true;/.test(UI) && /var languagesOn = false;/.test(UI) && /languagesOn: function \(\) \{ return languagesOn; \}/.test(UI));
check('5 the script asks only its own routes', (SRC.match(/'\/api\/[^'?]*/g) || []).every(function (u) { return /^'\/api\/event\/site\/languages?(\/(translate|remove|request))?$/.test(u); }), SRC.match(/'\/api\/[^'?]*/g));
check('5 every request goes through one place, behind the switch', (words.match(/authedFetch\(/g) || []).length === 1 && /function openFromMenu\(\) \{ return on\(\) && usable\(ctx\) \? open\(ctx\) : null; \}/.test(SRC) && /if \(!syncEntry\(\) \|\| !usable\(ctx\)\) return false;/.test(SRC));
check('5 the script is a file the server sends', require('./access').isServableFile('editor-languages.js') === true);
check('5 the script parses as the browser\'s kind (no let/const/arrow)', !/\b(let|const)\s|=>/.test(words));

/* the approval page */
check('5 review.html: a language\'s request only with &lang=', /var langCode = \/\^\[a-z\]\{2,3\}\$\/\.test\(String\(qs\.get\('lang'\) \|\| ''\)\) \? String\(qs\.get\('lang'\)\) : '';/.test(REVIEW) && /if \(langCode\) loadLang\(\); else load\(\);/.test(REVIEW));
check('5 review.html: without it the page starts as before (one load, the site\'s own)', (REVIEW.match(/\bloadLang\(\)/g) || []).length >= 2 && /function load\(\)\{\s*return C\.fetchApproval\(eventId, requestId\)/.test(REVIEW));
check('5 review.html: the language\'s routes', REVIEW.indexOf("'/api/event/site/language/approval?eventId='") !== -1 && REVIEW.indexOf("'/api/event/site/language/decide'") !== -1 &&
  /\{ eventId: eventId, id: data\.request\.id, decision: decision, note: note0 \}/.test(REVIEW));
var langPart = REVIEW.slice(REVIEW.indexOf('a language of the site, for approval'), REVIEW.indexOf('if (langCode) loadLang(); else load();'));
check('5 review.html: sending back needs a reason; the proposed page beside the live one', /decision === 'reject' && !note0/.test(langPart) && /data\.proposedPath/.test(langPart) && /data\.livePath \|\| data\.mainLivePath/.test(langPart) && /id="f-before"/.test(langPart) && /id="f-after"/.test(langPart));
check('5 review.html: the changed texts, before and after, and who wrote them', /function langChangeHtml\(it\)/.test(langPart) && /it\.before/.test(langPart) && /it\.after/.test(langPart) && /Translated by ETB2B AI/.test(langPart) && /Written by a person/.test(langPart));
check('5 review.html: the same wording rules', !/\bET\b/.test(langPart.replace(/\/\*[\s\S]*?\*\//g, '')) && langPart.indexOf('Revamp CMS') === -1 && !/\b(dictionary|locale)\b/i.test(langPart));
/* the page's script still parses */
var script = /<script>\s*\(function\(\)\{\s*var C = window\.RevampCore[\s\S]*?<\/script>/.exec(REVIEW);
var parses = true; try { new vm.Script(script[0].replace(/^<script>/, '').replace(/<\/script>$/, '')); } catch (e) { parses = e.message; }
check('5 review.html: its script parses', parses === true, parses);

Promise.all(pending).then(function () {
  if (failures.length) { console.error('editor-languages: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - ')); process.exit(1); }
  console.log('editor-languages: all ' + checks + ' checks passed');
  process.exit(0);
}, function (err) { console.error('editor-languages: the run failed\n' + (err && err.stack)); process.exit(1); });
