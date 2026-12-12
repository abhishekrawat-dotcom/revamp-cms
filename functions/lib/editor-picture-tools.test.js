/* node functions/lib/editor-picture-tools.test.js — the site editor's two picture tools (editor-picture-tools.js,
   functions/lib/event-pictures.js):
     P.1  GET /api/event/pictures through the real router (lib/api.js handleApi), an in-memory Firestore and Storage:
          newest first, at most 60, only this event's files, only pictures (no video, no unchecked upload, no WebP
          copy, no speaker photo or logo), each once and with a name; the gallery's captions; the event's banner
          pictures; signed out refused, another portal's event refused, a deleted event gone, nothing written
     P.2  the percent maths of moving a picture in its frame: what the frame cuts off, 0–100, the picture follows the
          pointer on both axes, a picture that is not cropped has nothing to move, the arrow keys
     P.3  the tool on a stand-in page: a drag sets object-position in percent, Enter keeps it (one step), Escape and
          Undo put it back, a click outside ends it, ETB2B AI working puts it back
     P.4  saving and publishing keep it: the sanitizer (lib/sanitize.js) and the pictures' rewrite (lib/pictures.js)
     P.5  the dialog: this event's pictures first, upload and web address as they were, one click uses a picture
     P.6  the wiring in the editor, the words a person reads, ES5
   No network, no browser. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
function body(name, src) {
  var i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  var open = src.indexOf('{', i), depth = 0;
  for (var j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
  return '';
}

/* ---------- an in-memory Firestore and Storage; every write is counted ---------- */
var writes = 0;
function fakeFb() {
  var docs = {}, files = {};
  function snap(p) { var d = docs[p]; return { id: p.split('/').pop(), exists: !!d, data: function () { return d ? JSON.parse(JSON.stringify(d)) : undefined; } }; }
  function docRef(p) {
    return { id: p.split('/').pop(), path: p,
      collection: function (n) { return colRef(p + '/' + n); },
      get: function () { return Promise.resolve(snap(p)); },
      set: function () { writes++; return Promise.resolve(); }, update: function () { writes++; return Promise.resolve(); }, delete: function () { writes++; return Promise.resolve(); } };
  }
  function colRef(p) {
    var me = { path: p,
      doc: function (id) { return docRef(p + '/' + id); },
      add: function () { writes++; return Promise.resolve(docRef(p + '/x')); },
      orderBy: function () { return me; }, limit: function () { return me; }, where: function () { return me; }, select: function () { return me; },
      get: function () {
        var list = Object.keys(docs).filter(function (k) { return k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') === -1; }).map(snap);
        return Promise.resolve({ docs: list, size: list.length, empty: !list.length });
      } };
    return me;
  }
  function fileObj(name) {
    return { name: name, metadata: files[name] || {},
      getMetadata: function () { return files[name] ? Promise.resolve([files[name]]) : Promise.reject(Object.assign(new Error('No such object'), { code: 404 })); },
      save: function () { writes++; return Promise.resolve(); }, delete: function () { writes++; return Promise.resolve(); }, makePublic: function () { writes++; return Promise.resolve(); } };
  }
  var asked = [];
  var bucket = { name: 'test-bucket', file: fileObj, asked: asked,
    getFiles: function (o) { var pre = (o && o.prefix) || ''; asked.push(pre); return Promise.resolve([Object.keys(files).filter(function (k) { return k.indexOf(pre) === 0; }).map(fileObj)]); } };
  return { db: { collection: function (n) { return colRef(n); } }, bucket: bucket, docs: docs, files: files,
    auth: { verifyIdToken: function (t) { return Promise.resolve({ email: t + '@timesinternet.in', uid: 'u-' + t, email_verified: true, firebase: { sign_in_provider: 'google.com' } }); } } };
}
var FB = fakeFb();
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return FB; } } };
process.env.ALLOWED_EMAIL_DOMAIN = 'timesinternet.in';
process.env.ACCESS_CONFIG_DOC = 'config/test-picture-tools-access';

var api = require('./api');
var EP = require('./event-pictures');
var pictures = require('./pictures');

function call(method, url, who) {
  return new Promise(function (resolve) {
    var headers = { host: 'localhost', 'content-type': 'application/json' };
    if (who !== null) headers.authorization = 'Bearer ' + (who || 'asha');
    var req = { method: method, url: url, headers: headers, socket: {}, rawBody: Buffer.from('') };
    req.on = function () { return req; }; req.resume = function () {};
    var res = { statusCode: 200, headers: {}, headersSent: false,
      setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; }, getHeader: function (k) { return res.headers[k.toLowerCase()]; },
      writeHead: function (s, h) { res.statusCode = s; Object.keys(h || {}).forEach(function (k) { res.headers[k.toLowerCase()] = h[k]; }); res.headersSent = true; return res; },
      write: function () { return true; },
      end: function (b) { var t = b === undefined ? '' : String(b), j = null; try { j = JSON.parse(t); } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, body: j, text: t }); } };
    api.handleApi(req, res);
  });
}

var HOST = 'https://storage.googleapis.com/test-bucket/';
var EV = 'summit-2027', OTHER = 'summit-2027-delhi', ELSE = 'cio-awards-2027', GONE = 'old-summit';
function put(name, type, when, original, more) {
  FB.files[name] = { contentType: type, timeCreated: when, md5Hash: Buffer.from('0011223344556677', 'hex').toString('base64'), metadata: Object.assign({ originalName: original || '' }, more || {}) };
}

async function routeChecks() {
  FB.docs['events/' + EV] = { name: 'Summit 2027', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', portal: 'cio',
    bannerUrl: HOST + 'events/' + EV + '/banner/b1-banner.jpg',
    designPlan: { design: { heroImageUrl: HOST + 'events/' + EV + '/generated/hero-1.png' } } };
  FB.docs['events/' + OTHER] = { name: 'Summit Delhi', createdAt: '2026-10-01T00:00:00.000Z', portal: 'cio' };
  FB.docs['events/' + ELSE] = { name: 'CIO Awards', createdAt: '2026-10-01T00:00:00.000Z', portal: 'retail' };
  FB.docs['events/' + GONE] = { name: 'Old', createdAt: '2026-01-01T00:00:00.000Z', deletedAt: '2026-06-01T00:00:00.000Z', portal: 'cio' };
  /* the access list: asha everywhere, ravi only in Retail (so the CIO event is not his) */
  FB.docs['config/test-picture-tools-access'] = { members: { 'asha@timesinternet.in': { role: 'editor', portals: ['*'] }, 'ravi@timesinternet.in': { role: 'editor', portals: ['retail'] }, 'vik@timesinternet.in': { role: 'viewer', portals: ['*'] } }, defaultRole: 'editor', updatedAt: '2026-11-01T00:00:00.000Z' };

  put('events/' + EV + '/media/a1-team-photo.jpg', 'image/jpeg', '2026-11-01T10:00:00.000Z', 'Team-photo_2026.JPG');
  put('events/' + EV + '/media/a1-team-photo.jpg.rv-00112233.2000x1000.w640.webp', 'image/webp', '2026-11-01T10:00:01.000Z');
  put('events/' + EV + '/media/a1-team-photo.jpg.rv-00112233.2000x1000.w1280.webp', 'image/webp', '2026-11-01T10:00:01.000Z');
  put('events/' + EV + '/media/a2-film.mp4', 'video/mp4', '2026-11-20T10:00:00.000Z', 'film.mp4');
  put('events/' + EV + '/media/a3-pending.png', 'image/png', '2026-11-21T10:00:00.000Z', 'pending.png', { rvPending: '1' });
  put('events/' + EV + '/media/a4-image.png', 'image/png', '2026-11-05T10:00:00.000Z', 'IMG_2041.png');
  put('events/' + EV + '/media/a5-notes.pdf', 'application/pdf', '2026-11-22T10:00:00.000Z', 'notes.pdf');
  put('events/' + EV + '/gallery/g1-hall.jpg', 'image/jpeg', '2026-11-10T10:00:00.000Z', 'hall.jpg');
  put('events/' + EV + '/gallery/g2-stage.webp', 'image/webp', '2026-11-12T10:00:00.000Z', 'stage.webp');
  put('events/' + EV + '/banner/b1-banner.jpg', 'image/jpeg', '2026-11-15T10:00:00.000Z', 'main banner.jpg');
  put('events/' + EV + '/generated/hero-1.png', 'image/png', '2026-10-02T10:00:00.000Z');
  put('events/' + EV + '/generated/other-art.png', 'image/png', '2026-11-25T10:00:00.000Z');
  put('events/' + EV + '/speakers/s1-asha.jpg', 'image/jpeg', '2026-11-26T10:00:00.000Z', 'asha.jpg');
  put('events/' + EV + '/partners/p1-acme.png', 'image/png', '2026-11-26T10:00:00.000Z', 'acme.png');
  put('events/' + EV + '/logo/l1-logo.png', 'image/png', '2026-11-26T10:00:00.000Z', 'logo.png');
  put('events/' + EV + '/brief/d1-brief.png', 'image/png', '2026-11-26T10:00:00.000Z', 'brief.png');
  put('events/' + EV + '/site/index.html', 'text/html', '2026-11-26T10:00:00.000Z');
  /* another event whose id begins with this one's, and one in another portal */
  put('events/' + OTHER + '/media/z1-delhi.jpg', 'image/jpeg', '2026-11-30T10:00:00.000Z', 'delhi.jpg');
  put('events/' + ELSE + '/media/z2-awards.jpg', 'image/jpeg', '2026-11-30T10:00:00.000Z', 'awards.jpg');
  FB.docs['events/' + EV + '/gallery/r1'] = { imageUrl: HOST + 'events/' + EV + '/gallery/g1-hall.jpg', caption: 'The main hall at the opening keynote', order: 0, createdAt: '2026-11-10T10:00:05.000Z' };
  FB.docs['events/' + EV + '/gallery/r2'] = { imageUrl: 'https://cdn.example.org/photos/crowd.jpg', caption: '', order: 1, createdAt: '2026-11-18T10:00:00.000Z' };
  FB.docs['events/' + EV + '/gallery/r3'] = { imageUrl: HOST + 'events/' + ELSE + '/media/z2-awards.jpg', caption: 'Another event’s', createdAt: '2026-11-29T10:00:00.000Z' };
  FB.docs['events/' + EV + '/gallery/r4'] = { imageUrl: 'data:image/png;base64,AAAA', caption: 'Image text' };
  FB.docs['events/' + EV + '/gallery/r5'] = { imageUrl: 'javascript:alert(1)', caption: 'Not an address' };

  var r = await call('GET', '/api/event/pictures?eventId=' + EV);
  var list = (r.body && r.body.pictures) || [], urls = list.map(function (p) { return p.url; });
  function at(tail) { return urls.indexOf(HOST + 'events/' + EV + '/' + tail); }
  check('P.1 the list answers 200 with the event\'s pictures', r.status === 200 && Array.isArray(r.body.pictures) && list.length === 7, { status: r.status, urls: urls });
  check('P.1 newest first', JSON.stringify(urls) === JSON.stringify([
    'https://cdn.example.org/photos/crowd.jpg', HOST + 'events/' + EV + '/banner/b1-banner.jpg', HOST + 'events/' + EV + '/gallery/g2-stage.webp',
    HOST + 'events/' + EV + '/gallery/g1-hall.jpg', HOST + 'events/' + EV + '/media/a4-image.png', HOST + 'events/' + EV + '/media/a1-team-photo.jpg',
    HOST + 'events/' + EV + '/generated/hero-1.png']), urls);
  check('P.1 only pictures: no video, no document, no upload still unchecked', at('media/a2-film.mp4') === -1 && at('media/a5-notes.pdf') === -1 && at('media/a3-pending.png') === -1);
  check('P.1 the WebP copies kept beside a picture are not listed as pictures', !urls.some(function (u) { return /\.rv-[0-9a-f]{8}\./.test(u); }));
  check('P.1 speakers\' photos, sponsors\' logos, the logo, the brief and the saved site are not listed', !urls.some(function (u) { return /\/(speakers|partners|logo|brief|site)\//.test(u); }));
  check('P.1 of ETB2B AI\'s own pictures only the banner the design was made with', at('generated/hero-1.png') !== -1 && at('generated/other-art.png') === -1);
  check('P.1 only this event\'s files: not those of an event whose address begins the same, nor another event\'s named by a gallery record',
    !urls.some(function (u) { return u.indexOf('/events/' + OTHER + '/') !== -1 || u.indexOf('/events/' + ELSE + '/') !== -1; }) &&
    FB.bucket.asked.every(function (pre) { return /^events\/summit-2027\/(media|gallery|banner)\/$/.test(pre); }), FB.bucket.asked);
  check('P.1 image text and an address that is not http(s) are never listed', !urls.some(function (u) { return /^(data|javascript):/i.test(u); }));
  check('P.1 each picture once, though a file, a gallery record and the event\'s banner all name it', urls.filter(function (u, i) { return urls.indexOf(u) !== i; }).length === 0);
  var hall = list[at('gallery/g1-hall.jpg')], team = list[at('media/a1-team-photo.jpg')], img = list[at('media/a4-image.png')], ban = list[at('banner/b1-banner.jpg')], hero = list[at('generated/hero-1.png')];
  check('P.1 a gallery picture is named by its caption, which is also its description', hall && hall.name === 'The main hall at the opening keynote' && hall.alt === hall.name && hall.from === 'Gallery', hall);
  check('P.1 an upload is named by its file ("Team-photo_2026.JPG" reads "Team photo 2026")', team && team.name === 'Team photo 2026' && team.alt === 'Team photo 2026' && team.from === 'Uploaded', team);
  check('P.1 a file name that says nothing ("IMG_2041.png") is named for what it is, with no description to carry', img && img.name === 'Uploaded picture' && img.alt === '', img);
  check('P.1 the event\'s banner pictures say so', ban && ban.from === 'Banner' && ban.name === 'Main banner' && hero && hero.from === 'Banner' && hero.name === 'Banner picture' && hero.alt === '', [ban, hero]);
  check('P.1 a small copy stands in as the thumbnail when the picture has one (640 px), else the picture itself',
    team && team.thumb === HOST + 'events/' + EV + '/media/a1-team-photo.jpg.rv-00112233.2000x1000.w640.webp' && hall.thumb === hall.url, [team && team.thumb, hall && hall.thumb]);
  check('P.1 every picture has an address, a thumbnail, a name and where it is from', list.every(function (p) { return /^https:\/\//.test(p.url) && /^https:\/\//.test(p.thumb) && p.name && p.from && typeof p.alt === 'string'; }));

  /* the cap */
  for (var i = 0; i < 75; i++) put('events/' + EV + '/media/m' + String(i).padStart(3, '0') + '-shot.jpg', 'image/jpeg', new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), 'shot ' + i + '.jpg');
  r = await call('GET', '/api/event/pictures?eventId=' + EV);
  list = r.body.pictures;
  check('P.1 at most 60, the newest ones', list.length === 60 && EP.MAX === 60 && list[0].url === HOST + 'events/' + EV + '/media/m074-shot.jpg' && list[59].url === HOST + 'events/' + EV + '/media/m015-shot.jpg',
    [list.length, list[0] && list[0].url, list[59] && list[59].url]);
  var times = list.map(function (p) { return Date.parse(p.addedAt); });
  check('P.1 in order of when they were added', times.every(function (t, k) { return k === 0 || times[k - 1] >= t; }));

  /* who may ask */
  r = await call('GET', '/api/event/pictures?eventId=' + EV, null);
  check('P.1 signed out: refused (401), nothing listed', r.status === 401 && !(r.body && r.body.pictures), r);
  r = await call('GET', '/api/event/pictures?eventId=' + EV, 'ravi');
  check('P.1 an event in a portal that is not the caller\'s: refused (403), nothing listed', r.status === 403 && r.body.code === 'not-your-portal' && !r.body.pictures, r);
  r = await call('GET', '/api/event/pictures?eventId=' + ELSE, 'ravi');
  check('P.1 …and their own portal\'s event is listed, with only its own file', r.status === 200 && r.body.pictures.length === 1 && r.body.pictures[0].url === HOST + 'events/' + ELSE + '/media/z2-awards.jpg', r);
  r = await call('GET', '/api/event/pictures?eventId=' + EV, 'vik');
  check('P.1 a Viewer may look (it is read-only)', r.status === 200 && r.body.pictures.length === 60, r.status);
  r = await call('GET', '/api/event/pictures?eventId=' + GONE);
  check('P.1 a deleted event: 404', r.status === 404 && r.body.code === 'event-deleted', r);
  r = await call('GET', '/api/event/pictures?eventId=');
  var bad = await call('GET', '/api/event/pictures?eventId=../etc'), imp = await call('GET', '/api/event/pictures?eventId=import-abc');
  check('P.1 no event, an address that is not one, an import\'s record: 400', r.status === 400 && bad.status === 400 && imp.status === 400, [r.status, bad.status, imp.status]);
  r = await call('GET', '/api/event/pictures?eventId=brand-new-event');
  check('P.1 an event with no pictures answers an empty list', r.status === 200 && r.body.pictures.length === 0, r);
  r = await call('POST', '/api/event/pictures?eventId=' + EV);
  check('P.1 it is read-only: no other method is routed, and nothing was written, deleted or made public', r.status === 404 || r.status === 405, r.status);
  check('P.1 …nothing written anywhere by any of these requests', writes === 0, writes);

  /* the pure list */
  var AC = require('./access-control');
  check('P.1 the route asks no more than Viewer, belongs to Events, and to no one section (as the picture upload)',
    AC.needFor('GET', '/api/event/pictures') === 'viewer' && AC.productFor('GET', '/api/event/pictures') === 'events' && AC.sectionsFor('GET', '/api/event/pictures') === null &&
    AC.sectionsFor('POST', '/api/event/upload') === null);
  var only = EP.listOf('a', 'test-bucket', [
    { name: 'events/a/media/x.png', metadata: { contentType: 'image/png', timeCreated: '2026-01-01T00:00:00Z' } },
    { name: 'events/ab/media/y.png', metadata: { contentType: 'image/png', timeCreated: '2026-01-02T00:00:00Z' } },
    { name: 'events/a/media/deep/z.png', metadata: { contentType: 'image/png', timeCreated: '2026-01-03T00:00:00Z' } },
    { name: 'events/a/media/', metadata: { contentType: 'image/png' } },
    { name: 'events/a/media/t.txt', metadata: { contentType: 'text/plain' } },
    { name: 'events/a/media/s.svg', metadata: { contentType: 'image/svg+xml; charset=utf-8', timeCreated: '2026-01-04T00:00:00Z' } },
    { name: 'events/a/media/n.png', metadata: {} }
  ], [], null, {});
  check('P.1 listOf: a file is taken by its place (this event, one of the three folders, not deeper) and by what Storage says it is',
    JSON.stringify(only.map(function (p) { return p.url.split('/').pop(); })) === '["s.svg","x.png"]', only);
  check('P.1 a name from a file: its words, never a camera\'s number or "image"', EP.nameFromFile('opening-keynote_hall.jpeg') === 'Opening keynote hall' && EP.nameFromFile('IMG_2041.jpg') === '' &&
    EP.nameFromFile('image.png') === '' && EP.nameFromFile('Screenshot 2026-11-01.png') === '' && EP.nameFromFile('1699.png') === '' && EP.nameFromFile('') === '' && EP.nameFromFile('C:\\photos\\Gala night.png') === 'Gala night');
}

/* ---------- the browser file ---------- */
var SRC = read('editor-picture-tools.js');
var win = {};
vm.runInNewContext(SRC, { window: win });
var PT = win.RevampPictureTools;

function mathsChecks() {
  var o = PT.overflow(2000, 1000, 400, 400);
  check('P.2 a wide picture in a square frame: cut off left and right only (400 px), nothing above or below', o.x === 400 && o.y === 0, o);
  o = PT.overflow(1000, 2000, 400, 400);
  check('P.2 a tall picture in a square frame: cut off above and below only', o.x === 0 && o.y === 400, o);
  o = PT.overflow(1600, 900, 320, 180);
  check('P.2 a picture the shape of its frame is not cropped: nothing to move', o.x === 0 && o.y === 0, o);
  o = PT.overflow(1601, 900, 320, 180);
  check('P.2 …nor one that differs by a rounding', o.x === 0 && o.y === 0, o);
  check('P.2 a picture not loaded yet, or a frame with no size: nothing to move', JSON.stringify([PT.overflow(0, 0, 300, 200), PT.overflow(800, 600, 0, 200), PT.overflow(NaN, 600, 300, 200)]) === '[{"x":0,"y":0},{"x":0,"y":0},{"x":0,"y":0}]');
  var over = { x: 400, y: 0 }, mid = { x: 50, y: 50 };
  var right = PT.dragPosition(mid, 100, 0, over), left = PT.dragPosition(mid, -100, 0, over);
  check('P.2 dragged right the picture moves right (its left side comes into view: the percent falls), dragged left it moves left', right.x === 25 && left.x === 75 && right.y === 50 && left.y === 50, [right, left]);
  var overY = { x: 0, y: 200 };
  var down = PT.dragPosition(mid, 0, 50, overY), up = PT.dragPosition(mid, 0, -50, overY);
  check('P.2 dragged down it moves down, dragged up it moves up', down.y === 25 && up.y === 75 && down.x === 50 && up.x === 50, [down, up]);
  check('P.2 the picture follows the pointer exactly: dragged the whole of what is cut off, it goes from one edge to the other', PT.dragPosition({ x: 100, y: 50 }, 400, 0, over).x === 0 && PT.dragPosition({ x: 0, y: 50 }, -400, 0, over).x === 100);
  var far = [PT.dragPosition(mid, 5000, 5000, { x: 400, y: 300 }), PT.dragPosition(mid, -5000, -5000, { x: 400, y: 300 })];
  check('P.2 never past the frame\'s edge: 0 to 100 on both axes', far[0].x === 0 && far[0].y === 0 && far[1].x === 100 && far[1].y === 100, far);
  var still = PT.dragPosition({ x: 30, y: 70 }, 250, -250, { x: 0, y: 0 });
  check('P.2 an axis with nothing cut off does not move, however far the drag', still.x === 30 && still.y === 70 && PT.dragPosition(mid, 0, 300, over).y === 50, still);
  check('P.2 a move is kept to a tenth of a percent', PT.dragPosition(mid, 33, 0, over).x === 41.8 && PT.positionCss({ x: 41.75, y: 50 }) === '41.8% 50%');
  check('P.2 what is written is percent on both axes, inside 0–100', PT.positionCss({ x: -5, y: 140 }) === '0% 100%' && PT.positionCss({ x: 32.5, y: 71 }) === '32.5% 71%');
  var P = PT.parsePosition;
  check('P.2 where a picture is now is read from its style: percent, words, one value or two', JSON.stringify([P('50% 50%'), P('0% 100%'), P('left center'), P('right'), P('top'), P('center bottom'), P('top left'), P('30% bottom'), P('12.5% 80%')]) ===
    JSON.stringify([{ x: 50, y: 50 }, { x: 0, y: 100 }, { x: 0, y: 50 }, { x: 100, y: 50 }, { x: 50, y: 0 }, { x: 50, y: 100 }, { x: 0, y: 0 }, { x: 30, y: 100 }, { x: 12.5, y: 80 }]));
  check('P.2 …and a style that says nothing readable is the middle', JSON.stringify([P(''), P(null), P('10px 20px'), P('calc(50% + 4px) 3em')]) === JSON.stringify([{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }]));
  var both = { x: 300, y: 300 };
  check('P.2 an arrow key moves the picture its own way by 1%', PT.nudgePosition(mid, 'ArrowRight', false, both).x === 49 && PT.nudgePosition(mid, 'ArrowLeft', false, both).x === 51 &&
    PT.nudgePosition(mid, 'ArrowDown', false, both).y === 49 && PT.nudgePosition(mid, 'ArrowUp', false, both).y === 51);
  check('P.2 …by 10% with Shift, never past 0 or 100, and not on an axis with nothing cut off', PT.nudgePosition(mid, 'ArrowLeft', true, both).x === 60 && PT.nudgePosition({ x: 99.5, y: 0 }, 'ArrowLeft', false, both).x === 100 &&
    PT.nudgePosition({ x: 99.5, y: 0 }, 'ArrowDown', false, both).y === 0 && PT.nudgePosition(mid, 'ArrowUp', false, over).y === 50 && PT.nudgePosition(mid, 'ArrowRight', false, overY).x === 50);
}

/* ---------- a stand-in page: just what the tool and the dialog's strip touch ---------- */
function listeners() {
  var map = {};
  return { map: map,
    addEventListener: function (type, fn) { (map[type] = map[type] || []).push(fn); },
    removeEventListener: function (type, fn) { map[type] = (map[type] || []).filter(function (f) { return f !== fn; }); },
    fire: function (type, ev) { ev = ev || {}; ev.preventDefault = ev.preventDefault || function () {}; ev.stopPropagation = ev.stopPropagation || function () { ev.stopped = true; }; (map[type] || []).slice().forEach(function (f) { f(ev); }); return ev; },
    count: function () { return Object.keys(map).reduce(function (n, k) { return n + map[k].length; }, 0); } };
}
function el(tag, doc) {
  var L = listeners(), attrs = {}, node = { tagName: String(tag).toUpperCase(), ownerDocument: doc, children: [], style: {}, hidden: false, isConnected: true, parent: null, textContent: '',
    classList: { list: [], add: function (c) { if (this.list.indexOf(c) === -1) this.list.push(c); }, remove: function (c) { this.list = this.list.filter(function (x) { return x !== c; }); }, contains: function (c) { return this.list.indexOf(c) !== -1; } },
    setAttribute: function (k, v) { attrs[k] = String(v); if (k === 'class') node.className = String(v); }, getAttribute: function (k) { return attrs.hasOwnProperty(k) ? attrs[k] : null; }, removeAttribute: function (k) { delete attrs[k]; },
    appendChild: function (c) { c.parent = node; node.children.push(c); return c; },
    remove: function () { if (node.parent) node.parent.children = node.parent.children.filter(function (c) { return c !== node; }); node.parent = null; },
    querySelector: function (sel) { var cls = sel.replace(/^\./, ''); function find(n) { for (var i = 0; i < n.children.length; i++) { var c = n.children[i]; if (c.className === cls) return c; var d = find(c); if (d) return d; } return null; } return find(node); },
    addEventListener: L.addEventListener, removeEventListener: L.removeEventListener, fire: L.fire, listenerCount: L.count };
  Object.defineProperty(node, 'innerHTML', { set: function (v) { node.children = []; node._html = v; }, get: function () { return node._html || ''; } });
  return node;
}
function page(opts) {
  var docL = listeners(), canvasL = listeners(), winL = listeners();
  var doc = { createElement: function (t) { return el(t, doc); }, addEventListener: docL.addEventListener, removeEventListener: docL.removeEventListener, fire: docL.fire, listenerCount: docL.count,
    documentElement: { clientHeight: 800 } };
  doc.body = el('body', doc);
  var img = el('img', doc);
  img.naturalWidth = opts.natW; img.naturalHeight = opts.natH; img.clientWidth = opts.boxW; img.clientHeight = opts.boxH;
  if (opts.style != null) img.setAttribute('style', opts.style);
  img.getBoundingClientRect = function () { return { left: 100, top: 100, right: 100 + opts.boxW, bottom: 100 + opts.boxH, width: opts.boxW, height: opts.boxH }; };
  var scale = opts.scale || 1;
  var canvasWin = { getComputedStyle: function () { return { objectFit: opts.fit || 'cover', objectPosition: img.style.objectPosition || opts.position || '50% 50%', paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' }; } };
  var canvas = { win: canvasWin, doc: { addEventListener: canvasL.addEventListener, removeEventListener: canvasL.removeEventListener, fire: canvasL.fire },
    screenRect: function () { return { left: 200, top: 150, right: 200 + opts.boxW * scale, bottom: 150 + opts.boxH * scale, width: opts.boxW * scale, height: opts.boxH * scale }; } };
  var root = { document: doc, innerHeight: 800, addEventListener: winL.addEventListener, removeEventListener: winL.removeEventListener, fire: winL.fire };
  vm.runInNewContext(SRC, { window: root });
  return { tools: root.RevampPictureTools, doc: doc, img: img, canvas: canvas, canvasDoc: canvasL, root: root, shield: function () { return doc.body.children[0] || null; } };
}

function toolChecks() {
  /* a 2000x1000 picture in a 400x400 frame: 400 px cut off left and right */
  var p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400, style: 'object-fit:cover' }), done = [], t = p.tools;
  check('P.3 a picture its frame crops can be moved; one fitted whole, one the frame\'s own shape, one not loaded and a thing that is not a picture cannot',
    t.canMove(p.img, p.canvas.win) === true &&
    (function () { var q = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400, fit: 'contain' }); return q.tools.canMove(q.img, q.canvas.win) === false; })() &&
    (function () { var q = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 200 }); return q.tools.canMove(q.img, q.canvas.win) === false; })() &&
    (function () { var q = page({ natW: 0, natH: 0, boxW: 400, boxH: 400 }); return q.tools.canMove(q.img, q.canvas.win) === false; })() &&
    (function () { var q = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400 }); q.img.tagName = 'DIV'; return q.tools.canMove(q.img, q.canvas.win) === false; })());
  var q0 = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 200 });
  check('P.3 the tool does not start on a picture with nothing to move', q0.tools.startMove({ img: q0.img, canvas: q0.canvas }) === false && !q0.shield() && !q0.tools.moving());

  check('P.3 it starts: the page waits under a shield, with a line saying how to end', t.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } }) === true && t.moving() && !!p.shield() &&
    /Drag the picture/.test(p.shield().children[1].textContent) && /Enter/.test(p.shield().children[1].textContent) && /Esc/.test(p.shield().children[1].textContent));
  check('P.3 a second one cannot start meanwhile', t.startMove({ img: p.img, canvas: p.canvas }) === false);
  var sh = p.shield();
  sh.fire('mousedown', { button: 0, clientX: 400, clientY: 350 });
  check('P.3 the grid shows while dragging', sh.classList.contains('is-dragging'));
  p.doc.fire('mousemove', { clientX: 500, clientY: 390 });
  check('P.3 dragging right by 100 px of 400 cut off: object-position 25% 50% on the picture\'s own style, in percent', p.img.style.objectPosition === '25% 50%', p.img.style.objectPosition);
  p.doc.fire('mouseup', {});
  check('P.3 letting go ends the drag, not the tool: the grid goes, and it can be dragged again', !sh.classList.contains('is-dragging') && t.moving() && done.length === 0);
  p.doc.fire('mousemove', { clientX: 900, clientY: 390 });
  check('P.3 the pointer moving with no button held moves nothing', p.img.style.objectPosition === '25% 50%');
  var k = p.doc.fire('keydown', { key: 'ArrowLeft' });
  check('P.3 an arrow key nudges by 1% and is not passed on to the editor', p.img.style.objectPosition === '26% 50%' && k.stopped === true, p.img.style.objectPosition);
  p.canvasDoc.fire('keydown', { key: 'ArrowRight', shiftKey: true });
  check('P.3 …also typed with the page in focus; Shift nudges by 10%', p.img.style.objectPosition === '16% 50%', p.img.style.objectPosition);
  p.doc.fire('keydown', { key: 'ArrowUp' });
  check('P.3 …and does nothing on the axis with nothing cut off', p.img.style.objectPosition === '16% 50%');
  p.doc.fire('keydown', { key: 'Enter' });
  check('P.3 Enter ends it and keeps the move: said once, as changed (the editor records ONE undo step)', JSON.stringify(done) === '[true]' && !t.moving() && !p.shield() && p.img.style.objectPosition === '16% 50%', done);
  check('P.3 nothing is left listening', p.doc.listenerCount() === 0 && p.canvasDoc.count() === 0);

  /* Escape */
  p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400, style: 'object-fit:cover;object-position:left center', position: 'left center' }); done = [];
  p.tools.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } });
  p.shield().fire('mousedown', { button: 0, clientX: 400, clientY: 350 });
  p.doc.fire('mousemove', { clientX: 300, clientY: 350 });
  var moved = p.img.style.objectPosition;
  p.doc.fire('keydown', { key: 'Escape' });
  check('P.3 a picture already set to one side starts from there (left: 0%), and Escape puts its style back exactly as it was, with no undo step',
    moved === '25% 50%' && p.img.getAttribute('style') === 'object-fit:cover;object-position:left center' && JSON.stringify(done) === '[false]' && !p.shield(), [moved, p.img.getAttribute('style'), done]);

  /* Undo while moving, a click outside, no change */
  p = page({ natW: 1000, natH: 2000, boxW: 400, boxH: 400 }); done = [];
  p.tools.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } });
  p.shield().fire('mousedown', { button: 0, clientX: 300, clientY: 300 });
  p.doc.fire('mousemove', { clientX: 300, clientY: 400 });
  var tall = p.img.style.objectPosition;
  var z = p.doc.fire('keydown', { key: 'z', metaKey: true });
  check('P.3 a tall picture moves up and down (down by 100 of 400: 50% 25%); Undo while moving puts it back and is not passed on', tall === '50% 25%' && p.img.getAttribute('style') === null && JSON.stringify(done) === '[false]' && z.stopped === true, [tall, done]);

  p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400 }); done = [];
  p.tools.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } });
  p.shield().fire('mousedown', { button: 0, clientX: 300, clientY: 300 });
  p.doc.fire('mousemove', { clientX: 260, clientY: 300 });
  p.doc.fire('mouseup', {});
  p.shield().fire('mousedown', { button: 0, clientX: 20, clientY: 20 });
  check('P.3 a click outside the picture ends it and keeps the move', JSON.stringify(done) === '[true]' && p.img.style.objectPosition === '60% 50%' && !p.shield(), [done, p.img.style.objectPosition]);

  p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400, style: 'width:100%' }); done = [];
  p.tools.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } });
  p.doc.fire('keydown', { key: 'Enter' });
  check('P.3 ended with nothing moved: no change, no undo step, the style untouched', JSON.stringify(done) === '[false]' && p.img.getAttribute('style') === 'width:100%');

  /* the canvas shown smaller than life */
  p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400, scale: 0.5 }); done = [];
  p.tools.startMove({ img: p.img, canvas: p.canvas, onDone: function (c) { done.push(c); } });
  p.shield().fire('mousedown', { button: 0, clientX: 250, clientY: 200 });
  p.doc.fire('mousemove', { clientX: 300, clientY: 200 });
  check('P.3 on a canvas shown at half size the picture still follows the pointer (50 px on screen is 100 px of the page)', p.img.style.objectPosition === '25% 50%', p.img.style.objectPosition);
  p.doc.fire('keydown', { key: 'Enter' });

  /* ETB2B AI */
  p = page({ natW: 2000, natH: 1000, boxW: 400, boxH: 400 }); done = [];
  var said = 0;
  check('P.3 it does not start while ETB2B AI is changing the page (and says so)', p.tools.startMove({ img: p.img, canvas: p.canvas, busy: function () { return true; }, onBusy: function () { said++; } }) === false && said === 1 && !p.shield());
  var busy = false;
  p.tools.startMove({ img: p.img, canvas: p.canvas, busy: function () { return busy; }, onBusy: function () { said++; }, onDone: function (c) { done.push(c); } });
  p.doc.fire('keydown', { key: 'ArrowLeft' });
  busy = true;
  p.doc.fire('keydown', { key: 'Enter' });
  check('P.3 a move ended after ETB2B AI began changing the page is put back, never mixed into its step', JSON.stringify(done) === '[false]' && p.img.getAttribute('style') === null && said === 2, [done, said]);
}

function keepChecks() {
  var S = require('./sanitize');
  check('P.4 the sanitizer keeps object-position in a style attribute, beside object-fit', S.sanitizeStyleAttribute('object-fit:cover;object-position:32.5% 71%') === 'object-fit:cover;object-position:32.5% 71%');
  var html = '<section data-rv-section="about"><img class="card-pic" data-editable="image" src="https://storage.googleapis.com/test-bucket/events/a/media/x.jpg" alt="The hall" style="object-fit: cover; object-position: 16% 50%"></section>';
  var out = S.sanitizeHtml(html);
  check('P.4 …on a picture of a saved site (sanitizeHtml), nothing removed', /style="object-fit:\s*cover;\s*object-position:\s*16% 50%"/.test(out.html) && out.removed.length === 0, out);
  var sec = S.sanitizeSection(html, '.card-pic{width:100%;aspect-ratio:1/1;object-fit:cover;object-position:top}', {});
  check('P.4 …in one section\'s markup and in its CSS (sanitizeSection)', /object-position:\s*16% 50%/.test(sec.html) && /object-position:\s*top/.test(sec.css), sec);
  /* publishing: the pictures' rewrite gives the <img> its WebP copy and leaves its style alone */
  var index = pictures.indexFromListing('test-bucket', [
    { name: 'events/a/media/x.jpg', md5Hash: Buffer.from('0011223344556677', 'hex').toString('base64') },
    { name: 'events/a/media/x.jpg.rv-00112233.2000x1000.w640.webp' }, { name: 'events/a/media/x.jpg.rv-00112233.2000x1000.w1280.webp' }, { name: 'events/a/media/x.jpg.rv-00112233.2000x1000.w1920.webp' }]);
  var served = pictures.rewriteHtml(html, index);
  check('P.4 publishing gives the picture its smaller copies and keeps where it was moved to', /srcset=/.test(served) && /object-position:\s*16% 50%/.test(served), served);
  check('P.4 …and doing it twice changes nothing', pictures.rewriteHtml(served, index) === served);
}

function dialogChecks() {
  var holderHtml = PT.stripHtml();
  check('P.5 the dialog\'s part: titled "This event’s pictures", hidden until it has pictures, a list named by its title, then "Or use another picture"',
    /id="rv-pic-mine"[^>]* hidden>/.test(holderHtml) && />This event’s pictures</.test(holderHtml) && /role="list" aria-labelledby="rv-pic-mine-title"/.test(holderHtml) && />Or use another picture</.test(holderHtml) &&
    holderHtml.indexOf('This event’s pictures') < holderHtml.indexOf('rv-pic-grid') && holderHtml.indexOf('rv-pic-grid') < holderHtml.indexOf('Or use another picture'), holderHtml);
  var doc = { createElement: function (t) { return el(t, doc); } };
  var holder = el('div', doc), grid = el('div', doc);
  grid.className = 'rv-pic-grid'; holder.appendChild(grid); holder.hidden = true;
  var picked = [];
  var list = [
    { url: 'https://x.example/a.jpg', thumb: 'https://x.example/a.w640.webp', name: 'The main hall', alt: 'The main hall', from: 'Gallery' },
    { url: 'https://x.example/b.jpg', thumb: '', name: 'Banner picture', alt: '', from: 'Banner' },
    { url: '', name: 'No address' }, null
  ];
  var n = PT.fill(holder, list, function (p) { picked.push(p.url); });
  var tiles = grid.children;
  check('P.5 one tile per picture that has an address, and the part shows', n === 2 && tiles.length === 2 && holder.hidden === false, n);
  check('P.5 a tile is a button the keyboard reaches, named for its picture', tiles[0].tagName === 'BUTTON' && tiles[0].type === 'button' && tiles[0].getAttribute('aria-label') === 'Use this picture: The main hall' &&
    tiles[0].title === 'The main hall (Gallery)' && tiles[1].title === 'Banner picture', [tiles[0].title, tiles[1].title]);
  var im = tiles[0].children[0], im2 = tiles[1].children[0];
  check('P.5 its small copy is loaded lazily, with the picture\'s name as its description; no small copy: the picture itself',
    im.getAttribute('loading') === 'lazy' && im.getAttribute('decoding') === 'async' && im.getAttribute('src') === 'https://x.example/a.w640.webp' && im.getAttribute('alt') === 'The main hall' &&
    im2.getAttribute('src') === 'https://x.example/b.jpg');
  tiles[0].fire('click', {});
  check('P.5 one click on a tile uses that picture', JSON.stringify(picked) === '["https://x.example/a.jpg"]', picked);
  im.fire('error', {});
  check('P.5 a small copy that cannot be loaded gives way to the picture itself', im.getAttribute('src') === 'https://x.example/a.jpg' && grid.children.length === 2);
  im.fire('error', {});
  check('P.5 …and a picture that cannot be loaded at all is not offered', grid.children.length === 1 && holder.hidden === false);
  im2.fire('error', {});
  check('P.5 …with none left the part goes, and the dialog is as it always was', grid.children.length === 0 && holder.hidden === true);
  check('P.5 no pictures: nothing shows', PT.fill(holder, [], function () {}) === 0 && holder.hidden === true);
}

async function loadChecks() {
  var asked = [];
  function fetcher(answer) { return function (url) { asked.push(url); return typeof answer === 'function' ? answer() : Promise.resolve(answer); }; }
  var ok = { ok: true, json: function () { return Promise.resolve({ pictures: [{ url: 'https://x.example/a.jpg', name: 'A' }, { url: 'javascript:alert(1)' }, { url: '/relative.png' }, null] }); } };
  var list = await PT.load('ev-1', fetcher(ok));
  check('P.5 the list is asked of the server for this event, and only http(s) addresses are taken', asked[0] === '/api/event/pictures?eventId=ev-1' && list.length === 1 && list[0].url === 'https://x.example/a.jpg', [asked, list]);
  await PT.load('ev-1', fetcher(ok));
  check('P.5 it is not asked again within a minute (selecting a picture asks ahead, so the dialog opens with them there)', asked.length === 1);
  PT.forget('ev-1');
  await PT.load('ev-1', fetcher(ok));
  check('P.5 …but is after an upload (the new picture is one of the event\'s)', asked.length === 2);
  var refused = await PT.load('ev-2', fetcher({ ok: false, status: 403 })), broke = await PT.load('ev-3', fetcher(function () { return Promise.reject(new Error('offline')); }));
  var threw = await PT.load('ev-4', function () { throw new Error('signed out'); });
  check('P.5 a list that cannot be read is an empty one, never an error: the dialog stays as it was', refused.length === 0 && broke.length === 0 && threw.length === 0);
  var n0 = asked.length;
  await PT.load('ev-2', fetcher(ok));
  check('P.5 …and is asked again next time', asked.length === n0 + 1);
  check('P.5 no event, or no way to ask: nothing is asked', (await PT.load('', fetcher(ok))).length === 0 && (await PT.load('ev-9', null)).length === 0 && asked.length === n0 + 1);
}

function wiringChecks() {
  var UI = read('editor-template-ui.js'), PAGE = read('custom_editor.html'), API = read('functions/lib/api.js');
  function at(f) { return PAGE.indexOf('src="' + f + '"'); }
  check('P.6 custom_editor.html loads editor-picture-tools.js once, after the canvas and before the editor', PAGE.split('src="editor-picture-tools.js"').length === 2 && at('editor-canvas.js') < at('editor-picture-tools.js') && at('editor-picture-tools.js') < at('editor-template-ui.js'));
  check('P.6 the server sends it', require('./access').isServableFile('editor-picture-tools.js') === true);
  check('P.6 the route is in the router, read-only (GET), in its own module', /'GET \/api\/event\/pictures': inModule\('event-pictures', 'handleList'\)/.test(API) && !/'(POST|PUT|PATCH|DELETE) \/api\/event\/pictures'/.test(API));
  var EPS = read('functions/lib/event-pictures.js');
  check('P.6 the route checks the caller as the picture upload does (requireAdmin) and writes nothing', /requireAdmin\(req, res, function \(fb\)/.test(body('handleList', EPS)) &&
    !/\.(save|set|update|delete|add|makePublic|deleteFiles)\(/.test(EPS.replace(/\/\*[\s\S]*?\*\//g, '')) && !/logActivity/.test(EPS));

  var dlg = body('openPictureDialog', UI);
  check('P.6 the picture dialog: this event\'s pictures are its first thing, upload and the web address after it, as they were',
    dlg.indexOf('pictureTools().stripHtml()') !== -1 && dlg.indexOf('pictureTools().stripHtml()') < dlg.indexOf('id="rv-pic-upload"') && dlg.indexOf('id="rv-pic-upload"') < dlg.indexOf('id="rv-pic-url"') &&
    />Upload from your computer<\/button>/.test(dlg) && /PNG, JPG, WebP, GIF or SVG, up to 8 MB — or paste the web address of a picture/.test(dlg) && /label: 'Use this picture', kind: 'primary'/.test(dlg));
  check('P.6 …one click on one of them uses it: no second button, no confirmation; the way it goes on the page is the same as an upload\'s (done)',
    /pictureTools\(\)\.fill\(mine, [\s\S]{0,120}function \(p\) \{\s*if \(busy\) return;\s*problem\.hidden = true;\s*done\(p\.url, p\);\s*\}\)/.test(dlg) && /apply\(url, picked \|\| null\)/.test(dlg));
  check('P.6 …a picture just uploaded is one of the event\'s from then on', /pictureTools\(\)\.forget\(eventId\)/.test(dlg));
  check('P.6 …and while ETB2B AI applies a change a picture still waits in the dialog (UX-090)', /if \(aiWorking\) \{\s*urlBox\.value = url;/.test(dlg) && dlg.indexOf('if (aiWorking)') < dlg.indexOf('apply(url'));
  check('P.6 the description of one of the event\'s pictures goes with it only where the picture on the page has none', /\(img\.getAttribute\('alt'\) \|\| ''\)\.trim\(\)\) return;/.test(body('altFromPicked', UI)) &&
    /altFromPicked\(picEl, picked\)/.test(body('replacePicture', UI)) && /alt: picked && picked\.alt/.test(UI));

  var tb = body('buildToolbar', UI);
  check('P.6 a picture\'s toolbar: "Move the picture in its frame" under More, only for a picture its frame crops', /if \(canMoveInFrame\(el\)\) more\.push\('<button data-action="move-in-frame" title="Move picture in its frame[^"]*">Move the picture in its frame<\/button>'\);/.test(tb) &&
    tb.indexOf('data-action="replace-image"') < tb.indexOf('data-action="move-in-frame"') && tb.indexOf('data-action="move-in-frame"') < tb.indexOf('data-action="alt-text"'));
  check('P.6 …Replace image first, the link beside it; the alt text (said in plain words) and the alignment under More', /main\.push\('<button data-action="replace-image" title="[^"]+">Replace image</.test(tb) && /if \(link\) main\.push\(link\);/.test(tb) &&
    /more\.push\('<button data-action="alt-text" title="Alt text: [^"]+">Describe the picture \(alt text\)</.test(tb) && /more\.push\(alignGroup\('picture'\)\);/.test(tb));
  /* the toolbar's actions live in runToolbarAction since the keyboard shortcuts (onToolbarClick hands them over) */
  check('P.6 …and it starts the tool', /action === 'move-in-frame'\) \{\s*movePictureInFrame\(selectedEl\);/.test(body('runToolbarAction', UI) || body('onToolbarClick', UI)));
  var can = body('canMoveInFrame', UI);
  check('P.6 not offered for the event\'s records (speaker photos, sponsor logos), a logo, several things selected, or in the AI view',
    /groupSel\.length\) return false;/.test(can) && /recordOf\(img\) \|\| img\.closest\(NOT_MOVED\) \|\| document\.body\.classList\.contains\('ed-mode-ai'\)/.test(can) &&
    /var NOT_MOVED = '\[data-rv-logo-unit\], \[data-rv-logo\], \[data-rv-et-logo\], \[data-rv-etnav\], \[data-rv-et-footer\]';/.test(UI) && /pictureTools\(\)\.canMove\(img, canvas\.win\)/.test(can));
  var mv = body('movePictureInFrame', UI);
  check('P.6 a move is ONE undo step: what was pending is recorded first, the move once when it ends changed, nothing when it did not',
    mv.indexOf('flush();') !== -1 && mv.indexOf('flush();') < mv.indexOf('startMove(') && /onDone: function \(changed\) \{\s*if \(changed\) \{ clearAiGenerated\(img\); commitNow\(\); \}/.test(mv) && (mv.match(/commitNow\(\)/g) || []).length === 1);
  check('P.6 …and it waits while ETB2B AI is changing the page', /if \(aiWorking\) \{ busyToast\(\); return false; \}/.test(mv) && /busy: function \(\) \{ return aiWorking; \}/.test(mv));
  var wire = body('wireCanvasEvents', UI);
  check('P.6 a double-click on the selected picture starts it too', /addEventListener\('dblclick', function \(e\) \{[\s\S]{0,420}if \(img && img === selectedEl\) movePictureInFrame\(img\);/.test(wire));
  check('P.6 a real template\'s banner picture is moved from its section\'s menu', /canMoveInFrame\(bannerImg\(sec\)\)\) more\.push\('<button data-action="banner-move"[^>]*>Move the banner picture in its frame<\/button>'\);/.test(UI) && /action === 'banner-move'\) \{\s*movePictureInFrame\(bannerImg\(sec\)\);/.test(UI));
  check('P.6 the styles: the shield over the page, the grid only while dragging, the tiles', /\.tpl-pf-shield\{[^}]*position:fixed[^}]*z-index:2147483000/.test(PAGE) && /\.tpl-pf-grid\{[^}]*opacity:0/.test(PAGE) &&
    /\.tpl-pf-shield\.is-dragging \.tpl-pf-grid\{ opacity:1; \}/.test(PAGE) && /\.rv-pic-grid\{[^}]*max-height:\d+px; overflow-y:auto/.test(PAGE) && /\.rv-pic-mine\[hidden\]\{ display:none; \}/.test(PAGE));

  /* the tool keeps to the picture's own style, in percent, as the logo's alignment does */
  check('P.6 the move is written as object-position on the picture\'s own style', /img\.style\.objectPosition = positionCss\(pos\);/.test(SRC) && /img\.style\.objectPosition = side === 'center'/.test(UI));
  check('P.6 no zoom, no shapes, nothing deleted from here', !/zoom|aspect-ratio|aspectRatio|ratio menu|method: 'DELETE'/i.test(SRC.replace(/\/\*[\s\S]*?\*\//g, '')));
  var code = (SRC + '\n' + read('functions/lib/event-pictures.js')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
  check('P.6 the words a person reads (everything but the comments): no "Revamp CMS", no "Oneworld", no bare "ET"', !/Revamp CMS|Oneworld|\bET\b/.test(code), (code.match(/.{0,40}(Revamp CMS|Oneworld|\bET\b).{0,40}/) || [])[0]);
  var esbuild = null;
  try { esbuild = require('esbuild'); } catch (e) { /* the checks above still run */ }
  if (esbuild) {
    var es5 = (function () { try { esbuild.transformSync(SRC, { loader: 'js', target: 'es5' }); return true; } catch (e) { return String(e.message).split('\n').slice(0, 3).join(' '); } })();
    check('P.6 editor-picture-tools.js is ES5 by esbuild', es5 === true, es5);
  }
}

(async function () {
  await routeChecks();
  mathsChecks();
  toolChecks();
  keepChecks();
  dialogChecks();
  await loadChecks();
  wiringChecks();
  console.log((failed ? 'FAILED ' : 'ok ') + passed + ' passed, ' + failed + ' failed — editor-picture-tools');
  process.exit(failed ? 1 : 0);
})().catch(function (err) { console.error('editor-picture-tools: the test itself failed — ' + ((err && err.stack) || err)); process.exit(1); });
