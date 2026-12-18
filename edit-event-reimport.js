/* "Import the design again" in the event console (edit-event.html, on the Dashboard), for an event made from an
   imported design (a Lovable or Google AI Studio link): the latest version of the design is brought in from its link
   in one click — the page as it is now is kept, and "Put back the page from before" brings it back in one click.

   WHY (18 Dec 2026): the copier was improved, and moving CIO Annual Conclave 2027 onto the better import took a
   developer and a tool, then the owner opening the editor and pressing Save and Preview. Now the owner does it here;
   right after, the site editor builds the page from the new import and Preview shows it, with no further step.

   The server does the work (functions/lib/api-import.js, lib/import-replace.js):
     GET  /api/import-lovable/reimport?eventId=   the link and the pages kept      -> { imported, sourceUrl, kept }
     POST /api/import-lovable/reimport { eventId } brings the design in again (45–65 s) -> { templateId, importId, kept }
     POST /api/import-lovable/put-back { eventId, stamp }                          -> { templateId, version, kept }
   then the look check of the new import is asked for (POST /api/import-lovable/check), as Create Event does, and its
   answer shows in the site check above the console's view (edit-event-site-check.js).

   window.EditEventReimport.panel(ctx) -> the Dashboard's panel ('' for an event not made from an imported design)
   window.EditEventReimport.wire(ctx)   after the Dashboard is drawn
   Plain ES5; what comes from the server goes in through ctx.esc(). */
window.EditEventReimport = (function(){
  'use strict';

  var INFO = null;      // { id, loading, err, sourceUrl, kept: [{ stamp, keptAt, version }] }
  var BUSY = '';        // 'again' | 'back' while the server works

  function imported(ev){ return /^imported-/.test(String((ev && ev.templateId) || '')); }
  function C(){ return window.RevampCore; }
  function call(method, url, body){
    var opts = { method: method };
    if (body !== undefined) opts.body = JSON.stringify(body);
    return C().authedFetch(url, opts).then(function(res){
      return res.json().then(function(j){ return { ok: res.ok, body: j || {} }; }, function(){ return { ok: res.ok, body: {} }; });
    }).then(function(r){
      if (!r.ok) throw new Error(r.body.error || 'The server could not do this. Please try again.');
      return r.body;
    });
  }
  /* the link as people read it: no https://, no trailing / */
  function shortLink(url){ return String(url || '').replace(/^https?:\/\//i, '').replace(/\/$/, ''); }
  function when(ctx, iso){ return iso ? (ctx.fmtDT ? ctx.fmtDT(iso) : ctx.fmtDate(iso)) : 'before'; }

  /* the answer redraws the Dashboard only while it is on screen (another tab may have a form open) */
  function onDashboard(){ var r = String(location.hash || '').replace(/^#/, '').split('?')[0]; return !r || r === 'dashboard'; }
  function redraw(ctx){ if (onDashboard()) ctx.render(); }

  function load(ctx){
    var id = ctx.EV.id;
    INFO = { id: id, loading: true, kept: [] };
    call('GET', '/api/import-lovable/reimport?eventId=' + encodeURIComponent(id)).then(function(r){
      if (!INFO || INFO.id !== id) return;
      INFO = { id: id, loading: false, sourceUrl: r.sourceUrl || '', fromFile: !!r.fromFile, kept: Array.isArray(r.kept) ? r.kept : [] };
      redraw(ctx);
    }, function(err){
      if (!INFO || INFO.id !== id) return;
      INFO = { id: id, loading: false, err: err.message, kept: [] };
      redraw(ctx);
    });
  }

  function panel(ctx){
    var e = ctx.EV, esc = ctx.esc;
    if (!imported(e)) return '';
    var info = INFO && INFO.id === e.id ? INFO : null;
    var body;
    if (!info || info.loading) body = '<p class="dash-muted">Loading…</p>';
    else if (info.err) body = '<p class="dash-muted" role="alert">' + esc(info.err) + '</p>';
    else {
      var last = info.kept[0];
      body = (info.sourceUrl
          ? '<p style="margin:0 0 10px;font-size:13px">Imported from <a href="' + esc(info.sourceUrl) + '" target="_blank" rel="noopener">' + esc(shortLink(info.sourceUrl)) + '</a>. ' +
            'Changed it there? Bring in the latest version.</p>'
          : info.fromFile
            ? '<p class="dash-muted" style="margin:0 0 10px">This design was imported from a file. To bring in a changed version, import the new file from Create Event (Import a design).</p>'
            : '<p class="dash-muted" style="margin:0 0 10px">The link this design was imported from is not known, so it cannot be imported again.</p>') +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
          (info.sourceUrl ? '<button class="btn btn-secondary btn-sm" type="button" id="ri-again"' + (BUSY ? ' disabled' : '') + '>' +
            (BUSY === 'again' ? 'Importing… about a minute' : 'Import the design again') + '</button>' : '') +
          (last ? '<button class="btn btn-ghost btn-sm" type="button" id="ri-back"' + (BUSY ? ' disabled' : '') + '>' +
            (BUSY === 'back' ? 'Putting it back…' : 'Put back the page from ' + esc(when(ctx, last.keptAt))) + '</button>' : '') +
        '</div>';
    }
    return ctx.panel('Imported design', '', '<div id="ri-root" aria-live="polite">' + body + '</div>');
  }

  /* the console's copy of the event follows: the editor opens on the new import (editorUrl reads templateId) */
  function settle(ctx, templateId){
    if (templateId) ctx.EV.templateId = templateId;
    var again = typeof ctx.refreshState === 'function' ? ctx.refreshState() : null;
    if (window.RevampSiteCheck) window.RevampSiteCheck.reload();
    load(ctx);
    return again;
  }

  function confirmAgain(ctx){
    var e = ctx.EV, esc = ctx.esc, url = INFO && INFO.sourceUrl;
    if (!url || BUSY || typeof ctx.openModal !== 'function') return;
    var m = ctx.openModal(
      '<div class="modal-head"><h3>Import the design again?</h3></div>' +
      '<div class="modal-body"><div class="confirm-msg">' +
        '<p>This brings in the latest version of the design from <b>' + esc(shortLink(url)) + '</b>.</p>' +
        '<ul style="margin:8px 0 0;padding-left:18px">' +
          '<li>The page as it is now is kept. You can put it back in one click.</li>' +
          '<li>Changes made in the site editor since the design was imported are replaced.</li>' +
          (e.published ? '<li>Your live site stays as it is until you publish again.</li>' : '') +
        '</ul>' +
        '<p class="dash-muted" id="ri-wait" style="margin-top:10px">It takes about a minute.</p>' +
      '</div></div>' +
      '<div class="modal-foot">' +
        '<span class="modal-err" id="ri-err" role="alert"></span>' +
        '<button class="btn btn-secondary" type="button" id="ri-no" data-close>Cancel</button>' +
        '<button class="btn btn-primary" type="button" id="ri-yes">Import again</button>' +
      '</div>',
      { style: 'width:min(460px,100%)', initialFocus: '#ri-no' });
    var yes = ctx.$('ri-yes');
    yes.onclick = function(){
      ctx.$('ri-err').textContent = '';
      var wait = ctx.$('ri-wait');
      if (wait) wait.textContent = 'Bringing in the design… this takes about a minute. Please keep this page open.';
      m.busy(true, yes, 'Importing…');
      BUSY = 'again';
      var id = e.id;
      call('POST', '/api/import-lovable/reimport', { eventId: id }).then(function(r){
        BUSY = '';
        m.close();
        if (!ctx.EV || ctx.EV.id !== id) return;
        ctx.toast('The design was imported again. The site editor and Preview now show it — save in the editor, then publish when you are ready.');
        settle(ctx, r.templateId);
        /* does the copy look like the original? — the site check above shows the answer when it is in */
        if (r.importId) call('POST', '/api/import-lovable/check', { importId: r.importId, eventId: id }).then(function(){
          if (window.RevampSiteCheck) window.RevampSiteCheck.reload();
        }, function(){ /* the site check starts it again on the next visit */ });
      }, function(err){
        BUSY = '';
        m.busy(false, yes);
        if (wait) wait.textContent = 'It takes about a minute.';
        ctx.$('ri-err').textContent = err.message;
      });
    };
  }

  function confirmBack(ctx){
    var e = ctx.EV, esc = ctx.esc, last = INFO && INFO.kept && INFO.kept[0];
    if (!last || BUSY || typeof ctx.openModal !== 'function') return;
    var m = ctx.openModal(
      '<div class="modal-head"><h3>Put back the page from before?</h3></div>' +
      '<div class="modal-body"><div class="confirm-msg">' +
        '<p>The page as it was on ' + esc(when(ctx, last.keptAt)) + (last.version ? ' (version ' + esc(String(last.version)) + ')' : '') +
          ' comes back in the site editor and Preview.</p>' +
        '<p style="margin-top:8px">What the site has now is kept too, so nothing is lost.' + (e.published ? ' Your live site stays as it is until you publish again.' : '') + '</p>' +
      '</div></div>' +
      '<div class="modal-foot">' +
        '<span class="modal-err" id="ri-err" role="alert"></span>' +
        '<button class="btn btn-secondary" type="button" id="ri-no" data-close>Cancel</button>' +
        '<button class="btn btn-primary" type="button" id="ri-yes">Put it back</button>' +
      '</div>',
      { style: 'width:min(440px,100%)', initialFocus: '#ri-no' });
    var yes = ctx.$('ri-yes');
    yes.onclick = function(){
      ctx.$('ri-err').textContent = '';
      m.busy(true, yes, 'Putting it back…');
      BUSY = 'back';
      var id = e.id;
      call('POST', '/api/import-lovable/put-back', { eventId: id, stamp: last.stamp }).then(function(r){
        BUSY = '';
        m.close();
        if (!ctx.EV || ctx.EV.id !== id) return;
        ctx.toast('The page from before is back in the site editor and Preview.');
        settle(ctx, r.templateId);
      }, function(err){
        BUSY = '';
        m.busy(false, yes);
        ctx.$('ri-err').textContent = err.message;
      });
    };
  }

  function wire(ctx){
    if (!imported(ctx.EV)) return;
    if (!INFO || INFO.id !== ctx.EV.id) load(ctx);
    var again = ctx.$('ri-again'), back = ctx.$('ri-back');
    if (again) again.onclick = function(){ confirmAgain(ctx); };
    if (back) back.onclick = function(){ confirmBack(ctx); };
  }

  return { panel: panel, wire: wire };
})();
