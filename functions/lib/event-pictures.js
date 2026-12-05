/* "This event's pictures": the pictures an event already has, for the site editor's picture dialog — so a picture
   is reused in two clicks instead of found on the computer and uploaded again.

     GET /api/event/pictures?eventId=  ->  200 { pictures: [{ url, thumb, name, alt, from, addedAt }] }

   WHAT IS LISTED, newest first, at most 60:
     - what was uploaded to the event before: the files of events/<id>/media/ (the editor's own uploads),
       events/<id>/gallery/ (Content › Gallery) and events/<id>/banner/ (banner pictures);
     - the gallery's records (events/<id>/gallery documents: imageUrl, caption), which name a picture by its caption
       and may hold a picture's web address that is not a file here;
     - the event's banner pictures: its own bannerUrl and the banner its design was made with
       (designPlan.design.heroImageUrl).
   Only pictures: a file is listed when Storage says it is one of the five image types an upload may be
   (lib/api-events.js); a banner video, its unchecked upload, and the WebP copies kept beside every picture
   (lib/pictures.js "variants") are not. A picture is listed once, however many places name it.
   Speakers' photos, sponsors' logos and the logo are not listed: they are Content's, each with its own place.

   thumb: the picture's smallest WebP copy when it has one (640 px), else the picture itself.
   name:  the gallery caption, else the file's own name as it was uploaded ("team-photo.jpg" -> "Team photo"), else
          what it is ("Gallery picture").
   alt:   the caption or the file's name when there is one, else '': the picture's description when it is put on the
          page where none was written.

   READ-ONLY: nothing is written, deleted or logged. Sign-in, role (Viewer and up), products, sections and portals
   are requireAdmin's (lib/http.js), exactly as for POST /api/event/upload: an event in a portal that is not the
   caller's is refused there, by the eventId in the address. A deleted event answers 404. */
'use strict';
const { sendJson, requireAdmin, isEventId } = require('./http');
const pictures = require('./pictures');

var FOLDERS = ['media', 'gallery', 'banner'];
var FROM = { media: 'Uploaded', gallery: 'Gallery', banner: 'Banner' };
var FALLBACK_NAME = { media: 'Uploaded picture', gallery: 'Gallery picture', banner: 'Banner picture' };
var IMAGE_TYPES = { 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1, 'image/gif': 1, 'image/svg+xml': 1 };
var MAX = 60;

function typeOf(v) { return String(v == null ? '' : v).toLowerCase().split(';')[0].trim(); }

/* "team-photo_2026.JPG" -> "Team photo 2026"; '' when the name says nothing ("image.png", "IMG_2041.jpg", digits) */
function nameFromFile(original) {
  var s = String(original == null ? '' : original).split(/[\\/]/).pop().replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[_\-.+]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!s || !/[A-Za-zÀ-￿]{3}/.test(s)) return '';
  if (/^(image|img|picture|photo|pic|untitled|screenshot|download|dsc|pxl|whatsapp image)\b[\s\d]*$/i.test(s)) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function httpAddress(v) {
  var s = typeof v === 'string' ? v.trim() : '';
  return /^https?:\/\/[^\s"'<>]+$/i.test(s) && s.length <= 2000 ? s : '';
}

/* The list, from what was read (no network: tested as it is).
     files    the Storage listing of the event's folders: [{ name, metadata: { contentType, timeCreated, md5Hash,
              metadata: { originalName, rvPending } } }]
     gallery  the gallery's records: [{ imageUrl, caption, createdAt }]
     event    the event's document (or null)
     extra    what Storage said of a banner picture kept outside those folders: { '<object path>': metadata } */
function listOf(eventId, bucket, files, gallery, event, extra) {
  var prefix = 'events/' + eventId + '/', seen = {}, out = [];
  var index = pictures.indexFromListing(bucket, (files || []).map(function (f) { return { name: f.name, md5Hash: (f.metadata || {}).md5Hash }; }));
  function thumbOf(path) {
    var e = index.entries[path];
    return e && e.widths && e.widths.length ? pictures.publicUrl(bucket, pictures.variantName(path, e.hash, e.w, e.h, e.widths[0])) : '';
  }
  function keyOf(url) { return pictures.pathOfUrl(url, bucket) || String(url).split('#')[0]; }
  function add(url, thumb, alt, from, addedAt, folder) {
    var key = keyOf(url);
    if (seen[key]) return seen[key];
    var item = { url: url, thumb: thumb || url, name: alt || FALLBACK_NAME[folder], alt: alt || '', from: from, addedAt: addedAt || '' };
    seen[key] = item; out.push(item);
    return item;
  }
  /* the files: only this event's, only in the three folders, only pictures */
  (files || []).forEach(function (f) {
    var path = String(f.name || '');
    if (path.indexOf(prefix) !== 0) return;
    var rest = path.slice(prefix.length), folder = rest.split('/')[0];
    if (FOLDERS.indexOf(folder) === -1 || rest.split('/').length !== 2 || !rest.split('/')[1]) return;
    if (pictures.isVariant(path)) return;
    var meta = f.metadata || {}, own = meta.metadata || {};
    if (!IMAGE_TYPES[typeOf(meta.contentType)] || own.rvPending === '1') return;
    add(pictures.publicUrl(bucket, path), thumbOf(path), nameFromFile(own.originalName), FROM[folder], String(meta.timeCreated || meta.updated || ''), folder);
  });
  /* the gallery's records: the caption names the picture; an address that is not a file here is listed too */
  (gallery || []).forEach(function (g) {
    var url = httpAddress(g && g.imageUrl);
    if (!url) return;
    var caption = typeof g.caption === 'string' ? g.caption.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    var had = seen[keyOf(url)];
    if (had) { if (caption) { had.name = caption; had.alt = caption; } else if (!had.alt) had.name = FALLBACK_NAME.gallery; had.from = FROM.gallery; return; }
    var path = pictures.pathOfUrl(url, bucket);
    /* a record naming a file of this bucket that the listing did not show as a picture (deleted, another event's) is left out */
    if (path) return;
    add(url, '', caption, FROM.gallery, typeof g.createdAt === 'string' ? g.createdAt : '', 'gallery');
  });
  /* the event's banner pictures */
  var design = event && event.designPlan && event.designPlan.design;
  [event && event.bannerUrl, design && design.heroImageUrl].forEach(function (v) {
    var url = httpAddress(v);
    if (!url) return;
    var had = seen[keyOf(url)];
    if (had) { had.from = FROM.banner; if (!had.alt) had.name = FALLBACK_NAME.banner; return; }
    var path = pictures.pathOfUrl(url, bucket);
    if (path) {
      var meta = extra && extra[path];
      if (path.indexOf(prefix) !== 0 || !meta || !IMAGE_TYPES[typeOf(meta.contentType)]) return;
      add(pictures.publicUrl(bucket, path), '', '', FROM.banner, String(meta.timeCreated || meta.updated || ''), 'banner');
      return;
    }
    add(url, '', '', FROM.banner, typeof event.updatedAt === 'string' ? event.updatedAt : '', 'banner');
  });
  /* newest first; one with no date after the dated ones, in the order found */
  out.forEach(function (p, i) { p._i = i; p._t = Date.parse(p.addedAt) || 0; });
  out.sort(function (a, b) { return (b._t - a._t) || (a._i - b._i); });
  return out.slice(0, MAX).map(function (p) { return { url: p.url, thumb: p.thumb, name: p.name, alt: p.alt, from: p.from, addedAt: p.addedAt }; });
}

/* the event's banner pictures that are files of this event outside the three folders (an AI-made banner is kept in
   generated/): what Storage says of each, so it is listed only when it is still there and is a picture */
function bannerFiles(fb, eventId, event, listed) {
  var design = event && event.designPlan && event.designPlan.design, prefix = 'events/' + eventId + '/', out = {};
  var paths = [event && event.bannerUrl, design && design.heroImageUrl].map(function (v) { return pictures.pathOfUrl(httpAddress(v), fb.bucket.name); })
    .filter(function (p, i, a) { return p && p.indexOf(prefix) === 0 && !listed[p] && a.indexOf(p) === i; });
  return Promise.all(paths.map(function (p) {
    return fb.bucket.file(p).getMetadata().then(function (r) { out[p] = (r && r[0]) || null; }, function () { /* gone: not listed */ });
  })).then(function () { return out; });
}

function handleList(req, res) {
  requireAdmin(req, res, function (fb) {
    try {
      var eventId = String(new URLSearchParams(String(req.url || '').split('?')[1] || '').get('eventId') || '').trim();
      if (!isEventId(eventId) || eventId.indexOf('import-') === 0) return sendJson(res, 400, { error: 'A valid eventId is required.' });
      var ref = fb.db.collection('events').doc(eventId);
      Promise.all([ref.get(), ref.collection('gallery').get()].concat(FOLDERS.map(function (folder) {
        return fb.bucket.getFiles({ prefix: 'events/' + eventId + '/' + folder + '/' }).then(function (r) { return r[0] || []; });
      }))).then(function (r) {
        var event = r[0].exists ? (r[0].data() || {}) : null;
        if (event && event.deletedAt) return sendJson(res, 404, { error: 'This event has been deleted.', code: 'event-deleted' });
        var files = r[2].concat(r[3], r[4]), listed = {};
        files.forEach(function (f) { listed[f.name] = 1; });
        var gallery = r[1].docs.map(function (d) { return d.data() || {}; });
        return bannerFiles(fb, eventId, event, listed).then(function (extra) {
          sendJson(res, 200, { pictures: listOf(eventId, fb.bucket.name, files, gallery, event, extra) });
        });
      }).catch(function (err) {
        console.error('event-pictures: list of ' + eventId + ' failed — ' + ((err && err.stack) || err));
        if (!res.headersSent) sendJson(res, 500, { error: 'This event’s pictures could not be listed. Please try again.' });
      });
    } catch (err) {
      console.error('event-pictures: list failed — ' + ((err && err.stack) || err));
      sendJson(res, 500, { error: 'This event’s pictures could not be listed. Please try again.' });
    }
  });
}

module.exports = { handleList: handleList, listOf: listOf, nameFromFile: nameFromFile, MAX: MAX, FOLDERS: FOLDERS };
