// node functions/lib/editor-blocks.test.js — the four blocks of the site editor's "Add element" menu that do something
// on the page: Countdown, Video, Venue map and Share buttons (templates/_shared/rv-blocks.js and rv-blocks.css; the
// owner, 5 Dec 2026).
//   1 each block's markup passes the sanitiser (functions/lib/sanitize.js) as it is written
//   2 the countdown's maths: before, at and after the start, with no date, India time
//   3 a video link: YouTube (watch, youtu.be, shorts, embed) and Vimeo read, anything else refused in plain words
//   4 the venue map: the place from Basics, its addresses encoded
//   5 the share buttons: each address made from the page's own, encoded
//   6 Basics drawn into a saved site (the server's drawing, site-records.js): a countdown takes the start, a map
//     the venue; a section without such a block keeps every byte; drawing again changes nothing
//   7 a published page gets the blocks' stylesheet and script once, only when it has such a block
//   8 the editor: four cards in "Add element", one click each, one block each on the canvas, the video's link box
//   9 the editor's canvas shows the countdown's numbers without changing the page (a stylesheet of its own)
//  10 the words: plain, the product's name; ES5
// No network, no AI, no browser.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseDocument } = require('htmlparser2');

var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var passed = 0, failed = 0;
function show(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail !== undefined ? ' — ' + show(detail) : ''));
}

var B = require(path.join(ROOT, 'templates', '_shared', 'rv-blocks.js'));
var S = require('./sanitize');
var SRC = read('templates/_shared/rv-blocks.js');
var CSS = read('templates/_shared/rv-blocks.css');
var UI = read('editor-template-ui.js');
var PAGE = read('custom_editor.html');
var CANVAS = read('editor-canvas.js');

/* the product's one reading of a video link (editor-fill.js RevampFill.videoInfo), as the editor hands it in */
var fillWindow = { window: { console: console } };
vm.createContext(fillWindow);
vm.runInContext(read('editor-fill.js'), fillWindow, { filename: 'editor-fill.js' });
var videoInfo = fillWindow.window.RevampFill.videoInfo;

var EVENT = { name: 'CISO Summit 2027', start: '2027-02-18T09:30', venue: 'Taj "Lands" End & Spa', city: 'Mumbai' };
var PLACE = 'Taj "Lands" End & Spa, Mumbai';
function block(kind, opts) { return B.html(kind, Object.assign({ event: EVENT, parse: videoInfo }, opts || {})); }
function clean(html, profile) { return S.sanitizeHtml(html, { profile: profile }); }
/* an attribute with no value is written name="" by a browser and name by the sanitiser: the same attribute */
function bare(html) { return html.replace(/=""/g, ''); }

/* ======================= 1 the sanitiser ======================= */
(function () {
  var made = {
    countdown: block('countdown'),
    'countdown, no date': block('countdown', { event: {} }),
    'video (YouTube)': block('video', { link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s' }),
    'video (Vimeo)': block('video', { link: 'https://vimeo.com/76979871' }),
    'video, no link': block('video', {}),
    map: block('map'),
    'map, no venue': block('map', { event: {} }),
    share: block('share')
  };
  Object.keys(made).forEach(function (name) {
    var out = clean(made[name], 'imported');
    check('1 ' + name + ': the markup passes the sanitiser unchanged, nothing taken out', bare(out.html) === bare(made[name]) && out.removed.length === 0, { made: made[name], out: out.html, removed: out.removed });
    check('1 ' + name + ': one element, marked as a block of its kind', /^<div class="rv-block-(countdown|video|map|share)" data-rv-block="\1"[^>]*>[\s\S]*<\/div>$/.test(made[name]), made[name]);
  });
  ['countdown', 'video (YouTube)', 'map', 'share'].forEach(function (name) {
    check('1 ' + name + ': written exactly as the sanitiser writes it (no attribute rewritten)', clean(made[name], 'imported').html === made[name]);
  });
  /* the stricter rules of an AI-written section (no frame of any kind): the two blocks without a frame pass them too */
  ['countdown', 'share'].forEach(function (name) {
    var out = clean(made[name], 'generated');
    check('1 ' + name + ': passes the rules of an AI-written section too', out.html === made[name] && out.removed.length === 0, out.removed);
  });
  check('1 no script, handler or inline style in any block', Object.keys(made).every(function (n) { return !/<script|\son[a-z]+=|\sstyle=/i.test(made[n]); }));
  check('1 a frame is lazy and boxed in as the sanitiser boxes every frame', ['video (YouTube)', 'video (Vimeo)', 'map'].every(function (n) {
    return /<iframe [^>]*loading="lazy"[^>]*sandbox="allow-scripts allow-same-origin allow-presentation"/.test(made[n]) && /<iframe [^>]*title="[^"]+"/.test(made[n]);
  }));
  /* the map's address is one the sanitiser lets a page frame: Google Maps' plain embed, and only that form of /maps */
  function frame(src) { return clean('<iframe src="' + src + '"></iframe>', 'imported').html; }
  check('1 the sanitiser keeps Google Maps\' plain embed (a place, output=embed)', /<iframe/.test(frame('https://www.google.com/maps?q=Mumbai&amp;output=embed')));
  check('1 …and no other form of /maps, no other path, no other host', frame('https://www.google.com/maps?q=Mumbai') === '' &&
    frame('https://www.google.com/maps/place/Mumbai?output=embed') === '' && frame('https://www.google.com/search?q=x&amp;output=embed') === '' &&
    frame('https://maps.example.com/maps?q=Mumbai&amp;output=embed') === '' && frame('http://www.google.com/maps?q=Mumbai&amp;output=embed') === '');
  check('1 …and the frames it kept before are kept', /<iframe/.test(frame('https://www.google.com/maps/embed?pb=1')) && /<iframe/.test(frame('https://www.youtube-nocookie.com/embed/abcdef')) && /<iframe/.test(frame('https://player.vimeo.com/video/1')));
})();

/* ======================= 2 the countdown ======================= */
(function () {
  var IST = 330 * 60000;
  function at(y, m, d, h, min) { return Date.UTC(y, m - 1, d, h || 0, min || 0) - IST; }      // a moment, said in India time
  check('2 the start kept by the block: the date, and the time when Basics have one', B.startOf({ start: '2027-02-18' }) === '2027-02-18' &&
    B.startOf({ start: '2027-02-18T09:30' }) === '2027-02-18T09:30' && B.startOf({ start: '2027-02-18T09:30:00.000Z' }) === '2027-02-18T09:30');
  check('2 no fixed start: nothing kept ("March 2027", to be announced, a date that is not one)', B.startOf({}) === '' && B.startOf(null) === '' &&
    B.startOf({ start: '', dateLabel: 'March 2027' }) === '' && B.startOf({ start: '2027-02-30' }) === '' && B.startOf({ start: '2027-13-01' }) === '' && B.startOf({ start: 'soon' }) === '');
  check('2 the start is a moment in India: a date alone is the start of that day there', B.startMs('2027-02-18') === Date.UTC(2027, 1, 17, 18, 30) && B.startMs('2027-02-18T09:30') === Date.UTC(2027, 1, 18, 4, 0));
  var c = B.countdown('2027-02-18T09:30', at(2027, 2, 16, 7, 15));
  check('2 before: 2 days, 2 hours, 15 minutes', c.state === 'before' && c.days === 2 && c.hours === 2 && c.minutes === 15, c);
  c = B.countdown('2027-02-18', at(2026, 12, 5, 12, 0));
  check('2 before, a date alone: counted to the start of the day', c.state === 'before' && c.days === 74 && c.hours === 12 && c.minutes === 0, c);
  c = B.countdown('2027-02-18T09:30', at(2027, 2, 18, 9, 29) + 30000);
  check('2 the last minute reads 0 days, 0 hours, 1 minute (never three noughts)', c.state === 'before' && c.days === 0 && c.hours === 0 && c.minutes === 1, c);
  c = B.countdown('2027-02-18T09:30', at(2027, 2, 18, 8, 30) + 1000);
  check('2 59 minutes and a second to go is 1 hour, 0 minutes', c.days === 0 && c.hours === 1 && c.minutes === 0, c);
  check('2 at the start: started', B.countdown('2027-02-18T09:30', at(2027, 2, 18, 9, 30)).state === 'started');
  check('2 during the event: started', B.countdown('2027-02-18T09:30', at(2027, 2, 18, 14, 0)).state === 'started' && B.countdown('2027-02-18', at(2027, 2, 18, 0, 0)).state === 'started');
  check('2 after it: started', B.countdown('2027-02-18T09:30', at(2028, 1, 1)).state === 'started');
  check('2 a Date is read as its moment', B.countdown('2027-02-18T09:30', new Date(at(2027, 2, 17, 9, 30))).days === 1);
  check('2 no date: none', B.countdown('', Date.now()).state === 'none' && B.countdown(null, Date.now()).state === 'none' && B.countdown('March 2027', Date.now()).state === 'none');
  check('2 said aloud: singular and plural', B.countdownWords({ days: 1, hours: 0, minutes: 1 }) === '1 day, 0 hours, 1 minute until the event starts' &&
    B.countdownWords({ days: 12, hours: 1, minutes: 30 }) === '12 days, 1 hour, 30 minutes until the event starts');
  var made = block('countdown');
  check('2 the block: the start in data-rv-countdown, three units with no number written in (the page fills them)', /data-rv-countdown="2027-02-18T09:30"/.test(made) &&
    ['days', 'hours', 'minutes'].every(function (u) { return made.indexOf('<span class="rv-cd-num" data-rv-cd="' + u + '"></span><span class="rv-cd-word" data-rv-cd-word="' + u + '">' + u + '</span>') !== -1; }), made);
  check('2 the block with no date: data-rv-countdown is empty', /data-rv-countdown=""/.test(block('countdown', { event: { dateLabel: 'March 2027' } })));
  /* the page: hidden until it has numbers, hidden again once started; the editor says what it is waiting for */
  check('2 a visitor sees it only with numbers (data-rv-on); the editor always', /\.rv-block-countdown\{ display:none;/.test(CSS) && /\.rv-block-countdown\[data-rv-on\], html\[data-rv-editing\] \.rv-block-countdown\{ display:flex; \}/.test(CSS));
  check('2 the editor only: "Add the event date in Basics"', CSS.indexOf('html[data-rv-editing] .rv-block-countdown[data-rv-countdown=""]::after{ content:"' + B.HINTS.countdown + '"; }') !== -1 && B.HINTS.countdown === 'Add the event date in Basics');
})();

/* ======================= 3 a video link ======================= */
(function () {
  function player(link) { return B.videoPlayer(link, videoInfo); }
  var YT = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ';
  [['watch', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'], ['watch with other parts', 'https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s'],
    ['youtu.be', 'https://youtu.be/dQw4w9WgXcQ?si=abc'], ['shorts', 'https://www.youtube.com/shorts/dQw4w9WgXcQ'], ['embed', 'https://www.youtube.com/embed/dQw4w9WgXcQ'],
    ['mobile', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ'], ['without https', 'youtube.com/watch?v=dQw4w9WgXcQ']].forEach(function (c) {
    var p = player(c[1]);
    check('3 YouTube, ' + c[0] + ': played from youtube-nocookie.com', !!p && p.kind === 'youtube' && p.id === 'dQw4w9WgXcQ' && p.src === YT, p);
  });
  [['vimeo.com/123', 'https://vimeo.com/76979871'], ['player address', 'https://player.vimeo.com/video/76979871?h=abc']].forEach(function (c) {
    var p = player(c[1]);
    check('3 Vimeo, ' + c[0], !!p && p.kind === 'vimeo' && p.id === '76979871' && p.src === 'https://player.vimeo.com/video/76979871?dnt=1', p);
  });
  ['', '   ', 'hello', 'https://example.org/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/', 'https://vimeo.com/about', 'https://example.org/film.mp4',
    'javascript:alert(1)', '<script>alert(1)</script>', null, undefined].forEach(function (junk) {
    check('3 not a YouTube or Vimeo link: ' + show(junk), player(junk) === null);
  });
  check('3 no reader of links handed in: nothing is made of it', B.videoPlayer('https://youtu.be/dQw4w9WgXcQ') === null);
  check('3 a wrong link is answered in plain words', B.VIDEO_WRONG === 'That is not a YouTube or Vimeo link. Open the video, copy its link from the address bar and paste it here.');
  var made = block('video', { link: '  https://youtu.be/dQw4w9WgXcQ  ' });
  check('3 the block: the link kept, the player a frame', /data-rv-video="https:\/\/youtu\.be\/dQw4w9WgXcQ"/.test(made) && made.indexOf('<iframe src="' + YT + '" title="Video" loading="lazy" allowfullscreen ') !== -1, made);
  check('3 the block with a wrong link: empty, nothing kept', block('video', { link: 'hello "x"' }) === '<div class="rv-block-video" data-rv-block="video" data-rv-video=""></div>');
  check('3 a 16:9 player that fits its place', /\.rv-block-video\{[^}]*width:100%;[^}]*aspect-ratio:16 \/ 9;/.test(CSS) && /\.rv-block-video > iframe\{[^}]*width:100%; height:100%;/.test(CSS));
  check('3 with no link: nothing for a visitor; the editor says what to do', /html:not\(\[data-rv-editing\]\) \.rv-block-video\[data-rv-video=""\],/.test(CSS) &&
    CSS.indexOf('html[data-rv-editing] .rv-block-video[data-rv-video=""]::after{ content:"' + B.HINTS.video + '"; }') !== -1);
})();

/* ======================= 4 the venue map ======================= */
(function () {
  check('4 the place: venue and city; the city once when the venue names it; either alone', B.placeOf(EVENT) === PLACE && B.placeOf({ venue: 'Grand Hyatt Mumbai', city: 'Mumbai' }) === 'Grand Hyatt Mumbai' &&
    B.placeOf({ venue: ' Taj  Palace ' }) === 'Taj Palace' && B.placeOf({ city: 'Delhi' }) === 'Delhi' && B.placeOf({}) === '' && B.placeOf(null) === '');
  var q = 'Taj%20%22Lands%22%20End%20%26%20Spa%2C%20Mumbai';
  check('4 the map\'s address is encoded (no key, the place as a query)', B.mapUrl(PLACE) === 'https://www.google.com/maps?q=' + q + '&output=embed', B.mapUrl(PLACE));
  check('4 "Get directions" is encoded too', B.directionsUrl(PLACE) === 'https://www.google.com/maps/dir/?api=1&destination=' + q, B.directionsUrl(PLACE));
  var odd = B.mapUrl('A&B?q=x#y <z> é');
  check('4 a place cannot add a part to the address', odd === 'https://www.google.com/maps?q=A%26B%3Fq%3Dx%23y%20%3Cz%3E%20%C3%A9&output=embed' && new URL(odd).searchParams.get('q') === 'A&B?q=x#y <z> é' && new URL(odd).searchParams.get('output') === 'embed', odd);
  var made = block('map');
  check('4 the block: the place kept, the map, "Get directions" in a new tab', made.indexOf('data-rv-map="Taj &quot;Lands&quot; End &amp; Spa, Mumbai"') !== -1 &&
    made.indexOf('<iframe src="https://www.google.com/maps?q=' + q + '&amp;output=embed" title="Map of Taj &quot;Lands&quot; End &amp; Spa, Mumbai"') !== -1 &&
    made.indexOf('<a class="rv-map-link" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + q + '" target="_blank" rel="noopener noreferrer">Get directions</a>') !== -1, made);
  check('4 no venue: an empty block', block('map', { event: { name: 'x' } }) === '<div class="rv-block-map" data-rv-block="map" data-rv-map=""></div>');
  check('4 no venue: nothing for a visitor; the editor only says "Add the venue in Basics"', /html:not\(\[data-rv-editing\]\) \.rv-block-map\[data-rv-map=""\]\{ display:none; \}/.test(CSS) &&
    CSS.indexOf('html[data-rv-editing] .rv-block-map[data-rv-map=""]::after{ content:"' + B.HINTS.map + '"; }') !== -1 && B.HINTS.map === 'Add the venue in Basics');
  check('4 "Get directions" is 44 px tall to a finger', /a\.rv-map-link\{[^}]*min-height:44px;/.test(CSS));
})();

/* ======================= 5 the share buttons ======================= */
(function () {
  var url = 'https://events.example.com/e/ciso-summit?ref=a&b=c d#top', title = 'CISO Summit 2027: 50% off & more';
  var u = B.shareUrls(url, title), eu = encodeURIComponent(url), et = encodeURIComponent(title);
  check('5 LinkedIn: the address, encoded', u.linkedin === 'https://www.linkedin.com/sharing/share-offsite/?url=' + eu && new URL(u.linkedin).searchParams.get('url') === url, u.linkedin);
  check('5 X: the address and the title, each encoded', u.x === 'https://x.com/intent/tweet?url=' + eu + '&text=' + et && new URL(u.x).searchParams.get('url') === url && new URL(u.x).searchParams.get('text') === title, u.x);
  check('5 WhatsApp: a plain wa.me share link, the title then the address, encoded', u.whatsapp === 'https://wa.me/?text=' + encodeURIComponent(title + ' ' + url) && new URL(u.whatsapp).searchParams.get('text') === title + ' ' + url, u.whatsapp);
  check('5 no raw &, #, space or quote of the page\'s address in any of them', [u.linkedin, u.x, u.whatsapp].every(function (a) { return a.indexOf('ref=a&b') === -1 && !/[ #"<>]/.test(a); }));
  var bare2 = B.shareUrls(url, '');
  check('5 a page with no title: the address alone', bare2.x === 'https://x.com/intent/tweet?url=' + eu && bare2.whatsapp === 'https://wa.me/?text=' + eu);
  /* the page's own address: the one it names as its own, else where the visitor is, without the part after # */
  function fakeDoc(canonical) { return { querySelector: function (sel) { return sel === 'link[rel="canonical"]' && canonical != null ? { getAttribute: function () { return canonical; } } : null; } }; }
  check('5 the page\'s own address: its canonical link', B.pageAddress(fakeDoc('https://events.example.com/e/x'), { href: 'https://cms.example/preview?e=1#a' }) === 'https://events.example.com/e/x');
  check('5 …else where the visitor is, without the part after #', B.pageAddress(fakeDoc(null), { href: 'https://events.example.com/e/x?p=agenda#speakers' }) === 'https://events.example.com/e/x?p=agenda' &&
    B.pageAddress(fakeDoc('/relative'), { href: 'https://events.example.com/e/x' }) === 'https://events.example.com/e/x');
  var made = block('share');
  check('5 the block: three links and a button, each with a name a screen reader says', ['Share on LinkedIn', 'Share on X', 'Share on WhatsApp', 'Copy link'].every(function (n) { return made.indexOf('aria-label="' + n + '"') !== -1; }) &&
    (made.match(/<a class="rv-share-btn"/g) || []).length === 3 && (made.match(/<button class="rv-share-btn" type="button" data-rv-share="copy"/g) || []).length === 1 && /role="group" aria-label="Share this page"/.test(made), made);
  check('5 the links open in a new tab, telling the other site nothing', (made.match(/target="_blank" rel="noopener noreferrer"/g) || []).length === 3);
  check('5 the saved block holds no page address (worked out when a visitor opens the page)', made.indexOf('?url=') === -1 && made.indexOf('?text=') === -1 && /paintShare/.test(SRC) && /shareUrls\(pageAddress\(doc, win\.location\), pageTitle\(doc\)\)/.test(SRC));
  check('5 the icon is decoration; the word is beside it', (made.match(/<span class="rv-share-ic" aria-hidden="true"><\/span><span class="rv-share-word"/g) || []).length === 4);
  check('5 44 px to a finger, on a phone too', /a\.rv-share-btn, button\.rv-share-btn\{[^}]*min-width:44px; min-height:44px;/.test(CSS));
  check('5 "Copy link" copies and says so; nothing is sent by the product', /said\.textContent = 'Link copied'/.test(SRC) && /clipboard\.writeText\(text\)/.test(SRC) && !/fetch\(|XMLHttpRequest|sendBeacon/.test(SRC));
})();

/* ======================= 6 Basics drawn into a saved site ======================= */
(function () {
  var SR = require('./site-records');
  var untouched = '<section data-rv-section="agenda" id="agenda"><p>Keep  every   byte &amp; space</p></section>';
  var page = '<!DOCTYPE html><html><head><title>x</title></head><body><section data-rv-section="about" id="about"><h2>About</h2>' +
    block('countdown', { event: {} }) + block('map', { event: {} }) + block('share') + block('video', { link: 'https://vimeo.com/76979871' }) + '</section>' + untouched + '</body></html>';
  var opts = { templateId: 'gen-qa-blocks', event: EVENT };
  var first = SR.renderRecords(page, {}, opts);
  check('6 a date and a venue arrive in Basics: the countdown and the map take them', first.changed && first.html.indexOf(block('countdown')) !== -1 && first.html.indexOf(block('map')) !== -1, first.html);
  check('6 what was drawn passes the sanitiser as it is', (function () {
    var m = /<div class="rv-block-map"[\s\S]*?<\/a><\/div>/.exec(first.html);
    return !!m && clean(m[0], 'imported').html === m[0];
  })());
  check('6 the share buttons and the video are left as they were', first.html.indexOf(bare(block('share'))) !== -1 || first.html.indexOf(block('share').replace('data-rv-share-said', 'data-rv-share-said=""')) !== -1);
  check('6 …the video too', first.html.indexOf(bare(block('video', { link: 'https://vimeo.com/76979871' }))) !== -1 || first.html.indexOf('https://player.vimeo.com/video/76979871?dnt=1') !== -1);
  check('6 a section with no such block keeps every byte', first.html.indexOf(untouched) !== -1);
  var again = SR.renderRecords(first.html, {}, opts);
  check('6 drawing again changes nothing', again.changed === false && again.html === first.html);
  var moved = SR.renderRecords(first.html, {}, { templateId: 'gen-qa-blocks', event: { name: 'x', start: '2027-03-01', venue: 'Grand Hyatt', city: 'Goa' } });
  check('6 the date and the venue change: both follow', moved.html.indexOf('data-rv-countdown="2027-03-01"') !== -1 && moved.html.indexOf('data-rv-map="Grand Hyatt, Goa"') !== -1 &&
    moved.html.indexOf('q=Grand%20Hyatt%2C%20Goa&amp;output=embed') !== -1 && moved.html.indexOf('Lands') === -1, moved.html);
  var gone = SR.renderRecords(first.html, {}, { templateId: 'gen-qa-blocks', event: { name: 'x', dateLabel: 'March 2027' } });
  check('6 the date and the venue are taken away: an empty countdown and an empty map (nothing for a visitor)', /data-rv-countdown=""/.test(gone.html) && /<div class="rv-block-map" data-rv-block="map" data-rv-map=""><\/div>/.test(gone.html), gone.html);
  check('6 a page with none of these blocks is not touched by this', SR.renderRecords('<!DOCTYPE html><html><head></head><body>' + untouched + '</body></html>', {}, opts).changed === false);
  check('6 rv-draw.js asks rv-blocks.js when it draws, and draws the rest without it', /blocks\.drawBasics\(doc, ev,/.test(read('templates/_shared/rv-draw.js')) && /var blocks = typeof blocksApi === 'function' \? blocksApi\(\) : null;/.test(read('templates/_shared/rv-draw.js')));
})();

/* ======================= 7 a published page ======================= */
(function () {
  var publishTransform = require('./api')._testHooks.publishTransform;
  function page(inner) { return '<!DOCTYPE html>\n<html><head><title>x</title></head><body><section data-rv-section="about" id="about"><h2>About</h2>' + inner + '</section></body></html>'; }
  var opts = { eventId: 'qa-blocks', event: EVENT, mode: 'live', templateId: 'gen-qa-blocks', origins: [], publicBase: 'https://cms.example' };
  var CSS_TAG = '<link rel="stylesheet" href="/templates/_shared/rv-blocks.css" data-rv-runtime>', JS_TAG = '<script src="/templates/_shared/rv-blocks.js" data-rv-runtime></script>';
  function count(text, part) { return text.split(part).length - 1; }
  var out = publishTransform(page(block('countdown') + block('share')), opts);
  check('7 a page with a block: the stylesheet in <head>, once', count(out, CSS_TAG) === 1 && out.indexOf(CSS_TAG) < out.indexOf('</head>'), out.slice(0, 900));
  check('7 …and the script before </body>, once', count(out, JS_TAG) === 1 && out.indexOf(JS_TAG) > out.indexOf('</section>'));
  check('7 the blocks are published as they were saved', out.indexOf(block('countdown') + block('share')) !== -1);
  check('7 publishing again changes nothing', publishTransform(out, opts) === out);
  var none = publishTransform(page('<p>Words only.</p>'), opts);
  check('7 a page without one gets neither (an existing site is as it was)', none.indexOf('rv-blocks') === -1);
  check('7 both files are there to be sent', fs.existsSync(path.join(ROOT, 'templates', '_shared', 'rv-blocks.css')) && fs.existsSync(path.join(ROOT, 'templates', '_shared', 'rv-blocks.js')) &&
    require('./access').isServableFile('templates/_shared/rv-blocks.js') && require('./access').isServableFile('templates/_shared/rv-blocks.css'));
})();

/* ======================= 8 the editor ======================= */
(function () {
  var cards = {};
  PAGE.replace(/<button class="blk-card" data-add-block="([a-z]+)"[^>]*>[\s\S]*?<span class="lbl">([^<]+)<\/span><\/button>/g, function (m, kind, label) { cards[kind] = label; return m; });
  check('8 "Add element" offers the four, in plain words, after the ones it had', show(Object.keys(cards)) === show(['heading', 'text', 'button', 'image', 'divider', 'spacer', 'form', 'countdown', 'video', 'map', 'share']) &&
    cards.countdown === 'Countdown' && cards.video === 'Video' && cards.map === 'Venue map' && cards.share === 'Share buttons', cards);
  check('8 one click adds one: every card goes straight to addBlock', /document\.querySelectorAll\('\[data-add-block\]'\)\.forEach\(function\(btn\)\{\s*btn\.addEventListener\('click', function\(\)\{\s*window\.RevampTemplateUI\.addBlock\(btn\.getAttribute\('data-add-block'\)\);/.test(PAGE));
  check('8 the editor reads the same file the published page runs, for its functions only', /<script src="templates\/_shared\/rv-blocks\.js" data-rv-lib><\/script>\s*<script src="templates\/_shared\/rv-draw\.js"><\/script>/.test(PAGE) &&
    /if \(root\.document && !\(me && me\.hasAttribute\('data-rv-lib'\)\)\) api\._start\(root\);/.test(SRC));
  var live = /var LIVE_BLOCKS = \{([\s\S]*?)\n  \};/.exec(UI);
  var kinds = live ? (live[1].match(/^    ([a-z]+): \{ name:/gm) || []).map(function (l) { return l.trim().split(':')[0]; }) : [];
  check('8 the editor knows the same four kinds as rv-blocks.js', show(kinds) === show(B.KINDS), kinds);
  var add = /function addLiveBlock\(kind, sec\) \{([\s\S]*?)\n  \}/.exec(UI);
  add = add ? add[1] : '';
  check('8 added with no dialog: built, placed, recorded as ONE step, selected, said', /lib\.html\(kind, \{ event: currentEvent \|\| \{\} \}\)/.test(add) && (add.match(/commitNow\(\)/g) || []).length === 1 &&
    add.indexOf('commitNow()') < add.indexOf('selectElement(node)') && /showToast\(LIVE_BLOCKS\[kind\]\.said\(node\)\)/.test(add) && !/openDialog|confirm\(|pickForm/.test(add), add);
  check('8 addBlock hands the four to it, after the same checks as every block (a section clicked, not hidden)', /if \(sec\.classList\.contains\('is-hidden-sec'\)\) \{[^\n]*\n    if \(LIVE_BLOCKS\[kind\]\) return addLiveBlock\(kind, sec\);/.test(UI));
  check('8 on the canvas each is one block: selected, moved and deleted whole, nothing in it typed over', /if \(el\.hasAttribute\('data-rv-block'\)\) \{ mark\(el, 'block'\); return; \}/.test(CANVAS));
  check('8 the canvas shows them as the page will: their stylesheet and script, never saved with the page', /'<link rel="stylesheet" href="' \+ BLOCKS_CSS \+ '" data-rv-editor>', '<script src="' \+ BLOCKS_JS \+ '" data-rv-editor><\/script>'/.test(CANVAS));
  check('8 a press on a player or a map in the editor reaches the block', /html\[data-rv-editing\] \.rv-block-video > iframe, html\[data-rv-editing\] \.rv-map-frame > iframe\{ pointer-events:none; \}/.test(CSS));
  /* the video's one question */
  check('8 a video block\'s toolbar holds its link box', /data-video-link placeholder="Paste a YouTube or Vimeo link" aria-label="YouTube or Vimeo link"/.test(UI) && /data-action="video-set"/.test(UI));
  var set = /function setVideoLink\(el, link\) \{([\s\S]*?)\n  \}/.exec(UI);
  set = set ? set[1] : '';
  check('8 the link is read by the product\'s one reader; a wrong one says so and changes nothing', /lib\.videoPlayer\(link, window\.RevampFill && RevampFill\.videoInfo\)/.test(set) &&
    /if \(!player\) \{\s*showToast\(lib\.VIDEO_WRONG, \{ kind: 'error' \}\);[\s\S]*?return false;/.test(set) && set.indexOf('if (!player)') < set.indexOf('el.innerHTML'), set);
  check('8 a right one is ONE undo step', (set.match(/commitNow\(\)/g) || []).length === 1 && /el\.setAttribute\('data-rv-video', link\);\s*el\.innerHTML = lib\.videoInner\(player\);/.test(set));
  check('8 Enter or pasting shows the video; Ctrl+Z in the box is the box\'s own', /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); if \(selectedEl\) setVideoLink\(selectedEl, e\.target\.value\); \}\s*else if \(e\.key !== 'Escape'\) e\.stopPropagation\(\);/.test(UI) &&
    /selToolbar\.addEventListener\('paste'/.test(UI));
  check('8 deleting one names it', /liveBlockName\(el\) \|\| \(KIND_NAMES\[el\.getAttribute\('data-editable'\)\] \|\| 'Element'\)/.test(UI));
})();

/* ======================= 9 the canvas: numbers shown, the page unchanged ======================= */
(function () {
  var miniDom = require('./mini-dom');
  function docOf(html) { return miniDom.wrapDocument(parseDocument('<!DOCTYPE html><html><head></head><body>' + html + '</body></html>')); }
  var IST = 330 * 60000, now = Date.UTC(2027, 1, 16, 7, 15) - IST;
  var html = block('countdown') + block('countdown') + block('countdown', { event: { start: '2026-01-01' } }) + block('countdown', { event: {} });
  var doc = docOf(html), before = doc.body.innerHTML;
  var css = B._editorCss(doc, now);
  var at = 'html[data-rv-editing] [data-rv-block="countdown"][data-rv-countdown="2027-02-18T09:30"]';
  check('9 the numbers of the moment, as the editor\'s own rules', css.indexOf(at + ' [data-rv-cd="days"]::before{content:"2"}') !== -1 && css.indexOf(at + ' [data-rv-cd="hours"]::before{content:"2"}') !== -1 &&
    css.indexOf(at + ' [data-rv-cd="minutes"]::before{content:"15"}') !== -1, css);
  check('9 two countdowns to the same start share their rules', css.split(at + ' [data-rv-cd="days"]').length === 2);
  check('9 an event that has started: the editor says visitors no longer see it', css.indexOf('[data-rv-countdown="2026-01-01"] .rv-cd-unit{display:none}') !== -1 &&
    css.indexOf('[data-rv-countdown="2026-01-01"]::after{content:"' + B.HINTS.started + '"}') !== -1, css);
  check('9 nothing in the page was changed (nothing to save, nothing to undo)', doc.body.innerHTML === before);
  check('9 every rule is for the editor only', css.split('\n').every(function (line) { return line.indexOf('html[data-rv-editing] ') === 0; }));
  check('9 a start that is not a date makes no rule', B._editorCss(docOf('<div data-rv-block="countdown" data-rv-countdown="x&quot;]{}*{display:none}"></div>'), now) === '');
  check('9 its stylesheet is marked for the editor, so it is never saved or published', /st\.setAttribute\('data-rv-editor', ''\);\s*\/\/ never part of a saved or published page\s*st\.setAttribute\('data-rv-blocks-editor', ''\);/.test(SRC));
  check('9 in the editor the page is only read: the numbers and the share addresses are written on a visitor\'s page', /if \(editing\(\)\) \{ paintEditor\(now\); return; \}\s*paintCountdowns\(now\);\s*paintShare\(\);/.test(SRC) && /if \(!btn \|\| editing\(\)\) return;/.test(SRC));
})();

/* ======================= 10 words; ES5 ======================= */
(function () {
  var words = [B.VIDEO_WRONG].concat(Object.keys(B.HINTS).map(function (k) { return B.HINTS[k]; }));
  var live = /var LIVE_BLOCKS = \{([\s\S]*?)\n  \};/.exec(UI);
  (live ? live[1].match(/'[^']{12,}'/g) || [] : []).forEach(function (w) { words.push(w); });
  PAGE.replace(/data-add-block="(?:countdown|video|map|share)" title="([^"]+)"/g, function (m, t) { words.push(t); return m; });
  check('10 the words are there to check', words.length >= 14, words.length);
  check('10 no "Revamp", no bare "ET", no jargon', words.every(function (w) { return !/Revamp|\bET\b|staging|template|iframe|embed|\bURL\b|\bid\b/i.test(w); }), words.filter(function (w) { return /Revamp|\bET\b|staging|template|iframe|embed|\bURL\b|\bid\b/i.test(w); }));
  check('10 sizes in px: ET\'s global stylesheet sets the root to 10px', !/\d(?:rem)\b/.test(CSS));
  check('10 the blocks take the colour of the place they stand in (light and dark)', /\.rv-cd-num\{[^}]*color:inherit;/.test(CSS) && /a\.rv-share-btn, button\.rv-share-btn\{[^}]*background:transparent; color:inherit;/.test(CSS) && /\.rv-share-ic\{[^}]*background-color:currentColor;/.test(CSS));
  check('10 …and the site\'s own fonts', /font-family:var\(--heading-font-family-v2, var\(--heading-font-family, inherit\)\)/.test(CSS) && /font-family:var\(--body-font-family, inherit\)/.test(CSS));
  check('10 rv-blocks.js: no let / const, arrows or template strings', !/\blet\s|\bconst\s|=>|`/.test(SRC));
})();

console.log('editor-blocks: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
