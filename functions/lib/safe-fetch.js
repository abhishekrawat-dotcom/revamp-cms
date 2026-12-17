/* Fetching an address a user typed, without letting it reach anything inside our own network.

     checkPublicUrl(url)        -> Promise<{ ok, reason, code }>       (never rejects)
     safeFetch(url, options)    -> Promise<{ status, headers, body: Buffer, finalUrl }>
       options: { timeoutMs = 15000, maxBytes = 5 MB, maxRedirects = 3, accept, headers, method = 'GET', headersOnly, userAgent }
         accept: content types the answer may have — "text/html", a prefix "image/", or a RegExp
         method: 'GET' or 'HEAD' (a HEAD answer has no body: the site check asks whether a link answers at
                 all, without downloading what it leads to — link-check.js)
         headersOnly: true resolves as soon as the status and headers arrive, with an empty body, and reads none
                 of it (a HEAD always does): the site check needs to know only how an address answers
         userAgent: the User-Agent to send instead of this fetcher's own (ingest-source reads a page as it always has:
                 some sites turn away a client that does not say "Mozilla")
         siteCookies: (url: URL) -> string, the Cookie header for that one address: the cookies a site's OWN pages
                 gave the browser that drew it (lib/api-import.js, from the copier), asked again for every redirect,
                 so an address on another host gets none (siteCookieJar below builds one)
       rejects with an Error whose message can be shown to the user and whose .code is one of
       "bad-url" | "blocked-address" | "too-large" | "timeout" | "bad-type" | "unreachable"
       and, for a caller that words it (link-check.js): .url, the address refused, and .hops, how many redirects
       led there (0: the address asked for); .status on "too-large", the status of the answer that was too large;
       .redirects on "unreachable" when it redirected too many times: 'loop' when it came back to an address it had
       already been to, else 'too-many'

   The rules, applied to the first address and again to every redirect:
     - http or https, on the standard port, with no user name or password in the address;
     - the host name is resolved ONCE, every answer must be a public address (public-address.js), and the
       connection is then made to exactly the address that was checked — the name is not looked up a second
       time, so it cannot be re-pointed between the check and the request. The Host header and the TLS
       server name stay the host name, so virtual hosts and certificates work as usual;
     - redirects are never followed automatically;
     - one timer covers the whole exchange, and the body is counted as it arrives and cut off at maxBytes
       (counted after decompression);
     - nothing of ours is sent along: no cookies, no credentials, a fixed User-Agent. A site's own cookies
       (siteCookies) go only back to the addresses they were made for, as a browser sends them.

     siteCookieJar(list, pageUrl) -> (url: URL) -> string
       list: [{ name, value, domain, path, secure }] as Chrome keeps them (puppeteer page.cookies()). Only the ones
       the page's own address is sent are kept (a cookie of another site, or one with a broken name or value, is
       dropped), at most JAR_MAX of them; each address is then sent the ones a browser would send it: the same host
       (or a host under the cookie's domain when it has a leading dot), a path under the cookie's, https for a
       secure one. */

const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const zlib = require('zlib');
const { isPublicAddress, isInternalHostname } = require('./public-address');

var DEFAULT_TIMEOUT_MS = 15000;
var DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
var DEFAULT_MAX_REDIRECTS = 3;
var USER_AGENT = 'RevampCMS-Fetcher/1.0';

var MESSAGES = {
  'bad-url': 'That is not an address we can open. Use a full http:// or https:// web address.',
  'blocked-address': 'That address points to a private or internal network, so it cannot be opened from here.',
  'too-large': 'That page is too large to read.',
  'timeout': 'That site took too long to answer.',
  'bad-type': 'That address did not return the kind of file expected.',
  'unreachable': 'That site could not be reached.'
};

function fetchError(code, detail) {
  var err = new Error(MESSAGES[code] + (detail ? ' ' + detail : ''));
  err.code = code;
  return err;
}

function refuse(code, reason) { return { ok: false, code: code, reason: reason || MESSAGES[code] }; }

/* The checks that need no network: -> { ok: true, url, host } or a refusal. */
function parsePublicUrl(raw) {
  var url;
  try { url = new URL(String(raw == null ? '' : raw).trim()); } catch (e) { return refuse('bad-url'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return refuse('bad-url', 'Only http and https addresses can be opened.');
  if (url.username || url.password) return refuse('bad-url', 'An address with a user name or password in it cannot be opened.');
  /* new URL() drops a default port, so anything left here is a non-standard one */
  if (url.port && !((url.protocol === 'http:' && url.port === '80') || (url.protocol === 'https:' && url.port === '443'))) {
    return refuse('bad-url', 'Only addresses on the standard web ports can be opened (this one names port ' + url.port + ').');
  }
  var host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host) return refuse('bad-url');
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) return refuse('blocked-address');
  } else if (isInternalHostname(host)) {
    return refuse('blocked-address');
  }
  return { ok: true, url: url, host: host };
}

/* Resolves the host once. -> { ok: true, url, host, address, family } or a refusal. `lookup` is node's
   dns.lookup unless a caller (the tests) passes its own. */
function resolvePublicUrl(raw, lookup) {
  var parsed = parsePublicUrl(raw);
  if (!parsed.ok) return Promise.resolve(parsed);
  var literal = net.isIP(parsed.host);
  if (literal) return Promise.resolve({ ok: true, url: parsed.url, host: parsed.host, address: parsed.host, family: literal });
  return new Promise(function (resolve) {
    (lookup || dns.lookup)(parsed.host, { all: true, verbatim: true }, function (err, answers) {
      if (err || !answers || !answers.length) return resolve(refuse('unreachable', 'That site could not be found. Check the address.'));
      var list = answers.map(function (a) { return typeof a === 'string' ? { address: a, family: net.isIP(a) } : a; });
      /* one private answer is enough to refuse: which answer a connection would use is not ours to choose */
      if (!list.every(function (a) { return isPublicAddress(a.address); })) return resolve(refuse('blocked-address'));
      resolve({ ok: true, url: parsed.url, host: parsed.host, address: list[0].address, family: list[0].family || net.isIP(list[0].address) });
    });
  });
}

function checkPublicUrl(raw, opts) {
  return resolvePublicUrl(raw, opts && opts.lookup).then(function (r) {
    return r.ok ? { ok: true, reason: '', code: '' } : { ok: false, reason: r.reason, code: r.code };
  });
}

function typeAccepted(accept, contentType) {
  if (!accept) return true;
  var type = String(contentType || '').split(';')[0].trim().toLowerCase();
  return [].concat(accept).some(function (rule) {
    if (rule instanceof RegExp) return rule.test(type);
    rule = String(rule).toLowerCase();
    return rule.slice(-1) === '/' ? type.indexOf(rule) === 0 : type === rule;
  });
}

/* One request to one already-vetted address. Resolves { redirect } or the final answer. */
function requestOnce(target, opts, deadlineAt, connectTo) {
  return new Promise(function (resolve, reject) {
    var url = target.url, secure = url.protocol === 'https:';
    var pinned = connectTo ? connectTo(target) : { address: target.address, port: url.port ? +url.port : (secure ? 443 : 80) };
    var family = net.isIP(pinned.address);
    var headers = Object.assign({ 'Accept': '*/*' }, opts.headers || {}, {
      'Host': url.host, 'User-Agent': opts.userAgent || USER_AGENT, 'Accept-Encoding': 'gzip, deflate, br', 'Connection': 'close'
    });
    delete headers.Cookie; delete headers.cookie; delete headers.Authorization; delete headers.authorization;
    var own = typeof opts.siteCookies === 'function' ? String(opts.siteCookies(url) || '') : '';
    if (own && !/[\r\n\0]/.test(own)) headers.Cookie = own.slice(0, JAR_MAX_CHARS);

    var settled = false, req = null;
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (req) req.destroy();
      if (err) reject(err); else resolve(value);
    }
    var timer = setTimeout(function () { finish(fetchError('timeout')); }, Math.max(1, deadlineAt - Date.now()));

    var options = {
      method: opts.method, host: target.host, port: pinned.port, path: url.pathname + url.search, headers: headers, agent: false,
      /* the connection goes to the address that was checked; the name is never resolved again */
      lookup: function (hostname, lookupOptions, cb) {
        if (typeof lookupOptions === 'function') { cb = lookupOptions; lookupOptions = {}; }
        if (lookupOptions && lookupOptions.all) cb(null, [{ address: pinned.address, family: family }]);
        else cb(null, pinned.address, family);
      }
    };
    if (net.isIP(target.host)) options.host = pinned.address;
    if (secure && !net.isIP(target.host)) options.servername = target.host;

    try { req = (secure ? https : http).request(options); } catch (e) { return finish(fetchError('unreachable')); }
    req.on('error', function () { finish(fetchError('unreachable')); });
    req.on('response', function (res) {
      var status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].indexOf(status) !== -1 && res.headers.location) {
        res.resume();
        return finish(null, { redirect: String(res.headers.location) });
      }
      if (status >= 200 && status < 300 && !typeAccepted(opts.accept, res.headers['content-type'])) return finish(fetchError('bad-type'));
      /* A HEAD answer has no body, whatever its headers say: the size a GET would send, and how a GET's body would
         be compressed. Passing that empty body to gunzip failed (Wikipedia, GitHub and ET all name an encoding on
         HEAD), so every HEAD came back "unreachable". It, and a caller that wants only the status and headers
         (headersOnly), resolves here and reads nothing. */
      if (opts.method === 'HEAD' || opts.headersOnly) {
        res.resume();
        return finish(null, { status: status, headers: res.headers, body: Buffer.alloc(0), finalUrl: url.href });
      }
      /* too large carries the status it came with: a 404 page can be large too, and is still a 404 */
      function tooLarge() { return Object.assign(fetchError('too-large'), { status: status }); }
      var declared = +res.headers['content-length'];
      if (declared && declared > opts.maxBytes && !res.headers['content-encoding']) return finish(tooLarge());

      var encoding = String(res.headers['content-encoding'] || '').trim().toLowerCase();
      var stream = res;
      if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(zlib.createGunzip());
      else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      else if (encoding && encoding !== 'identity') return finish(fetchError('unreachable'));

      var chunks = [], size = 0;
      stream.on('data', function (chunk) {
        size += chunk.length;
        if (size > opts.maxBytes) return finish(tooLarge());
        chunks.push(chunk);
      });
      stream.on('error', function () { finish(fetchError('unreachable')); });
      res.on('error', function () { finish(fetchError('unreachable')); });
      stream.on('end', function () {
        finish(null, { status: status, headers: res.headers, body: Buffer.concat(chunks), finalUrl: url.href });
      });
    });
    req.end();
  });
}

function safeFetch(raw, options) {
  options = options || {};
  var opts = {
    method: options.method === 'HEAD' ? 'HEAD' : 'GET',
    headersOnly: options.headersOnly === true,
    maxBytes: options.maxBytes > 0 ? options.maxBytes : DEFAULT_MAX_BYTES,
    accept: options.accept || null,
    headers: options.headers || null,
    userAgent: typeof options.userAgent === 'string' ? options.userAgent.replace(/[\r\n]+/g, ' ').slice(0, 200) : '',
    siteCookies: typeof options.siteCookies === 'function' ? options.siteCookies : null
  };
  var maxRedirects = options.maxRedirects >= 0 ? options.maxRedirects : DEFAULT_MAX_REDIRECTS;
  var deadlineAt = Date.now() + (options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS);

  /* been: the addresses asked so far, to tell a loop from a long chain of redirects (the same requests either way) */
  var been = [];
  function hop(address, redirectsLeft) {
    if (Date.now() >= deadlineAt) return Promise.reject(fetchError('timeout'));
    var lookupTimer, lookupTimeout = new Promise(function (resolve, reject) {
      lookupTimer = setTimeout(function () { reject(fetchError('timeout')); }, Math.max(1, deadlineAt - Date.now()));
    });
    var hops = been.length;
    return Promise.race([resolvePublicUrl(address, options.lookup), lookupTimeout]).finally(function () { clearTimeout(lookupTimer); }).then(function (target) {
      if (!target.ok) throw Object.assign(new Error(target.reason), { code: target.code, url: String(address), hops: hops });
      been.push(target.url.href);
      return requestOnce(target, opts, deadlineAt, options._connectTo).then(function (answer) {
        if (!answer.redirect) return answer;
        var next;
        try { next = new URL(answer.redirect, target.url).href; } catch (e) { throw fetchError('unreachable'); }
        if (redirectsLeft <= 0) {
          var loop = been.indexOf(next) !== -1;
          throw Object.assign(fetchError('unreachable', loop ? 'It redirects round in a circle.' : 'It redirects too many times.'), { redirects: loop ? 'loop' : 'too-many' });
        }
        return hop(next, redirectsLeft - 1);
      });
    });
  }
  return hop(raw, maxRedirects);
}

/* ---------- a site's own cookies (siteCookieJar, see the top) ---------- */
var JAR_MAX = 30, JAR_MAX_CHARS = 8192;
var COOKIE_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,256}$/;
function cookieHostMatch(host, domain) {
  domain = String(domain || '').toLowerCase();
  if (!domain) return false;
  if (domain.charAt(0) !== '.') return host === domain;
  return host === domain.slice(1) || (host.length > domain.length && host.slice(-domain.length) === domain);
}
function cookiePathMatch(pathname, cpath) {
  cpath = cpath && cpath.charAt(0) === '/' ? cpath : '/';
  if (cpath === '/' || pathname === cpath) return true;
  return pathname.indexOf(cpath.slice(-1) === '/' ? cpath : cpath + '/') === 0;
}
function siteCookieJar(list, pageUrl) {
  var page;
  try { page = new URL(String(pageUrl || '')); } catch (e) { return function () { return ''; }; }
  var pageHost = page.hostname.toLowerCase(), kept = [], chars = 0;
  (Array.isArray(list) ? list : []).forEach(function (c) {
    if (kept.length >= JAR_MAX || !c || typeof c.name !== 'string' || typeof c.value !== 'string') return;
    if (!COOKIE_NAME.test(c.name) || c.value.length > 4096 || /[;,\s\0\\"]/.test(c.value.replace(/^"|"$/g, ''))) return;
    if (!cookieHostMatch(pageHost, c.domain)) return;                               // the page's own cookies only
    if (chars + c.name.length + c.value.length + 2 > JAR_MAX_CHARS) return;
    chars += c.name.length + c.value.length + 2;
    kept.push({ name: c.name, value: c.value, domain: String(c.domain).toLowerCase(), path: String(c.path || '/'), secure: c.secure === true });
  });
  return function (url) {
    if (!url || !kept.length) return '';
    var host = String(url.hostname || '').toLowerCase(), https = url.protocol === 'https:';
    return kept.filter(function (c) {
      return cookieHostMatch(host, c.domain) && cookiePathMatch(url.pathname || '/', c.path) && (https || !c.secure);
    }).map(function (c) { return c.name + '=' + c.value; }).join('; ');
  };
}

module.exports = { safeFetch, checkPublicUrl, isPublicAddress, siteCookieJar };
