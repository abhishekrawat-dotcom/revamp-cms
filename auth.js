/* ===========================================================================
   ET Oneworld - Revamp CMS
   Real admin authentication — Firebase Auth (compat SDK, matches this repo's
   no-build-step / plain <script> tag convention everywhere else).

   Exposes one global: window.RevampAuth
     .authedFetch(url, opts)             -> Promise<Response>  THE way a page calls /api/*: sends a fresh
                                             `Authorization: Bearer` token, keeps the __session cookie in
                                             step, retries once on 401 with a forced token refresh and, on a
                                             second 401, keeps the page and puts the "signed out" box over it
                                             (sign in again in place). Same-origin URLs only.
                                             Rejects with { status: 401, code: 'revamp/signed-out' } when
                                             nobody is signed in or the session was refused.
     .signInWithGoogle()                 -> Promise<User>  (popup)
     .signOutUser()                      -> Promise<void>  signs out and stays on the page
     .signOutAndLeave()                  -> Promise<void>  signs out, then goes to the sign-in page
     .redirectToSignIn()                 -> void  goes to /?next=<this page>; the sign-in page returns here
     .recentlySentToSignIn()             -> boolean  true for a few seconds after redirectToSignIn() ran in
                                             this tab — the sign-in page must not forward straight back then
     .getIdToken(force)                  -> Promise<string>  waits for Firebase's real first auth-state
                                             answer, then rejects if not signed in; force = true asks
                                             Firebase for a brand-new token
     .whenResolved()                     -> Promise<void>  settles once Firebase has reported whether
                                             anyone is signed in (see authResolvedPromise below)
     .currentUser()                      -> User|null, synchronous, best-effort (see note below)
     .onAuthChange(cb)                   -> cb(User|null), called once Firebase has answered and again on
                                             every future sign-in/out; returns an unsubscribe function
     .ensureSession()                    -> Promise<void>  writes the __session cookie for the current user;
                                             call before navigating to another CMS page right after sign-in
     .mountAccountMenu(el)               -> void  renders the signed-in user's avatar and a menu with Sign
                                             out into el. Any element marked [data-rv-account] gets one
                                             automatically when the page loads; marked data-rv-account-theme
                                             too, the menu also has the light/dark switch (theme-toggle.js).
     .isAllowedEmail(email)              -> boolean  — a @timesinternet.in address (ALLOWED_DOMAIN)
     .access()                           -> Promise<{ you, canManage, … } | null>  the signed-in person's
                                             access (GET /api/access/me), asked once a page
     .sectionOk(id)                      -> boolean  may this person open that part of the app (Settings ›
                                             Access sections); true until their access is known. The page
                                             gets a 'rv-sections' event on document once it is
     .sectionLabel(id)                   -> the section's name
     .sectionOfUrl(url), .sectionOfRoute(route) -> the section an address or a console route belongs to, or null
     .urlOk(url)                         -> may this person follow that address (true when it is no section's)
     .landingFor(role, next, products)   -> where someone lands after signing in: next (a path on this site the sign-in
                                             page already checked) or the events list — but someone with Books only
                                             (role 'books') always lands on /books.html (a next inside Books is kept),
                                             and someone without Events on their first product's page (a next in one of
                                             their products is kept)
     .booksOnly(access)                  -> true for an answer of access() that is Books only
     .productOk(id)                      -> may this person open product id (events, speakers, sponsors, books:
                                             Settings › Access products); true until their access is known
     .productOfUrl(url), .productLabel(id), .labelOfUrl(url) -> the product an address belongs to (null for none),
                                             its name, and the name of the section or product an address leads to

   Products (the owner, 1 Dec 2026: "categorised - Events, Sponsors, Speakers, Books as individual products and
   Whatever product I have selected for a user … will be only visible on their dashboard"): the server refuses a product
   someone was not given and sends its pages to their own (functions/lib/access.js); here every page hides the links to
   it (PRODUCT_LINKS), a page of it a browser kept goes to their first product (markRole), and the account menu leaves
   out Access & settings for someone without Events.

   Books only (the owner, 30 Nov 2026: "If I have given access for designer or editor only, the after login screen
   should be book page directly"): the server sends such a person's pages to /books.html and refuses their other API
   calls (functions/lib/access.js); here the sign-in page lands them on Books (landingFor), any other CMS page a browser
   kept in its cache goes there too (markRole), and the account menu leaves out Access & settings.

   Access: company Google accounts (ALLOWED_DOMAIN) and the Google accounts an admin invited in Settings ›
   Access, never one an admin blocked. The server decides it (functions/lib/access.js and access-control.js —
   every CMS page and /api/* route checks the __session cookie, or the Bearer header); right after signing in,
   this file asks the server (GET /api/access/me) so a wrong account is told at once and signed out. The __session cookie is the user's current ID token: it is rewritten whenever a token is issued,
   expires when the token does, and the token is renewed a few minutes before that while a page is open.

   On every page except the sign-in page this file also covers the page with a "You have been signed out"
   dialog when the session ends underneath it (sign-out in another tab, a revoked account), so no page is
   left showing data to nobody or failing every call with no way back.

   This is the ONLY thing the browser ever gets a real Firebase client config for — the apiKey below is
   not a secret (Firebase Auth is designed for public client use; it identifies the PROJECT, not a
   credential), and this SDK is never used to touch Firestore/Storage directly — see lib/firebase.js's
   header comment. Every /api/* admin write/read still goes through the Node backend, which independently
   verifies the ID token this file hands it (admin.auth().verifyIdToken()).
   =========================================================================== */
(function () {
  'use strict';

  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyC596F06JSjuD5oMtNRFNSeQnF9OV0MEY0',
    authDomain: 'revamp-cms.firebaseapp.com',
    projectId: 'revamp-cms',
    storageBucket: 'revamp-cms.firebasestorage.app',
    messagingSenderId: '298413755047',
    appId: '1:298413755047:web:8127463d80b059eb70e982'
  };

  var SDK_VERSION = '10.14.1';
  var ALLOWED_DOMAIN = 'timesinternet.in';   // keep in step with functions/lib/access.js
  var SESSION_COOKIE = '__session';
  var listeners = [];
  var lastUser = null;
  var readyPromise = null;

  // How long to wait for Firebase's own first onAuthStateChanged before giving up and treating
  // auth as resolved anyway — bounds the worst case (a stuck or blocked persistence lookup) instead
  // of letting a caller hang forever. Counted from the moment the SDK has loaded.
  var AUTH_RESOLVE_TIMEOUT_MS = 8000;

  /* Settles once Firebase has reported the REAL signed-in state at least once — its first
     onAuthStateChanged callback, which only fires after the SDK finishes restoring any persisted
     session (an async IndexedDB lookup). ready() resolving only means the SDK script has loaded
     and initializeApp() has run; it says nothing about whether that restoration has finished, so
     firebase.auth().currentUser can still read null for a signed-in user for a brief window right
     after ready() resolves. Everything that needs a trustworthy "is anyone signed in" answer waits
     on this instead of reading currentUser synchronously.
     The promise exists from the start, so the answer is recorded even when nobody was waiting for it
     yet; it is resolved only by that first callback or by the safety timer, never earlier. */
  var authResolved = false;
  var resolveAuthResolved = null;
  var authResolvedPromise = new Promise(function (resolve) { resolveAuthResolved = resolve; });
  function markAuthResolved() {
    if (authResolved) return;
    authResolved = true;
    resolveAuthResolved();
  }
  function whenResolved() {
    return ready().then(function () { return authResolvedPromise; });
  }

  // A token is renewed this long before it expires, so the cookie the server checks never lapses while
  // a page is open; and never more often than once a minute, whatever the clocks say.
  var REFRESH_LEAD_S = 300;
  var REFRESH_MIN_WAIT_MS = 60000;
  var lastToken = null;
  var refreshTimer = null;
  var refreshing = null;

  // Set once a user has been signed in on this page: losing that user later is "signed out underneath
  // the page" (cover it), as opposed to a page that never had anyone (send it to sign-in).
  var hadUser = false;
  // A sign-out the user asked for on this page — nothing should be shown about it.
  var leaving = false;
  var redirecting = false;
  var BOUNCE_KEY = 'rv.auth.sentToSignIn';
  var BOUNCE_WINDOW_MS = 10000;

  function noop() {}

  function onSignInPage() {
    return location.pathname === '/' || location.pathname === '/index.html';
  }

  // loaded(): true when what this script defines is already there, so a retry after a half-failed load
  // does not run the first script twice
  function loadScript(src, loaded) {
    return new Promise(function (resolve, reject) {
      if (loaded()) return resolve();
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () {
        // a failed <script> element is never requested again; remove it so the next attempt really retries
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('Could not load ' + src));
      };
      document.head.appendChild(s);
    });
  }

  // Loads the compat SDK scripts (two small files) once. A failed load is not remembered: the next
  // caller tries again, so sign-in recovers when the network does, without a page reload.
  function ready() {
    if (readyPromise) return readyPromise;
    var base = 'https://www.gstatic.com/firebasejs/' + SDK_VERSION + '/';
    readyPromise = loadScript(base + 'firebase-app-compat.js', function () { return !!(window.firebase && window.firebase.initializeApp); })
      .then(function () {
        return loadScript(base + 'firebase-auth-compat.js', function () { return !!(window.firebase && typeof window.firebase.auth === 'function'); });
      })
      .then(function () {
        if (!window.firebase.apps || !window.firebase.apps.length) window.firebase.initializeApp(FIREBASE_CONFIG);
        setTimeout(markAuthResolved, AUTH_RESOLVE_TIMEOUT_MS);
        // keeps the cookie the server checks equal to the current ID token
        window.firebase.auth().onIdTokenChanged(function (user) {
          if (!user) return forgetToken();
          user.getIdToken().then(noteToken, noop);
        });
        window.firebase.auth().onAuthStateChanged(function (user) {
          // first real callback ever (whatever it reports) means persistence restore is done
          markAuthResolved();
          // a remembered sign-in from an account the server does not let in is sent back by the server
          // (the sign-in page's ?denied=…, which signs out): an invited account may be on any domain
          lastUser = user;
          if (user) {
            hadUser = true;
            leaving = false;
            hideSignedOutOverlay();
          } else if (hadUser) {
            handleSignedOut();
          }
          listeners.slice().forEach(function (cb) { try { cb(user); } catch (e) { /* a listener's own bug shouldn't break the others */ } });
        });
        return window.firebase;
      })
      .catch(function () {
        readyPromise = null;
        var err = new Error('Could not load sign-in. Check your connection and try again.');
        err.code = 'revamp/sdk-load-failed';
        throw err;
      });
    return readyPromise;
  }

  function isAllowedEmail(email) {
    return typeof email === 'string' && email.toLowerCase().slice(-(ALLOWED_DOMAIN.length + 1)) === '@' + ALLOWED_DOMAIN;
  }

  /* ---------------------------------------------------------------- token and session cookie */

  // the token's expiry time (seconds since 1970) read from its payload, or null if it cannot be read
  function decodeExp(token) {
    try {
      var part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (part.length % 4) part += '=';
      var exp = JSON.parse(atob(part)).exp;
      return typeof exp === 'number' && isFinite(exp) ? exp : null;
    } catch (e) {
      return null;
    }
  }

  function expiresWithin(token, seconds) {
    var exp = decodeExp(token);
    return exp !== null && exp - Date.now() / 1000 < seconds;
  }

  // the cookie lives exactly as long as the token in it, so the two can never drift apart
  function setSessionCookie(token) {
    var exp = decodeExp(token);
    var maxAge = exp === null ? 3600 : Math.max(60, Math.floor(exp - Date.now() / 1000));
    document.cookie = SESSION_COOKIE + '=' + encodeURIComponent(token) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '');
  }
  function clearSessionCookie() {
    document.cookie = SESSION_COOKIE + '=; Path=/; Max-Age=0; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  }
  function hasSessionCookie() {
    return new RegExp('(?:^|;\\s*)' + SESSION_COOKIE + '=[^;]+').test(document.cookie);
  }

  function activeUser() {
    return (window.firebase && typeof window.firebase.auth === 'function' && window.firebase.auth().currentUser) || null;
  }

  // every token this file obtains passes through here: cookie rewritten, next renewal scheduled
  function noteToken(token) {
    if (!activeUser()) return token;   // a token that arrives after sign-out must not bring the cookie back
    lastToken = token;
    setSessionCookie(token);
    armRefresh(token);
    return token;
  }

  function forgetToken() {
    lastToken = null;
    clearTimeout(refreshTimer);
    refreshTimer = null;
    clearSessionCookie();
  }

  // one timer at a time; a forced refresh issues a token, which comes back through noteToken() and re-arms it
  function armRefresh(token) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
    var exp = decodeExp(token);
    if (exp === null) return;
    var wait = (exp - REFRESH_LEAD_S) * 1000 - Date.now();
    refreshTimer = setTimeout(refreshToken, Math.max(wait, REFRESH_MIN_WAIT_MS));
  }

  function refreshToken() {
    if (refreshing) return refreshing;
    var user = activeUser();
    if (!user) return Promise.resolve();
    refreshing = user.getIdToken(true).then(noteToken, function () {
      // offline, most likely: keep trying while someone is signed in
      clearTimeout(refreshTimer);
      refreshTimer = activeUser() ? setTimeout(refreshToken, REFRESH_MIN_WAIT_MS) : null;
    }).then(function () { refreshing = null; });
    return refreshing;
  }

  // timers are throttled or frozen in a background tab, so catch up the moment the page is looked at again
  function refreshIfDue() {
    if (lastToken && expiresWithin(lastToken, REFRESH_LEAD_S)) refreshToken();
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshIfDue(); });
  window.addEventListener('focus', refreshIfDue);

  function freshToken(user, force) {
    return user.getIdToken(!!force).then(function (token) {
      if (!force && expiresWithin(token, REFRESH_LEAD_S)) return user.getIdToken(true);
      return token;
    }).then(noteToken);
  }

  function signedOutError() {
    var err = new Error('You are signed out. Sign in again to continue.');
    err.status = 401;
    err.code = 'revamp/signed-out';
    return err;
  }

  function getIdToken(force) {
    return whenResolved().then(function () {
      // only now is currentUser trustworthy — see authResolvedPromise above. On a fresh page load (every
      // page here is a full navigation, not an SPA) reading it earlier would tell a genuinely signed-in
      // user they are signed out whenever persistence restore just hadn't finished yet.
      var user = activeUser();
      if (!user) return Promise.reject(signedOutError());
      return freshToken(user, force === true);
    });
  }

  function ensureSession() {
    return getIdToken().then(noop);
  }

  /* ---------------------------------------------------------------- the one authenticated fetch */

  function withAuth(opts, token) {
    var out = {}, k;
    for (k in (opts || {})) if (Object.prototype.hasOwnProperty.call(opts, k)) out[k] = opts[k];
    var headers = new Headers(out.headers || {});
    headers.set('Authorization', 'Bearer ' + token);
    // only a string body is assumed to be JSON; FormData and files must keep the type the browser gives them
    if (typeof out.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    out.headers = headers;
    if (!out.credentials) out.credentials = 'same-origin';
    return out;
  }

  // a token could not be obtained for a user Firebase still lists
  function tokenFailure(err) {
    if (err && err.code === 'auth/network-request-failed') {
      var offline = new Error('Could not reach the sign-in service. Check your connection and try again.');
      offline.status = 0;
      offline.code = err.code;
      return offline;
    }
    // anything else means the account's session is over (revoked, disabled, deleted)
    handleSignedOut();
    return signedOutError();
  }

  /* Every /api/ answer names where the published sites are (X-Public-Base, UX-001). A page whose calls all go
     through here and never through RevampCore's own reader (Create Event: portals, working portal, drafts) would
     otherwise draw an event's address on its own host in a fresh browser, and keep it once the public address is
     a different domain. RevampCore keeps it when the page loads edit-event-core.js; a page without it has no
     address to draw. */
  function notePublicBase(res) {
    var core = window.RevampCore;
    if (core && typeof core.notePublicBase === 'function') {
      try { core.notePublicBase(res); } catch (e) { /* the answer itself is still handed back */ }
    }
    return res;
  }

  function authedFetch(url, opts) {
    var target = null;
    try { target = new URL(String(url), location.href); } catch (e) { /* not a URL at all */ }
    // the token is this site's credential: it never goes to another origin
    if (!target || target.origin !== location.origin) {
      return Promise.reject(new Error('RevampAuth.authedFetch only calls this site; refused "' + url + '".'));
    }
    return whenResolved().then(function () {
      var user = activeUser();
      if (!user) {
        handleSignedOut();
        throw signedOutError();
      }
      return freshToken(user, false).then(function (token) {
        return fetch(target.href, withAuth(opts, token));
      }, function (err) {
        throw tokenFailure(err);
      }).then(function (res) {
        if (res.status !== 401) return notePublicBase(res);
        // the server refused a token Firebase considered good: get a brand-new one and try once more
        return freshToken(user, true).then(function (token) {
          return fetch(target.href, withAuth(opts, token));
        }, function (err) {
          throw tokenFailure(err);
        }).then(function (again) {
          if (again.status !== 401) return notePublicBase(again);
          /* The server refused even a brand-new token. Leaving for the sign-in page here would throw away
             whatever was being saved (UX-013): the page stays as it is, under the "You have been signed out"
             box, and the caller is told 'revamp/signed-out', so it can say "sign in again, then press Save". */
          showSignedOutOverlay();
          throw signedOutError();
        });
      });
    });
  }

  /* ---------------------------------------------------------------- signing in and out */

  function signInWithGoogle() {
    return ready().then(function (firebase) {
      var provider = new firebase.auth.GoogleAuthProvider();
      // no hd (company-domain) hint: someone an admin invited signs in with their own Google account
      provider.setCustomParameters({ prompt: 'select_account' });
      return firebase.auth().signInWithPopup(provider).then(function (cred) {
        return cred.user.getIdToken().then(function (token) {
          return fetch('/api/access/me', { headers: { Authorization: 'Bearer ' + token }, credentials: 'same-origin' });
        }).then(function (r) {
          if (r.status !== 403) return cred.user;     // let in — or the server could not say; its pages decide then
          return r.json().catch(function () { return {}; }).then(function (body) {
            return firebase.auth().signOut().then(function () {
              var err = new Error((body && body.error) || (cred.user.email + ' can’t sign in to ETB2B EventSphere.'));
              err.code = 'revamp/domain-not-allowed';
              throw err;
            });
          });
        }, function () { return cred.user; });
      });
    });
  }

  function signOutUser() {
    leaving = true;
    forgetToken();
    return ready().then(function (firebase) { return firebase.auth().signOut(); });
  }

  // leaves even when Firebase cannot be reached: the sign-in page signs out again on ?signout=1
  function signOutAndLeave() {
    return signOutUser().catch(noop).then(function () { location.assign('/?signout=1'); });
  }

  function signInAddress() {
    return '/?next=' + encodeURIComponent(location.pathname + location.search + location.hash);
  }

  function redirectToSignIn() {
    if (redirecting || onSignInPage()) return;
    redirecting = true;
    try { sessionStorage.setItem(BOUNCE_KEY, String(Date.now())); } catch (e) { /* storage blocked: no loop guard, still redirect */ }
    location.assign(signInAddress());
  }

  function recentlySentToSignIn() {
    try {
      var at = Number(sessionStorage.getItem(BOUNCE_KEY));
      return at > 0 && Date.now() - at < BOUNCE_WINDOW_MS;
    } catch (e) {
      return false;
    }
  }

  // Nobody is signed in on a page that needs someone.
  function handleSignedOut() {
    if (leaving || onSignInPage()) return;
    if (hadUser) showSignedOutOverlay(); else redirectToSignIn();
  }

  // Synchronous best-effort read — null until the SDK has actually loaded and fired its first
  // onAuthStateChanged callback (unavoidable with Firebase Auth's own async init). A caller that needs to
  // know definitively should use onAuthChange() instead of polling this.
  function currentUserSync() { return lastUser; }

  // cb joins the listeners only after Firebase's first answer has been delivered to it, so it never hears
  // a "nobody" that only means "not restored yet", and never hears the first answer twice
  function onAuthChange(cb) {
    var live = true;
    whenResolved().then(function () {
      if (!live) return;
      listeners.push(cb);
      cb(lastUser);
    }, noop);
    return function unsubscribe() {
      live = false;
      var i = listeners.indexOf(cb);
      if (i !== -1) listeners.splice(i, 1);
    };
  }

  /* ---------------------------------------------------------------- shared UI: styles */

  // Scoped to rv-acct- / rv-auth- classes so no page is restyled. Colours come from the page's own theme
  // variables; the fallbacks are for a page that defines none.
  function injectStyles() {
    if (document.getElementById('rv-auth-styles')) return;
    var vars = '--rv-surface:var(--surface,#FFFFFF);--rv-surface-2:var(--surface-2,#F1F0EC);--rv-bg:var(--bg,#F7F7F4);' +
      '--rv-border:var(--border,#E6E4DE);--rv-text:var(--text,#1D1B17);--rv-muted:var(--text-muted,#6C6A60);' +
      '--rv-accent:var(--accent,#FF0035);--rv-on-accent:var(--accent-contrast,#FFFFFF);--rv-crit:var(--crit,#C13333);';
    var darkVars = '--rv-surface:var(--surface,#1B1A16);--rv-surface-2:var(--surface-2,#232219);--rv-bg:var(--bg,#141310);' +
      '--rv-border:var(--border,#332F24);--rv-text:var(--text,#EFEBDF);--rv-muted:var(--text-muted,#A6A192);' +
      '--rv-accent:var(--accent,#FF4D6D);--rv-on-accent:var(--accent-contrast,#1B0508);--rv-crit:var(--crit,#E27A7A);';
    var font = 'font-family:var(--font-body,Inter,"Segoe UI",system-ui,-apple-system,sans-serif);';
    var css = [
      '.rv-acct,.rv-acct-pop,.rv-auth-overlay{' + vars + '}',
      '[data-theme="dark"] .rv-acct,[data-theme="dark"] .rv-acct-pop,[data-theme="dark"] .rv-auth-overlay{' + darkVars + '}',
      '.rv-acct{display:inline-flex;align-items:center;vertical-align:middle;}',
      '.rv-acct-btn{-webkit-appearance:none;appearance:none;box-sizing:border-box;width:34px;height:34px;min-width:34px;padding:0;margin:0;' +
        'border:1px solid var(--rv-border);border-radius:50%;background:var(--rv-surface-2);color:var(--rv-text);' + font +
        'font-size:12px;font-weight:600;line-height:1;letter-spacing:.02em;display:inline-flex;align-items:center;justify-content:center;' +
        'overflow:hidden;cursor:pointer;}',
      '.rv-acct-btn:disabled{cursor:default;color:var(--rv-muted);}',
      '.rv-acct-btn:focus-visible,.rv-acct-item:focus-visible,.rv-auth-btn:focus-visible,.rv-auth-link:focus-visible{outline:2px solid var(--rv-accent);outline-offset:2px;}',
      '.rv-acct-btn img{width:100%;height:100%;object-fit:cover;display:block;}',
      '.rv-acct-btn svg{width:18px;height:18px;display:block;}',
      /* a phone: a 40px tap target (UX-002 screen-size sweep) */
      '@media (max-width:720px){.rv-acct-btn{width:40px;height:40px;min-width:40px;}}',
      '.rv-acct-pop{position:fixed;z-index:2147483000;box-sizing:border-box;width:260px;max-width:calc(100vw - 16px);padding:6px;' +
        'background:var(--rv-surface);color:var(--rv-text);border:1px solid var(--rv-border);border-radius:12px;' +
        'box-shadow:0 14px 32px -14px rgba(0,0,0,.35);' + font + 'font-size:13px;line-height:1.4;text-align:left;}',
      '.rv-acct-who{padding:8px 10px 10px;border-bottom:1px solid var(--rv-border);margin-bottom:6px;}',
      '.rv-acct-name{font-weight:600;overflow-wrap:anywhere;}',
      '.rv-acct-email{color:var(--rv-muted);font-size:12px;overflow-wrap:anywhere;}',
      '.rv-acct-item{-webkit-appearance:none;appearance:none;box-sizing:border-box;display:block;width:100%;margin:0;padding:9px 10px;border:0;border-radius:8px;' +
        'background:transparent;color:var(--rv-text);' + font + 'font-size:13px;font-weight:500;line-height:1.3;text-align:left;cursor:pointer;}',
      '.rv-acct-item:hover:not(:disabled){background:var(--rv-surface-2);}',
      '.rv-acct-link,.rv-acct-link:visited{color:var(--rv-text);text-decoration:none;}',
      '.rv-acct-item:disabled{cursor:default;color:var(--rv-muted);}',
      /* the light/dark switch in the menu (data-rv-account-theme): its state at the right edge */
      '.rv-acct-mode{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.rv-acct-mode b{font-weight:600;font-size:12px;color:var(--rv-muted);}',
      '.rv-auth-overlay{position:fixed;inset:0;z-index:2147483647;box-sizing:border-box;width:100vw;height:100vh;max-width:none;max-height:none;' +
        'margin:0;padding:16px;border:0;background:var(--rv-bg);color:var(--rv-text);' + font + 'align-items:center;justify-content:center;overflow:auto;}',
      '.rv-auth-overlay[open]{display:flex;}',
      '.rv-auth-overlay::backdrop{background:var(--rv-bg);}',
      '.rv-auth-card{box-sizing:border-box;width:100%;max-width:400px;padding:28px;background:var(--rv-surface);border:1px solid var(--rv-border);' +
        'border-radius:16px;box-shadow:0 14px 32px -14px rgba(0,0,0,.25);text-align:center;}',
      '.rv-auth-title{margin:0 0 8px;font-size:19px;font-weight:650;line-height:1.3;color:var(--rv-text);}',
      '.rv-auth-text{margin:0 0 20px;font-size:14px;line-height:1.5;color:var(--rv-muted);}',
      '.rv-auth-error{margin:0 0 16px;font-size:13px;line-height:1.45;color:var(--rv-crit);}',
      '.rv-auth-error:empty{display:none;}',
      '.rv-auth-btn{-webkit-appearance:none;appearance:none;box-sizing:border-box;display:block;width:100%;margin:0;padding:11px 16px;border:0;border-radius:10px;' +
        'background:var(--rv-accent);color:var(--rv-on-accent);' + font + 'font-size:14px;font-weight:600;line-height:1.3;cursor:pointer;}',
      '.rv-auth-btn:disabled{opacity:.6;cursor:default;}',
      '.rv-auth-link{-webkit-appearance:none;appearance:none;display:inline-block;margin:14px 0 0;padding:4px 6px;border:0;background:transparent;' +
        'color:var(--rv-muted);' + font + 'font-size:13px;line-height:1.3;text-decoration:underline;cursor:pointer;}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'rv-auth-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ---------------------------------------------------------------- shared UI: "You have been signed out" */

  var overlay = null;

  function signInFailureText(err) {
    var code = err && err.code;
    if (code === 'revamp/domain-not-allowed' || code === 'revamp/sdk-load-failed') return err.message;
    if (code === 'auth/popup-blocked') return 'Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.';
    if (code === 'auth/network-request-failed') return 'Could not reach Google. Check your connection and try again.';
    return 'Sign-in did not complete. Try again.';
  }

  /* A modal <dialog>: the browser itself makes everything else on the page inert and paints this above
     every other layer (the site editor's canvas and its iframes included), and the page underneath is left
     exactly as it was so signing in again loses nothing the user had typed. It is fully opaque: whoever is
     at the screen now is not known to be allowed to read what is behind it. */
  function showSignedOutOverlay() {
    if (overlay || leaving || onSignInPage()) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', showSignedOutOverlay); return; }
    injectStyles();
    overlay = document.createElement('dialog');
    overlay.className = 'rv-auth-overlay';
    overlay.setAttribute('aria-labelledby', 'rv-auth-title');
    overlay.setAttribute('aria-describedby', 'rv-auth-text');
    overlay.innerHTML =
      '<div class="rv-auth-card">' +
        '<h2 class="rv-auth-title" id="rv-auth-title">You have been signed out</h2>' +
        '<p class="rv-auth-text" id="rv-auth-text">This page is still open underneath, with anything you had typed. Sign in again to carry on.</p>' +
        '<p class="rv-auth-error" role="alert"></p>' +
        '<button type="button" class="rv-auth-btn">Sign in again</button>' +
        '<button type="button" class="rv-auth-link">Go to the sign-in page</button>' +
      '</div>';
    var btn = overlay.querySelector('.rv-auth-btn');
    var errorBox = overlay.querySelector('.rv-auth-error');
    btn.addEventListener('click', function () {
      errorBox.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Signing in…';
      // the auth-state callback removes the dialog for a new sign-in; signing in again as the same person (the
      // server had refused their token) is not a change of user to Firebase, so the dialog is closed here too
      signInWithGoogle().then(function () { hideSignedOutOverlay(); }, function (err) {
        if (!overlay) return;
        btn.disabled = false;
        btn.textContent = 'Sign in again';
        if (err && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) return;
        errorBox.textContent = signInFailureText(err);
      });
    });
    overlay.querySelector('.rv-auth-link').addEventListener('click', redirectToSignIn);
    // Esc must not dismiss it
    overlay.addEventListener('cancel', function (e) { e.preventDefault(); });
    document.body.appendChild(overlay);
    if (typeof overlay.showModal === 'function') overlay.showModal(); else overlay.setAttribute('open', '');
    btn.focus();
  }

  function hideSignedOutOverlay() {
    if (!overlay) return;
    var el = overlay;
    overlay = null;
    if (typeof el.close === 'function' && el.open) el.close();
    if (el.parentNode) el.parentNode.removeChild(el);
  }

  /* Back to a page the browser kept in memory (back/forward cache): no request is made, so the server's
     gate never sees it. Without a session cookie the page is hidden before it can paint and replaced by
     sign-in; with one, the signed-in state is checked again. */
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted || onSignInPage()) return;
    // flags from before the page was frozen describe a navigation that is over
    leaving = false;
    redirecting = false;
    if (!hasSessionCookie()) {
      document.documentElement.style.visibility = 'hidden';
      location.replace(signInAddress());
      return;
    }
    whenResolved().then(function () { if (!activeUser()) handleSignedOut(); }, noop);
  });

  /* ---------------------------------------------------------------- shared UI: account menu */

  var PERSON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>';

  // "Asha Rao" -> AR; no display name -> from the email's local part ("asha.rao@…" -> AR, "asha@…" -> AS)
  function initialsOf(user) {
    var name = String(user.displayName || '').trim();
    var parts = name ? name.split(/\s+/) : String(user.email || '').split('@')[0].split(/[._\-+]+/);
    parts = parts.filter(function (p) { return /[A-Za-z0-9À-￿]/.test(p); });
    if (!parts.length) return '';
    var text = parts.length > 1 ? parts[0].charAt(0) + parts[parts.length - 1].charAt(0) : parts[0].slice(0, 2);
    return text.toUpperCase();
  }

  function mountAccountMenu(el) {
    if (!el || el.getAttribute('data-rv-account-mounted') === '1') return;
    el.setAttribute('data-rv-account-mounted', '1');
    injectStyles();
    el.classList.add('rv-acct');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rv-acct-btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Account');
    el.textContent = '';
    el.appendChild(btn);

    var user = null;
    var pop = null;

    // nobody known (yet): a neutral figure, never somebody's identity
    function paint() {
      btn.textContent = '';
      btn.disabled = !user;
      btn.title = user ? (user.displayName || user.email || 'Account') : '';
      if (!user) { btn.innerHTML = PERSON_ICON; return; }
      var initials = initialsOf(user);
      function showInitials() {
        btn.textContent = '';
        if (initials) btn.textContent = initials; else btn.innerHTML = PERSON_ICON;
      }
      if (!user.photoURL) return showInitials();
      var img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.onerror = showInitials;
      img.src = user.photoURL;
      btn.appendChild(img);
    }

    // below the avatar, right edges aligned, kept inside the window on every side
    function place() {
      var r = btn.getBoundingClientRect();
      var w = pop.offsetWidth, h = pop.offsetHeight, gap = 8;
      var left = Math.min(Math.max(r.right - w, gap), Math.max(gap, window.innerWidth - w - gap));
      var top = r.bottom + 6;
      if (top + h > window.innerHeight - gap && r.top - 6 - h >= gap) top = r.top - 6 - h;
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    }

    function onDocPointer(e) {
      if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(false);
    }
    function onDocKey(e) {
      if (e.key === 'Escape' && pop) { e.stopPropagation(); close(true); }
    }
    function onResize() { close(false); }
    function onScroll() { if (pop) place(); }

    function open() {
      if (pop || !user) return;
      pop = document.createElement('div');
      pop.className = 'rv-acct-pop';
      pop.setAttribute('role', 'menu');
      pop.setAttribute('aria-label', 'Account');
      var who = document.createElement('div');
      who.className = 'rv-acct-who';
      who.setAttribute('role', 'presentation');
      if (user.displayName) {
        var nameEl = document.createElement('div');
        nameEl.className = 'rv-acct-name';
        nameEl.textContent = user.displayName;
        who.appendChild(nameEl);
      }
      var emailEl = document.createElement('div');
      emailEl.className = user.displayName ? 'rv-acct-email' : 'rv-acct-name';
      emailEl.textContent = user.email || '';
      who.appendChild(emailEl);
      /* their role and portals, once the server has said (Settings › Access) */
      var roleEl = document.createElement('div');
      roleEl.className = 'rv-acct-email';
      roleEl.hidden = true;
      who.appendChild(roleEl);
      access().then(function (a) {
        if (!a || !a.you || !roleEl.parentNode) return;
        roleEl.textContent = roleWords(a);
        roleEl.hidden = false;
        /* Books only, or anyone without Events: no Settings for them (the server sends settings.html to their own
           product) */
        if (noEvents(a) && settings.parentNode) settings.parentNode.removeChild(settings);
        place();
      });
      /* The light/dark switch, on a page whose top bar has no room for it (the site editor, UX-078):
         theme-toggle.js switches, and the menu stays open so the change can be seen and taken back. */
      var modes = el.hasAttribute('data-rv-account-theme') ? window.RevampColorMode : null;
      var mode = null;
      if (modes) {
        mode = document.createElement('button');
        mode.type = 'button';
        mode.className = 'rv-acct-item rv-acct-mode';
        mode.setAttribute('role', 'menuitemcheckbox');
        mode.innerHTML = '<span>Dark mode</span><b></b>';
        var paintMode = function () {
          var on = modes.current() === 'dark';
          mode.setAttribute('aria-checked', on ? 'true' : 'false');
          mode.querySelector('b').textContent = on ? 'On' : 'Off';
        };
        paintMode();
        mode.addEventListener('click', function () { modes.toggle(); paintMode(); });
      }
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'rv-acct-item';
      item.setAttribute('role', 'menuitem');
      item.textContent = 'Sign out';
      item.addEventListener('click', function () {
        item.disabled = true;
        item.textContent = 'Signing out…';
        signOutAndLeave();
      });
      /* Settings: who has access (an admin changes it there) and the publishing approval rule */
      var settings = document.createElement('a');
      settings.className = 'rv-acct-item rv-acct-link';
      settings.setAttribute('role', 'menuitem');
      settings.href = '/settings.html';
      settings.textContent = 'Access & settings';
      pop.appendChild(who);
      if (mode) pop.appendChild(mode);
      if (!noEvents(knownAccess)) pop.appendChild(settings);
      pop.appendChild(item);
      // leaving the menu with Tab closes it rather than stranding it open behind the focus
      pop.addEventListener('focusout', function (e) {
        if (pop && e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== btn) close(false);
      });
      document.body.appendChild(pop);
      place();
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', onDocPointer, true);
      document.addEventListener('keydown', onDocKey, true);
      window.addEventListener('resize', onResize);
      window.addEventListener('scroll', onScroll, true);
      (mode || item).focus();
    }

    function close(returnFocus) {
      if (!pop) return;
      var el2 = pop;
      pop = null;
      if (el2.parentNode) el2.parentNode.removeChild(el2);
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onDocPointer, true);
      document.removeEventListener('keydown', onDocKey, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      if (returnFocus) btn.focus();
    }

    btn.addEventListener('click', function () { if (pop) close(true); else open(); });
    // a page restored from the back/forward cache must not come back with the menu mid sign-out
    window.addEventListener('pageshow', function (e) { if (e.persisted) close(false); });

    paint();
    onAuthChange(function (u) {
      user = u;
      if (!u) close(false);
      paint();
    });
  }

  function mountAccountMenus() {
    var marks = document.querySelectorAll('[data-rv-account]');
    for (var i = 0; i < marks.length; i++) mountAccountMenu(marks[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAccountMenus);
  else mountAccountMenus();

  /* ---------------------------------------------------------------- the signed-in person's access */

  // GET /api/access/me, asked once a page (asked again after a failure): { you: { email, role, label, portals },
  // canManage, portals, … }, or null when it could not be read
  var accessPromise = null;
  var knownAccess = null;   // the last answer, for what must be decided at once (the account menu)
  function access() {
    if (!accessPromise) {
      accessPromise = authedFetch('/api/access/me').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      accessPromise.then(function (a) { if (!a) accessPromise = null; else knownAccess = a; });
    }
    return accessPromise;
  }
  function booksOnly(a) { return !!(a && a.you && a.you.role === 'books'); }
  /* an answer of access() without Events (Books only included); an answer from before products: Events */
  function noEvents(a) {
    if (booksOnly(a)) return true;
    var list = a && a.you && a.you.products;
    return Array.isArray(list) && list.indexOf('events') === -1;
  }
  var BOOKS_ROLE_WORDS = { designer: 'Designer', content: 'Content editor' };
  /* the account menu's line: "Editor · every portal", "Viewer · ETCIO, ETHRWorld", "Books only · Designer" */
  function roleWords(a) {
    var you = a.you;
    if (booksOnly(a)) return (you.label || 'Books only') + (BOOKS_ROLE_WORDS[you.books] ? ' · ' + BOOKS_ROLE_WORDS[you.books] : '');
    var names = {};
    (a.portals || []).forEach(function (p) { names[p.slug] = p.name; });
    var every = (you.portals || []).indexOf('*') !== -1;
    return (you.label || you.role) + ' · ' + (every ? 'every portal' : (you.portals || []).map(function (p) { return names[p] || p; }).join(', '));
  }

  /* ---------------------------------------------------------------- where someone lands (Books only)
     The sign-in page sends everyone to `next` or the events list, except someone with Books only: always Books (a
     `next` inside Books kept). On any other CMS page — one a browser kept, which the server's gate never saw — they are
     sent there too (markRole). A CMS page is a page of the app's own (a top-level .html other than the sign-in page) or
     a preview; published sites, shared previews and the speaker and sponsor pages are not, and stay as for anyone. */
  var BOOKS_PAGE = '/books.html';
  var LISTING_PAGE = '/Event_Listing.html';
  function isBooksAddress(url) { return /^\/books\.html(?:[?#]|$)/.test(String(url || '')); }
  function landingFor(role, next, products) {
    var dest = next || LISTING_PAGE;
    if (role === 'books') return isBooksAddress(dest) ? dest : BOOKS_PAGE;
    /* products (Settings › Access): a next in one of them is kept, else their first product's page */
    if (!Array.isArray(products) || role === 'admin') return dest;
    var own = productOfUrl(dest);
    if (!own || products.indexOf(own) !== -1) return dest;
    var first = PRODUCT_IDS.filter(function (id) { return products.indexOf(id) !== -1; })[0];
    return first ? PRODUCT_HOME[first] : dest;
  }
  /* ---------------------------------------------------------------- the products this person may open
     Settings › Access gives each person some of four products (functions/lib/access-control.js PRODUCTS, same ids):
     the server refuses the rest; here the links to them are hidden on every page (PRODUCT_LINKS), a page of one goes
     to the person's first product (markRole), and the events side's sections are all off without Events. */
  var PRODUCT_IDS = ['events', 'speakers', 'sponsors', 'books'];
  var PRODUCT_NAMES = { events: 'Events', speakers: 'Speakers', sponsors: 'Sponsors', books: 'Books' };
  var PRODUCT_HOME = { events: LISTING_PAGE, speakers: '/people.html?kind=speakers', sponsors: '/people.html?kind=sponsors', books: BOOKS_PAGE };
  var PRODUCT_LINKS = {
    events: ['a[href*="Event_Listing.html"]'],
    speakers: ['a[href*="people.html"]:not([href*="kind=sponsors"])'],
    sponsors: ['a[href*="people.html"][href*="kind=sponsors"]'],
    books: ['a[href*="books.html"]']
  };
  /* the product an address belongs to (as the server's productOfPage): Books, the speaker or sponsor pages, Events
     for any other page of the app or a preview; null for anything else */
  function productOfUrl(url) {
    var m = /^(?:[a-z]+:\/\/[^\/]+)?(\/?[^?#]*)(\?[^#]*)?/i.exec(String(url || ''));
    if (!m) return null;
    var path = m[1].charAt(0) === '/' ? m[1] : '/' + m[1];
    if (path.indexOf('/preview/') === 0) return 'events';
    var page = /^\/([^\/]+\.html)$/.exec(path);
    if (!page || page[1] === 'index.html') return null;
    if (page[1] === 'books.html') return 'books';
    if (page[1] === 'people.html') return /(?:^|[?&])kind=sponsors(?:&|$)/.test((m[2] || '').slice(1)) ? 'sponsors' : 'speakers';
    return 'events';
  }
  var myProducts = null;
  function productOk(id) { return !myProducts || myProducts.indexOf(id) !== -1; }
  function applyProducts(a) {
    var you = a && a.you;
    if (!you) return;
    /* an answer from before products: Events, Speakers and Sponsors, and Books by its role */
    myProducts = you.role === 'admin' ? PRODUCT_IDS.slice()
      : Array.isArray(you.products) ? you.products.slice()
      : (you.role === 'books' ? [] : ['events', 'speakers', 'sponsors']).concat(you.books ? ['books'] : []);
    var off = PRODUCT_IDS.filter(function (id) { return !productOk(id); });
    document.documentElement.setAttribute('data-rv-noprod', off.join(' '));
    if (off.length && !document.getElementById('rv-noprod-style')) {
      var st = document.createElement('style');
      st.id = 'rv-noprod-style';
      st.textContent = PRODUCT_IDS.map(function (id) {
        var on = 'html[data-rv-noprod~="' + id + '"] ';
        return ['[data-needs-product~="' + id + '"]'].concat(PRODUCT_LINKS[id]).map(function (sel) { return on + sel; }).join(',\n') + '{display:none !important}';
      }).join('\n');
      document.head.appendChild(st);
    }
    try { document.dispatchEvent(new CustomEvent('rv-products', { detail: { products: myProducts.slice() } })); } catch (e) { /* an old browser: the page asks productOk itself */ }
  }
  function onCmsPage(pathname) {
    var p = String(pathname || '');
    if (p.indexOf('/preview/') === 0) return true;
    return /^\/[^\/]+\.html$/.test(p) && p !== '/index.html' && p !== BOOKS_PAGE;
  }
  function sendToBooks() {
    try { document.documentElement.style.visibility = 'hidden'; } catch (e) { /* no style: still leave */ }
    location.replace(BOOKS_PAGE);
  }
  // <html data-rv-role="viewer|editor|approver|admin"> on every CMS page, for pages that hide what a role cannot
  // do; and for a Viewer a small note that says so (the server refuses every change anyway)
  function markRole() {
    if (onSignInPage()) return;
    whenResolved().then(function () {
      if (!activeUser()) return;
      return access().then(function (a) {
        var role = a && a.you && a.you.role;
        if (!role) return;
        if (role === 'books' && onCmsPage(location.pathname)) return sendToBooks();
        applyProducts(a);
        /* a page of a product this person was not given (a browser kept it; the server sends it on as well) */
        var here = productOfUrl(location.pathname + location.search);
        if (here && !productOk(here)) {
          try { document.documentElement.style.visibility = 'hidden'; } catch (e) { /* no style: still leave */ }
          return location.replace(landingFor(role, '', myProducts));
        }
        document.documentElement.setAttribute('data-rv-role', role);
        applySections(a);
        if (role !== 'viewer' || document.getElementById('rv-view-only')) return;
        var note = document.createElement('div');
        note.id = 'rv-view-only';
        note.setAttribute('role', 'status');
        note.textContent = 'View only — you can look at everything here, but not change it. Ask an admin for Editor access.';
        note.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483000;max-width:calc(100vw - 32px);padding:8px 12px;border-radius:8px;' +
          'background:#1f2937;color:#fff;font:500 13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)';
        document.body.appendChild(note);
      });
    }).catch(noop);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', markRole);
  else markRole();

  /* ---------------------------------------------------------------- the parts of the app this person may open
     Settings › Access can give someone only some sections (functions/lib/access-control.js SECTIONS, same ids and
     names; the owner, 17 Nov 2026: share only some sections with the developers). The server refuses the rest
     (lib/http.js); here every page hides the links that lead to them — the event rail's items, the main pages'
     links — and covers a page that is not theirs. The event console (edit-event.html) keeps its own views to the
     sections allowed, with sectionOk() and the 'rv-sections' event. Until the access is known, everything shows. */
  var SECTION_LABELS = {
    dashboard: 'Dashboard', content: 'Content', speakers: 'Speakers', agenda: 'Agenda', sponsors: 'Sponsors',
    design: 'Site editor', payment: 'Payment', marketing: 'Promotions', audience: 'Reporting', activity: 'Activity log',
    settings: 'Settings', create: 'Create Event',
    'all-activity': 'Activity log (all events)', 'app-settings': 'Settings (access and approvals)', ai: 'ETB2B AI'
  };
  /* Every call to action that leads to a section or does its work (the owner, 17 Nov 2026: "If a section is not
     assigned then CTA of that will not be displayed to the user"), besides the rail's [data-section] items and
     anything marked data-needs-section: links by where they lead; the console's buttons by their route
     (data-goto, edit-event.html resolveRoute: audience/insights is the Dashboard, audience/payments Payment,
     settings/history the Activity log); the events list's row buttons (data-row-action); Create Event's unfinished
     drafts on the events list. */
  var SECTION_LINKS = {
    dashboard: ['a[href*="#dashboard"]', '[data-goto="dashboard"]', '[data-goto="audience/insights"]'],
    content: ['a[href*="#content/basics"]', 'a[href*="#content/gallery"]', 'a[href*="#content/faq"]', 'a[href*="#content/contact"]', 'a[href*="#content/testimonials"]',
      '[data-goto="content"]', '[data-goto^="content/basics"]', '[data-goto^="content/gallery"]', '[data-goto^="content/faq"]', '[data-goto^="content/contact"]', '[data-goto^="content/testimonials"]'],
    speakers: ['a[href*="#content/speakers"]', '[data-goto^="content/speakers"]'],
    agenda: ['a[href*="#content/agenda"]', '[data-goto^="content/agenda"]'],
    sponsors: ['a[href*="#content/sponsors"]', '[data-goto^="content/sponsors"]'],
    design: ['a[href*="custom_editor.html"]', 'a[href*="#design"]', '[data-goto^="design"]', '[data-row-action="edit"]', '[data-row-action="design"]'],
    payment: ['a[href*="#payment"]', '[data-goto^="payment"]', '[data-goto="audience/payments"]'],
    marketing: ['a[href*="marketing.html"]', 'a[href*="promo-mailer-studio.html"]', 'a[href*="promo-social-studio.html"]', 'a[href*="mailer-performance.html"]',
      '[data-goto^="marketing"]'],
    audience: ['a[href*="audience-registrations.html"]', '[data-goto^="audience"]:not([data-goto="audience/insights"]):not([data-goto="audience/payments"])',
      '[data-row-action="reports"]'],
    activity: ['a[href*="#activity"]', 'a[href*="#settings/history"]', '[data-goto="activity"]', '[data-goto="settings/history"]'],
    settings: ['a[href*="#settings/"]:not([href*="#settings/history"])', '[data-goto^="settings/"]:not([data-goto="settings/history"])'],
    create: ['a[href*="create-event.html"]', '[data-row-action="duplicate"]', '#create-drafts'],
    'all-activity': ['a[href*="activity-log.html"]'],
    'app-settings': ['a[href*="settings.html"]'],
    /* the assistant (the owner, 17 Nov 2026: "I want to show AI bot on access based"): its button and panel (the chat
       kit, .rvc), the editor's "AI | Myself" switch (a phone's only, since 12 Dec 2026) and its Redesign with AI */
    ai: ['.rvc', '#ed-mode-toggle', '[data-action="redesign-section"]', '.ai-live-tag']
  };
  /* the page itself, for the pages that are one section (the console's views are checked by the console) */
  var PAGE_SECTION = {
    'custom_editor.html': 'design', 'marketing.html': 'marketing', 'promo-mailer-studio.html': 'marketing',
    'promo-social-studio.html': 'marketing', 'mailer-performance.html': 'marketing',
    'audience-registrations.html': 'audience', 'create-event.html': 'create',
    'activity-log.html': 'all-activity', 'settings.html': 'app-settings'
  };
  /* the section a console route (edit-event.html: dashboard, content/<tab>, settings/<tab>, design, marketing,
     audience…) or an address belongs to, or null for one that is no section of its own */
  function sectionOfRoute(route) {
    var parts = String(route || '').replace(/^#/, '').split('/'), sec = parts[0], tab = parts[1] || '';
    if (sec === 'content') return { speakers: 'speakers', agenda: 'agenda', sponsors: 'sponsors' }[tab] || 'content';
    if (sec === 'audience') return tab === 'insights' ? 'dashboard' : (tab === 'payments' ? 'payment' : 'audience');
    if (sec === 'settings') return tab === 'history' ? 'activity' : 'settings';
    return { dashboard: 1, design: 1, marketing: 1, activity: 1, payment: 1 }[sec] ? sec : null;
  }
  function sectionOfUrl(url) {
    var m = /^(?:[a-z]+:\/\/[^\/]+)?\/?([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/i.exec(String(url || ''));
    if (!m) return null;
    var page = m[1].replace(/^.*\//, '');
    if (page === 'edit-event.html') return m[2] ? sectionOfRoute(m[2]) : null;
    return PAGE_SECTION[page] || null;
  }
  /* may this person follow that address (true for one that is no section's and no product's) */
  function urlOk(url) { var id = sectionOfUrl(url), p = productOfUrl(url); return (!id || sectionOk(id)) && (!p || productOk(p)); }
  /* the name of what an address leads to and this person was not given: the section, else the product */
  function labelOfUrl(url) {
    var id = sectionOfUrl(url);
    if (id && !sectionOk(id)) return SECTION_LABELS[id] || id;
    var p = productOfUrl(url);
    return p ? PRODUCT_NAMES[p] : (id ? SECTION_LABELS[id] || id : '');
  }
  var mySections = null;
  function sectionOk(id) {
    if (!mySections) return true;
    return mySections.indexOf('*') !== -1 || mySections.indexOf(id) !== -1;
  }
  function sectionCss() {
    return Object.keys(SECTION_LABELS).map(function (id) {
      var on = 'html[data-rv-nosec~="' + id + '"] ';
      return ['[data-section="' + id + '"]', '[data-needs-section~="' + id + '"]'].concat(SECTION_LINKS[id] || [])
        .map(function (sel) { return on + sel; }).join(',\n') + '{display:none !important}';
    }).join('\n') +
      /* the site editor keeps no room for an assistant column it does not show */
      '\nhtml[data-rv-nosec~="ai"].rvc-docked .ed-main{margin-right:0 !important}';
  }
  function coverPage(id) {
    if (document.getElementById('rv-no-section')) return;
    var box = document.createElement('div');
    box.id = 'rv-no-section';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'rv-no-section-t');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'background:rgba(15,23,42,.72);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif';
    var card = document.createElement('div');
    card.style.cssText = 'max-width:420px;width:100%;background:#fff;color:#111827;border-radius:12px;padding:24px;box-shadow:0 12px 40px rgba(0,0,0,.3)';
    var h = document.createElement('h2');
    h.id = 'rv-no-section-t';
    h.style.cssText = 'margin:0 0 8px;font-size:18px';
    h.textContent = (SECTION_LABELS[id] || 'This part') + ' is not in your access';
    var p = document.createElement('p');
    p.style.cssText = 'margin:0 0 18px;color:#374151';
    p.textContent = 'An admin has given you some parts of ETB2B EventSphere, and this is not one of them. Ask an admin if you need it.';
    var a = document.createElement('a');
    a.href = '/Event_Listing.html';
    a.textContent = 'Go to events';
    a.style.cssText = 'display:inline-block;background:#ED1A3B;color:#fff;text-decoration:none;font-weight:600;padding:9px 16px;border-radius:8px';
    card.appendChild(h); card.appendChild(p); card.appendChild(a);
    box.appendChild(card);
    document.body.appendChild(box);
    a.focus();
  }
  function applySections(a) {
    var you = a && a.you;
    if (!you) return;
    /* Books only, or anyone without Events, opens no section at all (the sections are Events' parts) */
    mySections = you.role === 'admin' ? ['*'] : noEvents(a) ? [] : (Array.isArray(you.sections) && you.sections.length ? you.sections : ['*']);
    var off = Object.keys(SECTION_LABELS).filter(function (id) { return !sectionOk(id); });
    document.documentElement.setAttribute('data-rv-nosec', off.join(' '));
    if (off.length && !document.getElementById('rv-nosec-style')) {
      var st = document.createElement('style');
      st.id = 'rv-nosec-style';
      st.textContent = sectionCss();
      document.head.appendChild(st);
    }
    try { document.dispatchEvent(new CustomEvent('rv-sections', { detail: { sections: mySections.slice() } })); } catch (e) { /* an old browser: the console asks sectionOk itself */ }
    var here = PAGE_SECTION[location.pathname.replace(/^.*\//, '')];
    if (here && !sectionOk(here)) coverPage(here);
  }

  window.RevampAuth = {
    authedFetch: authedFetch,
    access: access,
    sectionOk: sectionOk,
    sectionLabel: function (id) { return SECTION_LABELS[id] || id; },
    sectionOfUrl: sectionOfUrl,
    sectionOfRoute: sectionOfRoute,
    urlOk: urlOk,
    landingFor: landingFor,
    booksOnly: booksOnly,
    productOk: productOk,
    productOfUrl: productOfUrl,
    productLabel: function (id) { return PRODUCT_NAMES[id] || id; },
    labelOfUrl: labelOfUrl,
    signInWithGoogle: signInWithGoogle,
    signOutUser: signOutUser,
    signOutAndLeave: signOutAndLeave,
    redirectToSignIn: redirectToSignIn,
    recentlySentToSignIn: recentlySentToSignIn,
    getIdToken: getIdToken,
    whenResolved: whenResolved,
    currentUser: currentUserSync,
    onAuthChange: onAuthChange,
    ensureSession: ensureSession,
    mountAccountMenu: mountAccountMenu,
    isAllowedEmail: isAllowedEmail,
    allowedDomain: ALLOWED_DOMAIN
  };

  // start at once on every page that includes this file, so the __session cookie keeps being refreshed while
  // a CMS page is open (otherwise the server would bounce the next page load to sign-in after an hour)
  ready().catch(noop);

  /* Every "back to events"/"save and exit"-style link in the app is a plain <a class="back-btn" href="…">
     — a real page navigation the browser follows immediately, with no chance for anything here to run
     first. If the __session cookie happened to be stale at that exact moment, the server's own sign-in gate
     (functions/lib/access.js) would bounce an actually-signed-in user to the login page instead of where
     they meant to go. This intercepts exactly those links — not every link on the page, only ones already
     marked with this one shared class — refreshes the cookie first, then completes the same navigation.
     The refresh gets a second and a half at most: a slow or stuck token call must never hold a navigation.
     A user who isn't really signed in still correctly lands on login either way (ensureSession() rejects,
     the navigation still happens, and the server's gate makes the real call from there). */
  var BACK_LINK_WAIT_MS = 1500;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a.back-btn[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target && a.target !== '' && a.target !== '_self') return;
    e.preventDefault();
    var href = a.getAttribute('href');
    var gone = false;
    function go() {
      if (gone) return;
      gone = true;
      location.href = href;
    }
    ensureSession().then(go, go);
    setTimeout(go, BACK_LINK_WAIT_MS);
  });
})();
