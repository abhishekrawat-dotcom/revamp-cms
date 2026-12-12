/* The cookie notice of a published site: shown only when the page needs one, and what it holds back until a
   visitor says yes.

   WHY. A site this product builds sets no cookie of its own: the visit counter keeps counts only (rv-visit.js: no
   cookie, no identifier), the forms keep the visit's campaign words for the visit (sessionStorage), and fonts set
   none. Such a site shows no notice and is not changed here by one byte. A notice is owed only when the page
   carries something of another company's that sets cookies to measure or follow visitors: an analytics or
   advertising tag someone put in a section's own script (Developer zone › JS) or that a page brought with it, a
   or a tracking pixel. Then the notice comes by itself, at publish, with no setting to find:

     "This site uses cookies to measure visits.  [Accept] [No thanks]   Privacy policy"

   and what was found is held back in the page itself, so it cannot load before the visitor chooses Accept
   (templates/_shared/rv-cookies.js lets it go, and remembers the answer for six months):

     <script src="tracker">           -> type="text/plain" data-rv-consent="measure" data-rv-consent-src="…"
     <script> a tag's own code        -> type="text/plain" data-rv-consent="measure"
     a section's own script (data-rv-js) that loads a tag
                                      -> data-rv-js-held data-rv-consent="measure" (et-runtime.js no longer runs it;
                                         the whole script waits, since a tag cannot be cut out of code safely)
     <img> / <iframe> of a tracker    -> src moved to data-rv-consent-src, data-rv-consent="measure"
     <noscript> holding only that     -> taken out (without scripts there is no way to say yes)
   A Google map is shown as it is (no notice for a map alone). Two embeds are made cookie-free, with no notice: a YouTube video plays from youtube-nocookie.com (no cookie
   until the visitor plays it), and a Vimeo video carries dnt=1.

   What cannot be held back: a tag this list does not know (TRACKERS below), and one loaded by code that hides its
   address. Nothing here is a setting: there is no field for an analytics id in the console today; when a tag is on
   the page, however it came, this finds it.

     find(html, kit)          -> { trackers: [{ name, id }], embeds: [{ name }], purposes: ['measure', 'embed'] }
                                 what the page carries, whether or not it has been held back yet
     gate(html, kit, opts)    -> { html, notice: bool, found }   the page with everything held back and, when a
                                 notice is owed, the runtime's tag before </body>. opts: { portal, mode }.
                                 Idempotent; a page with nothing to hold comes back the same string
     advisory(html, kit)      -> the check before Publish's line ({ code: 'cookies', level: 'info', … }) | null
     privacyHref(portal)      -> the portal's own privacy policy (et-footer.js), ETB2B's when the portal is not known
   kit: lib/api.js TOKEN_KIT. No network, no Firebase: see site-cookies.test.js. */
'use strict';

var etFooter = require('./et-footer');

var RUNTIME_V = 1;
var RUNTIME_SRC = '/templates/_shared/rv-cookies.js?v=' + RUNTIME_V;

/* the tags that measure or follow visitors with cookies: where they load from, and what their own code says */
var TRACKERS = [
  { name: 'Google Tag Manager', host: /(?:^|\.)googletagmanager\.com$/, path: /^\/(?:gtm\.js|ns\.html)/, code: /googletagmanager\.com\/gtm\.js|['"]gtm\.start['"]/, id: /\bGTM-[A-Z0-9]{4,}\b/ },
  { name: 'Google Analytics', host: /(?:^|\.)(?:googletagmanager\.com|google-analytics\.com|analytics\.google\.com)$/, code: /googletagmanager\.com\/gtag\/js|google-analytics\.com|\bgtag\s*\(|\bga\s*\(\s*['"]create['"]/, id: /\b(?:G-[A-Z0-9]{6,}|UA-\d{4,}-\d+)\b/ },
  { name: 'Google Ads', host: /(?:^|\.)(?:doubleclick\.net|googleadservices\.com|googlesyndication\.com)$/, code: /doubleclick\.net|googleadservices\.com|googlesyndication\.com/, id: /\bAW-\d{6,}\b/ },
  { name: 'Meta Pixel', host: /(?:^|\.)(?:connect\.facebook\.net|facebook\.com)$/, path: /^\/(?:tr\b|[a-z_A-Z]+\/(?:fbevents|sdk)\.js)/, code: /connect\.facebook\.net|\bfbq\s*\(/ },
  { name: 'LinkedIn Insight', host: /(?:^|\.)(?:snap\.licdn\.com|px\.ads\.linkedin\.com)$/, code: /snap\.licdn\.com|_linkedin_partner_id|px\.ads\.linkedin\.com/ },
  { name: 'Microsoft Clarity', host: /(?:^|\.)clarity\.ms$/, code: /clarity\.ms\/tag|\bclarity\s*\(/ },
  { name: 'Microsoft Ads', host: /(?:^|\.)bat\.bing\.com$/, code: /bat\.bing\.com|\bUET\s*\(/ },
  { name: 'Hotjar', host: /(?:^|\.)hotjar\.com$/, code: /static\.hotjar\.com|\b_hjSettings\b/ },
  { name: 'X pixel', host: /(?:^|\.)(?:ads-twitter\.com|analytics\.twitter\.com)$/, code: /ads-twitter\.com|\btwq\s*\(/ },
  { name: 'Comscore', host: /(?:^|\.)scorecardresearch\.com$/, code: /scorecardresearch\.com|\b_comscore\b/ },
  { name: 'Chartbeat', host: /(?:^|\.)chartbeat\.(?:com|net)$/, code: /chartbeat\.(?:com|net)|\b_sf_async_config\b/ }
];
var EXECUTABLE_TYPE = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i;
/* cheap: a page that names none of these is not looked at any further */
var ANY_MARK = /googletagmanager|google-analytics|analytics\.google|gtag\s*\(|doubleclick|googleadservices|googlesyndication|facebook\.(?:net|com\/tr)|fbq\s*\(|licdn\.com|ads\.linkedin|_linkedin_partner_id|clarity|bat\.bing|UET\s*\(|hotjar|_hjSettings|ads-twitter|analytics\.twitter|twq\s*\(|scorecardresearch|_comscore|chartbeat|_sf_async_config|ga\s*\(\s*['"]create|youtube\.com\/embed|player\.vimeo\.com|google\.com\/maps\/embed|data-rv-consent/i;

function decode(v) { return String(v == null ? '' : v).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'); }
function urlOf(v) {
  var raw = decode(v).trim();
  if (!raw) return null;
  if (raw.slice(0, 2) === '//') raw = 'https:' + raw;
  try { var u = new URL(raw); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; }
}
function trackerOfUrl(v) {
  var u = urlOf(v);
  if (!u) return null;
  var host = u.hostname.toLowerCase();
  for (var i = 0; i < TRACKERS.length; i++) {
    var t = TRACKERS[i];
    if (t.host.test(host) && (!t.path || t.path.test(u.pathname))) return { name: t.name, id: idIn(t, u.href) };
  }
  return null;
}
function trackerOfCode(text) {
  text = String(text || '');
  for (var i = 0; i < TRACKERS.length; i++) {
    if (TRACKERS[i].code.test(text)) return { name: TRACKERS[i].name, id: idIn(TRACKERS[i], text) };
  }
  return null;
}
function idIn(t, text) { var m = t.id ? t.id.exec(String(text)) : null; return m ? m[0] : ''; }
function embedOfUrl(v) {
  var u = urlOf(v);
  if (!u) return null;
  var host = u.hostname.toLowerCase();
  if (/^(?:www\.)?youtube\.com$/.test(host) && /^\/embed\//.test(u.pathname)) return { kind: 'youtube', url: u };
  if (host === 'player.vimeo.com' && /^\/video\//.test(u.pathname)) return { kind: 'vimeo', url: u };
  if (/^(?:www\.)?google\.com$/.test(host) && /^\/maps\/embed/.test(u.pathname)) return { kind: 'map', url: u };
  return null;
}

/* One pass over the page. With `write`, what is found is held back as it goes. -> { trackers, embeds, purposes,
   out: the tokens' text when anything was written (else null) } */
function scan(html, kit, write) {
  var found = { trackers: [], embeds: [], purposes: [], sectionScripts: 0, out: null };
  if (!ANY_MARK.test(html)) return found;
  var tokens = kit.tokenizeHtml(html), out = null;
  function text(i) { return out ? out[i] : html.slice(tokens[i].s, tokens[i].e); }
  function put(i, value) { out = out || tokens.map(function (x) { return html.slice(x.s, x.e); }); out[i] = value; }
  function tracker(hit) {
    if (!found.trackers.some(function (t) { return t.name === hit.name && t.id === hit.id; })) found.trackers.push(hit);
    if (found.purposes.indexOf('measure') === -1) found.purposes.push('measure');
  }
  function embed(name) {
    if (!found.embeds.some(function (e) { return e.name === name; })) found.embeds.push({ name: name });
    if (found.purposes.indexOf('embed') === -1) found.purposes.push('embed');
  }
  function holdSrc(i, t, purpose) {
    kit.setAttr(t, 'data-rv-consent', purpose);
    kit.setAttr(t, 'data-rv-consent-src', decode(kit.attrValue(t, 'src')));
    kit.dropAttr(t, 'src');
    put(i, kit.writeTag(t));
  }
  for (var i = 0; i < tokens.length; i++) {
    var t = tokens[i];
    if (t.t !== 'open' || text(i) === '') continue;
    var held = kit.attrValue(t, 'data-rv-consent');

    if (t.name === 'script') {
      var body = tokens[i + 1] && tokens[i + 1].t === 'raw' ? text(i + 1) : '';
      var src = kit.attrValue(t, 'src'), type = String(kit.attrValue(t, 'type') || '').trim();
      if (held != null) {                                            // held back by an earlier run
        tracker(trackerOfUrl(kit.attrValue(t, 'data-rv-consent-src')) || trackerOfCode(body) || { name: 'A visitor-measuring tag', id: '' });
        if (kit.attrOf(t, 'data-rv-js-held')) found.sectionScripts++;
        continue;
      }
      var sectionScript = !!kit.attrOf(t, 'data-rv-js');
      if (!sectionScript && !EXECUTABLE_TYPE.test(type)) continue;   // data (JSON, a template): nothing runs it
      var hit = src ? trackerOfUrl(src) : trackerOfCode(body);
      if (!hit) continue;
      tracker(hit);
      if (sectionScript) found.sectionScripts++;
      if (!write) continue;
      kit.setAttr(t, 'data-rv-consent', 'measure');
      if (sectionScript) { kit.dropAttr(t, 'data-rv-js'); kit.setAttr(t, 'data-rv-js-held', ''); }
      else {
        if (type) kit.setAttr(t, 'data-rv-consent-type', type);
        kit.setAttr(t, 'type', 'text/plain');
        if (src) { kit.setAttr(t, 'data-rv-consent-src', decode(src)); kit.dropAttr(t, 'src'); }
      }
      put(i, kit.writeTag(t));
      continue;
    }

    if (t.name === 'noscript') {
      /* a tag's fallback for a browser without scripts (GTM's frame, a pixel's picture): there, nobody can be asked */
      var end = kit.elementEnd(tokens, i), inside = false;
      if (end === -1 || end === i) continue;
      for (var k = i + 1; k < end; k++) {
        var x = tokens[k];
        if (x.t === 'open' && (x.name === 'img' || x.name === 'iframe') && trackerOfUrl(kit.attrValue(x, 'src'))) { inside = trackerOfUrl(kit.attrValue(x, 'src')); break; }
      }
      if (inside) {
        tracker(inside);
        if (write) { for (k = i; k <= end; k++) put(k, ''); }
        i = end;
      }
      continue;
    }

    if (t.name === 'img' || t.name === 'iframe') {
      if (held != null) {
        if (held === 'embed') embed('Google Maps');
        else tracker(trackerOfUrl(kit.attrValue(t, 'data-rv-consent-src')) || { name: 'A visitor-measuring tag', id: '' });
        continue;
      }
      var address = kit.attrValue(t, 'src');
      if (!address) continue;
      var pixel = trackerOfUrl(address);
      if (pixel) { tracker(pixel); if (write) holdSrc(i, t, 'measure'); continue; }
      if (t.name !== 'iframe') continue;
      var em = embedOfUrl(address);
      if (!em) continue;
      /* a Google map is left as it is, shown at once with no notice (owner rule, 7 Dec 2026: a change never adds a
         step; visitors come to an event site for its venue, and the editor's own Venue map block shows its map
         freely). A map held by an earlier build (data-rv-consent="embed") still has its button: rv-cookies.js */
      if (em.kind === 'map') continue;
      if (!write) continue;
      /* a video: the same player, without cookies */
      if (em.kind === 'youtube') em.url.hostname = 'www.youtube-nocookie.com';
      else if (em.url.searchParams.get('dnt') !== '1') em.url.searchParams.set('dnt', '1');
      else continue;
      kit.setAttr(t, 'src', em.url.href);
      put(i, kit.writeTag(t));
    }
  }
  found.out = out;
  return found;
}

function find(html, kit) {
  var f = scan(String(html || ''), kit, false);
  return { trackers: f.trackers, embeds: f.embeds, purposes: f.purposes, sectionScripts: f.sectionScripts };
}

function privacyHref(portal) {
  var link = '';
  try {
    etFooter.info(String(portal || '')).links.forEach(function (col) {
      col.forEach(function (l) { if (!link && /^privacy/i.test(l[0])) link = l[1]; });
    });
  } catch (e) { link = ''; }
  return link || 'https://b2b.economictimes.indiatimes.com/privacy_policy.php';
}
function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function gate(html, kit, opts) {
  html = String(html || '');
  opts = opts || {};
  var f = scan(html, kit, true);
  var found = { trackers: f.trackers, embeds: f.embeds, purposes: f.purposes };
  var page = f.out ? f.out.join('') : html;
  if (!found.purposes.length) return { html: page, notice: false, found: found };
  /* exactly once, and the same bytes on a second run: an earlier copy goes with the line break written after it */
  page = page.replace(/<script\b[^>]*\bdata-rv-cookies=[^>]*><\/script>\n?/g, '');
  var tag = '<script src="' + RUNTIME_SRC + '" data-rv-cookies="' + found.purposes.join(' ') + '" data-rv-privacy="' + escAttr(privacyHref(opts.portal)) + '" data-rv-runtime></script>\n';
  var at = page.toLowerCase().lastIndexOf('</body');
  page = at === -1 ? page + tag : page.slice(0, at) + tag + page.slice(at);
  return { html: page, notice: true, found: found };
}

/* the check before Publish: one line of what will happen, never something to put right */
function advisory(html, kit) {
  var f = find(html, kit);
  if (!f.purposes.length) return null;
  var lines = f.trackers.map(function (t) { return t.name + (t.id ? ' (' + t.id + ')' : '') + ' is on the page: it loads only after a visitor chooses Accept.'; });
  f.embeds.forEach(function (e) { lines.push('A map from ' + e.name + ' is on the page: it is shown after a visitor chooses Accept, or presses “Show the map”.'); });
  /* a section's own script that loads a tag waits whole (a tag cannot be cut out of code safely): say so, so that
     whoever wrote it knows the rest of that script waits too */
  if (f.sectionScripts) lines.push((f.sectionScripts === 1 ? 'A section\u2019s own script (Developer zone) loads it, so that whole script runs' : f.sectionScripts + ' sections\u2019 own scripts (Developer zone) load them, so those whole scripts run') + ' only after Accept.');
  return {
    code: 'cookies', level: 'info', advisory: true,
    title: 'Visitors will see a cookie notice',
    lines: lines,
    hint: 'Nothing to do. The notice is added by itself, because ' + (f.trackers.length ? 'this page measures visits with cookies' : 'the map sets cookies') +
      ': “Accept”, “No thanks” and a link to the privacy policy, remembered for six months. A visitor who chooses “No thanks” is not measured.',
    fix: []
  };
}

module.exports = { find: find, gate: gate, advisory: advisory, privacyHref: privacyHref, TRACKERS: TRACKERS, RUNTIME_SRC: RUNTIME_SRC };
