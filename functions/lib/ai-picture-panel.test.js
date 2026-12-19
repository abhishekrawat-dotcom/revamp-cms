// node functions/lib/ai-picture-panel.test.js — ETB2B AI's new pictures, the chat panel's half (editor-template-ui.js).
// The panel's decisions about a new picture live in one block of that file, between the two "aiPictureRules" marks,
// that uses nothing else of the editor; this runs that block, as it is, in node:
//   checkAsk         whether the AI's answer about a new picture can be used before anything is paid for;
//   askUntilAnswered phase 2 asked once more on no answer (never a second paid picture: the server answers the one
//                    it made), and again every few seconds while it is still being made, for a limited time;
//   outcome          phase 2's answer as the new picture's address, or the reason in plain words;
//   failedLine       "nothing changed" said only when that is true of the whole message;
//   shows            whether a reworked section really draws the new picture (the model may leave it out);
//   offerAgain       when a picture read back with the conversation gets "Use this picture".
// Then that runAiTurn, requestPicture and the conversation's history use those rules, and do not decide otherwise
// (read from the source). No network, no AI, no browser.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

var ROOT = path.join(__dirname, '..', '..');
var SRC = fs.readFileSync(path.join(ROOT, 'editor-template-ui.js'), 'utf8');
var passed = 0, failed = 0;
function show(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail !== undefined ? ' — ' + show(detail) : ''));
}

/* ======================= the block, run on its own ======================= */
var BEGIN = '/* aiPictureRules:begin', END = '/* aiPictureRules:end */';
var at = SRC.indexOf(BEGIN), to = SRC.indexOf(END);
check('D.0 the rules block is marked once', at !== -1 && to > at && SRC.indexOf(BEGIN, at + 1) === -1 && SRC.indexOf(END, to + 1) === -1, { at: at, to: to });
var BLOCK = SRC.slice(at, to);
// nothing of the editor: an empty context has no window, document, canvas or event, so a use of one would throw
var ctx = vm.createContext({});
vm.runInContext(BLOCK, ctx, { filename: 'editor-template-ui.js#aiPictureRules' });
var R = ctx.aiPictureRules;
check('D.0 the block defines aiPictureRules', !!R && typeof R.checkAsk === 'function');
// (a property of what it is given, such as c.eventId, is its own)
check('D.0 the block names nothing of the editor', !/(^|[^.\w$])(window|document|canvas|eventId|turnId|RevampAuth|RevampAiPicture|fetch|localStorage|setTimeout|madePic|offerPicture)\b/.test(BLOCK.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')));
check('D.0 the panel uses the block\'s words for where a picture goes', /var AI_PICTURE_WHERE = aiPictureRules\.WHERE;/.test(SRC));

var EVENT = 'qa-aipic-1';
var GEN = 'https://storage.googleapis.com/b/events/' + EVENT + '/generated/1730600000000-chat-place-AbCd1234.png';
function madeHere(url) { return String(url).indexOf('https://storage.googleapis.com/b/events/' + EVENT + '/generated/') === 0; }

/* ======================= D.1 checkAsk ======================= */
(function () {
  function ctxOf(over) {
    return Object.assign({ loaded: true, eventId: EVENT, turnId: 'TurnAbc1234', attached: [], known: function (id) { return id === 'hero-1' || id === 'agenda-1'; }, edits: [] }, over || {});
  }
  var swap = { n: 1, sectionId: 'hero-1', placement: 'hero', slot: 0, apply: 'swap', kind: 'place', alt: 'Mumbai skyline at dusk', subject: 'The Mumbai skyline at dusk, calm sea' };
  var ok = R.checkAsk(swap, ctxOf());
  check('D.1 a well-formed swap is used', ok.ask && !ok.note && ok.ask.n === 1 && ok.ask.sectionId === 'hero-1' && ok.ask.placement === 'hero' && ok.ask.apply === 'swap', ok);
  check('D.1 it carries only its own fields (no label: the panel names the section)', ok.ask && Object.keys(ok.ask).sort().join() === 'alt,apply,frame,kind,n,placement,sectionId,slot,subject', ok.ask && Object.keys(ok.ask));
  /* owner, 16 Nov 2026: the shape the picture is made in comes with it, as 'W:H' only, for the frame a rework adds */
  check('D.1 the shape it is made in is kept as W:H', R.checkAsk(Object.assign({}, swap, { frame: '16:9' }), ctxOf()).ask.frame === '16:9' &&
    R.checkAsk(Object.assign({}, swap, { frame: '1152:380' }), ctxOf()).ask.frame === '1152:380' && ok.ask.frame === '' &&
    R.checkAsk(Object.assign({}, swap, { frame: '16:9;height:9999px' }), ctxOf()).ask.frame === '' && R.checkAsk(Object.assign({}, swap, { frame: { w: 4, h: 3 } }), ctxOf()).ask.frame === '');

  var notLoaded = R.checkAsk(swap, ctxOf({ loaded: false }));
  check('D.1 the placing part not loaded: said, nothing made', !notLoaded.ask && /could not load the part that puts pictures in/.test(notLoaded.note), notLoaded);
  var noTurn = R.checkAsk(swap, ctxOf({ turnId: '' }));
  check('D.1 no turn to make it for: said', !noTurn.ask && /could not be started/.test(noTurn.note), noTurn);
  var noEvent = R.checkAsk(swap, ctxOf({ eventId: '' }));
  check('D.1 no event: said', !noEvent.ask && /could not be started/.test(noEvent.note), noEvent);
  check('D.1 not loaded is said first, even for an answer that is not usable', /could not load/.test(R.checkAsk({ n: 0 }, ctxOf({ loaded: false })).note));

  /* the number follows the numbered pictures: six attached at most, then up to 32 taken out of documents (40 with room) */
  [0, 42, -1, 'x', null, 2.5].forEach(function (n) {
    var r = R.checkAsk(Object.assign({}, swap, { n: n }), ctxOf());
    check('D.1 number ' + show(n) + ' is not usable', n === 2.5 ? !!r.ask && r.ask.n === 2 : !r.ask && /could not be used/.test(r.note), r);
  });
  check('D.1 number 7 (after six attached pictures) is used', !!R.checkAsk(Object.assign({}, swap, { n: 7 }), ctxOf({ attached: ['a', 'b', 'c', 'd', 'e', 'f'] })).ask);
  var thirty = []; for (var k = 0; k < 30; k++) thirty.push('u' + k);
  check('D.1 number 31 (after six attached and 24 taken out of a document, of the 32 it may hold) is used', !!R.checkAsk(Object.assign({}, swap, { n: 31 }), ctxOf({ attached: thirty })).ask);
  check('D.1 …and a number one of those has is not', !R.checkAsk(Object.assign({}, swap, { n: 12 }), ctxOf({ attached: thirty })).ask);
  var clash = R.checkAsk(swap, ctxOf({ attached: ['https://storage.googleapis.com/b/events/' + EVENT + '/chat/1.png'] }));
  check('D.1 a number an attached picture already has is not usable', !clash.ask && /could not be used/.test(clash.note), clash);
  check('D.1 the number after the attached ones is used', !!R.checkAsk(Object.assign({}, swap, { n: 2 }), ctxOf({ attached: ['u1'] })).ask);

  ['nav', 'footer', '', 'hasOwnProperty', 'toString', null, 3].forEach(function (p) {
    var r = R.checkAsk(Object.assign({}, swap, { placement: p }), ctxOf());
    check('D.1 placement ' + show(p) + ' is not usable', !r.ask && /could not be used/.test(r.note), r);
  });
  ['background', 'picture'].forEach(function (p) {
    check('D.1 placement ' + p + ' is used', !!R.checkAsk(Object.assign({}, swap, { placement: p, sectionId: 'agenda-1' }), ctxOf()).ask);
  });
  ['', 'replace', null].forEach(function (a) {
    var r = R.checkAsk(Object.assign({}, swap, { apply: a }), ctxOf());
    check('D.1 apply ' + show(a) + ' is not usable', !r.ask && /could not be used/.test(r.note), r);
  });
  ['a string', 42, true].forEach(function (x) {
    check('D.1 an answer that is not an object (' + show(x) + ') is not usable', /could not be used/.test(R.checkAsk(x, ctxOf()).note || ''));
  });
  var gone = R.checkAsk(Object.assign({}, swap, { sectionId: 'speakers-1' }), ctxOf());
  check('D.1 a section no longer on the page: said', !gone.ask && /no longer on the page/.test(gone.note), gone);

  var rework = { n: 1, sectionId: 'agenda-1', placement: 'background', slot: 0, apply: 'rework', kind: 'place', alt: 'a hall', subject: 'a quiet hall' };
  var noJob = R.checkAsk(rework, ctxOf());
  check('D.1 a rework with no section rework that names it: not used (it would be paid for and never placed)', !noJob.ask && /could not be used/.test(noJob.note), noJob);
  var otherJob = R.checkAsk(rework, ctxOf({ edits: [{ sectionId: 'agenda-1', instruction: 'x', pictures: [2] }] }));
  check('D.1 a rework whose section rework names another picture: not used', !otherJob.ask, otherJob);
  var withJob = R.checkAsk(rework, ctxOf({ edits: [{ sectionId: 'agenda-1', instruction: 'x', pictures: [1] }] }));
  check('D.1 a rework with the section rework that names it: used', !!withJob.ask && withJob.ask.apply === 'rework', withJob);

  var long = R.checkAsk(Object.assign({}, swap, { alt: '  a  ' + new Array(200).join('b'), subject: 'x\n\n' + new Array(200).join('y'), slot: -3 }), ctxOf());
  check('D.1 alt in one line, at most 150 characters', long.ask && long.ask.alt.length === 150 && /^a b/.test(long.ask.alt), long.ask && long.ask.alt.length);
  check('D.1 subject in one line, at most 140 characters', long.ask && long.ask.subject.length === 140 && /^x y/.test(long.ask.subject), long.ask && long.ask.subject.length);
  check('D.1 a negative slot is 0 (not named)', long.ask && long.ask.slot === 0);
  check('D.1 a slot given as text is a number', R.checkAsk(Object.assign({}, swap, { slot: '2' }), ctxOf()).ask.slot === 2);

  check('D.1 usesPicture: the entry that names the number', R.usesPicture({ pictures: [1, 3] }, 3) === true);
  check('D.1 usesPicture: not another number, nor none', R.usesPicture({ pictures: [1] }, 3) === false && R.usesPicture({}, 1) === false && R.usesPicture({ pictures: '3' }, 3) === false && R.usesPicture({ pictures: [0] }, 0) === false && R.usesPicture(null, 1) === false);
})();

/* ======================= D.2 phase 2 asked again: when, and how often ======================= */
(function () {
  var W = 150000;
  function next(r, retried, waited) { return R.nextRequest(r, { retried: !!retried, waited: waited || 0, waitMs: W }); }
  check('D.2 no answer: asked once more', next(null) === 'retry');
  check('D.2 no answer after the second ask: stops', next(null, true) === 'stop');
  check('D.2 an error page in front of the API (5xx, not JSON): asked once more', next({ ok: false, status: 502, body: null }) === 'retry');
  check('D.2 ... but only once', next({ ok: false, status: 503, body: null }, true) === 'stop');
  check('D.2 the server\'s own failure (JSON body): stands — it was paid and counted', next({ ok: false, status: 502, body: { error: 'x', code: 'chat-picture-store' } }) === 'stop');
  check('D.2 the stale sentence (504 with a body): stands', next({ ok: false, status: 504, body: { error: 'x' } }) === 'stop');
  check('D.2 the day\'s limit (429): stands', next({ ok: false, status: 429, body: { error: 'x' } }) === 'stop');
  check('D.2 a 4xx without a body is not asked again', next({ ok: false, status: 404, body: null }) === 'stop');
  check('D.2 still being made (409): waited for', next({ ok: false, status: 409, body: { error: 'busy' } }, false, 1000) === 'wait');
  check('D.2 ... also after the retry', next({ ok: false, status: 409, body: null }, true, 1000) === 'wait');
  check('D.2 ... until the wait is used up', next({ ok: false, status: 409, body: { error: 'busy' } }, false, W) === 'stop');
  check('D.2 a picture: stands', next({ ok: true, status: 200, body: { url: GEN } }) === 'stop');

  // the loop itself, over a scripted server and a clock that moves only when it waits
  function run(answers, waitMs, pollMs) {
    var calls = 0, clock = 0, waits = 0;
    function once() { var r = answers.length ? answers.shift() : { ok: false, status: 409, body: { error: 'busy' } }; calls++; return Promise.resolve(r); }
    function wait(ms) { waits++; clock += ms; return Promise.resolve(); }
    return R.askUntilAnswered(once, wait, function () { return clock; }, waitMs || W, pollMs || 5000).then(function (r) { return { r: r, calls: calls, waits: waits, clock: clock }; });
  }
  var made = { ok: true, status: 200, body: { url: GEN } };
  return Promise.all([
    run([made]).then(function (o) { check('D.2 a picture at once: one call', o.calls === 1 && o.r === made, o); }),
    run([null, made]).then(function (o) { check('D.2 dropped, then the picture (the server answers the one it made): two calls, the picture', o.calls === 2 && o.r === made, o); }),
    run([null, null, made]).then(function (o) { check('D.2 dropped twice: two calls, never a third — the owner is told', o.calls === 2 && o.r === null, o); }),
    run([{ ok: false, status: 502, body: null }, { ok: false, status: 502, body: null }]).then(function (o) { check('D.2 two error pages: two calls', o.calls === 2 && o.r.status === 502, o); }),
    run([{ ok: false, status: 502, body: { error: 'saved failed', code: 'chat-picture-store' } }, made]).then(function (o) { check('D.2 a failure the server stated: one call, it stands', o.calls === 1 && o.r.status === 502, o); }),
    run([null, { ok: false, status: 409, body: { error: 'busy' } }, { ok: false, status: 409, body: { error: 'busy' } }, made]).then(function (o) {
      check('D.2 dropped, then still being made, then made: waited for, every 5 s, no paid call more', o.calls === 4 && o.waits === 2 && o.r === made && o.clock === 10000, o);
    }),
    run([], 150000, 5000).then(function (o) {
      check('D.2 still being made for good: asked every 5 s for 150 s, then it stops', o.calls === 31 && o.waits === 30 && o.r.status === 409, o);
    }),
    run([{ ok: false, status: 409, body: null }, null, made]).then(function (o) {
      check('D.2 a wait does not use up the one retry', o.calls === 3 && o.r === made, o);
    })
  ]);
})().then(function () {

/* ======================= D.3 phase 2's answer ======================= */
(function () {
  var got = R.outcome({ ok: true, status: 200, body: { url: GEN, n: 1 } }, madeHere);
  check('D.3 a picture of this event\'s own generated ones is used', got.url === GEN && !got.why, got);
  var foreign = R.outcome({ ok: true, status: 200, body: { url: 'https://storage.googleapis.com/b/events/other-event/generated/x.png' } }, madeHere);
  check('D.3 an address that is not this event\'s own is not used [C14]', !foreign.url && /not this event’s own/.test(foreign.why) && /Nothing on your site changed/.test(foreign.why), foreign);
  var upload = R.outcome({ ok: true, status: 200, body: { url: 'https://storage.googleapis.com/b/events/' + EVENT + '/chat/x.png' } }, madeHere);
  check('D.3 the event\'s own address outside generated/ is not used', !upload.url, upload);
  var odd = R.outcome({ ok: true, status: 200, body: { url: { toString: function () { return GEN; } } } }, madeHere);
  check('D.3 an address that is not text is not used', !odd.url && /error 200/.test(odd.why), odd);
  var stated = R.outcome({ ok: false, status: 422, body: { error: 'The picture model would not make this picture. Nothing on your site changed — try describing a different scene.', code: 'ai-blocked' } }, madeHere);
  check('D.3 the server\'s sentence is said as it is', /would not make this picture/.test(stated.why), stated);
  var page = R.outcome({ ok: false, status: 502, body: null }, madeHere);
  check('D.3 an error page: its number, and that nothing changed', /error 502/.test(page.why) && /Nothing on your site changed/.test(page.why), page);
  var none = R.outcome(null, madeHere);
  check('D.3 no answer: could not be reached, nothing changed', /could not be reached/.test(none.why) && /Nothing on your site changed/.test(none.why), none);
  var okButError = R.outcome({ ok: false, status: 200, body: { url: GEN } }, madeHere);
  check('D.3 only an ok answer gives a picture', !okButError.url, okButError);
  check('D.3 a picture that is not held is not marked held', got.held === undefined, got);
  /* the lead's rule after QA follow-up 2: a picture whose check found what its place takes none of, twice, is made but
     kept off the page — it goes to the tray, and the server's sentence says why */
  var heldWhy = 'I made the new picture twice, and the second one still had people in it, but this place shows no people, so I did not put it on the page.';
  var held = R.outcome({ ok: true, status: 200, body: { url: GEN, n: 1, held: true, heldWhy: heldWhy } }, madeHere);
  check('D.3 a picture kept off the page by its check: its address, held, and the server\'s sentence', held.url === GEN && held.held === true && held.why === heldWhy, held);
  var heldBare = R.outcome({ ok: true, status: 200, body: { url: GEN, n: 1, held: true } }, madeHere);
  check('D.3 … with no sentence from the server, a plain one of its own', heldBare.held === true && /did not pass its check, so I did not put it on the page/.test(heldBare.why), heldBare);
  var heldForeign = R.outcome({ ok: true, status: 200, body: { url: 'https://storage.googleapis.com/b/events/other-event/generated/x.png', held: true, heldWhy: heldWhy } }, madeHere);
  check('D.3 … and only from this event\'s own generated pictures', !heldForeign.url && /not this event’s own/.test(heldForeign.why), heldForeign);
  check('D.3 "held" only when the server says true', R.outcome({ ok: true, status: 200, body: { url: GEN, held: 'yes' } }, madeHere).held === undefined);
})();

/* ======================= D.3b jobsOf: the pictures an answer asks for (the advanced picture assistant, Step 0) ======================= */
(function () {
  var one = { n: 1, sectionId: 'hero-1', placement: 'hero', slot: 0, apply: 'swap', kind: 'place', alt: 'a', subject: 's' };
  var got = R.jobsOf({ newPicture: one });
  check('D.3b an answer of one picture (every answer before jobs) is job 0, its fields as they are', got.length === 1 && got[0].k === 0 && got[0].sectionId === 'hero-1' && got[0].apply === 'swap' && one.k === undefined, got);
  check('D.3b no picture: none', R.jobsOf({}).length === 0 && R.jobsOf(null).length === 0 && R.jobsOf({ newPicture: 'x' }).length === 0);
  var many = R.jobsOf({ newPicture: one, pictureJobs: [Object.assign({}, one, { k: 0 }), Object.assign({}, one, { k: 1, sectionId: 'agenda-1' }), null, Object.assign({}, one, { k: 1, sectionId: 'dup' }),
    Object.assign({}, one, { k: 2, sectionId: 'fifth' })] });
  check('D.3b pictureJobs: the first 4 only, a number used twice kept once (the first)',
    many.length === 2 && many[0].k === 0 && many[1].k === 1 && many[1].sectionId === 'agenda-1' && many.every(function (j) { return j.sectionId !== 'dup' && j.sectionId !== 'fifth'; }), many);
  var numberless = R.jobsOf({ pictureJobs: [one, Object.assign({}, one, { sectionId: 'agenda-1', k: 'x' })] });
  check('D.3b … one with no number takes its place in the list', numberless.length === 2 && numberless[0].k === 0 && numberless[1].k === 1, numberless);
  check('D.3b the rules block says how many pictures one message makes (functions/lib/picture-job.js MAX_JOBS)', R.MAX_JOBS === require('./picture-job').MAX_JOBS, R.MAX_JOBS);
  var req = (SRC.slice(SRC.indexOf('function requestPicture('), SRC.indexOf('function requestPicture(') + 900));
  check('D.3b requestPicture names the job only past the first, so a turn of one picture asks as it always did',
    /function requestPicture\(turnId, k\) \{/.test(req) && /var ask = \{ eventId: eventId, step: 'picture', turnId: turnId \};\s*if \(k > 0 && k < aiPictureRules\.MAX_JOBS\) ask\.job = k;/.test(req) && /body: JSON\.stringify\(ask\)/.test(req), req);
})();

/* ======================= D.4 a picture that could not be made: what is said ======================= */
(function () {
  var why = 'The picture model answered without a picture. Nothing on your site changed — ask again.';
  check('D.4 the picture alone: nothing changed, as the server says', R.failedLine(why, 1, 0) === why);
  check('D.4 the picture and the rework that only puts it in: still nothing changed', R.failedLine(why, 2, 1) === why);
  check('D.4 the picture and a wording change: no picture was changed', R.failedLine(why, 2, 0) === 'The picture model answered without a picture. No picture was changed — ask again.', R.failedLine(why, 2, 0));
  check('D.4 the picture, its rework and a design change: no picture was changed', /No picture was changed/.test(R.failedLine(why, 3, 1)) && !/Nothing on/.test(R.failedLine(why, 3, 1)));
  check('D.4 the editor\'s own sentences are reworded too', /No picture was changed/.test(R.failedLine(R.outcome(null, madeHere).why, 2, 0)) && /No picture was changed/.test(R.failedLine(R.outcome({ ok: false, status: 502, body: null }, madeHere).why, 2, 0)));
  // every failure the server can answer phase 2 with says the site did not change, so the rewording finds it
  var S = require('./chat-picture').SENTENCES;
  ['limit', 'failLimit', 'ai-blocked', 'ai-timeout', 'chat-picture-stale', 'ai-bad-output', 'ai-quota', 'ai-unavailable', 'ai-config', 'ai-rejected',
    'chat-picture-store', 'chat-picture-state', 'chat-picture-limit'].forEach(function (k) {
    var line = R.failedLine(S[k], 2, 0);
    check('D.4 server sentence "' + k + '" with other changes: no picture was changed', typeof S[k] === 'string' && /No picture was changed/.test(line) && !/Nothing on your site changed/.test(line), line);
  });
})();

/* ======================= D.5 does a reworked section draw the new picture? ======================= */
(function () {
  var U = GEN, Q = '&quot;';
  var yes = {
    'an <img> src': '<section data-rv-section="agenda"><img src="' + U + '" alt="A quiet hall"></section>',
    'a <source> srcset of one': '<picture><source srcset="' + U + '"><img src="old.jpg"></picture>',
    'a srcset among others': '<img src="old.jpg" srcset="old.jpg 1x, ' + U + ' 2x">',
    'an inline background, as the browser writes it': '<div class="bg" style="background-image: url(' + Q + U + Q + ');"></div>',
    'an inline background in single quotes': '<div style="background:url(\'' + U + '\') center/cover"></div>',
    'a stylesheet url("…")': '[data-rv-section="agenda"] .bg { background: linear-gradient(rgba(0,0,0,.5), rgba(0,0,0,.5)), url("' + U + '") center / cover; }',
    'a stylesheet url(…) without quotes': '.bg{background-image:url(' + U + ')}',
    'a <style> inside the section': '<section><style data-rv-custom-css="">.x{background:url("' + U + '")}</style><div class="x"></div></section>',
    'an svg <image>': '<svg><image href="' + U + '" width="10" height="10"></image></svg>',
    'a video poster': '<video poster="' + U + '"></video>',
    'its address with ?v=': '<img src="' + U + '?v=1730600000">',
    'its WebP copy': '<img src="' + U + '.rv-0a1b2c3d.1600x900.w800.webp">'
  };
  Object.keys(yes).forEach(function (k) { check('D.5 drawn: ' + k, R.shows(yes[k], U) === true, yes[k]); });
  var no = {
    'the old picture only': '<section><img src="https://storage.googleapis.com/b/events/' + EVENT + '/generated/old.png" alt="old"></section>',
    'named in an alt text': '<img src="old.jpg" alt="' + U + '">',
    'a lazy data-src the page never reads': '<img data-src="' + U + '" src="old.jpg">',
    'a link to it': '<a href="' + U + '">the picture</a>',
    'a longer address that starts the same': '<img src="' + U + 'x">',
    'a stylesheet url() of a longer address': '.bg{background:url("' + U + '2")}',
    'its dots taken as any character': '<img src="' + U.replace('storage.googleapis.com', 'storageXgoogleapis.com') + '">',
    'a comment': '<!-- ' + U + ' --><div></div>',
    'nothing': ''
  };
  Object.keys(no).forEach(function (k) { check('D.5 not drawn: ' + k, R.shows(no[k], U) === false, no[k]); });
  check('D.5 no address: false', R.shows('<img src="x">', '') === false);
})();

/* ======================= D.6 a picture read back with the conversation ======================= */
(function () {
  check('D.6 applied: put in, no button', R.offerAgain('applied', null) === false && R.offerAgain('applied', false) === false);
  check('D.6 undone: taken back on purpose, no button', R.offerAgain('undone', false) === false);
  check('D.6 partly, and the page shows it: no button', R.offerAgain('partly', true) === false);
  check('D.6 partly, and the page does not show it (left out, sent to the tray a reload emptied): the button', R.offerAgain('partly', false) === true);
  check('D.6 partly, and the page cannot be read: the button (never lost)', R.offerAgain('partly', null) === true);
  check('D.6 not done, or closed while it was made: the button', R.offerAgain('failed', null) === true && R.offerAgain('applying', null) === true && R.offerAgain('', null) === true);
})();

/* ======================= D.7 the panel uses the rules (read from the source) ======================= */
(function () {
  function body(name) {
    var i = SRC.indexOf('function ' + name + '(');
    if (i === -1) return '';
    var open = SRC.indexOf('{', i), depth = 0;
    for (var j = open; j < SRC.length; j++) {
      if (SRC[j] === '{') depth++;
      else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1);
    }
    return '';
  }
  var req = body('requestPicture'), turn = body('runAiTurn'), hist = body('drawHistoryPicture'), keep = body('keepMadePicture');
  check('D.7 requestPicture asks through askUntilAnswered, with the panel\'s wait and poll', /aiPictureRules\.askUntilAnswered\(once, pause, function \(\) \{ return Date\.now\(\); \}, AI_PICTURE_WAIT_MS, AI_PICTURE_POLL_MS\)/.test(req), req.slice(-300));
  check('D.7 requestPicture sends only the event, the step and the turn — and which of its pictures, past the first (no prompt from the browser)',
    /var ask = \{ eventId: eventId, step: 'picture', turnId: turnId \};\s*if \(k > 0 && k < aiPictureRules\.MAX_JOBS\) ask\.job = k;/.test(req) && /body: JSON\.stringify\(ask\)/.test(req) && (req.match(/ask\.\w+ =/g) || []).length === 1);
  check('D.7 runAiTurn checks the answer with checkAsk, before anything is paid for', /aiPictureRules\.checkAsk\(result\.newPicture, \{ loaded: !!P, eventId: eventId, turnId: turnId, attached: attached, known: known, edits: edits \}\)/.test(turn));
  check('D.7 checkAsk runs before the turn\'s checkpoint and before phase 2', turn.indexOf('aiPictureRules.checkAsk') !== -1 && turn.indexOf('aiPictureRules.checkAsk') < turn.indexOf('t.before = canvas.snapshot()') &&
    turn.indexOf('t.before = canvas.snapshot()') < turn.indexOf('var pictureMade = np ? makeNewPicture()'));
  check('D.7 phase 2\'s answer is read with outcome (this event\'s own generated pictures only)', /aiPictureRules\.outcome\(r, madeHere\)/.test(turn));
  check('D.7 a failure is worded with failedLine over the planned items', /aiPictureRules\.failedLine\(why, items\.length, edits\.filter\(usesNew\)\.length\)/.test(turn));
  check('D.7 the picture is placed after the page\'s other changes and before the undo step', turn.indexOf('placeNewPicture(changedEls, done, said)') !== -1 &&
    turn.indexOf('placeNewPicture(changedEls, done, said)') < turn.indexOf('commitNow()'));
  check('D.7 one undo step for the whole change, recorded only when something took effect', /var changed = done\.length \? commitNow\(\) : false;/.test(turn) && (turn.match(/commitNow\(\)/g) || []).length === 1);
  // the rework that puts the new picture in
  check('D.7 a rework counts the picture as put in only when the rewritten section draws it',
    /var drawn = fresh\.outerHTML \+ '\\n' \+ \(code\.cssIsOwn && canvas\.sectionCss \? canvas\.sectionCss\(fresh\) : ''\);\s*var picShown = withPic && aiPictureRules\.shows\(drawn, madePic\.url\);/.test(turn) &&
    /if \(picShown\) madePic\.placed = true;/.test(turn) && !/if \(withPic\) madePic\.placed = true/.test(turn));
  check('D.7 ... and says "with the new picture" only then', /\(job\.edit \? 'reworked' : 'added'\) \+ \(picShown \? ' with the new picture' : docShown\.length \? ' with ' \+ pictureWords\(docShown\) : ''\)/.test(turn) && !/'reworked' \+ \(withPic/.test(turn));
  /* owner, 16 Nov 2026: a picture taken out of a document is said to be in only when the section draws it, and one left out is said */
  check('D.7 ... a document\'s picture likewise: said to be in only when drawn, and one left out said',
    /docShown = docIn\.filter\(function \(x\) \{ return aiPictureRules\.shows\(drawn, x\.url\); \}\)/.test(turn) &&
    /if \(docMissed\.length\) said\.push\(/.test(turn));
  check('D.7 ... a rework that left it out: said, and the picture kept', /var unused = withPic && !picShown \? keepMadePicture\('It'\) : '';/.test(turn) &&
    /said\.push\('“' \+ job\.label \+ '” was reworked, but the new picture was not used in it\. ' \+ unused\);/.test(turn));
  check('D.7 the Undo note names the picture only when it was put in, and says the whole change when there was more', /if \(madePic && madePic\.placed && t\.status !== 'failed'\) \{[^}]*var more = done\.length > 1;\s*card\.note\(more \? 'Undo takes back all of this change, the new picture with it\.'/.test(turn));
  /* the new picture's swap, its rework, and a document picture's swap (owner, 16 Nov 2026) */
  /* the rework's check now runs on every rework of a section with the logo unit (owner, 19 Nov 2026: logoUnitsState) */
  check('D.7 the logo unit is compared before and after the swap and the rework', /* ...and a document photo's cut put in again (fitDocPlaced) */ (turn.match(/sameLogoUnit\(unitBefore, P\.unitState\(canvas\.doc\)\)/g) || []).length === 3 &&
    /if \(unitGuard && !sameLogoUnit\(unitBefore, logoUnitsState\(\)\)\) putBack\(/.test(turn));
  check('D.7 a document picture put where a section has one: the same target, logo-unit check and put-back as the new picture\'s swap',
    /function placeDocPicture\(s, step, changedEls, done, said\) \{[\s\S]{0,1600}P\.target\(sec, \{ placement: s\.placement, slot: s\.slot \}, null, help\)[\s\S]{0,1600}if \(!sameLogoUnit\(unitBefore, P\.unitState\(canvas\.doc\)\)\) \{\s*putPictureElsBack\(kept\);/.test(turn));
  check('D.7 a made picture not on the page is kept: the tray, quietly, else "Use this picture"', /offerPicture\(madePic\.url, true\)/.test(keep) && /drawUsePicture\(bubble, madePic\.url\)/.test(keep) && /if \(!madePic \|\| madePic\.placed\) return '';/.test(keep));
  check('D.7 every place a made picture may be left out keeps it', (turn.match(/keepMadePicture\('(It|The new picture)'\)/g) || []).length >= 4 && !/offerPicture\(madePic\.url\)(?!, true)/.test(turn));
  check('D.7 the history offers "Use this picture" by offerAgain, reading the page for a "partly" change', /aiPictureRules\.offerAgain\(h\.status, onPage\)/.test(hist) && /aiPictureRules\.shows\(canvas\.doc\.documentElement\.outerHTML, pic\.url\)/.test(hist));
  check('D.7 the history draws only a made picture of this event', /pic\.state !== 'made' \|\| !madeHere\(pic\.url\)/.test(hist));
  /* QA 3 Nov 2026 (browser): after "give the Agenda a background picture" the Edit with AI live view kept the rework
     as sent back — one session, no day tabs — because the records were drawn in after the live view was told */
  check('D.7 the live view is told again once a reworked section\'s records are drawn in', /if \(redraw\) drawRecords\(false\)\.then\(function \(\) \{ pageChanged\(\); \}\);/.test(turn) && !/if \(redraw\) drawRecords\(false\);/.test(turn));
  /* The lead's decision of 3 Nov 2026 (QA follow-up, finding B): a records section with no background may get one
     through a rework, kept only if every record comes out unchanged; otherwise the section is put back, the picture
     goes to the tray and the owner is told plainly */
  var fill = body('fillRecords'), draw = body('drawRecords'), loader = body('aiPictures');
  check('D.7 the records are read before the rework', /var recordsBefore = withPic \? P\.recordsState\(job\.sec\) : '';/.test(turn) &&
    turn.indexOf('var recordsBefore = withPic') < turn.indexOf('var fresh = applySectionCode(job.sec, code);'));
  check('D.7 … and again once the records are drawn into the rewrite (fillRecords), a failed drawing counting as changed',
    /var recordsKept = !recordsBefore \? Promise\.resolve\(true\) : fillRecords\(false\)\.then\(null, function \(\) \{ return false; \}\)\.then\(function \(\) \{\s*return isLive\(fresh\) && P\.recordsState\(fresh\) === recordsBefore;\s*\}\);/.test(turn));
  check('D.7 … a rework that changed a record is put back, section and CSS, before anything counts it as done',
    /if \(!same\) putBack\(aiPictureRules\.RECORDS_CHANGED\);/.test(turn) && /function putBack\(why\) \{\s*if \(isLive\(fresh\)\) canvas\.replaceSection\(fresh, oldHtml, oldCss\);/.test(turn) &&
    turn.indexOf('if (!same) putBack(aiPictureRules.RECORDS_CHANGED);') < turn.indexOf('changedEls.push(fresh);') && turn.indexOf('if (!same) putBack') < turn.indexOf('var picShown = withPic'));
  check('D.7 … and the picture made for it waits in the tray, said in the reply', /\}\)\.then\(null, function \(err\) \{[^]*var kept = withPic \? keepMadePicture\('The new picture'\) : '';[^]*said\.push\('“' \+ job\.label \+ '” was not ' \+ \(job\.edit \? 'changed' : 'added'\) \+ ': ' \+ why/.test(turn));
  check('D.7 fillRecords draws the records and leaves the undo history alone; drawRecords is it and then the baseline',
    fill && !/undoStack|persist\(/.test(fill) && /return changed;/.test(fill) && /return fillRecords\(sectionsAdded(?:, unread)?\)\.then\(function \(changed\) \{/.test(draw) && /undoStack\[undoPtr\] = snap;/.test(draw));
  check('D.7 the editor uses its picture part only when it can read records', /typeof P\.recordsState === 'function'/.test(loader));
  /* QA follow-up 2, F3: a rework put back to protect the records, with nothing else changed, ended on "Nothing on the
     page changed." alone, though the picture had gone to the tray. The card's last line now says where it is. */
  var finish = body('finishAiCard');
  check('D.7 F3: runAiTurn ends the card with where a made picture that is not on the page is, unless a step says it already',
    /finishAiCard\(t, madePic && !madePic\.told \? keepMadePicture\('The new picture'\) : ''\);/.test(turn) && (turn.match(/finishAiCard\(/g) || []).length === 1 &&
    (turn.match(/madePic\.told = true;/g) || []).length === 2 && /step\.set\('fail', line\);\s*madePic\.told = true;/.test(turn), turn.slice(turn.indexOf('t.status = !changed'), turn.indexOf('t.status = !changed') + 400));
  (function () {
    var notes = [], made = [];
    function cardFor() { return { status: function () {}, note: function (x) { notes.push(x); }, foot: { textContent: '', hidden: true, appendChild: function (el) { made.push(el); } } }; }
    var fx = vm.createContext({
      document: { createElement: function (tag) { return { tag: tag, addEventListener: function () {}, appendChild: function () {} }; } },
      undoAiTurn: function () {}, markUndone: function () {}, Date: Date, Math: Math
    });
    vm.runInContext(finish + '\nthis.finishAiCard = finishAiCard;', fx);
    var KEPT = 'The new picture is in the tray above the message box: tell me where it goes.';
    fx.finishAiCard({ card: cardFor(), status: 'failed' }, KEPT);
    check('D.7 F3: a turn that changed nothing, its picture kept: "Nothing on the page changed." and where the picture is', notes[notes.length - 1] === 'Nothing on the page changed. ' + KEPT, notes);
    fx.finishAiCard({ card: cardFor(), status: 'failed' }, '');
    check('D.7 F3: with no picture kept, only that nothing changed', notes[notes.length - 1] === 'Nothing on the page changed.', notes);
    var n0 = notes.length;
    fx.finishAiCard({ card: cardFor(), status: 'partly', startedAt: Date.now() }, KEPT);
    check('D.7 F3: a turn that changed something else, its picture kept: Undo, and where the picture is', notes.slice(n0).indexOf(KEPT) !== -1 && made.some(function (el) { return el.tag === 'button'; }), notes.slice(n0));
    n0 = notes.length;
    fx.finishAiCard({ card: cardFor(), status: 'applied', startedAt: Date.now() });
    check('D.7 F3: a turn read back from the server (no picture said) writes no line about one', notes.length === n0, notes.slice(n0));
  })();
  /* a picture kept off the page by its check */
  check('D.7 a held picture is kept in madePic for the tray, marked held, and nothing is put in with it', /if \(got\.url && got\.held\) \{\s*madePic = \{ url: got\.url, placed: false, offered: false, held: true \};\s*return pictureHeld\(got\.why\);\s*\}/.test(turn) &&
    turn.indexOf('if (got.url && got.held)') < turn.indexOf('attached[np.n - 1] = madePic.url'), turn.slice(turn.indexOf('function makeNewPicture'), turn.indexOf('function makeNewPicture') + 900));
  /* QA, 16 Nov 2026 (baseline F1): the card said "I did not put it on the page" and the swap step put the held
     picture, two people in it, in the Overview frame. A held picture is never placed; the card's place step says not
     done (withoutNewPicture), and it waits in the tray. */
  var swapCalls = turn.match(/placeNewPicture\(changedEls, done, said\);/g) || [];
  check('D.7 a held picture is never placed: the one swap that puts a new picture in skips a held one',
    swapCalls.length === 1 && /if \(madePic && !madePic\.held && np\.apply === 'swap'\) placeNewPicture\(changedEls, done, said\);/.test(turn), swapCalls);
  (function () {
    /* the decision itself, run: the swap line with a made picture and with a held one */
    var line = (/(if \(madePic && !madePic\.held && np\.apply === 'swap'\) placeNewPicture\(changedEls, done, said\);)/.exec(turn) || [])[1] || 'throw new Error("no swap line")';
    var placed = [];
    function run(madePic, np) { var fn = new Function('madePic', 'np', 'placeNewPicture', 'changedEls', 'done', 'said', line); fn(madePic, np, function () { placed.push(madePic.url); }, [], [], []); }
    run({ url: GEN, placed: false, offered: false }, { apply: 'swap' });
    run({ url: GEN + '?held', placed: false, offered: false, held: true }, { apply: 'swap' });
    run({ url: GEN + '?rework', placed: false, offered: false }, { apply: 'rework' });
    check('D.7 … run: a made picture is swapped in, a held one and a rework\'s are not', placed.length === 1 && placed[0] === GEN, placed);
  })();
  check('D.7 … and its place step is marked not done, with why', /function withoutNewPicture\(because\) \{\s*if \(S\.picPlace\) S\.picPlace\.set\('fail', 'not done — ' \+ because\);/.test(SRC));
  /* QA, 16 Nov 2026: what the AI is shown of the page drew a banner whose picture the proxy refused as blank, and the AI
     called the banner empty. A picture that is refused or does not come is drawn as the box marked "picture", counted
     with those left out, so the AI is told a picture is there. */
  var see = body('seePage');
  check('D.7 seePage: a picture the proxy refuses, or that fails, is drawn as the "picture" box and counted, never as nothing',
    /\.then\(function \(r\) \{\s*free\(\);\s*if \(r && r\.ok\) return r;\s*leftOut\+\+;\s*return realFetch\.call\(win, LEFT_OUT\);\s*\}, function \(\) \{ free\(\); leftOut\+\+; return realFetch\.call\(win, LEFT_OUT\); \}\);/.test(see) &&
    /leftOut: leftOut/.test(see), see.slice(see.indexOf('win.fetch = function'), see.indexOf('win.fetch = function') + 1200));
  var heldFn = body('pictureHeld'), without = body('withoutNewPicture');
  check('D.7 … its step says why, and every step that needed it is not done', /S\.picMake\.set\('fail', why\);/.test(heldFn) && /notDone\.push\(why\);/.test(heldFn) && /withoutNewPicture\('the new picture was kept off the page'\);/.test(heldFn) &&
    /S\.picPlace\.set\('fail', 'not done — ' \+ because\)/.test(without) && /edits\.splice\(i, 1\);/.test(without) && /jobSteps\.splice\(i, 1\);/.test(without), heldFn + without);
  /* the server may make a second picture after a failed check (chat-picture.js DEADLINE_MS) and then store it */
  var waitMs = +((/var AI_PICTURE_WAIT_MS = (\d+);/.exec(SRC) || [])[1] || 0);
  check('D.7 the editor waits as long as the server may take for a picture, a second one included', waitMs >= require('./chat-picture').DEADLINE_MS + 20000, waitMs);
  var plain = body('plainPictureInfo');
  check('D.7 the section\'s "wide" (a wide place takes a 16:9 picture) is sent to the server', /wide: p\.wide === true,/.test(plain), plain);
  /* owner, 16 Nov 2026 (ET DAVOS 2027): "AI has created a square image for a rectangular placeholder" */
  check('D.7 the place a new background or banner picture fills is sent with its size', /frame: p\.frame && \+p\.frame\.w > 0 && \+p\.frame\.h > 0 \? \{ w: Math\.round\(\+p\.frame\.w\), h: Math\.round\(\+p\.frame\.h\) \} : null,/.test(plain), plain);
  var ctxSrc = body('sectionsContext'), slotSrc = body('pictureSlotOf'), placeSrc = body('placeNewPicture'), forSrc = body('picturesFor'), fitSrc = body('fitNewFrame');
  check('D.7 every picture is measured on the desktop layout, whatever device the canvas shows: what the AI is told, the picture selected and the place a swap takes',
    /var picInfo = P \? onDesktop\(function \(\) \{[^]*P\.describe\(sec, help\)/.test(ctxSrc) && /onDesktop\(function \(\) \{ return P\.slotOf\(/.test(slotSrc) &&
    /onDesktop\(function \(\) \{ return P\.target\(sec, np, focusEl, help\); \}\)/.test(placeSrc) && /canvas\.atDesktop\(fn\)/.test(body('onDesktop')), [ctxSrc.slice(0, 200), slotSrc, placeSrc.slice(0, 200)]);
  check('D.7 the rework that adds the new picture is told the shape it was made in — a picture of the section, never a background',
    /var isNew = !!np && n === np\.n, one = \{ n: n, url: attached\[n - 1\] \};\s*if \(isNew && np\.apply === 'rework' && np\.placement === 'picture' && np\.frame\) one\.frame = np\.frame;/.test(forSrc) &&
    /!\(isNew && np\.placement === 'background'\)/.test(forSrc), forSrc);
  check('D.7 once the rework shows it, its frame is held to that shape on the desktop layout (RevampAiPicture.fitFrame)',
    /if \(picShown && np\.placement === 'picture' && np\.frame\) fitNewFrame\(fresh\);/.test(SRC) && /onDesktop\(function \(\) \{[^]*img\.getAttribute\('src'\) === madePic\.url\) P\.fitFrame\(img, np\.frame, aiPictureHelpers\(\)\)/.test(fitSrc) &&
    /typeof P\.fitFrame !== 'function'/.test(fitSrc), fitSrc);
  check('D.7 what the owner is told: left as it was, because it would have changed what it shows from Content',
    /^left as it was — putting the new picture in would have changed what it shows from Content \(a name, a role, a photo, a logo or a link\)$/.test(R.RECORDS_CHANGED), R.RECORDS_CHANGED);
})();

/* ======================= D.10 the Director and the Critic, the panel's half (builder B, W2, 16 Nov 2026) =======================
   The answer of a picture the Critic looked at carries the point it is about (the page keeps it in view) and, for a
   picture kept off the page, the edit that would fix it. A held picture's card offers Fix it, Use it anyway and Try a
   different scene, each only on the owner's click: Use it anyway puts it in its place with its own Undo. */
(function () {
  function body(name) {
    var i = SRC.indexOf('function ' + name + '(');
    if (i === -1) return '';
    var open = SRC.indexOf('{', i), depth = 0;
    for (var j = open; j < SRC.length; j++) {
      if (SRC[j] === '{') depth++;
      else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1);
    }
    return '';
  }
  var GEN = 'https://storage.googleapis.com/b/events/ev-1/generated/x.png';
  function madeHere(u) { return u === GEN; }
  var f = R.outcome({ ok: true, status: 200, body: { url: GEN, focus: { x: 0.25, y: 0.6 }, line: 'I checked it.' } }, madeHere);
  check('D.10 outcome: a made picture carries its focus point', f.url === GEN && f.focus && f.focus.x === 0.25 && f.focus.y === 0.6 && !f.held && f.fix === undefined, f);
  var h = R.outcome({ ok: true, status: 200, body: { url: GEN, held: true, heldWhy: 'Two people walk down the street, and this place takes nobody, so I did not put it on the page.', fix: '  Remove the two small figures; change nothing else. ' } }, madeHere);
  check('D.10 outcome: a held picture carries the fix its Critic said', h.held === true && h.fix === 'Remove the two small figures; change nothing else.' && /so I did not put it on the page/.test(h.why), h);
  var bad = R.outcome({ ok: true, status: 200, body: { url: GEN, focus: { x: 2, y: 'a' }, fix: 'not held' } }, madeHere);
  check('D.10 outcome: a focus out of the picture, or a fix on a picture that was not held, is not used', bad.focus === undefined && bad.fix === undefined, bad);
  var waitMs = +((/var AI_PICTURE_WAIT_MS = (\d+);/.exec(SRC) || [])[1] || 0);
  check('D.10 the editor waits as long as a job the Director or the Critic works on may take (chat-picture.js ADVANCED_DEADLINE_MS)', waitMs >= require('./chat-picture').ADVANCED_DEADLINE_MS + 20000, waitMs);
  var turn = body('runAiTurn'), placeSrc = body('placeNewPicture'), keep = body('keepMadePicture');
  check('D.10 the made picture keeps its focus, and the swap gives it to place()',
    /madePic = \{ url: got\.url, placed: false, offered: false, focus: got\.focus \|\| null \};/.test(turn) && /var help = aiPictureHelpers\(\);\s*if \(madePic\.focus\) help\.focus = madePic\.focus;/.test(placeSrc), placeSrc.slice(0, 500));
  check('D.10 a held picture\'s fix is kept for its card, and the card is drawn once, with where it was for',
    /heldFix = got\.held && got\.fix \? got\.fix : '';/.test(turn) && /if \(madePic\.held && !madePic\.heldDrawn && np\) \{\s*madePic\.heldDrawn = true;\s*drawHeldPicture\(bubble, \{ url: madePic\.url, sectionId: np\.sectionId,[^]*fix: heldFix \}\);/.test(keep) &&
    keep.indexOf('drawHeldPicture') < keep.indexOf('offerPicture('), keep.slice(0, 700));

  /* the card and its three ways, run */
  var held = body('drawHeldPicture'), asker = body('chatAskAsOwner'), use = body('useHeldPicture');
  function el(tag) {
    var e = { tag: tag, children: [], listeners: {}, textContent: '', title: '', className: '', disabled: false, parentNode: null,
      appendChild: function (c) { c.parentNode = e; e.children.push(c); return c; },
      replaceChild: function (n, o) { var i = e.children.indexOf(o); if (i !== -1) { e.children[i] = n; n.parentNode = e; } return o; },
      addEventListener: function (t, fn) { (e.listeners[t] = e.listeners[t] || []).push(fn); },
      cloneNode: function () { var c = el(tag); c.textContent = e.textContent; c.title = e.title; c.className = e.className; return c; },
      click: function () { (e.listeners.click || []).forEach(function (fn) { fn(); }); } };
    return e;
  }
  var said = [], toasts = [], placed = [], restored = [], commits = 0, undos = 0;
  var unit = 'unit-1', snap = 0;
  var fakeSec = { contains: function () { return true; } };
  var target = { el: { nodeType: 1, tagName: 'IMG', closest: function () { return null; } }, how: 'picture' };
  var fx = vm.createContext({
    document: { createElement: el }, window: { console: { error: function () {} } }, Math: Math, JSON: JSON, String: String,
    chatView: { ask: function (t) { said.push(t); } }, aiWorking: false, remounting: false,
    viewCan: function (n) { return n === 'ask'; }, showToast: function (t) { toasts.push(t); }, sectionLabel: function () { return 'Overview'; },
    aiPictures: function () { return { target: function () { return target; }, place: function (tg, url) { placed.push(url); unit = fx.breakUnit ? 'unit-2' : unit; return true; }, unitState: function () { return unit; },
      frameBox: function () { return { w: 644, h: 745 }; }, fitFrame: function () {} }; },
    canvas: { sectionByKey: function () { return fakeSec; }, snapshot: function () { return { n: ++snap }; }, restore: function (s) { restored.push(s); }, sameSnapshot: function (a, b) { return !!a && !!b && a.n === b.n; }, doc: {} },
    isLive: function () { return true; }, deselect: function () {}, flush: function () {}, aiPictureHelpers: function () { return {}; }, onDesktop: function (fn) { return fn(); },
    sameLogoUnit: function (a, b) { return a === b; }, restoreOpts: function () { return {}; }, commitNow: function () { commits++; fx.undoPtr++; }, undoPtr: 4,
    undo: function () { undos++; }, workSafety: { undoQuestion: function () { return { title: 't', text: 'x' }; } }, ask: function () { return Promise.resolve('keep'); }
  });
  vm.runInContext(held + '\n' + asker + '\n' + use + '\nthis.drawHeldPicture = drawHeldPicture;', fx);
  var bubble = el('div');
  var spec = { url: GEN, sectionId: 'overview', label: 'Overview', placement: 'picture', slot: 1, apply: 'swap', alt: 'a chalet street', fix: 'Remove the two small figures at lower left; change nothing else.' };
  fx.drawHeldPicture(bubble, spec);
  var box = bubble.children[0] || { children: [] }, buttons = box.children.map(function (b) { return b.textContent; });
  check('D.10 the held card: Fix it · Use it anyway · Try a different scene, under the message', box.className === 'chat-held-pic' && buttons.join(' · ') === 'Fix it · Use it anyway · Try a different scene', buttons);
  check('D.10 nothing is placed or sent until the owner clicks', placed.length === 0 && said.length === 0 && commits === 0);
  box.children[0].click();
  check('D.10 Fix it sends the Critic\'s fix as the owner\'s message', said[0] === 'Fix the new picture for “Overview” that you kept off the page: Remove the two small figures at lower left; change nothing else.', said);
  box.children[2].click();
  check('D.10 Try a different scene asks for that place again', said[1] === 'Make the picture for “Overview” again with a different scene.', said);
  box.children[1].click();
  var undoBtn = box.children[1];
  check('D.10 Use it anyway: put in its place on the click, one change on the undo stack, an Undo of its own', placed.length === 1 && placed[0] === GEN && commits === 1 && undoBtn.textContent === 'Undo' && /Undo under the message takes it out again/.test(toasts[toasts.length - 1]), [placed, commits, undoBtn.textContent]);
  undoBtn.click();
  check('D.10 … its Undo, while it is the newest change: the editor\'s own undo', undos === 1 && undoBtn.disabled === true && undoBtn.textContent === 'Taken out', [undos, undoBtn.textContent]);
  /* the logo unit would read differently: put back, the owner told */
  fx.breakUnit = true;
  var b2 = el('div');
  fx.drawHeldPicture(b2, spec);
  b2.children[0].children[1].click();
  check('D.10 Use it anyway never changes the logo unit: put back as it was, and why is said', restored.length === 1 && commits === 1 && /would have altered the logo unit/.test(toasts[toasts.length - 1]), toasts[toasts.length - 1]);
  fx.breakUnit = false;
  /* while ETB2B AI is applying a change: nothing */
  fx.aiWorking = true;
  var b3 = el('div');
  fx.drawHeldPicture(b3, spec);
  var placedAt = placed.length, saidAt = said.length;
  b3.children[0].children[1].click(); b3.children[0].children[0].click();
  check('D.10 while ETB2B AI is busy: nothing placed or sent, said so', placed.length === placedAt && said.length === saidAt && /One moment/.test(toasts[toasts.length - 1]));
  fx.aiWorking = false;
  /* a panel that cannot send a message: only Use it anyway */
  fx.viewCan = function () { return false; };
  var b4 = el('div');
  fx.drawHeldPicture(b4, spec);
  check('D.10 a panel that cannot send messages offers Use it anyway alone', b4.children[0].children.map(function (b) { return b.textContent; }).join() === 'Use it anyway');
  check('D.10 the card\'s words never say a bare "ET"', !/\bET\b/.test(held.replace(/\/\*[\s\S]*?\*\//g, '')) && !/\bET\b/.test(use.replace(/\/\*[\s\S]*?\*\//g, '')));
})();

/* ======================= D.12 document photos of people: offered, never placed (owner, 17 Nov 2026) =======================
   A document photo that shows people (or whose people check is missing) is never put on the page by ETB2B AI itself, in
   any section: the server sends it as an offer (docOffers, lib/doc-pictures.js), and the panel draws it under the
   message — the photo, where it would go, and "Put it in" (useHeldPicture: one click, its own Undo) — and the card's
   last line says it was offered (picture-facts.js offeredLine). Run as written, over a small DOM; the wiring read from
   the source. */
(function () {
  function body(name) {
    var i = SRC.indexOf('function ' + name + '(');
    if (i === -1) return '';
    var open = SRC.indexOf('{', i), depth = 0;
    for (var j = open; j < SRC.length; j++) {
      if (SRC[j] === '{') depth++;
      else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1);
    }
    return '';
  }
  var offersOf = body('docOffersOf'), drawOffer = body('drawOfferedPicture'), replyOffers = body('drawReplyOffers'), use = body('useHeldPicture'), usePic = body('drawUsePicture');
  check('D.12 the offer is drawn by its own function, and puts the photo in through useHeldPicture (the held card\'s "Use it anyway")',
    !!offersOf && !!drawOffer && !!replyOffers && /useHeldPicture\(spec, b\)/.test(drawOffer) && /drawUsePicture\(box, spec\.url\)/.test(drawOffer));
  var DOCURL = 'https://storage.googleapis.com/b/events/ev-1/chat-docs/20261117101500-abc123/p3.jpg';
  function el(tag) {
    var e = { tag: tag, children: [], listeners: {}, textContent: '', title: '', className: '', disabled: false, parentNode: null, alt: '', src: '',
      appendChild: function (c) { c.parentNode = e; e.children.push(c); return c; },
      replaceChild: function (n, o) { var i = e.children.indexOf(o); if (i !== -1) { e.children[i] = n; n.parentNode = e; } return o; },
      addEventListener: function (t, fn) { (e.listeners[t] = e.listeners[t] || []).push(fn); },
      cloneNode: function () { var c = el(tag); c.textContent = e.textContent; c.title = e.title; c.className = e.className; return c; },
      click: function () { (e.listeners.click || []).forEach(function (fn) { fn(); }); } };
    return e;
  }
  var toasts = [], placed = [], commits = 0, undos = 0, tray = [], targets = [];
  var fakeSec = { contains: function () { return true; } };
  var target = { el: { nodeType: 1, tagName: 'IMG', closest: function () { return null; } }, how: 'picture' };
  var fx = vm.createContext({
    document: { createElement: el }, window: { console: { error: function () {} } }, Math: Math, JSON: JSON, String: String, parseInt: parseInt, Array: Array,
    chatView: { ask: function () {}, focusInput: function () {} }, aiWorking: false, remounting: false, eventId: 'ev-1',
    viewCan: function () { return true; }, showToast: function (t) { toasts.push(t); }, sectionLabel: function (id) { return id === 'who-should-attend' ? 'Who Should Attend' : id; },
    offerPicture: function (u) { tray.push(u); return true; },
    aiPictures: function () { return { target: function (sec, spec) { targets.push({ placement: spec.placement, slot: spec.slot }); return target; }, place: function (tg, url) { placed.push(url); return true; }, unitState: function () { return 'unit'; },
      frameBox: function () { return { w: 1152, h: 648 }; }, fitFrame: function () {} }; },
    canvas: { sectionByKey: function () { return fakeSec; }, snapshot: function () { return { n: 1 }; }, restore: function () {}, sameSnapshot: function () { return false; }, doc: {} },
    isLive: function () { return true; }, deselect: function () {}, flush: function () {}, aiPictureHelpers: function () { return {}; }, onDesktop: function (fn) { return fn(); },
    sameLogoUnit: function (a, b) { return a === b; }, restoreOpts: function () { return {}; }, commitNow: function () { commits++; fx.undoPtr++; }, undoPtr: 7,
    undo: function () { undos++; }, workSafety: { undoQuestion: function () { return { title: 't', text: 'x' }; } }, ask: function () { return Promise.resolve('keep'); },
    aiPictureRules: R
  });
  vm.runInContext([offersOf, drawOffer, replyOffers, use, usePic].join('\n') + '\nthis.docOffersOf = docOffersOf; this.drawOfferedPicture = drawOfferedPicture; this.drawReplyOffers = drawReplyOffers;', fx);
  var docPics = { 3: { n: 3, url: DOCURL, page: 3, doc: 'ETDavos.pdf' } };
  var offers = fx.docOffersOf([{ sectionId: 'who-should-attend', placement: 'picture', slot: 1, picture: 3, alt: 'a businessman', why: 'people' },
    { sectionId: 'who-should-attend', placement: 'picture', slot: 1, picture: 3, why: 'people' }, { sectionId: 'x', placement: 'picture', picture: 9, why: 'people' },
    { sectionId: '', name: 'Meet the delegates', placement: '', picture: 3, why: 'odd' }], docPics);
  check('D.12 docOffersOf: each offered photo once, only a number the answer has, named by its section, with its page', offers.length === 1 && offers[0].url === DOCURL &&
    offers[0].label === 'Who Should Attend' && offers[0].placement === 'picture' && offers[0].slot === 1 && offers[0].why === 'people' && offers[0].page === 3 && offers[0].doc === 'ETDavos.pdf', offers);
  var noPlace = fx.docOffersOf([{ sectionId: '', name: 'Meet the delegates', placement: '', picture: 3, why: 'odd' }], docPics)[0];
  check('D.12 docOffersOf: a new section\'s offer has no place, and a people check it does not know reads as unknown', noPlace && noPlace.placement === '' && noPlace.sectionId === '' &&
    noPlace.label === 'Meet the delegates' && noPlace.why === 'unknown', noPlace);
  var bubble = el('div');
  fx.drawOfferedPicture(bubble, offers[0]);
  var img = bubble.children[0] && bubble.children[0].children[0], note = bubble.children[1], box = bubble.children[2] || { children: [] };
  var buttons = box.children.map(function (b) { return b.textContent; });
  check('D.12 the offer: the photo, where it would go and why, then Put it in · Use this picture', img && img.src === DOCURL && /offered for “Who Should Attend”/.test(img.alt) &&
    note && note.textContent === 'Page 3 of “ETDavos.pdf”, for “Who Should Attend”: it shows people, so it was offered, not placed.' && buttons.join(' · ') === 'Put it in · Use this picture', { buttons: buttons, note: note && note.textContent });
  check('D.12 nothing is placed until the owner clicks', placed.length === 0 && commits === 0 && tray.length === 0);
  box.children[0].click();
  var undoBtn = box.children[0];
  check('D.12 Put it in: the photo in the place offered, on the click, one change on the undo stack, an Undo of its own',
    placed.length === 1 && placed[0] === DOCURL && targets[0].placement === 'picture' && targets[0].slot === 1 && commits === 1 && undoBtn.textContent === 'Undo' &&
    /is in “Who Should Attend”\. Undo under the message takes it out again/.test(toasts[toasts.length - 1]), { placed: placed, targets: targets, commits: commits, btn: undoBtn.textContent, toast: toasts[toasts.length - 1] });
  undoBtn.click();
  check('D.12 … and its Undo takes it out again', undos === 1 && undoBtn.textContent === 'Taken out' && undoBtn.disabled === true, [undos, undoBtn.textContent]);
  box.children[1].click();
  check('D.12 Use this picture puts the photo in the tray', tray.length === 1 && tray[0] === DOCURL, tray);
  var b2 = el('div');
  fx.drawOfferedPicture(b2, noPlace);
  check('D.12 an offer with no place: only Use this picture, and the unknown check said plainly', b2.children[2].children.map(function (b) { return b.textContent; }).join() === 'Use this picture' &&
    /I could not check whether it shows people, so it was offered, not placed\./.test(b2.children[1].textContent), b2.children[1].textContent);
  var b3 = el('div'), placedAt = placed.length;
  fx.drawReplyOffers(b3, { docOffers: [{ sectionId: 'who-should-attend', placement: 'picture', slot: 1, picture: 1, why: 'unknown' }],
    docPictures: [{ n: 1, url: DOCURL, page: 3, doc: 'ETDavos.pdf', w: 1600, h: 900 }] }, 0);
  check('D.12 a reply that only offered photos draws them the same way (numbers after the attached pictures), and places nothing; its words say "offered", so no second line',
    b3.children.length === 3 && placed.length === placedAt && /could not check whether it shows people/.test(b3.children[1].textContent), b3.children.length);
  fx.window.RevampPictureFacts = require('../../picture-facts.js');
  var b4 = el('div');
  fx.drawReplyOffers(b4, { summary: 'I can make a new picture for the banner.', docOffers: [{ sectionId: 'who-should-attend', placement: 'picture', slot: 1, picture: 1, why: 'people' }],
    docPictures: [{ n: 1, url: DOCURL, page: 3, doc: 'ETDavos.pdf', w: 1600, h: 900 }] }, 0);
  check('D.12 a reply whose words do not say "offered" ends with the offered line', b4.children.length === 4 && /^Offered, not placed: page 3's photo for “Who Should Attend” \(it shows people\)\./.test(b4.children[3].textContent), b4.children.length);
  /* the wiring: runAiTurn offers what the answer offered, says so on the card's last line and with the turn, and the
     reply path draws them too; the swaps it places are only the answer's pictureSwaps, which never carry an offer */
  var turn = body('runAiTurn');
  check('D.12 runAiTurn reads the offers, draws each after the change, ends the card with offeredLine, and keeps that line with the turn',
    /var docOffers = docOffersOf\(result\.docOffers, docPics\);/.test(turn) && /PFacts\.offeredLine\(docOffers\.map\(function \(o\) \{ return \{ label: o\.label, page: o\.page, why: o\.why, place: !!o\.placement \}; \}\)\)/.test(turn) &&
    /reportTurn\(t\.turnId, t\.status, done, offerLine \? notAll\.concat\(\[offerLine\]\) : notAll\);/.test(turn) &&
    /docOffers\.forEach\(function \(o\) \{ drawOfferedPicture\(bubble, o\); \}\);\s*if \(offerLine\) card\.note\(offerLine\);/.test(turn) &&
    /var swaps = \(result\.pictureSwaps \|\| \[\]\)/.test(turn) && !/docOffers[^\n]*placeDocPicture|placeDocPicture[^\n]*docOffers/.test(turn), turn.length);
  check('D.12 the reply path draws a reply\'s offers', /drawGoTo\(said, body\);\s*\/\*[^*]*\*\/\s*drawReplyOffers\(said, body, sent\.length\);/.test(SRC));
  check('D.12 the offer\'s words never say a bare "ET"', !/\bET\b/.test(drawOffer.replace(/\/\*[\s\S]*?\*\//g, '')) && !/\bET\b/.test(offersOf.replace(/\/\*[\s\S]*?\*\//g, '')));
})();

/* ======================= D.8 ES5 ======================= */
(function () {
  var esbuild = null;
  try { esbuild = require('esbuild'); } catch (e) { /* the checks above still run */ }
  check('D.8 esbuild is there to check ES5', !!esbuild);
  if (esbuild) {
    var es5 = (function () { try { esbuild.transformSync(SRC, { loader: 'js', target: 'es5' }); return true; } catch (e) { return String(e.message).split('\n').slice(0, 3).join(' '); } })();
    check('D.8 editor-template-ui.js is ES5 by esbuild', es5 === true, es5);
  }
})();

/* ======================= D.11 the picture's chips (builder C, 16 Nov 2026) =======================
   Brighter · Warmer · Wider · Remove people · Another version under the newest picture ETB2B AI made, and "3 options"
   only when that switch is on; each sends its words as the owner's own message. Run as written, over a small DOM. */
(function () {
  var from = SRC.indexOf('var PICTURE_CHIPS = ['), fnAt = SRC.indexOf('function drawPictureChips(');
  var open = SRC.indexOf('{', fnAt), depth = 0, end = -1;
  for (var j = open; j < SRC.length && fnAt !== -1; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}' && --depth === 0) { end = j + 1; break; }
  }
  check('D.11 the chips are written once, beside drawMadePicture', from !== -1 && fnAt > from && end > fnAt && SRC.indexOf('var PICTURE_CHIPS = [', from + 1) === -1);
  if (from === -1 || end === -1) return;
  function El(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.parentNode = null; this.className = ''; this.textContent = ''; }
  El.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
  El.prototype.getAttribute = function (k) { return this.attrs[k] == null ? null : this.attrs[k]; };
  El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
  El.prototype.removeChild = function (c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; };
  El.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
  El.prototype.click = function () { (this.listeners.click || []).forEach(function (f) { f({}); }); };
  El.prototype.querySelectorAll = function (sel) {
    var cls = sel.replace(/^\./, ''), out = [];
    (function walk(n) { n.children.forEach(function (c) { if ((' ' + c.className + ' ').indexOf(' ' + cls + ' ') !== -1) out.push(c); walk(c); }); })(this);
    return out;
  };
  var thread = new El('div'), asked = [];
  var sb = { document: { createElement: function (t) { return new El(t); } }, asked: asked, thread: thread, aiWorking: false, sending: null,
    chatView: { ask: function (t) { asked.push(t); return { then: function () {} }; } } };
  sb.chatThread = function () { return sb.thread; };
  sb.viewCan = function (n) { return !!(sb.chatView && typeof sb.chatView[n] === 'function'); };
  var vctx = vm.createContext(sb);
  vm.runInContext(SRC.slice(from, end) + '\nthis.drawPictureChips = drawPictureChips; this.notePictureAbilities = notePictureAbilities; this.PICTURE_CHIPS = PICTURE_CHIPS;', vctx, { filename: 'editor-template-ui.js#chips' });
  var b1 = new El('div'); thread.appendChild(b1);
  check('D.11 off unless the server says this person\'s picture edits are on: nothing drawn', vctx.drawPictureChips(b1, { url: 'https://x/a.png' }) === null && !b1.children.length);
  vctx.notePictureAbilities({ kind: 'edit', pictureEdits: true });
  var row = vctx.drawPictureChips(b1, { url: 'https://x/a.png', about: 'a hall' });
  var labels = row ? row.children.map(function (c) { return c.textContent; }) : [];
  check('D.11 on: Brighter · Warmer · Wider · Remove people · Another version, as buttons in a labelled group', labels.join(' · ') === 'Brighter · Warmer · Wider · Remove people · Another version' &&
    row.attrs.role === 'group' && row.attrs['aria-label'] === 'Change this picture' && row.children.every(function (c) { return c.tagName === 'BUTTON' && c.type === 'button'; }), labels);
  row.children[1].click();
  check('D.11 a chip sends its words as the owner\'s message', asked.length === 1 && asked[0] === 'Make the last picture you made warmer; change nothing else.', asked);
  sb.sending = {};
  row.children[0].click();
  check('D.11 … never while a message is being answered', asked.length === 1);
  sb.sending = null;
  vctx.notePictureAbilities({ kind: 'reply' });
  check('D.11 an answer that says nothing of it keeps what the last one said', vctx.drawPictureChips(b1, { url: 'https://x/a.png' }) !== null);
  vctx.notePictureAbilities({ pictureEdits: true, pictureVariants: true });
  var b2 = new El('div'); thread.appendChild(b2);
  var row2 = vctx.drawPictureChips(b2, { url: 'https://x/b.png' });
  check('D.11 "3 options" only when that switch is on; only the newest picture has chips', row2 && row2.children.length === 6 && row2.children[5].textContent === '3 options' &&
    thread.querySelectorAll('.chat-pic-chips').length === 1 && b2.children[0] === row2 && !b1.children.length, row2 && row2.children.map(function (c) { return c.textContent; }));
  vctx.notePictureAbilities({ pictureEdits: false, pictureVariants: false });
  check('D.11 switched off again: none', vctx.drawPictureChips(new El('div'), { url: 'https://x/c.png' }) === null);
  var words = vctx.PICTURE_CHIPS.map(function (c) { return c.label + ' ' + c.say; }).join(' ');
  check('D.11 the words are plain, and never a bare "ET"', !/\bET\b/.test(words) && /last picture you made/.test(words));
  /* the chips' words read as the edits they mean, on the server (functions/lib/picture-edit.js) */
  var pe = require('./picture-edit');
  var kinds = vctx.PICTURE_CHIPS.slice(0, 4).map(function (c) { return pe.kindOf(c.say); });
  check('D.11 Brighter, Warmer, Wider and Remove people read as light, tone, extend and remove', kinds.join() === 'light,tone,extend,remove', kinds);
  var dm = (function () { var i = SRC.indexOf('function drawMadePicture('); return SRC.slice(i, SRC.indexOf('\n  }\n', i)); })();
  check('D.11 drawMadePicture draws them, once, only for the picture made while the owner waits', (dm.match(/drawPictureChips\(/g) || []).length === 1 && /if \(follow\) drawPictureChips\(bubble, \{ url: url, about: about \}\);/.test(dm), dm.slice(-300));
  check('D.11 each answer says what the person\'s picture edits may do, before it is applied', /notePictureAbilities\(body\);\s*if \(body\.kind === 'undo'\)/.test(SRC));
})();

/* ======================= D.9 builder A: the plan's pictures in the editor (16 Nov 2026) =======================
   Several pictures in one message (functions/lib/picture-plan.js, switch `plan`): the first keeps its own path (D.7),
   each later one is checked the same way, made beside it two at a time after the briefs, placed in its own place
   (never held, never an option waiting), its rework checked as the first's; the card's last line from picture-facts.js;
   what each section shows for the server's page facts; the AI's view fetching its pictures early; the fit check. */
return (function () {
  function body(name) {
    var i = SRC.indexOf('function ' + name + '(');
    if (i === -1) return '';
    var j = SRC.indexOf('{', i), depth = 0;
    for (; j < SRC.length; j++) { if (SRC[j] === '{') depth++; else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1); }
    return '';
  }
  var turn = body('runAiTurn');
  /* checkAsk: the later pictures take the numbers after the first's */
  var swap = { n: 44, sectionId: 'hero-1', placement: 'hero', slot: 0, apply: 'swap', kind: 'place', alt: 'a', subject: 'a valley' };
  var known = function (id) { return id === 'hero-1'; };
  var c = { loaded: true, eventId: EVENT, turnId: 'TurnAbc1234', attached: [], known: known, edits: [] };
  check('D.9 a later picture of the plan may take the numbers after the first\'s (up to 3 more)', !!R.checkAsk(swap, Object.assign({ extraNumbers: 3 }, c)).ask &&
    !R.checkAsk(Object.assign({}, swap, { n: 45 }), Object.assign({ extraNumbers: 3 }, c)).ask && !R.checkAsk(Object.assign({}, swap, { n: 42 }), c).ask &&
    !R.checkAsk(swap, Object.assign({ extraNumbers: 9 }, c)).ask);
  check('D.9 each later job is read with jobsOf and checked as the first is, its numbers after the first\'s',
    /aiPictureRules\.jobsOf\(result\)\.forEach\(function \(j\) \{\s*if \(!j \|\| !\(j\.k > 0\)\) return;\s*var c2 = aiPictureRules\.checkAsk\(j, \{ loaded: !!P, eventId: eventId, turnId: turnId, attached: attached, known: known, edits: edits, extraNumbers: aiPictureRules\.MAX_JOBS - 1 \}\);/.test(turn), turn.slice(turn.indexOf('var extras = []'), turn.indexOf('var extras = []') + 600));
  check('D.9 … and a rework for one that is not used goes with it', /if \(extraLost\.some\(function \(n\) \{ return aiPictureRules\.usesPicture\(edits\[lostAt\], n\); \}\)\) edits\.splice\(lostAt, 1\);/.test(turn));
  check('D.9 a later picture is placed only when made, not held, a swap, and not an option waiting',
    /extras\.forEach\(function \(J\) \{ if \(J\.madePic && !J\.madePic\.held && J\.np\.apply === 'swap' && !J\.option\) placeExtra\(J, changedEls, done, said\); \}\);/.test(turn));
  check('D.9 it is asked for by its own k, and a held one is never given a number to be put in by',
    /untilStopped\(requestPicture\(t\.turnId, J\.k\)\)/.test(body('makeExtra')) && body('makeExtra').indexOf('return extraHeld(J, got.why)') < body('makeExtra').indexOf('attached[J.np.n - 1] = J.madePic.url'));
  check('D.9 its rework: the logo unit and the old section kept for it too, and it is said only when the rewrite draws it',
    /var guard = withPic \|\| !!withEx;/.test(turn) && /var unitGuard = guard \|\| !!job\.sec\.querySelector\('\[data-rv-logo-unit\]'\);/.test(turn) &&
    /var unitBefore = unitGuard \? logoUnitsState\(\) : null;/.test(turn) && /if \(unitGuard && !sameLogoUnit\(unitBefore, logoUnitsState\(\)\)\) putBack/.test(turn) &&
    /var exShown = !!withEx && aiPictureRules\.shows\(drawn, withEx\.madePic\.url\);\s*if \(exShown\) withEx\.madePic\.placed = true;/.test(turn));

  /* the runner, run: the briefs first, then two at a time; Stop leaves the rest not started */
  var runs = (function () {
    var src = body('makeNewPicture');
    var log = [], running = 0, most = 0, steps = [];
    function step(name) { var st = { state: 'wait', name: name, set: function (s, why) { st.state = s; st.why = why; } }; steps.push(st); return st; }
    function task(name, ms) { return function () { log.push('start ' + name); running++; most = Math.max(most, running); return new Promise(function (r) { setTimeout(function () { running--; log.push('end ' + name); r(); }, ms); }); }; }
    function sandbox(stopAfter) {
      var t = { turnId: 'TurnAbc1234', stopAsked: false };
      var extras = [1, 2, 3].map(function (k) { return { k: k, step: { make: step('job ' + k) } }; });
      var fx = vm.createContext({ result: { pictureJobs: [{ k: 0 }, { k: 1 }, { k: 2 }, { k: 3 }] }, extras: extras, t: t, eventId: EVENT, S: { picMake: step('job 0') }, Promise: Promise, setTimeout: setTimeout,
        makeFirstPicture: task('job 0', 20), makeExtra: function (J) { if (stopAfter && J.k === stopAfter) t.stopAsked = true; return task('job ' + J.k, J.k === 1 ? 5 : 15)(); },
        setChatStatus: function () {}, card: { note: function () {} }, untilStopped: function (p) { return p; }, stopStep: function (st) { st.set('fail', 'stopped'); },
        requestStep: function (b) { log.push('brief ' + b.step); return Promise.resolve({ ok: true, status: 200, body: { briefs: 0 } }); }, window: {}, console: console });
      vm.runInContext('var AI_PICTURES_AT_ONCE = 2, AI_BRIEF_WAIT_MS = 60000;\n' + src + '\nthis.run = makeNewPicture;', fx);
      return { run: fx.run, extras: extras };
    }
    var one = sandbox();
    return one.run().then(function () {
      check('D.9 run: the briefs are asked for first, then every picture', log[0] === 'brief brief' && log.filter(function (l) { return /^end /.test(l); }).length === 4, log);
      check('D.9 run: never more than two at once', most === 2, most);
      check('D.9 run: the first picture starts first', log[1] === 'start job 0', log);
      log.length = 0; running = 0; most = 0;
      var two = sandbox(2);
      return two.run().then(function () {
        check('D.9 run: Stop — the pictures not started are not made, each a step not done', log.indexOf('start job 3') === -1 && two.extras[2].step.make.state === 'fail', [log, two.extras[2].step.make]);
      });
    }).then(function () {
      var lone = vm.createContext({ result: { newPicture: {} }, makeFirstPicture: function () { return 'first'; }, extras: [] });
      vm.runInContext('var AI_PICTURES_AT_ONCE = 2, AI_BRIEF_WAIT_MS = 60000;\n' + src + '\nthis.run = makeNewPicture;', lone);
      check('D.9 run: an answer with no plan makes its one picture as always (no brief step)', lone.run() === 'first');
    });
  })().then(function () {
    /* placeExtra: placeNewPicture run for the job, the first picture's own state put back after, even on an error */
    var src = body('placeExtra'), seen = [];
    var fx = vm.createContext({ np: { n: 1 }, madePic: { url: 'first' }, S: { picPlace: 'first step' }, window: {},
      placeNewPicture: function () { seen.push([fx.np.n, fx.madePic.url, fx.S.picPlace]); fx.madePic.told = true; if (seen.length === 2) throw new Error('boom'); } });
    vm.runInContext(src + '\nthis.placeExtra = placeExtra;', fx);
    var J = { np: { n: 2 }, madePic: { url: 'second' }, step: { place: 'second step' } };
    fx.placeExtra(J, [], [], []);
    fx.placeExtra({ np: { n: 3 }, madePic: { url: 'third' }, step: { place: 'third step' } }, [], [], []);
    check('D.9 placeExtra: the job\'s own picture, step and place while it runs; the first\'s after, even when it throws',
      JSON.stringify(seen) === JSON.stringify([[2, 'second', 'second step'], [3, 'third', 'third step']]) && fx.np.n === 1 && fx.madePic.url === 'first' && fx.S.picPlace === 'first step' && J.told === true, seen);
    var swaps = turn.match(/placeNewPicture\(changedEls, done, said\);/g) || [];
    check('D.9 … and the first picture is still swapped in by its one line (D.7)', swaps.length === 1);
  });
  check('D.9 the card\'s last line for several pictures comes from picture-facts.js, after the Undo note',
    /if \(extras\.length\) \{[^]*var facts = pictureFactsLine\(\);\s*if \(facts\) card\.note\(facts/.test(turn) && /window\.RevampPictureFacts/.test(body('pictureFactsLine')) &&
    turn.indexOf('var facts = pictureFactsLine()') > turn.indexOf("card.note(more ? 'Undo takes back all of this change, the new picture with it.'"));
  check('D.9 what each section shows goes to the server (its pictures and the logo unit), never the logo unit\'s own pictures as the section\'s',
    /var facts = pageFactsOf\(sec\);\s*if \(facts\) \{ out\.shows = facts\.shows; if \(facts\.logoUnit\) out\.logoUnit = facts\.logoUnit; \}/.test(body('sectionsContext')) &&
    /img\.closest\(logoSel\)/.test(body('pageFactsOf')) && /\[data-rv-logo-unit\], \[data-rv-logo\], \[data-rv-etnav\]/.test(body('pageFactsOf')));
  var see = body('seePage');
  check('D.9 the AI\'s view asks for its pictures at once (side by side with the fonts) and keeps them for the session',
    /Object\.keys\(allowed\)\.forEach\(function \(u\) \{ seeEarly\(u\); \}\);/.test(see) && see.indexOf('seeEarly(u); });') < see.indexOf('var work = fontCssFor(h2i, doc)') &&
    /if \(early\[u\]\) return early\[u\]\.then/.test(see) && /keepSeen\(u, b\)/.test(see) && /var SEE_KEEP = 40/.test(SRC));
  var fitSrc = body('fitPlaced');
  check('D.9 the fit check: only for an answer with a plan, this event\'s own picture only, inside the change',
    /if \(!Array\.isArray\(result\.pictureJobs\) \|\| !result\.pictureJobs\.length/.test(fitSrc) && /step: 'fit'/.test(fitSrc) && /!madeHere\(url\)/.test(fitSrc) &&
    /untilStopped\(fitPlaced\(done\)\.then\(function \(\) \{ return fitDocPlaced\(done\); \}\)\)/.test(turn) && turn.indexOf('fitPlaced(done)') < turn.indexOf('var changed = done.length ? commitNow() : false;'));
  /* a document photo put in by the change is cut to its frame too (eval of 16 Nov 2026, R1), and the fit check's numbers
     have their values: they are set before the function returns, not below its return */
  var fitDoc = body('fitDocPlaced');
  check('D.9 a document photo this change put in is cut to its frame: this event\'s own, the place still showing it, the logo unit as it was, inside the change',
    /docPlaced\.push\(\{ tg: tg, touched: touched, url: attached\[s\.picture - 1\]/.test(body('placeDocPicture')) && /step: 'fit', turnId: t\.turnId, doc: p\.url/.test(fitDoc) &&
    /!madeHere\(url\)/.test(fitDoc) && /sec\.outerHTML\.indexOf\(p\.url\) === -1/.test(fitDoc) && /if \(!put \|\| !sameLogoUnit\(unitBefore, P\.unitState\(canvas\.doc\)\)\) \{ putPictureElsBack\(kept\); return; \}/.test(fitDoc));
  check('D.9 ...a background or the banner only when the photo is wider than its frame (a phone\'s taller banner never shows less of it)',
    /if \(Math\.abs\(off\) <= FIT_OFF \|\| \(p\.tg\.how !== 'picture' && off < 0\)\) return null;/.test(fitDoc));
  check('D.9 the fit check\'s numbers are set before the turn\'s function returns',
    turn.indexOf('var FIT_OFF = Math.log(1.05), FIT_WAIT_MS = 12000, docPlaced = [];') !== -1 && turn.indexOf('var FIT_OFF = ') < turn.indexOf('return formsMade.then(') && (turn.match(/var FIT_OFF = /g) || []).length === 1);
  return runs;
})();

}).then(function () {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}, function (err) {
  console.error('FAIL the test itself stopped: ' + (err && err.stack || err));
  process.exit(1);
});
