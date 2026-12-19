/* Template-mode editor UI (custom_editor.html?template=<id>).

   custom_editor.html's own selection/toolbar/Design-panel code works directly on a same-document demo
   site and has no concept of an iframe. RevampCanvas (editor-canvas.js) mounts a real template into an
   iframe instead, so this file owns everything that's genuinely different in template mode: selection +
   a trimmed floating toolbar (text/button/image — the core actions only; typography/border/schedule/AI
   popovers stay demo-only for now), section tools (duplicate/hide/delete, add from the template's own
   library, repeat-item add/remove, accordion open-to-edit), persistence + undo/redo via RevampStore +
   canvas.snapshot()/restore(), device switching, preview and publish.

   window.RevampTemplateUI = { open(frameEl, where, host) }
     where: { eventId, templateId } as the address bar has them. The event decides which site opens: it is
            fetched first, and the template in the address only counts when the event has none of its own.
            With no event id the template opens as a preview: nothing is saved and there is no Publish.
     host:  { escHtml, showToast, showNotice, clearNotice, openDialog } — the page's own feedback helpers
            (custom_editor.html) — and onEvent(event), called once the event is known to exist;
            genericCss() — the CSS of the editor's generic section designs; pickSection(afterEl) — opens the
            section picker; onSectionsChanged() — called whenever the list of sections, or which one is
            selected, may have changed; closeFloating() — closes the page's open menus and pop-overs, called on a
            press on the canvas.
     Resolves true once the site is on the canvas, false when a lasting message is shown in its place.
   Sections, for the page's side panels (every change is one undo step):
     listSections() -> [{ el, key, type, name, hidden, pinned, canMoveUp, canMoveDown, bound, current }] in page order
     librarySections() -> [{ id, name, snippet, onPage }] the site's own sections that can be added again
     sectionPreviewDoc(spec) -> a whole small page showing a section before it is added (Add section's pictures), '' when it cannot be drawn
     selectSection(el), moveSection(el, toIndex), setHidden(el, hide), duplicateSection(el), deleteSection(el)
     (asks first), renameSection(el, name), insertSection({ libraryId } | { name, html, plain }, afterEl)
     addBlock(kind, opts) adds a heading / text / button / image / divider / spacer / form / countdown / video / map /
     share where the selection is
     (a form: opts.formId, else the owner picks one; opts.section to add to another section than the selected one).
   Forms (editor-forms.js has the event's forms): formsChanged(), onFormsChange(fn), unlinkForm(formId),
     placeFormSection(formId, afterEl), revealElement(el).
   Design, for the page's Design panel and style toolbar (every change is one undo step):
     getDesign(key), setDesign(key, value) -> false (and says why) when the site has nothing for that setting
     to act on; designOptions() -> { swatches, fonts: [{ label, stack }], unsupported: { key: reason } };
     checkImageUrl(url) -> Promise<{ url } | { error }> for a picture given by its address.
     selectedStyle() -> { fontFamily, fontSize, fontWeight, color } of the selected text or button, or null;
     styleSelected({ fontFamily, fontSize, fontWeight, color }) restyles that one element.
     host.onDesignChange() is called whenever the design shown by those may have changed, and
     host.onSelectionChange({ kind, canStyle } | null) whenever another element, or none, is selected;
     host.styleSelection(button) opens the selected text's own font, size, weight and color under the "Aa" of its
     toolbar (UX-075).
   Internal pages (templates/_shared/rv-pages.js): a site whose page carries <meta name="rv-pages"> has a page
   switcher in the top bar; the canvas shows one page at a time (the top bar and footer on every page), the
   section list, moves and the section picker work on the page shown, and a section added there is on that page.
   pages() -> [{ slug, title }], currentPage() -> slug | "home", showPage(slug). Saving keeps one document.
   Pages by hand (editor-pages.js), from the menu of the page switcher: canEditPages(), addPage(name),
   renamePage(slug, name), removePage(slug) -> { page } | { error } — each one undo step.
   flush() records an edit that is still pending (text being typed, a slider still moving).
   leave(url) is how the page is left for another one: what is pending is recorded first.
   handoffFor(eventId) is the Create Event hand-off waiting in this browser, when it belongs to that event.
   Also: hasAiProvenance(), aiProvenanceSections(), setAiMarkers(show) — custom_editor.html's AI-provenance
   badge toggle and publish-review gate read/drive these; see "AI-provenance badges" below.
   ETB2B AI, RevampTemplateUI.chat: the editor's half of the one ETB2B AI panel every console page has. The panel
   itself (etb2b-chat.js, mounted by etb2b-assistant.js) is drawn by editor-chat-client.js, which hands this file a
   "view" to draw into. What a change is — the request, applying it on the canvas, its checkpoint and its Undo —
   stays here, so the canvas, with its undo stack, Save and Publish, is still the one copy of the page.
     attachView(view)    until a view is attached, what the chat would draw is dropped (said once in the console)
     ready() -> Promise  settles once the site is on the canvas for the first time
     send(text, o) -> Promise<{ kind, turnId, status }>   o: { attachments: [url], documents: [ai-docs wire], focus (null: none; left out:
                         what is selected), handedFrom, sentAt }; kind: edit | reply | undo | handoff | stopped.
                         Rejects with an Error { status, code, retryable } when no usable answer came; the view's
                         owner words it.
     stop()              Stop: while waiting, the answer is not used; while applying, no further step is started
     busy()              a message is being answered or a change applied
     undoLast() -> Promise<{ ok, why }>   the newest change of ETB2B AI that is still on the page
     undoHandle(turnId) -> fn | null   that turn's change's own Undo handler, while it is on the page (a shortcut's steps)
     focus() -> { sectionId, name, element?, slot? } | null   what is selected and goes with the next message;
     onFocusChange(fn); clearFocus() — the "Selected" chip's ×: sent without it until something else is selected
     attach(files) -> Promise<number>   pictures uploaded the editor's own way (RevampCore.uploadImage, 'media')
     offerPicture(url, quiet) -> bool   a picture already stored with the event, put in the tray
     replayTurn(turn) -> bool, loadHistory(writer) -> Promise   the event's conversation, read back
     onAiChange(fn)      fn({ key, name, peekFn }) once a change is on the canvas; a promise it returns is waited
                         for (at most 10 s) before the card says Done, so Done is said once the change shows
     eventName()
   view: { ai(text, { error, at }) -> an element inside the answer, for pictures and the change's card;
           user(text, { at, context, pictures }) (a turn read back: a new message is drawn by the panel itself);
           divider(label); thread() -> the conversation's scroller; status('ready' | 'thinking' | 'working', text);
           addAttachment(url, name) -> bool; focusInput(); reveal(node); markUndone(fn); show(key);
           goTo(host, target, text) } */
(function () {
  'use strict';

  var canvas = null, host = null, templateId = null, eventId = null, storeKey = null, sourceDraftId = null;
  var frame = null;
  var urlTemplateId = '', currentEvent = null, pageWired = false;
  /* Bump this whenever a fix changes what "correctly filled" means for a generated template's local
     snapshot (e.g. the templates/_shared/template-loader.js tagSection() fix: every data-rv-section attr
     was silently never added for any library-section-based template, so RevampFill.apply() was a no-op on
     every Generate-from-Brief event, EVER — including the very first fill, which still got saved as a
     "successfully seeded" (real sourceDraftId recorded) local snapshot). resolveInitialContent()'s
     authoritative-draftId check alone can't catch that case: the draftId genuinely matches, the snapshot
     really was seeded from the real draft, the FILL that ran against it was just broken at the time. A
     locally-cached snapshot only skips re-fetching the server's draft when its own recorded fillVersion
     also matches this constant; anything older (or never set, i.e. every snapshot that predates this
     version-stamp existing at all) is treated the same as "never successfully seeded", forcing one real
     re-fetch-and-refill — same self-healing idea as the sourceDraftId check, one layer more precise. */
  var FILL_LOGIC_VERSION = 2;
  var undoStack = [], undoPtr = -1, commitTimer = null;
  var typingTimer = null, typingPtr = -1;     // the undo step the text being typed is recorded in (-1: none yet)
  var selectedEl = null, activeSectionEl = null, editingEl = null;
  var groupSel = [];            // two or more things selected together (Shift / Cmd / Ctrl-click), selectedEl the last
  var selToolbar = null, secToolbar = null, selWatch = null, rzHandles = [];
  var mountOpts = null, remounting = false, deviceName = 'desktop', aiMarkersOn = false;

  function showToast(msg, opts) { return host && host.showToast ? host.showToast(msg, opts) : null; }
  /* A failure in words for the person at the screen (UX-008): a server fault or a lost connection is said the
     console's way (RevampCore.errText: "Something went wrong on our side…", never "Internal error: Firestore
     DEADLINE_EXCEEDED"), and a refused session as "sign in again, then try once more" (UX-013). A refusal made
     here in the page has no status and is said as it is. */
  function whyNot(err) {
    if (err && (typeof err.status === 'number' || err.code === 'revamp/signed-out') && window.RevampCore && RevampCore.errText) {
      if (err.status >= 500 && window.console) console.error('[editor] request failed:', err);
      return RevampCore.errText(err);
    }
    return err && err.message ? err.message : 'please try again.';
  }
  function showNotice(id, opts) { if (host && host.showNotice) host.showNotice(id, opts); }
  function clearNotice(id) { if (host && host.clearNotice) host.clearNotice(id); }
  /* A read of /api while the site opens, through the shared signed-in fetch (ED-041): a fresh token, one retry on a
     refused one, then the "signed out" box over the page — never a bare fetch that only has the cookie. Resolves the
     Response; rejects when nobody is signed in. */
  function apiGet(url) {
    if (!window.RevampAuth || typeof RevampAuth.authedFetch !== 'function') {
      var err = new Error('You are not signed in.');
      err.status = 401;
      return Promise.reject(err);
    }
    return Promise.resolve(RevampAuth.authedFetch(url));
  }
  function escHtml(s) { return host && host.escHtml ? host.escHtml(s) : String(s == null ? '' : s); }
  function sectionsChanged() {
    /* the page list may have changed with the page (Undo of "Add a page", a version opened): the switcher and the
       page shown follow it */
    if (canvas && !remounting) showPage(currentPage, true);
    notifyFocus(); if (host && host.onSectionsChanged) host.onSectionsChanged();
    repositionToolbars();          // the "+ Add section" between the sections follows the list (placeAddGaps)
  }
  function designChanged() { if (host && host.onDesignChange) host.onDesignChange(); }
  /* the page itself changed (a new undo step, an undo / redo, a canvas put back): editor-ai-mode.js redraws
     its live view from it — see onChange() */
  var changeListeners = [];
  function pageChanged() {
    // the design's samples still on the page, outlined by the check's own rule (NEW-3): a step back or forward too
    if (canvas && canvas.doc && !remounting) markTemplateSamples();
    drawFormPreviews(true);
    drawEmptyNotes();
    // the AI pills are the editor's drawing too: a section put back by Undo gets its pill again (UX-104)
    if (aiMarkersOn) renderAiProvenanceBadges();
    drawHeroVideo();
    previewNav();
    changeListeners.forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } });
  }
  /* The ET bar's menu on the canvas shows the links visitors will get, in their order (UX-088). The site's runtime
     leaves out a link to a section that is hidden, deleted, empty or on another page and orders the links as the
     sections are ordered, but only on the live page and the preview: while editing it changes nothing, so the canvas
     kept every link in the order it was saved with. Here the runtime's own rule (RevampSections.navPlan, read-only)
     says which links stay and in what order, with the editor's own idea of a hidden section (it is still on the
     canvas, as a slim bar), and a rule of the editor's own puts the menu in that order: a <style data-rv-editor>
     that is never saved (editor-canvas.js serialize drops it) and is in no snapshot (it lives in <head>). */
  function shownToVisitors(el) {
    if (el.hidden || el.closest('.is-hidden-sec, [data-rv-empty]')) return false;
    return canvas.win.getComputedStyle(el).display !== 'none';
  }
  function previewNav() {
    if (!canvas || remounting || !canvas.doc) return;
    var doc = canvas.doc, rs = canvas.win && canvas.win.RevampSections, css = [];
    if (rs && typeof rs.navPlan === 'function') {
      Array.prototype.forEach.call(doc.querySelectorAll('[data-rv-etnav]'), function (root) {
        var list = root.querySelector('.rv-etnav-list');
        if (!list) return;
        var plan;
        try { plan = rs.navPlan(root, shownToVisitors); } catch (err) { if (window.console) console.error(err); return; }
        var lis = Array.prototype.slice.call(list.children);
        var order = plan.targets.map(function (t) { return lis.indexOf(t.li); }).concat(plan.forms.map(function (li) { return lis.indexOf(li); }));
        var sec = root.closest('[data-rv-section][data-rv-key]');
        var sel = (sec ? '[data-rv-key="' + sec.getAttribute('data-rv-key').replace(/["\\]/g, '\\$&') + '"] ' : '') + '.rv-etnav-list';
        css.push(editorPolish.navRule(sel, lis.length, order));
      });
    }
    var st = doc.getElementById('rv-editor-nav-preview'), text = css.join('\n');
    if (!text) { if (st) st.parentNode.removeChild(st); return; }
    if (!st) {
      st = doc.createElement('style');
      st.id = 'rv-editor-nav-preview';
      st.setAttribute('data-rv-editor', '');
      (doc.head || doc.documentElement).appendChild(st);
    }
    if (st.textContent !== text) st.textContent = text;
  }

  /* An embedded form shows a preview of its fields on the canvas (editor-forms.js). A page put back from an undo
     step, or a block just added, has none yet: missingOnly draws only those. The preview is never part of a
     snapshot (editor-canvas.js nodeHtml), so drawing it changes nothing that is recorded. */
  function drawFormPreviews(missingOnly) {
    if (!canvas || remounting || !window.RevampEditorForms) return;
    try { RevampEditorForms.drawPreviews(canvas.doc, missingOnly ? { missingOnly: true } : null); } catch (err) { if (window.console) console.error(err); }
  }
  /* The event's banner video (Design › Banner video, hero-video-ui.js): its still picture with a "Video
     background" badge on the canvas's banner. Like a form's preview it is the editor's own (data-rv-editor, never
     saved, never in a snapshot), so drawing it again after every change records nothing; nothing plays while
     editing. heroVideoChanged(hv) is called by the Design panel after each save: the canvas and the "Edit with
     AI" live view (which asks the server, where the video is put on the page) show it at once. A still of the
     video's own hides the banner's picture from every visitor, so the design's sample picture there stops being
     outlined and counted, and is again once the still or the video is gone (markTemplateSamples, A1-01). */
  var heroVideo = null;
  function drawHeroVideo() {
    if (!canvas || remounting || !window.RevampHeroVideoUI) return;
    try { RevampHeroVideoUI.drawCanvas(canvas.doc, heroVideo); } catch (err) { if (window.console) console.error(err); }
  }
  function heroVideoChanged(hv) {
    heroVideo = hv || null;
    drawHeroVideo();
    // before the line above the page and the first steps count them again (editor-start.js listens)
    if (canvas && canvas.doc && !remounting) markTemplateSamples();
    changeListeners.forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } });
  }
  /* the event's forms changed (made, edited, deleted — in the Forms panel or by the AI): the live view of
     "Edit with AI" draws the page again with them (editor-ai-mode.js) */
  var formsListeners = [];
  function formsChanged() {
    drawFormPreviews(false);
    formsListeners.forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } });
  }
  function formsApi() { return window.RevampEditorForms || null; }
  function formName(id) { var f = formsApi() && formsApi().get(id); return f ? f.name : ''; }
  // what canvas.restore() and createGenericSection() build the generic sections' CSS from
  function restoreOpts() { return { siteCss: host && host.genericCss ? host.genericCss() : '' }; }

  /* ---------- opening ----------
     The local copy is kept under site:<event id>:<template id> — the same key whichever link opened the
     editor (a creation redirect carries ?slug=, every other link ?event=).

     A second Generate-from-Brief run for the same event carries a new &draft=<id>; resolveInitialContent()
     compares it with the run that last wrote the local copy (sourceDraftId) and lets the new draft win. */
  var HANDOFF_KEY = 'revamp.editor.handoff.v1';
  var LISTING_URL = 'Event_Listing.html';
  function eventUrl() { return 'edit-event.html?event=' + encodeURIComponent(eventId); }
  function fromCreate() { return new URLSearchParams(location.search).get('from') === 'create'; }

  function open(frameEl, where, hostApi) {
    host = hostApi; frame = frameEl;
    eventId = (where && where.eventId) || '';
    urlTemplateId = (where && where.templateId) || '';
    return start();
  }

  function start() {
    clearLoadError();
    setOpening('Loading the event…');
    if (!eventId) { currentEvent = null; return boot(urlTemplateId); }
    prefetchApproval();
    // the event first: on a connection that sends six requests at a time, it is not kept waiting behind the lists
    var eventAsk = RevampCore.fetchEvent(eventId);
    warmOpening();
    return eventAsk.then(function (ev) {
      currentEvent = ev;
      heroVideo = ev.heroVideo || null;
      renderTopbar();
      if (host.onEvent) host.onEvent(ev);
      var tplId = (ev.site && ev.site.templateId) || ev.templateId || urlTemplateId;
      if (!tplId) { showLoadError(noSiteError()); return false; }
      /* a site ETB2B AI's first pipeline made cannot be built here: said, with the way forward (BE-035) */
      if (earlierAiSite(ev, tplId)) { showLoadError(earlierSiteSpec(ev)); return false; }
      if (tplId !== urlTemplateId) {
        /* the address names another site than the event's own, or none (the event rail's Design link carries only
           the event, so the console is not loaded first just to look it up — UX-077): the address is put right in
           place and the site opens at once, without loading this page, and the event, a second time */
        try {
          var url = new URL(location.href);
          url.searchParams.set('template', tplId);
          history.replaceState(history.state, '', url.href);
        } catch (e) { /* the address stays as it was; the event's own site opens either way */ }
        urlTemplateId = tplId;
      }
      return boot(tplId);
    }, function (err) {
      if (window.console) console.error(err);
      renderTopbar();
      showLoadError(eventLoadError(err));
      return false;
    });
  }

  /* ---------- everything the opening reads, asked for at once (12 Dec 2026) ----------
     The opening used to ask in six turns, each waiting for the one before: the event, the site's template, its
     sections, the saved version, the generation, Content's lists (18 to 36 s on a real site). They only need the
     event's id, so they are all asked for as the event is, and each step takes its answer when it gets there:
     the same answers, read by the same code, a few seconds earlier. Only while the site opens: anything read later
     (a remount, "Try again", a records change) is asked for afresh (edit-event-core.js openingAsk). */
  var WARM_SUBS = ['speakers', 'partners', 'sessions', 'agenda-groups', 'faqs', 'contacts', 'gallery'];
  function tplMemoKey() { return 'rv.site.tpl:' + eventId; }
  function warmOpening() {
    if (!eventId || !window.RevampCore) return;
    var known = '';
    try { known = localStorage.getItem(tplMemoKey()) || ''; } catch (e) { /* asked for in its turn */ }
    // the site this event opened as last time in this browser: its template and sections are on their way
    if (/^gen-/.test(known) && window.RevampTemplates && RevampTemplates.prefetch && !fromCreate()) RevampTemplates.prefetch(known);
    // the saved site and Content's lists: RevampCore.fetchSite and fetchSub answer from these while the site opens
    if (RevampCore.openingAsk) RevampCore.openingAsk(eventId, WARM_SUBS);
  }

  function boot(tplId) {
    templateId = tplId;
    if (eventId && tplId) { try { localStorage.setItem(tplMemoKey(), tplId); } catch (e) { /* not kept: the next opening asks in turn */ } }
    storeKey = eventId ? 'site:' + eventId + ':' + tplId : null;      // a template preview keeps nothing

    /* a section order chosen in Create Event has to be known before mount(): the order is part of the page
       the iframe loads, not something RevampFill.apply() can change afterwards */
    var earlyDraft = fromCreate() ? readHandoffDraft() : null;

    mountOpts = { sectionOrder: earlyDraft && earlyDraft.sectionOrder };
    setOpening('Loading the site…');
    return RevampCanvas.mount(frame, templateId, mountOpts).then(function (c) {
      canvas = c;
      setOpening('Opening the latest version…');
      return resolveInitialContent();
    }).then(function () {
      noteOpening();
      // real Content-tab data (speakers/partners/faq/contacts/glimpses) overlaid on top of whatever base
      // content resolveInitialContent() just settled on — see applySubcollectionOverlay()'s own comment.
      setOpening('Adding your Content-tab records…');
      var seen = recordsSeen(), was = undoStack[undoPtr];
      return applySubcollectionOverlay().then(function () {
        // the opening is over: every later read of the saved site or of Content asks afresh
        if (window.RevampCore && RevampCore.openingDone) RevampCore.openingDone();
        // named only when a visitor would see it: a page the records left as its saved version has nothing to name (drawRecords)
        if (canvas && was && !canvas.sameSnapshot(undoStack[undoPtr], was) && !(savedMark && savedMark.hash === snapHash(undoStack[undoPtr]))) {
          // a section added for the records first, in the words the line above the page uses (NEW-1)
          if (addedAtOpening.length) noteAuto([addedPhrase(addedAtOpening)]);
          noteAuto(recordsNamed(seen));
        }
      });
    }).then(function () {
      if (!pageWired) {
        buildToolbars();
        wireGlobalKeys();
        wireLeaving();
        chatSeamReady();
        pageWired = true;
      }
      wireCanvasEvents();
      /* a page saved before its look last changed carries the ET logo in the right version from now on —
         checked again once the page has laid out (the nav's row is measured) */
      /* what the editor puts right by itself (the ET logo's version, heading sizes) is part of the page as it opened,
         named in the chip and saved apart from the person's changes (bakeAuto, UX-076); never while ETB2B AI is
         applying a change, when the page holds half of it */
      var putRight = [];
      if (syncEtLogos()) putRight.push('the portal\u2019s logo and menu');
      if (calmHeadings()) putRight.push('heading sizes');
      if (phoneSafeSizes()) putRight.push('text sizes on phones');
      if (putRight.length) bakeAuto(putRight);
      [400, 1500].forEach(function (ms) { setTimeout(function () { if (canvas && !remounting && !aiWorking && syncEtLogos()) bakeAuto(['the portal\u2019s logo and menu']); }, ms); });
      /* opened from the preview's "Apply in editor": that theme */
      var askedTheme = new URLSearchParams(location.search).get('theme');
      var ti = themesInfo();
      if (askedTheme && ti && ti.current !== askedTheme) setTimeout(function () { applyTheme(askedTheme); }, 600);
      /* the section edges this site is kept in, shown on the canvas; or the ones the preview's "Apply in editor" asked for */
      var askedEdges = new URLSearchParams(location.search).get('edges');
      showSectionEdges(savedSectionEdges());
      if ((askedEdges === 'smooth' || askedEdges === 'sharp') && sectionEdgesInfo() && askedEdges !== savedSectionEdges()) {
        setTimeout(function () { applySectionEdges(askedEdges); }, 700);
      }
      updateHistoryButtons();
      renderTopbar();
      sectionsChanged();
      designChanged();
      drawFormPreviews(false);
      drawEmptyNotes();
      // the design's samples still on the page, whichever copy opened (the mark is in no snapshot): NEW-3
      markTemplateSamples();
      drawHeroVideo();
      previewNav();
      /* Preview and Publish stay disabled until the site is mounted AND filled: pressed any earlier they
         would capture the template's own placeholder text. With no event there is nothing to publish to. */
      document.getElementById('btn-publish').hidden = !eventId;
      document.getElementById('btn-publish').disabled = !eventId;
      document.getElementById('btn-preview').disabled = false;
      settleAuto();
      loadSiteInfo().then(saveFirstVersion);
      ownerLogoOffer();
      logoUnitNotice();
      heroPictureNotice();
      setOpening(null);
      focusAskedSection();
      /* ETB2B AI's hero picture, last: the event's records are part of the first step by now (drawRecords bakes
         them into it), so the picture's own step, and its Undo, hold the picture alone */
      if (pendingAiHero) { var heroDraft = pendingAiHero; pendingAiHero = null; applyAiHero(heroDraft); }
      bootDone = true;
      return true;
    }).catch(function (err) {
      if (window.console) console.error(err);
      if (canvas) { canvas.destroy(); canvas = null; }
      showLoadError(siteLoadError(err));
      return false;
    });
  }

  /* Opened from the event console at one of the site's sections (edit-event.html editorAt: "Open “Previous Edition
     Speakers” in the site editor", UX-067): that section, selected and scrolled into view once the page has laid out.
     ?section= names its key (data-rv-key) or its id; one the page does not have opens the editor as usual. */
  function focusAskedSection() {
    var asked = new URLSearchParams(location.search).get('section');
    if (!asked || !canvas) return;
    var sec = canvas.sections().filter(function (el) {
      return el.getAttribute('data-rv-key') === asked || el.getAttribute('data-rv-section') === asked;
    })[0];
    if (sec) setTimeout(function () { if (isLive(sec)) selectSection(sec); }, 400);
  }
  /* ---------- while the site opens (UX-077) ----------
     Until the site is on the canvas, filled with the event's own content, the canvas says so — the event's name
     and the step under way (#stage-loading in custom_editor.html) — and the editor's tools wait, marked unavailable
     (the page's own handlers check data-opening). step: the line under way; null once it is over either way (the
     site is open, or a lasting message stands in its place). */
  function setOpening(step) {
    var on = step !== null && step !== undefined;
    var root = document.querySelector('.ed'), main = document.querySelector('.ed-main'), box = document.getElementById('stage-loading');
    if (root) { if (on) root.setAttribute('data-opening', ''); else root.removeAttribute('data-opening'); }
    if (main) { if (on) main.setAttribute('aria-busy', 'true'); else main.removeAttribute('aria-busy'); }
    Array.prototype.forEach.call(document.querySelectorAll('.ed-rail button'), function (b) {
      if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    });
    if (!box) return;
    box.hidden = !on;
    if (!on) return;
    var title = document.getElementById('stage-loading-title'), line = document.getElementById('stage-loading-step');
    var name = currentEvent && currentEvent.name;
    if (title) title.textContent = name ? 'Opening ' + name + '…' : eventId ? 'Opening the site…' : 'Opening the design…';
    if (line) line.textContent = step;
  }
  /* Who approves, which version is live and what waits for approval (GET /api/event/approval): asked as the editor
     opens, beside the event and the site, not after everything else — the Save button and the state chip beside it
     come with the site (UX-077). loadSiteInfo() takes the answer. (Publish asks again, fresh, in publish-flow.js.) */
  var approvalAsk = null;
  function prefetchApproval() {
    approvalAsk = eventId && window.RevampCore && RevampCore.fetchApproval ? RevampCore.fetchApproval(eventId) : null;
    // answered before loadSiteInfo() is there to take it: a refusal is not left unhandled meanwhile
    if (approvalAsk) approvalAsk.then(null, function () {});
  }

  /* ---------- when the site cannot be opened ----------
     A lasting panel where the canvas would be, saying what happened in the owner's words and offering what can
     be done about it. Nothing is mounted behind it, so Preview and Publish stay disabled and the tools that act
     on a site are put away. */
  function showLoadError(spec) {
    clearLoadError();
    setOpening(null);
    document.getElementById('btn-publish').disabled = true;
    document.getElementById('btn-preview').disabled = true;
    document.body.classList.add('ed-load-failed');
    document.body.classList.toggle('ed-no-event', !!spec.noEvent);
    var panel = document.createElement('div');
    panel.className = 'tpl-load-error';
    /* a step under way is a status, read out politely; a failure is an alert */
    panel.setAttribute('role', spec.busy ? 'status' : 'alert');
    if (spec.busy) panel.setAttribute('aria-busy', 'true');
    var h = document.createElement('h2'); h.textContent = spec.title; panel.appendChild(h);
    if (spec.text) { var p = document.createElement('p'); p.textContent = spec.text; panel.appendChild(p); }
    if (spec.more) { var more = document.createElement('p'); more.textContent = spec.more; panel.appendChild(more); }
    var acts = document.createElement('div');
    acts.className = 'tpl-load-error-acts';
    (spec.actions || []).forEach(function (a, i) {
      var el = document.createElement(a.href ? 'a' : 'button');
      el.className = 'btn ' + (i === 0 ? 'btn-primary' : 'btn-secondary');
      el.textContent = a.label;
      if (a.href) {
        el.href = a.href;
        if (a.newTab) { el.target = '_blank'; el.rel = 'noopener'; }
      } else { el.type = 'button'; el.addEventListener('click', a.onClick); }
      acts.appendChild(el);
    });
    if (acts.firstChild) panel.appendChild(acts);
    frame.appendChild(panel);
  }
  function clearLoadError() {
    var panel = frame && frame.querySelector('.tpl-load-error');
    if (panel) panel.remove();
    document.body.classList.remove('ed-load-failed');
    document.body.classList.remove('ed-no-event');
  }

  var RETRY = { label: 'Try again', onClick: function () { start(); } };
  function backToEvent() { return { label: 'Back to the event', href: eventUrl() }; }
  var BACK_TO_EVENTS = { label: 'Back to events', href: LISTING_URL };
  var SIGNING_IN = { title: 'Signing you in again…', text: 'Your sign-in has expired. This page will carry on once you are signed in.' };

  // the loader's own errors carry the status only as the start of their message ("404 <address>")
  function statusOf(err) {
    if (err && typeof err.status === 'number') return err.status;
    var m = /^(\d{3})\b/.exec((err && err.message) || '');
    return m ? +m[1] : 0;
  }

  /* in the words every page uses for it (RevampCore.loadErrorText, UX-008); with no event there is nothing for
     Preview, Publish or the event's rail to lead to, so they are put away (noEvent) */
  function eventLoadError(err) {
    var status = statusOf(err);
    if (status === 401) return SIGNING_IN;
    var said = window.RevampCore && RevampCore.loadErrorText ? RevampCore.loadErrorText({ status: status }) : null;
    if (status === 404 || status === 403) {
      return { title: said ? said.title : 'Event not found', text: said ? said.text : 'This event doesn’t exist or was deleted.', actions: [BACK_TO_EVENTS], noEvent: true };
    }
    return { title: said ? said.title : 'Couldn’t load this event', text: said ? said.text : 'The event could not be loaded. Check your connection and try again.', actions: [RETRY, BACK_TO_EVENTS] };
  }

  function noSiteError() {
    var draft = fromCreate() ? readHandoffDraft() : null;
    if (draft && draft.template && !draft.template.site) {
      return {
        title: 'This design is not available yet',
        text: 'Your event is saved, but the design you picked cannot be opened in the site editor yet.',
        actions: [backToEvent(), BACK_TO_EVENTS]
      };
    }
    return {
      title: 'This event does not have a site yet',
      text: 'No design has been chosen for it, so there is nothing to edit here.',
      actions: [backToEvent(), BACK_TO_EVENTS]
    };
  }

  function siteLoadError(err) {
    var status = statusOf(err);
    var back = eventId ? backToEvent() : BACK_TO_EVENTS;
    if (status === 401) return SIGNING_IN;
    /* the server says the site is one ETB2B AI's first pipeline made (BE-035), when the event alone did not show it */
    if (err && err.apiCode === 'earlier-ai-design' && eventId) return earlierSiteSpec(currentEvent);
    if (status === 404) {
      return {
        title: eventId ? 'This event’s site could not be found' : 'This design could not be found',
        text: /^gen-/.test(templateId || '') ? 'The design that was generated for this event is no longer available.'
          : /^imported-/.test(templateId || '') ? 'The design that was imported for this event is no longer available.'
          : 'The design it was built with is not available.',
        actions: [back]
      };
    }
    return {
      title: 'Could not load the site',
      text: err && err.code === 'timeout' ? 'The page took too long to load. Check your connection and try again.'
        : 'Check your connection and try again. Your work has not been changed.',
      actions: [RETRY, back]
    };
  }

  /* ---------- a site ETB2B AI's first pipeline made (BE-035) ----------
     Four events of October 2026 (cio, live; enterprise-ai, next-billion, nexttech-summit) have a site made by the
     first AI pipeline: a structure over a fixed library of sections, with no design plan and no written sections,
     which this editor cannot build. Opening one changes nothing: the editor says what it is and offers the way
     forward — make the site again, as Create Event's "Generate my site" makes one, from what the event already has
     on record (its details, and the brief and links read for it then). That is the person's own step, with an
     Editor's rights (the server refuses a Viewer), and it changes the event only once the new site is written
     (generated-site.js); a live page stays as it is until a new site is published. */
  function earlierAiSite(ev, tplId) {
    return !!(ev && /^gen-/.test(tplId || '') && ev.structurePlan && Array.isArray(ev.structurePlan.sections) &&
      !(ev.designPlan && ev.designPlan.design) && !(ev.generatedSite && ev.generatedSite.runId));
  }
  function earlierSiteSpec(ev, note) {
    var live = !!(ev && ev.published);
    return {
      title: 'This site was made by an earlier version of ETB2B AI',
      text: 'The site editor cannot open sites made that way, so there is nothing to edit here yet. Nothing about this event has been changed' +
        (live ? ', and its live page stays online as it is.' : '.'),
      more: note || ('To edit it, make the site again: ETB2B AI designs and writes a new site from this event\u2019s details and the brief and links it already has, in about 3 to 5 minutes. ' +
        (live ? 'The live page changes only when the new site is published.' : 'Nothing goes live until it is published.')),
      actions: [{ label: note ? 'Try again' : 'Make the site again', onClick: remakeEarlierSite }]
        .concat(live && eventId ? [{ label: 'View the live page', href: '/e/' + encodeURIComponent(eventId), newTab: true }] : [])
        .concat([backToEvent()])
    };
  }
  var remaking = null;
  function remakeEarlierSite() {
    if (remaking || !eventId || !window.RevampAuth || !RevampAuth.authedFetch) return;
    /* one generation, named as Create Event names one: its plan waits with it until its pages are written */
    var runId = 'run-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var run = remaking = { ctrl: window.AbortController ? new AbortController() : null, runId: runId };
    function busy(line) {
      showLoadError({ busy: true, title: 'Making the site again\u2026', text: line,
        more: 'This takes about 3 to 5 minutes. Keep this tab open. Stopping changes nothing.',
        actions: [{ label: 'Stop', onClick: function () { stopRemake('Stopped. Nothing was changed.', true); } }] });
    }
    function post(url, body) {
      return RevampAuth.authedFetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: run.ctrl ? run.ctrl.signal : undefined,
        /* useEventInputs: from what the event has on record, not from inputs given for this run */
        body: JSON.stringify(Object.assign({ eventId: eventId, runId: runId, useEventInputs: true }, body))
      }).then(function (r) {
        return r.json().then(null, function () { return {}; }).then(function (j) {
          if (r.ok) return j;
          var e = new Error(j && j.error ? String(j.error) : 'ETB2B AI could not make the site just now.');
          e.status = r.status;
          throw e;
        });
      });
    }
    busy('Designing the site and making its pictures (step 1 of 2).');
    post('/api/plan-structure', { themeMode: 'auto', siteMode: 'standard' }).then(function () {
      if (remaking !== run) return null;
      busy('Writing the pages (step 2 of 2). This is the longest step.');
      return post('/api/generate-content', { templateId: 'gen-' + eventId }).then(function () {
        if (remaking !== run) return;
        remaking = null;
        showToast('The new site is ready. Check what ETB2B AI wrote before you publish it.');
        start();
      });
    }).catch(function (err) {
      if (remaking !== run) return;
      var said = err && err.name === 'AbortError' ? 'Stopped.' : (err && err.message) || 'ETB2B AI could not make the site just now.';
      stopRemake(said.replace(/\s*$/, '') + (/nothing was (changed|saved)/i.test(said) ? '' : ' Nothing was changed.'));
    });
  }
  function stopRemake(note, stopped) {
    var run = remaking;
    remaking = null;
    if (run && run.ctrl) { try { run.ctrl.abort(); } catch (e) { /* already over */ } }
    /* the person's Stop: the server is told, so a step still under way there never puts its site on the event */
    if (run && stopped) {
      RevampAuth.authedFetch('/api/generate-content', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: eventId, runId: run.runId, templateId: 'gen-' + eventId, stop: true }) }).then(null, function () {});
    }
    showLoadError(earlierSiteSpec(currentEvent, note));
  }

  /* ---------- top bar ----------
     Says which event this is, from the event itself — the same on every way into the editor. */
  function renderTopbar() {
    var nameEl = document.getElementById('ed-event-name');
    var metaEl = document.getElementById('ed-event-meta');
    var ev = currentEvent;
    var name = '', meta = '';
    if (ev) {
      name = ev.name || 'Untitled event';
      /* the dates and place as the site prints them ("5–7 Dec 2026 · Taj Wellington Mews, Chennai"): not the start
         alone with the time the event happened to be created at (UX-086) */
      meta = editorPolish.topbarMeta(ev, RevampCore.fmtRange);
    } else if (!eventId && canvas) {
      name = canvas.template.name || canvas.template.title || templateId;
      meta = 'Template preview';
    }
    if (nameEl) { nameEl.textContent = name || '\u00a0'; nameEl.title = name; }
    // cut short in a narrow top bar: the whole line is in its tooltip (UX-078)
    if (metaEl) { metaEl.textContent = meta; metaEl.title = meta; }
    // '<Page> · <Event> — EventSphere', as every event page's tab reads (UX-003)
    document.title = 'Site editor' + (name ? ' \u00b7 ' + name : '') + ' \u2014 EventSphere';
    // the canvas's "Opening \u2026" names the event as soon as it is known
    var opening = document.getElementById('stage-loading-title');
    if (opening && name && ev && document.querySelector('.ed[data-opening]')) opening.textContent = 'Opening ' + name + '\u2026';
  }

  /* The hand-off is one slot in this browser holding the newest Create Event result, whichever event that
     was. It is only ever this event's when its own slug says so (and, for a generated draft, when it is the
     run the address names). */
  function handoffFor(forEventId) {
    var draft = null;
    try { draft = JSON.parse(localStorage.getItem(HANDOFF_KEY) || 'null'); } catch (e) { return null; }
    if (!draft || !forEventId) return null;
    if (!draft.event || draft.event.slug !== forEventId) {
      if (window.console) console.warn('[RevampTemplateUI] Ignored a Create Event hand-off that belongs to another event:', draft.event && draft.event.slug);
      return null;
    }
    var urlDraft = new URLSearchParams(location.search).get('draft');
    if (urlDraft && draft.draftId && draft.draftId !== urlDraft) {
      if (window.console) console.warn('[RevampTemplateUI] Ignored a Create Event hand-off from another run of this event:', draft.draftId);
      return null;
    }
    return draft;
  }
  function readHandoffDraft() { return handoffFor(eventId); }
  // once the filled site is kept, the hand-off has done its job: Back or a link from history must not fill again
  function forgetHandoff() {
    if (!readHandoffDraft()) return;
    try { localStorage.removeItem(HANDOFF_KEY); } catch (e) { /* storage is blocked: nothing to remove */ }
  }

  /* Applies a handoff draft (the revamp.editor.handoff.v1 shape — from localStorage on a fresh fromCreate
     visit, or from GET /api/draft's own `handoff` field on a stateless reopen, see resolveInitialContent())
     to the just-mounted canvas and seeds it as this device's first local snapshot. `draftId` is whichever
     run actually produced this content — the URL's own `?draft=` on a fresh run, or the server's own
     `draftId` field when fetched fresh from Firestore — recorded so a LATER fromCreate regeneration in this
     same browser can still tell "stale" apart from "already current" (see resolveInitialContent()). */
  function applyHandoffDraft(draft, draftIdForThisDraft) {
    /* create-event.html keys each draft's logo under its own per-session slot (S.logoSessionId, handed off
       as draft.event.logoKey) — deliberately NOT a fallback to the single fixed 'create:logo' key: that was
       a real, confirmed bug (whichever event's logo was uploaded most recently in this browser silently
       became every OTHER event's logo too, since every draft read and wrote that exact same global slot
       regardless of which event it actually belonged to), and GET /api/draft's own handoff shape
       (libraryToHandoffDraft() in functions/lib/api.js) never sets logoKey at all — a Generate-from-Brief
       event's uploaded logo only ever lived in the creating browser's own IndexedDB, never persisted
       server-side, so there is no real logo to recover on a stateless reopen (a different browser, or this
       one after local state is gone) either way. Falling back to the shared key here would silently show
       this browser's most recently cached OTHER event's logo instead — worse than no logo at all. Missing
       logoKey now correctly means "nothing to show", not "guess".
       The logo goes into the page by its address, never as the picture's data (ED-056): Create Event hands over the
       uploaded logo's address (event.logoUrl), and only names this browser's copy (logoKey) when that upload did not
       happen — that copy is uploaded here first, and left out when it cannot be (the person is told).
       What a design has no place for is not reported here (ED-053): the event's records get their own sections
       (ensureAutoSections), and the rest stays in the event. */
    var logoKey = draft.event && !draft.event.logoUrl ? draft.event.logoKey : null;
    return localGet(logoKey).then(function (logoRec) {
      return handoffLogoAddress(logoRec);
    }).then(function (logoUrl) {
      var ctx = RevampFill.fromHandoff(draft, logoUrl);
      RevampFill.apply(canvas, ctx);
      renderAiProvenanceBadges();
      /* a design chosen in Create Event's "Let AI design it" (create-event.html's S.aiDesign) rides along
         in the hand-off payload — apply it before the first snapshot so it survives into the undo stack,
         reload and publish, instead of silently reverting to the template's static default. */
      if (draft.aiDesign) applyAiDesignToCanvas(canvas, draft.aiDesign);
      sourceDraftId = draftIdForThisDraft;
      return seedSnapshot(draft);
    }).then(function (kept) {
      if (kept) forgetHandoff();
      pendingAiHero = draft;      // put in at the end of boot(), as a step of its own
      /* what Create Event handed over is saved as the site's first version once the page is ready (saveFirstVersion):
         the person's content is then on the server, for every computer and colleague, as Create Event's "Saving your
         event" screen says (an imported design, handed over with no sections, is marked in resolveFromBrowser). A site
         ETB2B AI generated from a brief ("gen-") is saved the same way (NU-011): after minutes of waiting the editor
         opened it as "Not saved yet" and the console's list said to open the editor and save it, while a gallery
         design opened as "Saved · not live yet". Its generation stays on the server as before, so a later run of the
         brief is still told apart from this saved version (workSafety.openPlan, generationNewer). */
      if (fromCreate()) firstSaveDue = true;
    });
  }
  /* this browser's copy of the hand-off logo ({ name, dataUrl }), stored as a file of the event -> its address, ''
     when there is none or it could not be stored */
  function handoffLogoAddress(rec) {
    var data = rec && typeof rec.dataUrl === 'string' ? rec.dataUrl : '';
    if (!data) return Promise.resolve('');
    if (!/^data:/i.test(data)) return Promise.resolve(/^https:\/\//i.test(data) ? data : '');
    if (!eventId || !window.RevampCore || typeof RevampCore.storePicture !== 'function') return Promise.resolve('');
    return RevampCore.storePicture(eventId, 'logo', data, (rec.name ? String(rec.name).replace(/\.[a-z0-9]+$/i, '') + ' ' : '') + 'logo').then(function (url) {
      return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
    }, function (err) {
      if (window.console) console.warn('[RevampTemplateUI] The logo from Create Event could not be uploaded:', err && err.status, err && err.message);
      showNotice('handoff-logo', { kind: 'warn', dismissible: true,
        text: 'Your logo could not be uploaded, so the page does not show it yet. Select the logo\'s place on the page and choose the file again.' });
      return '';
    });
  }
  var pendingAiHero = null;
  var firstSaveDue = false;
  /* The first save of a site Create Event has just filled. Create Event says it saves the event; until this, the
     page it filled lived in this browser only, and any other browser opened the design's empty sample. Only for a
     site never saved before (another saved version is never replaced from here), and quietly: the chip beside Save
     then says "v1 · saved to staging". When it cannot be saved, the person is told it is in this browser only. */
  var FIRST_SAVE_DELAY_MS = 1700;   // after the page's own touch-ups as it opens (the ET logo in its right version, at 400 and 1500 ms)
  /* while the first save is on its way, the words under the name do not ask the person to press Save (NU-035), and the
     first steps wait for it (editor-start.js reads siteState().firstSave) */
  var firstSavePending = false;
  function saveFirstVersion() {
    if (!firstSaveDue || !canvas || !eventId) return;
    firstSaveDue = false;
    firstSavePending = true;
    setTimeout(function () {
      function done() { firstSavePending = false; renderSiteState(); }
      if (!canvas || !eventId) { done(); return; }
      // never over a version saved already: the server's answer, and the event's own record of its site
      var everSaved = (siteInfo && siteInfo.savedVersion) || (currentEvent && currentEvent.site && +currentEvent.site.version);
      if (!siteInfo || everSaved) { done(); return; }
      saveToStaging({ quiet: true }).then(done, function (err) {
        done();
        if (err && err.cancelled) return;
        showNotice('first-save', { kind: 'warn', dismissible: true,
          text: 'Your page could not be saved to the server yet, so it is only in this browser. Press Save to keep it for every computer.' });
      });
    }, FIRST_SAVE_DELAY_MS);
  }

  /* ETB2B AI's hero picture from the event's own record (events/<id>.aiHero, functions/lib/ai-hero.js), for an editor
     that opens with no copy of the site in this browser and no hand-off: the person changed browser (or cleared it)
     before saving, and the hand-off's picture lived only in the other browser's copy (QA follow-up 2). It is put in
     exactly as the hand-off puts it (applyAiHero: one step of its own, which Undo takes back to the design's own
     picture). Only while no site has ever been saved: a saved site is what the person chose, picture or not.
     A picture that did not pass its check (status 'held') was never stored: the person is told so, in the server's
     words ("No hero picture was made: …"), as the hand-off tells them.
     -> { aiHero: { url, subject } }, { aiHero: { note } } or null */
  function aiHeroFromEvent() {
    var ev = currentEvent, h = ev && ev.aiHero;
    if (!eventId || !h || typeof h !== 'object') return null;
    if (ev.site && +ev.site.version > 0) return null;
    if (h.status === 'held' && typeof h.why === 'string' && h.why.indexOf('No hero picture was made') === 0) {
      return { aiHero: { note: h.why.slice(0, 300) + ' The design\u2019s own picture is in place: you can change it here, or ask ETB2B AI for a new one.' } };
    }
    if (h.status !== 'made' || typeof h.url !== 'string' || !h.url) return null;
    return { aiHero: { url: h.url, subject: typeof h.subject === 'string' ? h.subject : '' } };
  }

  /* ETB2B AI's hero picture, for an event it started on the events dashboard: made on the server once Create Event
     had created the event (functions/lib/ai-hero.js), and brought here by the hand-off (draft.aiHero). It goes in
     AFTER the first undo step (at the end of boot(), once the records' overlay is in that step too), as a step of
     its own, so Undo (the toast's, or the top bar's) brings the design's own picture back. Only this event's own stored picture is ever put in. A hand-off that says why no picture was
     made gets that note, said plainly. -> true when the picture was put in */
  function applyAiHero(draft) {
    var a = draft && draft.aiHero;
    if (!a || typeof a !== 'object' || !canvas) return false;
    if (typeof a.note === 'string' && a.note) { showToast(a.note.slice(0, 400)); return false; }
    var url = typeof a.url === 'string' ? a.url : '';
    var own = 'https://storage.googleapis.com/';
    if (url.indexOf(own) !== 0 || url.indexOf('/events/' + eventId + '/generated/') === -1 || /[\s"'<>()]/.test(url)) return false;
    var els = heroPictureEls();
    if (!els.length) { showToast('ETB2B AI made a hero picture, but this design has no place for one.'); return false; }
    els.forEach(function (el) { canvas.setPicture(el, url); });
    if (!commitNow()) return false;
    var subject = typeof a.subject === 'string' ? a.subject.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    offerUndo('ETB2B AI made this hero picture' + (subject ? ': ' + subject : '') + '. Undo puts the design\u2019s own picture back.');
    return true;
  }
  /* The hero's picture on this design: what its content.map hero rule fills with the event's banner
     ({hero.bannerUrl}, or a generated site's {hero.psdBanner.compositeImageData}), in every copy of the section. */
  function heroPictureEls() {
    var map = (canvas.template && canvas.template.content && canvas.template.content.map) || [], out = [];
    map.forEach(function (m) {
      if (!m || m.from !== 'hero' || !m.section) return;
      (m.fill || []).forEach(function (r) {
        if (!r || typeof r.attr !== 'string' || r.name !== 'src' || !/\{hero\.(?:bannerUrl|psdBanner\.compositeImageData)\}/.test(String(r.value || ''))) return;
        Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-section="' + m.section + '"]'), function (sec) {
          var found = r.attr === ':self' ? [sec] : sec.querySelectorAll(r.attr);
          Array.prototype.forEach.call(found, function (el) { if (out.indexOf(el) === -1) out.push(el); });
        });
      });
    });
    return out;
  }

  /* Real, confirmed bug this closes: a Generate-from-Brief event's AI-written content only ever reached
     the editor via the ?from=create handoff in THIS browser's own localStorage — written once, right after
     generation, in the same tab. Any later, stateless reopen (a different device, a different browser, this
     same browser after the handoff/local snapshot is gone) had no local snapshot and fromCreate was false,
     so it fell straight to seedSnapshot(null) — the template's raw, UNFILLED library markup ("Event name
     goes here", the 1x1 grey logo placeholder) — even though the real generated content was sitting
     correctly in Firestore the whole time. Worse, seedSnapshot(null) then PERMANENTLY saves that blank
     render as this device's own local snapshot, so every later open on that device keeps finding it and
     never checks again. GET /api/draft?eventId=<id> already exists for exactly this (it returns the exact
     revamp.editor.handoff.v1 shape) — a plain reopen now tries it before giving up, same as the fromCreate
     path, just sourced from the server instead of localStorage. A 404 (not a Generate-from-Brief event / nothing ever generated)
     correctly falls through to the real blank-template case, unchanged. */
  var draftFetch = null;         // asked once per opening: the server-first check and the rules below share it
  function fetchServerDraft() {
    if (draftFetch) return draftFetch;
    draftFetch = apiGet('/api/draft?eventId=' + encodeURIComponent(eventId))
      .then(function (r) { return r.json().then(function (body) { return { ok: r.ok, body: body }; }); })
      .then(function (res) { return res.ok ? res.body : null; })
      .catch(function () { return null; });
    return draftFetch;
  }

  /* Has the site been generated again since this browser's copy was made? The copy records which generation
     it was made from (sourceDraftId): a different one on the server is a newer run, and it wins — edits made
     on the current generation keep matching it and are never thrown away. A copy too old to record its
     generation is judged by time instead: replaced only by a run made after its last save. (Not by time
     alone: every opening re-saves the copy, so an old copy opened once after a regeneration would look
     newer than it.) */
  function newerOnServer(res, saved) {
    if (!res.draftId || res.draftId === saved.sourceDraftId) return false;
    if (saved.sourceDraftId) return true;
    var made = Date.parse(res.generatedAt || '');
    return !isNaN(made) && made > (+saved.savedAt || 0);
  }
  /* the newer version: from its hand-off when it has one, else exactly as the canvas mounted it from the server */
  function takeServerVersion(res) {
    if (res.handoff && res.handoff.sections && res.handoff.sections.length) return applyHandoffDraft(res.handoff, res.draftId);
    sourceDraftId = res.draftId;
    return seedSnapshot(null);
  }

  /* A copy that never recorded its generation, kept because it is newer than the server's current one, is
     from now on taken as that generation's — so the next regeneration is recognised by its id. */
  function adoptGeneration(res, saved) {
    if (!saved.sourceDraftId && res && res.draftId) sourceDraftId = res.draftId;
  }

  /* ---------- which copy opens ----------
     The site saved on the server (GET /api/event/site) is the truth: every browser and every colleague opens the
     latest saved version. This browser's copy is a cache and a buffer for work not saved yet; it is opened instead
     only while it holds changes of the person's own made on that same version, and when it holds changes made on
     an older one the person is asked (workSafety.openPlan). A new Create Event result, a site that has never been
     saved, or a saved site that cannot be read, goes by this browser's copy as before (resolveFromBrowser). */
  var languagesOn = false;
  function fetchSavedSite() {
    if (!eventId) return Promise.resolve(null);
    // the event says when its site has never been saved: nothing to ask for (a save made since is asked about on Save)
    if (currentEvent && !(currentEvent.site && +currentEvent.site.version)) return Promise.resolve(null);
    return RevampCore.fetchSite(eventId).then(function (site) {
      /* the server's switch for a site in more than one language (editor-languages.js): on only when it says so */
      languagesOn = !!site && site.languagesOn === true;
      return site || null;
    }, function (err) {
      if (window.console) console.warn('[RevampTemplateUI] The saved site could not be read; this browser\'s copy is shown:', err);
      return undefined;
    });
  }
  function resolveInitialContent() {
    draftFetch = null;
    return Promise.all([localGet(storeKey), fetchSavedSite()]).then(function (got) {
      var saved = got[0], site = got[1];
      savedMark = readMark();
      if (site === undefined) {
        showNotice('saved-site', { kind: 'warn', dismissible: true,
          text: 'The version saved on the server could not be checked, so this browser\'s copy is shown. Reload to check again before you save.' });
      }
      var created = (site && site.eventCreatedAt) || (currentEvent && currentEvent.createdAt) || null;
      // a copy this browser kept for an earlier event at the same address is not this event's
      if (saved && saved.eventCreatedAt && created && saved.eventCreatedAt !== created) saved = undefined;
      var newRun = isNewRun(saved);
      var gen = /^gen-/.test(templateId || '');
      var generation = gen && site && site.snapshot && !newRun ? fetchServerDraft() : Promise.resolve(null);
      return generation.then(function (res) {
        var generationNewer = !!(res && res.draftId && site && Date.parse(res.generatedAt || '') > Date.parse(site.updatedAt || ''));
        var plan = workSafety.openPlan({ site: site, templateId: templateId, local: saved, mark: savedMark, hash: snapHash, newRun: newRun, generationNewer: generationNewer });
        baseVersion = plan.baseVersion;
        if (plan.take === 'server') return takeSavedSite(site, saved, res, plan.why);
        if (plan.take === 'ask') return askAboutOlderCopy(saved, site, res, plan);
        return resolveFromBrowser(saved);
      });
    });
  }
  /* this open puts a Create Event result on the page: a new run for this event, or the hand-off of its first one */
  function isNewRun(saved) {
    if (!fromCreate()) return false;
    var draftId = new URLSearchParams(location.search).get('draft') || null;
    if (saved && saved.snapshot) return !!(draftId && saved.sourceDraftId !== draftId);
    var handed = readHandoffDraft();
    return !!(handed && handed.sections && handed.sections.length);
  }
  /* The saved version on the canvas, as the first step: nothing is unsaved. why 'newer': this browser had an older
     copy, so the person is told which version opened. */
  function takeSavedSite(site, saved, res, why) {
    canvas.restore(site.snapshot, restoreOpts());
    // read back, as restoreLocal does: the first step is the page as it stands, so opening is not a change
    undoStack = [canvas.snapshot(site.snapshot)]; undoPtr = 0;
    // the generation it was saved after, so a later regeneration is still told apart (resolveFromBrowser)
    sourceDraftId = (res && res.draftId) || (saved && saved.sourceDraftId) || sourceDraftId;
    onSavedVersion(site.version);
    if (why === 'newer') showToast('Opened version ' + site.version + (site.updatedBy ? ', saved by ' + site.updatedBy : '') + (site.updatedAt ? ' on ' + when(site.updatedAt) : '') + '.');
  }
  /* This browser holds changes made on an older version than the one saved: the person chooses. The page behind
     the question is this browser's copy; "Open version N" puts the saved one on top of it as a step, so Undo brings
     the copy back while the editor stays open. */
  function askAboutOlderCopy(saved, site, res, plan) {
    canvas.restore(saved.snapshot, restoreOpts());
    var mine = canvas.snapshot(saved.snapshot);
    undoStack = [mine]; undoPtr = 0;
    sourceDraftId = saved.sourceDraftId || null;
    localEdited = true;
    var words = workSafety.olderCopyWords({ base: plan.baseVersion, localAt: saved.savedAt ? when(new Date(+saved.savedAt).toISOString()) : '',
      version: site.version, by: site.updatedBy || '', at: site.updatedAt ? when(site.updatedAt) : '' });
    return ask({ title: words.title, text: words.text, more: words.more, modal: true, actions: [
      { key: 'keep', label: words.keep, kind: 'secondary' },
      { key: 'open', label: words.open, kind: 'primary', autofocus: true }
    ] }).then(function (answer) {
      if (answer !== 'open') return;          // kept: Save asks before it replaces the newer version (baseVersion)
      canvas.restore(site.snapshot, restoreOpts());
      undoStack = [mine, canvas.snapshot(site.snapshot)]; undoPtr = 1;
      sourceDraftId = (res && res.draftId) || sourceDraftId;
      onSavedVersion(site.version);
      showToast('Opened version ' + site.version + '. Undo brings back this browser\'s changes.');
    });
  }

  function resolveFromBrowser(saved) {
    return Promise.resolve().then(function () {
      var arriving = fromCreate();
      var draftId = new URLSearchParams(location.search).get('draft') || null;

      // Only a NEW Generate-from-Brief run for this same event (arriving from Create Event with a draftId
      // that doesn't match whoever last actually saved this key) treats an existing snapshot as stale — a
      // plain wizard open (no draftId ever) or a plain reopen always finds exactly what was last saved here.
      var isStale = !!(saved && saved.snapshot && arriving && draftId && saved.sourceDraftId !== draftId);
      // See FILL_LOGIC_VERSION's own comment: a snapshot seeded under an older fill-logic version can have
      // the exactly-right sourceDraftId and still be wrong, because what ran against it to fill it was
      // broken at the time. Gates every "trust this outright, no need to re-fetch" decision below for a
      // gen-<id> template; the true last-resort fallbacks (server unreachable/empty) deliberately skip this
      // gate further down — showing a possibly-stale local copy there is still better than nothing.
      var isCurrentVersion = !/^gen-/.test(templateId || '') || (saved && saved.fillVersion === FILL_LOGIC_VERSION);

      function restoreLocal() {
        sourceDraftId = saved.sourceDraftId || null;
        canvas.restore(saved.snapshot, restoreOpts());
        // read back rather than reused: restore() repairs what older saves got wrong, and the first undo step
        // must be the page as it stands, or opening the editor would itself count as a change
        undoStack = [canvas.snapshot(saved.snapshot)]; undoPtr = 0;
        // a copy from before this was kept may hold anything of the person's own
        localEdited = saved.edited !== false;
      }

      /* A gen-<id> (Generate-from-Brief) template's local snapshot is NOT unconditionally trusted on a
         plain reopen, the way every other template's is — the server's own latest draftId (GET /api/draft)
         is checked first and is authoritative. This isn't just the "never seeded at all" case (an earlier,
         narrower version of this fix only caught that, via sourceDraftId being unset): a device can also
         have a local snapshot that WAS seeded, with a real sourceDraftId recorded, from an earlier, lower-
         quality or outright broken version of the generation/fill pipeline predating later fixes — looking
         "seeded" is not the same as being correct. Comparing against the server's real current draftId
         catches both: a local copy is only trusted outright when it matches a draft that genuinely exists
         server-side right now. A real local edit is still safe either way — it only changes section
         content, never sourceDraftId itself (see persist()'s own comment), so an edited-but-still-current
         draft keeps matching and is never silently discarded. */
      if (arriving && /^gen-/.test(templateId || '') && saved && saved.snapshot) {
        /* An address from Create Event names the version that was made then. This browser's hand-off of a
           newer run wins; failing that the server decides: a version generated after this copy was last saved
           (on another device, or by regenerating the site) replaces it, and so does any current version when
           this copy was filled by older fill logic. Otherwise this browser's copy, with its edits, stands. */
        var handed = isStale ? readHandoffDraft() : null;
        if (handed && handed.sections && handed.sections.length) return applyHandoffDraft(handed, draftId);
        return fetchServerDraft().then(function (res) {
          if (res && res.draftId && (newerOnServer(res, saved) || !isCurrentVersion)) return takeServerVersion(res);
          restoreLocal();
          adoptGeneration(res, saved);
        });
      }
      if (arriving) {
        if (saved && saved.snapshot && !isStale && isCurrentVersion) { restoreLocal(); return; }
        var draft = readHandoffDraft();
        if (draft && draft.sections && draft.sections.length) return applyHandoffDraft(draft, draftId);
        if (saved && saved.snapshot) { restoreLocal(); return; }
        /* An imported design is one finished page, so Create Event hands it over with no sections: the page as it
           mounts is the person's page. It is still saved as the site's first version (saveFirstVersion), as the
           "Saving your event" screen promises, so it opens the same on any computer. Only when this browser has this
           event's own hand-off, which shows the event was just made here; without one (another browser) nothing is saved. */
        if (draft && /^imported-/.test(templateId || '')) {
          return seedSnapshot(null).then(function (kept) {
            if (kept) forgetHandoff();
            pendingAiHero = draft;
            firstSaveDue = true;
          });
        }
        /* A site ETB2B AI generated from a brief is handed over with no sections (generatedFromBrief): the page as it
           mounted from the server is the generated site. It is saved as the site's first version as it opens, as a
           gallery design is (NU-011): after minutes of waiting it opened as "Not saved yet", leaving asked nothing, and
           the console said to open the editor and save it. Only with this event's own hand-off of this run (handoffFor
           checks the event and the run), which shows it was just made here; the run is recorded with the copy, so the
           next opening from the same address knows it (isNewRun). */
        var generated = !!(draft && draft.generatedFromBrief === true && /^gen-/.test(templateId || ''));
        if (generated) sourceDraftId = draftId || draft.draftId || null;
        /* a hand-off with no sections may still bring ETB2B AI's hero picture: put in at the end of the boot, as above.
           With no hand-off in this browser at all, the event's own record brings it (aiHeroFromEvent) */
        return seedSnapshot(null).then(function () {
          pendingAiHero = draft || aiHeroFromEvent();
          if (generated) firstSaveDue = true;
        });
      }

      if (!/^gen-/.test(templateId || '')) {
        if (saved && saved.snapshot) { restoreLocal(); return; }
        /* no copy of the site in this browser: ETB2B AI's hero picture, when the event has one and no site was ever
           saved, goes in as the hand-off puts it (aiHeroFromEvent) */
        return seedSnapshot(null).then(function () { pendingAiHero = aiHeroFromEvent(); });
      }

      return fetchServerDraft().then(function (res) {
        var serverDraftId = res && res.draftId;
        if (saved && saved.snapshot && serverDraftId && saved.sourceDraftId === serverDraftId && isCurrentVersion) { restoreLocal(); return; }
        if (res && res.handoff && res.handoff.sections && res.handoff.sections.length) {
          return applyHandoffDraft(res.handoff, serverDraftId || null);
        }
        /* the site was made again after this browser's copy was taken: the page just mounted from the server is
           the new one, and it is what the editor shows */
        if (saved && saved.snapshot && res && newerOnServer(res, saved)) return takeServerVersion(res);
        if (saved && saved.snapshot) { restoreLocal(); adoptGeneration(res, saved); return; }
        // Nothing current on the server — fall back to whatever's cached locally rather than re-seeding
        // blank, so a real edit (or a draft the server fetch itself just failed to reach) isn't discarded.
        if (saved && saved.snapshot) { restoreLocal(); return; }
        return seedSnapshot(null);
      });
    });
  }

  /* ---------- the event's records in a real template's own lists (template.json content.map) ----------
     Content's speakers, FAQs, sponsors, contacts and gallery, in the words the four real templates' list rules read
     (templates/_shared/rv-draw.js mapTranslate: only Confirmed speakers and sponsors, rv-records.js isOnSite) and
     drawn through those rules in data mode (RevampDraw.drawMapLists, editor-fill.js): one card per record, the
     template's neutral model kept aside, and no card at all for a kind with none — its section is then marked
     data-rv-empty (the live page hides it, with the menu's link to it) and says so here (noteMapEmpty). The server
     draws the same lists the same way whenever Content changes or the site is saved (functions/lib/site-records.js),
     so the staged copy, the preview and the live page never wait for this editor (TPL-007, TPL-008, TPL-034). */

  /* ---------- generic data-rv-repeat-template convention (AI-bespoke `gen-` sections) ----------
     The content.map-driven mechanism just above exists for PORTED templates (real templates/<id>/
     template.json files with their own fill rules). The new AI-designed `gen-` pipeline (functions/lib/
     api.js having Gemini write bespoke per-section HTML+CSS instead of filling a fixed component
     library) has an EMPTY content.map — nothing for the `from` scan above to find — so it needs its own,
     independent detection: Gemini is instructed to emit a fixed, simple DOM convention instead of a
     content.map entry. A section with dynamic data has exactly one `[data-rv-repeat-template="<kind>"]`
     element (the template for ONE repeated item), with descendants inside it carrying
     `data-rv-field="<fieldName>"` using a small fixed per-kind vocabulary (see applyGenericRepeat()'s own
     comment). This block translates the same real subcollection rows the mechanism above reads into the
     SIMPLE FLAT list shape that convention needs, and fills the DOM directly (no RevampFill.apply() —
     that function only knows about content.map rules, which these templates don't have).

     Kept apart from the content.map translators above (RevampDraw.mapTranslate) even where the shape ends up
     nearly identical (speakers/faq/glimpses): those serve ONLY the content.map mechanism. The rules themselves are templates/_shared/rv-records.js (RevampRecords), the
     same ones the server draws a saved site's lists with when Content changes (functions/lib/site-records.js),
     so a record looks the same whichever of the two drew it. */
  /* A speaker's profile, for the pop-up a visitor opens from the card on the published page (templates/_shared/
     rv-popups.js): their text, LinkedIn and sessions, in a <template data-rv-profile> inside the card — never
     drawn on the page, rewritten from the records on every open. Never the speaker's e-mail or phone. */
  function setSpeakerProfile(card, profile) {
    Array.prototype.forEach.call(card.querySelectorAll('template[data-rv-profile]'), function (t) { t.remove(); });
    if (!profile || !(profile.bio || profile.li || (profile.sessions && profile.sessions.length))) return;
    var d = card.ownerDocument, tpl = d.createElement('template');
    tpl.setAttribute('data-rv-profile', '');
    function add(parent, tag, attr, text) {
      var n = d.createElement(tag);
      n.setAttribute(attr, '');
      if (text != null) n.textContent = text;
      parent.appendChild(n);
      return n;
    }
    // whose profile it is: a card copied and renamed on the page does not open this speaker's under its new name
    if (profile.name) add(tpl.content, 'span', 'data-rv-profile-for', profile.name).setAttribute('hidden', '');
    if (profile.bio) add(tpl.content, 'p', 'data-rv-profile-bio', profile.bio);
    if (profile.li) {
      var a = add(tpl.content, 'a', 'data-rv-profile-li', 'LinkedIn');
      a.setAttribute('href', profile.li); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
    }
    if (profile.sessions && profile.sessions.length) {
      add(tpl.content, 'p', 'data-rv-profile-sessions-title', profile.sessions.length > 1 ? 'Sessions' : 'Session');
      var ul = add(tpl.content, 'ul', 'data-rv-profile-sessions');
      profile.sessions.forEach(function (s) {
        var li = add(ul, 'li', 'data-rv-profile-session');
        if (s.when) add(li, 'span', 'data-rv-profile-when', s.when);
        add(li, 'span', 'data-rv-profile-title', s.title);
      });
    }
    card.appendChild(tpl);
  }
  var GENERIC_REPEAT_SOURCES = {};
  RevampRecords.KINDS.forEach(function (kind) {
    GENERIC_REPEAT_SOURCES[kind] = { resources: RevampRecords.SOURCES[kind], translate: RevampRecords.translate[kind] };
  });

  /* A list of the event's own (Content › Lists; templates/_shared/rv-records.js listItems): a block marked
     data-rv-repeat-template="list:<id>" shows its rows, drawn by the same rules as any list below. ownLists: the
     event's lists as they were last read, by id — for the name of the one an item on the canvas belongs to. */
  var ownLists = {};
  function isOwnList(kind) { return RevampRecords.isList(kind); }
  /* where the console manages a kind: a Content tab's entry (RevampRecords.TABS), or the list's own */
  function tabOfKind(kind) {
    return RevampRecords.TABS[kind] || (isOwnList(kind) ? RevampRecords.listTab(ownLists[RevampRecords.listId(kind)]) : null);
  }
  // Distinct `kind` values actually present in the mounted canvas, restricted to the known kinds and the
  // event's own lists (anything else is ignored defensively — not this convention's business).
  function findRepeatKindsInDom(canvas) {
    if (!canvas || !canvas.doc) return [];
    var found = [];
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-repeat-template]'), function (el) {
      var kind = el.getAttribute('data-rv-repeat-template');
      if ((GENERIC_REPEAT_SOURCES[kind] || isOwnList(kind)) && found.indexOf(kind) === -1) found.push(kind);
    });
    return found;
  }

  /* Fixed per-kind field vocabulary (byte-for-byte contract with the backend task's Gemini prompt —
     do not rename):
       speakers: n (name), r (role), c (company), photo (image); also bio, li (href on an <a>) — and every
                 card gets the speaker's profile for the visitor's pop-up (setSpeakerProfile above)
       faq:      t (question), d (answer)
       partners: name, url (href on an <a>, else text), logo (image)
       contact:  label, name, email, phone
       glimpses: imageUrl (image), caption
     A value the record does not have is never the design's sample: see the comments below. */
  /* types: a row of one of the event's own lists says how each of its columns is shown (RevampRecords.listItems) */
  function setGenericRepeatField(fieldEl, field, value, kind, types) {
    var shown = RevampRecords.shows(kind, field, types), isImage = shown === 'image', isLink = shown === 'link';
    if (!value) {
      /* A picture or link the record does not have is taken away, whether the model is the design's sample item or
         a card drawn from an earlier record: either way it is not this record's (a sample person's photo, another
         partner's logo, a "#" link, the last speaker's LinkedIn on a hidden link). The server draws the same way
         (functions/lib/site-records.js), so drawing the same records again changes nothing. */
      if (isLink && fieldEl.tagName === 'A') fieldEl.removeAttribute('href');
      if (isImage) {
        if (fieldEl.tagName === 'IMG') fieldEl.removeAttribute('src'); else fieldEl.style.backgroundImage = '';
        return;
      }
      /* A record's text field that has nothing is cleared and hidden: the design's sample words ("Session
         description goes here", "Speaker names") are never the event's, and visitors would read them (the
         owner, 23 Oct 2026). */
      if (!fieldEl.querySelector('[data-rv-field]')) {
        fieldEl.textContent = ''; fieldEl.setAttribute('hidden', '');
        /* its line goes too when all that is left in it is a label ("Speakers" over nothing) */
        var line = labelOnlyLine(fieldEl);
        if (line) { line.setAttribute('hidden', ''); line.setAttribute('data-rv-empty-line', ''); }
      }
      return;
    }
    if (isImage) {
      if (fieldEl.tagName === 'IMG') fieldEl.src = value;
      else fieldEl.style.backgroundImage = 'url(' + value + ')';
      return;
    }
    if (isLink) {
      if (fieldEl.tagName === 'A') fieldEl.href = value;
      else fieldEl.textContent = value;
      return;
    }
    fieldEl.removeAttribute('hidden');
    var hiddenLine = fieldEl.parentElement && fieldEl.parentElement.closest('[data-rv-empty-line]');
    if (hiddenLine) { hiddenLine.removeAttribute('hidden'); hiddenLine.removeAttribute('data-rv-empty-line'); }
    /* a form control takes the value (never saved: the server leaves one as it is); anything else — a <button>, an
       <li>, which have a "value" of their own — shows the words, as the server writes them (site-records.js setField) */
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(fieldEl.tagName)) fieldEl.value = value;
    else fieldEl.textContent = value;
  }
  /* The element holding an empty field when it holds nothing else of a record's — no other field, no picture —
     and no more words than a label: that line shows only "Speakers" or "Room" over nothing. -> it, or null */
  function labelOnlyLine(fieldEl) {
    var line = fieldEl.parentElement;
    if (!line || line.hasAttribute('data-rv-repeat-template') || line.hasAttribute('data-rv-item') || line.hasAttribute('data-rv-section')) return null;
    if (line.querySelector('[data-rv-field]:not([hidden]), img, picture, svg, video, a[href], button')) return null;
    var words = (line.textContent || '').replace(/\s+/g, ' ').trim();
    return words.length <= 30 ? line : null;
  }

  function fillGenericRepeatClone(clone, item, kind) {
    var fields = clone.hasAttribute('data-rv-field') ? [clone] : [];
    fields = fields.concat(Array.prototype.slice.call(clone.querySelectorAll('[data-rv-field]')));
    fields.forEach(function (fieldEl) {
      var field = fieldEl.getAttribute('data-rv-field');
      /* a list of the event's own shows only its own columns: any other name is not a value of the row's */
      if (item._types && !Object.prototype.hasOwnProperty.call(item._types, field)) return;
      setGenericRepeatField(fieldEl, field, item[field], kind, item._types);
    });
    if (kind === 'speakers') setSpeakerProfile(clone, item.profile);
    if (kind === 'sessions') {
      clone.setAttribute('data-rv-day', item.dayKey || '');
      if (item.dayName) clone.setAttribute('data-rv-day-name', item.dayName); else clone.removeAttribute('data-rv-day-name');
      if (item.dayDate) clone.setAttribute('data-rv-day-date', item.dayDate); else clone.removeAttribute('data-rv-day-date');
    }
    clone.setAttribute('data-rv-filled', '');
    /* the record it shows, so the approval page names a record that was added, changed or removed (page-diff.js) */
    if (item.id) clone.setAttribute('data-rv-id', item.id); else clone.removeAttribute('data-rv-id');
    /* a session's start, end, date and room for the page's agenda runtime (templates/_shared/rv-agenda.js:
       "Happening now", "Up next", the room chips), as the server writes them (site-records.js fillClone). Not
       part of what a visitor sees (pageSeen): a site opened with an agenda nobody changed gets no update for them. */
    if (kind === 'sessions' && RevampRecords.markSession) {
      RevampRecords.markSession(item, function (name, value) { clone.setAttribute(name, value); }, function (name) { clone.removeAttribute(name); });
    }
  }

  /* items null/empty -> do nothing, leave Gemini's own markup exactly as written (no template element to
     clone from means nothing to do either way). Otherwise: clone the single `[data-rv-repeat-template=
     "<kind>"]` element once per item, fill its data-rv-field descendants, insert each clone right after
     the previous one (so document order follows `items`' own order, starting right after the original),
     then drop the original template node once every clone is in — leaving only real, filled items.
     data-rv-repeat-template/data-rv-field are left on the clones: harmless, unrendered markers, not worth
     stripping. */
  /* Every item of the kind standing in a list is what an earlier load drew (a saved page comes back with
     them): they are all replaced by one item per record, so a list never grows from one load to the next.
     The first of them is the model the new items are cloned from. */
  /* A list of a kind the event has NO records of still holds the designer's sample item ("Partner Name").
     That is not this event's content, so the place is marked data-rv-empty: the published and previewed page
     hide it (templates/_shared/rv-live.css), together with the links to it in the top bar; in the editor it
     stays, under a notice that says why visitors do not see it and where to add the records. The section is
     what is marked when the list is what it is about (nothing else in it but a heading and a line or two);
     otherwise only the list. Records arriving later undo all of it (markFilled). */
  /* The notice says it in the owner's words, at a size that reads on the scaled-down canvas (16px there is about
     13px on screen), with the place to add them as a link: a click on it opens that Content tab in a new tab, a
     click anywhere else on the notice selects it and the toolbar says the same (recordOf). */
  /* With speakers or sponsors in Content but none of them Confirmed (data-rv-empty-waiting: how many), it says so:
     only Confirmed ones are on the site (RevampRecords.isOnSite), as the console's "Not on the site" says. */
  function fillEmptyNote(note, kind, whole) {
    var tab = tabOfKind(kind), waiting = +note.getAttribute('data-rv-empty-waiting') || 0;
    var what = whole ? 'section' : 'list';
    note.textContent = tab && waiting
      ? 'No confirmed ' + tab.many + ' yet: only Confirmed ' + tab.many + ' are on the site, and the ' + (waiting === 1 ? tab.one : waiting + ' ' + tab.many) +
        ' in ' + tab.label + (waiting === 1 ? ' is' : ' are') + ' Invited or Tentative. Visitors do not see this ' + what + ' until one is confirmed. '
      : (tab ? 'No ' + tab.many + ' yet' : 'Nothing to show yet') + ': visitors do not see this ' + what + ' until there are some. ';
    if (!tab) return;
    var link = note.ownerDocument.createElement('span');
    link.setAttribute('data-rv-content-link', '');
    /* a kind with words of its own for this (testimonials: "Add what people said in Content › Testimonials") */
    link.textContent = (!waiting && tab.hint ? tab.hint : (waiting ? 'Confirm ' : 'Add ') + tab.many + ' in ' + tab.label) + ' ↗';
    /* a kind the side panel of this editor holds (editor-content.js) is added right here: no way out is named */
    var panel = typeof window !== 'undefined' ? window.RevampEditorContent : null;
    if (panel && typeof panel.handles === 'function' && panel.handles(kind)) link.textContent = (waiting ? 'Confirm ' : 'Add ') + tab.many + ' here';
    note.appendChild(link);
  }
  function emptyPlaceOf(listParent) {
    var sec = listParent.closest('[data-rv-section]');
    if (!sec) return listParent;
    var words = (sec.innerText || sec.textContent || '').replace(/\s+/g, ' ').trim().length;
    var listWords = (listParent.innerText || listParent.textContent || '').replace(/\s+/g, ' ').trim().length;
    return words - listWords <= 600 ? sec : listParent;
  }
  /* A list written in a section of the design's own (RevampRecords.KEEP on its items: functions/lib/gen-markup.js
     repeatMarks) that no record was ever drawn into: with no record to show it stays as it was written, here and on
     the server (functions/lib/site-records.js keptAsWritten). */
  function keptAsWritten(parent, kind) {
    var items = Array.prototype.filter.call(parent.children, function (c) { return c.getAttribute('data-rv-repeat-template') === kind; });
    return !!items.length && items.every(function (c) { return c.hasAttribute(RevampRecords.KEEP) && !c.hasAttribute('data-rv-filled'); });
  }
  /* waiting: records of the kind that are not on the site (Invited or Tentative speakers or sponsors), for the notice */
  function markEmpty(doc, kind, waiting) {
    /* a button that opens a form (Register, or any other form) is never hidden with an empty section (pages
       saved before this rule may carry the mark) */
    Array.prototype.forEach.call(doc.querySelectorAll('a[data-register-cta][data-rv-nav-empty], a[data-rv-form][data-rv-nav-empty]'), function (a) { a.removeAttribute('data-rv-nav-empty'); });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-rv-repeat-template="' + kind + '"]'), function (el) {
      var parent = el.parentNode;
      if (!parent || keptAsWritten(parent, kind)) return;
      var had = parent.querySelector(':scope > [data-rv-empty-state]');
      if (had) {
        // the notice already there says it again, with today's count
        if (waiting) had.setAttribute('data-rv-empty-waiting', String(waiting)); else had.removeAttribute('data-rv-empty-waiting');
        fillEmptyNote(had, kind, !parent.hasAttribute('data-rv-empty'));
        return;
      }
      var place = emptyPlaceOf(parent);
      // a section with a form in it, or a button that opens one, is never hidden as empty: only the empty list is
      if (place !== parent && holdsForm(place)) place = parent;
      place.setAttribute('data-rv-empty', kind);
      var note = doc.createElement('div');
      note.setAttribute('data-rv-empty-state', kind);
      note.setAttribute('data-rv-editor', '');
      note.setAttribute('data-ed', 'none');
      note.setAttribute('style', 'margin:12px 0;padding:12px 16px;border:1px dashed rgba(128,128,128,.6);border-radius:8px;font:500 16px/1.5 Inter,Arial,sans-serif;color:inherit;opacity:.9;cursor:pointer');
      if (waiting) note.setAttribute('data-rv-empty-waiting', String(waiting));
      fillEmptyNote(note, kind, place !== parent);
      parent.insertBefore(note, parent.firstChild);
      /* marked as a whole now: a mark the list itself had from an earlier rule is not needed */
      if (place !== parent && parent.getAttribute('data-rv-empty') === kind) parent.removeAttribute('data-rv-empty');
      if (place !== parent && place.id) {
        Array.prototype.forEach.call(doc.querySelectorAll('a[href="#' + place.id + '"]'), function (a) {
          /* the menu's links only: a button elsewhere ("Join as partner") still stands for something real, and
             a Register button opens the registration form wherever its address points */
          if (!a.hasAttribute('data-register-cta') && !a.hasAttribute('data-rv-form') && a.closest('[data-rv-section="nav"], [data-rv-section="footer"]')) a.setAttribute('data-rv-nav-empty', '');
        });
      }
    });
  }
  /* A section holding a form — one drawn in place, or a button that opens one — is never hidden as empty; the
     page's own runtime and the server decide the same way (et-runtime.js emptySections, functions/lib/
     site-records.js holdsForm). A Register button holds it only when it is the page's only way to register: under
     an empty agenda it is one of many, and the section goes with its empty list instead of showing a heading, day
     chips and a button over nothing (UX-147). A form or a button can arrive after the section was marked as a
     whole (the Forms panel, the link pop-over, the AI): before every recorded step the mark moves from such a
     section to its empty list, so the page that is saved, previewed and published shows the button and the form. */
  var FORM_HOLDERS = 'a[data-rv-form], a[data-register-cta], [data-rv-form-embed]';
  function holdsForm(el) {
    return Array.prototype.some.call(el.querySelectorAll(FORM_HOLDERS), function (n) {
      if (n.closest('[data-rv-editor]')) return false;
      if (!n.hasAttribute('data-register-cta')) return true;
      return !Array.prototype.some.call(el.ownerDocument.querySelectorAll('a[data-register-cta]'), function (o) {
        return !el.contains(o) && !o.closest('[data-rv-editor], [data-rv-empty], .is-hidden-sec');
      });
    });
  }
  function keepFormSectionsShown(doc) {
    /* a link that now opens a form (it may have been a menu link to an empty section) is never hidden */
    Array.prototype.forEach.call(doc.querySelectorAll('a[data-rv-form][data-rv-nav-empty], a[data-register-cta][data-rv-nav-empty]'), function (a) { a.removeAttribute('data-rv-nav-empty'); });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-rv-section][data-rv-empty]'), function (sec) {
      if (!holdsForm(sec)) return;
      var kind = sec.getAttribute('data-rv-empty');
      sec.removeAttribute('data-rv-empty');
      Array.prototype.forEach.call(sec.querySelectorAll('[data-rv-repeat-template="' + kind + '"]'), function (el) {
        var parent = el.parentNode;
        if (!parent || parent === sec || parent.nodeType !== 1) return;
        parent.setAttribute('data-rv-empty', kind);
        var note = parent.querySelector(':scope > [data-rv-empty-state]');
        if (note) fillEmptyNote(note, kind, false);
      });
      // the menu's links to the section come back with it
      if (sec.id) Array.prototype.forEach.call(doc.querySelectorAll('a[href="#' + sec.id + '"][data-rv-nav-empty]'), function (a) { a.removeAttribute('data-rv-nav-empty'); });
    });
  }
  function markFilled(doc, kind) {
    Array.prototype.forEach.call(doc.querySelectorAll('[data-rv-empty="' + kind + '"]'), function (place) {
      place.removeAttribute('data-rv-empty');
      if (place.id) Array.prototype.forEach.call(doc.querySelectorAll('a[href="#' + place.id + '"][data-rv-nav-empty]'), function (a) { a.removeAttribute('data-rv-nav-empty'); });
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-rv-empty-state="' + kind + '"]'), function (n) { n.remove(); });
  }

  function applyGenericRepeat(canvas, kind, items) {
    if (!canvas || !canvas.doc || !items) return;
    if (!items.length) { markEmpty(canvas.doc, kind, items.waiting || 0); return; }
    markFilled(canvas.doc, kind);
    var lists = [];
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-repeat-template="' + kind + '"]'), function (el) {
      if (!el.parentNode) return;
      var list = lists.filter(function (l) { return l.parent === el.parentNode; })[0];
      if (list) list.standing.push(el); else lists.push({ parent: el.parentNode, standing: [el] });
    });
    lists.forEach(function (list) {
      var tpl = list.standing[0];
      var before = list.standing[list.standing.length - 1].nextSibling;
      var drawn = items.map(function (item) {
        var clone = tpl.cloneNode(true);
        clone.classList.remove('ed-selected', 'sec-active');
        fillGenericRepeatClone(clone, item, kind);
        return clone;
      });
      list.standing.forEach(function (el) { el.remove(); });
      drawn.forEach(function (clone) { list.parent.insertBefore(clone, before); });
    });
  }

  /* ---------- sections the event's records bring with them ----------
     What is entered in Content (speakers, agenda, partners, gallery, FAQs, contacts) shows on the site
     without anyone designing a section for it: when the event has records of a kind and nothing on the page
     shows that kind, a section for it is added when the editor opens — before the page's closing sections,
     in the order below. It is an ordinary section from then on (moved, hidden, restyled, redesigned), drawn
     in the site's own colours and fonts, and its items are the records (the same data-rv-repeat-template
     convention an AI-designed section uses, so the live page keeps it current). A section the owner
     deletes leaves a marker behind and is not added again.
     Not on an imported site: that page is one captured block with its own way of showing these. */
  var AUTO_KINDS = ['speakers', 'sessions', 'partners', 'glimpses', 'faq', 'contact'];
  var AUTO_SECTIONS = {
    speakers: { name: 'Speakers', title: 'Speakers', resource: 'speakers',
      item: '<article class="rva-card" data-rv-repeat-template="speakers"><img class="rva-photo" data-rv-field="photo" alt=""><h3 class="rva-name" data-rv-field="n">Speaker name</h3><p class="rva-line" data-rv-field="r">Designation</p><p class="rva-line rva-strong" data-rv-field="c">Company</p></article>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:28px}.rva-card{text-align:center}.rva-photo{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:14px;background:var(--rv-surface,#eef0f3);display:block;margin:0 0 14px}.rva-name{font-size:20px;line-height:1.25;margin:0 0 4px}.rva-line{font-size:15px;line-height:1.45;margin:0;opacity:.8}.rva-strong{font-weight:600;opacity:1}' },
    sessions: { name: 'Agenda', title: 'Agenda', resource: 'sessions',
      item: '<article class="rva-row" data-rv-repeat-template="sessions"><div class="rva-time" data-rv-field="time">Time</div><div class="rva-what"><h3 class="rva-name" data-rv-field="title">Session title</h3><p class="rva-line" data-rv-field="desc">What this session covers.</p><p class="rva-line rva-strong" data-rv-field="speakers">Speakers</p><p class="rva-line" data-rv-field="room">Room</p></div></article>',
      css: '.rva-list{display:flex;flex-direction:column}.rva-row{display:grid;grid-template-columns:190px 1fr;gap:24px;padding:22px 0;border-top:1px solid rgba(128,128,128,.3)}.rva-row:last-child{border-bottom:1px solid rgba(128,128,128,.3)}.rva-time{font-size:16px;font-weight:700;letter-spacing:.04em;color:var(--theme-color,#186bf9)}.rva-name{font-size:21px;line-height:1.25;margin:0 0 6px}.rva-line{font-size:16px;line-height:1.55;margin:0 0 4px;opacity:.82}.rva-strong{font-weight:600;opacity:1}@media (max-width:720px){.rva-row{grid-template-columns:1fr;gap:6px}}' },
    partners: { name: 'Partners', title: 'Our Partners', resource: 'partners',
      item: '<div class="rva-logo" data-rv-repeat-template="partners"><a class="rva-logo-link" data-rv-field="url"><img data-rv-field="logo" alt=""><span class="rva-line" data-rv-field="name">Partner name</span></a></div>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:22px}.rva-logo{background:#fff;border:1px solid rgba(128,128,128,.28);border-radius:12px;padding:22px 18px}.rva-logo-link{display:flex;flex-direction:column;align-items:center;gap:12px;text-decoration:none;color:#16181d}.rva-logo img{width:100%;height:76px;object-fit:contain}.rva-line{font-size:14px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin:0;text-align:center}' },
    glimpses: { name: 'Gallery', title: 'Glimpses', resource: 'gallery',
      item: '<figure class="rva-shot" data-rv-repeat-template="glimpses"><img data-rv-field="imageUrl" alt=""><figcaption class="rva-line" data-rv-field="caption">Caption</figcaption></figure>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:18px}.rva-shot{margin:0}.rva-shot img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;display:block;background:var(--rv-surface,#eef0f3)}.rva-line{font-size:14px;line-height:1.45;margin:8px 0 0;opacity:.8}' },
    faq: { name: 'FAQs', title: 'Frequently Asked Questions', resource: 'faqs',
      item: '<div class="rva-qa" data-rv-repeat-template="faq"><h3 class="rva-name" data-rv-field="t">Question goes here</h3><p class="rva-line" data-rv-field="d">Answer goes here.</p></div>',
      css: '.rva-list{display:flex;flex-direction:column;max-width:860px}.rva-qa{padding:22px 0;border-top:1px solid rgba(128,128,128,.3)}.rva-qa:last-child{border-bottom:1px solid rgba(128,128,128,.3)}.rva-name{font-size:20px;line-height:1.3;margin:0 0 8px}.rva-line{font-size:17px;line-height:1.65;margin:0;opacity:.85}' },
    contact: { name: 'Contact', title: 'Contact Us', resource: 'contacts',
      item: '<div class="rva-contact" data-rv-repeat-template="contact"><p class="rva-label" data-rv-field="label">For queries</p><h3 class="rva-name" data-rv-field="name">Contact name</h3><p class="rva-line" data-rv-field="email">name@example.com</p><p class="rva-line" data-rv-field="phone">+00 00000 00000</p></div>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:22px}.rva-contact{background:var(--rv-surface,#f5f6f8);border-radius:12px;padding:24px}.rva-label{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--theme-color,#186bf9);margin:0 0 8px}.rva-name{font-size:20px;line-height:1.25;margin:0 0 8px}.rva-line{font-size:16px;line-height:1.5;margin:0}' },
    /* "What people say" (the owner, 5 Dec 2026): the event's testimonials (Content › Testimonials — the one list search
       engines are given too), as cards, one to three across. Not in AUTO_KINDS: it is added by hand, once, from Add
       section (insertSection, spec.records), never by the records themselves. Each card is a figure: the words in a
       blockquote, who said them in its caption (photo, name, role, company — what the record does not have is left out). */
    testimonials: { name: 'What people say', title: 'What people say', resource: 'testimonials',
      item: '<figure class="rva-say" data-rv-repeat-template="testimonials"><blockquote class="rva-quote"><p data-rv-field="text">What they said about the event, in their own words.</p></blockquote>' +
        '<figcaption class="rva-who"><img class="rva-face" data-rv-field="photo" alt=""><span class="rva-by"><span class="rva-name" data-rv-field="name">Name</span>' +
        '<span class="rva-line" data-rv-field="role">Role</span><span class="rva-line rva-strong" data-rv-field="company">Company</span></span></figcaption></figure>',
      css: '.rva-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),420px));justify-content:center;gap:24px;align-items:stretch}' +
        '.rva-say{margin:0;display:flex;flex-direction:column;justify-content:space-between;gap:22px;padding:28px;border-radius:var(--rv-radius,14px);background:var(--rv-surface,#f5f6f8);border-top:3px solid var(--theme-color,#186bf9);box-sizing:border-box;min-width:0}' +
        '.rva-quote{margin:0;padding:0;border:0;background:none;font-size:18px;line-height:1.6;font-style:normal;quotes:"\\201C" "\\201D";overflow-wrap:anywhere}' +
        '.rva-quote p{margin:0}.rva-quote p::before{content:open-quote}.rva-quote p::after{content:close-quote}' +
        '.rva-who{display:flex;align-items:center;gap:12px;min-width:0}.rva-face{width:48px;height:48px;border-radius:50%;object-fit:cover;flex:0 0 auto}.rva-face:not([src]){display:none}' +
        '.rva-by{display:flex;flex-direction:column;min-width:0}.rva-name{font-size:16px;line-height:1.3;font-weight:700}.rva-line{font-size:14px;line-height:1.45;opacity:.8}.rva-strong{font-weight:600;opacity:1}' +
        '@media (max-width:720px){.rva-say{padding:22px}.rva-quote{font-size:17px}}' }
  };
  /* what a section picked from the gallery of designs is called -> the kind of record it is for */
  function kindForName(name) {
    var n = String(name || '').toLowerCase();
    if (/speaker/.test(n)) return 'speakers';
    if (/agenda|session|schedule/.test(n)) return 'sessions';
    if (/sponsor|partner/.test(n)) return 'partners';
    if (/glimpse|gallery/.test(n)) return 'glimpses';
    if (/faq|question/.test(n)) return 'faq';
    if (/contact/.test(n)) return 'contact';
    if (/^what people say$/.test(n.trim())) return 'testimonials';
    return '';
  }
  var CONTENT_MAP_KIND = { speakers: ['speakers'], sessions: ['agenda', 'sessions'], partners: ['partners'], glimpses: ['glimpses'], faq: ['faq'], contact: ['contact'], testimonials: [] };
  /* whether the page already shows the kind somewhere — or the owner took its section away on purpose */
  function kindPlaced(kind) {
    var doc = canvas.doc;
    if (doc.querySelector('[data-rv-repeat-template="' + kind + '"], [data-rv-auto="' + kind + '"], template[data-rv-auto-off="' + kind + '"]')) return true;
    var map = ((canvas.template.content || {}).map) || [];
    return map.some(function (m) {
      return CONTENT_MAP_KIND[kind].indexOf(m.from) !== -1 && !!doc.querySelector('[data-rv-section="' + String(m.section || '').replace(/["\\]/g, '\\$&') + '"]');
    });
  }
  /* for the Add section dialog: the kind of record a design of this name shows ('faq', 'speakers'…) when the page has
     its section already, else ''. A second one is not offered: its ready-made design would be added as a plain band
     with no records in it ("FAQ - Focus" gave a heading and no questions: user test, 5 Dec 2026). */
  function recordsOnPage(name) {
    if (!canvas || remounting || /^imported-/.test(canvas.template.id || '')) return '';
    var kind = kindForName(name);
    try { return kind && kindPlaced(kind) ? kind : ''; } catch (e) { return ''; }
  }
  function createAutoSection(kind) {
    var spec = AUTO_SECTIONS[kind], doc = canvas.doc, type = 'auto-' + kind;
    var scope = '[data-rv-auto="' + kind + '"]';
    /* every rule is tied to this section, so the class names mean nothing anywhere else on the page */
    var rules = '.rva-wrap{max-width:1200px;margin:0 auto}.rva-title{font-family:var(--heading-font-family,inherit);font-size:clamp(28px,3vw,38px);line-height:1.1;margin:0 0 36px}.rva-name{font-family:var(--heading-font-family,inherit)}' + spec.css;
    var css = scope + '{padding:clamp(56px,8vw,112px) 24px;background:var(--rv-bg,transparent);color:var(--rv-text,inherit);font-family:var(--body-font-family,inherit)}' +
      rules.replace(/(^|[{}])\s*([^{}@]+)\{/g, function (all, lead, sel) {
        return lead + sel.split(',').map(function (x) { return scope + ' ' + x.trim(); }).join(',') + '{';
      });
    var el = doc.createElement('section');
    el.setAttribute('data-rv-section', type);
    el.setAttribute('data-rv-auto', kind);
    el.setAttribute('data-sec-name', spec.name);
    if (!doc.getElementById(kind)) el.id = kind;
    el.innerHTML = '<div class="rva-wrap"><h2 class="rva-title">' + spec.title + '</h2><div class="rva-list">' + spec.item + '</div></div><style data-rv-auto-css>' + css + '</style>';
    return el;
  }
  function addAutoSection(kind, afterSec) {
    var el = createAutoSection(kind);
    canvas.insertSection(el, afterSec || null);
    canvas.retag(el);
    return el;
  }
  /* resolves the kinds a section was added for (none, most of the time) */
  function ensureAutoSections() {
    if (!canvas || !eventId || /^imported-/.test(canvas.template.id || '')) return Promise.resolve([]);
    var wanted = AUTO_KINDS.filter(function (kind) { return !kindPlaced(kind); });
    if (!wanted.length) return Promise.resolve([]);
    return Promise.all(wanted.map(function (kind) {
      // only records the site shows bring a section: not a speaker or sponsor who is Invited or Tentative
      return RevampCore.fetchSub(AUTO_SECTIONS[kind].resource, eventId).then(function (rows) { return rows && RevampRecords.onSite(kind, rows).length ? kind : ''; }, function () { return ''; });
    })).then(function (found) {
      var added = [];
      // each goes after the one before it, so they come in AUTO_KINDS order
      var after = null;
      found.filter(Boolean).forEach(function (kind) {
        if (kindPlaced(kind)) return;
        after = addAutoSection(kind, after);
        added.push(kind);
      });
      return added;
    });
  }

  /* Mirrors fetchMapContent() below, one layer over: detection is findRepeatKindsInDom()
     (scans the mounted DOM for data-rv-repeat-template) instead of a content.map `from` scan, and
     translation goes through GENERIC_REPEAT_SOURCES (the *Flat translators) instead of
     RevampDraw.MAP_SOURCES. A ported template never has data-rv-repeat-template elements, so this
     resolves null for it with zero extra fetches; a `gen-` template's empty content.map means the OTHER
     function's `from` scan finds nothing for it — the two detection paths are complementary, never
     competing for the same template. Same "couldn't fetch" vs "confirmed empty" handling as
     fetchMapContent(). unread: what could not be read is added to it, when given. */
  function fetchGenericRepeatOverlay(unread) {
    if (!canvas || !eventId) return Promise.resolve(null);
    var kinds = findRepeatKindsInDom(canvas);
    if (!kinds.length) return Promise.resolve(null);
    var resourceNames = [];
    kinds.forEach(function (kind) {
      (isOwnList(kind) ? ['lists'] : GENERIC_REPEAT_SOURCES[kind].resources).forEach(function (r) { if (resourceNames.indexOf(r) === -1) resourceNames.push(r); });
    });
    return Promise.all(resourceNames.map(function (r) {
      return RevampCore.fetchSub(r, eventId).catch(function (err) { noteUnread(unread, r, err); return null; });
    })).then(function (results) {
      var byResource = {};
      resourceNames.forEach(function (name, i) { byResource[name] = results[i]; });
      var overlay = {};
      if (Array.isArray(byResource.lists)) {
        ownLists = {};
        byResource.lists.forEach(function (l) { if (l && l.id) ownLists[l.id] = l; });
      }
      kinds.forEach(function (kind) {
        /* one of the event's own lists: its rows; one the event does not have (deleted since) has none. Lists that
           could not be read leave the block as it is */
        if (isOwnList(kind)) {
          if (Array.isArray(byResource.lists)) overlay[kind] = RevampRecords.listItems(ownLists[RevampRecords.listId(kind)]);
          return;
        }
        var cfg = GENERIC_REPEAT_SOURCES[kind];
        var inputs = cfg.resources.map(function (r) { return byResource[r]; });
        if (inputs[0] == null) return;   // the kind's own records could not be fetched — leave it untouched
        /* confirmed empty (the fetch worked and there are none): the list's sample item is not this event's */
        if (Array.isArray(inputs[0]) && !inputs[0].length) { overlay[kind] = []; return; }
        /* records, none of them on the site (every speaker or sponsor Invited or Tentative): empty, as on the
           site (functions/lib/site-records.js), and the notice says how many are waiting to be confirmed */
        var items = cfg.translate.apply(null, inputs);
        if (!items) { items = []; items.waiting = inputs[0].length - RevampRecords.onSite(kind, inputs[0]).length; }
        overlay[kind] = items;
      });
      return Object.keys(overlay).length ? overlay : null;
    });
  }

  /* The records of the kinds this MOUNTED template's own content.map lists (never more: a template with no speaker,
     sponsor, FAQ, contact or gallery section asks for nothing), in the words its rules read (RevampDraw.mapContent)
     -> Promise<content | null>. Content's records are what the page shows: a kind confirmed empty — read, and none
     to show — is an empty list, which takes the template's model card and earlier records' cards off the page
     (TPL-007, TPL-008). A kind whose records could not be read (not signed in, offline, a failed request) is left
     exactly as it is: "could not tell" is never "none" — and added to `unread`, when given. */
  function fetchMapContent(unread) {
    if (!canvas || !eventId || !window.RevampDraw) return Promise.resolve(null);
    var entries = RevampDraw.mapEntries((canvas.template.content || {}).map);
    if (!entries.length) return Promise.resolve(null);
    var resources = [];
    entries.forEach(function (m) {
      RevampDraw.MAP_SOURCES[m.kind].forEach(function (r) { if (resources.indexOf(r) === -1) resources.push(r); });
    });
    return Promise.all(resources.map(function (r) {
      // null: could not be read, not "none"
      return RevampCore.fetchSub(r, eventId).catch(function (err) { noteUnread(unread, r, err); return null; });
    })).then(function (results) {
      var rows = {};
      resources.forEach(function (name, i) { if (Array.isArray(results[i])) rows[name] = results[i]; });
      // a kind is drawn only when every list it is made from was read
      entries.forEach(function (m) {
        var from = RevampDraw.MAP_SOURCES[m.kind];
        if (from.some(function (r) { return !rows[r]; })) delete rows[from[0]];
      });
      var content = RevampDraw.mapContent(rows);
      return Object.keys(content).length ? content : null;
    });
  }
  /* A real template's section with no record to show (RevampDraw.drawMapLists marks it data-rv-empty: the live page
     hides it) says so here, at the top of its list, in the words an AI-designed page's empty list uses (markEmpty,
     fillEmptyNote) — with how many speakers or sponsors are waiting to be confirmed. Editor-only (data-rv-editor). */
  function noteMapEmpty(place, list, kind, waiting) {
    var note = list.querySelector(':scope > [data-rv-empty-state="' + kind + '"]');
    if (!note) {
      note = list.ownerDocument.createElement('div');
      note.setAttribute('data-rv-empty-state', kind);
      note.setAttribute('data-rv-editor', '');
      note.setAttribute('data-ed', 'none');
      note.setAttribute('style', 'box-sizing:border-box;margin:12px 0;padding:12px 16px;border:1px dashed rgba(128,128,128,.6);border-radius:8px;font:500 16px/1.5 Inter,Arial,sans-serif;color:inherit;opacity:.9;cursor:pointer;grid-column:1/-1;flex:1 1 100%;width:100%;text-align:left;list-style:none');
      list.insertBefore(note, list.firstChild);
    }
    if (waiting) note.setAttribute('data-rv-empty-waiting', String(waiting)); else note.removeAttribute('data-rv-empty-waiting');
    fillEmptyNote(note, kind, true);
  }
  /* the neutral picture of a speaker without a photo, on the page's own host like every asset the loader links (a
     save makes it root-relative) */
  function avatarAddress() {
    try { return new URL('/templates/_shared/img/rv-avatar.svg', canvas.doc.baseURI).href; } catch (e) { return '/templates/_shared/img/rv-avatar.svg'; }
  }
  /* The event's name, date and place as Basics hold them, in every element of the page that follows them
     (RevampDraw.drawFacts: data-rv-bind; a real template's content.bind and an AI-designed site's banner and top bar
     marked on a page made before they carried it). An element with nothing to show says where to add it. The server
     draws the same on every save and every change in Content or Basics (functions/lib/site-records.js): TPL-009,
     TPL-026, BE-040. An imported site shows its own copy. -> true when the page changed */
  function drawEventFacts() {
    var tpl = String(templateId || '');
    if (!canvas || !canvas.doc || !currentEvent || !window.RevampDraw || /^imported-/.test(tpl)) return false;
    var report = RevampDraw.drawFacts(canvas.doc, currentEvent, {
      fill: RevampFill, binds: (canvas.template.content || {}).bind, generated: /^gen-/.test(tpl), hint: true, retag: canvas.retag
    });
    return report.sections.length > 0;
  }

  /* Runs once per boot(), right after resolveInitialContent() has settled the canvas into whatever base
     state it was going to have (a restored local snapshot, a freshly-applied hand-off, or the template's
     own blank sample content) — see boot()'s own call site. Scoped deliberately to "the editor just
     (re)opened", not live sync: a Content-tab or Basics edit shows up here the NEXT time this page loads (the
     staged copy has it at once: the server draws it). Only the record lists and the event's own details are
     drawn: nothing else of the page changes, no section is hidden or shown by it, and no AI-provenance badge
     appears because it ran. */
  function applySubcollectionOverlay() {
    return ensureAutoSections().then(function (added) { addedAtOpening = added; return drawRecords(added.length > 0); });
  }
  /* ---------- a section the editor added as it opened (NEW-1) ----------
     The console sends the person here to add one ("Open the site editor to add the “Agenda” section … Press Save there
     to keep it"), and the editor adds it as the page opens (ensureAutoSections). That is a change to the site nobody
     would see until it is saved, so it is never only "Updated automatically": the words under the name say "Unsaved
     changes", Save shows its dot, a line above the page names what was added, and leaving asks first. Save keeps it as
     the editor's own update, apart from the person's changes (UX-076). */
  var addedAtOpening = [];          // the kinds a section was added for as the page opened, until a save keeps them
  var addedNoteGone = false;        // the line about them was dismissed for this visit
  function addedSectionsLeft() {
    if (!canvas || !canvas.doc || !addedAtOpening.length) return [];
    var doc = canvas.doc;
    return addedAtOpening.filter(function (kind) {
      var sec = doc.querySelector('[data-rv-auto="' + kind + '"]');
      return !!sec && !sec.classList.contains('is-hidden-sec');
    });
  }
  // the added sections still on the page while it is not saved
  function addedUnsaved() { return addedSectionsLeft().length > 0 && isDirty(); }
  function kindsWords(kinds) {
    var names = kinds.map(function (k) { return '“' + AUTO_SECTIONS[k].name + '”'; });
    var recs = kinds.map(function (k) { return (window.RevampRecords && RevampRecords.TABS[k] && RevampRecords.TABS[k].many) || 'records'; });
    function list(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]; }
    return { names: list(names), recs: list(recs), many: kinds.length > 1, first: names[0] };
  }
  /* "An “Agenda” section was added for your sessions — press Save to keep it." */
  function addedLine(kinds) {
    var w = kindsWords(kinds);
    return w.many ? w.names + ' sections were added for your ' + w.recs + ' — press Save to keep them.'
      : (/^“(?:[AEIOU]|FAQ)/.test(w.first) ? 'An ' : 'A ') + w.first + ' section was added for your ' + w.recs + ' — press Save to keep it.';
  }
  // what the automatic version is noted as, and what leaving names: "the “Agenda” section added for your sessions"
  function addedPhrase(kinds) {
    var w = kindsWords(kinds);
    return 'the ' + w.names + ' section' + (w.many ? 's' : '') + ' added for your ' + w.recs;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  var addedNoteSaid = '';
  function noteAddedSections() {
    var left = addedSectionsLeft();
    if (!left.length || !isDirty()) {
      if (addedNoteSaid) { clearNotice('auto-sections'); addedNoteSaid = ''; }
      // kept by a save (or taken off the page): from now on it is a section like any other
      if (!left.length || (siteInfo && siteInfo.savedVersion)) addedAtOpening = [];
      return;
    }
    // the first save of a site Create Event just made keeps it by itself; a save on its way says nothing new
    if (saving || firstSaveDue || firstSavePending || addedNoteGone) return;
    var line = addedLine(left);
    if (line === addedNoteSaid) return;
    addedNoteSaid = line;
    showNotice('auto-sections', {
      kind: 'info', text: addedLine(left), dismissible: true,
      actions: [
        { label: left.length > 1 ? 'Show them' : 'Show it', onClick: function () {
          var sec = canvas && canvas.doc.querySelector('[data-rv-auto="' + addedSectionsLeft()[0] + '"]');
          if (sec) { selectSection(sec); canvas.scrollToSection(sec); }
        } },
        { label: 'Save', onClick: function () { saveToStaging().then(null, function () {}); } }
      ],
      onDismiss: function () { addedNoteGone = true; addedNoteSaid = ''; }
    });
  }
  /* The previous edition's speakers (built by the server, functions/lib/prev-sections.js) carry each speaker's
     profile — their sessions at that edition, LinkedIn, text — for the visitor's pop-up. A page saved before
     they did keeps its cards as they were; the profiles are added to them here from the server's current build
     of the section, card by card by the speaker's name: nothing else of a card changes, a card the owner renamed
     or added gets none, and a section that already has them is not asked about again. Resolves true when the
     page changed; never rejects. */
  function refreshPreviousProfiles() {
    var doc = canvas && canvas.doc, id = canvas && canvas.template && canvas.template.id;
    var sec = doc && /^gen-/.test(String(id || '')) ? doc.querySelector('[data-rv-section="previous-speakers"]') : null;
    if (!sec || sec.hasAttribute('data-rv-profiles') || sec.querySelector('[data-rv-profiles]') || !sec.querySelector('.pe-spk-card') || sec.querySelector('template[data-rv-profile]')) return Promise.resolve(false);
    function key(n) { return String((n && n.textContent) || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
    return apiGet('/api/generated-section?eventId=' + encodeURIComponent(String(id).slice(4)) + '&id=previous-speakers')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) {
        var built = res && typeof res.html === 'string' ? res.html : '';
        if (!/<template data-rv-profile>/.test(built)) return false;
        // parsed inert: a <template>'s content never runs or loads anything
        var holder = doc.createElement('template');
        holder.innerHTML = built;
        var byName = {};
        Array.prototype.forEach.call(holder.content.querySelectorAll('.pe-spk-card'), function (c) {
          var k = key(c.querySelector('.pe-spk-name'));
          if (k && !byName[k]) byName[k] = c;
        });
        var added = 0;
        Array.prototype.forEach.call(sec.querySelectorAll('.pe-spk-card'), function (card) {
          var from = byName[key(card.querySelector('.pe-spk-name'))];
          var tpl = from && from.querySelector('template[data-rv-profile]');
          if (!tpl || card.querySelector('template[data-rv-profile]')) return;
          added++;
          // the parts the pop-up reads the card's own text from, by the class they share with the new build
          ['group', 'name', 'role', 'co'].forEach(function (part) {
            var mark = from.querySelector('[data-rv-profile-' + part + ']'), cls = mark && mark.classList[0];
            var own = cls && card.querySelector('.' + cls);
            if (own) own.setAttribute('data-rv-profile-' + part, '');
          });
          card.appendChild(doc.importNode(tpl, true));
        });
        // nothing matched (every card renamed, say): the page is left exactly as it was, and asked about again next time
        if (!added) return false;
        sec.setAttribute('data-rv-profiles', '');
        if (typeof canvas.retag === 'function') { try { canvas.retag(sec); } catch (e) { /* the editor's own tagging */ } }
        return true;
      })
      .then(null, function () { return false; });
  }

  /* The event's records (Content) drawn into the page as it stands, and nothing else: the undo history is not
     touched. -> Promise<true when anything was drawn>; rejected when the records could not be read or drawn.
     drawRecords is this and then the page's baseline; a change in progress uses it on its own (the check that a
     records section reworked around a new picture kept its records, in runAiTurn), since baking the baseline in
     the middle of a change would make its Undo step lose what came before it. unread: the lists that could not be
     read are added to it, when given (their sections are left as they were). */
  function fillRecords(sectionsAdded, unread) {
    // Both detection paths run together — content.map `from` (ported templates) and the DOM
    // data-rv-repeat-template convention (AI-bespoke `gen-` templates) — and contribute additively to
    // one merged apply pass; see fetchGenericRepeatOverlay()'s own comment on why they never compete.
    return Promise.all([fetchMapContent(unread), fetchGenericRepeatOverlay(unread), refreshPreviousProfiles()]).then(function (results) {
      var content = results[0], repeatOverlay = results[1];
      var changed = !!sectionsAdded || results[2] === true;
      if (content) {
        var drawn = RevampDraw.drawMapLists(canvas.doc, (canvas.template.content || {}).map, content, {
          fill: RevampFill, avatar: avatarAddress(), retag: canvas.retag, notice: noteMapEmpty
        });
        if (drawn.sections.length) changed = true;
      }
      if (repeatOverlay) {
        Object.keys(repeatOverlay).forEach(function (kind) {
          applyGenericRepeat(canvas, kind, repeatOverlay[kind]);
          changed = true;
        });
      }
      if (drawEventFacts()) changed = true;
      if (noteManySpeakers()) changed = true;
      return changed;
    });
  }
  /* A list of more than 12 speakers is marked (RevampDraw.markMany: data-rv-many="speakers", as the server marks it
     on every save), and says here what a visitor gets of it: the canvas always shows everyone, the published and
     previewed page the first 12 with "View all" and a search (templates/_shared/rv-speakers.js). The note is the
     editor's own (data-rv-editor: never saved) and carries no text of its own (its words are drawn by
     editor-canvas.css from data-rv-many-note), so it is nothing a visitor would see and never makes the page read
     as changed. -> true when a mark changed */
  var MANY_NOTE = 'Visitors see the first 12 with View all and a search';
  function noteManySpeakers() {
    if (!canvas || !canvas.doc || !window.RevampDraw || typeof RevampDraw.markMany !== 'function') return false;
    var changed = RevampDraw.markMany(canvas.doc).length > 0;
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-many-note]'), function (n) {
      if (!n.parentNode || !n.parentNode.hasAttribute || !n.parentNode.hasAttribute('data-rv-many')) n.remove();
    });
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-many="speakers"]'), function (list) {
      if (list.querySelector(':scope > [data-rv-many-note]')) return;
      var note = canvas.doc.createElement('div');
      note.setAttribute('data-rv-many-note', MANY_NOTE);
      note.setAttribute('data-rv-editor', '');
      note.setAttribute('data-ed', 'none');
      note.setAttribute('role', 'note');
      note.setAttribute('aria-label', MANY_NOTE);
      list.insertBefore(note, list.firstChild);
    });
    return changed;
  }
  function drawRecords(sectionsAdded) {
    /* whether the page stands as the version it was saved as (Save has nothing to do), and what a visitor sees on it */
    var asSaved = !!(canvas && savedMark && savedMark.hash && savedMark.hash === snapHash(undoStack[undoPtr]));
    var seen = asSaved ? pageSeen(canvas.doc && canvas.doc.body) : '';
    var unread = [];
    return fillRecords(sectionsAdded, unread).then(function (changed) {
      tellRecordsRead(unread, null);
      if (!changed) return;
      // bakes the overlay into THIS session's baseline, same as any other edit — so Ctrl+Z doesn't revert
      // past it, and it rides along in the snapshot persist() already saves for every other reason.
      var snap = canvas.snapshot(undoStack[undoPtr]);
      undoStack[undoPtr] = snap;
      /* Records drawn again that show what the page showed (on a page saved before records carried their ids, only
         those ids are new) leave it the saved version: no "Updated automatically" for what nobody would see, Save
         has nothing to do, and leaving asks nothing (UX-076). What a visitor would see is an update, told as one. */
      if (asSaved && pageSeen(canvas.doc && canvas.doc.body) === seen) writeMark({ version: savedMark.version, hash: snapHash(snap) });
      return persist(snap);
    }, function (err) {
      // Never blocks the editor loading over this — same fail-soft posture as every other RevampCore
      // admin call in this app (not signed in yet, offline, a transient 500, …): the canvas still has
      // whatever resolveInitialContent() already gave it, which is strictly better than failing to load.
      // The owner is told (TPL-010).
      tellRecordsRead(unread, err || new Error('The records could not be drawn.'));
    }).catch(function (err) {
      if (window.console) console.warn('[RevampTemplateUI] The records drawn could not be kept in this browser:', err);
    });
  }
  /* Content's lists that could not be read are left on the page as it was saved, and the owner is told so in a notice
     that stays above the canvas (TPL-010) — never only in the console. A later read that works (Try again, the next
     opening, a records change) takes it away. */
  function noteUnread(unread, resource, err) {
    if (unread && unread.indexOf(resource) === -1) unread.push(resource);
    if (window.console) console.warn('[RevampTemplateUI] Could not read ' + resource + ' from Content:', err && err.status, err && err.message);
  }
  function tellRecordsRead(unread, err) {
    if (!unread.length && !err) { clearNotice('records-unread'); return; }
    if (err && window.console) console.warn('[RevampTemplateUI] Could not load real Content-tab data:', err);
    showNotice('records-unread', {
      kind: 'warn',
      text: 'Content could not be loaded — what you see may be out of date.',
      details: 'The speakers, sponsors, sessions and other lists kept in Content could not be read just now, so the page shows them as they were when it was last saved. Try again, or reload the editor.',
      actions: [{ label: 'Try again', onClick: function () { drawRecords(false); } }],
      dismissible: true
    });
  }

  /* ---------- the event's records changed without leaving the editor (editor-content.js) ----------
     The owner, 12 Dec 2026: "Speakers, agenda and sponsors edited in a side panel: no leaving the editor to add a
     speaker." The panel writes a record through the console's own routes (RevampCore) and then calls this: the page
     draws Content again as it does on opening — a section for a kind that had none is added the same way
     (ensureAutoSections), with the same "press Save to keep it" line — and the saved site is brought up to date the
     way the console does it after a change in Content (RevampCore.stageSiteContent: a version of its own, "Content:
     1 speaker added"). A page that stood as its saved version stands as the new one afterwards, so Save has nothing
     to do; one that was "Updated automatically" stays that; a page with the person's own unsaved changes keeps them
     unsaved. Waits while ETB2B AI is applying a change.
     o.reveal { kind, id }: the record's card (else its section) is brought into view once drawn.
     -> Promise<{ drawn, added: [kind], placed: { kind: true }, imported, staged }>; never rejects. */
  function redrawRecords(o) {
    o = o || {};
    var none = { drawn: false, added: [], placed: {}, imported: false, staged: null };
    if (!canvas || remounting || !eventId) return Promise.resolve(none);
    return new Promise(function (done) {
      whenAiIdle(function () {
        if (!canvas || remounting) { done(none); return; }
        flush();
        var wasSaved = !saving && !isDirty();
        var auto = !wasSaved && autoOnly() ? autoPoint() : null;
        var seen = recordsSeen(), was = undoStack[undoPtr], added = [], changed = false, after = null;
        ensureAutoSections().then(function (kinds) {
          added = kinds || [];
          added.forEach(function (kind) { if (addedAtOpening.indexOf(kind) === -1) addedAtOpening.push(kind); });
          if (added.length) addedNoteGone = false;
          return drawRecords(added.length > 0);
        }).then(function () {
          if (!canvas || remounting) return null;
          after = undoStack[undoPtr];
          changed = !canvas.sameSnapshot(after, was);
          /* only the editor's own updates were on the page: these records are one more of them (UX-076) */
          if (changed && auto && !added.length) {
            var told = auto.names.slice();
            recordsNamed(seen).forEach(function (n) { if (told.indexOf(n) === -1) told.push(n); });
            autoPoints.push({ ptr: undoPtr, hash: snapHash(after), html: canvas.serialize(), names: told });
          }
          if (added.length) sectionsChanged();
          pageChanged();
          revealRecord(o.reveal);
          /* the saved site follows Content, as after a change made in the console */
          return RevampCore.stageSiteContent ? RevampCore.stageSiteContent(eventId).then(null, function (err) {
            if (window.console) console.warn('[RevampTemplateUI] The change in Content could not be put on the saved site:', err && err.status, err && err.message);
            return null;
          }) : null;
        }).then(function (staged) {
          /* the page showed its saved version, and the saved site now shows these records too: it stands as that
             version (nothing typed since, no save on its way) */
          if (staged && staged.version && !staged.notSaved && wasSaved && changed && !added.length && canvas && !remounting && !saving && undoStack[undoPtr] === after) {
            onSavedVersion(staged.version);
            siteInfo = siteInfo || { required: true };
            siteInfo.savedVersion = staged.version;
            if (staged.pending) siteInfo.pending = { id: staged.pending.id, toVersion: staged.pending.toVersion };
          }
          renderSiteState();
          var placed = {}, imported = /^imported-/.test((canvas && canvas.template.id) || '');
          if (canvas && !remounting && window.RevampRecords) {
            RevampRecords.KINDS.forEach(function (kind) {
              try { if (CONTENT_MAP_KIND[kind] && kindPlaced(kind) && !canvas.doc.querySelector('template[data-rv-auto-off="' + kind + '"]')) placed[kind] = true; } catch (e) { /* not told */ }
            });
          }
          done({ drawn: changed, added: added, placed: placed, imported: imported, staged: staged || null });
        }).then(null, function (err) {
          if (window.console) console.warn('[RevampTemplateUI] The records could not be drawn again:', err);
          done(none);
        });
      });
    });
  }
  /* a record's card on the page (else the section of its kind), scrolled into view */
  function revealRecord(r) {
    if (!r || !canvas || !canvas.doc) return;
    try {
      var id = String(r.id || '').replace(/["\\]/g, '\\$&'), kind = String(r.kind || '').replace(/["\\]/g, '\\$&');
      var card = id ? canvas.doc.querySelector('[data-rv-section] [data-rv-id="' + id + '"]') : null;
      var place = card || (kind ? canvas.doc.querySelector('[data-rv-repeat-template="' + kind + '"], [data-rv-item="' + kind + '"], [data-rv-empty-state="' + kind + '"]') : null);
      var sec = place && place.closest('[data-rv-section]');
      if (!sec || sec.classList.contains('is-hidden-sec')) return;
      if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center' });
      else canvas.scrollToSection(sec);
    } catch (e) { /* the page stays where it is */ }
  }
  /* the toolbar's "Edit this speaker" / "Add speakers", and the empty list's link: the panel, on that record or tab */
  function contentPanelFor(kind) {
    var P = window.RevampEditorContent;
    return P && typeof P.handles === 'function' && typeof P.open === 'function' && P.handles(kind) ? P : null;
  }
  function openContentPanel(rec) {
    var P = rec && contentPanelFor(rec.kind);
    if (!P) return false;
    var waiting = rec.state === 'empty' && rec.el.hasAttribute('data-rv-empty-waiting');
    P.open(rec.kind, rec.state === 'record' ? { id: rec.el.getAttribute('data-rv-id') || '' } : { add: !waiting });
    return true;
  }

  /* ---------- fonts on offer ----------
     A font is set as a CSS stack: the family, then the kind of font the browser falls back to while the family
     loads or when it cannot be had. The canvas loads the family's stylesheet itself (editor-canvas.js). */
  var FONT_KINDS = { 'Inter': 'sans-serif', 'Manrope': 'sans-serif', 'Poppins': 'sans-serif', 'Montserrat': 'sans-serif',
    'Fraunces': 'serif', 'Playfair Display': 'serif', 'Lora': 'serif', 'Noticia Text': 'serif', 'Merriweather': 'serif',
    'IBM Plex Mono': 'monospace' };
  var SHARED_FONTS = ['Inter', 'Manrope', 'Poppins', 'Fraunces', 'Playfair Display', 'Lora', 'Noticia Text', 'IBM Plex Mono'];
  function firstFamily(stack) { return String(stack || '').split(',')[0].replace(/['"]/g, '').trim(); }
  function fontStack(family) {
    var kind = FONT_KINDS[family] ||
      (/mono|code/i.test(family) ? 'monospace' : /sans/i.test(family) ? 'sans-serif' : /serif|slab|display|garamond|baskerville|bodoni|caslon|georgia|times/i.test(family) ? 'serif' : 'sans-serif');
    return '"' + family.replace(/["\\]/g, '') + '", ' + kind;
  }
  /* the template's own fonts (template.json -> editorFonts, with the stacks its CSS expects) and then the shared ones */
  function fontChoices() {
    var own = (canvas && canvas.template.editorFonts) || {}, list = [], seen = {};
    Object.keys(own).forEach(function (label) {
      list.push({ label: label, stack: own[label] });
      seen[label.toLowerCase()] = seen[firstFamily(own[label]).toLowerCase()] = 1;
    });
    SHARED_FONTS.forEach(function (family) {
      if (!seen[family.toLowerCase()]) list.push({ label: family, stack: fontStack(family) });
    });
    return list;
  }
  /* the stack for a family named on its own (by the AI assistant, or read back from the page) */
  function stackFor(family) {
    family = firstFamily(family);
    var known = fontChoices().filter(function (f) { return f.label.toLowerCase() === family.toLowerCase() || firstFamily(f.stack).toLowerCase() === family.toLowerCase(); })[0];
    return known ? known.stack : fontStack(family);
  }

  /* ---------- applying a design proposed by the AI (Create Event's "Let AI design it", the chat panel) ----------
     Returns the settings that were left out because this site has nothing for them to act on. */
  function applyAiDesignToCanvas(canvas, design) {
    var skipped = [];
    if (!canvas || !design) return skipped;
    Object.keys(design).forEach(function (key) {
      var isFont = key === 'headingFont' || key === 'bodyFont';
      if (!canvas.design.supports(key) || !canvas.design.set(key, isFont ? stackFor(design[key]) : design[key])) skipped.push(key);
    });
    syncEtLogos();
    return skipped;
  }

  /* ---------- AI-provenance badges (Generate-from-Brief review gate) ----------
     editor-fill.js's apply() is the source of truth: it stamps data-ai-generated="true" (a content.map
     entry that actually ran and wrote real content) or data-ai-skipped="true" (no content.map entry
     targets that section at all) on the section itself, and only for an actual Generate-from-Brief draft.
     This renders the always-visible corner pill each attribute gets — plain markup inside the section, so
     it rides along in canvas.snapshot()'s saved outerHTML like everything else, no re-render needed on a
     later reload/restore. Visibility itself is pure CSS (editor-canvas.css, gated on html.show-ai-markers),
     so clearing the badge on edit (clearAiGenerated below) is just removing the attribute — the pill
     disappears on its own, one-way, with nothing to undo back on short of an actual Ctrl+Z to a prior
     snapshot (the same as undoing any other change). */
  var AI_SPARK_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg>';
  var AI_INFO_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>';

  /* data-rv-ai-mark (UX-104): a pill drawn now is the editor's drawing, like an embedded form's preview — never part of
     a snapshot (editor-canvas.js nodeHtml) nor of the saved page — so drawing the pills when the switch is turned on,
     or again after an undo, records nothing and makes nothing "unsaved". An AI-designed site has always had the marks
     and never the pills (they were drawn only for a brief's draft): the switch now shows them there too. Pills saved
     inside a page before this (a brief's draft) stay as they were. */
  function renderAiProvenanceBadges() {
    if (!canvas || !canvas.doc) return;
    // data-ed="none" (editor-canvas.js's walk()) is the template-authoring escape hatch for "never make this
    // editable" — the same one templates/README.md documents for template markup. Badges aren't template
    // markup, but they hit the exact same problem: canvas.restore() re-walks every section it rebuilds from a
    // snapshot string (every reload of an already-generated draft, and any undo/redo touching that section),
    // and by then these badges are already baked into the saved markup. Without data-ed="none", walk() would
    // tag the sparkle <svg>'s real <path>s data-editable="image" and the label <span> data-editable="text" on
    // every such rebuild — making the badge clickable/replaceable, and letting a click-out of its own text
    // fire exitEdit() -> clearAiGenerated(), silently stripping the real marker off a section nobody touched.
    // data-ed="none" makes walk() return before it ever calls descend() on the span, so neither it nor its
    // children are visited — and since it's a plain attribute on the span itself, it rides along in every
    // snapshot string same as the badge's own markup, so the skip holds on every future re-walk too, not just
    // the first mount.
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-ai-generated]'), function (sec) {
      if (sec.querySelector(':scope > .ai-prov-badge')) return;
      var span = canvas.doc.createElement('span');
      span.className = 'ai-prov-badge';
      span.setAttribute('data-ed', 'none');
      span.setAttribute('data-rv-ai-mark', '');
      span.innerHTML = AI_SPARK_SVG + '<span>AI-generated</span>';
      sec.insertBefore(span, sec.firstChild);
    });
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-ai-skipped]'), function (sec) {
      if (sec.querySelector(':scope > .ai-skip-badge')) return;
      var span = canvas.doc.createElement('span');
      span.className = 'ai-skip-badge';
      span.setAttribute('data-ed', 'none');
      span.setAttribute('data-rv-ai-mark', '');
      span.innerHTML = AI_INFO_SVG + '<span>Not generated — add manually</span>';
      sec.insertBefore(span, sec.firstChild);
    });
    // A2 — hero banner image/video: editor-fill.js stamps data-ai-media-skipped directly on the template's
    // own ported <img>/<video> elements it named via content.map's aiSkipMedia (image/video generation is
    // explicitly out of scope this pass — see editor-fill.js's header comment). Those elements can't host a
    // child badge themselves (an <img>/<video> can't contain child markup), so this is one badge per
    // SECTION, appended into the nearest [data-rv-section] ancestor instead — bottom-left (see
    // editor-canvas.css), so it never collides with that same section's own top-left .ai-prov-badge for its
    // (genuinely AI-written) text. Skipped when the section is already data-ai-skipped in full: that
    // section's one .ai-skip-badge already says "not generated" for everything in it, media included.
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-ai-media-skipped]'), function (el) {
      var sec = el.closest('[data-rv-section]');
      if (!sec || sec.hasAttribute('data-ai-skipped')) return;
      if (sec.querySelector(':scope > .ai-media-skip-badge')) return;
      var span = canvas.doc.createElement('span');
      span.className = 'ai-media-skip-badge';
      span.setAttribute('data-ed', 'none');
      span.setAttribute('data-rv-ai-mark', '');
      span.innerHTML = AI_INFO_SVG + '<span>Template photo/video — replace manually</span>';
      sec.appendChild(span);
    });
  }

  /* whether this draft has any AI-provenance attribute currently mounted — gates both the topbar's
     show/hide-markers toggle (custom_editor.html) and whether a publish click shows the review gate at all,
     so neither ever appears for a normal hand-filled wizard draft. */
  function hasAiProvenance() {
    return !!(canvas && canvas.doc.querySelector('[data-ai-generated], [data-ai-skipped]'));
  }

  /* fresh, live read of the current DOM — never cached — for the publish-review gate's own body
     (custom_editor.html): one row per section currently carrying either attribute, by its own real name. */
  function aiProvenanceSections() {
    if (!canvas) return { generated: [], skipped: [] };
    function list(attr) {
      /* a hidden section does not go live, so nobody is asked to check it */
      return Array.prototype.filter.call(canvas.doc.querySelectorAll('[' + attr + ']'), function (sec) {
        return !sec.classList.contains('is-hidden-sec');
      }).map(function (sec) {
        var id = sec.getAttribute('data-rv-key') || sec.getAttribute('data-rv-section');
        return { id: id, name: sec.getAttribute('data-sec-name') || id };
      });
    }
    return { generated: list('data-ai-generated'), skipped: list('data-ai-skipped') };
  }

  /* the topbar toggle's actual effect — a class on the iframe document's own <html>, since the badges
     (and editor-canvas.css's visibility rule for them) live inside it, not in custom_editor.html itself. */
  function setAiMarkers(show) {
    aiMarkersOn = !!show;
    if (canvas) canvas.doc.documentElement.classList.toggle('show-ai-markers', aiMarkersOn);
    // the switch on and nothing to see was the finding (UX-104): the pills are drawn where they are missing
    if (aiMarkersOn) renderAiProvenanceBadges();
  }

  /* "Check what the AI wrote" (custom_editor.html): the sections ticked lose their mark, so the next Publish asks only
     about what nobody has checked yet, in any browser (UX-104). It is the person's own step: Publish saves it, as part
     of their save, or as a version of its own ("no visible change", in their name) when nothing else was unsaved, so
     the approver sees who checked them. (Kept as an automatic update instead, it was dropped whenever the page came
     out a byte different from the staged one — the server keeps an editor state only beside its own page — and the
     sections were asked about again, and still counted as unchecked by the console.) -> how many were marked */
  function markAiChecked(ids) {
    if (!canvas || remounting || aiWorking) return 0;
    var want = {}, n = 0;
    (ids || []).forEach(function (id) { if (id) want[id] = 1; });
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-ai-generated]'), function (sec) {
      var id = sec.getAttribute('data-rv-key') || sec.getAttribute('data-rv-section');
      if (!want[id]) return;
      sec.removeAttribute('data-ai-generated');
      n++;
    });
    if (n) commitNow();
    return n;
  }
  /* "Show" beside a section in that list: the dialog closes and the section is selected, in view */
  function showAiSection(id) {
    if (!canvas || !id) return false;
    var sec = Array.prototype.filter.call(canvas.doc.querySelectorAll('[data-rv-section]'), function (el) {
      return (el.getAttribute('data-rv-key') || el.getAttribute('data-rv-section')) === id;
    })[0];
    if (!sec) return false;
    selectSection(sec);
    return true;
  }

  /* C1 — "cleared once a human edits that section": called at each of this file's own actual content-edit
     commit points below (never from the generic commit() or the site-wide design settings, which change layout/theme rather
     than a specific section's own written content) with whatever element is in scope there. One-way: once
     removed, nothing in this file ever sets it back. */
  function clearAiGenerated(el) {
    var sec = el && el.nodeType === 1 ? el.closest('[data-ai-generated]') : null;
    if (sec) sec.removeAttribute('data-ai-generated');
  }

  // resolves true when the page as first opened is kept in this browser
  function seedSnapshot(draft) {
    // the template's own samples still on the page are marked before its first step (TPL-051)
    markTemplateSamples();
    var snap = canvas.snapshot();
    undoStack = [snap]; undoPtr = 0;
    // what Create Event handed over is the person's own work, not saved yet; a page as it mounted is not
    localEdited = !!draft;
    var rec = localRecord(snap);
    rec.handoff = draft; rec.event = draft && draft.event;
    return localPut(storeKey, rec);
  }

  /* ---------- save / undo ----------
     Every committed change is one undo step and is written to this browser's copy at once, not after a delay:
     whatever is waiting for a timer when the page is left is lost. Three ways in:
       commitNow()     a finished action (toolbar, section tools, an applied AI proposal, leaving a text)
       commitTyping()  text being typed: the first one of an edit session adds a step, the later ones replace it,
                       so one stretch of typing is one undo step however long it took
       commit()        a control that fires continuously (a slider): one step once it has been still for a moment
     flush() records whatever is still pending; everything that reads or leaves the page calls it first. */
  function persist(snap) {
    // sourceDraftId/fillVersion ride along on every later edit too, not just the first save — otherwise the
    // very next commit after seedSnapshot() would overwrite it with a record that has neither, and a
    // second Generate-from-Brief run later in the SAME browser would no longer be able to tell this apart
    // from a never-regenerated draft (see resolveInitialContent()'s staleness check), and a real manual
    // edit made just after a correct seed would look exactly like an old, pre-fix snapshot again.
    return localPut(storeKey, localRecord(snap));
  }
  /* This browser's copy also says which saved version it was made on (baseVersion), whether it holds changes of
     the person's own (edited) and which event it belongs to (eventCreatedAt): what decides, when the editor next
     opens, between it and the version saved on the server (workSafety.openPlan). */
  function localRecord(snap) {
    return { eventId: eventId, templateId: templateId, savedAt: Date.now(), snapshot: snap, sourceDraftId: sourceDraftId, fillVersion: FILL_LOGIC_VERSION,
      baseVersion: baseVersion, edited: localEdited, eventCreatedAt: (currentEvent && currentEvent.createdAt) || null };
  }

  /* This browser's copy (RevampStore) through two calls that never reject: a browser that gives the page no
     storage (some private modes, blocked site data) must still open and edit the site. It is told once. */
  var localStoreOk = true;
  function markLocalStoreUnavailable(err) {
    if (window.console) console.warn('[RevampTemplateUI] This browser gave the editor no local storage:', err);
    if (!localStoreOk) return;
    localStoreOk = false;
    showNotice('local-store', {
      kind: 'warn', dismissible: true,
      text: 'This browser cannot keep a copy of your work. Your changes will be lost when you close this tab.'
    });
  }
  // a key that is not set (a template preview, a draft without a logo) is simply "nothing kept"
  function localGet(key) {
    if (!key) return Promise.resolve(undefined);
    return RevampStore.get(key).catch(function (err) { markLocalStoreUnavailable(err); return undefined; });
  }
  function localPut(key, value) {
    if (!key) return Promise.resolve(false);
    return RevampStore.put(key, value).then(function () { return true; }, function (err) { markLocalStoreUnavailable(err); return false; });
  }
  function saveLocal(snap) { persist(snap); }


  /* automatic: a step the editor made by itself as the page opened (the ET logo in the right version, headings
     held to the type scale), not a change of the person's own — unless they were typing then */
  function record(typing, automatic) {
    clearTimeout(commitTimer); commitTimer = null;
    if (!canvas || remounting) return false;
    keepFormSectionsShown(canvas.doc);
    settlePlaceholders();
    if (!automatic) followSectionsInBar(undoStack[undoPtr]);
    if (!automatic) followLogoChoice(undoStack[undoPtr]);
    var replacing = typing && typingPtr === undoPtr && undoPtr > 0;
    if (!typing) typingPtr = -1;
    var snap = canvas.snapshot(undoStack[undoPtr]);
    if (canvas.sameSnapshot(snap, undoStack[undoPtr])) return false;
    if (!automatic || editingEl) localEdited = true;
    // a change of the person's own, once the editor is open (not what it did as the page opened): firstUnsavedNote
    if ((!automatic || editingEl) && bootDone) editedThisVisit = true;
    if (replacing && canvas.sameSnapshot(snap, undoStack[undoPtr - 1])) {
      // typed back to what it was before this edit session: no step left to undo
      undoStack = undoStack.slice(0, undoPtr);
      undoPtr--; typingPtr = -1;
    } else if (replacing) {
      undoStack[undoPtr] = snap;
    } else {
      undoStack = undoStack.slice(0, undoPtr + 1).concat([snap]);
      undoPtr = undoStack.length - 1;
      typingPtr = typing ? undoPtr : -1;
    }
    dismissUndoToast();
    updateHistoryButtons();
    saveLocal(undoStack[undoPtr]);
    scheduleServerSave();
    repositionToolbars();
    sectionsChanged();
    designChanged();
    pageChanged();
    logoUnitNotice();      // hidden, shown, deleted, taken back, rewritten: the notice follows the page
    return true;
  }
  /* The top bar follows the sections (templates/_shared/rv-nav-follow.js): as a change of the person's is recorded,
     a section added, deleted or renamed (its name or its heading) since the step before adds, drops or renames its
     link in the ETB2B bar, in the same step, so one Undo takes both back. A link the owner renamed by hand, a link
     to another page or site and a form's link are left as they are. Not for the editor's own updates as the page
     opens. */
  function followSectionsInBar(prev) {
    var F = window.RevampNavFollow;
    if (!F || !canvas || !canvas.doc || !prev || !Array.isArray(prev.nodes)) return;
    var list = canvas.doc.querySelector('[data-rv-etnav] .rv-etnav-list');
    if (!list) return;
    try {
      var after = canvas.sections().filter(function (el) { return !(el.parentElement && el.parentElement.closest('[data-rv-section]')); }).map(function (el) {
        var h = el.querySelector('h1, h2, h3');
        return F.sectionInfo({ 'data-rv-section': el.getAttribute('data-rv-section'), 'data-rv-key': el.getAttribute('data-rv-key'), id: el.id,
          'data-sec-name': el.getAttribute('data-sec-name'), 'data-rv-page': el.getAttribute('data-rv-page') }, h ? h.textContent : '');
      });
      var lis = Array.prototype.slice.call(list.children);
      var links = lis.map(function (li) {
        var a = li.querySelector('a');
        return { href: a ? a.getAttribute('href') || '' : '', text: a ? a.textContent : '', form: !!(a && a.hasAttribute('data-rv-form')) };
      });
      var p = F.plan(F.readSections(prev.nodes.join('')), after, links);
      if (!p.drop.length && !p.rename.length && !p.add.length) return;
      p.rename.forEach(function (r) { var a = lis[r.i].querySelector('a'); if (a) a.textContent = r.text; });
      var sectionLis = lis.filter(function (li, i) { return !links[i].form && /^#./.test(links[i].href); });
      var tail = sectionLis[sectionLis.length - 1];
      p.add.forEach(function (x) {
        var li = sectionLis[0].cloneNode(true), a = li.querySelector('a');
        a.setAttribute('href', '#' + x.anchor);
        a.textContent = x.label;
        a.removeAttribute('data-text-original'); a.removeAttribute('aria-current'); a.classList.remove('is-current');
        li.removeAttribute('style'); li.classList.remove('is-over');
        if (x.before >= 0) list.insertBefore(li, lis[x.before]);
        else { list.insertBefore(li, tail ? tail.nextSibling : null); tail = li; }
      });
      p.drop.forEach(function (i) { if (lis[i].parentNode) lis[i].parentNode.removeChild(lis[i]); });
    } catch (err) { if (window.console) console.error(err); }
  }
  /* The banner logo is a choice. As a change of the person's is recorded, a banner that showed the event's logo unit
     the step before and shows none now (the unit deleted, or its section hidden — by hand or by a change they asked
     ETB2B AI for) is marked data-rv-no-logo, in the same step: so one Undo takes both back, and the mark is saved
     and published with the page. The check before publishing reads it (functions/lib/site-checks.js bannerLogo) and
     does not ask for the logo; nothing puts the logo back by itself. A unit shown again (put back, its section
     shown, a new logo asked of ETB2B AI) takes the mark off. The mark, once there, stays while no unit is shown —
     a rework that rewrote the banner without it gets it again. Nothing is asked of the person at any point. */
  var NO_LOGO_ATTR = 'data-rv-no-logo';
  function followLogoChoice(prev) {
    if (!canvas || !canvas.doc || !prev || !Array.isArray(prev.nodes)) return;
    try {
      var doc = canvas.doc;
      var units = Array.prototype.slice.call(doc.querySelectorAll('[data-rv-logo-unit]'));
      var shown = units.filter(function (u) { return !u.closest('.is-hidden-sec'); });
      var marks = doc.querySelectorAll('[' + NO_LOGO_ATTR + ']');
      if (shown.length) { Array.prototype.forEach.call(marks, function (el) { el.removeAttribute(NO_LOGO_ATTR); }); return; }
      if (marks.length) return;
      var before = prev.nodes.some(function (h) {
        h = String(h || '');
        if (/\sdata-rv-no-logo\b/.test(h)) return true;
        if (!/\sdata-rv-logo-unit\b/.test(h)) return false;
        var open = /^\s*<[^>]*>/.exec(h);
        return !(open && /\bis-hidden-sec\b/.test(open[0]));
      });
      if (!before) return;
      /* where the mark goes: the hidden section that holds the unit, else the banner itself */
      var home = units[0] ? units[0].closest('[data-rv-section]') : null;
      if (!home) {
        var hero = doc.querySelector('.hero-root');
        home = (hero && hero.closest('[data-rv-section]')) || doc.querySelector('[data-rv-section="hero"], [data-rv-section="banner"]');
      }
      if (home) home.setAttribute(NO_LOGO_ATTR, '1');
    } catch (err) { if (window.console) console.error(err); }
  }
  /* where a logo unit goes in a banner that has none (the owner took it out and now asks ETB2B AI for the logo): the
     banner's own column, on a site made here (gen-design.js heroHtml); null on a page that has a unit, or no such place */
  function logoHome() {
    if (!canvas || !canvas.doc || canvas.doc.querySelector('[data-rv-logo-unit]')) return null;
    var heroes = canvas.doc.querySelectorAll('.hero-root');
    for (var i = 0; i < heroes.length; i++) {
      var inner = heroes[i].closest('.is-hidden-sec') ? null : heroes[i].querySelector('.hero-inner');
      if (inner) return inner;
    }
    return null;
  }
  function commitNow() { return record(false); }
  function commitTyping() { return record(true); }
  /* the editor's own update as the page opens; never while ETB2B AI is applying a change (the page holds half of it) */
  function commitAutomatic() { return aiWorking ? false : record(false, true); }

  function commit() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(function () { if (!aiWorking) commitNow(); }, 400);
  }

  /* While ETB2B AI is applying a change the page holds half of it: nothing is recorded then (its own one step
     comes when it is done), so flush() waits too. */
  function flush() {
    if (!canvas || remounting || aiWorking) return;
    clearTimeout(typingTimer); typingTimer = null;
    if (editingEl) commitTyping();
    else if (commitTimer) commitNow();
  }

  /* Undo and Redo wait while ETB2B AI is applying a change: a step taken then would undo an edit from before it,
     drop the half of the change already on the page, and leave its card saying it was made (QA, UX-090). */
  function step(by) {
    if (!canvas || remounting) return;
    if (aiWorking) { busyToast(); return; }
    deselect();       // leaves any text being edited, which records it
    flush();          // either may just have added the newest step, so the pointer is read after them
    var ptr = undoPtr + by;
    if (ptr < 0 || ptr >= undoStack.length) return;
    typingPtr = -1;
    dismissUndoToast();
    /* what this step was, named before the pointer moves: Undo takes back the step from ptr to the page shown,
       Redo puts back the step from the page shown to ptr (UX-084) */
    var pagesBase = typeof canvas.pagesBase === 'function' ? canvas.pagesBase() : '';
    var what = by < 0 ? editorPolish.stepWhat(undoStack[ptr], undoStack[undoPtr], pagesBase) : editorPolish.stepWhat(undoStack[undoPtr], undoStack[ptr], pagesBase);
    undoPtr = ptr;
    canvas.restore(undoStack[undoPtr], restoreOpts());
    /* a step back or forward is the person's own page unless it is the one saved, or that page with only what the
       editor updated by itself as it opened (Undo after "Open version N" brings their changes back: the next
       opening must not take them for nothing) */
    localEdited = !savedMark || (savedMark.hash !== snapHash(undoStack[undoPtr]) && !autoOnly());
    updateHistoryButtons();
    saveLocal(undoStack[undoPtr]);
    scheduleServerSave();
    repositionToolbars();
    sectionsChanged();
    designChanged();
    pageChanged();
    logoUnitNotice();      // an answered note can come back with the step, and an open one go
    sayStep((by < 0 ? 'Undone: ' : 'Redone: ') + what + '.');
  }
  /* One line after each Undo or Redo saying what it was; pressed several times in a row, each line takes the
     place of the one before instead of piling up. */
  var stepToast = null;
  function sayStep(msg) {
    if (stepToast) stepToast.dismiss();
    stepToast = showToast(msg) || null;
  }
  var saveFailToast = null;         // the "Could not save" message on the screen, if any (saveToStaging)
  function undo() { step(-1); }
  function redo() { step(1); }

  /* A button's keys as this computer writes them: "Undo (⌘Z)" on a Mac, where the page's own words said "Ctrl+Z"
     (user test, 5 Dec 2026), and one way of writing Save's keys, not both ("Ctrl/⌘ + S"). */
  function keysHere(text, mac) {
    text = String(text == null ? '' : text);
    text = text.replace('Ctrl/⌘ + S', mac ? '⌘S' : 'Ctrl+S');
    return mac ? text.replace('Ctrl+Shift+Z', '⇧⌘Z').replace('Ctrl+Z', '⌘Z') : text;
  }
  function updateHistoryButtons() {
    var u = document.getElementById('btn-tpl-undo'), r = document.getElementById('btn-tpl-redo');
    var sv = document.getElementById('btn-save');
    if (sv && !sv.hasAttribute('data-keys')) { sv.setAttribute('data-keys', '1'); sv.title = keysHere(sv.title, ON_MAC); }
    var busy = aiWorking ? workSafety.busyLine('working') : '';
    [[u, undoPtr <= 0], [r, undoPtr >= undoStack.length - 1]].forEach(function (pair) {
      var b = pair[0];
      if (!b) return;
      if (!b.hasAttribute('data-title')) b.setAttribute('data-title', keysHere(b.title, ON_MAC));
      b.disabled = !!busy || pair[1];
      b.title = busy || b.getAttribute('data-title');
    });
  }
  /* said when something that changes the page is tried while ETB2B AI is applying a change: once in a while, not on
     every click */
  var busyToastAt = 0;
  function busyToast() {
    if (Date.now() - busyToastAt < 2500) return;
    busyToastAt = Date.now();
    showToast('One moment — ' + workSafety.busyLine('working').replace(/ — one moment$/, '') + '.');
  }

  /* "Deleted — Undo": the button undoes the newest step, so the toast goes as soon as that step is no longer
     the deletion it talks about. */
  var undoToast = null;
  function dismissUndoToast() {
    if (undoToast) { undoToast.dismiss(); undoToast = null; }
  }
  function offerUndo(msg) {
    var t = showToast(msg, { action: { label: 'Undo', onClick: function () { undoToast = null; undo(); } } });
    undoToast = t || null;
  }

  /* ---------- selection + floating toolbars ---------- */
  function buildToolbars() {
    selToolbar = document.createElement('div');
    selToolbar.id = 'tpl-sel-toolbar';
    selToolbar.className = 'tpl-sel-toolbar';
    selToolbar.hidden = true;
    selToolbar.setAttribute('data-keep-selection', '');   // docked in the tools row (a group), a press on it keeps the group
    frame.appendChild(selToolbar);

    secToolbar = document.createElement('div');
    secToolbar.id = 'tpl-sec-toolbar';
    secToolbar.className = 'tpl-sec-toolbar';
    secToolbar.hidden = true;
    frame.appendChild(secToolbar);

    buildSampleTag();
    buildResizeHandles();

    linkPop = document.createElement('div');
    linkPop.id = 'tpl-link-pop';
    linkPop.className = 'tpl-pop';
    linkPop.hidden = true;
    frame.appendChild(linkPop);
    wireLinkPop();

    selToolbar.addEventListener('mousedown', function (e) { if (!e.target.closest('select, input')) e.preventDefault(); });
    selToolbar.addEventListener('click', onToolbarClick);
    wireVideoBox();
    secToolbar.addEventListener('click', onSecToolbarClick);
    /* "More ▾" of either toolbar, after the two listeners above: an action chosen in the menu runs, then it closes */
    wireMore(selToolbar);
    wireMore(secToolbar);
    document.addEventListener('mousedown', function (e) {
      if (!selToolbar.contains(e.target)) closeMore(selToolbar);
      if (!secToolbar.contains(e.target)) closeMore(secToolbar);
    });
    document.addEventListener('mousedown', function (e) {
      if (frame.contains(e.target)) return;   // clicks inside the canvas/toolbars are handled on their own listeners
      // a side panel that acts on what is selected (Add elements) is marked so that using it keeps the selection
      if (e.target.nodeType === 1 && e.target.closest('[data-keep-selection]')) return;
      deselect();
    });
  }

  /* taking a marker class off must not leave class="" behind: the page would then differ from what was saved
     although nothing was changed */
  function unmark(el, cls) {
    el.classList.remove(cls);
    if (!el.getAttribute('class')) el.removeAttribute('class');
  }

  /* ETB2B AI's "Selected" chip follows the selection (notifyFocus, in the chat part below) */
  function selectionChanged() {
    notifyFocus();
    if (!host || !host.onSelectionChange) return;
    var kind = selectedEl ? selectedEl.getAttribute('data-editable') : '';
    host.onSelectionChange(selectedEl ? { kind: kind, canStyle: !!styleTarget() } : null);
  }

  function clearElementSelection() {
    closeLinkPop();
    var had = selectedEl;
    if (selectedEl) unmark(selectedEl, 'ed-selected');
    groupSel.forEach(function (n) { unmark(n, 'ed-selected'); });
    groupSel = [];
    markCurrentItem(null);
    selectedEl = null;
    if (selWatch) selWatch.disconnect();
    selToolbar.hidden = true;
    if (selToolbar.classList.contains('is-docked')) dockGroupBar(false);
    placeResizeHandles(null);
    /* no element selected any more: the section's quiet tab is its full toolbar again (buildSecToolbar) */
    if (had && isLive(activeSectionEl)) buildSecToolbar(activeSectionEl);
    if (had) selectionChanged();
  }

  function clearActiveSection() {
    closeLookPop();
    var had = activeSectionEl;
    if (activeSectionEl) unmark(activeSectionEl, 'sec-active');
    activeSectionEl = null;
    secToolbar.hidden = true;
    if (had) sectionsChanged();
  }

  function setActiveSection(sec) {
    closeLookPop();                // the section's Background / Spacing pop-up: a press on the page closes it
    var had = activeSectionEl;
    if (activeSectionEl && activeSectionEl !== sec) unmark(activeSectionEl, 'sec-active');
    activeSectionEl = sec; sec.classList.add('sec-active');
    buildSecToolbar(sec);
    if (had !== sec) sectionsChanged();
  }

  function deselect() {
    if (editingEl) exitEdit(editingEl);
    clearElementSelection();
    clearActiveSection();
  }

  function selectSectionOnly(sec) {
    if (editingEl) exitEdit(editingEl);
    clearElementSelection();
    setActiveSection(sec);
    positionToolbars();
  }

  function selectElement(el) {
    if (editingEl && editingEl !== el) exitEdit(editingEl);
    if (selectedEl !== el || groupSel.length) clearElementSelection();
    var sec = el.closest('[data-rv-section]');
    if (sec) setActiveSection(sec); else clearActiveSection();
    selectedEl = el; el.classList.add('ed-selected');
    markCurrentItem(repeatItemOf(el));
    buildToolbar(el);
    /* the element's toolbar is the one in front: its section's tools shrink to a tab (buildSecToolbar) */
    if (activeSectionEl) buildSecToolbar(activeSectionEl);
    // the element grows and shrinks as its text is typed; the pill follows it
    if (canvas.win.ResizeObserver) {
      if (selWatch) selWatch.disconnect();
      selWatch = new canvas.win.ResizeObserver(repositionToolbars);
      selWatch.observe(el);
    }
    positionToolbars();
    selectionChanged();
  }

  /* ---------- several things at once (the owner, 19 Nov 2026: "can we enable multiple selection by pressing shift/cmd +
     Select that item?") ----------
     Shift-, Cmd- or Ctrl-click adds a thing to what is selected, or takes it out again. With two or more selected, the
     toolbar holds what works on all of them together (align, duplicate, delete), each as ONE undo step. selectedEl is
     the one picked last: the toolbar sits by it. The event's records and whole sections are not taken into a group. */
  var ON_MAC = (function () {
    var p = '';
    try { p = String((navigator && (navigator.platform || navigator.userAgent)) || ''); } catch (e) { p = ''; }
    return /Mac|iPhone|iPad|iPod/i.test(p);
  })();
  var MULTI_KEYS = ON_MAC ? 'Shift or ⌘' : 'Shift or Ctrl';
  /* editor-keys.js: which key means what, one place earlier or later. A page that somehow came without it (an old
     copy of custom_editor.html kept by a browser) still edits: the keys and the two move buttons are then left out. */
  var KEYS = window.RevampEditorKeys || null;
  function keyTip(id) { return KEYS ? ' (' + KEYS.keyName(id, ON_MAC) + ')' : ''; }
  function toggleInGroup(el) {
    if (editingEl) exitEdit(editingEl);
    try { canvas.win.getSelection().removeAllRanges(); } catch (e) { /* nothing selected */ }
    var all = groupSel.length ? groupSel.slice() : (selectedEl && selectedEl.isConnected && !recordOf(selectedEl) ? [selectedEl] : []);
    var at = all.indexOf(el);
    if (at !== -1) all.splice(at, 1); else all.push(el);
    setGroup(all);
  }
  function setGroup(all) {
    all = all.filter(function (n) { return n && n.isConnected; });
    clearElementSelection();
    if (!all.length) { if (activeSectionEl) positionToolbars(); return; }
    if (all.length === 1) { selectElement(all[0]); return; }
    groupSel = all;
    all.forEach(function (n) { n.classList.add('ed-selected'); });
    var last = all[all.length - 1];
    clearActiveSection();                // the group may span sections: no one section's tools
    selectedEl = last;
    buildGroupToolbar();
    if (canvas.win.ResizeObserver) {
      if (selWatch) selWatch.disconnect();
      selWatch = new canvas.win.ResizeObserver(repositionToolbars);
      selWatch.observe(last);
    }
    positionToolbars();
    selectionChanged();
  }
  /* the group without what sits inside another of its own (a card and its title): those go with the card */
  function groupRoots() {
    return groupSel.filter(function (n) {
      return n.isConnected && !groupSel.some(function (o) { return o !== n && o.contains(n); });
    });
  }
  /* The group's bar takes the place of the tools row above the page (Add element … More), so it is always in the same
     place and covers nothing on the page; on a screen too narrow for that it sits at the top of the page instead. */
  function dockGroupBar(on) {
    var rail = document.querySelector('.ed-rail'), tools = rail && rail.querySelector('.rail-tools');
    var room = tools && tools.getBoundingClientRect();
    if (on && room && room.width > 240 && room.height > 0) {
      if (selToolbar.parentNode !== document.body) document.body.appendChild(selToolbar);
      selToolbar.classList.add('is-docked');
      rail.classList.add('has-group');
      /* with a word on every action the bar is wider: in a narrow window the hint ("Shift or ⌘-click to add or
         remove", also the tooltip of "N selected") gives way, so the bar never runs over the Page box beside it */
      selToolbar.classList.remove('is-snug');
      selToolbar.classList.toggle('is-snug', selToolbar.offsetWidth > room.width);
      var r = rail.getBoundingClientRect();
      selToolbar.style.left = Math.round(room.left) + 'px';
      selToolbar.style.top = Math.round(r.top + (r.height - selToolbar.offsetHeight) / 2) + 'px';
      return true;
    }
    if (rail) rail.classList.remove('has-group');
    selToolbar.classList.remove('is-docked', 'is-snug');
    if (selToolbar.parentNode !== frame) frame.appendChild(selToolbar);
    return false;
  }
  function buildGroupToolbar() {
    var n = groupSel.length;
    selToolbar.classList.add('is-group');
    selToolbar.classList.remove('has-more-open');
    /* every action with its word, as on the toolbar of one thing; few enough to need no "More" */
    selToolbar.innerHTML =
      '<span class="tpl-tb-text" title="' + MULTI_KEYS + '-click to add or remove">' + n + ' selected</span><span class="tpl-tb-hint">' + MULTI_KEYS + '-click to add or remove</span><span class="tpl-tb-sep"></span>' +
      alignGroup(n + ' selected', true) + '<span class="tpl-tb-sep"></span>' +
      '<button data-action="group-duplicate" title="Duplicate all ' + n + keyTip('duplicate') + '" aria-label="Duplicate all ' + n + '">' + TB_ICON.duplicate + 'Duplicate</button>' +
      '<button class="danger" data-action="group-delete" title="Delete all ' + n + keyTip('delete') + '" aria-label="Delete all ' + n + '">' + TB_ICON.trash + 'Delete</button>' +
      '<button data-action="deselect" title="Close (Esc)">Close</button>';
  }
  function onGroupAction(action) {
    var roots = groupRoots();
    if (!roots.length) { deselect(); return; }
    if (action === 'align-left' || action === 'align-center' || action === 'align-right') {
      roots.forEach(function (n) { alignSelection(n, action.slice(6)); clearAiGenerated(n); });
      commitNow();
    } else if (action === 'group-duplicate') {
      var copies = roots.map(function (n) {
        var clone = n.cloneNode(true);
        clone.classList.remove('ed-selected');
        if (!clone.getAttribute('class')) clone.removeAttribute('class');
        n.after(clone);
        canvas.adoptElement(clone);
        canvas.retag(clone);
        clearAiGenerated(n);
        return clone;
      });
      commitNow();
      setGroup(copies);
      if (copies.some(function (c) { return c.hasAttribute('data-rv-form-embed'); })) drawFormPreviews(false);
    } else if (action === 'group-delete') {
      deselect();
      var gone = roots.filter(function (n) { return !!removeFromPage(n); }).length;
      if (!gone) return;
      commitNow();
      offerUndo(gone === 1 ? '1 thing deleted.' : gone + ' things deleted.');
    }
  }

  var TEXT_FORMAT_ACTIONS = { bold: 1, italic: 1, underline: 1, strikethrough: 1 };

  /* Where a Link on this element is kept: the element when it is a link itself, else the link around it. A text
     with no link gets one around the words selected in it. Nothing can be linked inside a <button>, which may
     not contain a link, and a button-like box that is not a link is first turned into one (linkHost). */
  function anchorOf(el) {
    var a = el.closest('a');
    var sec = el.closest('[data-rv-section]');
    return a && sec && sec.contains(a) ? a : null;
  }
  function canLink(el) {
    var type = el.getAttribute('data-editable');
    if (anchorOf(el)) return true;
    if (el.closest('button')) return false;
    return type === 'text' || type === 'button';
  }

  /* ---------- the event's records on the canvas ----------
     An item a list drew from Content (a speaker, a session, an FAQ…), the design's sample item in a list that has
     none yet, and the notice that says so are not the page's own text: Content draws them again every time the
     site is opened, so a word typed into one would be lost. Clicked, the item is selected whole and the toolbar
     says where it really lives, with a link that opens that Content tab (UX-074). -> null, or
     { el, kind, state: 'record' | 'sample' | 'empty', tab } */
  function recordOf(el) {
    if (!el || el.nodeType !== 1 || !el.closest || !window.RevampRecords) return null;
    var TABS = RevampRecords.TABS;
    var note = el.closest('[data-rv-empty-state]');
    if (note && tabOfKind(note.getAttribute('data-rv-empty-state'))) return { el: note, kind: note.getAttribute('data-rv-empty-state'), state: 'empty', tab: tabOfKind(note.getAttribute('data-rv-empty-state')) };
    var item = el.closest('[data-rv-repeat-template]');
    if (item && tabOfKind(item.getAttribute('data-rv-repeat-template'))) {
      return { el: item, kind: item.getAttribute('data-rv-repeat-template'), state: item.hasAttribute('data-rv-filled') ? 'record' : 'sample', tab: tabOfKind(item.getAttribute('data-rv-repeat-template')) };
    }
    /* a real template's card: drawn from a record when it carries the record's id (or holds cards that do: a
       contact's group, a sponsor tier); a card the wizard wrote is still the owner's text */
    var card = el.closest('[data-rv-item][data-rv-id]') || el.closest('[data-rv-item]');
    if (card && !card.hasAttribute('data-rv-id') && !card.querySelector('[data-rv-item][data-rv-id]')) card = null;
    if (card && TABS[card.getAttribute('data-rv-item')]) return { el: card, kind: card.getAttribute('data-rv-item'), state: 'record', tab: TABS[card.getAttribute('data-rv-item')] };
    return null;
  }
  function contentHref(kind) {
    var tab = tabOfKind(kind);
    var href = tab && eventId ? '/edit-event.html?event=' + encodeURIComponent(eventId) + '#' + tab.route : '';
    /* no way to a Content tab this person was not given (Settings › Access sections) */
    return href && window.RevampAuth && RevampAuth.urlOk && !RevampAuth.urlOk(href) ? '' : href;
  }
  /* ---------- the event's date and place on the canvas ----------
     The banner's and the top bar's date, venue and city are the event's own, from Basics (data-rv-bind="event.date |
     event.venue | event.city": templates/_shared/rv-draw.js; drawEventFacts). They could be typed over like any text:
     the banner then said "12 March 2027" while the top bar still said 11-14 Mar, and nothing warned (user test, 5 Dec
     2026). A click on one now selects it and says where it is changed, with the link to Basics, as a click on a
     speaker's photo does (recordPill): its look (Aa), place and Delete stay, typing does not start. One somebody
     rewrote by hand before this (data-rv-unbound) no longer follows Basics and stays free text.
     -> null, or { el (the element that follows Basics), key, what: 'date' | 'venue' | 'city', empty } */
  var BASICS_FACTS = { 'event.date': 'date', 'event.venue': 'venue', 'event.city': 'city' };
  function basicsFactOf(el) {
    var bound = el && el.nodeType === 1 && el.closest ? el.closest('[data-rv-bind]') : null;
    if (!bound || bound.hasAttribute('data-rv-unbound') || !bound.closest('[data-rv-section]')) return null;
    var key = bound.getAttribute('data-rv-bind');
    return BASICS_FACTS[key] ? { el: bound, key: key, what: BASICS_FACTS[key], empty: bound.hasAttribute('data-rv-bind-empty') } : null;
  }
  function basicsHref() {
    var href = eventId ? '/edit-event.html?event=' + encodeURIComponent(eventId) + '#content/basics' : '';
    /* no way to a tab this person was not given (Settings › Access sections) */
    return href && window.RevampAuth && RevampAuth.urlOk && !RevampAuth.urlOk(href) ? '' : href;
  }
  function basicsPill(fact) {
    var href = basicsHref();
    return '<span class="tpl-tb-text">From Basics</span>' +
      (href ? '<a class="tpl-tb-link" href="' + escHtml(href) + '" target="_blank" rel="noopener" title="Opens Basics in a new tab. The ' + fact.what +
        ' you save there is shown here in the banner and the top bar alike, and on your site straight away; visitors see it once the site is published. This editor shows it the next time it opens.">' +
        (fact.empty ? 'Add' : 'Change') + ' the ' + fact.what + ' in Basics ↗</a>' : '');
  }

  function recordPill(rec) {
    var t = rec.tab, href = contentHref(rec.kind);
    var hidden = rec.state === 'empty' || !!rec.el.closest('[data-rv-empty]');
    // speakers or sponsors in Content, none of them Confirmed (fillEmptyNote)
    var waiting = rec.state === 'empty' && rec.el.hasAttribute('data-rv-empty-waiting');
    /* the design's own items in a list that follows Content (keptAsWritten): they show until the kind has a record */
    var own = rec.state === 'sample' && !hidden && rec.el.hasAttribute(RevampRecords.KEEP);
    var words = rec.state === 'record' ? 'From ' + t.label : own ? 'Follows ' + t.label + ' · shown until you add ' + t.many
      : 'No ' + (waiting ? 'confirmed ' : '') + t.many + ' yet' + (hidden ? ' · hidden on the live site' : '');
    /* edited here, in the side panel, without leaving the editor (editor-content.js; the owner, 12 Dec 2026) */
    var panel = typeof window !== 'undefined' ? window.RevampEditorContent : null;
    var inPanel = panel && typeof panel.handles === 'function' && panel.handles(rec.kind) ? '<button data-action="content-panel" title="Opens beside the page: nothing is left, and the page shows the change at once">' +
      escHtml(rec.state === 'record' ? 'Edit this ' + t.one : (waiting ? 'Confirm ' : 'Add ') + t.many) + '</button>' : '';
    /* with nothing to edit yet, the panel's button is the one way in: the same words twice said nothing more */
    if (inPanel && rec.state !== 'record') href = '';
    return '<span class="tpl-tb-text">' + escHtml(words) + '</span>' + inPanel +
      (href ? '<a class="tpl-tb-link" href="' + escHtml(href) + '" target="_blank" rel="noopener" title="Opens ' + escHtml(t.label) +
        ' in a new tab. Changes there are added to your site straight away; visitors see them once the site is published. This editor shows them the next time it opens.">' +
        (rec.state === 'record' ? 'Edit in Content' : (waiting ? 'Confirm ' : 'Add ') + escHtml(t.many) + ' in Content') + ' ↗</a>' : '');
  }

  /* the usual align and copy pictures, in place of the arrow and square glyphs (⇤ ↔ ⇥ ⧉) that said nothing without
     their tooltip (UX-084); each button also has its name for screen readers */
  var TB_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var TB_ICON = {
    alignLeft: TB_SVG + '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>',
    alignCenter: TB_SVG + '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>',
    alignRight: TB_SVG + '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg>',
    duplicate: TB_SVG + '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>'
  };
  TB_ICON.trash = TB_SVG + '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

  TB_ICON.caret = '<svg class="tpl-tb-caret" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  /* ---------- one simple toolbar per click (the owner, 12 Dec 2026: "not easy for a no-code user") ----------
     A click on a text used to show two dark toolbars at once with about twenty small controls, most of them a
     picture with no word (B I U S, "Aa", three align pictures, two arrows, a copy and a bin picture, ×), and the
     section's ten beside them. The owner approved: "One simple toolbar per click: the 5–6 most used actions with
     words; the rest under More."
       the element's toolbar   at most five or six actions, each with its word, chosen for the kind of thing it is
                               (buildToolbar says which), then "More ▾" with everything else, each with its word.
                               Nothing that was there is gone: every data-action is still in the toolbar, so its
                               key (runPageKey) and its code (runToolbarAction) are the same.
       the section's tools     while an element is selected they do not compete with it: the section's pill is one
                               quiet tab, "Section: Sponsors ▾", that opens all of the section's actions. With the
                               section itself selected (a click on its empty area, or Escape from an element) its
                               toolbar shows its own five or six with words and its own "More ▾" (buildSecToolbar).
     "More" is one small menu inside its toolbar (wireMore): a click, Enter or Space opens it, the up and down arrows
     walk it, Escape or a press anywhere else closes it. It opens on the side away from what is being edited when
     there is room (placeMore). A control that is still a picture alone (the two arrows of Move, the three of Align)
     sits in a group that starts with its word. */
  /* two or three picture-only buttons behind the one word that says what they do: "Move ↑ ↓", "Align ⇤ ↔ ⇥" */
  function toolGroup(word, label, buttons) {
    return '<span class="tpl-tb-pair" role="group" aria-label="' + label + '"><span class="tpl-tb-word" aria-hidden="true">' + word + '</span>' + buttons + '</span>';
  }
  function alignGroup(what, all) { return toolGroup('Align', 'Align', alignButtons(what, all)); }
  /* "More ▾" and the menu it opens; nothing when there is nothing to put in it */
  function moreMenu(items, word, title, cls) {
    if (!items.length) return '';
    return '<button type="button" class="tpl-tb-more' + (cls ? ' ' + cls : '') + '" data-more aria-haspopup="true" aria-expanded="false" title="' + title + '">' + word +
      ' ' + TB_ICON.caret + '</button>' +
      '<div class="tpl-tb-menu" data-more-menu role="group" aria-label="' + title + '" hidden>' + items.join('') + '</div>';
  }
  function moreOpen(bar) {
    var menu = bar && bar.querySelector('[data-more-menu]');
    return !!(menu && !menu.hidden);
  }
  /* -> true when a menu was open */
  function closeMore(bar, refocus) {
    if (!moreOpen(bar)) return false;
    var btn = bar.querySelector('[data-more]');
    bar.querySelector('[data-more-menu]').hidden = true;
    bar.classList.remove('has-more-open');
    if (btn) { btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); }
    return true;
  }
  function closeMoreMenus() {
    var a = closeMore(selToolbar), b = closeMore(secToolbar);
    return a || b;
  }
  function openMore(bar, focusFirst) {
    var btn = bar.querySelector('[data-more]'), menu = bar.querySelector('[data-more-menu]');
    if (!btn || !menu) return;
    closeMoreMenus();
    closeLinkPop();
    closeLookPop();
    if (host && host.closeFloating) host.closeFloating();
    menu.hidden = false;
    bar.classList.add('has-more-open');
    btn.setAttribute('aria-expanded', 'true');
    placeMore(bar);
    if (focusFirst) { var first = menu.querySelector('button:not([disabled])'); if (first) first.focus(); }
  }
  /* The menu hangs from its "More", inside the frame. The element's opens upward when its toolbar sits above the
     element and there is room, so it does not cover what is being edited; else downward. Too tall for the room it
     has, it scrolls. */
  function placeMore(bar) {
    var btn = bar.querySelector('[data-more]'), menu = bar.querySelector('[data-more-menu]');
    if (!btn || !menu || menu.hidden) return;
    menu.style.maxHeight = '';
    var fr = frame.getBoundingClientRect(), b = bar.getBoundingClientRect(), at = btn.getBoundingClientRect();
    var topEdge = Math.max(fr.top, 0) + 4, bottomEdge = Math.min(fr.bottom, window.innerHeight || fr.bottom) - 4;
    var mw = menu.offsetWidth, mh = menu.offsetHeight;
    var left = Math.max(fr.left + 6, Math.min(at.right - mw, fr.right - mw - 6));
    var roomAbove = b.top - 6 - topEdge, roomBelow = bottomEdge - (b.bottom + 6);
    var el = bar === selToolbar && selectedEl && selectedEl.isConnected && !groupSel.length ? canvas.screenRect(selectedEl) : null;
    var up = !!el && b.top < el.top && roomAbove >= mh;
    if (!up && roomBelow < mh && roomAbove > roomBelow) up = true;
    var room = Math.max(120, up ? roomAbove : roomBelow);
    if (mh > room) { menu.style.maxHeight = Math.round(room) + 'px'; mh = room; }
    menu.style.left = Math.round(left - b.left) + 'px';
    menu.style.top = Math.round(up ? -mh - 6 : b.height + 6) + 'px';
  }
  function wireMore(bar) {
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-more]');
      if (btn) {
        if (aiWorking) { busyToast(); return; }
        // a click with no mouse behind it is Enter or Space on the button: the keyboard goes into the menu
        if (moreOpen(bar)) closeMore(bar); else openMore(bar, e.detail === 0);
        return;
      }
      /* an action chosen in the menu has run by now (onToolbarClick, onSecToolbarClick, wired before this): the
         menu's work is done */
      if (e.target.closest('[data-more-menu] [data-action]')) closeMore(bar);
    });
    bar.addEventListener('keydown', function (e) {
      var inMenu = !!(e.target.closest && e.target.closest('[data-more-menu]'));
      if (e.key === 'Escape' && moreOpen(bar)) {
        // Escape closes the menu only; the selection stays and the keyboard is back on "More"
        e.preventDefault(); e.stopImmediatePropagation();
        closeMore(bar, true);
        return;
      }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!inMenu && !(e.target.closest && e.target.closest('[data-more]'))) return;
      e.preventDefault(); e.stopPropagation();
      if (!moreOpen(bar)) { if (e.key === 'ArrowDown') openMore(bar, true); return; }
      var items = Array.prototype.slice.call(bar.querySelectorAll('[data-more-menu] button:not([disabled])'));
      if (!items.length) return;
      var i = items.indexOf(e.target);
      (items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1)]).focus();
    });
  }

  /* What each kind of thing shows first (its word beside its picture), and what goes under "More":
       a text       Style · Bold · Link · Move · Delete        More: Italic, Underline, Strikethrough, Align, …
       a button     Change link · Style · Move · Duplicate · Delete        More: Align, …
       a picture    Replace image · Link · Move · Duplicate · Delete       More: Move it in its frame, Describe it, Align, …
       a form       Change form · Edit form · Move · Duplicate · Delete    More: Hide / Show title, …
       a video      its link box · Show video · Align · Move · Delete      More: Duplicate, …
       a box        Align · Move · Duplicate · Delete (a column, a card)
       a list item  Add item · Move item · Align · Duplicate · Delete      More: Remove item, …
     and under every "More": Select the box around it, Duplicate (where it had no room), Close. Duplicate is shown
     when the kind's own actions leave room for it. A date or place from Basics and one of the event's records say
     where they are changed first, as before. */
  function buildToolbar(el) {
    selToolbar.classList.remove('is-group', 'has-more-open');
    var rec = recordOf(el);
    if (rec) {
      selToolbar.innerHTML = recordPill(rec) + '<span class="tpl-tb-sep"></span>' +
        '<button data-action="deselect" title="Close (Esc)">Close</button>';
      return;
    }
    var type = el.getAttribute('data-editable');
    /* the event's date or place: said where it is changed; no tools that would start typing in it */
    var fact = basicsFactOf(el);
    var main = [], more = [];
    var link = !fact && canLink(el) ? '<button data-action="link" title="Where this leads when clicked">' + (type === 'button' ? 'Change link' : 'Link') + '</button>' : '';
    /* the font, size, weight and color of this one text or button, right where it is selected: the Theme panel's
       settings are the whole site's (UX-075) */
    var look = host && host.styleSelection ? '<button class="tpl-tb-style" data-action="text-style" title="Font, size, weight and color of this ' + (type === 'button' ? 'button' : 'text') + ' only" aria-haspopup="dialog"><span class="tpl-tb-glyph" aria-hidden="true">Aa</span>Style</button>' : '';
    if (type === 'text') {
      if (look) main.push(look);
      if (!fact) {
        main.push('<button data-action="bold" title="Bold: the words you selected, or the whole text"><b class="tpl-tb-glyph" aria-hidden="true">B</b>Bold</button>');
        more.push('<button data-action="italic" title="Italic: the words you selected, or the whole text"><i class="tpl-tb-glyph" aria-hidden="true">I</i>Italic</button>' +
          '<button data-action="underline" title="Underline: the words you selected, or the whole text"><u class="tpl-tb-glyph" aria-hidden="true">U</u>Underline</button>' +
          '<button data-action="strikethrough" title="Strikethrough: the words you selected, or the whole text"><s class="tpl-tb-glyph" aria-hidden="true">S</s>Strikethrough</button>');
      }
      if (link) main.push(link);
      more.push(alignGroup('text'));
    } else if (type === 'button') {
      if (link) main.push(link);
      if (look) main.push(look);
      more.push(alignGroup('button'));
    } else if (type === 'image') {
      /* "Replace image", as the notes about a logo and the guide call it ("select it and use Replace image") */
      main.push('<button data-action="replace-image" title="Put another picture here: upload one, or pick one of this event’s">Replace image</button>');
      if (link) main.push(link);
      /* a picture its frame crops: dragged inside the frame to choose the part that shows (movePictureInFrame) */
      if (canMoveInFrame(el)) more.push('<button data-action="move-in-frame" title="Move picture in its frame: drag it to choose the part that shows. A double-click on the picture does the same">Move the picture in its frame</button>');
      more.push('<button data-action="alt-text" title="Alt text: the words read out to people who cannot see the picture, and shown when it does not load">Describe the picture (alt text)</button>');
      more.push(alignGroup('picture'));
      eventPicturesSoon();
    } else if (el.hasAttribute('data-rv-form-embed')) {
      var hidesTitle = el.getAttribute('data-rv-form-title') === 'hide';
      var around = formBlockSiblings(el), pos = around.indexOf(el);
      main.push('<button data-action="form-change" title="Show another of this event’s forms here">Change form</button>');
      main.push('<button data-action="form-edit" title="Edit this form’s fields in the Forms panel">Edit form</button>');
      main.push(toolGroup('Move', 'Move the form',
        '<button class="icon-only" data-action="form-earlier" title="Move the form up"' + (pos <= 0 ? ' disabled' : '') + ' aria-label="Move the form up">&#8593;</button>' +
        '<button class="icon-only" data-action="form-later" title="Move the form down"' + (pos === around.length - 1 ? ' disabled' : '') + ' aria-label="Move the form down">&#8595;</button>'));
      more.push('<button data-action="form-title" title="' + (hidesTitle ? 'Show the form’s heading above its fields' : 'Leave out the form’s heading (the section has one)') + '">' + (hidesTitle ? 'Show the form’s title' : 'Hide the form’s title') + '</button>');
    } else if (el.getAttribute('data-rv-block') === 'video') {
      /* a video block asks for one thing, its link, right here (setVideoLink; Enter or pasting shows it) */
      var videoLink = el.getAttribute('data-rv-video') || '';
      main.push('<input type="url" class="tpl-tb-input" data-video-link placeholder="Paste a YouTube or Vimeo link" aria-label="YouTube or Vimeo link" autocomplete="off" spellcheck="false" value="' +
        videoLink.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">' +
        '<button data-action="video-set" title="Show the video this link leads to">' + (videoLink ? 'Change video' : 'Show video') + '</button>');
    }
    var item = repeatItemOf(el);
    if (item) {
      var beside = groupOf(el.closest('[data-rv-section]'), item), at = beside.indexOf(item);
      var addItem = '<button data-action="item-add" title="Add another item like this one, right after it">Add item</button>';
      var moveItem = toolGroup('Move item', 'Move this item',
        '<button class="icon-only" data-action="item-earlier" title="Move this item earlier" aria-label="Move this item earlier"' + (at <= 0 ? ' disabled' : '') + '>&#8592;</button>' +
        '<button class="icon-only" data-action="item-later" title="Move this item later" aria-label="Move this item later"' + (at === beside.length - 1 ? ' disabled' : '') + '>&#8594;</button>');
      var removeItem = '<button data-action="item-remove" title="Remove this item">Remove item</button>';
      /* the item itself selected: its own tools first; a text or picture inside it keeps its own first */
      if (item === el) { main.push(addItem, moveItem); more.push(removeItem); }
      else more.push('<span class="tpl-tb-menu-label">The item this is in</span>' + addItem + moveItem + removeItem);
    }
    /* a plain box (a column, a card, the banner's content): it and what it holds line up together */
    if (!type && !el.hasAttribute('data-rv-form-embed') && !recordOf(el)) main.push(alignGroup('box'));
    /* a row of cards, or a card in it: how many stand in a row; anything in a column: into the column beside */
    var cols = columnsButtons(el);
    if (cols) (type || main.length > 2 ? more : main).push(cols);
    var toColumn = columnMoveButtons(el);
    if (toColumn) more.push(toColumn);
    var move = moveButtons(el);
    if (move) main.push(move);
    if (parentBoxOf(el)) more.push('<button data-action="select-parent" title="Select the box this sits in (a card, a column) to move, copy or delete it whole">Select the box around it</button>');
    var copy = '<button data-action="duplicate" title="Duplicate' + keyTip('duplicate') + '">' + TB_ICON.duplicate + 'Duplicate</button>';
    if (main.length <= 3) main.push(copy); else more.push(copy);
    main.push('<button class="danger" data-action="delete" title="Delete' + keyTip('delete') + '. ' + MULTI_KEYS + '-click other things to select several and delete or align them together">' + TB_ICON.trash + 'Delete</button>');
    if (canHideElement(el)) more.push('<button data-action="hide-element" title="Keep this but leave it off the site. “Hidden” in the section’s tools shows it again">Hide</button>');
    more.push('<button data-action="deselect" title="Close these tools (Esc)">Close</button>');
    selToolbar.innerHTML = (fact ? basicsPill(fact) + '<span class="tpl-tb-sep"></span>' : '') + main.join('') +
      '<span class="tpl-tb-sep"></span>' + moreMenu(more, 'More', 'More actions');
  }

  /* ---------- resize by dragging (the owner, 19 Nov 2026: "Can we add resize option to the elements, by where click and
     drag will resize the elements?") ----------
     The one thing selected shows handles at its edges: a picture one at its corner, which keeps its shape; a box or a
     button its right edge (wider or narrower), bottom edge (taller) and corner; a text its right edge. Dragging sets
     the width in pixels, never past the box around it, and max-width 100% so it still fits a phone; a picture keeps
     its shape with aspect-ratio. The size is shown while dragging, Escape puts it back, and a drag is ONE undo step.
     The logo unit's light and dark pictures are resized together. */
  function buildResizeHandles() {
    rzHandles = ['e', 's', 'se'].map(function (dir) {
      var h = document.createElement('div');
      h.className = 'tpl-rz';
      h.setAttribute('data-rz', dir);
      h.title = dir === 'e' ? 'Drag to make it wider or narrower' : dir === 's' ? 'Drag to make it taller or shorter' : 'Drag to resize';
      h.hidden = true;
      h.addEventListener('mousedown', function (e) { startResize(e, dir); });
      frame.appendChild(h);
      return h;
    });
  }
  function isPictureEl(el) { return el.getAttribute('data-editable') === 'image' || /^(IMG|VIDEO|PICTURE|SVG)$/i.test(el.tagName); }
  function resizeDirs(el) {
    if (!el || !el.isConnected || groupSel.length || recordOf(el) || el.hasAttribute('data-rv-form-embed')) return [];
    var sec = el.closest('[data-rv-section]');
    if (!sec || el === sec || pinnedSection(sec) || el.classList.contains('hero-root')) return [];
    if (canvas.win.getComputedStyle(el).display === 'inline') return [];       // words inside a line: no box of their own
    if (isPictureEl(el)) return ['se'];
    if (el.getAttribute('data-editable') === 'text') return ['e'];
    return ['e', 's', 'se'];
  }
  function placeResizeHandles(r, fr) {
    var dirs = r && !resizing ? resizeDirs(selectedEl) : resizing ? rzDirsNow : [];
    rzHandles.forEach(function (h) {
      var dir = h.getAttribute('data-rz');
      if (!r || dirs.indexOf(dir) === -1) { h.hidden = true; return; }
      h.hidden = false;
      var x = dir === 's' ? r.left + r.width / 2 : r.right, y = dir === 'e' ? r.top + r.height / 2 : r.bottom;
      h.style.left = Math.round(x - fr.left) + 'px';
      h.style.top = Math.round(y - fr.top) + 'px';
    });
  }
  var resizing = null, rzDirsNow = [];
  function startResize(e, dir) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    var el = selectedEl;
    if (!el || !el.isConnected || groupSel.length || resizing) return;
    if (aiWorking) { busyToast(); return; }
    var own = el.getBoundingClientRect(), scr = canvas.screenRect(el);
    var scale = own.width ? scr.width / own.width : 1;
    var pic = isPictureEl(el);
    var lu = pic && el.closest('.rv-lu');
    var targets = lu ? Array.prototype.slice.call(lu.querySelectorAll('.rv-lu-img')) : [el];
    if (targets.indexOf(el) === -1) targets.push(el);
    var kept = targets.map(function (n) { return { n: n, style: n.getAttribute('style') }; });
    var p = el.parentElement, pcs = p ? canvas.win.getComputedStyle(p) : null;
    var room = p ? p.getBoundingClientRect().width - (parseFloat(pcs.paddingLeft) || 0) - (parseFloat(pcs.paddingRight) || 0) : Infinity;
    var inRow = pcs && /flex/.test(pcs.display) && !/column/.test(pcs.flexDirection);
    var w0 = own.width, h0 = own.height, ratio = h0 ? w0 / h0 : 1, x0 = e.clientX, y0 = e.clientY, changed = false;
    var shield = document.createElement('div');
    shield.className = 'tpl-rz-shield';
    shield.style.cursor = dir === 'e' ? 'ew-resize' : dir === 's' ? 'ns-resize' : 'nwse-resize';
    document.body.appendChild(shield);
    var tag = document.createElement('div');
    tag.className = 'tpl-rz-size';
    frame.appendChild(tag);
    resizing = el; rzDirsNow = [dir];
    function size(w, h) {
      targets.forEach(function (n) {
        if (dir !== 's' || pic) {
          n.style.width = Math.round(w) + 'px';
          n.style.maxWidth = '100%';
          if (inRow && n === el) n.style.flex = '0 0 auto';
        }
        if (pic) { n.style.height = 'auto'; n.style.aspectRatio = String(+ratio.toFixed(4)); n.style.maxHeight = 'none'; }
        else if (dir !== 'e') n.style.minHeight = Math.round(h) + 'px';
      });
    }
    function move(ev) {
      var dx = (ev.clientX - x0) / scale, dy = (ev.clientY - y0) / scale;
      var w = dir === 's' ? w0 : w0 + dx, h = dir === 'e' ? h0 : h0 + dy;
      if (pic && Math.abs(dy) * ratio > Math.abs(dx)) w = h * ratio;           // a picture: whichever way pulls more
      w = Math.max(16, Math.min(room, w));
      if (pic) h = w / ratio;
      size(w, Math.max(8, h));
      changed = true;
      var now = el.getBoundingClientRect(), sr = canvas.screenRect(el), fr = frame.getBoundingClientRect();
      tag.textContent = Math.round(now.width) + ' × ' + Math.round(now.height);
      tag.style.left = Math.round(sr.right - fr.left + 10) + 'px';
      tag.style.top = Math.round(sr.bottom - fr.top + 10) + 'px';
      repositionToolbars();
    }
    function end(putBack) {
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('mouseup', up, true);
      document.removeEventListener('keydown', key, true);
      if (canvas && canvas.doc) canvas.doc.removeEventListener('keydown', key, true);
      shield.remove();
      tag.remove();
      resizing = null; rzDirsNow = [];
      if (putBack) {
        kept.forEach(function (k) { if (k.style == null) k.n.removeAttribute('style'); else k.n.setAttribute('style', k.style); });
      } else if (changed) {
        clearAiGenerated(el);
        commitNow();
      }
      positionToolbars();
    }
    function up() { end(false); }
    function key(ev) { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(true); } }
    document.addEventListener('mousemove', move, true);
    document.addEventListener('mouseup', up, true);
    document.addEventListener('keydown', key, true);
    canvas.doc.addEventListener('keydown', key, true);
  }

  /* ---------- where the two pills sit ----------
     Both are positioned in #frame's own coordinates from the selection's place on screen (canvas.screenRect
     allows for the canvas being scaled), and are placed again whenever that place can have changed: the canvas
     scrolls, the text grows, the frame is resized, the device changes, an undo step is put back.
       element pill   above the element, below it when there is no room above; gone while the element is out of view
       section pill   inside the section's top-right corner, staying at the top of the canvas while a tall section
                      scrolls past; gone while the section is out of view; moved out of the element pill's way */
  var positionFrame = 0;
  function repositionToolbars() {
    if (positionFrame) return;
    positionFrame = requestAnimationFrame(function () { positionFrame = 0; positionToolbars(); });
  }

  function overlaps(a, b) {
    return a && b && a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
  }
  function place(node, box) {
    node.style.left = Math.round(box.left) + 'px';
    node.style.top = Math.round(box.top) + 'px';
  }

  function positionToolbars() {
    positionBusyPills();
    placeSampleTag();
    placeAddGaps();                // "+ Add section" between the sections in view
    if (!canvas || remounting || !selToolbar) return;
    /* while ETB2B AI is applying a change neither pill shows: their tools would change the page under it (UX-090).
       Anything still selected gets its pills back when the change is on the page (setAiWorking). */
    if (aiWorking) { selToolbar.hidden = true; secToolbar.hidden = true; placeResizeHandles(null); closeLookPop(); return; }
    var fr = frame.getBoundingClientRect();
    var selBox = null, elBox = null;
    if (!groupSel.length && selToolbar.classList.contains('is-docked')) dockGroupBar(false);

    if (groupSel.length) {
      /* several selected: one bar for all of them, always in the same place at the top of the page, not by the one
         picked last (the owner, 19 Nov 2026: "the control bar should appear globally") */
      selToolbar.hidden = false;
      if (!dockGroupBar(true)) {
        var gw = selToolbar.offsetWidth, gh = selToolbar.offsetHeight;
        selBox = { left: Math.max(6, (fr.width - gw) / 2), top: 12, width: gw, height: gh };
        place(selToolbar, selBox);
      }
      placeResizeHandles(null);
    } else if (selectedEl && selectedEl.isConnected && canvas.inView(selectedEl)) {
      var r = canvas.screenRect(selectedEl);
      placeResizeHandles(r, fr);
      elBox = { left: r.left - fr.left, top: r.top - fr.top, width: r.width, height: r.height };
      selToolbar.hidden = false;
      /* measured from the frame's left edge: where it stood for the last selection, near the right edge, it would
         have wrapped onto several rows and been measured that narrow */
      selToolbar.style.left = '0px';
      var w = selToolbar.offsetWidth, h = selToolbar.offsetHeight;
      var top = r.top - fr.top - h - 8;
      if (top < 4) top = r.bottom - fr.top + 8;
      // taller than the canvas, so no room on either side: the bottom edge of the canvas is the least in the way
      if (top + h > fr.height - 4) top = fr.height - h - 4;
      selBox = { left: Math.max(6, Math.min(r.left - fr.left, fr.width - w - 6)), top: top, width: w, height: h };
      place(selToolbar, selBox);
      placeMore(selToolbar);             // an open "More" stays by its button
      if (!linkPop.hidden) positionLinkPop(selBox, fr);
    } else {
      selToolbar.hidden = true;
      placeResizeHandles(null);
      if (!selectedEl || !selectedEl.isConnected) closeLinkPop();
      else linkPop.style.visibility = linkPop.hidden ? '' : 'hidden';      // scrolled away with its element
    }

    if (!activeSectionEl || !activeSectionEl.isConnected) { secToolbar.hidden = true; closeLookPop(); return; }
    var s = canvas.screenRect(activeSectionEl);
    if (s.bottom <= fr.top || s.top >= fr.bottom) { secToolbar.hidden = true; closeLookPop(); return; }
    secToolbar.hidden = false;
    secToolbar.style.left = '0px';       // measured at its full width (as the element's, above)
    var sw = secToolbar.offsetWidth, sh = secToolbar.offsetHeight;
    var secTop = Math.max(s.top - fr.top, 0) + 8;
    secTop = Math.max(4, Math.min(secTop, s.bottom - fr.top - sh - 8));
    // a hidden section is only a slim bar: the pill sits level with it rather than above it
    if (activeSectionEl.classList.contains('is-hidden-sec')) secTop = Math.max(4, Math.min(s.top - fr.top + (s.height - sh) / 2, fr.height - sh - 4));
    var rightEdge = Math.min(s.right - fr.left, fr.width), leftEdge = Math.max(s.left - fr.left, 0);
    var spots = [];
    // a phone-width canvas leaves the frame empty beside it: the pill goes there, off the page altogether
    if (fr.width - rightEdge >= sw + 16) spots.push({ left: rightEdge + 8, top: secTop });
    spots.push({ left: Math.max(6, rightEdge - sw - 8), top: secTop });
    spots.push({ left: Math.max(6, leftEdge + 8), top: secTop });
    if (selBox) {
      spots.push({ left: Math.max(6, rightEdge - sw - 8), top: selBox.top - sh - 6 });
      spots.push({ left: Math.max(6, rightEdge - sw - 8), top: selBox.top + selBox.height + 6 });
    }
    var inFrame = spots.filter(function (b) { return b.top >= 4 && b.top + sh <= fr.height - 4; });
    if (inFrame.length) spots = inFrame;
    spots.forEach(function (b) { b.width = sw; b.height = sh; });
    // first choice: clear of the element and of its pill; failing that, clear of the pill
    var best = spots.filter(function (b) { return !overlaps(b, selBox) && !overlaps(b, elBox); })[0] ||
      spots.filter(function (b) { return !overlaps(b, selBox); })[0] || spots[0];
    place(secToolbar, best);
    placeMore(secToolbar);
    positionLookPop();             // the section's Background / Spacing pop-up stays under its pill
  }

  function onToolbarClick(e) {
    var btn = e.target.closest('[data-action]');
    if (!btn || !selectedEl) return;
    runToolbarAction(btn.getAttribute('data-action'), btn);
  }
  /* one of the selection's tools, from its button or from its key (runPageKey); btn: the button pressed, if any */
  function runToolbarAction(action, btn) {
    if (!selectedEl) return;
    // the element's tools wait too while ETB2B AI is applying a change (onSecToolbarClick says why)
    if (aiWorking) { busyToast(); return; }
    if (action !== 'link') closeLinkPop();
    if (groupSel.length && action !== 'deselect') { onGroupAction(action); return; }
    if (TEXT_FORMAT_ACTIONS[action]) {
      /* Words the owner has selected take the format. With no words selected — the text was only clicked, or
         only the caret is in it — the whole text does; the caret is then left at its end, so that typing on
         does not replace the text. */
      var sel = canvas.win.getSelection();
      var words = editingEl === selectedEl && sel.rangeCount && !sel.isCollapsed && selectedEl.contains(sel.anchorNode);
      if (!words) {
        if (editingEl !== selectedEl) enterEdit(selectedEl);
        var all = canvas.doc.createRange();
        all.selectNodeContents(selectedEl);
        sel.removeAllRanges(); sel.addRange(all);
      }
      // the real templates' CSS reset gives <i> the font of the text around it, so italics are written as a style
      if (action === 'italic') canvas.doc.execCommand('styleWithCSS', false, true);
      canvas.doc.execCommand(action === 'strikethrough' ? 'strikeThrough' : action);
      if (action === 'italic') canvas.doc.execCommand('styleWithCSS', false, false);
      if (!words) sel.collapseToEnd();
      clearAiGenerated(selectedEl);
      commitNow();
    } else if (action === 'align-left' || action === 'align-center' || action === 'align-right') {
      alignSelection(selectedEl, action.slice(6));
      clearAiGenerated(selectedEl);
      commitNow();
    } else if (action === 'link') {
      if (linkPop.hidden) openLinkPop(); else closeLinkPop();
    } else if (action === 'replace-image') {
      replacePicture(selectedEl, 'Replace image');
    } else if (action === 'move-in-frame') {
      movePictureInFrame(selectedEl);
    } else if (action === 'alt-text') {
      askAltText(selectedEl);
    } else if (action === 'text-style') {
      if (host.styleSelection) host.styleSelection(btn, selectedEl.getAttribute('data-editable'));
    } else if (action === 'duplicate') {
      if (editingEl) exitEdit(editingEl);
      var clone = selectedEl.cloneNode(true);
      clone.classList.remove('ed-selected');
      if (!clone.getAttribute('class')) clone.removeAttribute('class');
      selectedEl.after(clone);
      canvas.adoptElement(clone);
      canvas.retag(clone);
      clearAiGenerated(selectedEl);
      commitNow();
      selectElement(clone);
      if (clone.hasAttribute('data-rv-form-embed')) drawFormPreviews(false);
    } else if (action === 'form-change' || action === 'form-edit' || action === 'form-title' || action === 'form-earlier' || action === 'form-later') {
      onFormBlockAction(action.slice(5), selectedEl);
    } else if (action === 'video-set') {
      setVideoLink(selectedEl, (videoBox() || {}).value);
    } else if (action === 'delete') {
      deleteElement(selectedEl);
    } else if (action === 'hide-element') {
      hideElement(selectedEl);
    } else if (action === 'move-earlier' || action === 'move-later') {
      moveElement(selectedEl, action === 'move-earlier' ? -1 : 1);
    } else if (action.indexOf('columns-') === 0) {
      setColumns(selectedEl, action.slice(8));
    } else if (action === 'column-left' || action === 'column-right') {
      moveToColumn(selectedEl, action === 'column-left' ? -1 : 1);
    } else if (action === 'select-parent') {
      var around = parentBoxOf(selectedEl);
      if (around) { if (editingEl) exitEdit(editingEl); selectElement(around); }
    } else if (action === 'deselect') {
      deselect();
    } else if (action === 'content-panel') {
      openContentPanel(recordOf(selectedEl));
    } else if (action.indexOf('item-') === 0) {
      onItemAction(action.slice(5), selectedEl);
    }
  }

  /* ---------- a section designed again by the AI ----------
     The section as it stands (the owner's edits included) goes to POST /api/redesign-section with what the
     owner asked for; the answer takes its place as ONE undo step. Nothing changes until the answer is there
     and usable, and one request runs at a time — each is a paid call. */
  var redesigning = false;
  function sectionOutline(sec) {
    if (!sec) return '';
    var h = sec.querySelector('h1, h2, h3');
    return (sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-section') || '') + (h ? ' ("' + h.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) + '")' : '');
  }
  function openRedesignDialog(sec) {
    if (!isLive(sec) || redesigning) return;
    if (editingEl) exitEdit(editingEl);
    var name = sec.getAttribute('data-sec-name') || 'this section';
    var handle = host.openDialog({
      title: 'Redesign “' + name + '” with AI',
      bodyHtml:
        '<p style="margin:0 0 10px;font-size:13px;opacity:.8;">The AI gives this section a new layout and keeps its content. You can undo it.</p>' +
        '<textarea id="rv-redesign-ask" rows="3" maxlength="600" style="width:100%;resize:vertical;" placeholder="Optional — say what you want, e.g. “make it a timeline”, “put the picture on the right and make it bigger”, “more premium, less text”"></textarea>' +
        '<p id="rv-redesign-error" role="alert" style="margin:8px 0 0;font-size:12px;color:var(--crit,#c0392b);" hidden></p>',
      actions: [
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Redesign', kind: 'primary', onClick: function () { run(); return false; } }
      ]
    });
    var ask = document.getElementById('rv-redesign-ask'), problem = document.getElementById('rv-redesign-error');
    if (!ask) return;
    ask.focus();
    function button() { return Array.prototype.filter.call(document.querySelectorAll('.ed-dialog .btn'), function (b) { return /Redesign|Designing/.test(b.textContent); })[0]; }
    function run() {
      if (redesigning) return;
      if (!isLive(sec)) { if (handle && handle.close) handle.close(); return; }
      problem.hidden = true;
      redesigning = true;
      var b = button();
      if (b) { b.disabled = true; b.textContent = 'Designing… (about a minute)'; }
      ask.disabled = true;
      var secs = canvas.sections(), at = secs.indexOf(sec);
      var copy = sec.cloneNode(true);
      Array.prototype.forEach.call(copy.querySelectorAll('.ed-selected, .sec-active'), function (n) { n.classList.remove('ed-selected', 'sec-active'); });
      copy.classList.remove('ed-selected', 'sec-active');
      /* The records drawn into the section (partners, speakers…) are not the design: one item of each list
         goes to the AI, as the model it was, without the record's picture — a logo kept inline is hundreds
         of kilobytes. The records are drawn into the new design again once it is on the page. */
      var keptLists = [];
      Array.prototype.forEach.call(copy.querySelectorAll('[data-rv-repeat-template]'), function (item) {
        if (!item.parentNode) return;
        /* the design's own items, never drawn from a record, are the section's writing: all of them go */
        if (keptAsWritten(item.parentNode, item.getAttribute('data-rv-repeat-template'))) return;
        if (keptLists.indexOf(item.parentNode) !== -1) { item.remove(); return; }
        keptLists.push(item.parentNode);
        item.removeAttribute('data-rv-filled');
        Array.prototype.forEach.call(item.querySelectorAll('img[data-rv-field]'), function (img) { img.removeAttribute('src'); });
        Array.prototype.forEach.call(item.querySelectorAll('[data-rv-field][style*="background-image"]'), function (el) { el.style.backgroundImage = ''; });
      });
      // an embedded form's preview is the editor's drawing, not the section's markup
      Array.prototype.forEach.call(copy.querySelectorAll('[data-rv-form-preview], [data-rv-hv-preview], [data-rv-ai-mark], [data-rv-ed-note]'), function (n) { n.remove(); });
      /* the section's own background and spacing (sectionLook) are the owner's choices over the design, not the
         design: the AI designs from the section as designed */
      if (lookLib()) lookLib().strip(copy);
      RevampAuth.authedFetch('/api/redesign-section', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: eventId, sectionId: sec.getAttribute('data-rv-section'), html: copy.outerHTML, css: canvas.sectionCss(sec),
          instruction: ask.value.trim(), above: sectionOutline(secs[at - 1]), below: sectionOutline(secs[at + 1])
        })
      }).then(function (res) {
        return res.text().then(function (text) {
          var body = null;
          try { body = JSON.parse(text); } catch (e) { /* an error page from in front of the API */ }
          return { ok: res.ok, status: res.status, body: body };
        });
      }).then(null, function () { return null; }).then(function (r) {
        redesigning = false;
        var open = document.contains(ask);
        function fail(text) {
          if (!open) { host.showToast(text, { kind: 'error' }); return; }
          ask.disabled = false;
          var again = button();
          if (again) { again.disabled = false; again.textContent = 'Redesign'; }
          problem.textContent = text; problem.hidden = false;
        }
        if (!r) return fail('Could not reach the AI. The section is unchanged — check your connection and try again.');
        if (!r.ok || !r.body || r.body.error || !r.body.html) return fail((r.body && r.body.error) || 'The AI could not redesign this section (error ' + r.status + '). It is unchanged — try again.');
        /* an answer that comes while ETB2B AI is applying a change in the chat waits until that change is on the
           page, so it is a step of its own and not half of the chat's (UX-090) */
        var waited = aiWorking;
        whenAiIdle(function () {
          open = document.contains(ask);
          if (!isLive(sec)) return fail(waited ? 'ETB2B AI changed this section meanwhile, so the redesign was not put over it. Try again.' : 'The section was removed while the AI was working, so there was nothing to replace.');
          deselect();
          flush();                        // what was pending stays its own undo step
          var fresh = canvas.replaceSection(sec, r.body.html, r.body.css);
          if (!fresh) return fail('The AI did not return a usable section. It is unchanged — try again.');
          fresh.setAttribute('data-ai-generated', 'true');       // written by the AI: asked about before publishing
          /* a redesign keeps the section's spacing (Compact / Normal / Roomy, found again in the new markup) and
             clears its background: the new design brings its own colours (rv-look.js afterRedesign) */
          if (lookLib()) lookLib().afterRedesign(sec, fresh, { win: canvas.win });
          commitNow();
          if (keptLists.length) applySubcollectionOverlay();     // the event's records, drawn into the new design
          if (open && handle && handle.close) handle.close();
          selectSectionOnly(fresh);
          canvas.scrollToSection(fresh);
          offerUndo('“' + name + '” redesigned' + (r.body.summary ? ': ' + r.body.summary : '.'));
        });
      });
    }
  }

  /* ---------- the template gallery (the owner, 19 Nov 2026: "Add an option in each section to add to template gallary,
     and when a user is trying to add duplicate template it should be avoided. By adding a section to the template
     gallary, that section will be available globally and easily can be accommodated in any site.") ----------
     A section is saved as the Developer zone shows it (devSource) and kept once per design (functions/lib/
     section-gallery.js). It is added to a site from Add section, under the tab of its own kind (custom_editor.html): an AI-designed
     section to any AI-designed site, where it takes that site's theme and records; a section of a design kept as files
     (Tech500…) to sites of that design; a ready-made design to any site. */
  /* the family of designs this site's sections fit: 'gen' for an AI-designed site, a template's id, '' for an
     imported site (its CSS is its own and nobody else's) */
  function galleryFamily() {
    var id = (canvas && canvas.template && canvas.template.id) || templateId || '';
    if (!id || /^imported-/.test(id)) return '';
    return /^gen-/.test(id) ? 'gen' : id;
  }
  function galleryFamilyOf(sec) {
    return sec.getAttribute('data-rv-section') === 'generic' ? 'generic' : galleryFamily();
  }
  /* the banner (each event's own, with its logo), ETB2B's top bar and footer, a hidden section and one holding one of
     this event's forms stay with the event */
  function canAddToGallery(sec) {
    if (!sec || !galleryFamily() || pinnedSection(sec) || sec.classList.contains('is-hidden-sec')) return false;
    if (sec.getAttribute('data-rv-section') === 'hero' || sec.classList.contains('hero-root') || sec.querySelector('.hero-root, [data-rv-logo-unit]')) return false;
    return !sec.querySelector('[data-rv-form-embed]');
  }
  function galleryFits(item) {
    return !!item && (item.family === 'generic' || (!!galleryFamily() && item.family === galleryFamily()));
  }
  /* Where a gallery section is offered in Add section: under the tab of its own kind, never in a tab of its own for the
     gallery (the owner, 19 Nov 2026: "If I am adding any overview section to the template then it should be added under
     Overview section only. similarly for all. If there is no relevant sections create a section for that"). Read from
     the section's type, else its name. -> { key, label }: key is one of Add section's kinds ('overview', 'why'…, the
     picker's own keys), or '' for a kind it does not have, which gets a tab named label. */
  var GALLERY_TABS = [
    ['why', 'Why Join', 'why'],
    ['waits', 'What awaits you', 'awaits?|expect'],
    ['attend', 'Who Should Attend', 'who-should-attend|who-should|attend|attendees|audience'],
    ['discussion', 'Discussion points', 'discussion|discussions|talking-points|themes?|topics?'],
    ['stats', 'Stats', 'stats?|numbers|figures|metrics'],
    ['contact', 'Contact us', 'contacts?|get-in-touch|reach-us'],
    ['faq', 'FAQ', 'faqs?|questions'],
    ['sponsors', 'Sponsors', 'sponsors?|partners?'],
    ['agenda', 'Agenda', 'agenda|schedule|programme|program|sessions?'],
    ['glimpses', 'Glimpses', 'glimpses?|gallery|photos?|moments'],
    ['speaker', 'Speaker', 'speakers?|jury|juries|panelists?|panellists?'],
    ['overview', 'Overview', 'overview|about|introduction|intro']
  ].map(function (t) { return { key: t[0], label: t[1], re: new RegExp('(^|-)(' + t[2] + ')(-|$)') }; });
  function galleryTabOf(item) {
    if (!item) return { key: '', label: '' };
    var words = function (v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); };
    var type = words(String(item.srcType || '').replace(/-g[a-z0-9]{4}$/i, '').replace(/-\d+$/, ''));
    var tries = [type, words(item.kind), words(item.name)];
    for (var i = 0; i < tries.length; i++) {
      if (!tries[i]) continue;
      for (var j = 0; j < GALLERY_TABS.length; j++) if (GALLERY_TABS[j].re.test(tries[i])) return { key: GALLERY_TABS[j].key, label: GALLERY_TABS[j].label };
    }
    var label = String(item.kind || item.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Saved sections';
    return { key: '', label: label.charAt(0).toUpperCase() + label.slice(1) };
  }
  function galleryCall(method, url, body) {
    return RevampAuth.authedFetch(url, body === undefined ? { method: method } : {
      method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { /* an error page from in front of the API */ }
        return { ok: res.ok, status: res.status, body: data || {} };
      });
    }, function () { return { ok: false, status: 0, body: { error: 'Could not reach the server. Check your connection and try again.' } }; });
  }
  function galleryError(r, fallback) {
    var e = new Error((r.body && r.body.error) || fallback);
    e.status = r.status; e.body = r.body;
    return e;
  }
  function galleryList() {
    return galleryCall('GET', '/api/section-gallery').then(function (r) {
      if (!r.ok) throw galleryError(r, 'The template gallery could not be loaded. Please try again.');
      return r.body.items || [];
    });
  }
  var galleryItems = {};
  function galleryItem(id) {
    if (galleryItems[id]) return galleryItems[id];
    galleryItems[id] = galleryCall('GET', '/api/section-gallery/item?id=' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) { delete galleryItems[id]; throw galleryError(r, 'This section could not be loaded.'); }
      return r.body.item;
    });
    return galleryItems[id];
  }
  function galleryDelete(id) {
    return galleryCall('DELETE', '/api/section-gallery?id=' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) throw galleryError(r, 'The section could not be taken out of the gallery. Please try again.');
      delete galleryItems[id];
      return r.body;
    });
  }
  /* Adds a gallery section below afterEl: its pictures are copied into this event's files first (the server), so the
     site owns what it shows. -> Promise of the new section */
  function addFromGallery(id, afterEl) {
    if (!canvas || remounting) return Promise.reject(new Error('The page is not ready yet.'));
    if (aiWorking) return Promise.reject(new Error(workSafety.busyLine('working') + '. Try again when it is done.'));
    return galleryCall('POST', '/api/section-gallery/use', { eventId: eventId, id: id }).then(function (r) {
      if (!r.ok) throw galleryError(r, 'The section could not be added. Please try again.');
      if (aiWorking) throw new Error(workSafety.busyLine('working') + '. Try again when it is done.');
      var el = insertSection({ gallery: r.body.item }, isLive(afterEl) ? afterEl : null);
      if (!el) throw new Error('The section could not be put on this page.');
      return el;
    });
  }
  /* the section as the gallery keeps it, made this site's: a type of its own (an AI-designed site's CSS is kept by
     type, so it never shares one with a section already here), its CSS scoped to that type, its script; null when it
     does not fit this site */
  function galleryElement(item) {
    var t = canvas.doc.createElement('template');
    t.innerHTML = String(item.html || '').trim();
    var root = t.content.firstElementChild;
    if (!root || t.content.children.length !== 1) return null;
    function addJs(el) {
      if (!item.js) return;
      var holder = canvas.doc.createElement('script');
      holder.setAttribute('type', 'text/plain');
      holder.setAttribute('data-rv-js', '');
      holder.textContent = item.js;
      el.appendChild(holder);
    }
    if (item.family === 'generic' || root.getAttribute('data-rv-section') === 'generic') {
      var g = canvas.createGenericSection(item.name, root.innerHTML, restoreOpts().siteCss);
      if (root.getAttribute('style')) g.setAttribute('style', root.getAttribute('style'));
      addJs(g);
      return g;
    }
    if (!galleryFits(item)) return null;
    ['data-rv-page', 'data-rv-key', 'data-sec-name', 'data-ai-generated'].forEach(function (a) { root.removeAttribute(a); });
    var styleEl = null;
    if (canvas.keepsOwnCss) {
      var old = root.getAttribute('data-rv-section') || 'section';
      /* never "<type>-<number>": a page saved with that is read as a copy of <type> (canvas restore) */
      var base = old.replace(/-g[a-z0-9]{4}$/, '').slice(0, 40), type = '';
      while (!type || canvas.doc.querySelector('[data-rv-section="' + type + '"], style[data-rv-style="' + type + '"]')) {
        var r = '';
        while (r.length < 4) r += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36));
        type = base + '-g' + r;
      }
      root.setAttribute('data-rv-section', type);
      var scope = new RegExp('\\[data-rv-section\\s*=\\s*(["\']?)' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\1\\s*\\]', 'g');
      styleEl = canvas.doc.createElement('style');
      styleEl.setAttribute('data-rv-style', type);
      styleEl.textContent = String(item.css || '').replace(scope, '[data-rv-section="' + type + '"]');
    } else if (item.css) {
      var own = canvas.doc.createElement('style');
      own.setAttribute('data-rv-custom-css', '');
      own.textContent = item.css;
      root.appendChild(own);
    }
    addJs(root);
    var el = canvas.createSectionFrom(root.outerHTML, item.name);
    if (el && styleEl) el.__rvGalleryStyle = styleEl;
    return el;
  }
  /* A whole page to draw a gallery section in, out of the editor's way (Add section's cards): this site's stylesheets,
     colours and fonts, the section and its CSS, inside the same boxes the site puts its sections in. No script runs. */
  function galleryPreviewDoc(item) {
    if (!canvas || !canvas.doc) return '';
    var d = canvas.doc, head = '';
    Array.prototype.forEach.call(d.querySelectorAll('head link[rel~="stylesheet"], head style'), function (n) { head += n.outerHTML; });
    var root = canvas.contentRoot(), open = '', close = '';
    for (var n = root; n && n !== d.body; n = n.parentElement) {
      var tag = n.tagName.toLowerCase();
      open = '<' + tag + (n.id ? ' id="' + escHtml(n.id) + '"' : '') + (n.getAttribute('class') ? ' class="' + escHtml(n.getAttribute('class')) + '"' : '') + '>' + open;
      close += '</' + tag + '>';
    }
    var css = String(item.css || '');
    var sectionCss = item.family === 'generic' ? '' : (canvas.keepsOwnCss ? css : '');
    var html = String(item.html || '').replace(/<script\b[\s\S]*?<\/script\s*>/gi, '');
    if (!canvas.keepsOwnCss && css) html = html.replace(/<\/(\w+)>\s*$/, '<style>' + css.replace(/<\/style/gi, '') + '</style></$1>');
    return '<!doctype html><html' + (d.documentElement.getAttribute('style') ? ' style="' + escHtml(d.documentElement.getAttribute('style')) + '"' : '') +
      (d.documentElement.getAttribute('class') ? ' class="' + escHtml(d.documentElement.getAttribute('class')) + '"' : '') + '><head><meta charset="utf-8"><base href="' + escHtml(d.baseURI) + '">' + head +
      (sectionCss ? '<style>' + sectionCss.replace(/<\/style/gi, '') + '</style>' : '') +
      '<style>html,body{margin:0!important;overflow:hidden!important}</style></head><body' + (d.body.getAttribute('class') ? ' class="' + escHtml(d.body.getAttribute('class')) + '"' : '') +
      (d.body.getAttribute('style') ? ' style="' + escHtml(d.body.getAttribute('style')) + '"' : '') + '>' + open + html + close + '</body></html>';
  }
  /* ---------- a small picture of a section before it is added (Add section's cards) ----------
     The owner, 12 Dec 2026: each choice of Add section shows what it looks like. Like a gallery card's picture
     (galleryPreviewDoc), it is the section itself — its own markup with this site's stylesheets, colours and fonts,
     inside the boxes the site puts its sections in — as a whole page for a frame the dialog draws small. Nothing in
     it can do anything: its scripts are taken out here and the frame is sandboxed with scripts off
     (custom_editor.html), so no script runs, no link is followed and no form is sent; nothing is put on the page.
       spec { libraryId }      one of the site's own sections, as the design came with it
            { records: kind }  the section that shows the event's records of a kind (createAutoSection): its heading
                               and a few of its cards with the words they have before the records fill them
            { formId }         a heading, a line and one of the event's forms
            { html }           a ready-made design, in this site's colours (canvas.genericCss)
     -> '' when it cannot be drawn (the card then shows its name alone). */
  var PREVIEW_ITEMS = { speakers: 4, partners: 4, glimpses: 3, testimonials: 3, contact: 3, faq: 3, sessions: 3 };
  function recordKindOf(name) {
    if (!canvas || remounting || /^imported-/.test(canvas.template.id || '')) return '';
    var kind = kindForName(name);
    return kind && AUTO_SECTIONS[kind] ? kind : '';
  }
  function formPreviewHtml(formId) {
    var api = formsApi(), form = api && api.get(formId);
    if (!form) return null;
    var css = '', inner = '';
    try {
      /* drawn in a document of its own, so the canvas gets neither the form's styles nor its preview */
      var scratch = document.implementation.createHTMLDocument('');
      var box = scratch.createElement('div');
      scratch.body.appendChild(box);
      var RF = window.RevampForms;
      RF.ensureStyles(scratch, { editor: true });
      RF.render(api.publicOf(form), box, { mode: 'editor-preview', showTitle: false });
      css = Array.prototype.map.call(scratch.querySelectorAll('style'), function (st) { return st.textContent; }).join('\n');
      inner = box.innerHTML;
    } catch (e) { css = ''; inner = ''; }
    if (!inner) {
      inner = (form.fields || []).filter(function (f) { return f && f.type !== 'consent'; }).slice(0, 6).map(function (f) {
        return '<p style="margin:0 0 6px;font-size:15px;font-weight:600">' + escHtml(f.label || 'Untitled field') + '</p><div style="height:46px;margin:0 0 18px;border:1px solid rgba(128,128,128,.45);border-radius:6px"></div>';
      }).join('');
    }
    var heading = form.title || form.name;
    return { css: css, html: '<section class="rv-generic" data-rv-section="generic">' + api.sectionHtml(form, heading, form.intro || 'Fill in your details below.')
      .replace(/<p class="rv-form-fallback"[\s\S]*?<\/p>/, '<div>' + inner + '</div>') + '</section>' };
  }
  function sectionPreviewDoc(spec) {
    if (!canvas || remounting || !canvas.doc || !spec) return '';
    var d = canvas.doc, html = '', css = '';
    function genericCssOnce() { return d.querySelector('style[data-rv-generic]') ? '' : canvas.genericCss(restoreOpts().siteCss); }
    try {
      if (spec.libraryId) {
        var item = canvas.library().filter(function (it) { return it.id === spec.libraryId; })[0];
        if (!item) return '';
        html = item.html;
        if (!d.querySelector('style[data-rv-style="' + String(item.id).replace(/["\\]/g, '\\$&') + '"]')) css = canvas.libraryCss(item.id);
      } else if (spec.records) {
        if (!AUTO_SECTIONS[spec.records]) return '';
        var auto = createAutoSection(spec.records), one = auto.querySelector('[data-rv-repeat-template]');
        for (var i = 1; one && i < (PREVIEW_ITEMS[spec.records] || 3); i++) one.parentNode.appendChild(one.cloneNode(true));
        html = auto.outerHTML;
      } else if (spec.formId) {
        var f = formPreviewHtml(spec.formId);
        if (!f) return '';
        html = f.html;
        css = genericCssOnce() + '\n' + f.css;
      } else if (spec.html) {
        html = '<section class="rv-generic" data-rv-section="generic">' + spec.html + '</section>';
        css = genericCssOnce();
      } else return '';
    } catch (e) { return ''; }
    /* every stylesheet the page has, wherever it sits (a design kept as files keeps each section's CSS beside the
       section), but the editor's own outlines and marks */
    var head = '';
    Array.prototype.forEach.call(d.querySelectorAll('link[rel~="stylesheet"], style'), function (n) {
      if (n.hasAttribute('data-rv-editor') || (n.getAttribute('href') || '').indexOf('editor-canvas.css') !== -1) return;
      head += n.outerHTML;
    });
    var root = canvas.contentRoot(), open = '', close = '';
    for (var n = root; n && n !== d.body; n = n.parentElement) {
      var tag = n.tagName.toLowerCase();
      open = '<' + tag + (n.id ? ' id="' + escHtml(n.id) + '"' : '') + (n.getAttribute('class') ? ' class="' + escHtml(n.getAttribute('class')) + '"' : '') + '>' + open;
      close += '</' + tag + '>';
    }
    html = String(html || '').replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    /* what a script would have brought into view on the live page (a block that fades in when it is scrolled to) is
       simply there; nothing moves */
    var still = '.animated{opacity:1!important;animation:none!important;transform:none!important}' +
      '*,*::before,*::after{animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.001s!important;transition-delay:0s!important}';
    return '<!doctype html><html' + (d.documentElement.getAttribute('style') ? ' style="' + escHtml(d.documentElement.getAttribute('style')) + '"' : '') +
      (d.documentElement.getAttribute('class') ? ' class="' + escHtml(d.documentElement.getAttribute('class')) + '"' : '') + '><head><meta charset="utf-8"><base href="' + escHtml(d.baseURI) + '">' + head +
      (css ? '<style>' + css.replace(/<\/style/gi, '') + '</style>' : '') +
      '<style>html,body{margin:0!important;overflow:hidden!important}' + still + '</style></head><body' + (d.body.getAttribute('class') ? ' class="' + escHtml(d.body.getAttribute('class')) + '"' : '') +
      (d.body.getAttribute('style') ? ' style="' + escHtml(d.body.getAttribute('style')) + '"' : '') + '>' + open + html + close + '</body></html>';
  }
  /* "Add to gallery", on a section's pill: the name it is listed by, then the save — or the design already there */
  var gallerySaving = false;
  function openGallerySave(sec) {
    if (!isLive(sec) || gallerySaving || !canAddToGallery(sec)) return;
    if (editingEl) exitEdit(editingEl);
    var name = sec.getAttribute('data-sec-name') || 'Section', fam = galleryFamilyOf(sec);
    var where = fam === 'generic' ? 'any site' : fam === 'gen' ? 'any AI-designed site' : 'any site of this design';
    var handle = host.openDialog({
      title: 'Add “' + name + '” to the template gallery',
      bodyHtml:
        '<p style="margin:0 0 10px;font-size:13px;opacity:.8;">Anyone on the team can then add this design to ' + where + ', from Add section › ' + escHtml(galleryTabOf({ srcType: sec.getAttribute('data-rv-section') || '', kind: name }).label) + '. ' +
        (fam === 'gen' ? 'It takes that site’s colours and fonts. ' : '') +
        'A list of speakers, sessions or partners shows that event’s own; the words come along marked as samples to replace, and the pictures are copied.</p>' +
        '<label for="rv-gal-name" style="display:block;font-size:12px;font-weight:600;margin:0 0 4px;">Name in the gallery</label>' +
        '<input id="rv-gal-name" type="text" maxlength="80" style="width:100%;" value="' + escHtml(name) + '">' +
        '<p id="rv-gal-error" role="alert" style="margin:8px 0 0;font-size:12px;color:var(--crit,#c0392b);" hidden></p>',
      actions: [
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Add to gallery', kind: 'primary', onClick: function () { run(); return false; } }
      ]
    });
    var input = document.getElementById('rv-gal-name'), problem = document.getElementById('rv-gal-error');
    if (!input) return;
    input.focus(); input.select();
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    function button() { return Array.prototype.filter.call(document.querySelectorAll('.ed-dialog .btn'), function (b) { return /Add to gallery|Adding/.test(b.textContent); })[0]; }
    function run() {
      if (gallerySaving) return;
      var nm = input.value.replace(/\s+/g, ' ').trim();
      if (!nm) { problem.textContent = 'Give it a name, so it can be found in the gallery.'; problem.hidden = false; input.focus(); return; }
      if (!isLive(sec)) { problem.textContent = 'This section is no longer on the page.'; problem.hidden = false; return; }
      problem.hidden = true;
      gallerySaving = true;
      var b = button();
      if (b) { b.disabled = true; b.textContent = 'Adding…'; }
      var src = devSource(sec);
      /* a button that opened one of this event's own forms opens the default form of whichever site it is added to */
      var holder = document.createElement('template');
      holder.innerHTML = src.html;
      Array.prototype.forEach.call(holder.content.querySelectorAll('[data-rv-form]'), function (a) { a.removeAttribute('data-rv-form'); a.setAttribute('data-register-cta', ''); });
      galleryCall('POST', '/api/section-gallery', {
        eventId: eventId, name: nm, kind: name, family: fam, srcType: sec.getAttribute('data-rv-section') || '',
        html: holder.innerHTML, css: src.css || '', js: src.js || '', records: !!src.records
      }).then(function (r) {
        gallerySaving = false;
        var open = document.contains(input);
        if (r.ok) {
          if (open && handle && handle.close) handle.close();
          showToast('“' + nm + '” is in the template gallery. Add it to any site from Add section › ' + galleryTabOf({ srcType: sec.getAttribute('data-rv-section') || '', kind: name, name: nm }).label + '.');
          return;
        }
        var text = r.status === 409 && r.body.existing
          ? 'This design is in the gallery already, as “' + r.body.existing.name + '”' + (r.body.existing.savedByName ? ', added by ' + r.body.existing.savedByName : '') +
            (r.body.existing.savedAt ? ' on ' + new Date(r.body.existing.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '') +
            '. Only a section that is laid out or styled differently is added as a design of its own.'
          : (r.body.error || 'The section could not be added to the gallery. Please try again.');
        if (!open) { showToast(text, { kind: 'error' }); return; }
        var again = button();
        if (again) { again.disabled = false; again.textContent = 'Add to gallery'; }
        problem.textContent = text; problem.hidden = false;
      });
    }
  }

  /* ---------- developer zone ----------
     One section's own HTML, CSS and JS, for what the editor's controls do not reach. Apply puts the three back
     on the page as ONE undo step.
       HTML   the section as it is on the page, without the editor's marks. The event's records drawn into a
              list (speakers, partners…) are shown as the one model item they are drawn from, and are drawn
              again after Apply. It must stay ONE element.
       CSS    on an AI-designed site, the section's own stylesheet (its rules begin with
              [data-rv-section="<id>"]). On a site built from a template, whose CSS belongs to the template,
              the rules written here are added to the section and win over the template's where they meet.
       JS     runs on the published and previewed site, once, with `section` as this section's element
              (et-runtime.js). It never runs inside the editor.
     "Copy for another website" shows the same section as code that works on its own elsewhere (the owner,
     12 Nov 2026: "the html, css & js of this sections are not working properly in our another backend"): every
     record drawn, the page's colours and fonts and every shared rule it uses, kept to the section, and a script
     that brings the site's runtime from here (editor-dev-export.js). Read-only; what is typed under "Edit this
     section" waits there, unapplied, until it is applied or thrown away. */
  var DEV_MARKS = ['data-editable', 'contenteditable', 'data-text-original', 'data-rv-cur-item', 'data-rv-open', 'data-rv-aria', 'data-rv-key', 'data-sec-name', 'data-ai-generated', 'data-ai-skipped', 'data-rv-sample-left', 'data-rv-filled', 'data-rv-ai-busy'];
  function devSource(sec) {
    var copy = sec.cloneNode(true);
    // an embedded form's preview is the editor's drawing, not the section's markup
    Array.prototype.forEach.call(copy.querySelectorAll('[data-rv-form-preview], [data-rv-hv-preview], [data-rv-ai-mark], [data-rv-ed-note]'), function (n) { n.remove(); });
    [copy].concat(Array.prototype.slice.call(copy.querySelectorAll('*'))).forEach(function (n) {
      DEV_MARKS.forEach(function (a) { n.removeAttribute(a); });
      n.classList.remove('ed-selected', 'sec-active', 'rv-in');
      if (!n.getAttribute('class')) n.removeAttribute('class');
    });
    var lists = [];
    Array.prototype.forEach.call(copy.querySelectorAll('[data-rv-repeat-template]'), function (item) {
      if (!item.parentNode) return;
      if (lists.indexOf(item.parentNode) !== -1) { item.remove(); return; }
      lists.push(item.parentNode);
      Array.prototype.forEach.call(item.querySelectorAll('img[data-rv-field]'), function (img) { img.removeAttribute('src'); });
    });
    var custom = copy.querySelector('style[data-rv-custom-css]'), holder = copy.querySelector('script[data-rv-js]');
    var js = holder ? holder.textContent : '', customCss = custom ? custom.textContent : '';
    if (custom) custom.remove();
    if (holder) holder.remove();
    var own = canvas.keepsOwnCss && canvas.sectionCss(sec);
    return { html: copy.outerHTML, css: own ? canvas.sectionCss(sec) : customCss, cssIsOwn: !!own, js: js, records: lists.length > 0 };
  }
  /* Line breaks and indents at block-level tags only: space between inline things (a word and a link, a label
     and its icon) is part of the text and is left exactly as it is. */
  var BLOCK_TAGS = /^(section|div|article|header|footer|main|nav|aside|figure|figcaption|ul|ol|li|dl|dt|dd|p|h[1-6]|table|thead|tbody|tr|td|th|form|blockquote|details|summary|style|script|template|picture|video)$/i;
  function prettyHtml(html) {
    var out = '', open = [];                    // open[i]: whether block i has had a block inside it
    function indent() { return new Array(open.length + 1).join('  '); }
    String(html).replace(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>|[^<]+|</g, function (piece, name) {
      if (!name || !BLOCK_TAGS.test(name)) { out += piece; return ''; }
      if (piece.charAt(1) === '/') {
        var hadBlock = open.pop();
        // a block holding only words keeps its end tag on the words' line: no stray space joins the text
        if (hadBlock) out = out.replace(/[ \t]+$/, '') + (/\n$/.test(out) ? '' : '\n') + indent();
        out += piece;
      } else {
        if (open.length) open[open.length - 1] = true;
        out = out.replace(/[ \t]+$/, '');
        out += (out && !/\n$/.test(out) ? '\n' : '') + indent() + piece;
        if (!/\/>$/.test(piece)) open.push(false);
      }
      return '';
    });
    return out.trim();
  }
  function prettyCss(css) {
    // already laid out by hand (more lines than rules): left as written
    if ((css.match(/\n/g) || []).length > (css.match(/\{/g) || []).length) return css;
    return String(css).replace(/\s*\{\s*/g, ' {\n  ').replace(/;\s*/g, ';\n  ').replace(/\s*\}\s*/g, '\n}\n').replace(/\n  \n/g, '\n').trim();
  }

  /* The code editor is loaded the first time the developer zone opens, one file after another (each needs
     the one before it), and resolves window.CodeMirror — or null when a file could not be loaded. */
  var codeEditorLoading = null;
  function loadCodeEditor() {
    if (window.CodeMirror && window.CodeMirror.__rvReady) return Promise.resolve(window.CodeMirror);
    if (codeEditorLoading) return codeEditorLoading;
    var base = 'assets/codemirror/';
    ['codemirror.min.css', 'addon-dialog-dialog.min.css'].forEach(function (f) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = base + f; document.head.appendChild(l);
    });
    var files = ['codemirror.min.js', 'mode-xml-xml.min.js', 'mode-css-css.min.js', 'mode-javascript-javascript.min.js', 'mode-htmlmixed-htmlmixed.min.js',
      'addon-fold-xml-fold.min.js', 'addon-edit-closetag.min.js', 'addon-edit-closebrackets.min.js', 'addon-edit-matchbrackets.min.js', 'addon-edit-matchtags.min.js',
      'addon-dialog-dialog.min.js', 'addon-search-searchcursor.min.js', 'addon-search-search.min.js', 'addon-selection-active-line.min.js'];
    codeEditorLoading = files.reduce(function (chain, f) {
      return chain.then(function () {
        return new Promise(function (resolve, reject) {
          var sc = document.createElement('script'); sc.src = base + f; sc.onload = resolve; sc.onerror = function () { reject(new Error(f)); };
          document.head.appendChild(sc);
        });
      });
    }, Promise.resolve()).then(function () { window.CodeMirror.__rvReady = true; return window.CodeMirror; }, function () { codeEditorLoading = null; return null; });
    return codeEditorLoading;
  }

  function openDevZone(startSec) {
    if (!canvas || remounting) return;
    if (editingEl) exitEdit(editingEl);
    var secs = canvas.sections();
    if (!secs.length) return;
    var sec = isLive(startSec) ? startSec : (isLive(activeSectionEl) ? activeSectionEl : secs[0]);
    var old = document.getElementById('rv-dev-zone');
    if (old) old.remove();
    var scrim = document.createElement('div');
    scrim.className = 'scrim'; scrim.id = 'rv-dev-zone';
    scrim.innerHTML =
      '<div class="modal dev-zone" role="dialog" aria-modal="true" aria-labelledby="rv-dev-title">' +
        '<div class="dev-head"><h3 id="rv-dev-title">Developer zone</h3>' +
          '<div class="dev-mode" role="group" aria-label="What the code is for">' +
            '<button type="button" data-dev-mode="edit" class="active" aria-pressed="true">Edit this section</button>' +
            '<button type="button" data-dev-mode="copy" aria-pressed="false">Copy for another website</button></div>' +
          '<label class="dev-pick">Section <select id="rv-dev-section"></select></label>' +
          '<button class="icon-btn" id="rv-dev-close" title="Close" aria-label="Close"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>' +
        '<div class="dev-tabs" role="tablist"><button data-dev-tab="html" class="active">HTML</button><button data-dev-tab="css">CSS</button><button data-dev-tab="js">JS</button>' +
          '<label class="dev-wrap"><input type="checkbox" id="rv-dev-wrap" checked> Word wrap</label><span class="dev-keys">Find: Ctrl/⌘ + F</span>' +
          '<span class="dev-note" id="rv-dev-note"></span></div>' +
        '<div class="dev-copy-notes" id="rv-dev-copy-notes" hidden></div>' +
        '<div class="dev-copy-opts" id="rv-dev-copy-opts" hidden>' +
          '<div class="dev-opt" id="rv-dev-theme-opt" hidden><span class="dev-opt-label" id="rv-dev-theme-label">Theme</span><div class="dev-mode" role="group" aria-labelledby="rv-dev-theme-label" id="rv-dev-theme"></div></div>' +
          '<div class="dev-opt" id="rv-dev-edges-opt" hidden><span class="dev-opt-label" id="rv-dev-edges-label">Section edges</span><div class="dev-mode" role="group" aria-labelledby="rv-dev-edges-label" id="rv-dev-edges">' +
            '<button type="button" data-copy-edges="smooth" aria-pressed="false">Smooth</button><button type="button" data-copy-edges="sharp" aria-pressed="false">Sharp</button></div></div>' +
        '</div>' +
        '<div class="dev-body"><textarea id="rv-dev-html" spellcheck="false" wrap="soft"></textarea><textarea id="rv-dev-css" spellcheck="false" wrap="soft" hidden></textarea><textarea id="rv-dev-js" spellcheck="false" wrap="soft" hidden></textarea></div>' +
        '<div class="dev-foot"><span class="dev-error" id="rv-dev-error" role="alert" hidden></span><button class="btn btn-secondary" id="rv-dev-cancel">Close</button>' +
          '<button class="btn btn-secondary" id="rv-dev-download" hidden>Download a test page</button>' +
          '<button class="btn btn-secondary" id="rv-dev-copy-all" hidden>Copy all as one block</button>' +
          '<button class="btn btn-primary" id="rv-dev-copy" hidden>Copy HTML</button>' +
          '<button class="btn btn-primary" id="rv-dev-apply">Apply to the page</button></div>' +
      '</div>';
    document.body.appendChild(scrim);
    function $(id) { return document.getElementById(id); }
    var pick = $('rv-dev-section'), boxes = { html: $('rv-dev-html'), css: $('rv-dev-css'), js: $('rv-dev-js') };
    var note = $('rv-dev-note'), problem = $('rv-dev-error');
    var tab = 'html', src = null, loaded = null;
    /* mode "edit": the boxes hold the code to apply; "copy": the copy for another website (read-only), while what
       was typed under "Edit this section" waits in edits */
    var mode = 'edit', edits = null, exported = null;
    /* the page as visitors get it, for the copy: staged as it is now (unsaved changes too, as Preview does) and
       opened out of sight with its scripts off (RevampDevExport.loadPage) — once per visit to the copy view */
    var staged = null, copySeq = 0;
    /* The three boxes become code editors (CodeMirror, kept with the app under assets/codemirror): syntax
       colours, line numbers, word wrap, the matching tag and bracket shown, tags and brackets closed as
       they are typed, find and replace. Until it has loaded — or if it cannot — they are plain text boxes
       and everything else works the same. */
    var editors = {};
    var MODES = { html: 'htmlmixed', css: 'css', js: 'javascript' };
    function val(k) { return editors[k] ? editors[k].getValue() : boxes[k].value; }
    function setVal(k, v) { if (editors[k]) { editors[k].setValue(v); editors[k].clearHistory(); } else boxes[k].value = v; }
    loadCodeEditor().then(function (CM) {
      if (!CM || !document.contains(scrim)) return;
      var wrap = $('rv-dev-wrap').checked;
      Object.keys(boxes).forEach(function (k) {
        var was = boxes[k].hidden;
        boxes[k].hidden = false;
        editors[k] = CM.fromTextArea(boxes[k], {
          mode: MODES[k], theme: 'rvdark', lineNumbers: true, lineWrapping: wrap, tabSize: 2, indentUnit: 2, indentWithTabs: false,
          autoCloseTags: k === 'html', autoCloseBrackets: true, matchBrackets: true, matchTags: k === 'html' ? { bothTags: true } : false,
          styleActiveLine: true, readOnly: mode === 'copy',
          extraKeys: { Tab: function (cm) { if (cm.somethingSelected()) cm.indentSelection('add'); else cm.replaceSelection('  ', 'end'); }, 'Shift-Tab': 'indentLess' }
        });
        editors[k].getWrapperElement().hidden = was;
      });
      if (editors[tab]) { editors[tab].refresh(); editors[tab].focus(); }
    });
    $('rv-dev-wrap').addEventListener('change', function () {
      var on = this.checked;
      Object.keys(boxes).forEach(function (k) {
        if (editors[k]) editors[k].setOption('lineWrapping', on);
        else { boxes[k].setAttribute('wrap', on ? 'soft' : 'off'); boxes[k].style.whiteSpace = on ? 'pre-wrap' : 'pre'; }
      });
    });
    /* the copy view: one section, or the common CSS & JS every copied section needs (once per site — ETB2B's CMS
       has a global section for it) */
    var common = false;
    /* The copy is made for one theme and one choice of section edges (the owner, 13 Nov 2026: "You can add toggle of
       theme and Section edges in the copy for other cms section and whatever settings are applied only that code need
       to be visible there"): another website has no theme switch, so the copy holds that theme's colours and its one
       logo; "Smooth" edges put rv-blend.js in the common script, "Sharp" puts nothing. Both start as the site has them. */
    var copyTheme = null, copyEdges = 'sharp';
    function copyOptions() {
      var ti = themesInfo(), ei = sectionEdgesInfo();
      copyTheme = ti ? ti.current : null;
      copyEdges = ei ? savedSectionEdges() : 'sharp';
      var box = $('rv-dev-theme');
      box.innerHTML = '';
      if (ti) ti.themes.forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.setAttribute('data-copy-theme', t.id); b.textContent = t.label || t.id;
        if (t.blurb) b.title = t.blurb;
        b.addEventListener('click', function () { if (copyTheme === t.id) return; copyTheme = t.id; markOptions(); exported = null; showCopy(); });
        box.appendChild(b);
      });
      $('rv-dev-theme-opt').hidden = !ti || ti.themes.length < 2;
      $('rv-dev-edges-opt').hidden = !ei;
      markOptions();
    }
    function markOptions() {
      Array.prototype.forEach.call(scrim.querySelectorAll('[data-copy-theme]'), function (b) { var on = b.getAttribute('data-copy-theme') === copyTheme; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      Array.prototype.forEach.call(scrim.querySelectorAll('[data-copy-edges]'), function (b) { var on = b.getAttribute('data-copy-edges') === copyEdges; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    }
    /* the staged page in the theme chosen: as the editor applies one (applyTheme) — the colours a section wrote as
       fixed values as the page's variables (not the hero's), the theme's variables on <body>, the ETB2B logos in the
       version for their ground — then its fonts in */
    function themeFrame(frame, id) {
      var ti = themesInfo(), d = frame && frame.contentDocument, w = frame && frame.contentWindow;
      if (!ti || !id || !d || !d.body || !window.RevampTheme) return Promise.resolve(frame);
      var now = frame.__rvTheme || d.body.getAttribute('data-rv-theme') || ti.current;
      if (now === id) return Promise.resolve(frame);
      var t = ti.themes.filter(function (x) { return x.id === id; })[0];
      if (!t) return Promise.resolve(frame);
      var o = ti.themes[0].colours;
      var base = { mode: ti.themes[0].mode, themeColor: o.theme, accentColor: o.accent, backgroundColor: o.bg, surfaceColor: o.surface, textColor: o.text, mutedColor: o.muted };
      Array.prototype.forEach.call(d.querySelectorAll('style[data-rv-style]'), function (st) {
        if (st.getAttribute('data-rv-style') === 'hero') return;
        var css = window.RevampTheme.themableCss(st.textContent, base);
        if (css !== st.textContent) st.textContent = css;
      });
      window.RevampTheme.apply(d, t);
      frame.__rvTheme = id;
      function ground(el) {
        for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
          var c = w.getComputedStyle(e).backgroundColor, m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(c || '');
          if (m && (m[4] == null || +m[4] > 0.5)) return (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255;
        }
        return 1;
      }
      Array.prototype.forEach.call(d.querySelectorAll('img[data-rv-et-logo], img[data-rv-portal-logo]'), function (img) {
        var dark = ground(img) < 0.45, own = img.getAttribute(dark ? 'data-rv-on-dark' : 'data-rv-on-light');
        var want = own || (img.hasAttribute('data-rv-et-logo') ? ET_LOGO_FILES[dark ? 'dark' : 'light'] : '');
        if (want && img.getAttribute('src') !== want) img.setAttribute('src', want);
      });
      return new Promise(function (resolve) {
        var done = false;
        function go() { if (!done) { done = true; resolve(frame); } }
        setTimeout(function () { (d.fonts && d.fonts.ready ? d.fonts.ready : Promise.resolve()).then(go, go); }, 600);
        setTimeout(go, 5000);
      });
    }
    var COPY_NOTES = {
      html: function () { return common ? 'No HTML: the common part is CSS and JS only.' : 'One <section>, as visitors see it. Paste it into the section’s HTML box.'; },
      css: function () { return common ? 'The fonts, a reset that keeps the page’s own rules off the sections, the event’s colours and text, and the site’s shared rules — for every copied section.' : 'This section’s own rules. Each begins with .rv-embed, the class the section carries, so it cannot restyle the rest of the page.'; },
      js: function () { return common ? 'Loads the event site’s scripts from EventSphere once and starts every copied section on the page' + (copyEdges === 'smooth' ? ', and fades each section’s colour into the next (Smooth section edges).' : '.') : (exported && exported.js ? 'The section’s own script: the common script runs it.' : 'Nothing: this section has no script of its own. Leave its JS box empty.'); }
    };
    var NOTES = {
      html: function () { return 'One root element.' + (src.records ? ' Lists of the event’s records show the one item they are drawn from; the records come back after Apply.' : ''); },
      css: function () { return src.cssIsOwn ? 'This section’s own stylesheet. Keep each rule starting with [data-rv-section="' + sec.getAttribute('data-rv-section') + '"].' : 'Added to this section, on top of the template’s CSS. Start rules with [data-rv-section="' + sec.getAttribute('data-rv-section') + '"] to keep them to it.'; },
      js: function () { return 'Runs on the preview and the published site, not in the editor. `section` is this section’s element.'; }
    };
    function show(name) {
      tab = name;
      Object.keys(boxes).forEach(function (k) {
        if (editors[k]) editors[k].getWrapperElement().hidden = k !== name; else boxes[k].hidden = k !== name;
      });
      Array.prototype.forEach.call(scrim.querySelectorAll('[data-dev-tab]'), function (b) { b.classList.toggle('active', b.getAttribute('data-dev-tab') === name); });
      note.textContent = (mode === 'copy' ? COPY_NOTES : NOTES)[name]();
      if (mode === 'copy') $('rv-dev-copy').textContent = 'Copy ' + name.toUpperCase();
      if (editors[name]) { editors[name].refresh(); editors[name].focus(); } else boxes[name].focus();
    }
    function load(target) {
      sec = target;
      src = devSource(sec);
      loaded = { html: prettyHtml(src.html), css: prettyCss(src.css), js: src.js };
      edits = null;
      exported = null;
      problem.hidden = true;
      if (mode === 'copy') { showCopy(); return; }
      setVal('html', loaded.html);
      setVal('css', loaded.css);
      setVal('js', loaded.js);
      show(tab);
    }
    function current() { return mode === 'copy' ? (edits || loaded) : { html: val('html'), css: val('css'), js: val('js') }; }
    function dirty() { var c = loaded && current(); return !!c && (c.html !== loaded.html || c.css !== loaded.css || c.js !== loaded.js); }
    /* the copy for another website, made from the page exactly as a visitor gets it */
    function stagePage() {
      if (staged) return staged.ready;
      if (!eventId || !window.RevampCore || !RevampCore.previewDraft) return Promise.reject(new Error('open the site from its event to copy a section'));
      if (!window.RevampDevExport) return Promise.reject(new Error('reload the editor and try again'));
      var pageShown = currentPage;
      var mine = staged = { frame: null };
      mine.ready = RevampCore.previewDraft(eventId, canvas.serialize()).then(function (result) {
        var url = result && result.stagingUrl;
        if (typeof url !== 'string' || !url) throw new Error('the page could not be prepared');
        // the page shown in the editor: its own address, as Preview opens it
        if (pageShown !== 'home') url = url.replace(/^([^?#]*?)\/?(?=[?#]|$)/, '$1/' + encodeURIComponent(pageShown));
        return RevampDevExport.loadPage(url);
      }).then(function (frame) {
        if (staged !== mine) { frame.remove(); throw new Error('cancelled'); }
        mine.frame = frame;
        return frame;
      }, function (err) {
        if (staged === mine) staged = null;
        throw err;
      });
      return mine.ready;
    }
    function dropStaged() {
      if (staged && staged.frame) staged.frame.remove();
      staged = null;
      copySeq++;
    }
    /* this section in the staged page: by its key, else by its place among the sections of its kind */
    function stagedSection(d, target) {
      var key = target.getAttribute('data-rv-key'), type = target.getAttribute('data-rv-section') || '';
      var esc = window.CSS && CSS.escape ? CSS.escape : function (v) { return String(v).replace(/["\\]/g, '\\$&'); };
      var hit = key ? d.querySelector('[data-rv-section][data-rv-key="' + esc(key) + '"]') : null;
      if (hit) return hit;
      var mine = Array.prototype.filter.call(canvas.doc.querySelectorAll('[data-rv-section="' + esc(type) + '"]'), function (n) { return !n.classList.contains('is-hidden-sec'); });
      var theirs = d.querySelectorAll('[data-rv-section="' + esc(type) + '"]');
      return theirs[mine.indexOf(target)] || null;
    }
    function exportFrom(frame, target) {
      if (target.classList.contains('is-hidden-sec')) return { error: 'This section is hidden, so it is not on the site. Show it first to copy it.' };
      var d = frame.contentDocument, there = d && stagedSection(d, target);
      if (!there) return { error: 'This section is not on the page visitors see, so there is nothing to copy.' };
      try {
        return RevampDevExport.build({
          doc: d, win: frame.contentWindow, section: there,
          pageUrl: window.RevampCore && RevampCore.publicUrl ? RevampCore.publicUrl(currentEvent || eventId) : '',
          sectionName: target.getAttribute('data-sec-name') || target.getAttribute('data-rv-section') || 'Section',
          eventName: (currentEvent && currentEvent.name) || '', edges: copyEdges
        });
      } catch (err) {
        if (window.console) console.error('[RevampTemplateUI] developer zone copy:', err);
        return { error: 'The copy could not be made from this section (' + ((err && err.message) || 'unknown error') + ').' };
      }
    }
    /* the common CSS & JS, for every section on view */
    function exportCommon(frame) {
      var d = frame.contentDocument;
      var there = secs.filter(function (s) { return !s.classList.contains('is-hidden-sec'); }).map(function (s) { return d && stagedSection(d, s); }).filter(Boolean);
      try {
        var c = RevampDevExport.buildCommon({
          doc: d, win: frame.contentWindow, sections: there,
          pageUrl: window.RevampCore && RevampCore.publicUrl ? RevampCore.publicUrl(currentEvent || eventId) : '',
          eventName: (currentEvent && currentEvent.name) || '', edges: copyEdges
        });
        if (c.error) return c;
        // the boxes already hold their <style> / <script> tags
        return { isCommon: true, html: '', css: c.css, js: c.js, all: c.css + (c.js ? '\n' + c.js : ''), count: c.sections, text: c.text,
          plan: RevampDevExport.globalPlan ? RevampDevExport.globalPlan(c.css, c.js) : null };
      } catch (err) {
        if (window.console) console.error('[RevampTemplateUI] developer zone common copy:', err);
        return { error: 'The common CSS & JS could not be made (' + ((err && err.message) || 'unknown error') + ').' };
      }
    }
    /* The common part too big for ETB2B's global section (65,535 bytes for its CSS and JS together; the owner, 20 Nov
       2026: "the global css and JS that I have added are being cropped"): the part globalPlan names is kept with the
       event as a file (POST /api/event/embed-code) and its box holds a few lines that load it. Never rejects: what could
       not be kept is said (hostError), and the code is shown whole. */
    function kbOf(n) { return Math.round(n / 1024) + ' KB'; }
    function hostCommon(x) {
      var kinds = x.plan.host;
      if (!eventId || !window.RevampAuth || !RevampAuth.authedFetch) return Promise.resolve(Object.assign({}, x, { hostError: 'open the site from its event to copy it' }));
      return Promise.all(kinds.map(function (kind) {
        return RevampAuth.authedFetch('/api/event/embed-code', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: eventId, kind: kind, text: x.text[kind] })
        }).then(function (r) {
          return r.json().then(null, function () { return {}; }).then(function (j) {
            if (r.ok && j && j.url) return j.url;
            throw new Error(j && j.error ? String(j.error) : 'the server did not answer');
          });
        });
      })).then(function (urls) {
        var by = {};
        kinds.forEach(function (k, i) { by[k] = urls[i]; });
        var boxes = RevampDevExport.hostedBoxes(by, { css: x.css, js: x.js });
        return Object.assign({}, x, { css: boxes.css, js: boxes.js, all: boxes.css + (boxes.js ? '\n' + boxes.js : ''), hosted: kinds,
          after: RevampDevExport.globalPlan(boxes.css, boxes.js) });
      }).then(null, function (err) {
        return Object.assign({}, x, { hostError: (err && err.message) || 'unknown error' });
      });
    }
    function commonNote(x) {
      var p = x.plan, room = p ? kbOf(p.limit) : '64 KB';
      var paste = 'Paste this CSS and JS once on the page — into the CMS’s global section, which applies to every section. Every section copied from this site uses it (' + x.count + ' on this page). There is no HTML. After changing the Theme or the Section edges, paste it again, with every section.';
      if (!p) return paste;
      if (x.hosted) {
        var what = x.hosted.length > 1 ? 'the CSS and the script are' : (x.hosted[0] === 'js' ? 'the script is' : 'the CSS is');
        return 'This site’s common CSS & JS is ' + kbOf(p.bytes) + ', more than the ' + room + ' ETB2B’s global section holds, so ' + what +
          ' kept with the event as a file and the box below loads it: ' + kbOf(x.after.bytes) + ' to paste. ' + paste + ' Copy it again after changing the site: the new copy loads the new code.';
      }
      if (x.hostError) {
        return 'This site’s common CSS & JS is ' + kbOf(p.bytes) + ', more than the ' + room + ' ETB2B’s global section holds, and it could not be kept with the event just now (' +
          x.hostError + '). Pasted into ETB2B as it is, it is cut short and the sections do not work: switch to “Edit this section” and back to try again. For a website without that limit, this is the whole code.';
      }
      return paste + ' Size: ' + kbOf(p.bytes) + ' of the ' + room + ' ETB2B’s global section holds.';
    }
    function showCopy() {
      var box = $('rv-dev-copy-notes'), mine = ++copySeq;
      function buttons(on) {
        ['rv-dev-copy', 'rv-dev-copy-all', 'rv-dev-download'].forEach(function (b) { $(b).disabled = !on; });
        if (common) $('rv-dev-download').disabled = true;           // the test page is a section's
      }
      function draw() {
        if (exported.error) {
          ['html', 'css', 'js'].forEach(function (k) { setVal(k, ''); });
          box.textContent = exported.error;
          buttons(false);
        } else if (exported.isCommon) {
          setVal('html', '');
          setVal('css', exported.css);
          setVal('js', exported.js);
          box.textContent = commonNote(exported);
          buttons(true);
          if (tab === 'html') tab = 'css';
        } else {
          setVal('html', prettyHtml(exported.html));
          setVal('css', exported.css);
          setVal('js', exported.js);
          var lines = ['Paste the HTML (one <section>) into the section’s HTML box, the CSS into its CSS box' + (exported.js ? ' and the JS into its JS box.' : '; its JS box stays empty.') +
            ' The common CSS & JS (first in the Section list) goes once into the CMS’s global section. For a website that takes one HTML field: “Copy all as one block” holds everything.'];
          if (dirty()) lines.push('What you changed under “Edit this section” is not applied yet: this is the section as it is on the page.');
          box.textContent = lines.concat(exported.notes || []).join(' ');
          buttons(true);
        }
        show(tab);
      }
      if (exported) { draw(); return; }
      ['html', 'css', 'js'].forEach(function (k) { setVal(k, ''); });
      box.textContent = 'Making the copy from the page as visitors see it…';
      buttons(false);
      show(tab);
      var target = sec, wanted = common, theme = copyTheme;
      stagePage().then(function (frame) { return themeFrame(frame, theme); }).then(function (frame) {
        if (mine !== copySeq || mode !== 'copy' || sec !== target || common !== wanted || theme !== copyTheme || !document.contains(scrim)) return;
        exported = common ? exportCommon(frame) : exportFrom(frame, target);
        if (exported.isCommon && exported.plan && exported.plan.host.length) {
          box.textContent = 'This site’s common CSS & JS is ' + kbOf(exported.plan.bytes) + ', more than the ' + kbOf(exported.plan.limit) + ' ETB2B’s global section holds. Keeping it with the event…';
          return hostCommon(exported).then(function (done) {
            if (mine !== copySeq || mode !== 'copy' || common !== wanted || theme !== copyTheme || !document.contains(scrim)) return;
            exported = done;
            draw();                          // a hostError is tried again on the next visit (setMode clears exported)
          });
        }
        draw();
      }, function (err) {
        if (mine !== copySeq || mode !== 'copy' || !document.contains(scrim) || (err && err.message === 'cancelled')) return;
        exported = { error: 'The copy could not be made: ' + ((err && err.message) || 'the page could not be loaded') + '. Switch to “Edit this section” and back to try again.' };
        draw();
        exported = null;                      // the next visit tries again
      });
    }
    function setMode(next) {
      if (next === mode) return;
      if (next === 'copy') edits = { html: val('html'), css: val('css'), js: val('js') };
      mode = next;
      Array.prototype.forEach.call(scrim.querySelectorAll('[data-dev-mode]'), function (b) {
        var on = b.getAttribute('data-dev-mode') === mode;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var copying = mode === 'copy';
      Object.keys(boxes).forEach(function (k) { boxes[k].readOnly = copying; if (editors[k]) editors[k].setOption('readOnly', copying); });
      $('rv-dev-copy-notes').hidden = !copying;
      $('rv-dev-copy-opts').hidden = !copying;
      if (copying) copyOptions();
      $('rv-dev-apply').hidden = copying;
      ['rv-dev-copy', 'rv-dev-copy-all', 'rv-dev-download'].forEach(function (b) { $(b).hidden = !copying; });
      problem.hidden = true;
      if (copying) {
        var o = document.createElement('option');
        o.value = 'common';
        o.textContent = 'Common CSS & JS — once per site';
        pick.insertBefore(o, pick.firstChild);
        exported = null; showCopy(); return;
      }
      var entry = pick.querySelector('option[value="common"]');
      if (entry) entry.remove();
      common = false;
      pick.value = String(secs.indexOf(sec));
      dropStaged();
      var back = edits || loaded;
      edits = null;
      setVal('html', back.html);
      setVal('css', back.css);
      setVal('js', back.js);
      show(tab);
    }
    function copyText(text, said) {
      function fallback() {
        var t = document.createElement('textarea');
        t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        scrim.appendChild(t); t.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        t.remove();
        if (ok) showToast(said);
        else { problem.textContent = 'This browser did not let the page copy. Select the code (Ctrl/⌘ + A in the box) and copy it yourself.'; problem.hidden = false; }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { showToast(said); }, fallback);
      else fallback();
    }
    function close() { dropStaged(); scrim.remove(); document.removeEventListener('keydown', onKey, true); }
    /* Code changed here and not applied is asked about in the editor's own dialog, over this one, with "Keep editing"
       focused and the way that throws it away in red — not the browser's grey box (UX-079). One question at a time:
       the Escape that closes the question is not also taken for another "Close". */
    var asking = false;
    function askUnapplied(title, text, goLabel) {
      if (asking) return Promise.resolve(false);
      asking = true;
      return ask({ title: title, text: text, actions: [
        { key: 'stay', label: 'Keep editing', kind: 'secondary', autofocus: true },
        { key: 'go', label: goLabel, kind: 'danger' }
      ] }).then(function (key) { asking = false; return key === 'go'; });
    }
    function askClose() {
      if (asking) return;
      if (!dirty()) { close(); return; }
      askUnapplied('Close without applying your changes?', 'What you changed in the code here is not on the page yet. Closing now throws it away.', 'Close without applying')
        .then(function (go) { if (go) close(); });
    }
    function onKey(e) {
      // Escape first closes the editor's own find box
      if (e.key === 'Escape') { if (scrim.querySelector('.CodeMirror-dialog')) return; e.stopPropagation(); askClose(); }
      // Tab types two spaces in a code box instead of leaving it
      if (e.key === 'Tab' && !e.shiftKey && e.target && e.target.tagName === 'TEXTAREA' && scrim.contains(e.target)) {
        e.preventDefault();
        var t = e.target, at = t.selectionStart;
        t.value = t.value.slice(0, at) + '  ' + t.value.slice(t.selectionEnd);
        t.selectionStart = t.selectionEnd = at + 2;
      }
    }
    document.addEventListener('keydown', onKey, true);
    secs.forEach(function (s, i) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = (s.getAttribute('data-sec-name') || s.getAttribute('data-rv-section')) + (s.classList.contains('is-hidden-sec') ? ' (hidden)' : '');
      pick.appendChild(o);
    });
    pick.value = String(secs.indexOf(sec));
    pick.addEventListener('change', function () {
      if (pick.value === 'common') { common = true; exported = null; showCopy(); return; }
      if (common) { common = false; exported = null; }
      var to = +pick.value;
      if (!dirty()) { load(secs[to]); return; }
      // the picker shows the section being edited until the answer is in
      pick.value = String(secs.indexOf(sec));
      askUnapplied('Switch section without applying your changes?', 'What you changed in this section’s code is not on the page yet. Switching now throws it away.', 'Switch without applying')
        .then(function (go) { if (go && document.contains(scrim)) { pick.value = String(to); load(secs[to]); } });
    });
    Array.prototype.forEach.call(scrim.querySelectorAll('[data-dev-tab]'), function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-dev-tab')); }); });
    $('rv-dev-close').addEventListener('click', askClose);
    $('rv-dev-cancel').addEventListener('click', askClose);
    Array.prototype.forEach.call(scrim.querySelectorAll('[data-dev-mode]'), function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-dev-mode')); }); });
    Array.prototype.forEach.call(scrim.querySelectorAll('[data-copy-edges]'), function (b) {
      b.addEventListener('click', function () { var v = b.getAttribute('data-copy-edges'); if (v === copyEdges) return; copyEdges = v; markOptions(); exported = null; showCopy(); });
    });
    $('rv-dev-copy').addEventListener('click', function () {
      if (!exported || exported.error) return;
      copyText(val(tab), (common ? 'Common ' : '') + tab.toUpperCase() + ' copied');
    });
    $('rv-dev-copy-all').addEventListener('click', function () {
      if (!exported || exported.error) return;
      copyText(exported.all, common ? 'Common CSS and JS copied as one block' : 'HTML, CSS and JS copied as one block');
    });
    $('rv-dev-download').addEventListener('click', function () {
      if (!exported || exported.error || exported.isCommon) return;
      var name = String(((currentEvent && (currentEvent.slug || currentEvent.id)) || eventId || 'event') + '-' + exported.id).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') + '.html';
      var url = URL.createObjectURL(new Blob([exported.page], { type: 'text/html;charset=utf-8' }));
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      showToast('Test page saved as ' + name + ': open it in a browser to see the section working on its own');
    });
    $('rv-dev-apply').addEventListener('click', function () {
      if (mode !== 'edit') return;
      problem.hidden = true;
      function fail(text, where) { problem.textContent = text; problem.hidden = false; if (where) show(where); }
      // ETB2B AI began applying a change while this was open: the code waits here, to be applied as a step of its own
      if (aiWorking) return fail(workSafety.busyLine('working') + '. Apply again when it is done.');
      if (!isLive(sec)) return fail('This section is no longer on the page. Pick another one.');
      var t = document.createElement('template');
      t.innerHTML = val('html').trim();
      var roots = t.content.children;
      if (roots.length !== 1) return fail(roots.length ? 'The HTML must be ONE element: everything of the section inside a single root tag (now ' + roots.length + ').' : 'The HTML is empty. A section needs one root element.', 'html');
      if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(roots[0].tagName)) return fail('The root of a section must be an ordinary element such as <section> or <div>.', 'html');
      var root = roots[0], css = val('css').trim(), js = val('js').trim();
      if (js) { try { new Function('section', js); } catch (err) { return fail('The JS has a syntax error: ' + err.message, 'js'); } }
      Array.prototype.forEach.call(root.querySelectorAll('style[data-rv-custom-css], script[data-rv-js]'), function (n) { n.remove(); });
      if (!src.cssIsOwn && css) {
        var st = document.createElement('style');
        st.setAttribute('data-rv-custom-css', '');
        st.textContent = css;
        root.appendChild(st);
      }
      if (js) {
        var holder = document.createElement('script');
        holder.setAttribute('type', 'text/plain');
        holder.setAttribute('data-rv-js', '');
        holder.textContent = js;
        root.appendChild(holder);
      }
      deselect();
      flush();                          // what was pending stays its own undo step
      var name = sec.getAttribute('data-sec-name') || 'section';
      var fresh = canvas.replaceSection(sec, root.outerHTML, src.cssIsOwn ? css : null);
      if (!fresh) return fail('The HTML could not be put on the page. Check that it is one well-formed element.', 'html');
      commitNow();
      secs[secs.indexOf(sec)] = fresh;
      close();
      selectSectionOnly(fresh);
      canvas.scrollToSection(fresh);
      offerUndo('“' + name + '” updated from the developer zone.');
      if (fresh.querySelector('[data-rv-repeat-template]')) drawRecords(false);     // the event's records, drawn again
    });
    load(sec);
  }

  /* ---------- this event's pictures, and a picture moved in its frame (editor-picture-tools.js) ---------- */
  function pictureTools() { return window.RevampPictureTools || null; }
  /* asked for as soon as a picture is selected, so the dialog opens with them already there */
  function eventPicturesSoon() {
    if (pictureTools() && eventId && window.RevampAuth && RevampAuth.authedFetch) pictureTools().load(eventId, RevampAuth.authedFetch);
  }
  /* the description of one of the event's pictures goes with it where the picture on the page has none */
  function altFromPicked(img, picked) {
    if (!img || img.tagName !== 'IMG' || !picked || !picked.alt || (img.getAttribute('alt') || '').trim()) return;
    img.setAttribute('alt', String(picked.alt).slice(0, 300));
  }
  /* A picture its frame crops (object-fit: cover) can be moved inside the frame. Not the event's records (speaker
     photos, sponsor logos: Content's), not a logo, not with several things selected. */
  var NOT_MOVED = '[data-rv-logo-unit], [data-rv-logo], [data-rv-et-logo], [data-rv-etnav], [data-rv-et-footer]';
  function canMoveInFrame(img) {
    if (!pictureTools() || !canvas || !img || img.tagName !== 'IMG' || !img.isConnected || groupSel.length) return false;
    if (recordOf(img) || img.closest(NOT_MOVED) || document.body.classList.contains('ed-mode-ai')) return false;
    return pictureTools().canMove(img, canvas.win);
  }
  /* The tool itself: drag, arrow keys, Enter or a click outside to end, Escape to put it back — ONE undo step. */
  function movePictureInFrame(img) {
    if (!canMoveInFrame(img)) return false;
    if (aiWorking) { busyToast(); return false; }
    if (editingEl) exitEdit(editingEl);
    flush();                          // what was pending stays its own undo step
    return pictureTools().startMove({
      img: img, canvas: canvas,
      busy: function () { return aiWorking; },
      onBusy: busyToast,
      onDone: function (changed) {
        if (changed) { clearAiGenerated(img); commitNow(); }
        positionToolbars();
      }
    });
  }

  /* ---------- choosing a picture ----------
     For a picture on the page and for a section's background: a file from the computer (stored with the event,
     RevampCore.uploadImage) or the web address of a picture that is already online. The picture is only set
     once it is known to load. apply(url) does the setting; said: what is said once it has (else "Picture updated";
     false: nothing, apply() says it). */
  function openPictureDialog(title, current, apply, said) {
    var canUpload = !!(eventId && window.RevampCore && RevampCore.uploadImage);
    var handle = host.openDialog({
      title: title,
      bodyHtml:
        /* this event's pictures first, when it has any (filled below; hidden until then) */
        (pictureTools() && eventId ? pictureTools().stripHtml() : '') +
        (canUpload
          ? '<button type="button" class="btn btn-secondary" id="rv-pic-upload">Upload from your computer</button>' +
            '<input type="file" id="rv-pic-file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden>' +
            '<p style="margin:10px 0 6px;font-size:12px;opacity:.7;">PNG, JPG, WebP, GIF or SVG, up to 8 MB — or paste the web address of a picture</p>'
          : '<p style="margin:0 0 6px;font-size:12px;opacity:.7;">Paste the web address of a picture</p>') +
        '<input type="text" id="rv-pic-url" placeholder="https://example.org/picture.jpg" autocomplete="off" spellcheck="false" style="width:100%;">' +
        '<p id="rv-pic-error" role="alert" style="margin:8px 0 0;font-size:12px;color:var(--crit,#c0392b);" hidden></p>',
      actions: [
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Use this picture', kind: 'primary', onClick: function () { useAddress(); return false; } }
      ]
    });
    var urlBox = document.getElementById('rv-pic-url'), problem = document.getElementById('rv-pic-error');
    var fileBox = document.getElementById('rv-pic-file'), uploadBtn = document.getElementById('rv-pic-upload');
    if (!urlBox) return;
    urlBox.value = /^https?:/i.test(current || '') ? current : '';
    var busy = false;
    /* "Use this picture" while a picture is on its way up or an address is being checked: the button did nothing
       and looked ready (user test, 5 Dec 2026). It is greyed and says why; Cancel stays. */
    var useBtn = handle && handle.el && handle.el.querySelector ? handle.el.querySelector('.btn-primary') : null;
    function setBusy(on, why) {
      busy = !!on;
      if (!useBtn) return;
      useBtn.disabled = busy;
      if (busy && why) useBtn.title = why; else useBtn.removeAttribute('title');
    }
    function fail(text) { problem.textContent = text; problem.hidden = false; }
    /* picked: the event's picture that was chosen ({ url, name, alt }), when it was one of them */
    function done(url, picked) {
      /* ETB2B AI began applying a change while this was open: the picture waits here (an upload is kept as its
         address), so it goes on the page as a step of its own once the change is done (UX-090) */
      if (aiWorking) {
        urlBox.value = url;
        if (uploadBtn) { uploadBtn.disabled = false; uploadBtn.textContent = 'Upload from your computer'; }
        fail(workSafety.busyLine('working') + '. Press “Use this picture” again when it is done.');
        return;
      }
      if (handle && handle.close) handle.close();
      /* apply() answers false when the picture could not go where it was meant to (and has said why); said false:
         apply() says it itself (the Theme panel's background picture, with Undo) */
      if (apply(url, picked || null) !== false && said !== false) host.showToast(said || 'Picture updated');
    }
    /* This event's pictures (editor-picture-tools.js): one click on a picture uses it — it is the event's own and has
       just been shown, so there is nothing to check or confirm. Upload and the web address stay as they are, below. */
    var mine = document.getElementById('rv-pic-mine');
    if (mine) {
      pictureTools().load(eventId, window.RevampAuth && RevampAuth.authedFetch).then(function (list) {
        if (!document.contains(mine) || !list.length) return;
        var shown = pictureTools().fill(mine, list.filter(function (p) { return p.url !== current; }), function (p) {
          if (busy) return;
          problem.hidden = true;
          done(p.url, p);
        });
        if (shown && handle && handle.el) handle.el.classList.add('rv-pic-dialog');
      });
    }
    function useAddress() {
      if (busy) return;
      problem.hidden = true;
      setBusy(true, 'Checking the picture…');
      checkImageUrl(urlBox.value).then(function (res) {
        setBusy(false);
        if (!document.contains(urlBox)) return;                 // closed meanwhile
        if (res.error) { fail(res.error); urlBox.focus(); return; }
        done(res.url);
      });
    }
    urlBox.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); useAddress(); } });
    urlBox.addEventListener('input', function () { problem.hidden = true; });
    if (uploadBtn) {
      uploadBtn.addEventListener('click', function () { if (!busy) fileBox.click(); });
      fileBox.addEventListener('change', function () {
        var file = fileBox.files && fileBox.files[0];
        fileBox.value = '';
        if (!file || busy) return;
        problem.hidden = true;
        setBusy(true, 'The picture is being uploaded: it is used as soon as it is there.'); uploadBtn.disabled = true; uploadBtn.textContent = 'Uploading…';
        RevampCore.uploadImage(eventId, 'media', file).then(function (up) {
          setBusy(false);
          if (pictureTools()) pictureTools().forget(eventId);     // it is one of the event's pictures from now on
          if (!document.contains(urlBox)) return;
          done(up.url);
        }, function (err) {
          setBusy(false);
          if (!document.contains(urlBox)) return;
          uploadBtn.disabled = false; uploadBtn.textContent = 'Upload from your computer';
          fail((err && err.message) || 'The picture could not be uploaded. Please try again.');
        });
      });
    }
  }

  /* ---------- the banner's own picture for phones (editor-phone-banner.js) ----------
     The page's banner — its hero, its banner, or the section of its h1 — with a picture behind it gets "Phone banner"
     beside "Background picture" (the owner, 13 Nov 2026: "A mobile version of hero background banner should be there,
     currently it is blank"). Only on an event's site: a phone banner is made or uploaded for the event. */
  function phoneBannerFor(sec) {
    var PB = window.RevampPhoneBanner;
    return !!(PB && eventId && sec && PB.isBanner(sec) && PB.hostFor(sec, canvas));
  }
  function openPhoneBanner(sec, more) {
    if (!isLive(sec)) return;
    window.RevampPhoneBanner.open({
      fresh: !!(more && more.fresh),
      sec: sec, canvas: canvas, eventId: eventId, openDialog: host.openDialog, showToast: showToast, offerUndo: offerUndo,
      before: flush, commit: commitNow,
      busy: function () { return aiWorking; }, busyLine: workSafety.busyLine('working').replace(/ — one moment$/, ''),
      uploadImage: window.RevampCore && RevampCore.uploadImage, authedFetch: window.RevampAuth && RevampAuth.authedFetch,
      videoOn: heroVideoOn()
    });
  }

  /* ---------- a real template's banner picture (ED-058) ----------
     The four real templates lay their banner's picture as an <img> under its words (img.banner-bg-image, marked
     data-rv-media="bg-image"), with a layer over it that takes every click — so it is not picked like other pictures,
     and it is not a CSS background either. canvas.backgroundImg finds it, and the banner's menu offers it as
     "Background picture", the same dialog AI-designed sites have: a file from the computer or a picture's address,
     one step that Undo takes back. Only its src changes (canvas.setPicture: srcset and sizes, made for the old
     picture, go); its class, fetchpriority="high" and loading="eager" stay, so it still loads first, and publishing
     still gives it its WebP copy and its preload (functions/lib/pictures.js). With a banner video it is the video's
     still, as before — unless the video has a still of its own, which takes its place as the page is served. */
  function bannerImg(sec) { return canvas && canvas.backgroundImg ? canvas.backgroundImg(sec) : null; }
  /* A generated banner with no picture (the plan's was refused, or none was made): it still has its veil, so a picture
     can go behind it the way ETB2B AI puts one there (RevampAiPicture's "veil" spot: the picture on .hero-root, the veil
     laid over it so the words stay readable). The owner, 18 Nov 2026: MarTech+ and DigiPlus opened with an empty
     banner, and the banner had no Background picture to add one. -> the spot, or null */
  function emptyBannerSpot(sec) {
    if (!sec || canvas.backgroundHost(sec) || bannerImg(sec)) return null;
    var P = aiPictures();
    if (!P) return null;
    var tg = null;
    try { tg = P.target(sec, { placement: 'hero' }, null, aiPictureHelpers()); } catch (e) { tg = null; }
    return tg && tg.how === 'veil' ? tg : null;
  }
  function addBannerPicture(sec) {
    openPictureDialog('Background picture', '', function (url) {
      var spot = isLive(sec) ? emptyBannerSpot(sec) : null, P = aiPictures(), put = false;
      if (spot && P) { try { put = P.place(spot, url, '', aiPictureHelpers()) === true; } catch (e) { put = false; } }
      if (!put) { showToast('The picture could not be put behind the banner. Upload it from your computer, so it is stored with the event.'); return; }
      commitNow();
      heroPictureNotice();
      if (window.RevampPhoneBanner && phoneBannerFor(sec)) setTimeout(function () { if (isLive(sec) && !aiWorking) openPhoneBanner(sec, { fresh: true }); }, 350);
    }, 'Picture put behind the banner. Save to keep it.');
  }
  /* The banner has no picture: said once the site is open, with the way to add one (the owner, 18 Nov 2026: "both hero
     background banner was blank" — the generator had left them so, and nothing said why). Also when the plain banner
     stood in for the planned one. */
  function heroPictureNotice() {
    var d = currentEvent && currentEvent.designPlan && currentEvent.designPlan.design;
    var hero = canvas && canvas.doc ? canvas.doc.querySelector('[data-rv-section="hero"]') : null;
    var empty = !!hero && !!emptyBannerSpot(hero);
    if (!d || !hero || (!empty && !d.heroImagePlain)) { if (host && host.clearNotice) host.clearNotice('hero-picture'); return; }
    /* the plain banner is said once (per browser); an empty banner every time, until it has a picture */
    var seenKey = 'rv.heroPlainSaid.' + eventId;
    if (!empty) {
      try { if (localStorage.getItem(seenKey)) return; localStorage.setItem(seenKey, '1'); } catch (e) { /* said again next time */ }
    }
    var why = empty ? String(d.heroImageError || '').trim() : '';
    showNotice('hero-picture', {
      kind: 'info', dismissible: true,
      text: empty
        ? 'The banner has no picture. ' + (why ? why + ' ' : '') + 'Add one: select the banner, then Background picture.'
        : 'The banner shows a plain picture: the one planned had words in it, so a simpler one was made. Replace it any time: select the banner, then Background picture.',
      actions: [{ label: empty ? 'Add a picture' : 'Replace it', onClick: function () {
        if (!isLive(hero)) return;
        selectSectionOnly(hero); canvas.scrollToSection(hero);
        if (emptyBannerSpot(hero)) addBannerPicture(hero);
      } }]
    });
  }
  function replaceBannerPicture(img) {
    if (!img || !img.isConnected) return;
    openPictureDialog('Background picture', canvas.pictureOf(img), function (url) {
      if (!img.isConnected) return false;
      canvas.setPicture(img, url);
      /* the "Template photo/video — replace manually" note: replaced, so the note about it goes */
      img.removeAttribute('data-ai-media-skipped');
      var sec = img.closest('[data-rv-section]');
      if (sec && !sec.querySelector('[data-ai-media-skipped]')) {
        Array.prototype.forEach.call(sec.querySelectorAll(':scope > .ai-media-skip-badge'), function (b) { b.remove(); });
      }
      clearAiGenerated(img);
      commitNow();
      repositionToolbars();
      offerUndo('Banner picture replaced.');
    }, false);
  }

  /* A picture on the page replaced: from its toolbar (Replace image) and from the logo's notice (Replace logo). */
  function replacePicture(picEl, title) {
    if (!picEl || !picEl.isConnected) return;
    openPictureDialog(title, canvas.pictureOf(picEl), function (url, picked) {
      if (!picEl.isConnected) return;
      /* a logo unit whose own picture the owner has replaced no longer needs the note about the one it replaced —
         not so the ET logo beside an event name set in type (rv-lu-et), which the note is not about — and the
         new picture gets its copy for a dark background (darkCopyFor) */
      var unit = picEl.closest ? picEl.closest('[data-rv-logo-unit]') : null;
      var ownPicture = !!unit && picEl.classList.contains('rv-lu-img');
      if (ownPicture) unit.removeAttribute('data-rv-logo-note');
      canvas.setPicture(picEl, url); altFromPicked(picEl, picked); clearAiGenerated(picEl); commitNow(); repositionToolbars();
      /* the new picture may be one its frame crops where the old one was not: its toolbar follows once it has loaded */
      picEl.addEventListener('load', function () { if (selectedEl === picEl && !groupSel.length && !(pictureTools() && pictureTools().moving())) { buildToolbar(picEl); repositionToolbars(); } }, { once: true });
      if (ownPicture) { logoUnitNotice(); darkCopyFor(unit); }
    });
  }

  /* A picture's description (its alt text), asked in the editor's own dialog with what it is for, in place of the
     browser's bare "Alt text" box (UX-079). Saved as one undo step; empty marks the picture as decoration. */
  function askAltText(el) {
    if (!el || !el.isConnected || !host || !host.openDialog) return;
    var isImg = el.tagName === 'IMG', was = (isImg ? el.getAttribute('alt') : el.getAttribute('data-alt')) || '';
    var handle = host.openDialog({
      title: 'Describe this picture',
      bodyHtml:
        '<label for="rv-alt-text" style="display:block;margin:0 0 6px;font-size:12px;font-weight:700;">What it shows</label>' +
        '<textarea id="rv-alt-text" rows="3" maxlength="300" style="width:100%;resize:vertical;" placeholder="e.g. The main hall set up for the opening keynote"></textarea>' +
        '<p style="margin:8px 0 0;font-size:12px;opacity:.75;">Read out to people who cannot see the picture, and used by search engines. Leave it empty for a picture that is only decoration.</p>',
      actions: [
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Save', kind: 'primary', onClick: function () { return save(); } }
      ]
    });
    var box = document.getElementById('rv-alt-text');
    if (!box) return;
    box.value = was;
    box.focus();
    box.select();
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey) return;
      e.preventDefault();
      if (save() !== false && handle && handle.close) handle.close();
    });
    // false keeps the dialog open: ETB2B AI is changing the page, and the description waits here until it is done
    function save() {
      var alt = box.value.replace(/\s+/g, ' ').trim();
      if (!el.isConnected || alt === was.replace(/\s+/g, ' ').trim()) return true;
      if (aiWorking) { busyToast(); return false; }
      el.setAttribute(isImg ? 'alt' : 'data-alt', alt);
      clearAiGenerated(el);
      commitNow();
      showToast(alt ? 'Description saved.' : 'Saved as a picture that is only decoration.');
      return true;
    }
  }

  var KIND_NAMES = { text: 'Text', button: 'Button', image: 'Picture', block: 'Block', form: 'Form' };

  /* ---------- an embedded form on the page (div.rv-block-form[data-rv-form-embed]) ----------
     Its toolbar: another form in its place, the form itself in the Forms panel, its heading shown or left out,
     and a move up or down among what stands beside it. Each is one undo step. */
  function formBlockSiblings(el) {
    return el.parentNode ? Array.prototype.filter.call(el.parentNode.children, function (c) {
      return c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT' && !c.hasAttribute('data-rv-editor') && !/^ai-.*-badge$/.test(c.className || '');
    }) : [];
  }
  function onFormBlockAction(what, el) {
    var api = formsApi();
    if (what === 'edit') { if (api) api.openPanel(el.getAttribute('data-rv-form-embed')); return; }
    if (what === 'change') {
      if (!api) return;
      api.pickForm({ title: 'Show another form here', current: el.getAttribute('data-rv-form-embed'), okLabel: 'Show this form' }).then(function (id) {
        if (!id || !el.isConnected || id === el.getAttribute('data-rv-form-embed')) return;
        el.setAttribute('data-rv-form-embed', id);
        clearAiGenerated(el);
        commitNow();
        drawFormPreviews(false);
        if (selectedEl === el) { buildToolbar(el); positionToolbars(); }
        showToast('This block now shows the form “' + (formName(id) || id) + '”.');
      });
      return;
    }
    if (what === 'title') {
      if (el.getAttribute('data-rv-form-title') === 'hide') el.removeAttribute('data-rv-form-title');
      else el.setAttribute('data-rv-form-title', 'hide');
      clearAiGenerated(el);
      commitNow();
      if (formsApi()) formsApi().drawPreviews(canvas.doc, { only: el.getAttribute('data-rv-form-embed') });
      buildToolbar(el); positionToolbars();
      return;
    }
    var around = formBlockSiblings(el), at = around.indexOf(el), other = around[at + (what === 'earlier' ? -1 : 1)];
    if (at === -1 || !other) return;
    if (what === 'earlier') other.parentNode.insertBefore(el, other); else other.after(el);
    clearAiGenerated(el);
    commitNow();
    buildToolbar(el);
    el.scrollIntoView({ block: 'nearest' });
    positionToolbars();
  }

  /* Every place the page uses a form that is being deleted (forms-builder.js asks first): its buttons open the
     default form instead, and its embedded copies are removed. One undo step. -> { buttons, embeds } */
  function unlinkForm(formId) {
    if (!canvas || remounting || !formId) return { buttons: 0, embeds: 0 };
    var api = formsApi(), u = api ? api.uses(formId) : { buttons: [], embeds: [] };
    var buttons = u.buttons.filter(function (a) { return a.getAttribute('data-rv-form') === formId; });
    if (!buttons.length && !u.embeds.length) return { buttons: 0, embeds: 0 };
    if (u.embeds.some(function (e) { return e === selectedEl || e.contains(selectedEl); })) deselect();
    buttons.forEach(function (a) {
      a.removeAttribute('data-rv-form');
      a.setAttribute('data-register-cta', '');
      a.setAttribute('href', '#register');
    });
    u.embeds.forEach(function (e) { e.remove(); });
    commitNow();
    return { buttons: buttons.length, embeds: u.embeds.length };
  }

  /* An embedded-form section (the forms spec, §1.5): a heading, a line and the form, after afterEl. */
  function placeFormSection(formId, afterEl) {
    var api = formsApi();
    if (!api || !canvas || remounting) return null;
    var form = api.get(formId);
    if (!form) { showToast('That form no longer exists. Choose another.', { kind: 'error' }); return null; }
    var heading = form.title || form.name;
    // plain: a form named "Join as partner" is a form, not the section that lists the partners
    var sec = insertSection({ name: heading, html: api.sectionHtml(form, heading, form.intro || 'Fill in your details below.'), plain: true }, afterEl);
    if (sec) drawFormPreviews(false);
    return sec;
  }

  /* an element the Forms panel points at ("Show on page"): selected and brought into view */
  function revealElement(el) {
    if (!canvas || remounting || !el || !el.isConnected || el.ownerDocument !== canvas.doc) return;
    var editable = el.closest('[data-editable]') || el;
    if (editable.closest('.is-hidden-sec')) { showToast('It is in a hidden section. Show that section first to see it.'); }
    if (editable.hasAttribute('data-editable')) selectElement(editable);
    else { var sec = editable.closest('[data-rv-section]'); if (sec) selectSectionOnly(sec); }
    editable.scrollIntoView({ block: 'center' });
    repositionToolbars();
  }

  /* An element that is the label of a repeated item (a card's title, a tile's picture — template.json →
     sections[].repeat) stands for the whole item: deleting only the label would leave an empty card behind. */
  function repeatItemLabelled(el) {
    var item = repeatItemOf(el);
    if (!item) return null;
    if (item === el) return item;
    var cfg = repeatConfigFor(el.closest('[data-rv-section]'));
    // ":self": the item is its own label (a button), already answered above
    if (cfg && cfg.label) return cfg.label !== ':self' && item.querySelector(cfg.label) === el ? item : null;
    /* An item found by how it is built (an AI-designed or imported site: looseItemOf), which has no configuration.
       Delete threw here for every one of them, so the trash button did nothing (the owner, 18 Nov 2026, on Brand
       World Summit South 2026: "If I want to remove any element from a section is not possible"). Deleting what
       holds an item's words takes the whole item when nothing of it would be left but its numbering or an icon:
       "Digital teams" goes with its "07" and its rule, not leaving them behind. */
    return onlyContentOf(item, el) ? item : null;
  }
  /* is el all there is to read or see in item, its numbering ("07", "3.", "iv") and its icons aside? */
  var NUMBERING = /^[\s\d.()#ivxlIVXL-]{1,4}$/;
  function onlyContentOf(item, el) {
    return !Array.prototype.some.call(item.querySelectorAll('[data-editable]'), function (e) {
      if (e === el || el.contains(e) || e.contains(el)) return false;
      if (e.getAttribute('data-editable') === 'image') return !/^svg$/i.test(e.tagName);
      var t = (e.textContent || '').trim();
      return !!t && !NUMBERING.test(t);
    });
  }

  /* ---------- any element: selected, deleted, and the layout closing up behind it ----------
     The owner, 18 Nov 2026 (DigiPlus Fest 2027's Overview): "delete option should be available to all elements. If I
     have deleted all the left side of elements, then the right side content should be automatically switched to
     full width." A click on what is not a text, picture, button or form selects the smallest box around it that shows
     something (a pattern, a bar, a fill, a frame) or is a column of the layout; "Box around it" steps up from any
     selection; after a delete, a box left with nothing in it goes too, and the last column of a two-column layout
     takes the whole width. ETB2B's top bar, footer and logo, the banner's own frame and the event's records stay as
     they are. */
  var PLAIN_KEEP = '[data-rv-etnav], [data-rv-logo-unit], [data-rv-logo], [data-rv-repeat-template], [data-rv-bound], [data-rv-auto], [data-rv-editor], .hero-veil';
  function pinnedSection(sec) {
    var key = sec.getAttribute('data-rv-section') || '';
    return key === 'nav' || key === 'footer' || sec.hasAttribute('data-rv-etnav') || !!sec.querySelector(':scope > [data-rv-etnav]');
  }
  function showsSelf(el) {
    if (/^(IMG|SVG|VIDEO|CANVAS|HR|PICTURE|IFRAME)$/i.test(el.tagName)) return true;
    var cs = canvas.win.getComputedStyle(el);
    if (/url\(|gradient\(/.test(cs.backgroundImage)) return true;
    if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') return true;
    return ['Top', 'Right', 'Bottom', 'Left'].some(function (side) { return parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none'; }) || cs.boxShadow !== 'none';
  }
  function isColumn(el) {
    var parent = el.parentElement;
    if (!parent || !el.getBoundingClientRect) return false;
    var pcs = canvas.win.getComputedStyle(parent), cs = canvas.win.getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed' || /^inline/.test(cs.display)) return false;
    var row = /grid/.test(pcs.display) || (/flex/.test(pcs.display) && !/column/.test(pcs.flexDirection));
    if (!row || visibleKids(parent).length < 2) return false;
    var w = el.getBoundingClientRect().width, pw = parent.getBoundingClientRect().width;
    return pw > 0 && w >= pw * 0.2 && w < pw * 0.95;
  }
  function visibleKids(box) {
    return Array.prototype.filter.call(box.children, function (c) {
      if (c.hasAttribute('data-rv-editor') || /^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName)) return false;
      var cs = canvas.win.getComputedStyle(c);
      return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed';
    });
  }
  /* ---------- alignment of anything ----------
     The owner, 18 Nov 2026 (the banner of "Your AI is Scaling. Is Your Security?"): "if i want to align this logo unit
     or the entire center elements to left right, currently I can't". Left, centre and right are on every selection: a
     text lines up its words and, when it is narrower than the box it sits in, itself; a picture (the logo unit), a
     button or an icon moves itself; a plain box ("Box around it": a column, a card, the banner's content) moves itself
     and lines up everything it holds — rows of facts and buttons, headings held in the middle by their margins. */
  var ALIGN_FLEX = { left: 'flex-start', center: 'center', right: 'flex-end' };
  var ALIGN_GRID = { left: 'start', center: 'center', right: 'end' };
  var ALIGN_ICON = { left: 'alignLeft', center: 'alignCenter', right: 'alignRight' };
  function alignButtons(what, all) {
    return ['left', 'center', 'right'].map(function (side) {
      var t = 'Align ' + (all ? 'all ' : 'this ') + what + ' ' + (side === 'center' ? 'in the centre' : 'to the ' + side);
      return '<button class="icon-only" data-action="align-' + side + '" title="' + t + '" aria-label="' + t + '">' + TB_ICON[ALIGN_ICON[side]] + '</button>';
    }).join('');
  }
  /* what moves when a picture moves: the outermost box of its own size around it (the logo unit's frame) */
  /* The room a thing has to move across in the box around it: the box's inner width less the line the thing sits on
     (it and whatever sits beside it). A row only as wide as what it holds (a date beside its icon, two buttons) has none. */
  function roomIn(p, t) {
    var cs = canvas.win.getComputedStyle(p), b = p.getBoundingClientRect(), a = t.getBoundingClientRect();
    var inner = b.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0);
    var l = a.left, r = a.right;
    visibleKids(p).forEach(function (k) {
      var kr = k.getBoundingClientRect();
      if (kr.bottom > a.top + 1 && kr.top < a.bottom - 1) { l = Math.min(l, kr.left); r = Math.max(r, kr.right); }
    });
    return inner - (r - l);
  }
  /* What moves when a thing moves: it, or the row or frame around it when that has no room for it to move in (the
     banner's date beside its icon in a row of date and venue: the row of both moves). Only rows and frames of the
     thing's own size are climbed, never a card or a column, so a picture in a card never moves the page's container. */
  function alignTarget(el) {
    var t = el, sec = el.closest('[data-rv-section]');
    while (t.parentElement && t.parentElement !== sec && !t.parentElement.classList.contains('hero-root')) {
      var p = t.parentElement, pcs = canvas.win.getComputedStyle(p);
      var row = /flex/.test(pcs.display) && !/column/.test(pcs.flexDirection);
      var frameOnly = Math.abs(t.getBoundingClientRect().width - p.getBoundingClientRect().width) <= 6 && visibleKids(p).length === 1;
      if (!(row || frameOnly) || roomIn(p, t) > 6) break;
      t = p;
    }
    return t;
  }
  /* a button beside other buttons (the banner's two calls to action) moves with its row: the row is only as wide as
     they are, so one button alone has nowhere to go */
  function buttonRowOf(el) {
    var p = el.parentElement;
    if (!p || el.getAttribute('data-editable') !== 'button') return null;
    var cs = canvas.win.getComputedStyle(p);
    if (!/flex/.test(cs.display) || /column/.test(cs.flexDirection)) return null;
    var kids = visibleKids(p);
    return kids.length > 1 && kids.every(function (k) {
      return k.getAttribute('data-editable') === 'button' || (!!k.querySelector('[data-editable="button"]') && !k.querySelector('[data-editable="text"], [data-editable="image"]'));
    }) ? p : null;
  }
  /* a box, in the box around it: by the layout that holds it (a column of flex, a grid, a row, plain flow) */
  function placeIn(el, side) {
    var p = el.parentElement;
    if (!p) return;
    var pcs = canvas.win.getComputedStyle(p), cs = canvas.win.getComputedStyle(el);
    var flex = /flex/.test(pcs.display), grid = /grid/.test(pcs.display), column = flex && /column/.test(pcs.flexDirection);
    if (column) { el.style.alignSelf = ALIGN_FLEX[side]; return; }
    if (grid) { el.style.justifySelf = ALIGN_GRID[side]; return; }
    /* one of several in a row: the row lines up (an auto margin on one would push its neighbours apart) */
    if (flex && visibleKids(p).length > 1) {
      p.style.justifyContent = ALIGN_FLEX[side];
      if (el.style.marginLeft === 'auto') el.style.marginLeft = '';
      if (el.style.marginRight === 'auto') el.style.marginRight = '';
      return;
    }
    if (!flex && /^inline/.test(cs.display)) {
      el.style.display = 'block';
      if (!/^(IMG|SVG|VIDEO|CANVAS|PICTURE)$/i.test(el.tagName)) el.style.width = 'fit-content';
    }
    el.style.marginLeft = side === 'left' ? '0' : 'auto';
    el.style.marginRight = side === 'right' ? '0' : 'auto';
  }
  /* a picture fitted whole into a wider frame is drawn in the frame's middle: move the drawing with the frame */
  function fitSide(img, side) {
    if (!/^(IMG|VIDEO)$/i.test(img.tagName)) return;
    var fit = canvas.win.getComputedStyle(img).objectFit;
    if (fit !== 'contain' && fit !== 'scale-down' && !img.style.objectPosition) return;
    img.style.objectPosition = side === 'center' ? '' : side + ' center';
  }
  /* the logo unit holds one picture for light banners and one for dark: both move together */
  function alignLogoUnit(lu, side) {
    Array.prototype.forEach.call(lu.querySelectorAll('.rv-lu-img'), function (img) {
      img.style.marginLeft = side === 'left' ? '0' : 'auto';
      img.style.marginRight = side === 'right' ? '0' : 'auto';
      img.style.objectPosition = side === 'center' ? '' : side + ' center';
    });
  }
  /* everything a box holds, lined up to one side */
  function alignContents(box, side) {
    box.style.textAlign = side;
    [box].concat(Array.prototype.slice.call(box.querySelectorAll('*'))).forEach(function (n) {
      if (n.closest('[data-rv-editor], svg') && n !== box || /^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName)) return;
      var cs = canvas.win.getComputedStyle(n);
      if (/flex/.test(cs.display)) {
        if (/column/.test(cs.flexDirection)) { if (n === box || cs.alignItems === 'center' || cs.alignItems === 'flex-end' || cs.alignItems === 'end') n.style.alignItems = ALIGN_FLEX[side]; }
        else if (n === box || /center|end/.test(cs.justifyContent)) n.style.justifyContent = ALIGN_FLEX[side];
      }
      if (n !== box && /center|right|end/.test(cs.textAlign) && !/^inline/.test(cs.display)) n.style.textAlign = side;
      /* a box held in the middle by equal margins (a heading with a max width) */
      var ml = parseFloat(cs.marginLeft), mr = parseFloat(cs.marginRight);
      if (n !== box && cs.display === 'block' && ml > 1 && Math.abs(ml - mr) < 2) { n.style.marginLeft = side === 'left' ? '0' : 'auto'; n.style.marginRight = side === 'right' ? '0' : 'auto'; }
      if (n !== box && cs.alignSelf === 'center') n.style.alignSelf = ALIGN_FLEX[side];
      fitSide(n, side);
    });
    (box.matches('.rv-lu') ? [box] : []).concat(Array.prototype.slice.call(box.querySelectorAll('.rv-lu'))).forEach(function (lu) { alignLogoUnit(lu, side); });
  }
  function alignSelection(el, side) {
    var type = el.getAttribute('data-editable');
    if (type === 'text') {
      el.style.textAlign = side;
      var p = el.parentElement;
      if (p && el.getBoundingClientRect().width < p.getBoundingClientRect().width - 8) placeIn(alignTarget(el), side);
      return;
    }
    if (type === 'image' || type === 'button' || /^(IMG|SVG|VIDEO|A|BUTTON)$/i.test(el.tagName)) {
      var row = buttonRowOf(el);
      if (row) { row.style.justifyContent = ALIGN_FLEX[side]; placeIn(alignTarget(row), side); return; }
      placeIn(alignTarget(el), side);
      var lu = el.closest('.rv-lu');
      if (lu) alignLogoUnit(lu, side); else fitSide(el, side);
      return;
    }
    alignContents(el, side);
    placeIn(el, side);
  }
  /* the box a click on a plain part of the page selects, or null (the section is selected then) */
  function plainBoxOf(target, sec) {
    if (pinnedSection(sec) || target.closest(PLAIN_KEEP)) return null;
    var whole = sec.getBoundingClientRect(), area = whole.width * whole.height;
    for (var n = target; n && n !== sec && sec.contains(n); n = n.parentElement) {
      if (n.nodeType !== 1 || n.closest('svg') !== n && n.closest('svg')) continue;     // a part of an icon: the icon
      var r = n.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      if (r.width * r.height >= area * 0.85) return null;                                 // the section's own frame
      if (n.classList && n.classList.contains('hero-root')) return null;
      if (showsSelf(n) || isColumn(n)) return n;
    }
    return null;
  }
  /* "Select the box around it" (once "Box around it"): the box a selection sits in, as a click there would pick it, or null */
  function parentBoxOf(el) {
    var sec = el.closest('[data-rv-section]');
    if (!sec || pinnedSection(sec)) return null;
    var whole = sec.getBoundingClientRect(), area = whole.width * whole.height;
    for (var n = el.parentElement; n && n !== sec; n = n.parentElement) {
      if (n.closest(PLAIN_KEEP) || (n.classList && n.classList.contains('hero-root'))) return null;
      var r = n.getBoundingClientRect();
      if (r.width * r.height >= area * 0.85) return null;
      if (r.width < 4 || r.height < 4) continue;
      var kids = visibleKids(n);
      if (showsSelf(n) || isColumn(n) || kids.length >= 2) return n;
    }
    return null;
  }
  /* is anything left in it to read or see: words, a picture, an icon, a form, a pattern or picture behind */
  function hasContent(box) {
    if (/^(IMG|SVG|VIDEO|CANVAS|IFRAME|HR|PICTURE|INPUT|SELECT|TEXTAREA|BUTTON)$/i.test(box.tagName)) return true;
    if ((box.textContent || '').trim()) return true;
    if (box.querySelector('img, svg, video, canvas, iframe, hr, picture, input, select, textarea, button, [data-rv-form-embed]')) return true;
    return [box].concat(Array.prototype.slice.call(box.querySelectorAll('*'))).some(function (x) {
      return /url\(|gradient\(/.test(canvas.win.getComputedStyle(x).backgroundImage);
    });
  }
  /* After el has left box: every box left with nothing in it goes too, up to the section; when what went was a column
     and one column is left, that column takes the whole row (a grid of one track, or the whole flex line). */
  function closeUpAfter(box, sec, wasColumn) {
    var lastWasColumn = wasColumn;
    while (box && box !== sec && sec.contains(box) && !hasContent(box)) {
      var up = box.parentElement;
      lastWasColumn = isColumn(box);
      box.remove();
      box = up;
    }
    if (!box || !lastWasColumn || !box.isConnected) return;
    var kids = visibleKids(box);
    if (kids.length !== 1 || /^(A|SPAN|BUTTON|IMG|SVG)$/i.test(kids[0].tagName)) return;
    var only = kids[0], cs = canvas.win.getComputedStyle(box);
    if (/grid/.test(cs.display)) { box.style.gridTemplateColumns = 'minmax(0, 1fr)'; only.style.gridColumn = '1 / -1'; }
    else if (/flex/.test(cs.display)) { only.style.flex = '1 1 100%'; only.style.width = '100%'; }
    only.style.maxWidth = 'none';
    /* and what it holds: words kept to the old column's width would still stop where the column used to end */
    var wide = only.getBoundingClientRect().width;
    Array.prototype.forEach.call(only.querySelectorAll('p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, div'), function (d) {
      var mw = parseFloat(canvas.win.getComputedStyle(d).maxWidth);
      if (mw && mw < wide * 0.9 && (d.textContent || '').trim()) d.style.maxWidth = 'none';
    });
  }
  /* one thing off the page, the layout closing up behind it; the caller records the step -> what it was, or '' when
     nothing went (gone already, or the last item of a list) */
  function removeFromPage(el) {
    if (!el.isConnected) return '';
    var sec = el.closest('[data-rv-section]');
    var item = repeatItemLabelled(el);
    var what = item ? 'Item' : el.hasAttribute('data-rv-form-embed') ? KIND_NAMES.form : liveBlockName(el) || (KIND_NAMES[el.getAttribute('data-editable')] || 'Element');
    if (item) return removeRepeatItem(sec, item, true) ? what : '';
    clearAiGenerated(el);    // closest() needs it still attached — before remove(), not after
    var box = el.parentElement, wasColumn = isColumn(el);
    el.remove();
    closeUpAfter(box, sec, wasColumn);
    return what;
  }
  function deleteElement(el) {
    deselect();
    var what = removeFromPage(el);
    if (!what) return;
    commitNow();
    offerUndo(what + ' deleted.');
  }

  /* ---------- hide one thing, keep it (the owner, 19 Dec 2026) ----------
     "Hide" under More leaves a heading, a text, a button, a picture or a box off the site without deleting it. The
     mark is on the element itself: the hidden attribute, which every reader of a page already takes as "not shown",
     and data-rv-el-hidden, which the page's own stylesheet hides (templates/_shared/rv-live.css, and
     editor-canvas.css here) even where the design gives the element a display of its own. What is hidden is listed
     in its section's tools ("Hidden (2)"), each with "Show". ETB2B's top bar, footer and logo, the event's records
     and what the event's details fill in are never hidden this way. One undo step each way. */
  var EL_HIDDEN = 'data-rv-el-hidden';
  var HIDE_KEEP = '[data-rv-repeat], [data-rv-bind], [data-rv-et-logo], [data-rv-et-footer]';
  function canHideElement(el) {
    if (!el || !el.isConnected || recordOf(el) || el.hasAttribute('data-rv-section')) return false;
    var sec = el.closest('[data-rv-section]');
    if (!sec || pinnedSection(sec) || el.closest(PLAIN_KEEP) || el.closest(HIDE_KEEP) || el.classList.contains('hero-root')) return false;
    return !basicsFactOf(el);
  }
  function hiddenElementsOf(sec) {
    return Array.prototype.slice.call(sec.querySelectorAll('[' + EL_HIDDEN + ']'));
  }
  /* what a hidden thing is called in the list: its first words, or what it is */
  function hiddenLabel(el) {
    var type = el.getAttribute('data-editable'), img = /^(IMG|PICTURE|SVG|VIDEO)$/i.test(el.tagName);
    var words = String((type === 'image' || img ? el.getAttribute('alt') : el.textContent) || '').replace(/\s+/g, ' ').trim();
    if (words.length > 28) words = words.slice(0, 27) + '…';
    var kind = type === 'image' || img ? 'Picture' : KIND_NAMES[type] || (el.hasAttribute('data-rv-form-embed') ? 'Form' : 'Box');
    return words ? kind + ': “' + words + '”' : kind;
  }
  function setElementHidden(el, hide) {
    if (hide) { el.setAttribute('hidden', ''); el.setAttribute(EL_HIDDEN, ''); }
    else { el.removeAttribute('hidden'); el.removeAttribute(EL_HIDDEN); }
  }
  function hideElement(el) {
    if (!canHideElement(el)) return;
    var sec = el.closest('[data-rv-section]'), what = KIND_NAMES[el.getAttribute('data-editable')] || 'Box';
    if (editingEl) exitEdit(editingEl);
    clearElementSelection();
    setElementHidden(el, true);
    commitNow();
    offerUndo(what + ' hidden. It is not on the site; “Hidden” in this section’s tools shows it again.');
    /* its section stays selected, so "Hidden (1)" is on screen right where the way back is */
    setActiveSection(sec);
    if (activeSectionEl === sec) buildSecToolbar(sec);
    positionToolbars();
  }
  function showHiddenElement(sec, at) {
    var el = hiddenElementsOf(sec)[at];
    if (!el) return;
    setElementHidden(el, false);
    commitNow();
    if (activeSectionEl === sec) { buildSecToolbar(sec); positionToolbars(); }
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    showToast('Shown on the site again.');
  }
  /* the section's list of what is hidden in it, for its More menu: a label, then one "Show" per thing */
  function hiddenListItems(sec) {
    var list = hiddenElementsOf(sec);
    if (!list.length) return [];
    return ['<span class="tpl-tb-menu-label">Hidden in this section</span>'].concat(list.map(function (el, i) {
      return '<button data-action="show-element" data-at="' + i + '" title="Show this on the site again">Show ' + escHtml(hiddenLabel(el)) + '</button>';
    }));
  }

  /* ---------- one place up or down (the owner's rule: fewer steps) ----------
     A heading, a text, a button, a picture, a divider, a form or a box moves one place among what stands beside it,
     inside its own section or column: "Move up" and "Move down" in its tools, and the arrow keys. Putting a text
     above another took a delete and a rebuild before. What never moves this way: ETB2B's top bar and footer and what
     is in them, the logo, the event's records and the items of a list (those have their own "earlier / later"), and a
     link inside a sentence. Each move is one undo step. */
  function moveKids(box) {
    return visibleKids(box).filter(function (c) { return !/^ai-.*-badge$/.test(c.getAttribute('class') || ''); });
  }
  function moveUnitOf(el) {
    if (!KEYS || !el || !el.isConnected || groupSel.length || recordOf(el)) return null;
    var sec = el.closest('[data-rv-section]');
    if (!sec || el === sec || pinnedSection(sec) || el.closest(PLAIN_KEEP)) return null;
    if (repeatItemOf(el) === el) return null;
    return KEYS.moveUnit(el, {
      section: sec, kids: moveKids,
      stop: function (box) { return isColumn(box) || repeatItemOf(box) === box || !!recordOf(box) || box.classList.contains('hero-root') || !!box.closest(PLAIN_KEEP); },
      mixed: function (box) { return Array.prototype.some.call(box.childNodes, function (c) { return c.nodeType === 3 && !!c.nodeValue.trim(); }); }
    });
  }
  /* do the things beside it stand in a row (Move left / right) or one under another (Move up / down)? */
  function movesSideways(unit) {
    var other = KEYS.moveOther(unit, -1, moveKids) || KEYS.moveOther(unit, 1, moveKids);
    if (!other) return false;
    var a = unit.getBoundingClientRect(), b = other.getBoundingClientRect();
    return Math.abs(a.top - b.top) < Math.min(a.height, b.height) / 2 && Math.abs(a.left - b.left) > 4;
  }
  /* "Move ↑ ↓" (or "Move ← →" where things stand in a row): the word, then its two arrows; '' for what cannot move */
  function moveButtons(el) {
    // a form block has its own two arrows already (form-earlier, form-later)
    var unit = el.hasAttribute('data-rv-form-embed') ? null : moveUnitOf(el);
    if (!unit) return '';
    var side = movesSideways(unit), MOVE_KEY = ON_MAC ? '⌥' : 'Alt+';      // the key is Alt/Option + the arrow (editor-keys.js)
    var up = side ? 'Move left' : 'Move up', down = side ? 'Move right' : 'Move down';
    return toolGroup('Move', 'Move',
      '<button class="icon-only" data-action="move-earlier" title="' + up + ' (' + MOVE_KEY + (side ? '←' : '↑') + ')" aria-label="' + up + '"' + (KEYS.moveOther(unit, -1, moveKids) ? '' : ' disabled') + '>' + (side ? '&#8592;' : '&#8593;') + '</button>' +
      '<button class="icon-only" data-action="move-later" title="' + down + ' (' + MOVE_KEY + (side ? '→' : '↓') + ')" aria-label="' + down + '"' + (KEYS.moveOther(unit, 1, moveKids) ? '' : ' disabled') + '>' + (side ? '&#8594;' : '&#8595;') + '</button>');
  }
  function moveElement(el, dir) {
    var unit = moveUnitOf(el);
    if (!unit) return false;
    if (editingEl) exitEdit(editingEl);
    if (!KEYS.moveBy(unit, dir, moveKids)) return false;
    clearAiGenerated(el);
    commitNow();
    if (selectedEl === el) buildToolbar(el);
    el.scrollIntoView({ block: 'nearest' });
    positionToolbars();
    return true;
  }

  /* ---------- how many in a row (the owner, 19 Dec 2026) ----------
     A row of cards or columns (a grid, or a line of boxes side by side) gets "Columns 1 2 3 4" in its tools, and so
     does a card selected in it: that many stand in a row on a computer and a tablet; a phone keeps the design's own
     stacking. It is one class on the row, rv-cols-N, which the page's own stylesheet knows (rv-live.css on the site,
     editor-canvas.css here), so nothing is written into the page's styles. One undo step. */
  var COLS_MAX = 4, COLS_CLASS = /^rv-cols-\d+$/;
  function colsClasses(box) { return String(box.getAttribute('class') || '').split(/\s+/).filter(function (c) { return COLS_CLASS.test(c); }); }
  function isCardRow(box, sec) {
    if (!box || box === sec || !sec.contains(box) || box.closest(PLAIN_KEEP) || box.classList.contains('hero-root')) return false;
    var cs = canvas.win.getComputedStyle(box);
    var set = colsClasses(box).length > 0;
    if (!set && !(/grid/.test(cs.display) || (/flex/.test(cs.display) && !/column/.test(cs.flexDirection)))) return false;
    var kids = visibleKids(box);
    if (kids.length < 2) return false;
    /* a line of buttons, or a date beside its icon, is not a row of cards */
    if (kids.some(function (k) { var t = k.getAttribute('data-editable'); return t === 'button' || t === 'text' || /^(SPAN|BUTTON|LABEL|INPUT|I|B|SVG)$/i.test(k.tagName); })) return false;
    return box.getBoundingClientRect().width >= sec.getBoundingClientRect().width * 0.45;
  }
  /* the row a selection's "Columns" speaks of: itself, the row it is a card of, or the row of the list item it is in */
  function columnsRowOf(el) {
    if (!el || !el.isConnected || groupSel.length) return null;
    var sec = el.closest('[data-rv-section]');
    if (!sec || el === sec || pinnedSection(sec)) return null;
    var item = repeatItemOf(el);
    var tries = [el, el.parentElement, item && item.parentElement];
    for (var i = 0; i < tries.length; i++) if (isCardRow(tries[i], sec)) return tries[i];
    return null;
  }
  /* how many stand in its first line now. By the place the layout gives each (offsetTop), not where it is drawn: a
     card that lifts a few pixels under the pointer is still in its line */
  function lineTop(k) { return typeof k.offsetTop === 'number' ? k.offsetTop : k.getBoundingClientRect().top; }
  function columnsNow(row) {
    var kids = visibleKids(row);
    if (!kids.length) return 0;
    var top = lineTop(kids[0]);
    return kids.filter(function (k) { return Math.abs(lineTop(k) - top) < 4; }).length;
  }
  function columnsButtons(el) {
    var row = columnsRowOf(el);
    if (!row) return '';
    var now = columnsNow(row), out = '';
    for (var n = 1; n <= COLS_MAX; n++) {
      var t = n === 1 ? 'One in a row' : n + ' in a row';
      out += '<button class="icon-only" data-action="columns-' + n + '" aria-pressed="' + (n === now) + '" title="' + t + ' on a computer; a phone keeps its own layout" aria-label="' + t + '">' + n + '</button>';
    }
    return toolGroup('Columns', 'How many in a row', out);
  }
  function setColumns(el, n) {
    var row = columnsRowOf(el);
    n = Math.round(Number(n));
    if (!row || !(n >= 1 && n <= COLS_MAX)) return false;
    if (editingEl) exitEdit(editingEl);
    colsClasses(row).forEach(function (c) { row.classList.remove(c); });
    row.classList.add('rv-cols-' + n);
    clearAiGenerated(row);
    commitNow();
    if (selectedEl === el) buildToolbar(el);
    positionToolbars();
    return true;
  }

  /* ---------- into the column beside (the owner, 19 Dec 2026) ----------
     A heading, a text, a button, a picture or a box that stands in one column of a row moves to the column on its
     left or right, placed at the end of it: "To column ← →" under More. A column left empty closes up as after a
     delete (closeUpAfter). What never moves: as with Move up and down (the top bar, footer, logo, records, list
     items, a link inside a sentence), and nothing moves into a record or a picture. One undo step. */
  var COLUMN_BOX = /^(DIV|SECTION|ARTICLE|ASIDE|LI|FIGURE|HEADER|FOOTER|MAIN)$/i;
  function columnOf(el) {
    if (!el || !el.isConnected || groupSel.length || recordOf(el)) return null;
    var sec = el.closest('[data-rv-section]');
    if (!sec || el === sec || pinnedSection(sec) || el.closest(PLAIN_KEEP) || el.closest(HIDE_KEEP)) return null;
    if (repeatItemOf(el) === el || el.hasAttribute('data-rv-form-embed') || basicsFactOf(el)) return null;
    /* a link inside a sentence stays in its sentence */
    if (Array.prototype.some.call(el.parentElement.childNodes, function (c) { return c.nodeType === 3 && !!c.nodeValue.trim(); })) return null;
    for (var n = el.parentElement; n && n !== sec; n = n.parentElement) {
      if (recordOf(n) || n.classList.contains('hero-root')) return null;
      if (isColumn(n)) return n;
    }
    return null;
  }
  /* the column beside (dir -1 left, 1 right) that can take it, or null */
  function columnBeside(el, dir) {
    var col = columnOf(el);
    if (!col) return null;
    var around = moveKids(col.parentElement), other = around[around.indexOf(col) + (dir < 0 ? -1 : 1)];
    /* a column as wide as a column: never the small box an icon sits in beside its words */
    if (!other || !isColumn(other) || !COLUMN_BOX.test(other.tagName) || other.hasAttribute('data-editable') || other.hasAttribute('data-rv-form-embed')) return null;
    if (recordOf(other) || other.closest(PLAIN_KEEP) || other.closest(HIDE_KEEP) || other.querySelector('[data-rv-repeat-template]')) return null;
    return other;
  }
  /* where in that column it lands: inside the one plain wrapper a column often has, never inside a card */
  function columnEnd(col) {
    for (var i = 0; i < 3; i++) {
      var kids = visibleKids(col), only = kids.length === 1 ? kids[0] : null;
      if (!only || only.tagName !== 'DIV' || only.hasAttribute('data-editable') || only.hasAttribute('data-rv-form-embed') || recordOf(only) || showsSelf(only) || !only.children.length) break;
      col = only;
    }
    return col;
  }
  function columnMoveButtons(el) {
    if (!columnOf(el)) return '';
    return toolGroup('To column', 'Move to the column beside',
      '<button class="icon-only" data-action="column-left" title="Move this to the column on the left, at its end" aria-label="Move to the column on the left"' + (columnBeside(el, -1) ? '' : ' disabled') + '>&#8592;</button>' +
      '<button class="icon-only" data-action="column-right" title="Move this to the column on the right, at its end" aria-label="Move to the column on the right"' + (columnBeside(el, 1) ? '' : ' disabled') + '>&#8594;</button>');
  }
  function moveToColumn(el, dir) {
    var to = columnBeside(el, dir);
    if (!to) return false;
    if (editingEl) exitEdit(editingEl);
    var sec = el.closest('[data-rv-section]'), from = el.parentElement;
    columnEnd(to).appendChild(el);
    closeUpAfter(from, sec, false);
    clearAiGenerated(el);
    commitNow();
    if (selectedEl === el) buildToolbar(el);
    el.scrollIntoView({ block: 'nearest' });
    positionToolbars();
    return true;
  }

  /* ---------- copy and paste (Ctrl/Cmd+C, Ctrl/Cmd+V) ----------
     Within the page: what is selected is copied (one thing, several, or a section alone), and pasted after what is
     selected then; with nothing else selected, after the original. A pasted copy is made as Duplicate makes one
     (canvas.adoptElement: every id the page already uses is given a fresh one; a section gets its own key), and is
     ONE undo step. The event's records are not copied (Content draws them), nor ETB2B's top bar and footer. */
  var pageClip = null;
  function cleanClone(n) {
    var c = n.cloneNode(true);
    [c].concat(Array.prototype.slice.call(c.querySelectorAll('.ed-selected, [contenteditable]'))).forEach(function (x) {
      x.classList.remove('ed-selected');
      x.removeAttribute('contenteditable');
      if (!x.getAttribute('class')) x.removeAttribute('class');
    });
    return c;
  }
  function sectionByKey(key) {
    return key ? canvas.sections().filter(function (s) { return s.getAttribute('data-rv-key') === key; })[0] || null : null;
  }
  function copySelection() {
    var roots = groupSel.length ? groupRoots() : (selectedEl && selectedEl.isConnected ? [selectedEl] : []);
    if (roots.length) {
      if (roots.some(function (n) { return !!recordOf(n); })) return false;
      pageClip = { kind: 'element', nodes: roots.map(cleanClone), from: roots[roots.length - 1] };
    } else if (activeSectionEl && activeSectionEl.isConnected) {
      if (pinnedSection(activeSectionEl)) { showToast('The top bar and the footer are on the site once: they cannot be copied.'); return false; }
      pageClip = { kind: 'section', key: activeSectionEl.getAttribute('data-rv-key') || '', sec: activeSectionEl };
    } else return false;
    showToast(KEYS.TEXT.copied(ON_MAC));
    return true;
  }
  function pasteClip() {
    if (!pageClip) return false;
    if (pageClip.kind === 'section') {
      var src = pageClip.sec && isLive(pageClip.sec) ? pageClip.sec : sectionByKey(pageClip.key);
      if (!src || pageSections().indexOf(src) === -1) { showToast('The section you copied is not on this page. Select it and copy it again.'); return false; }
      var copy = canvas.duplicateSection(src, (src.getAttribute('data-sec-name') || 'Section') + ' copy');
      // after the section selected now, when that is another one and nothing pinned is in the way; else after the original
      var after = activeSectionEl && activeSectionEl !== src && activeSectionEl.isConnected ? activeSectionEl : null;
      if (after) {
        var secs = pageSections(), at = secs.indexOf(after), before = at === -1 ? undefined : (secs[at + 1] || null);
        if (before !== undefined && before !== copy) canvas.moveSection(copy, before);
      }
      commitNow();
      selectSectionOnly(copy);
      canvas.scrollToSection(copy);
      return true;
    }
    var ref = groupSel.length ? groupRoots().pop() : (selectedEl && selectedEl.isConnected ? selectedEl
      : (pageClip.from && pageClip.from.isConnected && pageClip.from.ownerDocument === canvas.doc ? pageClip.from : null));
    if (!ref) { showToast('Select the thing it should go after, then paste.'); return false; }
    if (recordOf(ref)) { showToast('This comes from the event’s Content: select a text, a picture or a box to paste after.'); return false; }
    var copies = pageClip.nodes.map(function (n) {
      var c = n.cloneNode(true);
      ref.after(c);
      ref = c;
      canvas.adoptElement(c);
      canvas.retag(c);
      return c;
    });
    clearAiGenerated(copies[0]);
    commitNow();
    if (copies.length === 1) selectElement(copies[0]); else setGroup(copies);
    if (copies.some(function (c) { return c.hasAttribute('data-rv-form-embed') || !!c.querySelector('[data-rv-form-embed]'); })) drawFormPreviews(false);
    copies[0].scrollIntoView({ block: 'nearest' });
    positionToolbars();
    return true;
  }

  /* ---------- Link pop-over ----------
     Edits the real href of the link the selected element is or sits in (anchorOf); for a text without one it
     wraps the words selected in it. The text selection is taken when the pop-over opens: typing in the
     pop-over's own fields moves focus out of the canvas, which ends the edit there. */
  var linkPop = null, linkCtx = null;

  function sectionChoices() {
    return canvas.sections().filter(function (sec) { return !sec.classList.contains('is-hidden-sec'); }).map(function (sec) {
      return { sec: sec, name: sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-section') };
    });
  }

  function describeLink(a) {
    if (!a) return 'No link yet.';
    var href = (a.getAttribute('href') || '').trim();
    if (a.hasAttribute('data-rv-form')) {
      var named = formName(a.getAttribute('data-rv-form'));
      if (named) return 'Opens the form “' + named + '”.';
      if (formsApi() && formsApi().loaded()) return 'Opens a form that no longer exists — choose another.';
      return 'Opens a form.';
    }
    if (a.hasAttribute('data-register-cta')) {
      var def = formsApi() && formsApi().defaultForm();
      return def ? 'Opens the default form (“' + def.name + '”).' : 'Opens the default form.';
    }
    var toPage = linkPageOf(a);
    if (toPage) return 'Goes to the page “' + toPage.title + '”.';
    if (a.hasAttribute('data-rv-page-link') && sitePages().length) return 'Goes to a page this site no longer has. Choose another.';
    if (!href || href === '#') return 'No link yet.';
    if (isCalendarLink(href)) return 'Gives the visitor the event as a calendar file.';
    if (linkFileName(href)) return 'Opens the file “' + linkFileName(href) + '”.';
    if (href.charAt(0) === '#') {
      var target = canvas.doc.getElementById(href.slice(1));
      var sec = target && target.closest('[data-rv-section]');
      return sec ? 'Goes to the section "' + (sec.getAttribute('data-sec-name') || href.slice(1)) + '".' : 'Goes to ' + href + ' on this page.';
    }
    if (/^mailto:/i.test(href)) return 'Starts an email to ' + href.slice(7).split('?')[0] + '.';
    if (/^tel:/i.test(href)) return 'Calls ' + href.slice(4) + '.';
    return 'Opens ' + href;
  }

  /* What a link may point to: a web address, an email address, a phone number, a place on this page or a path
     on this site. Anything else that names a scheme (javascript:, data:, file: …) is refused. */
  var LINK_HELP = 'A link can go to a web address (https://…), an email address, a phone number or a section of this page.';
  function normaliseLink(raw) {
    var v = String(raw == null ? '' : raw).trim();
    if (!v) return { error: 'Enter a web address.' };
    if (/[\s\u0000-\u001f<>"]/.test(v)) return { error: 'A web address cannot contain spaces or quotes.' };
    if (/^https?:\/\//i.test(v)) {
      try { new URL(v); } catch (e) { return { error: 'That is not a complete web address. Try something like https://example.org/tickets.' }; }
      return { href: v };
    }
    if (/^(mailto|tel):./i.test(v)) return { href: v };
    if (v.charAt(0) === '#') return v.length > 1 ? { href: v } : { error: LINK_HELP };
    if (/^\/\//.test(v)) return normaliseLink('https:' + v);
    if (v.charAt(0) === '/') return { href: v };
    if (/^[^@\/:]+@[^@\/:]+\.[a-z]{2,}$/i.test(v)) return { href: 'mailto:' + v };
    // a name with a dot before any ":" is a bare domain (example.org, example.org:8080/x), not a scheme
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([\/?#].*)?$/i.test(v)) return normaliseLink('https://' + v);
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return { error: 'That kind of link is not allowed. ' + LINK_HELP };
    return { error: 'That does not look like a web address. Try something like https://example.org/tickets.' };
  }

  /* ---------- three more places a link can go (5 Dec 2026) ----------
     A page of this site: on a site with internal pages (rv-pages.js), the link the top bar's own tabs are —
       data-rv-page-link="<slug>" ("home" for the home page); the page's address is set wherever the site is
       viewed, so nobody types "award-categories".
     Add to calendar: the event as a calendar file, from Basics (GET /api/public/calendar, functions/lib/api.js:
       public, a published event with an exact date).
     A file: a PDF, Word, PowerPoint or Excel file picked in the pop-up, kept with the event
       (RevampCore.uploadFile -> POST /api/event/site/file, functions/lib/api-site-file.js); opens in a new tab. */
  var CALENDAR_PATH = '/api/public/calendar?eventId=';
  var NO_DATE_YET = 'Add the event date in Basics first';
  var FILE_TYPES = '.pdf,.docx,.pptx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,' +
    'application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  /* the pages a link can go to: the home page first, then the site's pages by their names; [] on a one-page site */
  function linkPages() {
    var pages = sitePages();
    return pages.length ? [{ slug: 'home', title: 'Home' }].concat(pages.map(function (p) { return { slug: p.slug, title: p.title }; })) : [];
  }
  /* the page a link goes to ({ slug, title }), or null: not a page link, or to a page the site no longer has */
  function linkPageOf(a) {
    if (!a || !a.hasAttribute('data-rv-page-link')) return null;
    var to = (a.getAttribute('data-rv-page-link') || '').trim() || 'home';
    return linkPages().filter(function (p) { return p.slug === to; })[0] || null;
  }
  function isCalendarLink(href) { return String(href || '').indexOf(CALENDAR_PATH) === 0; }
  function calendarHref() { return CALENDAR_PATH + encodeURIComponent(eventId); }
  /* an exact date, as the server's calendar file needs one (functions/lib/site-seo.js calendarIcs) */
  function eventHasDate() {
    var ev = currentEvent || {};
    return /^\d{4}-\d{2}-\d{2}/.test(String(ev.start || '')) && (!ev.dateMode || ev.dateMode === 'exact');
  }
  /* the name of the file a link opens ("brochure.pdf"), or '' when the link is not to a file kept with an event */
  function linkFileName(href) {
    var m = /^https:\/\/storage\.googleapis\.com\/[^\/?#]+\/events\/[^\/?#]+\/files\/([^\/?#]+\.(?:pdf|docx|pptx|xlsx))$/i.exec(String(href || '').trim());
    if (!m) return '';
    var name = m[1];
    try { name = decodeURIComponent(name); } catch (e) { /* as written */ }
    return name.replace(/^[a-z0-9]+-[0-9a-f]{12}-/, '');
  }

  function linkKindOf(a) {
    var href = a ? (a.getAttribute('href') || '').trim() : '';
    if (a && (a.hasAttribute('data-rv-form') || a.hasAttribute('data-register-cta'))) return 'form';
    if (linkPageOf(a)) return 'page';
    if (eventId && isCalendarLink(href)) return 'calendar';
    if (eventId && linkFileName(href)) return 'file';
    if (/^mailto:/i.test(href)) return 'email';
    if (href.length > 1 && href.charAt(0) === '#' && canvas.doc.getElementById(href.slice(1))) return 'section';
    return 'web';
  }

  function openLinkPop() {
    var el = selectedEl;
    var anchor = anchorOf(el);
    var range = null;
    if (!anchor && el.getAttribute('data-editable') === 'text') {
      var sel = canvas.win.getSelection();
      if (sel.rangeCount && !sel.isCollapsed && el.contains(sel.getRangeAt(0).commonAncestorContainer)) range = sel.getRangeAt(0).cloneRange();
      if (!range) { showToast('Select the words to link first, then press Link.'); return; }
    }
    linkCtx = { el: el, anchor: anchor, range: range, sections: sectionChoices(), pages: linkPages(), file: null, uploading: false };
    var href = anchor ? (anchor.getAttribute('href') || '').trim() : '';
    var kind = linkKindOf(anchor);
    if (kind === 'file') linkCtx.file = { url: href, name: linkFileName(href) };
    var hasDate = eventHasDate();
    var hasLink = !!(anchor && (href || anchor.hasAttribute('data-register-cta') || anchor.hasAttribute('data-rv-form')));
    /* the event's forms: the default one (whatever it is at the time a visitor clicks), or one by name */
    var api = formsApi(), forms = api ? api.list() : [], def = api ? api.defaultForm() : null;
    var chosenForm = anchor && anchor.hasAttribute('data-rv-form') ? anchor.getAttribute('data-rv-form') : '__default';
    var shortName = function (s) { s = String(s || ''); return s.length > 44 ? s.slice(0, 43) + '…' : s; };
    var formOptions = '<option value="__default">The default form' + (def ? ' (now: ' + escHtml(shortName(def.name)) + ')' : '') + '</option>' +
      forms.map(function (f) { return '<option value="' + escHtml(f.id) + '">' + escHtml(shortName(f.name)) + '</option>'; }).join('') +
      (chosenForm !== '__default' && !forms.some(function (f) { return f.id === chosenForm; })
        ? '<option value="' + escHtml(chosenForm) + '">' + (api && api.loaded() ? 'A form that no longer exists' : 'The form it opens now') + '</option>' : '');
    linkPop.innerHTML =
      '<h4>Link</h4>' +
      '<span class="tpl-pop-now">' + escHtml(range ? 'Links the selected words.' : describeLink(anchor)) + '</span>' +
      '<label>Goes to<select data-link="kind">' +
        '<option value="web">A web address</option>' +
        '<option value="section">A section on this page</option>' +
        (linkCtx.pages.length ? '<option value="page">A page of this site</option>' : '') +
        '<option value="email">An email address</option>' +
        '<option value="form">A form</option>' +
        (eventId ? '<option value="calendar"' + (hasDate ? '' : ' disabled') + '>Add to calendar' + (hasDate ? '' : ' (' + NO_DATE_YET.charAt(0).toLowerCase() + NO_DATE_YET.slice(1) + ')') + '</option>' +
          '<option value="file">A file (PDF brochure, agenda…)</option>' : '') +
      '</select></label>' +
      '<label data-link-row="page">Page<select data-link="page">' +
        linkCtx.pages.map(function (p) { return '<option value="' + escHtml(p.slug) + '">' + escHtml(shortName(p.title)) + '</option>'; }).join('') +
      '</select></label>' +
      '<span class="tpl-pop-now" data-link-row="calendar">Visitors who click it get the event in their calendar: its name, date and place, as Basics has them.</span>' +
      '<span class="tpl-pop-now" data-link-row="file"><span data-link="file-name"></span> ' +
        '<button type="button" class="tpl-pop-link" data-link="file-pick"></button>' +
        '<input type="file" data-link="file-input" accept="' + FILE_TYPES + '" hidden></span>' +
      '<label data-link-row="form">Opens form<select data-link="form">' + formOptions + '</select></label>' +
      '<span class="tpl-pop-now" data-link-row="form">Visitors who click it get this form in a pop-up on the published site. ' +
        '<button type="button" class="tpl-pop-link" data-link="manage-forms">Manage forms…</button></span>' +
      '<label data-link-row="web">Web address<input type="text" data-link="web" placeholder="https://example.org/tickets" autocomplete="off" spellcheck="false"></label>' +
      '<label data-link-row="section">Section<select data-link="section">' +
        linkCtx.sections.map(function (c, i) { return '<option value="' + i + '">' + escHtml(c.name) + '</option>'; }).join('') +
      '</select></label>' +
      '<label data-link-row="email">Email address<input type="text" data-link="email" placeholder="name@example.org" autocomplete="off" spellcheck="false"></label>' +
      '<label class="tpl-pop-check" data-link-row="web"><input type="checkbox" data-link="newtab"> Open in a new tab</label>' +
      '<span class="tpl-pop-error" data-link="error" role="alert" hidden></span>' +
      '<div class="tpl-pop-acts">' +
        (hasLink ? '<button type="button" class="danger" data-link="remove">Remove link</button>' : '') +
        '<span class="grow"></span>' +
        '<button type="button" data-link="cancel">Cancel</button>' +
        '<button type="button" class="primary" data-link="apply">Apply</button>' +
      '</div>';
    var f = linkField;
    f('kind').value = kind;
    f('form').value = chosenForm;
    if (kind === 'web') f('web').value = href === '#' ? '' : href;
    if (kind === 'email') f('email').value = href.slice(7).split('?')[0];
    if (kind === 'section') {
      var target = canvas.doc.getElementById(href.slice(1));
      linkCtx.sections.forEach(function (c, i) { if (target && c.sec.contains(target)) f('section').value = String(i); });
    }
    if (kind === 'page') f('page').value = linkPageOf(anchor).slug;
    else if (linkCtx.pages.length > 1) f('page').value = linkCtx.pages[1].slug;      // the first page that is not the one most links are on
    showLinkFile();
    f('newtab').checked = !!(anchor && anchor.getAttribute('target') === '_blank');
    syncLinkRows();
    linkPop.hidden = false;
    linkPop.style.visibility = '';
    positionToolbars();
    var first = kind === 'web' ? f('web') : kind === 'email' ? f('email') : f('kind');
    first.focus();
    if (first.select) first.select();
  }

  function linkField(name) { return linkPop.querySelector('[data-link="' + name + '"]'); }

  function syncLinkRows() {
    var kind = linkField('kind').value;
    Array.prototype.forEach.call(linkPop.querySelectorAll('[data-link-row]'), function (row) {
      row.hidden = row.getAttribute('data-link-row') !== kind;
    });
    linkError('');
  }

  /* the file row: the chosen file's name and "Replace" — or "Choose a file" while there is none */
  function showLinkFile() {
    var name = linkField('file-name'), pick = linkField('file-pick');
    if (!name || !linkCtx) return;
    name.textContent = linkCtx.uploading ? 'Adding “' + linkCtx.uploading + '”…' : linkCtx.file ? linkCtx.file.name : 'PDF, Word, PowerPoint or Excel, up to 20 MB.';
    pick.textContent = linkCtx.file ? 'Replace' : 'Choose a file';
    pick.hidden = !!linkCtx.uploading;
    linkField('apply').disabled = !!linkCtx.uploading;
  }
  function pickLinkFile() {
    var input = linkField('file-input');
    if (!input || (linkCtx && linkCtx.uploading)) return;
    try { input.value = ''; input.click(); } catch (e) { /* the browser did not open its file window: "Choose a file" is there */ }
  }
  /* The file picked: stored with the event, then the link is set to it at once (one Undo step: applyLink). A pop-up
     closed or moved to another element meanwhile gets nothing; the file stays with the event, unused. */
  function uploadLinkFile(file) {
    var ctx = linkCtx;
    if (!ctx || !file || ctx.uploading) return;
    if (!window.RevampCore || !RevampCore.uploadFile) { linkError('The file could not be added: this page did not load completely. Reload it and try again.'); return; }
    ctx.uploading = String(file.name || 'the file');
    linkError('');
    showLinkFile();
    RevampCore.uploadFile(eventId, file).then(function (up) {
      if (linkCtx !== ctx) return;
      ctx.uploading = false;
      ctx.file = { url: up.url, name: up.name || linkFileName(up.url) || String(file.name || '') };
      showLinkFile();
      if (linkField('kind').value === 'file') applyLink();
    }, function (err) {
      if (linkCtx !== ctx) return;
      ctx.uploading = false;
      showLinkFile();
      linkError((err && err.message) || 'The file could not be added. Please try again.');
    });
  }

  function linkError(msg) {
    var box = linkField('error');
    if (!box) return;
    box.textContent = msg;
    box.hidden = !msg;
  }

  function closeLinkPop() {
    if (!linkPop || linkPop.hidden) return;
    linkPop.hidden = true;
    linkPop.innerHTML = '';
    linkCtx = null;
  }

  function positionLinkPop(selBox, fr) {
    linkPop.style.visibility = '';
    var w = linkPop.offsetWidth, h = linkPop.offsetHeight;
    var top = selBox.top + selBox.height + 6;
    if (top + h > fr.height - 4) top = Math.max(4, selBox.top - h - 6);
    place(linkPop, { left: Math.max(6, Math.min(selBox.left, fr.width - w - 6)), top: top });
  }

  function wireLinkPop() {
    linkPop.addEventListener('change', function (e) {
      var which = e.target.getAttribute('data-link');
      if (which === 'kind') {
        syncLinkRows(); positionToolbars();
        /* "A file" with none yet: the computer's own file window opens straight away, one click less */
        if (e.target.value === 'file' && linkCtx && !linkCtx.file) pickLinkFile();
      } else if (which === 'file-input') {
        uploadLinkFile(e.target.files && e.target.files[0]);
      }
    });
    linkPop.addEventListener('input', function () { linkError(''); });
    linkPop.addEventListener('click', function (e) {
      var which = e.target.getAttribute('data-link');
      if (which === 'manage-forms') { closeLinkPop(); if (formsApi()) formsApi().openPanel(); }
      else if (which === 'file-pick') pickLinkFile();
      else if (which === 'cancel') closeLinkPop();
      else if (which === 'apply') applyLink();
      else if (which === 'remove') removeLink();
    });
    linkPop.addEventListener('keydown', function (e) {
      e.stopPropagation();        // Escape here closes the pop-over only; the selection stays
      if (e.key === 'Escape') closeLinkPop();
      else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type === 'text') { e.preventDefault(); applyLink(); }
    });
  }

  /* the destination the form describes: { href, register, newTab } or { error } */
  function readLinkForm() {
    var kind = linkField('kind').value;
    if (kind === 'form') {
      var chosen = linkField('form').value;
      if (chosen === '__default' || !chosen) return { href: '#register', register: true, form: null };
      var api = formsApi(), form = api && api.get(chosen);
      if (!form) return { error: api && api.loaded() ? 'That form no longer exists. Choose another.' : 'The forms are still loading. Try again in a moment.' };
      // a form that counts as a registration is a Register button too (the nav keeps it, an empty section never hides it)
      return { href: '#rv-form-' + form.id, register: !!form.countsAsRegistration, form: form.id };
    }
    if (kind === 'section') {
      var choice = linkCtx.sections[+linkField('section').value];
      if (!choice || !choice.sec.isConnected) return { error: 'That section is no longer on the page. Choose another.' };
      return { href: '#' + canvas.anchorFor(choice.sec) };
    }
    if (kind === 'page') {
      var slug = linkField('page').value;
      var page = linkCtx.pages.filter(function (p) { return p.slug === slug; })[0];
      if (!page || !linkPages().some(function (p) { return p.slug === slug; })) return { error: 'That page is no longer on the site. Choose another.' };
      /* the slug stands as the address until the page is viewed, as the top bar's own tabs (functions/lib/et-nav.js) */
      return { href: page.slug === 'home' ? '#' : page.slug, page: page.slug, pageTitle: page.title };
    }
    if (kind === 'calendar') {
      if (!eventHasDate()) return { error: NO_DATE_YET + '.' };
      return { href: calendarHref(), calendar: true };
    }
    if (kind === 'file') {
      if (linkCtx.uploading) return { error: 'The file is still being added. One moment.' };
      if (!linkCtx.file) return { error: 'Choose a file first.' };
      return { href: linkCtx.file.url, newTab: true, fileName: linkCtx.file.name };
    }
    if (kind === 'email') {
      var mail = linkField('email').value.trim().replace(/^mailto:/i, '');
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail)) return { error: 'Enter an email address, like name@example.org.' };
      return { href: 'mailto:' + mail };
    }
    var res = normaliseLink(linkField('web').value);
    if (res.error) return res;
    return { href: res.href, newTab: linkField('newtab').checked && /^https?:/i.test(res.href) };
  }

  /* dest: { href, register, form, page, newTab }. form: the form a click opens in a pop-up (data-rv-form); register: a
     Register button (data-register-cta) — on its own, the event's default form; page: a page of this site
     (data-rv-page-link, which sets the address where the site is viewed). Any other link loses all three: a page
     link given a web address would otherwise go on opening the page. */
  function writeLink(a, dest) {
    a.setAttribute('href', dest.href);
    if (dest.page) a.setAttribute('data-rv-page-link', dest.page); else a.removeAttribute('data-rv-page-link');
    if (dest.form) a.setAttribute('data-rv-form', dest.form); else a.removeAttribute('data-rv-form');
    if (dest.register) a.setAttribute('data-register-cta', ''); else a.removeAttribute('data-register-cta');
    if (dest.newTab) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    else {
      a.removeAttribute('target');
      if (a.getAttribute('rel') === 'noopener') a.removeAttribute('rel');
    }
  }

  /* a button-like box that is not a link (the editor's own generic sections use a <span>) becomes one, keeping
     its classes, styles and content */
  function linkHost(el) {
    var a = canvas.doc.createElement('a');
    Array.prototype.forEach.call(el.attributes, function (at) { a.setAttribute(at.name, at.value); });
    while (el.firstChild) a.appendChild(el.firstChild);
    el.replaceWith(a);
    return a;
  }

  function unwrap(node) {
    while (node.firstChild) node.parentNode.insertBefore(node.firstChild, node);
    node.remove();
  }

  function applyLink() {
    if (!linkCtx || !linkCtx.el.isConnected) { closeLinkPop(); return; }
    var dest = readLinkForm();
    if (dest.error) { linkError(dest.error); return; }
    var el = linkCtx.el, anchor = linkCtx.anchor, range = linkCtx.range;
    var reselect = el;
    if (anchor) {
      writeLink(anchor, dest);
    } else if (range) {
      var before = Array.prototype.slice.call(el.querySelectorAll('a'));
      // the browser only wraps a selection in a link inside an editable, focused element
      el.setAttribute('contenteditable', 'true');
      el.focus({ preventScroll: true });
      var sel = canvas.win.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
      canvas.doc.execCommand('createLink', false, dest.href);
      sel.removeAllRanges();
      el.removeAttribute('contenteditable');
      var made = Array.prototype.filter.call(el.querySelectorAll('a'), function (a) { return before.indexOf(a) === -1; });
      if (!made.length) { linkError('Could not link those words. Select them again and retry.'); return; }
      // a selection that ran across an existing link leaves one link inside another, which is not valid
      Array.prototype.forEach.call(el.querySelectorAll('a a'), unwrap);
      made.filter(function (a) { return a.isConnected; }).forEach(function (a) { writeLink(a, dest); });
      canvas.retag(el);
    } else {
      reselect = linkHost(el);
      writeLink(reselect, dest);
    }
    clearAiGenerated(reselect);
    closeLinkPop();
    commitNow();
    if (reselect !== selectedEl) selectElement(reselect); else { buildToolbar(reselect); positionToolbars(); }
    var linkedForm = dest.form ? formName(dest.form) : dest.register ? ((formsApi() && formsApi().defaultForm()) || {}).name : '';
    if (formsApi() && formsApi().panelRedraw) formsApi().panelRedraw();
    showToast(dest.form || dest.register ? (linkedForm ? 'Linked to the form “' + linkedForm + '”.' : 'Linked to the default form.')
      : dest.page ? 'Linked to the page “' + dest.pageTitle + '”.'
      : dest.calendar ? 'Visitors who click it get the event in their calendar.'
      : dest.fileName ? 'Linked to the file “' + dest.fileName + '”. It opens in a new tab.'
      : 'Link set to ' + dest.href);
  }

  function removeLink() {
    if (!linkCtx || !linkCtx.anchor || !linkCtx.anchor.isConnected) { closeLinkPop(); return; }
    var a = linkCtx.anchor;
    var holder = a.parentElement && a.parentElement.closest('[data-editable="text"]');
    clearAiGenerated(a);
    closeLinkPop();
    if (holder) {
      // a link inside a paragraph: the words stay, the link goes
      deselect();
      unwrap(a);
      holder.normalize();
      commitNow();
      selectElement(holder);
    } else {
      a.removeAttribute('href');
      a.removeAttribute('data-register-cta');
      a.removeAttribute('data-rv-form');
      a.removeAttribute('data-rv-page-link');
      a.removeAttribute('target');
      if (a.getAttribute('rel') === 'noopener') a.removeAttribute('rel');
      commitNow();
      buildToolbar(selectedEl);
      positionToolbars();
    }
    showToast('Link removed.');
  }

  // dirty-check for exitEdit below: only text/button elements ever go through enterEdit/exitEdit (the
  // other data-editable call sites — image/link/etc — clear the badge themselves right at their own commit
  // point, see onToolbarClick above), and .textContent is what's actually typed into those via
  // contenteditable, matching the granularity sectionTextNodes()/applyTextEdit() already rely on elsewhere
  // in this file. Captured on enterEdit, read and cleared on exitEdit so a later edit session on a
  // DIFFERENT element never compares against this one's stale value.
  var editingBeforeText = null;

  function enterEdit(el) {
    if (editingEl) exitEdit(editingEl);
    el.setAttribute('contenteditable', 'true');
    // "Add the date in Basics" is said, not typed into
    Array.prototype.forEach.call(el.querySelectorAll('[data-rv-bind-hint]'), function (h) { h.setAttribute('contenteditable', 'false'); });
    editingEl = el;
    editingBeforeText = el.textContent;
    editingHadSpell = el.hasAttribute('spellcheck');
    el.focus({ preventScroll: true });
  }
  /* spellcheck="false" and its like, put on a text while it is typed in by the browser's writing helpers (the
     Grammarly extension), are not the page's: they stayed on paragraphs of the saved page (user test, 5 Dec 2026).
     Taken off as the typing ends, unless the text had it before; the saved page leaves them out too
     (editor-canvas.js dropTypingMarks). */
  var editingHadSpell = false;
  function dropTypingMarks(el) {
    if (!editingHadSpell) el.removeAttribute('spellcheck');
    ['data-gramm', 'data-gramm_editor', 'data-enable-grammarly'].forEach(function (a) { el.removeAttribute(a); });
  }

  /* One of the event's own details (data-rv-bind: the banner's date, say) rewritten here by hand is the owner's from
     now on: it stops following Basics (data-rv-unbound), as RevampData.detach has it, and the hint that said where to
     add it goes. Neither this editor nor the server writes Basics over it again. */
  function detachFact(el) {
    /* the event's date inside a line of text (rv-draw.js bindDates: "Join us on Sat 30 Jan 2027") typed over as the
       line was edited is the owner's too: only a detail that no longer says what Basics hold stops following them */
    if (currentEvent && window.RevampDraw && el.querySelectorAll) {
      var cityApart = !!(el.ownerDocument && el.ownerDocument.querySelector('[data-rv-bind="event.city"]'));
      Array.prototype.forEach.call(el.querySelectorAll('[data-rv-bind]'), function (b) {
        var key = b.getAttribute('data-rv-bind');
        if (key === 'event.logo' || b.hasAttribute('data-rv-bind-empty')) return;
        var want = RevampDraw.factOf(currentEvent, key, b.getAttribute('data-rv-bind-style') || '', cityApart);
        if (!want || String(b.textContent || '').replace(/\s+/g, ' ').trim() === want) return;
        b.setAttribute('data-rv-unbound', key);
        b.removeAttribute('data-rv-bind');
      });
    }
    var bound = el.closest ? el.closest('[data-rv-bind]') : null;
    if (!bound || bound.getAttribute('data-rv-bind') === 'event.logo') return;
    Array.prototype.forEach.call(bound.querySelectorAll('[data-rv-bind-hint]'), function (n) { n.remove(); });
    bound.setAttribute('data-rv-unbound', bound.getAttribute('data-rv-bind'));
    bound.removeAttribute('data-rv-bind');
    bound.removeAttribute('data-rv-bind-empty');
  }

  function exitEdit(el) {
    el.removeAttribute('contenteditable');
    dropTypingMarks(el);
    Array.prototype.forEach.call(el.querySelectorAll('[data-rv-bind-hint]'), function (h) { h.removeAttribute('contenteditable'); });
    editingEl = null;
    var sel = canvas.win.getSelection();
    if (sel.rangeCount && el.contains(sel.anchorNode)) sel.removeAllRanges();
    clearTimeout(typingTimer); typingTimer = null;
    var changed = editingBeforeText !== null && el.textContent !== editingBeforeText;
    editingBeforeText = null;
    if (changed) { clearAiGenerated(el); detachFact(el); }
    commitTyping();
    typingPtr = -1;       // the next text edited starts its own undo step
  }

  /* ---------- what Enter, a paste and a drop put into a text being typed in (ED-059) ----------
     A text on the page holds words, line breaks (<br>) and the formats its own toolbar gives. Left to itself, the
     browser put in what it chose: Enter in a heading made a <div>, and words pasted from Word or Google Docs brought
     their fonts, sizes, colours and spans into the saved and published page. Now, while a text is being typed in:
       Enter    in a heading, or a button's or a link's label, ends the typing (the text stays selected, as a title
                field does); Shift+Enter is a line break in a heading (headings keep theirs: "Decoding Opportunities
                <br>for Next Decade"), and a label is one line. Anywhere else Enter is a line break.
       a paste  its words, its line breaks (a label's on one line) and — where this text can hold a link (canLink, and
                not inside a link already) — its links to web, mail and phone addresses. Nothing else of it.
       a drop   nothing: words dragged in would bring their markup the same way.
     pasteParts(html, text, o) is the pure part, run on its own by functions/lib/editor-typing.test.js. */
  /* typingRules:begin */
  /* -> [{ text } | { br: true } | { text, href }] for clipboard markup html (or, without it, the plain text).
     o: { links: bool (links kept), oneLine: bool (a label: breaks become spaces), maxBreaks: n (breaks in a row, 2) } */
  function pasteParts(html, text, o) {
    o = o || {};
    var maxBreaks = o.oneLine ? 0 : Math.max(1, +o.maxBreaks || 2);
    var NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c',
      ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', bull: '\u2022', middot: '\u00b7', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
      euro: '\u20ac', pound: '\u00a3', times: '\u00d7', deg: '\u00b0', shy: '' };
    function decode(s) {
      return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z][a-z0-9]{1,15});/gi, function (all, name) {
        if (name.charAt(0) === '#') {
          var n = name.charAt(1).toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
          if (!(n > 0 && n < 0x110000) || (n >= 0xd800 && n <= 0xdfff)) return '';
          if (n === 160) return ' ';
          if (n <= 0xffff) return String.fromCharCode(n);
          n -= 0x10000;
          return String.fromCharCode(0xd800 + (n >> 10), 0xdc00 + (n & 0x3ff));
        }
        var k = name.toLowerCase();
        return Object.prototype.hasOwnProperty.call(NAMED, k) ? NAMED[k] : all;
      });
    }
    function safeHref(h) {
      h = String(h || '').replace(/[\u0000-\u0020\u007f]+/g, '');
      return /^(https?:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:\+?[0-9().\-]{3,40})$/i.test(h) && h.length <= 2000 ? h : '';
    }
    var BLOCK = /^(p|div|li|ul|ol|h[1-6]|tr|table|tbody|thead|blockquote|pre|section|article|header|footer|dd|dt|dl|figure|figcaption|address|main|aside|nav|center)$/;
    var toks = [];                 // { t: 'text', s, href } | { t: 'br' } | { t: 'blk' }
    function push(tok) {
      if (tok.t === 'blk') {
        var last = toks[toks.length - 1], before = toks[toks.length - 2];
        /* the line break a block ends with ("words<br></p>") shows nothing; one alone in a block ("<p><br></p>") is an empty line */
        if (last && last.t === 'br' && before && before.t === 'text') toks.pop();
      }
      toks.push(tok);
    }
    if (html && /<[a-z!\/]/i.test(html)) {
      var src = String(html);
      var frag = /<!--\s*StartFragment\s*-->([\s\S]*?)<!--\s*EndFragment\s*-->/i.exec(src);
      if (frag) src = frag[1];
      src = src.replace(/<!--[\s\S]*?-->/g, '').replace(/<![^>]*>/g, '').replace(/<\?[\s\S]*?\?>/g, '')
        .replace(/<(head|style|script|title|xml|template|noscript|svg|object|iframe)\b[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/<(head|style|script|title|xml|template|noscript|svg|object|iframe)\b[^>]*\/?>/gi, '');
      /* a tag starts right after its "<" (as a browser reads it); any other "<" is a character of the words */
      var re = /<(\/?)([a-z][a-z0-9:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</gi, m, href = '', inLink = false;
      while ((m = re.exec(src))) {
        if (m[4] !== undefined || m[0] === '<') {
          var s = decode(m[4] !== undefined ? m[4] : '<').replace(/[\s\u00a0]+/g, ' ');
          if (s) push({ t: 'text', s: s, href: inLink ? href : '' });
          continue;
        }
        var closing = !!m[1], tag = m[2].toLowerCase();
        if (tag === 'br' && !closing) { push({ t: 'br' }); continue; }
        if (tag === 'a') {
          if (closing) { inLink = false; href = ''; continue; }
          var hm = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[3] || '');
          href = hm ? safeHref(decode(hm[2] !== undefined ? hm[2] : hm[3] !== undefined ? hm[3] : hm[4])) : '';
          inLink = true;
          continue;
        }
        if (BLOCK.test(tag)) { push({ t: 'blk' }); continue; }
        if ((tag === 'td' || tag === 'th') && closing) push({ t: 'text', s: ' ', href: '' });
      }
    } else {
      String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (line, i) {
        if (i) push({ t: 'br' });
        var s = line.replace(/[\s\u00a0]+/g, ' ');
        if (s) push({ t: 'text', s: s, href: '' });
      });
    }
    /* the breaks between two runs of words: each <br> one, the blocks around them one more; none before the first
       words or after the last */
    var out = [], hard = 0, soft = false, seen = false;
    function brk() {
      var n = hard + (soft ? 1 : 0);
      hard = 0; soft = false;
      if (!seen || !n) return;
      if (!maxBreaks) { out.push({ text: ' ' }); return; }
      for (var i = 0; i < Math.min(n, maxBreaks); i++) out.push({ br: true });
    }
    toks.forEach(function (tk) {
      if (tk.t === 'br') { hard++; return; }
      if (tk.t === 'blk') { soft = true; return; }
      var s = tk.s;
      var lastOut = out[out.length - 1];
      if (hard || soft) {
        s = s.replace(/^ /, '');
        if (!s) return;
        if (lastOut && !lastOut.br && lastOut.text) lastOut.text = lastOut.text.replace(/ $/, '');
        brk();
        lastOut = out[out.length - 1];
      } else if (!seen) {
        s = s.replace(/^ /, '');
        if (!s) return;
      }
      var link = o.links && tk.href ? tk.href : '';
      if (lastOut && !lastOut.br && (lastOut.href || '') === link) {
        lastOut.text = (lastOut.text + s).replace(/  +/g, ' ');
      } else {
        if (lastOut && !lastOut.br && / $/.test(lastOut.text) && / /.test(s.charAt(0))) s = s.slice(1);
        if (s) out.push(link ? { text: s, href: link } : { text: s });
      }
      seen = true;
    });
    var tail = out[out.length - 1];
    if (tail && !tail.br) { tail.text = tail.text.replace(/ +$/, ''); if (!tail.text) out.pop(); }
    /* a label on one line: what were breaks are single spaces now, so the runs join */
    if (!maxBreaks) {
      out = out.reduce(function (acc, p) {
        var prev = acc[acc.length - 1];
        if (prev && (prev.href || '') === (p.href || '')) prev.text = (prev.text + p.text).replace(/  +/g, ' ');
        else acc.push(p);
        return acc;
      }, []);
    }
    return out;
  }
  /* typingRules:end */

  /* the text being typed in, when the event happened inside it */
  function editingAt(e) {
    var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    return editingEl && t && editingEl.contains(t) ? editingEl : null;
  }
  /* a button's or a link's label: one line */
  function oneLineText(el) { return el.getAttribute('data-editable') === 'button' || !!el.closest('a, button'); }
  function headingText(el) { return !!el.closest('h1, h2, h3, h4, h5, h6, [role="heading"]'); }
  /* Enter that ends the typing: the text stays selected with its tools, and the keyboard goes back to the page's stop */
  function finishTyping(el) {
    exitEdit(el);
    var stop = canvasStop();
    if (stop && typeof stop.focus === 'function') stop.focus({ preventScroll: true });
    repositionToolbars();
  }
  /* the caret's range, when it is inside el */
  function caretRange(el) {
    var sel = canvas.win.getSelection();
    if (!sel || !sel.rangeCount) return null;
    var r = sel.getRangeAt(0);
    return el.contains(r.commonAncestorContainer) ? r : null;
  }
  /* puts nodes where the caret is (over what is selected) and the caret after them */
  function putAtCaret(el, nodes) {
    var r = caretRange(el);
    if (!r || !nodes.length) return false;
    r.deleteContents();
    var frag = canvas.doc.createDocumentFragment();
    nodes.forEach(function (n) { frag.appendChild(n); });
    var last = nodes[nodes.length - 1];
    r.insertNode(frag);
    /* a line break with nothing after it in the text shows no new line until something follows: a second one holds
       the line open (what the browser's own Shift+Enter does) */
    if (last.nodeName === 'BR') {
      var next = last.nextSibling;
      while (next && next.nodeType === 3 && !next.nodeValue.length) next = next.nextSibling;
      if (!next && last.parentNode === el) el.appendChild(canvas.doc.createElement('br'));
    }
    var sel = canvas.win.getSelection(), after = canvas.doc.createRange();
    after.setStartAfter(last); after.collapse(true);
    sel.removeAllRanges(); sel.addRange(after);
    return true;
  }
  /* the browser's own line break (a <br>, as Shift+Enter makes it: the line it opens at the end of the text is held
     until it is typed in, and nothing is left behind) — or, where it has none, one put in here */
  function lineBreakAtCaret(el) {
    if (!caretRange(el)) return;
    var done = false;
    try { done = canvas.doc.execCommand('insertLineBreak'); } catch (e) { done = false; }
    if (done) { onCanvasInput(); return; }
    if (putAtCaret(el, [canvas.doc.createElement('br')])) onCanvasInput();
  }
  function onTypingKey(e) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    var el = editingAt(e);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    if (oneLineText(el) || (headingText(el) && !e.shiftKey)) finishTyping(el);
    else lineBreakAtCaret(el);
  }
  /* what a phone's keyboard or an input method sends instead of a key: the same rules */
  function onTypingInput(e) {
    var el = editingAt(e);
    if (!el) return;
    var type = e.inputType || '';
    if (type === 'insertFromDrop' || type === 'insertFromPasteAsQuotation') { e.preventDefault(); return; }
    if (type !== 'insertParagraph' && !(type === 'insertLineBreak' && oneLineText(el))) return;
    e.preventDefault();
    if (oneLineText(el) || headingText(el)) finishTyping(el);
    else lineBreakAtCaret(el);
  }
  function onTypingPaste(e) {
    var el = editingAt(e);
    if (!el) return;
    e.preventDefault();
    var data = e.clipboardData;
    if (!data) return;
    var r = caretRange(el);
    var inLink = !!(r && r.startContainer && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('a'));
    var parts = pasteParts(data.getData('text/html'), data.getData('text/plain'), {
      links: canLink(el) && el.getAttribute('data-editable') === 'text' && !el.closest('a, button') && !inLink,
      oneLine: oneLineText(el),
      maxBreaks: headingText(el) ? 1 : 2
    });
    var linked = false;
    var nodes = parts.map(function (p) {
      if (p.br) return canvas.doc.createElement('br');
      if (!p.href) return canvas.doc.createTextNode(p.text);
      var a = canvas.doc.createElement('a');
      a.setAttribute('href', p.href);
      a.textContent = p.text;
      linked = true;
      return a;
    });
    if (!putAtCaret(el, nodes)) return;
    if (linked) canvas.retag(el);      // a link in a text is picked on its own, as one linked from the toolbar is
    onCanvasInput();
  }
  function onTypingDrop(e) {
    var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    if (t && t.closest && t.closest('[contenteditable="true"]')) e.preventDefault();
  }

  /* typed text is recorded while the caret is still in the element — waiting for it to leave loses whatever
     was typed last when the page is closed or reloaded */
  function onCanvasInput() {
    repositionToolbars();
    if (!editingEl) return;
    if (editingBeforeText !== null && editingEl.textContent !== editingBeforeText) clearAiGenerated(editingEl);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(function () { typingTimer = null; commitTyping(); }, 600);
    /* Save is there from the first changed keystroke, not 0.6 s after the last one: a click or Ctrl/Cmd+S straight
       after typing was lost on a button still switched off, with nothing said (closing round, 5 Dec 2026; the save
       itself records the typing first: saveToStaging's flush) */
    var saveBtn = document.getElementById('btn-save');
    if (saveBtn && saveBtn.disabled && !saveBtn.hidden && !saving && !aiWorking && eventId &&
        editingBeforeText !== null && editingEl.textContent !== editingBeforeText) saveBtn.disabled = false;
  }

  /* ---------- internal pages (templates/_shared/rv-pages.js) ----------
     One document holds every page; the canvas shows the one picked in the top bar's page switcher. Which page is
     shown is the canvas's <html data-rv-current-page> with the rule that goes with it — the editor's own copy
     (data-rv-editor) — and neither is saved (editor-canvas.js serialize()). A site without a page list has no
     switcher and nothing here changes anything. */
  var currentPage = 'home', pageSwitch = null;
  function pagesLib() { return window.RevampPages || null; }
  function sitePages() { return canvas && !remounting && pagesLib() ? pagesLib().readPages(canvas.doc) : []; }
  // a one-page site: every section is on the page shown
  function onShownPage(sec) {
    if (!pagesLib() || !sitePages().length) return true;
    return pagesLib().shownOn(sec, currentPage);
  }
  // the sections of the page shown, in page order (every section on a one-page site)
  function pageSections() { return canvas.sections().filter(onShownPage); }
  /* quiet: nothing announced (the caller says the sections changed itself) */
  function showPage(slug, quiet) {
    if (!canvas || remounting || !pagesLib()) return currentPage;
    var pages = sitePages();
    if (!pages.length) {
      /* no page list (any more: the first page added by hand was taken back): nothing is hidden */
      if (canvas.doc.documentElement.hasAttribute('data-rv-current-page')) {
        canvas.doc.documentElement.removeAttribute('data-rv-current-page');
        var rule = canvas.doc.getElementById(pagesLib().STYLE_ID);
        if (rule && rule.hasAttribute('data-rv-editor')) rule.parentNode.removeChild(rule);
        previewNav();
        repositionToolbars();
      }
      currentPage = 'home'; renderPageSwitch(pages); return currentPage;
    }
    var was = currentPage;
    var next = slug === 'home' || pages.some(function (p) { return p.slug === slug; }) ? slug : 'home';
    if (next !== was) {
      if (editingEl) exitEdit(editingEl);
      if (activeSectionEl && !pagesLib().shownOn(activeSectionEl, next)) deselect();
    }
    currentPage = pagesLib().show(canvas.doc, next, { pages: pages, links: false, editor: true });
    renderPageSwitch(pages);
    if (next !== was) {
      try { canvas.win.scrollTo(0, 0); } catch (e) { /* nothing to scroll */ }
      previewNav();          // another page's sections: another set of links
      repositionToolbars();
      if (!quiet) { sectionsChanged(); changeListeners.forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } }); }
    }
    return currentPage;
  }
  function renderPageSwitch(pages) {
    if (!pageSwitch) {
      /* in the tools row, beside the device switch, not in the top bar: there it squeezed the event's name to one
         letter (UX-078). The row's right-hand part never scrolls away and stays on a phone too, where the live
         view shows the page picked here. The tools row's "Pages" button lists the same (custom_editor.html,
         rail-btn-pages; askPage below). */
      var row = document.querySelector('.ed-rail .rail-fixed');
      if (!row) return;
      pageSwitch = document.createElement('label');
      pageSwitch.className = 'ed-page-switch';
      pageSwitch.hidden = true;
      pageSwitch.innerHTML = '<span class="ed-page-switch-label">Page</span><select id="ed-page-select" aria-label="Page of the site shown"></select>';
      row.insertBefore(pageSwitch, row.firstChild);
      pageSwitch.querySelector('select').addEventListener('change', function (e) {
        var v = e.target.value;
        /* the menu's own lines (pages by hand, below): the page shown stays picked while its dialog is open */
        if (PAGE_ACTS[v]) { e.target.value = currentPage; PAGE_ACTS[v](); return; }
        showPage(v);
      });
    }
    var select = pageSwitch.querySelector('select');
    var byHand = canEditPages();
    pageSwitch.hidden = !pages.length && !byHand;
    var want = [{ slug: 'home', title: 'Home' }].concat(pages);
    var shown = want.filter(function (p) { return p.slug === currentPage; })[0];
    if (byHand) {
      /* after the pages, in the same list: no button of its own anywhere (the owner's rule: no new place to look) */
      want = want.concat([{ slug: '__line', title: '──────────', off: true }, { slug: '__add', title: '+ Add a page…' }]);
      if (shown && currentPage !== 'home') want.push({ slug: '__rename', title: 'Rename this page…' }, { slug: '__remove', title: 'Remove this page…' });
    }
    var same = select.options.length === want.length && want.every(function (p, i) { return select.options[i].value === p.slug && select.options[i].textContent === p.title; });
    if (!same) {
      select.innerHTML = '';
      want.forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.slug; o.textContent = p.title;
        if (p.off) o.disabled = true;
        select.appendChild(o);
      });
    }
    select.value = currentPage;
    // a tight tools row narrows the switch (custom_editor.html .is-snugger) and can cut a long page name: in full on hover
    select.title = shown ? shown.title : '';
  }

  /* ---------- pages by hand (editor-pages.js) ----------
     Add a page, rename it, remove it: the three last lines of the page switcher's list. The page list is the
     document's (<meta name="rv-pages">), kept with each undo step (editor-canvas.js snapshot: `pages`), so every one
     of these is one step that Undo takes back whole — the list, the page's sections and its link in the top bar —
     and Save keeps as any other change. An imported page is one section holding the whole design, top bar included:
     it has no pages. Pages are not put in another order here (the list is a plain menu; nothing to drag). */
  var PAGE_ACTS = { __add: askAddPage, __rename: askRenamePage, __remove: askRemovePage };
  function pagesKit() { return window.RevampEditorPages || null; }
  function canEditPages() {
    return !!(canvas && !remounting && pagesLib() && pagesKit() && typeof canvas.pagesBase === 'function' && !/^imported-/.test(templateId || ''));
  }
  function pageBySlug(slug) { return sitePages().filter(function (p) { return p.slug === slug; })[0] || null; }
  /* a page the design did not come with was made here: its address may still follow its name */
  function madeByHand(slug) {
    var base = [];
    try { base = canvas.pagesBase() ? JSON.parse(canvas.pagesBase()) : []; } catch (e) { base = []; }
    return !base.some(function (p) { return p.slug === slug; });
  }
  /* whether visitors have had this page's address: the site is live (or was) and its published pages name it */
  function wasPublished(slug) {
    var ev = currentEvent || {};
    if (!(ev.published || ev.publishedAt || (siteInfo && siteInfo.published))) return false;
    return !Array.isArray(ev.publishedPages) || ev.publishedPages.some(function (p) { return p && p.slug === slug; });
  }
  function pageReady() {
    if (!canEditPages()) return { error: 'This site cannot have pages of its own.' };
    if (aiWorking) { busyToast(); return { error: 'busy' }; }
    deselect();       // leaves any text being edited, which records it
    flush();
    return null;
  }
  function addPage(name) {
    var no = pageReady();
    if (no) return no;
    /* the list, the page's first section (never blank) and its link in the top bar: editor-pages.js addTo */
    var made = pagesKit().addTo(canvas, name, { siteCss: restoreOpts().siteCss });
    if (made.error) return made;
    var page = made.page;
    commitNow();
    showPage(page.slug);
    if (isLive(made.section)) selectSectionOnly(made.section);
    showToast('Page “' + page.title + '” added.' + (made.linked ? ' The top bar links to it.' : ' To link to it from the home page, select a button or a link there, press Link, and choose this page.'));
    return { page: page, linked: made.linked };
  }

  function renamePage(slug, name) {
    var no = pageReady();
    if (no) return no;
    var K = pagesKit();
    if (slug === 'home') return { error: 'The home page keeps its name.' };
    var old = pageBySlug(slug);
    if (old && K.cleanName(name) === old.title) return { page: old, same: true };
    var done = K.renameOn(canvas, slug, name, { reslug: madeByHand(slug) && !wasPublished(slug) });
    if (done.error) return done;
    if (done.page.slug !== slug && currentPage === slug) currentPage = done.page.slug;
    commitNow();
    showPage(currentPage, true);
    /* the address is said only when it changed, and it only does before the page was ever published */
    showToast('Page renamed “' + done.page.title + '”.' + (done.page.slug !== slug ? ' Its address is now /' + done.page.slug + '.' : ''));
    return { page: done.page, was: done.was };
  }

  function removePage(slug) {
    var no = pageReady();
    if (no) return no;
    var done = pagesKit().removeFrom(canvas, slug);
    if (done.error) return done;
    var left = done.linksLeft;
    commitNow();
    showPage(currentPage === slug ? 'home' : currentPage);
    offerUndo('Page “' + done.page.title + '” removed.' + (left ? ' ' + (left === 1 ? '1 link on the site still points to it' : left + ' links on the site still point to it') + ': the check before publishing lists ' + (left === 1 ? 'it' : 'them') + '.' : ''));
    return { page: done.page, sections: done.sections, linksLeft: left };
  }

  /* one question, one box: the page's name (its address is made from it and never asked for) */
  function askPageName(spec, done) {
    if (!host || !host.openDialog) return;
    var dialog = null;
    function input() { return dialog && dialog.el.querySelector('input'); }
    function say(msg) {
      var box = dialog.el.querySelector('[data-page-error]');
      box.textContent = msg; box.hidden = !msg;
    }
    function go() {
      var out = done(input().value);
      if (out && out.error) { if (out.error !== 'busy') say(out.error); input().focus(); return false; }
    }
    dialog = host.openDialog({
      title: spec.title,
      bodyHtml: '<label class="ed-page-name">' + escHtml(spec.label) + '<input type="text" maxlength="60" autocomplete="off" value="' + escHtml(spec.value || '').replace(/"/g, '&quot;') + '" placeholder="' + escHtml(spec.placeholder || '') + '"></label>' +
        (spec.note ? '<p>' + escHtml(spec.note) + '</p>' : '') + '<p class="ed-page-error" data-page-error role="alert" hidden></p>',
      actions: [{ label: 'Cancel', kind: 'secondary' }, { label: spec.ok, kind: 'primary', onClick: go }]
    });
    var box = input();
    if (!box) return;
    box.addEventListener('input', function () { say(''); });
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (go() !== false) dialog.close();
    });
    box.focus();
    box.select();
  }
  function askAddPage() {
    if (!canEditPages()) return;
    var K = pagesKit();
    /* the most a site can have: said at once, not after a name was typed */
    if (sitePages().length >= K.CAP) { showToast(K.add(sitePages(), 'x').error); return; }
    askPageName({ title: 'Add a page', label: 'Page name', placeholder: 'Travel and stay', ok: 'Add page',
      note: 'It opens with a heading and a text block for you to write in.' }, addPage);
  }
  function askRenamePage() {
    var page = pageBySlug(currentPage);
    if (!page || !canEditPages()) return;
    askPageName({ title: 'Rename this page', label: 'Page name', value: page.title, ok: 'Rename' }, function (name) { return renamePage(page.slug, name); });
  }
  function askRemovePage() {
    var page = pageBySlug(currentPage);
    if (!page || !canEditPages() || !host || !host.openDialog) return;
    var K = pagesKit(), n = K.sectionsOf(canvas.doc, page.slug).length;
    host.openDialog({
      title: 'Remove this page?',
      bodyHtml: '<p>' + escHtml(K.removeWords(page.title, n)) + '</p>',
      actions: [
        { label: 'Cancel', kind: 'secondary', autofocus: true },
        { label: 'Remove page', kind: 'danger', onClick: function () {
          var out = removePage(page.slug);
          if (out && out.error === 'busy') return false;
          if (out && out.error) showToast(out.error, { kind: 'error' });
        } }
      ]
    });
  }

  /* ---------- section toolbar (move / add / duplicate / hide / delete) ----------
     Two shapes (one simple toolbar per click, 12 Dec 2026; see buildToolbar):
       the section itself is selected   its five or six most used actions with words — Add section below, (Add item),
                                        Background, Spacing (the banner: Background picture), Move, Hide — then
                                        "More ▾": Background picture, Phone banner, Move picture, Redesign with AI,
                                        Add to gallery, Duplicate, Delete
       an element in it is selected     one quiet tab, "Section: Sponsors ▾", that opens all of the above as a list,
                                        so the element's toolbar is the one in front
     A hidden section has three: Show, Move, Delete. Every data-action is the one it was. */
  function secTabMode() { return !!selectedEl && !groupSel.length; }
  function buildSecToolbar(sec) {
    var hidden = sec.classList.contains('is-hidden-sec');
    var tab = !hidden && secTabMode();
    var main = [], more = [];
    var move = toolGroup('Move', 'Move this section',
      '<button class="icon-only" data-action="move-up" title="Move this section up" aria-label="Move this section up"' + (moveTarget(sec, -1) === undefined ? ' disabled' : '') + '>&#8593;</button>' +
      '<button class="icon-only" data-action="move-down" title="Move this section down" aria-label="Move this section down"' + (moveTarget(sec, 1) === undefined ? ' disabled' : '') + '>&#8595;</button>');
    /* the developer zone is not on every section's pill: it is for developers, under the tools row's ⋯ More, where it
       opens on the section selected (UX-080) */
    var del = '<button class="danger" data-action="delete-section" title="Delete section' + keyTip('delete') + '">' + (hidden ? 'Delete' : 'Delete section') + '</button>';
    if (hidden) {
      main.push('<button data-action="toggle-hide" title="Show this section on the site again">Show</button>', move, del);
    } else {
      main.push('<button data-action="add-section" title="Add a section below this one">Add section below</button>');
      if (repeatItems(sec).some(function (it) { return !recordOf(it); })) main.push('<button data-action="add-item" title="Add another item to this section">Add item</button>');
      /* a list the wizard left empty: its first item, from the design's own model (NU-018) */
      else if (listModelOf(sec) && !listModelOf(sec).list.children.length) main.push('<button data-action="add-first-item" title="Add an item to this section">Add item</button>');
      /* its own background and spacing, each one click in a small pop-up (sectionLook below); never on ETB2B's top
         bar, footer or the banner */
      var looks = lookOffered(sec);
      if (looks) main.push(
        '<button data-action="section-look-bg" aria-haspopup="true" aria-expanded="' + lookOpen(sec, 'bg') + '" title="Give this section another background from the site’s own colours">Background</button>' +
          '<button data-action="section-look-space" aria-haspopup="true" aria-expanded="' + lookOpen(sec, 'space') + '" title="More or less space above and below this section">Spacing</button>');
      /* the picture behind it: among the first where the section has no Background of its own (the banner) */
      if (canvas.backgroundHost(sec) || bannerImg(sec) || emptyBannerSpot(sec)) (looks ? more : main).push('<button data-action="section-background" title="' +
        (emptyBannerSpot(sec) ? 'Put a picture behind the banner' : 'Change the picture behind this section') + '">Background picture</button>');
      if (phoneBannerFor(sec)) more.push('<button data-action="phone-banner" title="A banner of its own for phones: made by ETB2B AI from this one, or uploaded">Phone banner</button>');
      /* a real template's banner picture is an <img> under its words: moved in its frame from here */
      if (!canvas.backgroundHost(sec) && canMoveInFrame(bannerImg(sec))) more.push('<button data-action="banner-move" title="Move the banner picture in its frame: drag it to choose the part that shows">Move the banner picture in its frame</button>');
      main.push(move);
      main.push('<button data-action="toggle-hide" title="Keep this section but leave it off the site">Hide</button>');
      if (canvas.canRedesign(sec)) more.push('<button data-action="redesign-section" title="Have the AI design this section again, keeping its content">&#10024; Redesign with AI</button>');
      if (canAddToGallery(sec)) more.push('<button data-action="gallery-add" title="Save this section’s design to the template gallery, where anyone on the team can add it to another site">Add to gallery</button>');
      more.push('<button data-action="duplicate-section" title="Duplicate section' + (pinnedSection(sec) ? '' : keyTip('duplicate')) + '">Duplicate section</button>');
      more.push(del);
      /* what is hidden inside it (hideElement): counted on the pill, listed under More with a "Show" each */
      var hiddenEls = hiddenListItems(sec);
      if (hiddenEls.length) {
        if (!tab) main.push('<button data-action="hidden-elements" aria-haspopup="true" title="Things hidden in this section: open the list to show one again">Hidden (' + (hiddenEls.length - 1) + ')</button>');
        more = more.concat(hiddenEls);
      }
    }
    secToolbar.classList.remove('has-more-open');
    secToolbar.classList.toggle('is-tab', tab);
    if (tab) {
      var name = String(sec.getAttribute('data-sec-name') || '').replace(/\s+/g, ' ').trim();
      if (name.length > 30) name = name.slice(0, 29) + '…';
      secToolbar.innerHTML = moreMenu(main.concat(more), 'Section' + (name ? ': ' + escHtml(name) : ''),
        'This section’s actions: add a section below, background, spacing, move, hide, duplicate, delete', 'tpl-sec-tab');
    } else {
      secToolbar.innerHTML = main.join('') + (more.length ? '<span class="tpl-tb-sep"></span>' : '') + moreMenu(more, 'More', 'More actions for this section');
    }
  }

  function isLive(sec) { return !!(canvas && !remounting && sec && sec.isConnected && sec.ownerDocument === canvas.doc); }

  function setSectionHidden(sec, hide) {
    if (editingEl) exitEdit(editingEl);
    if (hide && selectedEl && sec.contains(selectedEl)) clearElementSelection();
    canvas.setHidden(sec, hide);
    commitNow();
    /* a tall section hidden becomes a slim bar, which could end up above what is shown, and "Show" with it (seen in
       a 1280×720 window, 12 Dec 2026): the bar is kept in view, so the way back is where the click was */
    if (hide && activeSectionEl === sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'nearest' });
    if (activeSectionEl === sec) { buildSecToolbar(sec); positionToolbars(); }
  }

  /* where one step up or down takes a section: the section it lands in front of (null: the end of the page), or
     undefined when it cannot go that way — it is first or last, it is pinned, or a pinned section is in the way */
  function moveTarget(sec, dir) {
    var secs = pageSections(), i = secs.indexOf(sec);
    if (i === -1 || (dir < 0 && i === 0)) return undefined;
    var before = dir < 0 ? secs[i - 1] : (secs[i + 2] || null);
    return canvas.canMoveSection(sec, before) ? before : undefined;
  }

  function moveSectionBefore(sec, before) {
    if (editingEl) exitEdit(editingEl);
    if (!canvas.moveSection(sec, before)) return false;
    commitNow();
    if (activeSectionEl === sec) buildSecToolbar(sec);
    canvas.scrollToSection(sec);
    positionToolbars();
    return true;
  }

  function duplicateSection(sec) {
    if (!isLive(sec)) return null;
    if (editingEl) exitEdit(editingEl);
    var copy = canvas.duplicateSection(sec, (sec.getAttribute('data-sec-name') || 'Section') + ' copy');
    commitNow();
    selectSectionOnly(copy);
    canvas.scrollToSection(copy);
    return copy;
  }

  function onSecToolbarClick(e) {
    var btn = e.target.closest('[data-action]');
    if (!btn || !activeSectionEl) return;
    /* while ETB2B AI is applying a change the section's tools wait, like the canvas: a step recorded now would hold
       half of its change, and the section it is rewriting could be hidden or deleted under it (QA, UX-090) */
    if (aiWorking) { busyToast(); return; }
    var action = btn.getAttribute('data-action'), sec = activeSectionEl;
    if (action === 'section-look-bg' || action === 'section-look-space') {
      toggleLookPop(sec, action === 'section-look-bg' ? 'bg' : 'space');
      return;
    }
    closeLookPop();
    if (action === 'hidden-elements') {
      if (!moreOpen(secToolbar)) openMore(secToolbar, e.detail === 0);
    } else if (action === 'show-element') {
      showHiddenElement(sec, Number(btn.getAttribute('data-at')));
    } else if (action === 'duplicate-section') {
      duplicateSection(sec);
    } else if (action === 'toggle-hide') {
      setSectionHidden(sec, !sec.classList.contains('is-hidden-sec'));
    } else if (action === 'delete-section') {
      confirmDeleteSection(sec);
    } else if (action === 'add-section') {
      host.pickSection(sec);
    } else if (action === 'add-item') {
      selectNewItem(addRepeatItem(sec));
    } else if (action === 'add-first-item') {
      addFirstItem(sec);
    } else if (action === 'redesign-section') {
      openRedesignDialog(sec);
    } else if (action === 'gallery-add') {
      openGallerySave(sec);
    } else if (action === 'section-background' && !canvas.backgroundHost(sec) && bannerImg(sec)) {
      replaceBannerPicture(bannerImg(sec));
    } else if (action === 'section-background' && emptyBannerSpot(sec)) {
      addBannerPicture(sec);
    } else if (action === 'section-background') {
      var bgEl = canvas.backgroundHost(sec);
      var PB = window.RevampPhoneBanner, hadPhone = !!(PB && PB.read(sec));
      var wasUrl = bgEl ? (PB ? PB.desktopUrl(bgEl, canvas.win) || canvas.backgroundOf(bgEl) : canvas.backgroundOf(bgEl)) : '';
      /* a new banner picture: its phone version is offered straight away — Phone banner opens with Generate and
         Upload ready (the owner, 13 Nov 2026: "if a different banner is uploaded, it should automatically show the
         option to upload/generate phone banner") */
      var offerPhone = function (url) {
        if (!url || url === wasUrl || !PB) return;
        setTimeout(function () { if (isLive(sec) && phoneBannerFor(sec) && !aiWorking) openPhoneBanner(sec, { fresh: true }); }, 350);
      };
      if (bgEl) openPictureDialog('Background picture', wasUrl, function (url) {
        if (!bgEl.isConnected) return;
        canvas.setBackgroundPicture(bgEl, url); commitNow();
        offerPhone(url);
      }, hadPhone ? 'Picture updated. The phone banner was made for the old picture, so it was removed: make one for this picture.' : undefined);
    } else if (action === 'banner-move') {
      movePictureInFrame(bannerImg(sec));
    } else if (action === 'phone-banner') {
      if (phoneBannerFor(sec)) openPhoneBanner(sec);
    } else if (action === 'move-up' || action === 'move-down') {
      var before = moveTarget(sec, action === 'move-up' ? -1 : 1);
      if (before !== undefined) moveSectionBefore(sec, before);
    }
  }

  /* ---------- a section's own background and spacing ----------
     Two buttons on the section's pill, each opening one small pop-up; a choice is one click, applied at once and one
     Undo step. Background: swatches from the site's own theme (Page, Soft, Brand, and Dark or Light), never a free
     colour, so the words always read; Spacing: Compact, Normal, Roomy. "As designed" (shown as "Picture" where the
     section has one behind it) takes the choice off again. The choice is an attribute on the section (data-rv-bg,
     data-rv-space) and the rules for it are the page's own: templates/_shared/rv-look.js has both, and says what an
     AI redesign does with them (spacing kept, background cleared). Before: a colour could only be asked of ETB2B AI,
     and a gap was a Spacer element. */
  /* sectionLook:begin */
  var lookPop = null, lookFor = null, lookKind = '';
  function lookLib() { return window.RevampLook || null; }
  function lookAttr(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function lookOffered(sec) {
    var L = lookLib();
    return !!(L && canvas && canvas.ensureLookStyle && sec && L.offered(sec) && !sec.classList.contains('is-hidden-sec'));
  }
  function lookOpen(sec, kind) { return !!(lookPop && !lookPop.hidden && lookFor === sec && lookKind === kind); }
  /* the section as it was designed, whatever background it has now: the picture behind it (and the element that
     carries it), and its ground. Read with the choice lifted for the moment; nothing is drawn in between. */
  function lookDesigned(sec) {
    var now = sec.getAttribute('data-rv-bg');
    if (now !== null) sec.removeAttribute('data-rv-bg');
    var host = canvas.backgroundHost(sec);
    /* its ground: its own colour, or what shows through it (the page's) */
    var colour = '', L = lookLib();
    for (var n = sec; n && n.nodeType === 1 && !colour; n = n.parentElement) {
      var c = L.parseColour(canvas.win.getComputedStyle(n).backgroundColor);
      if (c && c[3] > 0.5) colour = 'rgb(' + Math.round(c[0]) + ', ' + Math.round(c[1]) + ', ' + Math.round(c[2]) + ')';
    }
    var out = { host: host, picture: host ? canvas.backgroundOf(host) : '', colour: colour || '#ffffff' };
    if (now !== null) sec.setAttribute('data-rv-bg', now);
    return out;
  }
  /* what the page's theme offers: its own grounds (an AI-designed site), a brand colour, light or dark */
  function lookPage() {
    var L = lookLib(), body = canvas.doc.body, cs = canvas.win.getComputedStyle(body);
    function v(name) { return cs.getPropertyValue(name).trim(); }
    var ground = L.parseColour(cs.backgroundColor);
    var dark = body.getAttribute('data-rv-mode') === 'dark' || (body.getAttribute('data-rv-mode') !== 'light' && !!ground && ground[3] > 0.5 && L.luminance(ground) < 0.2);
    return { themed: !!v('--rv-bg'), brand: !!(v('--rv-theme-fill') || v('--theme-color')), dark: dark };
  }
  /* the ground and the words of each swatch as this page's theme makes them, read from the page's own rules */
  function lookSwatchColours(ids) {
    var out = {}, probe = canvas.doc.createElement('i');
    probe.setAttribute('data-rv-editor', '');
    probe.setAttribute('data-rv-section', 'rv-look-probe');
    probe.style.display = 'none';
    canvas.doc.body.appendChild(probe);
    ids.forEach(function (id) {
      probe.setAttribute('data-rv-bg', id);
      var cs = canvas.win.getComputedStyle(probe);
      out[id] = { ground: cs.backgroundColor, text: cs.color };
    });
    probe.remove();
    return out;
  }
  function lookButton(value, label, on, chip) {
    return '<button type="button" class="tpl-look-opt' + (on ? ' is-on' : '') + '" data-look="' + lookAttr(value) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      (chip || '') + '<span class="tpl-look-name">' + escHtml(label) + '</span></button>';
  }
  function renderLookPop() {
    var L = lookLib(), sec = lookFor;
    if (!L || !lookPop || !sec) return;
    var html;
    if (lookKind === 'bg') {
      var now = L.backgroundOf(sec), designed = lookDesigned(sec);
      var choices = L.backgroundChoices(lookPage());
      var colours = lookSwatchColours(choices.map(function (c) { return c.id; }));
      var first = designed.picture
        ? '<span class="tpl-look-chip is-picture" style="background-image:url(&quot;' + lookAttr(designed.picture.replace(/"/g, '%22')) + '&quot;)"></span>'
        : '<span class="tpl-look-chip is-designed" style="background-color:' + lookAttr(designed.colour) + '"></span>';
      html = '<h4 id="tpl-look-title">Background</h4><div class="tpl-look-list" role="group" aria-labelledby="tpl-look-title">' +
        lookButton('', designed.picture ? 'Picture' : 'As designed', !now, first) +
        choices.map(function (c) {
          var col = colours[c.id];
          return lookButton(c.id, c.label, now === c.id,
            '<span class="tpl-look-chip" style="background-color:' + lookAttr(col.ground) + ';color:' + lookAttr(col.text) + '" aria-hidden="true">Aa</span>');
        }).join('') + '</div>';
    } else {
      var space = L.spacingOf(sec);
      html = '<h4 id="tpl-look-title">Spacing</h4><div class="tpl-look-list is-space" role="group" aria-labelledby="tpl-look-title">' +
        L.spacingChoices().map(function (c) {
          return lookButton(c.id, c.label, space === c.id, '<span class="tpl-look-gap is-' + c.id + '" aria-hidden="true"><i></i></span>');
        }).join('') + '</div>' +
        '<div class="tpl-pop-acts">' + lookButton('', 'As designed', !space, '') + '</div>';
    }
    lookPop.innerHTML = html;
  }
  function positionLookPop() {
    if (!lookPop || lookPop.hidden) return;
    if (!lookFor || !lookFor.isConnected || lookFor !== activeSectionEl || secToolbar.hidden || aiWorking) { closeLookPop(); return; }
    var fr = frame.getBoundingClientRect(), bar = secToolbar.getBoundingClientRect();
    var btn = secToolbar.querySelector('[data-action="section-look-' + lookKind + '"]');
    // an element is selected: Background and Spacing were chosen in the tab's menu, now closed; the pop-up hangs from the tab
    var at = (btn && btn.offsetParent ? btn : secToolbar).getBoundingClientRect();
    var w = lookPop.offsetWidth, h = lookPop.offsetHeight;
    var top = bar.bottom - fr.top + 6;
    if (top + h > fr.height - 4) top = Math.max(4, bar.top - fr.top - h - 6);       // no room below the pill: above it
    place(lookPop, { left: Math.max(6, Math.min(at.left - fr.left, fr.width - w - 6)), top: top });
  }
  function closeLookPop(refocus) {
    if (!lookPop || lookPop.hidden) return;
    var sec = lookFor, kind = lookKind;
    lookPop.hidden = true; lookFor = null; lookKind = '';
    if (sec && sec === activeSectionEl && secToolbar && !secToolbar.hidden) {
      var btn = secToolbar.querySelector('[data-action="section-look-' + kind + '"]');
      if (btn) { btn.setAttribute('aria-expanded', 'false'); if (refocus) (btn.offsetParent ? btn : secToolbar.querySelector('[data-more]') || btn).focus(); }
    }
  }
  function toggleLookPop(sec, kind) {
    if (lookOpen(sec, kind)) { closeLookPop(); return; }
    if (!lookOffered(sec)) return;
    closeLookPop();
    if (!lookPop) {
      lookPop = document.createElement('div');
      lookPop.id = 'tpl-look-pop';
      lookPop.className = 'tpl-pop tpl-look';
      lookPop.hidden = true;
      frame.appendChild(lookPop);
      lookPop.addEventListener('click', function (e) {
        var opt = e.target.closest('[data-look]');
        if (opt && lookFor) applyLook(lookFor, lookKind, opt.getAttribute('data-look'));
      });
      lookPop.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); closeLookPop(true); } });
      /* a press anywhere else in the editor closes it (one on the page does through the selection: setActiveSection) */
      document.addEventListener('mousedown', function (e) {
        if (!lookPop || lookPop.hidden || lookPop.contains(e.target)) return;
        if (e.target.nodeType === 1 && e.target.closest('[data-action^="section-look-"]')) return;     // its own button: toggleLookPop
        closeLookPop();
      });
    }
    canvas.ensureLookStyle();           // the page's rules for the swatches, read below for their colours
    lookFor = sec; lookKind = kind;
    renderLookPop();
    lookPop.hidden = false;
    var btn = secToolbar.querySelector('[data-action="section-look-' + kind + '"]');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    positionLookPop();
    var on = lookPop.querySelector('.tpl-look-opt.is-on') || lookPop.querySelector('.tpl-look-opt');
    if (on) on.focus();
  }
  /* one click, one Undo step. value '': as designed. */
  function applyLook(sec, kind, value) {
    var L = lookLib();
    if (!L || !isLive(sec) || !lookOffered(sec)) return false;
    if (aiWorking) { busyToast(); return false; }
    if (editingEl) exitEdit(editingEl);
    flush();                            // what was pending stays its own undo step
    canvas.ensureLookStyle();
    if (kind === 'bg') L.setBackground(sec, value, { win: canvas.win, host: value ? lookDesigned(sec).host : null });
    else L.setSpacing(sec, value, { win: canvas.win });
    commitNow();
    if (activeSectionEl === sec) { buildSecToolbar(sec); positionToolbars(); }
    if (lookFor === sec) {
      renderLookPop();
      positionLookPop();
      var on = lookPop.querySelector('.tpl-look-opt.is-on');
      if (on) on.focus();
    }
    return true;
  }
  /* sectionLook:end */

  function confirmDeleteSection(sec) {
    var name = sec.getAttribute('data-sec-name') || 'this section';
    var actions = [
      { label: 'Cancel', kind: 'secondary', autofocus: true },
      /* asked before ETB2B AI began applying a change (it was still thinking): the dialog stays until it is done */
      { label: 'Delete', kind: 'danger', onClick: function () {
        if (aiWorking) { busyToast(); return false; }
        if (!sec.isConnected) return;
        deselect();
        var autoKind = sec.getAttribute('data-rv-auto');
        canvas.removeSection(sec);
        if (autoKind && !canvas.doc.querySelector('[data-rv-auto="' + autoKind + '"]')) {
          // taken away on purpose: the records of this kind do not bring the section back (ensureAutoSections)
          var off = canvas.doc.createElement('template');
          off.setAttribute('data-rv-auto-off', autoKind);
          canvas.contentRoot().appendChild(off);
        }
        commitNow();
        offerUndo('"' + name + '" deleted.');
      } }
    ];
    if (!sec.classList.contains('is-hidden-sec')) {
      actions.unshift({ label: 'Hide instead', kind: 'ghost', aside: true, onClick: function () {
        if (aiWorking) { busyToast(); return false; }
        if (!sec.isConnected) return;
        setSectionHidden(sec, true);
        offerUndo('"' + name + '" is hidden. It is not shown on the site.');
      } });
    }
    host.openDialog({
      title: 'Delete "' + name + '"?',
      bodyHtml: '<p>Its text and pictures are removed from the site. You can undo this until you leave the editor.</p>',
      actions: actions
    });
  }

  /* ---------- sections, for the page's side panels ----------
     The Layers panel, the section picker and the Add panel in custom_editor.html work on the site through these;
     each one goes the same way as its button on the section pill. */
  function boundSource(type, html) {
    var map = (canvas.template.content || {}).map || [];
    if (map.some(function (m) { return m.section === type && window.RevampDraw && RevampDraw.MAP_SOURCES[m.from]; })) return true;
    var m = /data-rv-repeat-template="([^"]+)"/.exec(html || '');
    return !!(m && GENERIC_REPEAT_SOURCES[m[1]]);
  }

  function listSections() {
    if (!canvas || remounting) return [];
    return pageSections().map(function (sec) {
      var type = sec.getAttribute('data-rv-section');
      var marker = sec.querySelector('[data-rv-repeat-template]');
      return {
        el: sec, key: sec.getAttribute('data-rv-key'), type: type,
        name: sec.getAttribute('data-sec-name') || type,
        hidden: sec.classList.contains('is-hidden-sec'),
        pinned: !!canvas.pinned(sec),
        canMoveUp: moveTarget(sec, -1) !== undefined, canMoveDown: moveTarget(sec, 1) !== undefined,
        bound: boundSource(type, marker ? marker.outerHTML : ''),      // fed from the event's Content tabs
        current: sec === activeSectionEl
      };
    });
  }

  /* The site's own sections that can be put on the page again. An imported page is one section holding the whole
     design, which is not something to add twice. A section fed from the Content tabs that is already on the page
     is marked onPage: a second one could only show the same records again. */
  function librarySections() {
    if (!canvas || remounting || /^imported-/.test(templateId || '')) return [];
    var onPage = {};
    canvas.sections().forEach(function (sec) { onPage[sec.getAttribute('data-rv-section')] = 1; });
    return canvas.library().map(function (it) {
      /* the top bar, the banner and the footer are one of each: a second top bar landed above the footer with the
         same id (closing round, 5 Dec 2026) */
      var single = it.id === 'nav' || it.id === 'hero' || it.id === 'footer';
      return { id: it.id, name: it.name, snippet: it.snippet, single: single, onPage: !!onPage[it.id] && (single ? true : boundSource(it.id, it.html)) };
    });
  }

  function selectSection(sec) {
    if (!isLive(sec)) return;
    // a section of another page (the chat's reference, a link to it): that page first
    if (pagesLib() && sitePages().length && !onShownPage(sec)) {
      var on = pagesLib().pageOfElement(sec);
      if (on !== '*') showPage(on);
    }
    selectSectionOnly(sec);
    canvas.scrollToSection(sec);
  }

  // toIndex: the place the section should have in listSections() once it has moved
  function moveSection(sec, toIndex) {
    if (!isLive(sec)) return false;
    var others = pageSections().filter(function (s) { return s !== sec; });
    /* past the last section of the page shown: in front of whatever followed it (the footer, another page's sections) */
    var before = others[toIndex] || null;
    if (!before && others.length) {
      var all = canvas.sections(), last = all.indexOf(others[others.length - 1]);
      for (var i = last + 1; i < all.length && !before; i++) if (all[i] !== sec) before = all[i];
    }
    return moveSectionBefore(sec, before);
  }

  function setHidden(sec, hide) {
    if (!isLive(sec) || sec.classList.contains('is-hidden-sec') === !!hide) return;
    setSectionHidden(sec, !!hide);
  }

  function deleteSection(sec) { if (isLive(sec)) confirmDeleteSection(sec); }

  function renameSection(sec, name) {
    name = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!isLive(sec) || !name || name === sec.getAttribute('data-sec-name')) return false;
    sec.setAttribute('data-sec-name', name);
    commitNow();
    return true;
  }

  /* The section in the middle of what the person is looking at, for "Add section" with nothing selected: the new
     section goes below it. Before (user test, 5 Dec 2026) it went to the end of the page and was then moved up one
     place a click, up to 14 clicks. Never below the footer (the section above it then); null when it cannot be told
     (the page's end is used). */
  function sectionInView() {
    if (!canvas || remounting || !canvas.doc) return null;
    try {
      var win = canvas.doc.defaultView, fr = win.frameElement ? win.frameElement.getBoundingClientRect() : { top: 0 };
      var top = Math.max(0, -fr.top), bottom = Math.min(win.innerHeight, window.innerHeight - fr.top);
      if (!(bottom > top)) return null;
      var mid = (top + bottom) / 2, secs = canvas.sections().filter(function (sec) { return isLive(sec) && !sec.classList.contains('is-hidden-sec'); });
      var hit = null;
      secs.forEach(function (sec) { var r = sec.getBoundingClientRect(); if (r.height > 0 && r.top <= mid && r.bottom >= mid) hit = sec; });
      if (!hit) return null;
      if (hit.getAttribute('data-rv-section') === 'footer') {
        var at = secs.indexOf(hit);
        hit = at > 0 ? secs[at - 1] : null;
      }
      return hit;
    } catch (e) { return null; }
  }

  /* ---------- "+ Add section" on the page itself ----------
     The owner, 12 Dec 2026: "not easy for a no-code user… no options to add section". A section was added only from
     the small "Add section" above the page. Now a thin line with a round "+" and the words "Add section" shows
     between two sections when the pointer is near where they meet; a click opens Add section with the new section
     going exactly there (host.pickSection(after): the dialog's "It is added below …").

     Where they are kept: in #frame, the editor's own page, beside the two pills — never in the canvas's document.
     So nothing of them can be in canvas.snapshot() (the content column's own elements), in canvas.serialize() (the
     canvas's document), in a saved page, the preview or the published site, and drawing them is no undo step
     (functions/lib/editor-add-section.test.js pins this). They are placed with the pills (positionToolbars), from
     the sections' places on screen.

     Which gaps: between every two sections of the page shown that follow each other, hidden ones too (a slim bar in
     the editor). Not above the first section or below the last (the top bar, the footer); not between the top bar
     and the banner, which sits right under it; not where the design keeps a section at the page's start or end
     (canvas.pinned): the new section would be pulled past it (canvas.insertSection), not put where the "+" was.

     Seen: near the pointer (onAddGapPointer; ADD_GAP_NEAR px either side of the meeting line), under the pointer
     itself, and with the keyboard's focus on it — each is a real <button>, so Tab reaches the ones in view and Enter
     opens the dialog. Where there is no pointer to bring near (a touch screen) they are always there, smaller
     (custom_editor.html, .tpl-add-gap). Not while ETB2B AI is changing the page, and not while a text is typed in. */
  var ADD_GAP_NEAR = 26;
  var addGapLayer = null, addGapBtns = [], addGapSpots = [], addGapNear = null;
  function addGapPairs() {
    var secs = pageSections().filter(function (sec) { return isLive(sec) && sec.getBoundingClientRect().height > 0; });
    var pairs = [];
    for (var i = 0; i + 1 < secs.length; i++) {
      var a = secs[i], b = secs[i + 1];
      if (canvas.pinned(a) === 'end' || canvas.pinned(b) === 'start') continue;
      var ta = a.getAttribute('data-rv-section'), tb = b.getAttribute('data-rv-section');
      if ((ta === 'nav' || a.hasAttribute('data-rv-etnav')) && (tb === 'hero' || b.classList.contains('hero-root'))) continue;
      pairs.push({ after: a, before: b });
    }
    return pairs;
  }
  function buildAddGapLayer() {
    addGapLayer = document.createElement('div');
    addGapLayer.className = 'tpl-add-gaps';
    addGapLayer.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.tpl-add-gap') : null;
      if (!btn || !isLive(btn.__after) || aiWorking) return;
      host.pickSection(btn.__after);
    });
    frame.appendChild(addGapLayer);
    /* the pointer went from the page onto the "+" itself: it stays; anywhere else in the editor: it goes */
    document.addEventListener('mousemove', function (e) {
      if (!addGapNear) return;
      var t = e.target && e.target.nodeType === 1 ? e.target : null;
      if (t && t.closest('.tpl-add-gap')) return;
      setAddGapNear(null);
    });
  }
  function setAddGapNear(btn) {
    if (addGapNear === btn) return;
    if (addGapNear) addGapNear.classList.remove('is-near');
    addGapNear = btn && btn.isConnected && !btn.hidden ? btn : null;
    if (addGapNear) addGapNear.classList.add('is-near');
  }
  function placeAddGaps() {
    if (!frame) return;
    var off = !canvas || remounting || aiWorking || !!editingEl || !host || !host.pickSection;
    if (off && !addGapLayer) return;
    if (!addGapLayer) buildAddGapLayer();
    if (addGapLayer.parentNode !== frame) frame.appendChild(addGapLayer);
    var pairs = [];
    if (!off) { try { pairs = addGapPairs(); } catch (e) { pairs = []; } }
    addGapSpots = [];
    var fr = frame.getBoundingClientRect(), used = 0;
    var nearAfter = addGapNear ? addGapNear.__after : null;      // the page scrolled under a still pointer: its "+" goes with its gap
    pairs.forEach(function (pair) {
      var a = canvas.screenRect(pair.after), b = canvas.screenRect(pair.before);
      /* where they meet: the top of the lower one (the upper one may be a bar that stays at the top of the window) */
      var y = Math.abs(b.top - a.bottom) < 40 ? (a.bottom + b.top) / 2 : b.top;
      if (y < fr.top + 24 || y > fr.bottom - 24) return;         // out of view: no button, so Tab never lands on one unseen
      var left = Math.max(b.left, fr.left), right = Math.min(b.right, fr.right);
      if (right - left < 120) return;
      var btn = addGapBtns[used];
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tpl-add-gap';
        btn.innerHTML = '<span class="tpl-add-gap-line" aria-hidden="true"></span><span class="tpl-add-gap-pill"><span class="tpl-add-gap-plus" aria-hidden="true">+</span>Add section</span>';
        addGapBtns.push(btn);
        addGapLayer.appendChild(btn);
      }
      used++;
      btn.hidden = false;
      btn.__after = pair.after;
      var name = pair.after.getAttribute('data-sec-name') || '';
      var label = name ? 'Add a section below “' + name + '”' : 'Add a section here';
      if (btn.getAttribute('aria-label') !== label) { btn.setAttribute('aria-label', label); btn.title = label; }
      btn.style.left = Math.round(left - fr.left) + 'px';
      btn.style.width = Math.round(right - left) + 'px';
      btn.style.top = Math.round(y - fr.top) + 'px';
      /* the meeting line as the canvas's own pointer events give it (the canvas may be drawn smaller than it is) */
      var rb = pair.before.getBoundingClientRect(), ra = pair.after.getBoundingClientRect();
      addGapSpots.push({ btn: btn, y: Math.abs(rb.top - ra.bottom) < 40 ? (ra.bottom + rb.top) / 2 : rb.top });
    });
    for (var i = used; i < addGapBtns.length; i++) {
      /* one that had the keyboard's focus and is gone (the page scrolled, its section was taken away): the page gets it */
      if (document.activeElement === addGapBtns[i]) addGapBtns[i].blur();
      addGapBtns[i].hidden = true;
      addGapBtns[i].__after = null;
    }
    if (addGapNear && (addGapNear.hidden || addGapNear.__after !== nearAfter)) {
      setAddGapNear(addGapBtns.filter(function (b) { return !b.hidden && b.__after === nearAfter; })[0] || null);
    }
  }
  var addGapPlacedAt = 0;
  function onAddGapPointer(e) {
    /* the page's own layout moves without telling anyone (a picture arrives, a font): where the sections meet is
       read again as the pointer moves, a few times a second */
    var now = Date.now();
    if (now - addGapPlacedAt > 250) { addGapPlacedAt = now; placeAddGaps(); }
    if (!addGapSpots.length || e.buttons) { if (addGapNear) setAddGapNear(null); return; }
    var best = null, dist = ADD_GAP_NEAR;
    addGapSpots.forEach(function (spot) {
      var d = Math.abs(e.clientY - spot.y);
      if (d <= dist) { dist = d; best = spot.btn; }
    });
    setAddGapNear(best);
  }

  /* spec: { libraryId } — one of the site's own sections — or { name, html } — one of the editor's generic
     designs. Goes after afterEl, else after the active section, else at the end of the page. */
  /* whether the page shows the records of a kind in a list already (Add section offers such a section once) */
  function recordSectionOnPage(kind) {
    return !!(canvas && canvas.doc && canvas.doc.querySelector('[data-rv-repeat-template="' + kind + '"], [data-rv-auto="' + kind + '"]'));
  }
  /* the sections Add section offers for records that never bring one by themselves: [{ kind, name, about, onPage }]
     (none on an imported site, which shows its own copy of everything) */
  function recordSections() {
    if (!canvas || remounting || /^imported-/.test(canvas.template.id || '')) return [];
    return Object.keys(RevampRecords.OPTIONAL).filter(function (kind) { return AUTO_SECTIONS[kind]; }).map(function (kind) {
      return { kind: kind, name: AUTO_SECTIONS[kind].name, onPage: recordSectionOnPage(kind),
        about: 'Quotes from ' + RevampRecords.TABS[kind].label + ', as cards. It follows that list by itself.' };
    });
  }
  function insertSection(spec, afterEl) {
    if (!canvas || remounting || !spec) return null;
    if (editingEl) exitEdit(editingEl);
    var el, name;
    if (spec.libraryId) {
      var item = canvas.library().filter(function (it) { return it.id === spec.libraryId; })[0];
      if (!item) { showToast('That section is not part of this site’s design, so it could not be added.', { kind: 'error' }); return null; }
      el = canvas.createLibrarySection(item.id);
      name = item.name;
    } else if (spec.gallery) {
      el = galleryElement(spec.gallery);
      if (!el) { showToast('This section was made for sites of another design, so it could not be added here.', { kind: 'error' }); return null; }
      name = spec.gallery.name;
    } else {
      /* A design for something the event keeps records of (speakers, agenda, partners…) is added as the
         section that shows those records, unless the page has one already: a sample with invented people
         in it would stay blank of the event's own. */
      /* spec.records names the kind itself ("What people say": the event's testimonials) */
      var recordKind = spec.plain || /^imported-/.test(canvas.template.id || '') ? '' : (spec.records && AUTO_SECTIONS[spec.records] ? spec.records : kindForName(spec.name));
      /* a section added by hand only, already on the page: a second one could only repeat the same records */
      if (recordKind && RevampRecords.OPTIONAL[recordKind] && recordSectionOnPage(recordKind)) {
        showToast('"' + AUTO_SECTIONS[recordKind].name + '" is already on your site: it shows everything in ' + RevampRecords.TABS[recordKind].label + '.');
        return null;
      }
      if (recordKind && !canvas.doc.querySelector('[data-rv-repeat-template="' + recordKind + '"], [data-rv-auto="' + recordKind + '"]')) {
        Array.prototype.forEach.call(canvas.doc.querySelectorAll('template[data-rv-auto-off="' + recordKind + '"]'), function (t) { t.remove(); });
        el = createAutoSection(recordKind);
        name = AUTO_SECTIONS[recordKind].name;
        canvas.insertSection(el, isLive(afterEl) ? afterEl : activeSectionEl);
        canvas.retag(el);
        commitNow();
        selectSectionOnly(el);
        canvas.scrollToSection(el);
        showToast('Added "' + name + '". It shows what is entered under Content.');
        drawRecords(false);
        return el;
      }
      el = canvas.createGenericSection(spec.name, spec.html, restoreOpts().siteCss);
      name = spec.name;
    }
    // a ready-made design comes with sample words and empty picture boxes, marked until they are replaced
    var samples = spec.libraryId ? 0 : markPlaceholders(el);
    /* a section from the gallery: its words are another event's, so they are samples too; a list of the event's
       records is drawn from this event's Content instead */
    if (spec.gallery) {
      Array.prototype.forEach.call(el.querySelectorAll('[data-rv-repeat-template] [data-rv-placeholder], [data-rv-repeat-template][data-rv-placeholder], [data-rv-auto] [data-rv-placeholder]'), function (n) { n.removeAttribute('data-rv-placeholder'); });
      // a number or a sign (a list's "1", "2", "→") is the design's, not the other event's words
      Array.prototype.forEach.call(el.querySelectorAll('[data-rv-placeholder]'), function (n) { if (!/[A-Za-z\u00C0-\uFFFF]/.test(n.textContent)) n.removeAttribute('data-rv-placeholder'); });
      samples = el.querySelectorAll('[data-rv-placeholder]').length;
    }
    canvas.insertSection(el, isLive(afterEl) ? afterEl : activeSectionEl);
    if (spec.gallery) {
      if (el.__rvGalleryStyle) { el.after(el.__rvGalleryStyle); delete el.__rvGalleryStyle; }   // saved and moved with it (canvas withStyles)
      canvas.adopt(el);                // ids the page uses already get fresh ones, with their CSS
    }
    commitNow();
    selectSectionOnly(el);
    canvas.scrollToSection(el);
    if (spec.gallery && spec.gallery.records) drawRecords(false);
    showToast('Added "' + name + '"' + (spec.gallery ? ' from the template gallery.' : '.') + (samples ? ' Its ' + (spec.gallery ? 'words from the other event have' : 'sample text has') + ' a dashed amber outline until you write this event’s own over ' + (spec.gallery ? 'them' : 'it') + '.' : ''));
    return el;
  }

  /* ---------- placeholders (UX-081) ----------
     What a ready-made design or a new block brings with it ("A clear overview of what awaits", "New heading", an
     empty picture box) is marked with what it said (data-rv-placeholder), outlined on the canvas (editor-canvas.css)
     and listed before publishing. It stops being one as soon as its words differ or the box shows a picture, by any
     road — typed, ETB2B AI, a paste (editorWords.placeholderLeft); the mark then comes off as the change is recorded
     (settlePlaceholders, in record()). The mark never reaches a published page (api.js EDITOR_ONLY_ATTRS).
     -> how many were marked */
  function markPlaceholders(root) {
    var n = 0;
    var all = [root].concat(Array.prototype.slice.call(root.querySelectorAll('[data-editable]')));
    all.forEach(function (el) {
      var kind = el.getAttribute('data-editable');
      if (kind !== 'text' && kind !== 'button' && kind !== 'image') return;
      if (kind === 'image' ? canvas.pictureOf(el) : !/\S/.test(el.textContent)) return;
      el.setAttribute('data-rv-placeholder', kind === 'image' ? '' : el.textContent.replace(/\s+/g, ' ').trim());
      n++;
    });
    return n;
  }
  /* A real template's samples (TPL-051, NEW-3, NEW-4): another event's copy, figures, cards, quotes and photos that its
     section files mark data-rv-sample, and its banner's own picture, shown until this event's own are entered. Which of
     them are still on the page is decided by the check before publishing's own rule (templates/_shared/rv-samples.js,
     the one functions/lib/site-checks.js reads the saved page with), run here on the page itself: what it finds is
     outlined in amber (data-rv-sample-left: '' for words, 'picture' for a photo, 'banner' for the banner's picture),
     counted, and brought into view by "Show next" — every piece the check lists, by its content, whichever road changed
     the page (typing, ETB2B AI, a paste, Undo), and nothing the check does not list: one line of a two-line heading
     rewritten leaves the other line outlined, as the check still names it (NU-034).
     The banner's picture under the event's banner video, when the video has a still of its own, is no sample: visitors
     get the still in its place, and the check reads the page as served (lib/api.js servedSampleHits). It is left out
     here by the same rule (rv-hero-video-core.js pictureUnderStill), and outlined again once the video or its still is
     gone (heroVideoChanged) — then it is the video's still too (A1-01).
     The mark is the editor's own: in no snapshot and never saved (editor-canvas.js), set again whenever the page changes
     (settlePlaceholders, in record(), and pageChanged), so opening, typing or saving never counts as a change because of
     it. The design's samples are read once per canvas from its untouched copies of the sections (canvas.library()), as
     the check reads the section files. Inside a sample, an earlier editor's marks by whole text (data-rv-placeholder)
     are left to this rule (shownPlaceholders, editor-canvas.css).
     -> how many are marked */
  var SAMPLE_LEFT = 'data-rv-sample-left';
  var DOM_TREE = {
    kids: function (n) { return n.childNodes || []; },
    isEl: function (n) { return !!n && n.nodeType === 1; },
    isText: function (n) { return !!n && n.nodeType === 3; },
    text: function (n) { return n.nodeValue || ''; },
    tag: function (n) { return String(n.tagName || '').toLowerCase(); },
    attr: function (n, name) { return n.getAttribute(name); },
    // as the check reads them (its class attribute, in order)
    classes: function (n) { return String(n.getAttribute('class') || '').split(/\s+/).filter(Boolean); },
    /* the editor's own drawings on the page are no visitor's words either */
    unseen: function (n) {
      if (window.RevampSamples.unseen(n, DOM_TREE)) return true;
      var c = DOM_TREE.classes(n);
      return c.indexOf('ai-prov-badge') !== -1 || c.indexOf('ai-skip-badge') !== -1 || c.indexOf('ai-media-skip-badge') !== -1 ||
        n.hasAttribute('data-rv-form-preview') || n.hasAttribute('data-rv-hv-preview') || n.hasAttribute('data-rv-ai-mark') || n.hasAttribute('data-rv-ed-note');
    }
  };
  var designSamplesOf = null, designSamplesKept = null;
  function designSamples() {
    if (!canvas || !canvas.library || !window.RevampSamples || /^(gen|imported)-/.test(templateId || '')) return null;
    if (designSamplesOf === canvas) return designSamplesKept;
    var out = { texts: [], srcs: [], wholes: [], instructions: [] };
    canvas.library().forEach(function (s) {
      if (!/data-rv-sample|data-rv-media="bg-image"/.test(String(s.html))) return;
      var box = canvas.doc.createElement('template');
      box.innerHTML = s.html;
      RevampSamples.learn(box.content, DOM_TREE, out);
    });
    designSamplesOf = canvas; designSamplesKept = out;
    return out;
  }
  /* the banner picture no visitor sees: the event's banner video has a still of its own, which takes its place */
  function bannerUnderStill(doc) {
    var core = window.RevampHeroVideoCore;
    if (!heroVideo || !core || typeof core.pictureUnderStill !== 'function') return null;
    try { return core.pictureUnderStill(doc, heroVideo); } catch (err) { return null; }
  }
  function markTemplateSamples() {
    var doc = canvas && canvas.doc;
    if (!doc || !doc.body) return 0;
    var samples = designSamples(), found = [];
    if (samples) {
      var underStill = bannerUnderStill(doc);
      RevampSamples.find(doc.body, samples, DOM_TREE, function (h) {
        if (found.indexOf(h.node) !== -1 || (h.banner && h.node === underStill)) return;
        found.push(h.node);
        var kind = h.banner ? 'banner' : h.picture ? 'picture' : '';
        if (h.node.getAttribute(SAMPLE_LEFT) !== kind) h.node.setAttribute(SAMPLE_LEFT, kind);
      });
    }
    Array.prototype.forEach.call(doc.querySelectorAll('[' + SAMPLE_LEFT + ']'), function (el) { if (found.indexOf(el) === -1) el.removeAttribute(SAMPLE_LEFT); });
    return found.length;
  }
  /* an element whose amber outline the person sees: the check's samples, and what an added section or block came with
     (never an earlier editor's mark inside one of the design's samples, which the check's rule decides) */
  function markShown(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute(SAMPLE_LEFT)) return true;
    return el.hasAttribute('data-rv-placeholder') && !el.closest('[data-rv-sample]');
  }
  function settlePlaceholders() {
    if (!canvas || !canvas.doc) return;
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-placeholder]'), function (el) {
      if (!editorWords.placeholderLeft(el.getAttribute('data-editable'), el.getAttribute('data-rv-placeholder'), el.textContent, !!canvas.pictureOf(el))) {
        el.removeAttribute('data-rv-placeholder');
      }
    });
    markTemplateSamples();
  }
  // the ones still on the site, in page order: a hidden section is not saved, so it never goes live
  function shownPlaceholders() {
    if (!canvas || remounting || !canvas.doc) return [];
    return Array.prototype.filter.call(canvas.doc.querySelectorAll('[data-rv-placeholder], [' + SAMPLE_LEFT + ']'), function (el) {
      if (el.closest('.is-hidden-sec') || !markShown(el)) return false;
      if (el.hasAttribute(SAMPLE_LEFT)) return true;
      return editorWords.placeholderLeft(el.getAttribute('data-editable'), el.getAttribute('data-rv-placeholder'), el.textContent, !!canvas.pictureOf(el));
    });
  }
  // what one of them is: 'banner' (the banner's own picture), 'picture' (another event's photo), 'box' (an empty picture box) or 'text'
  function sampleKind(el) {
    if (el.hasAttribute(SAMPLE_LEFT)) return el.getAttribute(SAMPLE_LEFT) || 'text';
    return el.getAttribute('data-editable') === 'image' ? 'box' : 'text';
  }
  /* the first one brought into view and selected — on its own page, in the manual editor (as revealLogoUnit) */
  function showPlaceholders() {
    var first = shownPlaceholders()[0];
    if (first) revealPlaceholder(first);
  }
  function revealPlaceholder(el) {
    function go() {
      if (!el.isConnected) return;
      var sec = el.closest('[data-rv-section]');
      if (sec && pagesLib() && sitePages().length && !onShownPage(sec)) {
        var on = pagesLib().pageOfElement(sec);
        if (on !== '*') showPage(on);
      }
      revealElement(el);
      /* the banner's picture lies under its words, where no click reaches it: its section's menu changes it (ED-058) */
      if (sampleKind(el) === 'banner') showToast(BANNER_SAMPLE_HOW, { duration: 8000 });
    }
    var aiMode = window.RevampEditorMode;
    if (aiMode && aiMode.mode && aiMode.mode() === 'ai') { aiMode.setMode('manual'); setTimeout(go, 120); } else go();
  }
  var BANNER_SAMPLE_HOW = 'The banner still shows the design’s sample picture, from another event. Replace it: Background picture, in the banner’s menu.';
  /* How many of the design's samples are still on the site (NU-009: the legend above the page, the steps in Help):
     -> { words, pictures (empty picture boxes), photos (another event's pictures: the banner's among them), banner
          (1 while the banner shows the design's own picture), total } */
  function samplesLeft() {
    var out = { words: 0, pictures: 0, photos: 0, banner: 0, total: 0 };
    shownPlaceholders().forEach(function (el) {
      var k = sampleKind(el);
      out.total++;
      if (k === 'text') out.words++;
      else if (k === 'box') out.pictures++;
      else { out.photos++; if (k === 'banner') out.banner++; }
    });
    return out;
  }
  /* the legend's "Show next": each press brings the next sample left into view and selects it, round again at the end */
  var sampleCursor = -1;
  function showNextSample() {
    if (!canvas || remounting) return false;
    flush();
    settlePlaceholders();
    var left = shownPlaceholders();
    if (!left.length) return false;
    sampleCursor = (sampleCursor + 1) % left.length;
    revealPlaceholder(left[sampleCursor]);
    return true;
  }

  /* ---------- the dashed amber outline, said where it is seen (NU-009) ----------
     A text or picture box still holding the design's sample (data-rv-placeholder) was outlined in amber with nothing
     to say what that meant: the newcomer took it for "you can edit this". Pointed at, it now says so in a small tag
     over it (under it while it is selected, its toolbar being above), drawn in #frame's own coordinates like the
     toolbars and never part of the page. The legend above the page counts them (editor-start.js). */
  var SAMPLE_TAG_WORDS = {
    text: 'Sample text from the design — type your event’s own over it',
    box: 'Sample picture from the design — replace it with your event’s own',
    picture: 'Another event’s picture, from the design — replace it with your event’s own',
    banner: 'The design’s sample picture, from another event — replace it: Background picture, in the banner’s menu'
  };
  var sampleTag = null, sampleTagEl = null;
  function buildSampleTag() {
    sampleTag = document.createElement('div');
    sampleTag.className = 'tpl-sample-tag';
    sampleTag.setAttribute('aria-hidden', 'true');
    sampleTag.hidden = true;
    frame.appendChild(sampleTag);
  }
  function placeSampleTag() {
    var el = sampleTagEl;
    if (!sampleTag) return;
    if (!el || !canvas || remounting || aiWorking || !el.isConnected || el === editingEl || !markShown(el) ||
        el.closest('.is-hidden-sec') || !canvas.inView(el)) { sampleTag.hidden = true; return; }
    var fr = frame.getBoundingClientRect(), r = canvas.screenRect(el);
    sampleTag.textContent = SAMPLE_TAG_WORDS[sampleKind(el)] || SAMPLE_TAG_WORDS.text;
    sampleTag.hidden = false;
    var w = sampleTag.offsetWidth, h = sampleTag.offsetHeight;
    var above = r.top - fr.top - h - 6, below = r.bottom - fr.top + 6;
    var top = el === selectedEl || above < 4 ? below : above;
    if (top + h > fr.height - 4) top = Math.max(4, above);
    sampleTag.style.left = Math.round(Math.max(6, Math.min(r.left - fr.left, fr.width - w - 6))) + 'px';
    sampleTag.style.top = Math.round(top) + 'px';
  }
  function onCanvasHover(e) {
    var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
    var el = t && t.closest ? t.closest('[data-rv-placeholder], [' + SAMPLE_LEFT + ']') : null;
    while (el && !markShown(el)) el = el.parentElement ? el.parentElement.closest('[data-rv-placeholder], [' + SAMPLE_LEFT + ']') : null;
    /* the banner's picture lies under its words and the layer over them: said wherever else the banner is pointed at */
    if (!el && t && t.closest) {
      var sec = t.closest('[data-rv-section]');
      el = sec ? sec.querySelector(':scope > img[' + SAMPLE_LEFT + '="banner"]') : null;
    }
    if (el === sampleTagEl) return;
    sampleTagEl = el;
    placeSampleTag();
  }
  function hideSampleTag() { sampleTagEl = null; if (sampleTag) sampleTag.hidden = true; }

  /* ---------- a section visitors would see with only its heading (NU-018) ----------
     "Key Discussion Points" or "Reasons not to miss" left with no items showed only their heading on the canvas, while
     an empty Gallery said what was missing and where to add it. Such a section now holds a note of the editor's own,
     under its heading: what visitors would see, and two buttons, "+ Add an item" (a card from the design's own model
     list, when the section has one, with its sample words outlined to type over) and "Hide this section". The test is
     the one the check before publishing makes (functions/lib/site-checks.js emptySections: nothing but a heading and a
     short label, no picture, link, button, list, figure or form), read on the page itself. The note is the editor's
     (data-rv-editor, data-rv-ed-note): never saved, in no snapshot (editor-canvas.js nodeHtml), drawn again after every
     change (pageChanged), never tagged for typing (data-ed="none"). */
  var ED_NOTE = 'data-rv-ed-note';
  var BARE_SUBSTANCE = /^(?:img|picture|video|audio|iframe|object|embed|canvas|svg|form|input|select|textarea|table|a|button|details|summary)$/;
  var BARE_SKIP = /^(?:head|script|style|template|noscript|title|textarea|svg|select|iframe|object)$/;
  var BARE_RUNTIME = ['data-rv-form-embed', 'data-rv-hv', 'data-rv-award-cta', 'data-register-cta', 'data-nominate-form', 'data-interest-form', 'data-rv-countdown'];
  var BARE_HIDDEN = ['hidden', 'data-rv-empty', 'data-rv-hidden-empty', 'data-rv-bind-empty', 'data-rv-nav-empty', 'data-rv-editor', 'data-rv-empty-state',
    'data-rv-preview-ribbon', 'data-rv-removed', 'data-rv-form-preview', 'data-rv-hv-preview', 'data-rv-ai-mark', 'data-rv-el-hidden', ED_NOTE];
  var BARE_SHOWN_AT = /^(?:sm|md|lg|xl|2xl):(?:block|flex|grid|inline|inline-block|inline-flex|table|contents|flow-root)$/;
  var BARE_WORDS_MAX = 30;
  function bareClean(s) { return String(s == null ? '' : s).replace(/[\s ]+/g, ' ').trim(); }
  function bareHidden(el) {
    for (var i = 0; i < BARE_HIDDEN.length; i++) if (el.hasAttribute(BARE_HIDDEN[i])) return true;
    var cls = el.classList;
    if (cls.contains('is-hidden-sec') || cls.contains('ai-prov-badge') || cls.contains('ai-skip-badge') || cls.contains('ai-media-skip-badge')) return true;
    if (/(?:^|;)\s*display\s*:\s*none\b/i.test(el.getAttribute('style') || '')) return true;
    if (cls.contains('hidden') && !Array.prototype.some.call(cls, function (c) { return BARE_SHOWN_AT.test(c); })) return true;
    return el.id === 'revamp-register-modal';
  }
  // an element's words, else its label, else a picture's alt (site-checks.js labelOf)
  function bareLabel(el) {
    var parts = [];
    function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) parts.push(c.nodeValue);
        else if (c.nodeType === 1 && !BARE_SKIP.test(c.tagName.toLowerCase()) && !bareHidden(c)) walk(c);
      }
    }
    walk(el);
    var text = bareClean(parts.join(' '));
    if (text) return text;
    text = bareClean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    if (text) return text;
    var img = el.querySelector('img[alt]');
    return img ? bareClean(img.getAttribute('alt')) : '';
  }
  /* -> { heading } when visitors would see the section with nothing in it but its heading ('' when it has none), or
     null when it shows something, is hidden, or is the header or footer */
  function bareSection(sec) {
    var id = sec.getAttribute('data-rv-section') || '';
    if (!id || id === 'nav' || id === 'footer' || sec.closest('header, nav, footer')) return null;
    for (var n = sec; n && n.nodeType === 1; n = n.parentElement) if (bareHidden(n)) return null;
    if (/url\(/i.test(sec.getAttribute('style') || '')) return null;
    var heading = '', words = 0, banner = /^(?:hero|banner)$/i.test(id);
    function shows(el) {
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          var w = bareClean(c.nodeValue);
          if (!w) continue;
          if (/\d/.test(w)) return true;
          words += w.length;
          if (words > BARE_WORDS_MAX) return true;
          continue;
        }
        if (c.nodeType !== 1 || bareHidden(c)) continue;
        var tag = c.tagName.toLowerCase();
        if (BARE_SUBSTANCE.test(tag) || /url\(/i.test(c.getAttribute('style') || '')) return true;
        if (BARE_SKIP.test(tag)) continue;
        for (var i = 0; i < BARE_RUNTIME.length; i++) if (c.hasAttribute(BARE_RUNTIME[i])) return true;
        if (/^h[1-6]$/.test(tag)) {
          var said = bareLabel(c);
          if (said && (heading || banner)) return true;
          if (!heading) heading = said;
          continue;
        }
        if (/^(?:li|dt|dd)$/.test(tag) && bareLabel(c)) return true;
        if (shows(c)) return true;
      }
      return false;
    }
    return shows(sec) ? null : { heading: heading };
  }
  /* the design's own model of the section's list (editor-fill.js keeps it in <template data-rv-pristine="<key>"> beside
     the list it fills, data-rv-list="<key>"), when the wizard left the list empty -> { list, model } or null */
  function listModelOf(sec) {
    var tpls = sec.querySelectorAll('template[data-rv-pristine]');
    for (var i = 0; i < tpls.length; i++) {
      var key = tpls[i].getAttribute('data-rv-pristine') || '';
      var model = tpls[i].content && tpls[i].content.firstElementChild;
      if (!model) continue;
      var lists = sec.querySelectorAll('[data-rv-list]');
      for (var j = 0; j < lists.length; j++) {
        if (lists[j].getAttribute('data-rv-list') === key && !lists[j].closest('[' + ED_NOTE + ']')) return { list: lists[j], model: model };
      }
    }
    return null;
  }
  function noteButton(doc, act, words) {
    var b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('data-rv-ed-act', act);
    b.textContent = words;
    return b;
  }
  function drawEmptyNotes() {
    if (!canvas || remounting || !canvas.doc) return;
    var doc = canvas.doc;
    Array.prototype.forEach.call(doc.querySelectorAll('[' + ED_NOTE + ']'), function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    canvas.sections().forEach(function (sec) {
      if (sec.parentElement && sec.parentElement.closest('[data-rv-section]')) return;
      var bare = bareSection(sec);
      if (!bare) return;
      var model = listModelOf(sec);
      var note = doc.createElement('div');
      note.setAttribute(ED_NOTE, '');
      note.setAttribute('data-rv-editor', '');
      note.setAttribute('data-ed', 'none');
      var say = doc.createElement('p');
      say.textContent = bare.heading
        ? 'Nothing under “' + bare.heading.slice(0, 80) + '” yet: visitors would see only this heading.'
        : 'Nothing in this section yet: visitors would see an empty space.';
      note.appendChild(say);
      var how = doc.createElement('p');
      how.textContent = model ? 'Add an item and type your event’s own words over it, or hide this section.'
        : 'Select it and use Add element, in the tools row, to put words or a picture in it, or hide this section.';
      note.appendChild(how);
      var acts = doc.createElement('p');
      acts.setAttribute('data-rv-ed-acts', '');
      if (model) acts.appendChild(noteButton(doc, 'add-item', '+ Add an item'));
      acts.appendChild(noteButton(doc, 'hide', 'Hide this section'));
      note.appendChild(acts);
      contentBox(sec).appendChild(note);
    });
  }
  /* "+ Add an item": a card from the design's own model, after any the list has; its sample words are outlined to type
     over (markPlaceholders), and its title is selected */
  function addFirstItem(sec) {
    var m = isLive(sec) ? listModelOf(sec) : null;
    if (!m) return null;
    if (editingEl) exitEdit(editingEl);
    var card = canvas.doc.importNode(m.model, true);
    m.list.appendChild(card);
    canvas.adoptElement(card);
    canvas.retag(card);
    markPlaceholders(card);
    clearAiGenerated(sec);
    commitNow();
    selectNewItem(card);
    showToast('Added an item. Its sample words have a dashed amber outline: type your event’s own over them. "+ Add item" on its toolbar adds another.');
    return card;
  }
  function onNoteAction(act, sec) {
    if (!sec || !isLive(sec)) return;
    if (act === 'add-item') { addFirstItem(sec); return; }
    if (act === 'hide') {
      setSectionHidden(sec, true);
      offerUndo('Section hidden: visitors do not see it. It stays here as a slim bar; click it to show it again.');
    }
  }
  /* Before publishing: true when some are left — the person is asked, and go() runs only on "… anyway". */
  function placeholderGate(go) {
    if (!canvas || remounting) return false;
    flush();
    settlePlaceholders();
    var left = shownPlaceholders();
    if (!left.length) return false;
    var n = samplesLeft();
    var sample = (left.filter(function (el) { return sampleKind(el) === 'text'; })[0] || {}).textContent || '';
    var pub = document.getElementById('btn-publish');
    // "Send for approval anyway", without the button's "…" (B06); another event's pictures said apart (NEW-4)
    var words = editorWords.placeholderAsk(n.words, n.pictures, sample, pub ? pub.textContent.replace(/…$/, '') : '', n.photos);
    ask({ title: words.title, text: words.text, actions: [
      { key: 'anyway', label: words.anyway, kind: 'secondary', aside: true },
      /* a way out that is on the screen: the question had only its two answers, and Escape or a click outside were
         the only ways to answer neither (user test, 5 Dec 2026) */
      { key: 'cancel', label: 'Cancel', kind: 'secondary' },
      { key: 'show', label: words.show, kind: 'primary', autofocus: true }
    ] }).then(function (key) {
      if (key === 'show') showPlaceholders();
      else if (key === 'anyway' && typeof go === 'function') go();
    });
    return true;
  }

  /* ---------- Add elements (heading / text / button / image / divider / spacer) ----------
     A block is a plain element of the page with the editor's marker and a neutral class; its CSS is the canvas's
     (ensureBlockStyle). It goes right after the selected element, or at the end of the active section's content
     when only a section is selected; never into a grid's cells or a row of items alike (blockPlace). */
  var BLOCKS = {
    heading: { tag: 'h3', cls: 'rv-block-heading', kind: 'text', text: 'New heading', name: 'heading' },
    text: { tag: 'p', cls: 'rv-block-text', kind: 'text', text: 'Write your text here.', name: 'text' },
    button: { tag: 'a', cls: 'rv-block-button', kind: 'button', text: 'Button', name: 'button' },
    image: { tag: 'img', cls: 'rv-block-image', kind: 'image', name: 'image' },
    divider: { tag: 'hr', cls: 'rv-block-divider', kind: 'block', name: 'divider' },
    spacer: { tag: 'div', cls: 'rv-block-spacer', kind: 'block', name: 'spacer' },
    form: { tag: 'div', cls: 'rv-block-form', kind: 'block', name: 'form' }
  };

  /* ---------- the blocks that do something on the page: countdown, video, venue map, share buttons ----------
     Their markup and rules are templates/_shared/rv-blocks.js (window.RevampBlocks), the same file the published page
     runs; their looks are rv-blocks.css, which the canvas links (editor-canvas.js) and a published page with such a
     block gets (functions/lib/api.js). Each is added in one click and is one block on the canvas
     (data-rv-block="<kind>", data-editable="block": selected, moved, copied and deleted whole).
       countdown  counts to the start date in Basics; the canvas shows the numbers of the moment without changing
                  the page (rv-blocks.js keeps them in a stylesheet of its own), so nothing here is an edit
       video      asks for one thing, a YouTube or Vimeo link, in a box in the block's own toolbar (setVideoLink)
       map        the venue and city from Basics, in Google Maps, with "Get directions"
       share      LinkedIn, X, WhatsApp and Copy link, for the page's own address when a visitor opens it
     The countdown and the map follow Basics afterwards (rv-draw.js drawFacts: here as the editor opens, on the
     server whenever Basics change). What a block is still waiting for is said in its place by rv-blocks.css. */
  var LIVE_BLOCKS = {
    countdown: { name: 'Countdown', said: function (el) {
      return el.getAttribute('data-rv-countdown') ? 'Added a countdown to the event’s start.' : 'Added a countdown. It shows once the event has a date in Basics.';
    } },
    video: { name: 'Video', said: function () { return 'Added a video. Paste its YouTube or Vimeo link in the box.'; } },
    map: { name: 'Venue map', said: function (el) {
      var place = el.getAttribute('data-rv-map');
      return place ? 'Added a map of ' + place + '.' : 'Added a venue map. It shows once the event has a venue in Basics.';
    } },
    share: { name: 'Share buttons', said: function () { return 'Added share buttons.'; } }
  };
  function liveBlockName(el) {
    var kind = el && el.getAttribute ? el.getAttribute('data-rv-block') : '';
    return kind && LIVE_BLOCKS[kind] ? LIVE_BLOCKS[kind].name : '';
  }
  function addLiveBlock(kind, sec) {
    var lib = window.RevampBlocks;
    if (!lib) return null;
    if (editingEl) exitEdit(editingEl);
    var holder = canvas.doc.createElement('div');
    holder.innerHTML = lib.html(kind, { event: currentEvent || {} });
    var node = holder.firstElementChild;
    if (!node) return null;
    node.setAttribute('data-editable', 'block');
    var at = sec === activeSectionEl ? blockAnchor(sec) : null;
    if (at) at.after(node); else contentBox(sec).appendChild(node);
    clearAiGenerated(node);
    commitNow();
    selectElement(node);
    node.scrollIntoView({ block: 'nearest' });
    repositionToolbars();
    showToast(LIVE_BLOCKS[kind].said(node));
    // the one thing a video asks for: the box is ready to be pasted into
    if (kind === 'video') setTimeout(function () { var box = videoBox(); if (box && selectedEl === node) box.focus(); }, 80);
    return node;
  }
  function videoBox() { return selToolbar ? selToolbar.querySelector('[data-video-link]') : null; }
  /* The link in a video block's box becomes its player (YouTube from youtube-nocookie.com, or Vimeo). A link that
     is neither says so and changes nothing. One undo step. */
  function setVideoLink(el, link) {
    var lib = window.RevampBlocks, box = videoBox();
    if (!lib || !el || !el.isConnected || el.getAttribute('data-rv-block') !== 'video') return false;
    if (aiWorking) { busyToast(); return false; }
    link = String(link == null ? '' : link).trim();
    if (!link) { showToast('Paste a YouTube or Vimeo link in the box first.'); if (box) box.focus(); return false; }
    var player = lib.videoPlayer(link, window.RevampFill && RevampFill.videoInfo);
    if (!player) {
      showToast(lib.VIDEO_WRONG, { kind: 'error' });
      if (box) { box.setAttribute('aria-invalid', 'true'); box.focus(); box.select(); }
      return false;
    }
    if (el.getAttribute('data-rv-video') === link && el.querySelector('iframe')) return true;
    el.setAttribute('data-rv-video', link);
    el.innerHTML = lib.videoInner(player);
    clearAiGenerated(el);
    commitNow();
    if (selectedEl === el) { buildToolbar(el); positionToolbars(); }
    showToast('The video is on the page.');
    return true;
  }
  /* the box in the toolbar: Enter shows the video, and so does pasting a link; its other keys are its own (Ctrl+Z
     there undoes the typing, not the page) */
  function wireVideoBox() {
    selToolbar.addEventListener('keydown', function (e) {
      if (!e.target || e.target !== videoBox()) return;
      if (e.key === 'Enter') { e.preventDefault(); if (selectedEl) setVideoLink(selectedEl, e.target.value); }
      else if (e.key !== 'Escape') e.stopPropagation();
    });
    selToolbar.addEventListener('input', function (e) { if (e.target === videoBox()) e.target.removeAttribute('aria-invalid'); });
    selToolbar.addEventListener('paste', function (e) {
      var box = videoBox(), el = selectedEl;
      if (!box || e.target !== box) return;
      setTimeout(function () { if (el && el === selectedEl && videoBox() === box && box.value.trim()) setVideoLink(el, box.value); }, 0);
    });
  }

  /* the element a new block follows: the selected one — as a whole, when it sits inside another editable element
     or inside a link or button */
  function blockAnchor(sec) {
    if (!selectedEl || !selectedEl.isConnected || !sec.contains(selectedEl) || selectedEl === sec) return null;
    var at = selectedEl, up;
    while ((up = at.parentElement && at.parentElement.closest('[data-editable], a, button, summary')) && up !== sec && sec.contains(up)) at = up;
    return at;
  }
  /* the element a new block is put after: the one it follows, or the box around that while a new child of the box
     would be one more cell of a grid or one more item of a row of items alike (editorPolish.rowOfItems). Never past
     the section. */
  function isRowBox(box, alike) {
    var cs = canvas.win.getComputedStyle(box);
    return editorPolish.rowOfItems({
      display: cs.display, direction: cs.flexDirection, columns: cs.gridTemplateColumns,
      list: /^(UL|OL)$/.test(box.tagName) || box.hasAttribute('data-rv-carousel-track'), alike: alike
    });
  }
  function blockPlace(at, sec) {
    if (!at || !sec) return at || null;
    for (var box = at.parentElement; box && box !== sec && sec.contains(box); box = at.parentElement) {
      if (!isRowBox(box, brothers(at).length >= 2)) break;
      at = box;
    }
    return at;
  }
  /* with nothing selected in the section the block goes at the end of its content: after its grid or row of items,
     when that is what the content is, not into it as one more cell */
  function appendBlock(sec, node) {
    var box = contentBox(sec), last = box.lastElementChild;
    if (box !== sec && box.parentElement && sec.contains(box.parentElement) && isRowBox(box, !!last && brothers(last).length >= 2)) blockPlace(box, sec).after(node);
    else box.appendChild(node);
  }
  // where a section's content sits: inside the wrappers that hold nothing else (container > row > column …)
  function contentBox(sec) {
    var box = sec;
    for (;;) {
      var kids = Array.prototype.filter.call(box.children, function (c) { return c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT' && !/^ai-.*-badge$/.test(c.className); });
      if (kids.length !== 1 || kids[0].hasAttribute('data-editable') || !/^(DIV|SECTION|ARTICLE|MAIN)$/.test(kids[0].tagName)) return box;
      box = kids[0];
    }
  }

  /* opts (a form only): { formId } the form to embed — without it the owner is asked which; { section } the
     section to add it to when it is not the one selected (the Forms panel's Place on page) */
  function addBlock(kind, opts) {
    opts = opts || {};
    var spec = BLOCKS[kind];
    if (!canvas || remounting || !(spec || LIVE_BLOCKS[kind])) return null;
    var sec = opts.section && isLive(opts.section) ? opts.section : activeSectionEl;
    if (!sec || !sec.isConnected) { showToast('Click a section first, then choose what to add to it.'); return null; }
    if (sec.classList.contains('is-hidden-sec')) { showToast('This section is hidden. Show it first, then add to it.'); return null; }
    if (LIVE_BLOCKS[kind]) return addLiveBlock(kind, sec);
    if (kind === 'form') {
      var api = formsApi();
      if (!api) return null;
      if (!opts.formId) {
        api.pickForm({ title: 'Add a form to this section', okLabel: 'Add this form' }).then(function (id) {
          if (id && isLive(sec)) addBlock('form', { formId: id, section: sec });
        });
        return null;
      }
      if (editingEl) exitEdit(editingEl);
      var embed = api.makeEmbed(canvas.doc, opts.formId, !!opts.hideTitle);
      var at = blockPlace(sec === activeSectionEl ? blockAnchor(sec) : null, sec);
      if (at) at.after(embed); else appendBlock(sec, embed);
      clearAiGenerated(embed);
      commitNow();
      selectElement(embed);
      embed.scrollIntoView({ block: 'nearest' });
      repositionToolbars();
      if (api.panelRedraw) api.panelRedraw();
      showToast('Added the form “' + (formName(opts.formId) || opts.formId) + '”. Visitors fill it in right here on the page.');
      return embed;
    }
    /* a picture is chosen first, in the same dialog as Replace image — from the computer or by its web address —
       and goes where the selection was when Image was pressed (UX-079) */
    if (kind === 'image' && !opts.src) {
      var at0 = blockPlace(sec === activeSectionEl ? blockAnchor(sec) : null, sec);
      openPictureDialog('Add a picture', '', function (url, picked) {
        if (!isLive(sec) || sec.classList.contains('is-hidden-sec')) { showToast('The section you were adding to is no longer on the page, so the picture was not added.', { kind: 'error' }); return false; }
        return !!addBlock('image', { src: url, alt: picked && picked.alt, section: sec, after: at0 && at0.isConnected && sec.contains(at0) ? at0 : null });
      }, 'Added a picture.');
      return null;
    }
    var src = kind === 'image' ? opts.src : '';
    if (editingEl) exitEdit(editingEl);
    var node = canvas.doc.createElement(spec.tag);
    node.className = spec.cls;
    node.setAttribute('data-editable', spec.kind);
    if (spec.text) node.textContent = spec.text;
    if (kind === 'button') node.setAttribute('href', '#');
    if (kind === 'image') { node.setAttribute('src', src); node.setAttribute('alt', opts.alt ? String(opts.alt).slice(0, 300) : ''); }
    var anchor = blockPlace(opts.after !== undefined ? opts.after : blockAnchor(sec), sec);
    if (anchor) anchor.after(node); else appendBlock(sec, node);
    canvas.ensureBlockStyle();
    // "New heading", "Write your text here." and "Button" are placeholders until they are written over
    markPlaceholders(node);
    clearAiGenerated(node);
    commitNow();
    selectElement(node);
    node.scrollIntoView({ block: 'nearest' });
    repositionToolbars();
    // a picture says so itself as the dialog closes (openPictureDialog)
    if (kind !== 'image') showToast('Added ' + (/^[aeiou]/.test(spec.name) ? 'an ' : 'a ') + spec.name + '.');
    return node;
  }

  /* ---------- repeat items (template.json -> sections[].repeat) ----------
     repeat: { item, label } — the selector of one repeated item (a card, a tile, a question) inside the section,
     and of the element in it that names it (":self" when the item names itself, a button). The item selectors of some templates start from an id inside the
     section ("#stats-4 .stats-box > section"); a copy of the section has that id renamed, and inside one section
     the id says nothing the rest of the selector does not, so it is read as "any element". */
  function repeatConfigFor(sec) {
    var id = sec.getAttribute('data-rv-section');
    var s = canvas.template.sections.filter(function (x) { return x.id === id; })[0];
    return s && s.repeat;
  }
  function itemSelector(cfg) {
    return cfg.item.replace(/(^|[\s>+~,])#[\w-]+(?=$|[\s>+~,])/g, '$1*');
  }
  function repeatItems(sec) {
    var cfg = sec && repeatConfigFor(sec);
    return cfg && cfg.item ? Array.prototype.slice.call(sec.querySelectorAll(itemSelector(cfg))) : [];
  }
  function repeatItemOf(el) {
    var sec = el.closest('[data-rv-section]'), cfg = sec && repeatConfigFor(sec);
    if (!cfg || !cfg.item) return looseItemOf(el);
    var item = el.closest(itemSelector(cfg));
    return item && item !== sec && sec.contains(item) ? item : null;
  }

  /* A design that names no repeated items (an AI-designed or imported site) still has them: the slides of a
     carousel, the cards of a grid, the points of a list. Such an item is what the selection is in when that
     has brothers built the same way (same tag, same classes) — the slide itself inside a carousel. Items
     that show the event's records (speakers, partners…) are not these: they are managed in Content. */
  var EDITOR_CLASSES = /(^|\s)(ed-selected|sec-active|rv-in|rv-shown)(?=\s|$)/g;
  function builtLike(n) { return n.tagName + '|' + (n.getAttribute('class') || '').replace(EDITOR_CLASSES, ' ').replace(/\s+/g, ' ').trim(); }
  function brothers(n) {
    var like = builtLike(n);
    return Array.prototype.filter.call(n.parentNode.children, function (c) { return builtLike(c) === like; });
  }
  function looseItemOf(el) {
    var sec = el.closest('[data-rv-section]');
    if (!sec || el.closest('[data-rv-repeat-template], [data-rv-bound], [data-rv-auto], header, nav')) return null;
    var slide = el.closest('[data-rv-carousel-track] > *');
    if (slide && sec.contains(slide)) return slide;
    for (var n = el; n && n !== sec && n.parentElement; n = n.parentElement) {
      if (/^(SPAN|A|B|I|EM|STRONG|SMALL|IMG|BR|svg|path)$/i.test(n.tagName)) continue;
      if (canvas.win.getComputedStyle(n).display === 'inline') continue;
      if (brothers(n).length >= 2 && (n.hasAttribute('data-editable') || n.querySelector('[data-editable]'))) return n;
    }
    return null;
  }
  /* the items an item stands among, in order */
  function groupOf(sec, item) {
    var cfg = repeatConfigFor(sec);
    if (cfg && cfg.item) return repeatItems(sec);
    if (!item || !item.parentNode) return [];
    return item.parentNode.hasAttribute('data-rv-carousel-track') ? Array.prototype.slice.call(item.parentNode.children) : brothers(item);
  }

  // the item the selection is in carries an editor-only mark, so it can be outlined (editor-canvas.css)
  var currentItem = null;
  function markCurrentItem(item) {
    if (currentItem && currentItem !== item) currentItem.removeAttribute('data-rv-cur-item');
    currentItem = item || null;
    if (currentItem) currentItem.setAttribute('data-rv-cur-item', '');
  }

  /* A copy of `item` right after it; without one, of the section's last item. Returns the new item. */
  function addRepeatItem(sec, item) {
    // the section's "+ Item" copies the owner's own items, never one drawn from Content
    var items = item ? groupOf(sec, item) : repeatItems(sec).filter(function (it) { return !recordOf(it); });
    if (!items.length) return null;
    var from = item && items.indexOf(item) !== -1 ? item : items[items.length - 1];
    var clone = canvas.copyOf(from);
    from.after(clone);
    canvas.adoptElement(clone);
    canvas.retag(clone);
    clearAiGenerated(sec);
    commitNow();
    return clone;
  }

  function removeRepeatItem(sec, item, later) {      // later: the caller records the step (a group delete)
    var items = groupOf(sec, item);
    if (items.indexOf(item) === -1) return false;
    if (items.length <= 1) { showToast('At least one item is required'); return false; }
    item.remove();
    clearAiGenerated(sec);
    if (!later) commitNow();
    return true;
  }

  function moveRepeatItem(sec, item, dir) {
    var items = groupOf(sec, item), i = items.indexOf(item), other = items[i + dir];
    if (i === -1 || !other) return false;
    if (dir < 0) other.parentNode.insertBefore(item, other); else other.after(item);
    clearAiGenerated(sec);
    commitNow();
    return true;
  }

  // the new item's own label is what the owner will want to type over
  function selectNewItem(item) {
    if (!item) return;
    var cfg = repeatConfigFor(item.closest('[data-rv-section]')) || {};
    var label = cfg.label && (cfg.label === ':self' || item.matches(cfg.label) ? item : item.querySelector(cfg.label));
    var pick = label && label.hasAttribute('data-editable') ? label
      : item.hasAttribute('data-editable') ? item : item.querySelector('[data-editable]');
    if (!pick) return;
    selectElement(pick);
    pick.scrollIntoView({ block: 'nearest' });
    repositionToolbars();
  }

  function onItemAction(what, el) {
    var sec = el.closest('[data-rv-section]'), item = repeatItemOf(el);
    if (!item) return;
    if (editingEl) exitEdit(editingEl);
    if (what === 'add') {
      selectNewItem(addRepeatItem(sec, item));
    } else if (what === 'remove') {
      deselect();
      if (removeRepeatItem(sec, item)) offerUndo('Item removed.');
    } else if (what === 'earlier' || what === 'later') {
      if (!moveRepeatItem(sec, item, what === 'earlier' ? -1 : 1)) return;
      buildToolbar(el);
      el.scrollIntoView({ block: 'nearest' });
      positionToolbars();
    }
  }

  /* ---------- canvas (iframe document) event wiring ----------
     Runs again for every canvas the editor mounts (see recoverCanvas). The click listener is in the capture
     phase and ends the event there: a click on the canvas selects and edits, it never also runs the site's own
     click scripts (an accordion's script would open the item for good — the editor opens items itself, see
     canvas.openItem) or follows a link. Placing the caret in a text is done on mousedown, so typing is not
     affected. */
  function wireCanvasEvents() {
    /* a press on the site closes the editor's open menus and pop-overs (ED-061): the canvas is a frame, so the press
       never reaches the editor's own document, where each of them listens for a press outside it */
    canvas.doc.addEventListener('mousedown', function (e) {
      if (host && host.closeFloating) host.closeFloating();
      closeMoreMenus();
      /* Shift / Cmd / Ctrl held picks things (the click below): the press must not also highlight words on the way */
      var t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
      if ((e.shiftKey || e.metaKey || e.ctrlKey) && t && !(editingEl && editingEl.contains(t))) e.preventDefault();
    }, true);
    canvas.doc.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      // while ETB2B AI is applying a change the page waits: an edit now would be mixed into its one undo step
      if (aiWorking) { busyToast(); return; }
      // a click with no mouse behind it is the browser "pressing" a <button> or link for Space / Enter typed
      // into its label (an FAQ question is a <button>): that is typing, not picking something else
      if (editingEl && e.detail === 0) return;
      var target = e.target.nodeType === 1 ? e.target : e.target.parentElement;
      if (!target) return;
      /* the buttons of a section's "nothing here yet" note (drawEmptyNotes, NU-018) */
      var noteAct = target.closest('[data-rv-ed-act]');
      if (noteAct) { onNoteAction(noteAct.getAttribute('data-rv-ed-act'), noteAct.closest('[data-rv-section]')); return; }
      /* Shift, Cmd or Ctrl held: the thing clicked joins what is selected, or leaves it (groupSel). Shift-click inside
         the text being typed in stays the browser's: it stretches the words selected. */
      if ((e.shiftKey || e.metaKey || e.ctrlKey) && !(editingEl && editingEl.contains(target))) {
        if (recordOf(target)) { showToast('The event’s speakers, sessions and partners are selected one at a time.'); return; }
        var one = target.closest('[data-editable]'), inSec = target.closest('[data-rv-section]');
        if (one && !inSec) one = null;
        var pick = one || (inSec ? plainBoxOf(target, inSec) : null);
        if (pick) toggleInGroup(pick);
        return;
      }
      if (canvas.openItem(target)) { repositionToolbars(); return; }
      /* the event's records: selected whole, and the toolbar says where they are edited (recordOf) */
      var rec = recordOf(target);
      if (rec) {
        var href = target.closest('[data-rv-content-link]') ? contentHref(rec.kind) : '';
        /* speakers, sessions, sponsors and FAQs are added in the side panel, without leaving (editor-content.js) */
        if (target.closest('[data-rv-content-link]') && openContentPanel(rec)) href = '';
        if (href) window.open(href, '_blank', 'noopener');
        if (editingEl) exitEdit(editingEl);
        selectElement(rec.el);
        return;
      }
      var editable = target.closest('[data-editable]');
      if (editable) {
        selectElement(editable);
        /* text/button content starts typing immediately on the one click that selected it — no separate
           double-click step. An image has no in-place "edit" (its toolbar is Replace/Alt text), so a click
           there only selects, same as before. */
        var type = editable.getAttribute('data-editable');
        /* the event's date or place is changed in Basics (its toolbar says so, with the link): no typing here */
        if (basicsFactOf(target) || basicsFactOf(editable)) { if (editingEl) exitEdit(editingEl); return; }
        if ((type === 'text' || type === 'button') && editingEl !== editable) enterEdit(editable);
        return;
      }
      var sec = target.closest('[data-rv-section]');
      /* anything else on the page is selectable too, and so deletable (the owner, 18 Nov 2026: "delete option should
         be available to all elements" — a dot pattern, a quote's bar, a column) */
      var plain = sec ? plainBoxOf(target, sec) : null;
      if (plain) { if (editingEl) exitEdit(editingEl); selectElement(plain); return; }
      if (sec) { selectSectionOnly(sec); return; }
      deselect();
    }, true);
    /* a double-click on a picture its frame crops starts moving it in the frame (the toolbar's "Move in frame"): the
       first click has selected it, and a double-click did nothing on a picture before */
    canvas.doc.addEventListener('dblclick', function (e) {
      if (aiWorking || e.shiftKey || e.metaKey || e.ctrlKey) return;
      var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
      var img = t && t.closest ? t.closest('img[data-editable="image"]') : null;
      if (img && img === selectedEl) movePictureInFrame(img);
    }, true);
    // a link or a picture dragged out of the canvas would be dropped somewhere as a link to follow
    canvas.doc.addEventListener('dragstart', function (e) {
      var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
      if (t && t.closest('a, img')) e.preventDefault();
    }, true);
    // Enter / Space on a focused link or button would activate it; inside a text being edited they are typing
    canvas.doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
      if (!t || t.closest('[contenteditable="true"]')) return;
      if (t.closest('a, button, summary, [role="button"]')) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    canvas.doc.addEventListener('blur', function (e) {
      if (e.target === editingEl) exitEdit(e.target);
    }, true);
    // what Enter, a paste and a drop put into a text being typed in (ED-059)
    canvas.doc.addEventListener('keydown', onTypingKey, true);
    canvas.doc.addEventListener('beforeinput', onTypingInput, true);
    canvas.doc.addEventListener('paste', onTypingPaste, true);
    canvas.doc.addEventListener('drop', onTypingDrop, true);
    canvas.doc.addEventListener('input', onCanvasInput, true);
    canvas.win.addEventListener('scroll', repositionToolbars, { passive: true });
    // "+ Add section" shows between two sections while the pointer is near where they meet
    canvas.doc.addEventListener('mousemove', onAddGapPointer, true);
    setTimeout(placeAddGaps, 600);          // there for the keyboard before anything on the page has moved
    // the amber outline says what it is when pointed at (NU-009)
    canvas.doc.addEventListener('mouseover', onCanvasHover, true);
    canvas.doc.documentElement.addEventListener('mouseleave', hideSampleTag);
    canvas.win.addEventListener('keydown', onGlobalKey);
    wireCanvasKeys();
    if (canvas.onResize === null) canvas.onResize = repositionToolbars;
    canvas.onNavigate = recoverCanvas;
    // a canvas mounted afresh (opening, recovering) shows the page that was shown
    showPage(currentPage, true);
  }

  /* The canvas has loaded some other document (a script on the page set location; links and forms are already
     stopped by RevampCanvas). That iframe is no longer the site, so it is replaced by a fresh mount of the
     template with the last recorded state put back. */
  function recoverCanvas() {
    if (remounting) return;
    remounting = true;
    clearTimeout(commitTimer); commitTimer = null;
    clearTimeout(typingTimer); typingTimer = null;
    editingEl = null; editingBeforeText = null; typingPtr = -1;
    selectedEl = null; activeSectionEl = null; currentItem = null; groupSel = [];
    if (selWatch) selWatch.disconnect();
    closeLinkPop();
    selToolbar.hidden = true; secToolbar.hidden = true;
    hideSampleTag();
    selectionChanged();
    canvas.destroy();
    RevampCanvas.mount(frame, templateId, mountOpts).then(function (c) {
      canvas = c;
      canvas.restore(undoStack[undoPtr], restoreOpts());
      canvas.setDevice(deviceName);
      setAiMarkers(aiMarkersOn);
      wireCanvasEvents();
      remounting = false;
      sectionsChanged();
      designChanged();
      pageChanged();
      showNotice('canvas-restored', { kind: 'info', dismissible: true, text: 'The page tried to open a link. Your work is restored.' });
    }).catch(function (err) {
      if (window.console) console.error(err);
      showNotice('canvas-restored', {
        kind: 'error',
        text: 'The page left the editor and could not be put back. Reload to carry on from your last change.',
        actions: [{ label: 'Reload', onClick: function () { location.reload(); } }]
      });
    });
  }

  /* ---------- the keyboard on the canvas (UX-085) ----------
     The site page is one Tab stop: editor-canvas.js makes the canvas's frame that stop and keeps the site's own
     links out of the Tab order, which walked a keyboard user through dozens of them with no way back to the tools.
     On the stop, Enter picks a section (the one selected, else the first of the page shown) and moves to its tools,
     and the up and down arrows pick the section before or after it. Escape from a section's or an element's tools
     comes back to the stop. Tab inside the page itself (after a click in it, or leaving a text being
     edited) also comes back to the stop. */
  function canvasStop() { return canvas && canvas.iframe ? canvas.iframe.parentNode : null; }
  function wireCanvasKeys() {
    var stop = canvasStop();
    if (!stop || stop.__rvKeys) return;
    stop.__rvKeys = true;
    stop.addEventListener('keydown', function (e) {
      if (e.target !== stop || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      if (!canvas || remounting) return;
      if (aiWorking) { busyToast(); return; }
      var secs = pageSections(), at = secs.indexOf(activeSectionEl);
      if (!secs.length) return;
      var next = e.key === 'Enter' ? (at < 0 ? secs[0] : activeSectionEl)
        : e.key === 'ArrowUp' ? secs[Math.max(0, at - 1)] : secs[at < 0 ? 0 : Math.min(secs.length - 1, at + 1)];
      if (next !== activeSectionEl || selectedEl) selectSection(next);
      if (e.key !== 'Enter') return;
      // once the page has scrolled to it, the section's tools are where the focus goes
      setTimeout(function () {
        if (activeSectionEl !== next) return;
        positionToolbars();
        var first = !secToolbar.hidden && secToolbar.querySelector('button:not([disabled])');
        if (first) first.focus();
      }, 450);
    });
    canvas.doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      stop.focus();
    }, true);
    /* Escape from a section's or an element's tools lets go of the selection (as everywhere, onGlobalKey) and puts
       the focus back on the page's stop, where the keyboard user came from, instead of losing it with the tools.
       The tools outlive a fresh mount of the canvas, so they are wired once and find the stop of the canvas shown. */
    [selToolbar, secToolbar].forEach(function (bar) {
      if (!bar || bar.__rvEsc) return;
      bar.__rvEsc = true;
      bar.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        /* with an element selected Escape steps out to its section, whose tools take the focus (stepOut); with the
           section alone it lets go. One step a press: the key stops here, or onGlobalKey would take the next step too. */
        e.stopPropagation();
        if (stepOut()) {
          var first = !secToolbar.hidden && secToolbar.querySelector('button:not([disabled])');
          if (first) { first.focus(); return; }
        } else deselect();
        var back = canvasStop();
        if (back) back.focus();
      });
    });
  }

  function onGlobalKey(e) {
    /* a key typed in ETB2B AI's panel is the panel's: Esc there must not let go of the section the message is
       about, and Ctrl+Z there must not undo the page (the panel stops its keys too; this holds either way) */
    var at = e.target && e.target.nodeType === 1 ? e.target : null;
    /* Ctrl/Cmd+S with the caret or the selection in the page: the page is a frame, so the key never reaches the
       editor's own document, where Save listens (custom_editor.html). Same road as the Save button, also while a
       text is being typed in (saving records the words first); never the browser's own "Save page" dialog. */
    if (KEYS && KEYS.isSaveKey(e) && inCanvas(e.target)) { e.preventDefault(); saveFromKey(); return; }
    if (at && at.closest && at.closest('.rvc')) return;
    /* Escape while typing stops the typing and keeps the text selected, so the keys below work on it (a click on a
       text starts typing at once); Escape again, or with nothing being typed, lets go of the selection */
    if (e.key === 'Escape') {
      if (closeMoreMenus()) return;                    // an open "More" first
      if (editingEl && canvas && !remounting) leaveText(); else if (!stepOut()) deselect();
      return;
    }
    if (runPageKey(e, at)) return;
    var mod = e.ctrlKey || e.metaKey;
    if (!mod || editingEl) return;
    if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((e.key === 'z' && e.shiftKey) || e.key === 'y') { e.preventDefault(); redo(); }
  }
  function inCanvas(target) {
    if (!canvas || !target) return false;
    return target === canvas.win || target === canvas.doc || target.ownerDocument === canvas.doc;
  }
  function saveFromKey() {
    var b = document.getElementById('btn-save');
    if (!b || b.hidden) return;
    if (!b.disabled) b.click();
    // while ETB2B AI is busy Save waits; saving says why rather than the shortcut doing nothing
    else if (workSafety.busyLine(aiState)) saveToStaging().then(null, function () {});
  }
  /* Escape from one selected element steps out to its section: the section's own toolbar takes the place of the
     element's (one simple toolbar per click, 12 Dec 2026). -> false when there is no such step (nothing selected, a
     section alone, several things, an element outside any section): Escape then lets go of the selection. */
  function stepOut() {
    if (!canvas || remounting || !selectedEl || groupSel.length || !isLive(activeSectionEl)) return false;
    selectSectionOnly(activeSectionEl);
    return true;
  }
  function leaveText() {
    var el = editingEl;
    exitEdit(el);
    if (selectedEl === el && el.isConnected) { buildToolbar(el); positionToolbars(); }
  }
  /* The keys of what is selected (editor-keys.js keyAction says which, and when a key is left alone: while typing, in
     a field, in a dialog, in ETB2B AI's panel, in a side panel or a menu). Each runs the same code as its button, so
     the Undo toast, the question before a section goes and the one undo step are the same. -> true when the key was
     taken */
  function runPageKey(e, at) {
    if (!canvas || remounting || !KEYS) return false;
    var onPage = inCanvas(e.target) || !at || at === document.body || at === document.documentElement || at === canvasStop() ||
      !!(at.closest && at.closest('#tpl-sel-toolbar, #tpl-sec-toolbar'));
    var one = !groupSel.length && selectedEl && selectedEl.isConnected ? selectedEl : null;
    var sec = !one && !groupSel.length && activeSectionEl && activeSectionEl.isConnected ? activeSectionEl : null;
    var isRecord = one ? !!recordOf(one) : false;
    var words = false;
    try {
      var s1 = canvas.win.getSelection(), s2 = window.getSelection();
      words = !!((s1 && !s1.isCollapsed && String(s1)) || (s2 && !s2.isCollapsed && String(s2)));
    } catch (err) { words = false; }
    var what = KEYS.keyAction(e, {
      typing: !!editingEl,
      pageText: !!(editingEl && inCanvas(e.target)),
      inField: !!(at && (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable)),
      aiPanel: !!(at && at.closest && at.closest('.rvc')),
      dialog: !!document.querySelector('.scrim'),
      aiMode: document.body.classList.contains('ed-mode-ai'),
      onPage: onPage,
      element: !!one, group: groupSel.length > 1, section: !!sec,
      canDelete: !isRecord,
      canCopy: !isRecord && !(sec && sec.classList.contains('is-hidden-sec')),
      movable: !!(one && moveUnitOf(one)),
      words: words, clip: !!pageClip, busy: aiWorking
    });
    if (!what) return false;
    e.preventDefault();
    if (what === 'busy') { busyToast(); return true; }
    if (what === 'copy') { copySelection(); return true; }
    if (what === 'paste') { pasteClip(); return true; }
    if (groupSel.length) { onGroupAction(what === 'delete' ? 'group-delete' : 'group-duplicate'); return true; }
    if (one) { runToolbarAction(what, null); return true; }
    if (what === 'delete') confirmDeleteSection(sec);
    else if (what === 'duplicate') {
      if (pinnedSection(sec)) showToast('The top bar and the footer are on the site once: they cannot be duplicated.');
      else duplicateSection(sec);
    }
    return true;
  }
  function wireGlobalKeys() {
    document.addEventListener('keydown', onGlobalKey);
  }

  /* Leaving by any road — a link, the back button, reload, closing the tab, switching away on a phone —
     records what is still pending first. Closing or reloading the tab with work only this browser has, a save on
     its way, or ETB2B AI still busy is asked by the browser (it shows its own words); leave() asks for the ways out
     that this page starts. While ETB2B AI is applying a change nothing is recorded: the page holds half of it. */
  function wireLeaving() {
    window.addEventListener('pagehide', function () {
      if (aiWorking) { stopAiTurn(true); return; }
      flush();
    });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && !aiWorking) flush(); });
    window.addEventListener('beforeunload', function (e) {
      if (leavingNow || !eventId || !canvas) return;
      if (!aiWorking) flush();            // words still being typed count
      if (aiState === 'ready' && !saving && !hasUnsavedWork()) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  /* ---------- design: the Design panel and the style toolbar (custom_editor.html) ----------
     Both read and write the site's design through these, never the page around the canvas. A setting the site
     has nothing for (a theme colour on a design whose colours are fixed, corners where there are no buttons or
     cards) is refused with the reason, so nothing reports a change that did not happen. */
  var NOTHING_TO_CHANGE = {
    themeColor: 'This design uses fixed colors, so there is no site-wide theme color to change. Click a text on the page and use Style on its toolbar to change its color.',
    textColor: 'This design sets the color of each text itself. Click a text on the page and use Style on its toolbar to change its color.',
    bodyFont: 'This design sets the font of each text itself. Click a text on the page and use Style on its toolbar to change its font.',
    sectionSpacing: 'This design sets the space between its sections itself, so this setting has nothing to change.',
    radius: 'This design has no buttons or cards for the corner setting to round.',
    bgColor: 'This design gives each section its own fixed background, so there is no page background to change. Ask ETB2B AI to recolor a section.',
    bgImage: 'Each section of this design has its own background. To change a section’s picture, select the section and use “Background picture”.',
    bgOpacity: 'Each section of this design has its own background, so there is no page picture to fade.',
    heroVeil: 'This banner has no separate white overlay over its picture to adjust. Ask ETB2B AI to lighten the banner instead.',
    reveals: 'This design has no scroll effects to switch off.'
  };
  var DESIGN_KEYS = ['themeColor', 'textColor', 'bgColor', 'bgImage', 'bgOpacity', 'heroVeil', 'bodyFont', 'bodySize', 'bodyWeight',
    'sectionSpacing', 'divider', 'animation', 'headingFont', 'headingSize', 'headingWeight', 'headingColor',
    'headingCase', 'headingAlign', 'radius', 'motion', 'reveals'];
  function unsupportedReason(key) {
    if (!canvas) return 'The site has not finished loading.';
    if (canvas.design.supports(key)) return '';
    return NOTHING_TO_CHANGE[key] || (/^heading/.test(key) ? 'This page has no headings for this setting to change.' : 'This setting has nothing to change on this design.');
  }

  function getDesign(key) {
    if (!canvas) return '';
    return key === 'headingColorShown' ? canvas.design.headingColorShown() : canvas.design.get(key);
  }

  function designOptions() {
    var unsupported = {};
    if (!canvas) return { swatches: [], fonts: [], unsupported: unsupported };
    DESIGN_KEYS.forEach(function (key) { var why = unsupportedReason(key); if (why) unsupported[key] = why; });
    return { swatches: canvas.design.swatches(), fonts: fontChoices(), unsupported: unsupported };
  }

  /* A font is given as its whole CSS stack (designOptions().fonts[].stack). Controls that fire continuously
     (a slider, a colour being dragged) make one undo step once they have been still for a moment. */
  /* The Economic Times Business Verticals logo in the nav and the footer (data-rv-et-logo) is the version for
     the colour it stands on: the one drawn for a dark background on a dark bar, else the one for a light
     one. Kept in step whenever the look changes, so a site switched to dark gets the light-ink logo. */
  var ET_LOGO_FILES = { dark: '/templates/_shared/img/et-business-verticals-on-dark.svg', light: '/templates/_shared/img/et-business-verticals-on-light.svg' };
  function groundOf(el) {
    var w = canvas.win;
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var c = w.getComputedStyle(e).backgroundColor, m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(c || '');
      if (m && (m[4] == null || +m[4] > 0.5)) return [+m[1], +m[2], +m[3]];
    }
    return [255, 255, 255];
  }
  function syncEtLogos() {
    if (!canvas || !canvas.doc) return false;
    var changed = false;
    /* An AI-designed site built before the bars carried the ET logo has the event's own logo there: it
       becomes the ET logo, in the same place (a white chip it sat on goes with it). Only the nav and the
       footer, and only on a generated site — a ported template keeps its own header. */
    if (/^gen-/.test(String(templateId || ''))) {
      Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-section="nav"] img[data-rv-logo], [data-rv-section="footer"] img[data-rv-logo]'), function (img) {
        var inFooter = !!img.closest('[data-rv-section="footer"]');
        img.removeAttribute('data-rv-logo');
        img.setAttribute('data-rv-et-logo', '');
        img.setAttribute('alt', 'The Economic Times Business Verticals');
        img.style.height = inFooter ? '24px' : '28px'; img.style.width = 'auto'; img.style.maxWidth = '100%';
        /* the plate the event's logo sat on (a white chip, set inline or by the page's CSS on the picture or
           the one or two boxes around it) is not wanted under the ET logo */
        for (var k = 0, holder = img; k < 3 && holder && !holder.hasAttribute('data-rv-section'); k++, holder = holder.parentElement) {
          var c = canvas.win.getComputedStyle(holder).backgroundColor, m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(c || '');
          if (m && (m[4] == null || +m[4] > 0.5) && (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 > 0.85) {
            ['background', 'box-shadow', 'border'].forEach(function (prop) { holder.style.setProperty(prop, 'none', 'important'); });
            holder.style.setProperty('padding', '0', 'important');
          }
        }
        changed = true;
      });
    }
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('img[data-rv-et-logo]'), function (img) {
      var g = groundOf(img), lum = (0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]) / 255;
      /* the ET event bar's logo (functions/lib/et-nav.js) names its own two versions — the event's portal's
         wordmark, or this one — and has its own size */
      var own = img.getAttribute(lum < 0.45 ? 'data-rv-on-dark' : 'data-rv-on-light');
      var want = own || ET_LOGO_FILES[lum < 0.45 ? 'dark' : 'light'];
      if (img.getAttribute('src') !== want) { img.setAttribute('src', want); changed = true; }
      if (own) return;
      /* one size: 28 px tall in the nav, 24 px in the footer (the logo is wide; any taller crowds the bar) */
      var h = img.closest('[data-rv-section="footer"]') ? '24px' : '28px';
      if (img.style.height !== h) { img.style.height = h; img.style.width = 'auto'; changed = true; }
    });
    /* The portal's wordmark in ET's common footer (functions/lib/et-footer.js) names its two inks: the one for
       the colour behind it is shown. A picture the owner put in its place is left alone. */
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('img[data-rv-portal-logo]'), function (img) {
      var onLight = img.getAttribute('data-rv-on-light'), onDark = img.getAttribute('data-rv-on-dark'), src = img.getAttribute('src');
      if (!onLight || !onDark || (src !== onLight && src !== onDark)) return;
      var g = groundOf(img), want = (0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]) / 255 < 0.45 ? onDark : onLight;
      if (src !== want) { img.setAttribute('src', want); changed = true; }
    });
    if (/^gen-/.test(String(templateId || '')) && trimNav()) changed = true;
    if (oneRowNav()) changed = true;
    return changed;
  }

  /* The nav is one row: the ET logo on the left, the links and the button on the right. A bar laid out with
     the logo on a row of its own above the links is put on one row — the box holding both becomes a row,
     the logo keeps its size and the links take the rest, scrolling sideways when there is no room. */
  /* At most five section links in the nav besides its button (the same rule a new site is built with,
     functions/lib/gen-design.js capNavLinks): the gallery, FAQs, "about" and who-should-attend entries go
     first. Only the entries: the sections stay on the page. */
  var NAV_DROP = [/glimps|gallery|photo/i, /faq/i, /about/i, /who|audience/i, /partner|sponsor/i, /why|join/i];
  /* The ET event bar (functions/lib/et-nav.js, data-rv-etnav) is left as it is by both: it carries a link to
     every section, the live page puts the ones that do not fit under "More", and its two rows are its design. */
  function isEtNav(nav) { return !!(nav && (nav.hasAttribute('data-rv-etnav') || nav.querySelector('[data-rv-etnav]'))); }
  function trimNav() {
    var nav = canvas.doc.querySelector('[data-rv-section="nav"]');
    if (!nav || isEtNav(nav)) return false;
    var links = Array.prototype.filter.call(nav.querySelectorAll('a[href^="#"]'), function (a) {
      var href = a.getAttribute('href').slice(1), text = (a.textContent || '').replace(/\s+/g, ' ').trim();
      return href && href !== 'hero' && href !== 'top' && !a.querySelector('img') && !a.hasAttribute('data-register-cta') && !a.hasAttribute('data-rv-form') &&
        !/\b(btn|button|cta)\b/i.test(a.className || '') && !/^(register|book|request|apply|nominate|buy)/i.test(text);
    });
    var drop = [];
    for (var r = 0; r < NAV_DROP.length && links.length - drop.length > 5; r++) {
      links.forEach(function (a) { if (links.length - drop.length > 5 && drop.indexOf(a) === -1 && NAV_DROP[r].test(a.getAttribute('href') + ' ' + a.textContent)) drop.push(a); });
    }
    while (links.length - drop.length > 5) drop.push(links.filter(function (a) { return drop.indexOf(a) === -1; }).pop());
    drop.forEach(function (a) { var li = a.parentElement && a.parentElement.tagName === 'LI' && a.parentElement.children.length === 1 ? a.parentElement : a; li.remove(); });
    return drop.length > 0;
  }

  function oneRowNav() {
    var nav = canvas.doc.querySelector('[data-rv-section="nav"]');
    var img = nav && !isEtNav(nav) && nav.querySelector('img[data-rv-et-logo]');
    if (!img) return false;
    var logo = img.closest('a') || img;
    var links = Array.prototype.filter.call(nav.querySelectorAll('a, button'), function (a) { return !a.contains(img) && a.offsetWidth > 0; });
    if (!links.length) return false;
    /* a link or the button never breaks inside itself */
    var fixed = false;
    links.forEach(function (a) { if (canvas.win.getComputedStyle(a).whiteSpace !== 'nowrap') { a.style.whiteSpace = 'nowrap'; fixed = true; } });
    var lr = logo.getBoundingClientRect(), first = links[0].getBoundingClientRect();
    if (first.top < lr.bottom - 4) return fixed;                       // already beside it
    /* the nearest box holding the logo and the links */
    var box = logo.parentElement;
    while (box && box !== nav && !links.every(function (a) { return box.contains(a); })) box = box.parentElement;
    if (!box) return false;
    var kids = Array.prototype.filter.call(box.children, function (c) { return c.contains(logo) || links.some(function (a) { return c.contains(a); }); });
    box.style.display = 'flex'; box.style.flexDirection = 'row'; box.style.flexWrap = 'nowrap';
    box.style.alignItems = 'center'; box.style.justifyContent = 'space-between'; box.style.gap = '24px';
    kids.forEach(function (c) {
      if (c.contains(logo)) { c.style.flex = '0 0 auto'; c.style.margin = '0'; }
      else {
        c.style.flex = '1 1 auto'; c.style.minWidth = '0'; c.style.margin = '0'; c.style.overflowX = 'auto';
        if (canvas.win.getComputedStyle(c).display === 'flex') {
          c.style.justifyContent = 'flex-end'; c.style.flexWrap = 'nowrap';
          if (parseFloat(canvas.win.getComputedStyle(c).columnGap) > 18) c.style.gap = '18px';
        }
      }
    });
    return true;
  }

  /* An AI-designed site saved before its section headings were calmed keeps their old sizes in the page it
     saved: they are brought to the site's type scale (templates/_shared/rv-type.js — the same rule the server
     applies to a section when it is made and when it is served), in every section but the hero, which keeps
     its own type. Stat numerals, eyebrows and body text are left as they are. Done once: a page saved since the scale
     shipped was calmed when it was opened for that save, so a size over the scale on it is the owner's and stays; a
     section from the owner's own design (rv-big, data-rv-own-sizes) keeps its sizes; an imported design is never
     touched (rv-type.js capsPage, keepsOwnSizes). -> true when anything changed */
  function calmHeadings() {
    if (!canvas || !canvas.doc || !window.RevampType || !/^gen-/.test(String(templateId || ''))) return false;
    var T = window.RevampType;
    if (T.capsPage && !T.capsPage({ templateId: templateId, savedAt: currentEvent && currentEvent.site && currentEvent.site.updatedAt })) return false;
    var headings = {}, changed = false;
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('h1[class], h2[class], h3[class], h4[class], h5[class], h6[class]'), function (h) {
      var level = +h.tagName.charAt(1);
      Array.prototype.forEach.call(h.classList, function (c) { if (!headings[c] || level < headings[c]) headings[c] = level; });
    });
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('style[data-rv-style]'), function (st) {
      var id = st.getAttribute('data-rv-style');
      if (id === 'hero') return;
      if (T.keepsOwnSizes && (st.hasAttribute('data-rv-own-sizes') || T.keepsOwnSizes(st.textContent))) return;
      var sec = id ? canvas.doc.querySelector('[data-rv-section="' + id.replace(/["\\]/g, '') + '"]') : null;
      if (T.keepsOwnSizes && sec && T.keepsOwnSizes(sec.outerHTML)) return;
      var css = T.capHeadingSizes(st.textContent, headings);
      if (css !== st.textContent) { st.textContent = css; changed = true; }
    });
    return changed;
  }

  /* ---------- themes (an AI-designed site; templates/_shared/rv-theme.js) ----------
     The site's themes come with its template (the original design, its opposite mode, a third format). Applying
     one: the colours a section wrote as fixed values become the page's variables (the hero keeps its own tone),
     the theme's variables go on <body>, the ET logo takes the version for its ground — one undoable step. The
     choice is kept for the site when the page is saved (keepThemeChoice), so it opens in it next time. */
  function themesInfo() {
    var list = canvas && canvas.template && canvas.template.themes;
    if (!list || !list.length || !window.RevampTheme) return null;
    var current = canvas.doc.body.getAttribute('data-rv-theme') || canvas.template.themeId || 'original';
    /* exact: the page still shows that theme's own colours. A palette picked since (the Design panel's "Colours")
       leaves the theme's name on the page with other colours: its card is then not marked, and a click on it puts
       the theme back. */
    var t = list.filter(function (x) { return x.id === current; })[0], exact = false;
    if (t && canvas.design) {
      try {
        exact = ['themeColor', 'bgColor', 'textColor'].every(function (key, i) {
          return String(canvas.design.get(key)).toLowerCase() === String([t.colours.theme, t.colours.bg, t.colours.text][i]).toLowerCase();
        });
      } catch (e) { exact = false; }
    }
    return { themes: list, current: current, exact: exact };
  }
  /* the colours a section wrote as fixed values become the page's variables (the hero keeps its own tone), so a
     theme's or a palette's colours reach them */
  function themableSections(info) {
    var o = info.themes[0].colours;
    var base = { mode: info.themes[0].mode, themeColor: o.theme, accentColor: o.accent, backgroundColor: o.bg, surfaceColor: o.surface, textColor: o.text, mutedColor: o.muted };
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('style[data-rv-style]'), function (st) {
      if (st.getAttribute('data-rv-style') === 'hero') return;
      var css = window.RevampTheme.themableCss(st.textContent, base);
      if (css !== st.textContent) st.textContent = css;
    });
  }
  function applyTheme(id, quiet) {
    var info = themesInfo();
    if (!info || remounting) return false;
    var t = info.themes.filter(function (x) { return x.id === id; })[0];
    if (!t) return false;
    themableSections(info);
    /* a theme is the whole look: a heading font or a button shape picked before it (the Design panel's "Fonts" and
       "Buttons and corners", which are rules over the theme's variables) makes way for the theme's own */
    ['headingFont', 'radius'].forEach(function (key) { if (canvas.design.isSet && canvas.design.isSet(key)) canvas.design.set(key, ''); });
    window.RevampTheme.apply(canvas.doc, t);
    syncEtLogos();
    commit();
    designChanged();
    if (!quiet) showToast('“' + t.label + '” applied to the whole site. Save to keep it, and publish to put it live.');
    return true;
  }
  /* The theme the site is kept in (designPlan.themeId: the one its template opens in, and the one the preview's Theme
     box starts from) is written with Save, for the theme of the page that was saved. It was written the moment a
     theme was picked: Undo then brought the page back while the event kept the theme taken back, and so did leaving
     without saving (user test, 5 Dec 2026). A pick is an unsaved change like any other now: Undo and Redo carry it
     (editor-canvas.js snapshot), and the saved page, a reload, the preview and the published page show one theme.
     Never fails a save: a choice that could not be written is written with the next one. */
  var keptTheme = null;
  function themeOfStep(snap) { return (snap && snap.theme) || (canvas && canvas.template && canvas.template.themeId) || 'original'; }
  function keepThemeChoice(snap) {
    if (!eventId || !window.RevampAuth || !themesInfo()) return Promise.resolve(false);
    if (keptTheme === null) keptTheme = canvas.template.themeId || 'original';
    var id = themeOfStep(snap);
    if (id === keptTheme) return Promise.resolve(false);
    return Promise.resolve(RevampAuth.authedFetch('/api/event/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: eventId, themeId: id }) }))
      .then(function (r) { if (!r || !r.ok) return false; keptTheme = id; return true; }, function () { return false; });
  }

  /* ---------- section edges (every site but an imported one) ----------
     'sharp' or 'smooth': where one section's colour meets the next. Kept with the site's theme
     (designPlan.design.sectionEdges, POST /api/event/section-edges) and written onto the page as
     <html data-rv-edges> when it is previewed and published; the canvas shows it the same way. It is not part
     of the page the editor saves (editor-canvas.js serialize leaves the attribute out). */
  var sectionEdgesSaving = null;
  /* smooth unless the owner chose sharp (functions/lib/api.js sectionEdgesOf) */
  function savedSectionEdges() {
    var d = currentEvent && currentEvent.designPlan && currentEvent.designPlan.design;
    return d && d.sectionEdges === 'sharp' ? 'sharp' : 'smooth';
  }
  function sectionEdgesInfo() {
    if (!canvas || !canvas.doc || !eventId) return null;
    if (/^(imported|import)-/.test(String(templateId || '')) || /^import-/.test(String(eventId || ''))) return null;
    return { current: canvas.doc.documentElement.getAttribute('data-rv-edges') === 'smooth' ? 'smooth' : 'sharp', saved: savedSectionEdges(), saving: !!sectionEdgesSaving };
  }
  function showSectionEdges(value) {
    if (!sectionEdgesInfo()) return;
    canvas.doc.documentElement.setAttribute('data-rv-edges', value === 'smooth' ? 'smooth' : 'sharp');
    try {
      var ev;
      try { ev = new canvas.win.CustomEvent('rv:themechange', { detail: { edges: value } }); }
      catch (e) { ev = canvas.doc.createEvent('CustomEvent'); ev.initCustomEvent('rv:themechange', false, false, { edges: value }); }
      canvas.doc.dispatchEvent(ev);
    } catch (e) { /* the canvas went away meanwhile */ }
  }
  /* shows the choice on the canvas at once and saves it for the site; -> Promise<boolean saved> */
  function applySectionEdges(value, quiet) {
    var info = sectionEdgesInfo();
    if (!info || remounting || (value !== 'sharp' && value !== 'smooth')) return Promise.resolve(false);
    var before = info.current;
    showSectionEdges(value);
    designChanged();
    if (!window.RevampAuth) return Promise.resolve(false);
    var req = sectionEdgesSaving = RevampAuth.authedFetch('/api/event/section-edges', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: eventId, sectionEdges: value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) throw new Error(b.error || 'The section edges could not be saved.'); return b; }); })
      .then(function () {
        if (currentEvent) {
          currentEvent.designPlan = currentEvent.designPlan || {};
          currentEvent.designPlan.design = currentEvent.designPlan.design || {};
          currentEvent.designPlan.design.sectionEdges = value;
        }
        if (!quiet) showToast(value === 'smooth'
          ? 'Smooth section edges saved: where the colour changes, one section fades into the next. Open Preview to see it (the editor keeps showing sharp edges); publish to put it live.'
          : 'Sharp section edges saved: each section ends in a straight line. Publish to put it live.');
        return true;
      }, function (err) {
        showSectionEdges(before);
        showToast((err && err.message) || 'The section edges could not be saved. Please try again.', { kind: 'error' });
        return false;
      })
      .then(function (saved) { if (sectionEdgesSaving === req) sectionEdgesSaving = null; designChanged(); return saved; });
    designChanged();
    return req;
  }

  function setDesign(key, value) {
    if (!canvas || remounting) return false;
    var why = unsupportedReason(key);
    if (why) { showToast(why, { kind: 'error' }); return false; }
    if (!canvas.design.set(key, value)) {
      // tried, and nothing on the page looked different: the control is put away with the reason
      designChanged();
      showToast(unsupportedReason(key), { kind: 'error' });
      return false;
    }
    syncEtLogos();
    commit();
    designChanged();
    return true;
  }

  /* ---------- the Design panel's choices by picture (editor-design-presets.js) ----------
     A colour palette, a font pair and a button shape, each picked with one click (the owner, 12 Dec 2026: "Design
     instead of Theme: pick a colour palette, a font pair and a button shape by clicking pictures; the page changes
     live"). Each is the existing settings set together, as one step: saved with the site, undone and published the
     way a single setting is. Only what this page supports is offered (canvas.design.supports).

     designPresets() -> { palettes: [PALETTE + on], fontPairs: [{ id, label, heading, body, bodyApplies, on }],
                          shapes: [{ id, label, radius, on }], brand, brandOnly, why: { palettes, fontPairs, shapes } }
       A list is empty where the page has nothing for it; why.<list> then says so. brandOnly: a palette changes only
       the brand colour here. An AI-designed site takes a whole palette, light or dark, the way it takes a theme
       (every section is written against the page's variables). A gallery design's sections paint their own
       grounds, so there a palette sets the brand colour and nothing else: a dark ground behind sections that stay
       white would leave words unreadable. */
  function designPresets() {
    var P = window.RevampDesignPresets;
    if (!canvas || !canvas.doc || !P) return null;
    var info = themesInfo(), why = { palettes: '', fontPairs: '', shapes: '' };
    var brand = String(canvas.design.get('themeColor')).toLowerCase();
    var bg = String(canvas.design.get('bgColor')).toLowerCase(), text = String(canvas.design.get('textColor')).toLowerCase();
    var palettes = [];
    if (info) {
      var o = info.themes[0];
      palettes = P.palettes({ own: { mode: o.mode, theme: o.colours.theme, accent: o.colours.accent, bg: o.colours.bg, surface: o.colours.surface, text: o.colours.text, muted: o.colours.muted } });
      palettes.forEach(function (p) { p.on = p.theme === brand && p.bg === bg && p.text === text; });
    } else if (canvas.design.supports('themeColor')) {
      /* the brand colour alone, shown on the page's own ground with its own words */
      var seen = {};
      palettes = P.palettes({}).map(function (p) {
        return { id: p.id, label: p.label, mode: p.mode, theme: p.mode === 'dark' ? window.RevampTheme.readableOn(p.theme, [bg], 3) : p.theme, bg: bg, surface: bg, text: text, brandOnly: true };
      }).filter(function (p) { if (seen[p.theme]) return false; seen[p.theme] = 1; return true; });
      palettes.forEach(function (p) { p.on = p.theme === brand; });
    } else {
      why.palettes = unsupportedReason('themeColor');
    }
    var fontPairs = [], headingOk = canvas.design.supports('headingFont'), bodyOk = canvas.design.supports('bodyFont');
    if (headingOk) {
      var nowHeading = String(canvas.design.get('headingFont')).toLowerCase(), nowBody = String(canvas.design.get('bodyFont')).toLowerCase(), had = {};
      fontPairs = P.fontPairs(info ? { heading: info.themes[0].headingFont, body: info.themes[0].bodyFont } : null).map(function (p) {
        return { id: p.id, label: p.label, heading: p.heading, body: p.body, bodyApplies: bodyOk,
          on: p.heading.toLowerCase() === nowHeading && (!bodyOk || p.body.toLowerCase() === nowBody) };
      }).filter(function (p) {
        /* where only the headings can change, two pairs with one heading font are one choice */
        var key = p.heading + (bodyOk ? '|' + p.body : '');
        if (had[key]) return false;
        had[key] = 1;
        return true;
      });
    } else {
      why.fontPairs = unsupportedReason('headingFont');
    }
    var shapes = [];
    if (canvas.design.supports('radius')) {
      var radius = String(canvas.design.get('radius'));
      shapes = P.SHAPES.map(function (s) { return { id: s.id, label: s.label, radius: s.radius, on: s.radius === radius }; });
    } else {
      why.shapes = unsupportedReason('radius');
    }
    return { palettes: palettes, fontPairs: fontPairs, shapes: shapes, brand: brand, brandOnly: !info, why: why };
  }
  function presetOf(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  /* the end of every choice: the ETB2B and portal logos take the ink for the ground they now stand on (their red
     square is part of the picture and never changes), and the change is one step */
  function presetApplied() {
    syncEtLogos();
    commit();
    designChanged();
    return true;
  }
  function applyPalette(id) {
    var all = !remounting && designPresets(), p = all && presetOf(all.palettes, id);
    if (!p) return false;
    var info = themesInfo();
    if (info) {
      themableSections(info);
      canvas.design.setColours({ theme: p.theme, accent: p.accent, bg: p.bg, surface: p.surface, text: p.text, muted: p.muted });
      /* light or dark: a dark palette turns a light banner dark too, as a dark theme does (gen-base.css) */
      canvas.doc.body.setAttribute('data-rv-mode', p.mode === 'dark' ? 'dark' : 'light');
    } else if (!canvas.design.set('themeColor', p.theme)) {
      // tried, and nothing on the page looked different: the palettes are put away with the reason
      designChanged();
      showToast(unsupportedReason('themeColor'), { kind: 'error' });
      return false;
    }
    return presetApplied();
  }
  function applyFontPair(id) {
    var all = !remounting && designPresets(), p = all && presetOf(all.fontPairs, id);
    if (!p) return false;
    var took = canvas.design.set('headingFont', stackFor(p.heading));
    if (p.bodyApplies && canvas.design.set('bodyFont', stackFor(p.body))) took = true;
    if (!took) { designChanged(); return false; }
    return presetApplied();
  }
  function applyShape(id) {
    var all = !remounting && designPresets(), s = all && presetOf(all.shapes, id);
    if (!s || !canvas.design.set('radius', s.radius)) return false;
    return presetApplied();
  }

  /* A picture given by its address is only used once it has been seen to load. Embedded pictures (data:) are
     refused: they would be saved inside the page. */
  function checkImageUrl(raw) {
    var url = String(raw == null ? '' : raw).trim();
    if (/^data:/i.test(url)) return Promise.resolve({ error: 'Paste the web address of a picture that is already online (https://…), not the picture itself.' });
    if (/^\/\//.test(url)) url = 'https:' + url;
    if (!/^https?:\/\/\S+$/i.test(url)) return Promise.resolve({ error: 'Enter the web address of a picture, starting with https://' });
    return new Promise(function (resolve) {
      var img = new Image(), done = false;
      function finish(result) { if (done) return; done = true; clearTimeout(timer); resolve(result); }
      var timer = setTimeout(function () { finish({ error: 'That image could not be loaded. Check the address and try again.' }); }, 15000);
      img.onload = function () { finish(img.naturalWidth ? { url: url } : { error: 'That image could not be loaded. Check the address and try again.' }); };
      img.onerror = function () { finish({ error: 'That image could not be loaded. Check the address and try again.' }); };
      img.src = url;
    });
  }

  /* ---------- the look of one text ----------
     For what the site-wide settings do not reach: one text or button gets its own font, size, weight or colour,
     as inline styles marked important so they hold against the site-wide heading rules. */
  function styleTarget() {
    if (!canvas || !selectedEl || !selectedEl.isConnected || recordOf(selectedEl)) return null;
    var kind = selectedEl.getAttribute('data-editable');
    return kind === 'text' || kind === 'button' ? selectedEl : null;
  }
  function hexOf(color) {
    var m = /(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(color || '');
    return m ? '#' + [m[1], m[2], m[3]].map(function (n) { return ('0' + (+n).toString(16)).slice(-2); }).join('') : '';
  }
  function selectedStyle() {
    var el = styleTarget();
    if (!el) return null;
    var cs = canvas.win.getComputedStyle(el);
    /* a size of its own is the one that was set, also while the canvas is at a phone's width, where the page shows
       it smaller (ownSize) */
    return { fontFamily: firstFamily(cs.fontFamily), fontSize: ownSize(el) || Math.round(parseFloat(cs.fontSize)) || 16, fontWeight: cs.fontWeight, color: hexOf(cs.color) };
  }
  /* The size one text was given here, in pixels (0 for none). It is written so that a phone shows a large one
     smaller (templates/_shared/rv-type.js phoneSafeSize: 52px set at a desk was 52px on a 390px phone, user test
     5 Dec 2026); wider than a phone it is exactly the size set. */
  function ownSize(el) {
    var T = window.RevampType;
    return T && T.ownSizePx && el.style.getPropertyPriority('font-size') === 'important' ? Math.round(T.ownSizePx(el.style.getPropertyValue('font-size'))) : 0;
  }
  function sizeValue(px) {
    var T = window.RevampType, n = parseInt(px, 10);
    return (T && T.phoneSafeSize && T.phoneSafeSize(n)) || n + 'px';
  }
  /* sizes set before they were written that way, on a site saved earlier: put right as it opens -> true when any changed */
  function phoneSafeSizes() {
    var T = window.RevampType;
    if (!canvas || !canvas.doc || !T || !T.phoneSafeSize) return false;
    var changed = false;
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-section] [style*="font-size"]'), function (el) {
      if (el.style.getPropertyPriority('font-size') !== 'important') return;
      var was = String(el.style.getPropertyValue('font-size')).trim();
      if (!/^\d+(?:\.\d+)?px$/.test(was)) return;
      var safe = T.phoneSafeSize(was);
      if (!safe || safe === was || /^\d+px$/.test(safe)) return;
      el.style.setProperty('font-size', safe, 'important');
      changed = true;
    });
    return changed;
  }
  function styleSelected(props) {
    var el = styleTarget();
    if (!el || remounting) { showToast('Select a text on the page first.'); return false; }
    props = props || {};
    function put(name, value) { el.style.setProperty(name, value, 'important'); }
    if (props.fontFamily) put('font-family', stackFor(props.fontFamily));
    if (props.fontSize) put('font-size', sizeValue(props.fontSize));
    if (props.fontWeight) put('font-weight', String(props.fontWeight));
    if (props.color) put('color', props.color);
    if (props.fontFamily) canvas.design.syncFonts();
    clearAiGenerated(el);
    commit();
    repositionToolbars();
    return true;
  }

  /* ---------- "Ask AI to edit" chat panel ---------- */
  /* kept in sync with tools/serve.js's DESIGN_FIELDS (same canvas.design vocabulary as the Design panel
     and create-event.html's "Let AI design it") */
  var CHAT_DESIGN_KEYS = ['themeColor', 'textColor', 'bgColor', 'headingColor', 'headingFont', 'bodyFont',
    'divider', 'animation', 'headingCase', 'headingAlign', 'headingWeight', 'bodyWeight', 'bodySize', 'headingSize', 'sectionSpacing', 'bgOpacity', 'heroVeil'];

  /* What the owner is asked to approve is written in the words the Design panel and the style toolbar use,
     never in the setting's internal name. */
  var CHAT_DESIGN_LABELS = {
    themeColor: 'Theme color', textColor: 'Text color', bgColor: 'Background color', headingColor: 'Heading color',
    headingFont: 'Heading font', bodyFont: 'Body font', headingCase: 'Heading text case', headingAlign: 'Heading alignment',
    headingWeight: 'Heading font weight', bodyWeight: 'Body font weight', bodySize: 'Body text size', headingSize: 'Heading size',
    sectionSpacing: 'Space between sections', divider: 'Line between sections', animation: 'Section animation',
    bgOpacity: 'Background opacity', heroVeil: 'Banner overlay'
  };
  var CHAT_DESIGN_CHOICES = {
    headingCase: { none: 'Headings as typed', uppercase: 'Headings in capitals', lowercase: 'Headings in lower case', capitalize: 'Headings with each word capitalized' },
    headingAlign: { left: 'Headings aligned left', center: 'Headings centered', right: 'Headings aligned right', justify: 'Headings justified' },
    divider: { none: 'No line between sections', line: 'A solid line between sections', dashed: 'A dashed line between sections', thick: 'A thick line between sections' },
    animation: { none: 'No section animation', fade: 'Sections fade in', rise: 'Sections rise in', pulse: 'Sections pulse' }
  };
  var CHAT_DESIGN_UNITS = { bodySize: ' px', headingSize: ' px', sectionSpacing: ' px', bgOpacity: '%', heroVeil: '%' };
  function designLabel(key) {
    if (CHAT_DESIGN_LABELS[key]) return CHAT_DESIGN_LABELS[key];
    var words = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  function designChangeHtml(key, value) {
    var v = String(value);
    if (/Color$/.test(key)) {
      var chip = /^#[0-9a-f]{3,8}$/i.test(v) ? ' <span class="cp-chip" style="background:' + v + '"></span>' : '';
      return escHtml(designLabel(key)) + chip + ' ' + escHtml(v);
    }
    var choices = CHAT_DESIGN_CHOICES[key];
    if (choices && choices[v]) return escHtml(choices[v]);
    return escHtml(designLabel(key) + ': ' + v + (CHAT_DESIGN_UNITS[key] || ''));
  }
  /* one setting as the change's card shows it (UX-099): in the Design panel's words, with a colour's swatch.
     -> { text, chip, after } drawn as text (taskCard), never as markup */
  function designLine(key, value) {
    var v = String(value);
    if (/Color$/.test(key)) return /^#[0-9a-f]{3,8}$/i.test(v) ? { text: designLabel(key), chip: v, after: v } : { text: designLabel(key) + ' ' + v };
    var choices = CHAT_DESIGN_CHOICES[key];
    if (choices && choices[v]) return { text: choices[v] };
    return { text: designLabel(key) + ': ' + v + (CHAT_DESIGN_UNITS[key] || '') };
  }
  /* the server names a value it refused as: themeColor ("navy"). Said as what it is and why nothing changed
     (UX-099); "color" as the labels beside it spell it, the product-wide spelling being a decision of its own */
  function skippedLabel(text) {
    var m = /^([A-Za-z]+) \("([^]*)"\)$/.exec(String(text));
    if (!m || CHAT_DESIGN_KEYS.indexOf(m[1]) === -1) return String(text);
    return designLabel(m[1]) + ' — “' + m[2] + '” isn’t ' + (/Color$/.test(m[1]) ? 'a color' : 'a setting') + ' this page can use, so it wasn’t changed.';
  }
  function sectionLabel(key) {
    var sec = canvas.sectionByKey(key);
    return (sec && sec.getAttribute('data-sec-name')) || designLabel(key);
  }

  function currentDesignContext() {
    var out = {};
    CHAT_DESIGN_KEYS.forEach(function (k) { try { out[k] = canvas.design.get(k); } catch (e) {} });
    return out;
  }

  /* Only text a visitor can see is offered to the AI and changed by it. Templates keep some text out of sight
     on purpose (a heading for search engines beside a headline that is a picture): an edit landing there would
     be reported as done while the page looks the same. The answer of a closed accordion item counts as seen —
     a visitor opens it. */
  function isShown(el) {
    var box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && canvas.win.getComputedStyle(el).visibility !== 'hidden';
  }
  function isVisibleText(node) {
    var el = node.parentElement, sec = el && el.closest('[data-rv-section]');
    if (!sec || sec.classList.contains('is-hidden-sec')) return false;
    if (canvas.win.getComputedStyle(el).visibility === 'hidden') return false;
    var range = canvas.doc.createRange();
    range.selectNodeContents(node);
    if (range.getClientRects().length) return true;
    var item = canvas.itemAround(el);
    return !!item && item !== el && isShown(item);
  }
  /* A section's text, one entry per DOM text node, as visibleTextNodes() finds it. An editable element's
     textContent can span several text nodes (a heading with a kicker <span>), and an edit replaces inside
     one node — so every string offered to the AI is one applyTextEdit() can find again. Button labels come
     separately: a label inside a text is already part of that text. */
  function visibleTextNodes(sec, selector) {
    var out = [], seen = [];
    Array.prototype.forEach.call(sec.querySelectorAll(selector), function (el) {
      var walker = canvas.doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) {
        if (seen.indexOf(node) !== -1 || !/\S/.test(node.nodeValue) || !isVisibleText(node)) continue;
        seen.push(node);
        out.push(node);
      }
    });
    return out;
  }
  function readable(node) { return node.nodeValue.replace(/\s+/g, ' ').trim(); }
  function sectionTextNodes(sec) {
    return visibleTextNodes(sec, '[data-editable="text"]').map(readable);
  }
  function sectionButtonLabels(sec) {
    return visibleTextNodes(sec, '[data-editable="button"]').filter(function (node) {
      return !node.parentElement.closest('[data-editable="text"]');
    }).map(readable);
  }
  /* true when what a visitor reads as the section's headline is a picture: the first heading shown holds an
     image and no text, or no heading is shown at all while the section keeps one out of sight beside a picture */
  function hasImageHeadline(sec) {
    var headings = Array.prototype.slice.call(sec.querySelectorAll('h1, h2, h3'));
    var first = headings.filter(isShown)[0];
    if (first) return !/\S/.test(first.textContent) && !!first.querySelector('img, svg');
    return headings.some(function (h) { return /\S/.test(h.textContent); }) &&
      Array.prototype.some.call(sec.querySelectorAll('[data-editable="image"]'), isShown);
  }
  /* What the AI is shown of the page: each section's texts. A page can hold more than fits (an imported site
     is one section of several hundred texts), so the texts that share a word or a number with what was
     asked go first and the rest fill what room is left — an instruction about "2026" must be shown every
     text with 2026 in it, wherever on the page it is. */
  var CHAT_TEXTS_BUDGET = 60000;      // characters, over the whole page
  function sectionsContext(instruction, focusId) {
    var words = String(instruction || '').toLowerCase().match(/[a-z0-9][a-z0-9'’&.-]{2,}/g) || [];
    var asked = function (t) { var low = t.toLowerCase(); return words.some(function (w) { return low.indexOf(w) !== -1; }); };
    var secs = canvas.sections();
    var share = Math.max(1500, Math.floor(CHAT_TEXTS_BUDGET / Math.max(1, secs.length)));
    var P = aiPictures(), help = P ? aiPictureHelpers() : null;
    /* each section's pictures (RevampAiPicture.describe), all read on the desktop layout in one go whatever device the
       canvas shows, as the picture is made for it (owner, 16 Nov 2026: a picture made for a frame has its shape). A
       section that cannot be read is sent without them: the message is never held back for it. */
    var picInfo = P ? onDesktop(function () {
      return secs.map(function (sec) {
        try { return plainPictureInfo(P.describe(sec, help)); }
        catch (err) { if (window.console) console.warn('[ETB2B AI] the pictures of a section could not be read:', err); return null; }
      });
    }) : [];
    return secs.map(function (sec, at) {
      // the key, not the type: an edit must reach the one section it was proposed for, copies included
      var id = sec.getAttribute('data-rv-key');
      var short = function (t) { return t.slice(0, 200); };
      var all = sectionTextNodes(sec).map(short).filter(function (t, i, list) { return list.indexOf(t) === i; });
      var room = id && id === focusId ? Math.max(share, 8000) : share, texts = [];   // the selected section in full
      all.filter(asked).concat(all.filter(function (t) { return !asked(t); })).forEach(function (t) {
        if (room <= 0) return;
        texts.push(t);
        room -= t.length + 4;
      });
      // back in page order, which is how the section reads
      texts.sort(function (a, b) { return all.indexOf(a) - all.indexOf(b); });
      var out = { id: id, name: sec.getAttribute('data-sec-name') || id, texts: texts };
      /* ETB2B's top bar and footer: never changed by ETB2B AI (functions/lib/api-chat.js chatShared) */
      if (pinnedSection(sec)) out.shared = true;
      if (sec.classList.contains('is-hidden-sec')) out.hidden = true;
      /* a section with no record to show yet (data-rv-empty: an agenda with no sessions) is not on the live page or
         the preview either: the AI must not put pictures there unasked (QA, 16 Nov 2026: a new picture, paid for, went
         into an Agenda visitors never see). showsWhen: what it waits for ('sessions', 'speakers'…) */
      else if (sec.hasAttribute('data-rv-empty')) { out.hidden = true; out.showsWhen = String(sec.getAttribute('data-rv-empty') || '').slice(0, 40); }
      var buttons = sectionButtonLabels(sec).slice(0, 8).map(short);
      if (buttons.length) out.buttons = buttons;
      if (hasImageHeadline(sec)) out.imageHeadline = true;
      /* for a new picture (RevampAiPicture.describe): what the section is (the banner, the navigation, the footer,
         Content's own records), which of its pictures can be replaced and whether it has a background to take
         one — so the AI asks instead of guessing, and the server checks the same facts. A section that cannot be
         read is sent without them: the message is never held back for it. */
      var pic = picInfo[at];
      if (pic) Object.keys(pic).forEach(function (k) { out[k] = pic[k]; });
      /* what the section really shows, read from the page itself (the server's page facts, functions/lib/api-chat.js
         chatPageFacts): how many pictures it draws, and the logo unit with what it reads — so the AI never calls a
         banner that has its picture empty because a screenshot left the picture out (owner, 16 Nov 2026) */
      var facts = pageFactsOf(sec);
      if (facts) { out.shows = facts.shows; if (facts.logoUnit) out.logoUnit = facts.logoUnit; }
      return out;
    });
  }
  /* -> { shows: n, logoUnit: { present, text } | null } for a section, or null when it cannot be read. A picture is an
     <img> with an address (not a placeholder, not the logo unit's or a logo's own) or a background picture of the
     section or of one of its first PAGE_FACT_ELS elements. */
  var PAGE_FACT_ELS = 150;
  function pageFactsOf(sec) {
    try {
      var win = canvas.win, n = 0, seen = {};
      var logoSel = '[data-rv-logo-unit], [data-rv-logo], [data-rv-etnav]';
      Array.prototype.forEach.call(sec.querySelectorAll('img'), function (img) {
        var src = String(img.currentSrc || img.getAttribute('src') || '').trim();
        if (!src || /^data:/i.test(src) || (img.closest && img.closest(logoSel)) || seen[src]) return;
        seen[src] = true;
        n++;
      });
      var els = [sec].concat(Array.prototype.slice.call(sec.querySelectorAll('*'), 0, PAGE_FACT_ELS));
      els.forEach(function (el) {
        if (el.closest && el !== sec && el.closest(logoSel)) return;
        var bg = win && win.getComputedStyle ? win.getComputedStyle(el).backgroundImage : '';
        (String(bg || '').match(/url\(\s*["']?(https?:[^"')]+)["']?\s*\)/gi) || []).forEach(function (u) {
          u = u.replace(/^url\(\s*["']?|["']?\s*\)$/g, '');
          if (!seen[u]) { seen[u] = true; n++; }
        });
      });
      /* the logo unit: its picture's address and the banner's tone — never its alt text, which is not what it shows
         (TechGig Pro, 19 Nov 2026: a skyline photo with the alt "TechGig Pro"); the server shows the AI the picture itself */
      var unit = sec.querySelector('[data-rv-logo-unit]'), logoUnit = null;
      if (unit) {
        var im = unit.querySelector('img.rv-lu-img:not(.rv-lu-dark)') || (unit.tagName === 'IMG' ? unit : unit.querySelector('img'));
        var hero = unit.closest('.hero-root');
        logoUnit = { present: true, src: im ? String(im.currentSrc || im.getAttribute('src') || '').slice(0, 2000) : '', tone: hero && hero.classList.contains('hero-on-dark') ? 'dark' : 'light' };
      } else {
        /* a banner with no logo that can hold one: the logo tool stays offered, for when the owner asks for it (chat-logo.js absent) */
        var home = logoHome();
        if (home && sec.contains(home)) logoUnit = { present: false, canHold: true, tone: home.closest('.hero-root').classList.contains('hero-on-dark') ? 'dark' : 'light' };
      }
      return { shows: Math.min(999, n), logoUnit: logoUnit };
    } catch (err) {
      if (window.console) console.warn('[ETB2B AI] what a section shows could not be read:', err);
      return null;
    }
  }

  /* ---------- ETB2B AI's panel: the view this file draws into ----------
     The shared panel (editor-chat-client.js on etb2b-chat.js) draws the turns; this file only says what goes in
     them, through the view (see the top of the file). Every sentence the chat part of this file adds is here. */
  var CHAT_TEXT = {
    looking: 'ETB2B AI is looking at your page (a few seconds)…',
    reading: 'ETB2B AI is reading your request…',
    applying: 'ETB2B AI is applying your change…',
    showing: 'Showing it on the page…',
    stillApplying: 'One moment — ETB2B AI is still applying your last change.',
    stillAnswering: 'One moment — ETB2B AI is still answering your last message.',
    notReady: 'The page is still loading. Send your message again in a moment.',
    stoppedWaiting: 'Stopped. Your page is unchanged.',          // the editor's words for it, as its error lines say (UX-097)
    stopping: 'Stopping after the step in progress…',
    /* the change's own Stop, on its card while it is being applied (the panel's Stop is for a message still waiting
       for its answer: that one gives the words back for Try again, which here would make the same change twice) */
    stop: 'Stop',
    stopLabel: 'Stop this change',
    stopTitle: 'Stop after the step in progress. What is already done stays on the page, and Undo takes it back.',
    stopPressed: 'Stopping…',
    stoppedStep: 'not done — you pressed Stop',
    stoppedReplay: 'Stopped — nothing on the page changed.',
    notKept: 'This message could not be saved to your conversation history; the answer below still stands.',
    nothingToUndo: 'There is no change of mine on the page to undo. Undo in the top bar steps back through your own edits.',
    leftAsIs: 'I left it as it is.',
    undoBusy: 'One moment — ETB2B AI is still applying a change.',
    unclear: 'I couldn’t tell whether that is about this page. Name the part of the page, for example “the hero”.',
    noEventPictures: 'Pictures can be attached once the site belongs to an event.',
    trayFull: 'The tray above the message box is full: remove a picture from it, then try again.',
    uploadFailed: 'That picture could not be uploaded. Please try again.',
    sameReason: 'not done, for the same reason as above',
    show: 'Show',
    showTitle: 'Show this on the page',
    picturesAttached: function (n) { return n + ' picture' + (n === 1 ? '' : 's') + ' attached'; },
    stoppedAfter: function (n, of) { return 'Stopped after ' + n + ' of ' + of + ' step' + (of === 1 ? '' : 's') + '. Undo takes back what was done.'; },
    /* why a section's rework was not done, by the server's code (its own sentence is written for a whole request) */
    rework: {
      'ai-timeout': 'it took too long, so it was stopped', 'ai-quota': 'ETB2B AI was busy', 'ai-unavailable': 'ETB2B AI was busy',
      'ai-blocked': 'ETB2B AI couldn’t work with that request', 'ai-bad-output': 'ETB2B AI’s answer wasn’t a usable section',
      'ai-config': 'ETB2B AI is switched off right now'
    }
  };
  var chatView = null, chatViewWarned = false;
  function viewCan(name) {
    if (chatView && typeof chatView[name] === 'function') return true;
    if (!chatView && !chatViewWarned && window.console) { chatViewWarned = true; console.warn('[ETB2B AI] the panel is not there yet: what the chat would show is dropped'); }
    return false;
  }
  function chatThread() { return viewCan('thread') ? chatView.thread() : null; }
  /* a reason as the end of a sentence: the server's own may already end with a full stop (or two) */
  function stopDot(s) { return String(s == null ? '' : s).replace(/\s*\.+\s*$/, ''); }
  /* role: 'ai' | 'ai error' | 'user' (only a turn read back: the panel draws a new message itself). Returns the
     element inside the message where pictures and the change's card go; with no panel a detached one, so a change
     still goes ahead in full. o: { at } for a turn read back, { context, pictures } for its message */
  function appendChatMsg(role, text, o) {
    var parts = String(role).split(' ');
    var words = String(text == null ? '' : text);
    o = o || {};
    var got = null;
    try {
      if (parts[0] === 'user') { if (viewCan('user')) got = chatView.user(words, o); }
      else if (viewCan('ai')) got = chatView.ai(words, { error: parts[1] === 'error', at: o.at });
    } catch (err) { if (window.console) console.error(err); }
    if (got && got.nodeType === 1 && got.parentNode) return got;
    var holder = document.createElement('div'), inner = document.createElement('div');
    holder.appendChild(inner);
    return inner;
  }

  /* One proposed text edit: the first visible text node of the section (in its texts and button labels) that
     contains `find`. Only that substring of that one node is replaced — as text, never as markup — so nested
     markup (a heading's kicker <span>) is untouched. `find` was read from the whitespace-collapsed text the
     AI was shown, so it is matched with the same tolerance against the node's raw value. */
  function findToRegex(find) {
    return new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  }
  /* every text of the section that holds the words to change: "change 2026 to 2027" means all of them */
  function locateTextEdit(edit) {
    var sec = edit && canvas.sectionByKey(edit.sectionId);
    if (!sec || !edit.find || edit.find === edit.replace) return null;
    var re = findToRegex(edit.find);
    var nodes = visibleTextNodes(sec, '[data-editable="text"], [data-editable="button"]').filter(function (n) { return re.test(n.nodeValue); });
    return nodes.length ? { node: nodes[0], nodes: nodes, re: re } : null;
  }
  /* returns the first element whose text changed, or null when the text is no longer there. log: each text's words
     before and after go in it ({ sectionId, before, after, aiMarked }), so this change can later be taken back on its
     own (undoByInverse) */
  function applyTextEdit(edit, log) {
    var at = locateTextEdit(edit);
    if (!at) return null;
    var replacement = String(edit.replace == null ? '' : edit.replace);
    var all = new RegExp(at.re.source, 'g');
    var sec = canvas.sectionByKey(edit.sectionId);
    var aiMarked = !!(sec && sec.hasAttribute('data-ai-generated'));
    at.nodes.forEach(function (node) {
      var was = node.nodeValue;
      node.nodeValue = was.replace(all, function () { return replacement; });
      if (log && node.nodeValue !== was) log.push({ sectionId: edit.sectionId, before: was, after: node.nodeValue, aiMarked: aiMarked });
    });
    return at.node.parentElement;
  }

  /* ---------- ETB2B AI's changes, and taking them back ----------
     What the AI answers with is applied at once (runAiTurn): there is nothing to accept (the owner, 28 Oct 2026).
     Each applied change keeps the page as it was just before it — a checkpoint, kept in this browser too, so it
     outlives a reload — and the forms it made. Undo on its message:
       - while the change is still the newest step on the page: one step back, as the top bar's Undo does;
       - after later edits: the page goes back to the checkpoint as a step of its own (the top bar's Undo brings it
         back), once the owner has confirmed that what was done after it goes too;
     and the forms it made are deleted (kept when the saved site uses one, and the owner told). The server is told,
     so the conversation and the event's History say it was undone. */
  var aiTurns = [];                 // { turnId, order, before, ptr, formIds, pageChanged, status, button, result }
  var aiTurnOrder = 0;
  var AI_CHECKPOINTS_KEPT = 15;
  function checkpointKey(turnId) { return eventId && turnId ? 'rv.aiTurn.' + eventId + '.' + turnId : ''; }
  function keepCheckpoint(t) {
    var key = checkpointKey(t.turnId);
    if (!key || !t.before) return;
    localPut(key, { before: t.before, after: t.after, formIds: t.formIds, pageChanged: t.pageChanged, inverse: t.inverse || null, at: Date.now() });
    /* only the newest few are kept in this browser */
    var kept = aiTurns.filter(function (x) { return x.turnId && x.before; });
    kept.slice(0, Math.max(0, kept.length - AI_CHECKPOINTS_KEPT)).forEach(function (x) {
      x.before = null;
      if (window.RevampStore && RevampStore.remove) RevampStore.remove(checkpointKey(x.turnId)).catch(function () {});
      if (x.button && x.status !== 'undone') { x.button.disabled = true; x.button.title = 'This change is too long ago to undo from the chat. Use Undo in the top bar.'; }
    });
  }
  /* the window's size, "1440x900", for a QA note about an AI turn (functions/lib/ai-learn.js): what was on screen */
  function chatScreen() {
    var w = 0, h = 0;
    try { w = Math.round(window.innerWidth || 0); h = Math.round(window.innerHeight || 0); } catch (e) { return undefined; }
    return w > 0 && h > 0 ? w + 'x' + h : undefined;
  }
  /* -> a promise that settles either way. keepalive: sent as the page goes (the tab is closing) */
  function reportTurn(turnId, status, done, notDone, keepalive) {
    if (!eventId || !turnId || !window.RevampAuth) return Promise.resolve();
    var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: eventId, turnId: turnId, status: status, done: done || [], notDone: notDone || [], screen: chatScreen() }) };
    if (keepalive) opts.keepalive = true;
    return Promise.resolve(RevampAuth.authedFetch('/api/chat/turn', opts)).then(function () {}, function () {});
  }
  function markUndone(t, note) {
    t.status = 'undone';
    if (t.button) { t.button.disabled = true; t.button.textContent = 'Undone'; }
    if (t.card) { t.card.status('undone'); t.card.note(note || 'The page is back to how it was before this change.'); }
    // the folded bar's Undo for this change (UX-094) says "Undone" with the card's
    if (t.peekFn && viewCan('markUndone')) { try { chatView.markUndone(t.peekFn); } catch (err) { if (window.console) console.error(err); } }
    syncCardSaves(isDirty());
  }
  /* Takes back a change of settings and wording only (t.inverse), leaving everything done since: each text the change
     reworded gets its old words back where it still reads as the change left it, and the settings go back to how they
     were, if nothing has changed them since. -> null when it cannot be done so (the settings were changed since),
     else { left: [texts changed again since, left as they are] } */
  function undoByInverse(t) {
    var inv = t.inverse, cur = canvas.snapshot(undoStack[undoPtr]);
    if (!inv || !t.before || !t.after) return null;
    var designBack = inv.design && inv.design.length;
    if (designBack && (cur.html !== t.after.html || cur.body !== t.after.body || cur.design !== t.after.design)) return null;
    var left = [];
    /* every text of the section, shown or not: an answer in a closed accordion item is still the one it changed */
    function textsOf(sec) {
      var out = [];
      Array.prototype.forEach.call(sec.querySelectorAll('[data-editable="text"], [data-editable="button"]'), function (el) {
        var walker = canvas.doc.createTreeWalker(el, NodeFilter.SHOW_TEXT), n;
        while ((n = walker.nextNode())) if (out.indexOf(n) === -1) out.push(n);
      });
      return out;
    }
    (inv.text || []).slice().reverse().forEach(function (c) {
      var sec = canvas.sectionByKey(c.sectionId);
      var node = sec ? textsOf(sec).filter(function (n) { return n.nodeValue === c.after; })[0] : null;
      if (!node) { left.push(c); return; }
      node.nodeValue = c.before;
      if (c.aiMarked) sec.setAttribute('data-ai-generated', 'true');
    });
    if (designBack) {
      var back = canvas.snapshot(undoStack[undoPtr]);
      back.html = t.before.html; back.body = t.before.body; back.design = t.before.design;
      canvas.restore(back, restoreOpts());
      syncEtLogos();             // the ET logo in the version the old look needs
    }
    if (left.length === (inv.text || []).length && !designBack) return { left: left, nothing: true };
    commitNow();
    return { left: left };
  }
  /* -> Promise<boolean undone>; t.undoWhy says why not: 'busy' (ETB2B AI is applying a change), 'gone' (its
     checkpoint is not in this browser), 'kept' (the person kept their later edits), 'changed' (what it changed has
     been changed again since) */
  function undoAiTurn(t, quiet) {
    if (!t || t.status === 'undone' || !canvas || remounting) return Promise.resolve(false);
    t.undoWhy = '';
    if (aiWorking) { t.undoWhy = 'busy'; showToast('One moment — ETB2B AI is still applying a change.'); return Promise.resolve(false); }
    deselect();
    flush();
    var later = aiTurns.filter(function (x) { return x.order > t.order && x.status !== 'undone' && x.status !== 'failed' && x.pageChanged; });
    var newest = t.pageChanged && t.ptr === undoPtr && !later.length;
    /* the page exactly as this change left it (after a reload, say): nothing done since would be lost, so no question */
    var untouched = !newest && !later.length && t.after && canvas.sameSnapshot && canvas.sameSnapshot(canvas.snapshot(), t.after);
    var note = '';
    if (t.pageChanged && !newest && !untouched) {
      // said by the caller: the card already reads it, and "undo that" answers with it
      if (!t.before) { t.undoWhy = 'gone'; return Promise.resolve(false); }
      /* settings and wording only: taken back on their own, so the person's later edits stay (QA, UX-092) */
      var alone = later.length ? null : undoByInverse(t);
      if (alone && alone.nothing) {
        t.undoWhy = 'changed';
        if (t.card) t.card.note('Nothing to take back: the words this change wrote have been changed again since.');
        return Promise.resolve(false);
      }
      if (alone) {
        note = 'Undone — the page is back to how it was before this change; your later edits stay.' +
          (alone.left.length ? ' ' + alone.left.length + (alone.left.length === 1 ? ' text it changed was' : ' texts it changed were') + ' edited again since, so ' + (alone.left.length === 1 ? 'it was' : 'they were') + ' left as you have ' + (alone.left.length === 1 ? 'it' : 'them') + '.' : '');
        return Promise.resolve(finishUndo(t, [t], note));
      }
      if (!quiet) {
        var own = Math.max(0, undoPtr - t.ptr - later.length);
        var q = workSafety.undoQuestion(later.length, own);
        return ask({ title: q.title, text: q.text, actions: [
          { key: 'keep', label: 'Keep my edits', kind: 'secondary', autofocus: true },
          { key: 'undo', label: 'Undo all of it', kind: 'danger' }
        ] }).then(function (answer) {
          if (answer !== 'undo') { t.undoWhy = 'kept'; return false; }
          if (!canvas || remounting || aiWorking) return false;
          canvas.restore(t.before, restoreOpts()); commitNow();
          return finishUndo(t, [t].concat(later), '');
        });
      }
    }
    if (t.pageChanged) {
      if (newest) undo();
      else { canvas.restore(t.before, restoreOpts()); commitNow(); }
    }
    return Promise.resolve(finishUndo(t, [t].concat(newest ? [] : later), note));
  }
  /* the change (and what went with it) marked undone, the server told, and the forms it made deleted */
  function finishUndo(t, gone, note) {
    gone.forEach(function (x) { markUndone(x, x === t ? note : ''); reportTurn(x.turnId, 'undone'); });
    var forms = [].concat.apply([], gone.map(function (x) { return x.formIds || []; }));
    if (!forms.length || !formsApi()) return true;
    return formsApi().deleteCreated(forms).then(function (results) {
      var said = ['Undone — the page is back to how it was before this change.'];
      results.forEach(function (r) {
        if (!r.kept) said.push('The form “' + r.name + '” was deleted.');
        else if (r.inUse) said.push('The form “' + r.name + '” was kept because the saved site uses it.');
        else said.push('The form “' + r.name + '” could not be deleted (' + (r.error || 'please try again') + '); delete it in the Forms panel.');
      });
      markUndone(t, said.join(' '));
      formsChanged();
      return true;
    });
  }
  /* the newest change of the AI that is still on the page */
  function lastAiTurn() {
    var live = aiTurns.filter(function (x) { return (x.status === 'applied' || x.status === 'partly') && (x.pageChanged || (x.formIds || []).length); });
    return live[live.length - 1] || null;
  }

  /* ---------- the AI's forms on the page (ctaLinks, formEmbeds of POST /api/chat-edit) ---------- */
  /* the button of a section whose label is `text` (as the AI was shown it: whitespace collapsed, any case) */
  function buttonByLabel(sec, text) {
    if (!sec) return null;
    var want = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!want) return null;
    var hit = visibleTextNodes(sec, '[data-editable="button"]').filter(function (node) {
      return !node.parentElement.closest('[data-editable="text"]') && readable(node).toLowerCase() === want;
    })[0];
    return hit ? hit.parentElement.closest('[data-editable="button"]') : null;
  }
  /* the words of a button replaced, keeping its markup (an icon beside the words stays) */
  function setButtonWords(el, text) {
    var walker = canvas.doc.createTreeWalker(el, 4), node, first = null;
    while ((node = walker.nextNode())) {
      if (!/\S/.test(node.nodeValue)) continue;
      if (!first) { first = node; node.nodeValue = text; } else node.nodeValue = '';
    }
    if (!first) el.appendChild(canvas.doc.createTextNode(text));
  }
  /* A new button in a section, made like the section's main one (its Register button, else its first button)
     and placed right after it; a section with no button gets the Add panel's plain button. */
  function newButtonIn(sec, text) {
    var primary = sec.querySelector('a[data-register-cta]') ||
      Array.prototype.filter.call(sec.querySelectorAll('a.btn, a.button, a[class*="btn"], a.hero-btn'), isShown)[0] || null;
    if (primary && !primary.closest('[data-rv-form-preview]')) {
      var copy = canvas.copyOf(primary);
      copy.removeAttribute('id');
      Array.prototype.forEach.call(copy.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
      setButtonWords(copy, text);
      primary.after(copy);
      primary.after(canvas.doc.createTextNode(' '));
      canvas.adoptElement(copy);
      canvas.retag(copy);
      return copy;
    }
    var a = canvas.doc.createElement('a');
    a.className = 'rv-block-button';
    a.setAttribute('data-editable', 'button');
    a.textContent = text;
    contentBox(sec).appendChild(a);
    canvas.ensureBlockStyle();
    return a;
  }
  /* ids: the AI's refs -> the ids of the forms just made. Fills changedEls / done / said like the rest of Apply. */
  function applyFormOps(ids, ctaLinks, formEmbeds, changedEls, done, said) {
    var api = formsApi();
    if (!api) return;
    var idOf = function (ref) { return ids[ref] || ref; };
    ctaLinks.forEach(function (c) {
      var sec = canvas.sectionByKey(c.sectionId), form = api.get(idOf(c.form)), label = sectionLabel(c.sectionId);
      if (!isLive(sec) || !form) { said.push('A button in “' + label + '” was not linked: ' + (form ? 'the section is no longer on the page.' : 'its form does not exist.')); return; }
      var dest = { href: '#rv-form-' + form.id, register: !!form.countsAsRegistration, form: form.id };
      if (c.buttonText) {
        var el = buttonByLabel(sec, c.buttonText);
        if (!el) { said.push('“' + c.buttonText + '” in “' + label + '” is no longer on the page, so it was not linked.'); return; }
        var a = anchorOf(el) || (el.tagName === 'A' ? el : linkHost(el));
        writeLink(a, dest);
        clearAiGenerated(a);
        changedEls.push(a);
        done.push('“' + c.buttonText + '” in “' + label + '” opens “' + form.name + '”');
      } else {
        var text = String(c.newButtonLabel).replace(/\s+/g, ' ').trim().slice(0, 40);
        var made = newButtonIn(sec, text);
        writeLink(made, dest);
        clearAiGenerated(made);
        changedEls.push(made);
        done.push('new button “' + text + '” in “' + label + '” opens “' + form.name + '”');
      }
    });
    formEmbeds.forEach(function (e) {
      var form = api.get(idOf(e.form));
      if (!form) { said.push('A form was not put on the page: it does not exist.'); return; }
      if (e.sectionId) {
        var sec = canvas.sectionByKey(e.sectionId);
        if (!isLive(sec)) { said.push('“' + form.name + '” was not put on the page: its section is no longer there.'); return; }
        var embed = api.makeEmbed(canvas.doc, form.id, false);
        contentBox(sec).appendChild(embed);
        clearAiGenerated(embed);
        changedEls.push(embed);
        done.push('“' + form.name + '” put in “' + sectionLabel(e.sectionId) + '”');
        return;
      }
      var after = e.afterSectionId ? canvas.sectionByKey(e.afterSectionId) : null;
      var heading = String(e.heading || form.title || form.name).replace(/\s+/g, ' ').trim().slice(0, 80);
      var intro = String(e.intro || form.intro || 'Fill in your details below.').trim().slice(0, 300);
      var secEl = canvas.createGenericSection(heading, api.sectionHtml(form, heading, intro), restoreOpts().siteCss);
      canvas.insertSection(secEl, isLive(after) ? after : null);
      canvas.retag(secEl);
      changedEls.push(secEl);
      done.push('new section “' + heading + '” with the form “' + form.name + '”');
    });
  }

  /* ---------- a new picture, made by ETB2B AI and put in at once ----------
     The owner, 3 Nov 2026: asked for one ("a new hero picture of the Mumbai skyline at dusk", "give the agenda a
     background picture"), ETB2B AI makes ONE picture under the site's picture rules and puts it in straight away;
     Undo brings the old one back, as with every other change it makes (it is placed inside the turn's one undo
     step and checkpoint). The chat's answer only says what will be made and where — newPicture: { n, sectionId,
     placement, slot, apply: 'swap' | 'rework', kind, alt, subject }. The picture itself is made by a second call
     on the same route that sends nothing but the turn's id, so its subject is always the one the server checked
     and kept, never words read from this page. Which element takes it, and what is never touched (the logo unit,
     the ET logo, Content's own photos), is editor-ai-picture.js's (RevampAiPicture), the same code that tells the
     AI what each section holds (sectionsContext). Picture-making is offered to the AI only while that part is
     loaded (canMakePictures), so the AI never answers with a picture this page could not put in. */

  /* aiPictureRules:begin
     The decisions about a new picture that need nothing but what they are given: whether the AI's answer about it
     can be used, when phase 2 is asked again, how a failure is worded, whether a reworked section really shows the
     picture, and when a picture read back with the conversation is offered again. They are kept apart from the
     editor so they can be tested on their own: functions/lib/ai-picture-panel.test.js runs the code between the
     two aiPictureRules marks in node, so nothing in it may use the rest of this file. */
  var aiPictureRules = (function () {
    var WHERE = { hero: 'banner picture', background: 'background', picture: 'picture' };
    /* the pictures one message numbers: six attached, then up to 32 taken out of documents, with room (chat-picture.js) */
    var MAX_NUMBERED = 40;
    var UNUSABLE = 'The new picture — the answer about it could not be used. Ask again';
    /* A section of Content's records reworked to take the new picture (a background it did not have) is kept only
       if each of its records comes out as it was (RevampAiPicture.recordsState); otherwise it is put back and this
       is what the owner is told, the picture waiting in the tray (the lead's decision, 3 Nov 2026, finding B) */
    var RECORDS_CHANGED = 'left as it was — putting the new picture in would have changed what it shows from Content (a name, a role, a photo, a logo or a link)';
    var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
    function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

    /* an entry of the change (a section rework) that names the new picture by its number */
    function usesPicture(entry, n) {
      return !!n && !!entry && Array.isArray(entry.pictures) && entry.pictures.indexOf(n) !== -1;
    }
    /* The answer's newPicture, checked against this page before anything is paid for.
       c: { loaded: the part that puts pictures in (RevampAiPicture) is there, eventId, turnId,
            attached: [url] sent with the message, known(sectionId): that section is on the page,
            edits: the change's section reworks }
       -> { ask } to make and put in, or { note } said in its place (nothing is made) */
    function checkAsk(ask, c) {
      var n = parseInt(ask && ask.n, 10), attached = c.attached || [];
      // its number follows the pictures attached to the message (at most 6) and those taken out of documents (at most
      // 32, docPicturesOf), and is none of theirs; the later pictures of a plan (c.extraNumbers: up to MAX_JOBS - 1)
      // take the numbers after the first's
      var top = MAX_NUMBERED + 1 + (c.extraNumbers > 0 && c.extraNumbers < MAX_JOBS ? c.extraNumbers : 0);
      var shaped = !!ask && typeof ask === 'object' && n >= 1 && n <= top && !attached[n - 1] &&
        typeof ask.placement === 'string' && has(WHERE, ask.placement) && (ask.apply === 'swap' || ask.apply === 'rework');
      if (!c.loaded) return { note: 'The new picture — this editor could not load the part that puts pictures in. Reload the editor and ask again' };
      if (!c.eventId || !c.turnId) return { note: 'The new picture could not be started — ask again' };
      if (!shaped) return { note: UNUSABLE };
      if (!c.known(ask.sectionId)) return { note: 'The new picture — the section it was for is no longer on the page' };
      // a rework puts it in: without one that names it, the picture would be paid for and never placed
      if (ask.apply === 'rework' && !(c.edits || []).some(function (e) { return usesPicture(e, n); })) return { note: UNUSABLE };
      return { ask: {
        n: n, sectionId: ask.sectionId, placement: ask.placement, slot: Math.max(0, parseInt(ask.slot, 10) || 0), apply: ask.apply,
        kind: String(ask.kind || ''), alt: String(ask.alt || '').replace(/\s+/g, ' ').trim().slice(0, 150),
        subject: String(ask.subject || '').replace(/\s+/g, ' ').trim().slice(0, 140),
        /* the shape it is made in ('16:9'; a frame's size '1152:380'): a frame a rework adds is held to it (fitFrame) */
        frame: /^\d{1,5}:\d{1,5}$/.test(String(ask.frame || '')) ? String(ask.frame) : ''
      } };
    }
    /* Phase 2 again, or not? r: its last answer, { ok, status, body } or null (no answer at all).
       s: { retried, waited (ms since the first ask), waitMs }.
       'retry': no answer, or an error page from in front of the API — asked once more: the server answers a picture
         it already made without making another [C9];
       'wait':  the server is still making it (409) — asked again in a few seconds, which costs nothing, for as long
         as waitMs;
       'stop':  this answer stands. */
    function nextRequest(r, s) {
      if ((!r || (!r.body && r.status >= 500)) && !s.retried) return 'retry';
      if (r && r.status === 409 && s.waited < s.waitMs) return 'wait';
      return 'stop';
    }
    /* Phase 2 asked until its answer stands (nextRequest). once() -> Promise<answer | null>, never rejected;
       wait(ms) -> Promise; now() -> ms. -> Promise<the answer that stands | null> */
    function askUntilAnswered(once, wait, now, waitMs, pollMs) {
      var since = now(), retried = false;
      function ask() {
        return once().then(function (r) {
          var next = nextRequest(r, { retried: retried, waited: now() - since, waitMs: waitMs });
          if (next === 'retry') { retried = true; return ask(); }
          if (next === 'wait') return wait(pollMs).then(ask);
          return r;
        });
      }
      return ask();
    }
    /* phase 2's answer -> { url } of the new picture, or { why } it is not there, in plain words; { url, held: true,
       why } for a picture made but kept off the page (its check found people, words or a logo where its place takes
       none, twice): it goes to the tray, and why is said.
       madeHere(url): the address is one of this event's own generated pictures [C14] */
    var HELD = 'The new picture did not pass its check, so I did not put it on the page.';
    function outcome(r, madeHere) {
      var url = r && r.ok && r.body && typeof r.body.url === 'string' ? r.body.url : '';
      if (url && madeHere(url)) {
        var got = r.body.held === true ? { url: url, held: true, why: String(r.body.heldWhy || '').replace(/\s+/g, ' ').trim().slice(0, 400) || HELD } : { url: url };
        /* the advanced picture assistant (W2): the point the picture is about, for the page's object-position; for a
           picture kept off the page, the edit its Critic says would fix it ("Fix it" asks for it) */
        var f = r.body.focus;
        if (f && typeof f === 'object' && +f.x >= 0 && +f.x <= 1 && +f.y >= 0 && +f.y <= 1) got.focus = { x: +f.x, y: +f.y };
        if (got.held && typeof r.body.fix === 'string' && r.body.fix.replace(/\s+/g, '')) got.fix = r.body.fix.replace(/\s+/g, ' ').trim().slice(0, 300);
        return got;
      }
      return { why: url ? 'The picture came back from an address that is not this event’s own, so it was not used. Nothing on your site changed — ask again.'
        : r && r.body && r.body.error ? String(r.body.error)
        : r ? 'The picture could not be made (error ' + r.status + '). Nothing on your site changed — ask again.'
        : 'ETB2B AI could not be reached to make the picture. Nothing on your site changed — check your connection and ask again.' };
    }
    /* A picture that could not be made. The server's sentence says the site did not change, which is true of a
       message that asked only for the picture. itemCount: what the message planned to change, the picture's own item
       included; reworksWithIt: the reworks that only put the picture in (they go with it). When the message changes
       other things too, the sentence says that no picture changed instead. */
    function failedLine(why, itemCount, reworksWithIt) {
      var others = itemCount - 1 - reworksWithIt > 0;
      return others ? String(why).replace(/Nothing on (your|the) (site|page) changed/, 'No picture was changed') : String(why);
    }
    /* Is the picture at url drawn by this markup or CSS (a reworked section, and its own stylesheet)? Only where a
       picture is drawn from counts: an <img>'s or <source>'s src and srcset, a video's poster, an svg <image>'s
       href, a CSS url() (a style="" one too). The address named in an alt text, a link or a data- attribute does
       not show it. Its WebP copies (pictures.storeVariants: "<address>.rv-<hash>.<w>x<h>.w<width>.webp") count as
       it. */
    function shows(text, url) {
      text = String(text || '');
      if (!text || !url) return false;
      var u = escRe(url) + '(?:\\.rv-[0-9a-f]{8}\\.\\d+x\\d+\\.w\\d+\\.webp)?(?:\\?[^"\'\\s)&]*)?';
      var q = '(?:["\']|&quot;|&#39;)';
      return new RegExp('\\s(?:src|poster)\\s*=\\s*' + q + u + q, 'i').test(text) ||
        new RegExp('\\ssrcset\\s*=\\s*' + q + '(?:[^"\']*?[\\s,])?' + u + '(?=[\\s,"\']|&quot;|&#39;)', 'i').test(text) ||
        new RegExp('<image\\b[^>]*\\s(?:xlink:)?href\\s*=\\s*' + q + u + q, 'i').test(text) ||
        new RegExp('url\\(\\s*' + q + '?' + u + q + '?\\s*\\)', 'i').test(text);
    }
    /* A picture ETB2B AI made, read back with the conversation: is "Use this picture" (into the tray) offered under
       it? status: its change's; onPage: whether the page shows it now (null: not known). A change that went through
       ("applied") put it in — one whose picture was not put in always ends "partly" or "failed" — and an undone one
       was taken back on purpose. A "partly" one may have left it out: offered unless the page shows it. Any other
       (not done, closed while it was being made) never put it in. */
    function offerAgain(status, onPage) {
      if (status === 'applied' || status === 'undone') return false;
      if (status === 'partly') return onPage !== true;
      return true;
    }
    /* The pictures taken out of documents (functions/lib/doc-pictures.js answerList), as the answer numbers them after
       the `after` pictures attached to the message: each { n, url, page, doc, w, h } kept only when its number is past
       those and its address is one of this event's own document pictures (…/events/<eventId>/chat-docs/<key>/<file>.jpg).
       -> [{ n, url, page, doc, w, h }] */
    function docPicturesOf(list, after, theEvent) {
      var out = [], seen = {}, own = 'https://storage.googleapis.com/';
      var re = new RegExp('^' + escRe(own) + '[a-z0-9._-]+/events/' + escRe(String(theEvent || '')) + '/chat-docs/\\d{14}-[a-z0-9]{6}/[a-z0-9-]+\\.jpg$');
      if (!theEvent) return out;
      (Array.isArray(list) ? list : []).forEach(function (p) {
        var n = parseInt(p && p.n, 10), url = p && typeof p.url === 'string' ? p.url : '';
        if (!(n > after && n <= MAX_NUMBERED) || seen[n] || !re.test(url)) return;
        seen[n] = true;
        out.push({ n: n, url: url, page: Math.max(1, parseInt(p.page, 10) || 1), doc: String(p.doc || '').replace(/\s+/g, ' ').trim().slice(0, 120),
          w: Math.max(0, parseInt(p.w, 10) || 0), h: Math.max(0, parseInt(p.h, 10) || 0) });
      });
      return out;
    }
    /* The pictures an answer asks to make (the advanced picture assistant, functions/lib/picture-job.js): its
       pictureJobs, at most MAX_JOBS, each with its own number k (0 to 3, each once; else its place in the list), else
       its one newPicture as job 0; [] with none. Each is then checked as one picture always is (checkAsk).
       -> [ask with k] */
    var MAX_JOBS = 4;
    function jobsOf(answer) {
      var a = answer && typeof answer === 'object' ? answer : {}, out = [], used = {};
      if (Array.isArray(a.pictureJobs) && a.pictureJobs.length) {
        a.pictureJobs.slice(0, MAX_JOBS).forEach(function (j, i) {
          if (!j || typeof j !== 'object') return;
          /* a number given twice: the first keeps it, the other is dropped */
          var k = typeof j.k === 'number' && j.k >= 0 && j.k < MAX_JOBS && Math.floor(j.k) === j.k ? j.k : i;
          if (used[k]) return;
          used[k] = true;
          var one = {};
          Object.keys(j).forEach(function (f) { one[f] = j[f]; });
          one.k = k;
          out.push(one);
        });
        return out;
      }
      if (!a.newPicture || typeof a.newPicture !== 'object') return out;
      var only = {};
      Object.keys(a.newPicture).forEach(function (f) { only[f] = a.newPicture[f]; });
      only.k = 0;
      return [only];
    }
    return { WHERE: WHERE, RECORDS_CHANGED: RECORDS_CHANGED, usesPicture: usesPicture, checkAsk: checkAsk, nextRequest: nextRequest, askUntilAnswered: askUntilAnswered, outcome: outcome,
      failedLine: failedLine, shows: shows, offerAgain: offerAgain, docPicturesOf: docPicturesOf, MAX_NUMBERED: MAX_NUMBERED, jobsOf: jobsOf, MAX_JOBS: MAX_JOBS };
  })();
  /* aiPictureRules:end */

  var AI_PICTURE_WHERE = aiPictureRules.WHERE;
  /* how long a picture the server is still making is waited for: the server may make a second one when the first
     fails its check (functions/lib/chat-picture.js, all within its 180 s deadline; 240 s when the Director or the
     Critic works on it, ADVANCED_DEADLINE_MS, with a repair), then store it */
  var AI_PICTURE_WAIT_MS = 280000;
  var AI_PICTURE_POLL_MS = 5000;
  function aiPictures() {
    var P = window.RevampAiPicture;
    return P && typeof P.describe === 'function' && typeof P.slotOf === 'function' && typeof P.target === 'function' &&
      typeof P.place === 'function' && typeof P.unitState === 'function' && typeof P.recordsState === 'function' ? P : null;
  }
  /* the event's banner video is playing on the site (Design › Banner video): a new banner picture would not be seen */
  function heroVideoOn() {
    if (!heroVideo) return false;
    var core = window.RevampHeroVideoCore;
    try { return core && core.clean ? !!core.clean(heroVideo) : heroVideo.enabled !== false; } catch (e) { return false; }
  }
  /* what RevampAiPicture needs to know of this editor (its "h"): the canvas, the event, whether the banner video plays */
  function aiPictureHelpers() {
    return { canvas: canvas, eventId: eventId, videoOn: heroVideoOn() };
  }
  /* fn() measured on the desktop layout (editor-canvas.js atDesktop): what the AI is told of the pictures, which one a
     new picture takes the place of and the frame it is made for are all read on the same layout, whatever device the
     canvas shows */
  function onDesktop(fn) {
    return canvas && typeof canvas.atDesktop === 'function' ? canvas.atDesktop(fn) : fn();
  }
  /* Storage's public address of a file kept with this event (events/<id>/…), as RevampCore.uploadImage and the
     server store them. This page does not know the bucket's name, so any bucket name is accepted there. */
  function ownPictureRe(rest) {
    var id = String(eventId || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('^https://storage\\.googleapis\\.com/[a-z0-9][a-z0-9._-]{1,220}/events/' + id + '/' + rest + '(\\?v=\\d+)?$');
  }
  function isOwnPicture(url) { return !!eventId && ownPictureRe('[^?#\\s"\'()<>\\\\]+').test(String(url || '')); }
  /* a picture ETB2B AI made is used only from this event's own generated pictures: anything else the answer
     carried is not put on the page [C14] */
  function madeHere(url) { return !!eventId && ownPictureRe('generated/[A-Za-z0-9._-]+').test(String(url || '')); }
  /* the 1-based place of a selected picture among its section's pictures as the AI is shown them (describe's
     list), 0 when it is not one of them — so "this picture" means that one, also on the server */
  function pictureSlotOf(sec, el) {
    var P = aiPictures();
    if (!P || !sec || !el) return 0;
    try { return Math.max(0, parseInt(onDesktop(function () { return P.slotOf(sec, el, aiPictureHelpers()); }), 10) || 0); }
    catch (err) { if (window.console) console.warn('[ETB2B AI] the selected picture could not be found among its section\'s pictures:', err); }
    return 0;
  }
  /* What the AI is told of a section's pictures (sectionsContext): only plain values, never an element */
  function plainPictureInfo(d) {
    var out = {};
    if (!d || typeof d !== 'object') return out;
    if (d.role) out.role = String(d.role);
    if (d.video) out.video = true;
    if (d.heroMode) out.heroMode = String(d.heroMode);
    var p = d.pics;
    if (p && typeof p === 'object') {
      out.pics = {
        slots: Math.max(0, parseInt(p.slots, 10) || 0),
        list: (Array.isArray(p.list) ? p.list : []).slice(0, 6).map(function (x) {
          if (x == null || typeof x !== 'object') return String(x == null ? '' : x);
          var o = {};
          Object.keys(x).forEach(function (k) { if (typeof x[k] === 'string' || typeof x[k] === 'number' || typeof x[k] === 'boolean') o[k] = x[k]; });
          return o;
        }),
        background: !!p.background,
        heroTarget: String(p.heroTarget || ''),
        wide: p.wide === true,
        /* the size of the place a new background or banner picture would fill: it is made in that shape */
        frame: p.frame && +p.frame.w > 0 && +p.frame.h > 0 ? { w: Math.round(+p.frame.w), h: Math.round(+p.frame.h) } : null,
        own: (Array.isArray(p.own) ? p.own : []).filter(isOwnPicture).slice(0, 4)
      };
    }
    return out;
  }
  function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  /* POST /api/chat-edit { step: 'picture', turnId[, job] }: the turn's picture made and stored, or the one already made
     for it. With no answer at all (the connection dropped, or an error page from in front of the API) it is asked once
     more: the server answers a picture it already made without making another [C9]. While the server says it is
     still being made (409), it is asked again every few seconds, which costs nothing. k: which of the turn's pictures
     (aiPictureRules.jobsOf; the request names it only past the first, so a turn of one picture asks as it always did).
     -> Promise<{ ok, status, body } | null> — null: no answer */
  function requestPicture(turnId, k) {
    if (!window.RevampAuth || !RevampAuth.authedFetch) return Promise.resolve(null);
    var ask = { eventId: eventId, step: 'picture', turnId: turnId };
    if (k > 0 && k < aiPictureRules.MAX_JOBS) ask.job = k;
    function once() {
      return RevampAuth.authedFetch('/api/chat-edit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ask)
      }).then(function (res) {
        return res.text().then(function (text) {
          var body = null;
          try { body = JSON.parse(text); } catch (e) { /* not JSON: an error page from in front of the API */ }
          return { ok: res.ok, status: res.status, body: body };
        });
      }).then(null, function () { return null; });
    }
    return aiPictureRules.askUntilAnswered(once, pause, function () { return Date.now(); }, AI_PICTURE_WAIT_MS, AI_PICTURE_POLL_MS);
  }
  /* a picture's own size, read by loading it: -> Promise<{ w, h } | null>, never rejected, at most PICTURE_SIZE_MS */
  var PICTURE_SIZE_MS = 6000;
  function pictureSize(url) {
    return new Promise(function (resolve) {
      var img = new Image(), done = false;
      function end(v) { if (done) return; done = true; clearTimeout(t); img.onload = img.onerror = null; resolve(v); }
      var t = setTimeout(function () { end(null); }, PICTURE_SIZE_MS);
      img.onload = function () { end(img.naturalWidth > 0 && img.naturalHeight > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null); };
      img.onerror = function () { end(null); };
      img.src = url;
    });
  }
  /* the picture ETB2B AI made, small, under its message. follow: it arrives while the owner waits for the change,
     so the conversation is kept at its end as it grows (unless the owner has scrolled up to read something) */
  function drawMadePicture(bubble, url, about, follow) {
    if (!bubble || !url) return null;
    var thread = follow ? chatThread() : null;
    var atEnd = function () { return !!thread && thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80; };
    var wasAtEnd = atEnd();
    var box = document.createElement('div');
    box.className = 'chat-made-pic';
    var im = document.createElement('img');
    im.alt = about ? 'New picture: ' + about : 'New picture made by ETB2B AI';
    if (wasAtEnd) im.addEventListener('load', function () { thread.scrollTop = thread.scrollHeight; });
    im.src = url;
    box.appendChild(im);
    bubble.appendChild(box);
    /* the newest picture, made while the owner waits: what can be changed in it, one click each */
    if (follow) drawPictureChips(bubble, { url: url, about: about });
    if (wasAtEnd) thread.scrollTop = thread.scrollHeight;
    return box;
  }
  /* ETB2B AI's edits of the picture it just made (plan of 16 Nov 2026 §6.7): Brighter · Warmer · Wider · Remove people ·
     Another version under the newest picture, and "3 options" when that switch is on (owner, 16 Nov 2026: off unless
     turned on). A chip sends its words as the owner's own message, so it goes through the same checks as any message
     and is its own change, with its own Undo. Shown only when the server says this person's picture edits are on (the
     answer's pictureEdits; pictureVariants for the options), and only under the newest picture: the words say "the last
     picture you made". */
  var PICTURE_CHIPS = [
    { key: 'brighter', label: 'Brighter', say: 'Make the last picture you made a little brighter; change nothing else.' },
    { key: 'warmer', label: 'Warmer', say: 'Make the last picture you made warmer; change nothing else.' },
    { key: 'wider', label: 'Wider', say: 'Make the last picture you made wider so it fills its frame; keep the middle as it is.' },
    { key: 'no-people', label: 'Remove people', say: 'Remove the people from the last picture you made; change nothing else.' },
    { key: 'another', label: 'Another version', say: 'Make another version of the last picture you made, for the same place.' },
    { key: 'options', label: '3 options', say: 'Show me 3 options for the last picture you made, for the same place.', variants: true }
  ];
  var pictureAbilities = { edits: false, variants: false };
  /* what the server said this person's ETB2B AI may do with pictures, from each answer (kept until the next says) */
  function notePictureAbilities(answer) {
    if (!answer || typeof answer !== 'object') return;
    if (typeof answer.pictureEdits === 'boolean') pictureAbilities.edits = answer.pictureEdits;
    if (typeof answer.pictureVariants === 'boolean') pictureAbilities.variants = answer.pictureVariants;
  }
  function drawPictureChips(bubble, job) {
    if (!bubble || !job || !job.url || !viewCan('ask')) return null;
    var list = PICTURE_CHIPS.filter(function (c) { return c.variants ? pictureAbilities.variants : pictureAbilities.edits; });
    if (!list.length) return null;
    /* one row, under the newest picture */
    var where = chatThread() || document;
    Array.prototype.slice.call(where.querySelectorAll('.chat-pic-chips')).forEach(function (old) { if (old.parentNode) old.parentNode.removeChild(old); });
    var row = document.createElement('div');
    row.className = 'chat-pic-chips';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Change this picture');
    list.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-pic-chip';
      b.setAttribute('data-chip', c.key);
      b.textContent = c.label;
      b.title = c.say;
      b.addEventListener('click', function () {
        /* while a message is being answered or applied, a chip waits for the owner's next click */
        if (aiWorking || sending || !viewCan('ask')) return;
        chatView.ask(c.say);
      });
      row.appendChild(b);
    });
    bubble.appendChild(row);
    return row;
  }
  /* The elements a picture is put on, as they were, so a placement that has to be taken back is taken back exactly.
     What a placement may change inside an element is kept too: an <svg> icon's drawing, and the <source>s of the
     <picture> around an <img> (they are taken out, or they would be shown instead of the new picture). */
  function keepPictureEls(els) {
    var all = [];
    els.forEach(function (el) {
      if (!el || el.nodeType !== 1) return;
      all.push(el);
      if (el.parentElement && el.parentElement.tagName === 'PICTURE') all.push(el.parentElement);
    });
    return all.filter(function (el, i) { return all.indexOf(el) === i; }).map(function (el) {
      var inner = el.namespaceURI === 'http://www.w3.org/2000/svg' || el.tagName === 'PICTURE';
      return { el: el, attrs: Array.prototype.map.call(el.attributes, function (a) { return [a.name, a.value]; }), inner: inner ? el.innerHTML : null };
    });
  }
  function putPictureElsBack(kept) {
    kept.forEach(function (k) {
      Array.prototype.slice.call(k.el.attributes).forEach(function (a) { k.el.removeAttribute(a.name); });
      k.attrs.forEach(function (a) { k.el.setAttribute(a[0], a[1]); });
      if (k.inner !== null) k.el.innerHTML = k.inner;
    });
  }
  function sameLogoUnit(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
  /* every logo unit on the page, as editor-ai-picture.js reads it (unitState); the pictures in each where that part is not loaded */
  function logoUnitsState() {
    var P = aiPictures();
    if (P && P.unitState) return P.unitState(canvas.doc);
    return Array.prototype.map.call(canvas.doc.querySelectorAll('[data-rv-logo-unit]'), function (u) {
      return Array.prototype.map.call(u.querySelectorAll('img'), function (img) { return (img.classList.contains('rv-lu-dark') ? 'dark=' : '') + (img.getAttribute('src') || ''); }).join(' ') + '|' + String(u.textContent || '').replace(/\s+/g, ' ').trim();
    }).join('\n');
  }

  /* An AI answer of kind "edit", applied at once (the owner, 28 Oct 2026: no proposal to accept). Its message is the
     AI's own sentence; under it, while it works, what is being done; then what really changed and what could not
     be done, with Undo. The page as it was just before is kept as the change's checkpoint (undoAiTurn). The
     server is told how it went, so the conversation remembers it (and the event's History has it).
     -> Promise that settles when the change is on the page (or could not be made). */
  function plainText(html) { var d = document.createElement('div'); d.innerHTML = html; return String(d.textContent || '').replace(/\s+/g, ' ').trim(); }
  /* sent: { pictureEl, sentAt } — the picture the owner had selected when the message was sent (a new picture
     replaces it), and when it was sent: "Took" counts the wait for the answer too (UX-097) */
  function runAiTurn(result, turnId, attached, sent) {
    // a copy: the new picture takes its number in it once made, for the rework that uses it (picturesFor)
    attached = (attached || []).slice();
    sent = sent || {};
    /* the pictures taken out of a document (owner, 16 Nov 2026: "use the images from this pdf"), numbered after the
       attached ones: the answer says which address each number is, its page and its size */
    var docPics = {}, sizes = {};
    aiPictureRules.docPicturesOf(result.docPictures, attached.length, eventId).forEach(function (p) {
      attached[p.n - 1] = p.url;
      docPics[p.n] = p;
      if (p.w && p.h) sizes[p.n] = { w: p.w, h: p.h };
    });
    /* the pictures an entry names by number, as { n, url } for the request that reworks its section — with the size of
       a document's picture or of the new picture once made, so its frame takes its shape (never stretched: the frame
       crops it); the new picture a rework adds as the section's picture also with the shape it was made in (frame
       'W:H'), which the rework gives its frame. A background covers the section: no frame, so no shape or size. */
    function picturesFor(entry) {
      return (entry.pictures || []).map(function (n) {
        if (!attached[n - 1]) return null;
        var isNew = !!np && n === np.n, one = { n: n, url: attached[n - 1] };
        if (isNew && np.apply === 'rework' && np.placement === 'picture' && np.frame) one.frame = np.frame;
        /* a later picture of the plan, the same way */
        var ex = isNew ? null : extraOf(n);
        if (ex && ex.np.apply === 'rework' && ex.np.placement === 'picture' && ex.np.frame) one.frame = ex.np.frame;
        var s = sizes[n];
        if (s && s.w && s.h && !(isNew && np.placement === 'background')) { one.w = s.w; one.h = s.h; }
        if (ex && ex.np.placement === 'background') { delete one.w; delete one.h; }
        return one;
      }).filter(Boolean);
    }
    /* "attached picture 2", or "picture 7 from page 9 of “deck.pdf”", for the change's card */
    function pictureWords(list) {
      return list.map(function (x) {
        var d = docPics[x.n];
        return d ? 'picture ' + x.n + ' from page ' + d.page + (d.doc ? ' of “' + d.doc + '”' : '') : 'attached picture ' + x.n;
      }).join(', ');
    }
    var design = {}, notes = [];
    Object.keys(result.design || {}).forEach(function (k) {
      if (canvas.design.supports(k)) design[k] = result.design[k];
      else notes.push(escHtml(designLabel(k) + ' — ' + unsupportedReason(k)));
    });
    /* ETB2B's top bar and footer are never changed by ETB2B AI (the server leaves them out too: functions/lib/api-chat.js
       chatShared); what still names them is left out here, and said once */
    var sharedLeft = false;
    var sharedSec = function (id) { var sec = id && canvas.sectionByKey(id); return !!sec && pinnedSection(sec); };
    var notShared = function (x) { if (x && sharedSec(x.sectionId)) { sharedLeft = true; return false; } return true; };
    var textEdits = [];
    (result.textEdits || []).filter(notShared).forEach(function (t) {
      if (locateTextEdit(t)) textEdits.push(t);
      else notes.push(escHtml(sectionLabel(t.sectionId)) + ' — &ldquo;' + escHtml(t.find) + '&rdquo; is not a text visitors can see in this section');
    });
    (result.skipped || []).forEach(function (s) { notes.push(escHtml(skippedLabel(s))); });

    /* what goes beyond a setting or a wording: sections reworked, hidden, removed, moved or added */
    var known = function (id) { return !!(id && canvas.sectionByKey(id)); };
    var edits = (result.sectionEdits || []).filter(function (e) { return e && known(e.sectionId) && e.instruction; }).filter(notShared);
    var ops = (result.sectionOps || []).filter(function (o) { return o && known(o.sectionId); }).filter(notShared);
    var additions = (result.newSections || []).filter(function (n) { return n && n.instruction; });

    /* a new picture to make: checked against this page before anything is paid for */
    var P = aiPictures(), np = null;
    /* pictures taken out of a document, each put where a section already has a picture (the server checked the place
       against what this editor told it; editor-ai-picture.js finds the element and puts the picture in: no rework) */
    var swaps = (result.pictureSwaps || []).filter(function (s) { return s && known(s.sectionId) && !!docPics[s.picture]; }).filter(notShared);
    if (swaps.length && !P) {
      notes.push('The pictures from the document — this editor could not load the part that puts pictures in. Reload the editor and ask again');
      swaps = [];
    }
    /* document photos offered, not placed (a photo that shows people, or one whose people check is missing: the owner,
       17 Nov 2026 — never put on the page by ETB2B AI itself, in any section): drawn under the message once the change
       is done, each with "Put it in" (one click, its own Undo), and the card's last line says they were offered */
    var docOffers = docOffersOf(result.docOffers, docPics);
    var swapWhere = function (s) { return s.placement === 'background' ? ' as its background' : s.placement === 'hero' ? ' as the banner picture' : ''; };
    var usesNew = function (e) { return !!np && aiPictureRules.usesPicture(e, np.n); };
    if (result.newPicture) {
      var checked = aiPictureRules.checkAsk(result.newPicture, { loaded: !!P, eventId: eventId, turnId: turnId, attached: attached, known: known, edits: edits });
      if (checked.note) notes.push(checked.note);
      else {
        np = checked.ask;
        np.label = sectionLabel(np.sectionId);     // named now, while the section is there: it may be gone by the time the picture is made
      }
    }
    /* The plan's other pictures (functions/lib/picture-plan.js, switch `plan`: up to 4 in one message), jobs 1 to 3: each
       checked as the first is, made beside it (two at a time), and put in its place as soon as the change is applied —
       never one held by its check. One that is an option for the first ("Show 3 options": variantOf 0) is not placed:
       it waits under the message for the owner to choose. The first picture keeps its own path above (np, madePic,
       S.picMake, S.picPlace); each other one is a job of its own: { k, np, madePic, step: { make, place }, option, told }. */
    var extras = [], extraLost = [];
    if (np) aiPictureRules.jobsOf(result).forEach(function (j) {
      if (!j || !(j.k > 0)) return;
      var c2 = aiPictureRules.checkAsk(j, { loaded: !!P, eventId: eventId, turnId: turnId, attached: attached, known: known, edits: edits, extraNumbers: aiPictureRules.MAX_JOBS - 1 });
      if (c2.note || c2.ask.n === np.n || extras.some(function (x) { return x.np.n === c2.ask.n; })) { notes.push(c2.note || 'A new picture — the answer about it could not be used. Ask again'); extraLost.push(parseInt(j.n, 10)); return; }
      var J = { k: j.k, np: c2.ask, madePic: null, step: {}, option: j.variantOf === 0, told: false, line: '' };
      J.np.label = sectionLabel(J.np.sectionId);
      extras.push(J);
    });
    /* a rework that would have put in a picture that is not made goes with it */
    for (var lostAt = edits.length - 1; lostAt >= 0; lostAt--) {
      if (extraLost.some(function (n) { return aiPictureRules.usesPicture(edits[lostAt], n); })) edits.splice(lostAt, 1);
    }
    /* the plan's job a rework puts in, by its number (null for none) */
    function extraUsing(e) { return extras.filter(function (J) { return aiPictureRules.usesPicture(e, J.np.n); })[0] || null; }
    function extraOf(n) { return extras.filter(function (J) { return J.np.n === n; })[0] || null; }
    var OP_WORDS = { hide: 'hide', show: 'show again', remove: 'remove', move: 'move' };
    var items = Object.keys(design).map(function (k) { return designChangeHtml(k, design[k]); })
      .concat(textEdits.map(function (t) {
        var where = escHtml(sectionLabel(t.sectionId)) + ' — ';
        return t.replace ? where + 'change &ldquo;' + escHtml(t.find) + '&rdquo; to &ldquo;' + escHtml(t.replace) + '&rdquo;'
          : where + 'remove &ldquo;' + escHtml(t.find) + '&rdquo;';
      }))
      .concat(ops.map(function (o) {
        return escHtml(sectionLabel(o.sectionId)) + ' — ' + OP_WORDS[o.op] + ' this section' +
          (o.op === 'move' ? (o.beforeSectionId && known(o.beforeSectionId) ? ' to just before ' + escHtml(sectionLabel(o.beforeSectionId)) : ' to the end of the page') : '');
      }))
      .concat(edits.map(function (e) {
        return escHtml(sectionLabel(e.sectionId)) + ' — rework: ' + escHtml(e.instruction) +
          (picturesFor(e).length ? ' <em>(uses ' + escHtml(pictureWords(picturesFor(e))) + ')</em>' : '') +
          (usesNew(e) || extraUsing(e) ? ' <em>(uses the new picture)</em>' : '');
      }))
      .concat(additions.map(function (n) { return 'New section &ldquo;' + escHtml(n.name) + '&rdquo;' + (n.afterSectionId && known(n.afterSectionId) ? ' after ' + escHtml(sectionLabel(n.afterSectionId)) : '') + ' — ' + escHtml(n.instruction); }))
      .concat(swaps.map(function (s) { return escHtml(sectionLabel(s.sectionId)) + ' — put in ' + escHtml(pictureWords([{ n: s.picture }])) + swapWhere(s); }));

    /* forms: new ones made first, then buttons that open them and forms put in the page (the server checked
       the shapes; what this page can no longer find is said, never silently left out) */
    var fApi = formsApi();
    var newForms = fApi ? (result.newForms || []).filter(function (n) {
      return n && n.ref && n.form && String(n.form.name || '').trim() && Array.isArray(n.form.fields) && n.form.fields.length;
    }) : [];
    var refNames = {};
    newForms.forEach(function (n) { refNames[n.ref] = String(n.form.name).trim(); });
    var nameOfForm = function (ref) { return refNames[ref] || (fApi && formName(ref)) || ''; };
    var ctaLinks = [], formEmbeds = [];
    (fApi ? result.ctaLinks || [] : []).forEach(function (c) {
      if (!c || !known(c.sectionId)) { if (c) notes.push('A button for a form in a section that is no longer on the page'); return; }
      if (!nameOfForm(c.form)) { notes.push(escHtml(sectionLabel(c.sectionId)) + ' — a button for a form that does not exist'); return; }
      if (c.buttonText && !buttonByLabel(canvas.sectionByKey(c.sectionId), c.buttonText)) {
        notes.push(escHtml(sectionLabel(c.sectionId)) + ' — there is no button &ldquo;' + escHtml(c.buttonText) + '&rdquo; to link');
        return;
      }
      if (!c.buttonText && !String(c.newButtonLabel || '').trim()) return;
      if (!c.buttonText && sharedSec(c.sectionId)) { sharedLeft = true; return; }
      ctaLinks.push(c);
    });
    (fApi ? result.formEmbeds || [] : []).forEach(function (e) {
      if (!e) return;
      if (!nameOfForm(e.form)) { notes.push('A form to embed that does not exist'); return; }
      if (e.sectionId && !known(e.sectionId)) { notes.push('The form &ldquo;' + escHtml(nameOfForm(e.form)) + '&rdquo; — the section to put it in is no longer on the page'); return; }
      if (e.sectionId && sharedSec(e.sectionId)) { sharedLeft = true; return; }
      formEmbeds.push(e);
    });
    if (!fApi && ((result.newForms || []).length || (result.ctaLinks || []).length || (result.formEmbeds || []).length)) {
      notes.push('Forms — this editor could not load the forms part, so forms were left out. Reload the editor and ask again');
    }
    items = items.concat(newForms.map(function (n) {
      var f = n.form, bits = [(f.fields.length) + ' field' + (f.fields.length === 1 ? '' : 's')];
      if (f.needsApproval) bits.push('needs approval');
      if (f.countsAsRegistration) bits.push('counts as a registration');
      return 'New form &ldquo;' + escHtml(f.name) + '&rdquo; — ' + escHtml(bits.join(', '));
    })).concat(ctaLinks.map(function (c) {
      var where = escHtml(sectionLabel(c.sectionId)) + ': ';
      return c.buttonText ? where + '&ldquo;' + escHtml(c.buttonText) + '&rdquo; opens &ldquo;' + escHtml(nameOfForm(c.form)) + '&rdquo;'
        : where + 'new button &ldquo;' + escHtml(String(c.newButtonLabel).trim().slice(0, 40)) + '&rdquo; opens &ldquo;' + escHtml(nameOfForm(c.form)) + '&rdquo;';
    })).concat(formEmbeds.map(function (e) {
      if (e.sectionId) return escHtml(sectionLabel(e.sectionId)) + ': embed the form &ldquo;' + escHtml(nameOfForm(e.form)) + '&rdquo;';
      return 'New section ' + (e.afterSectionId && known(e.afterSectionId) ? 'after &ldquo;' + escHtml(sectionLabel(e.afterSectionId)) + '&rdquo;' : 'before the footer') +
        ' with the form &ldquo;' + escHtml(nameOfForm(e.form)) + '&rdquo;';
    }));
    if (sharedLeft) notes.push('ETB2B’s top bar and footer — they are the same on every ETB2B event site, so ETB2B AI does not change them');
    /* the new logo the server made and stored (functions/lib/chat-logo.js): put in the banner's logo unit (placeChatLogo) */
    var logo = result.logoUnit && typeof result.logoUnit === 'object' && /^https:\/\//i.test(String(result.logoUnit.url || '')) ? result.logoUnit : null;
    if (logo && !canvas.doc.querySelector('[data-rv-logo-unit]') && !logoHome()) { notes.push('The new logo — the banner no longer has a logo in it, so it was not put in'); logo = null; }
    var logoWords = logo ? String(logo.words || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (logo) items.push('The banner’s logo — the new logo' + (logoWords ? ' with &ldquo;' + escHtml(logoWords) + '&rdquo; in it' : '') + ', a copy kept with the event');
    if (np) items.push('New picture for &ldquo;' + escHtml(np.label) + '&rdquo; (' + AI_PICTURE_WHERE[np.placement] + '): ' + escHtml(np.subject));
    extras.forEach(function (J) { items.push((J.option ? 'Another option for &ldquo;' : 'New picture for &ldquo;') + escHtml(J.np.label) + '&rdquo; (' + AI_PICTURE_WHERE[J.np.placement] + '): ' + escHtml(J.np.subject)); });
    var cannot = (Array.isArray(result.unsupported) ? result.unsupported : []).map(function (u) { return String(u).trim(); }).filter(Boolean);
    var usable = items.length > 0;
    var notDone = notes.map(plainText).concat(cannot.map(function (c) { return 'I can’t do this here: ' + c; }));

    var bubble = appendChatMsg('ai', result.summary);
    var card = taskCard(bubble.parentNode);
    // live: made in this session, so its card offers Save while the page is not saved (drawCardSave); the time it
    // took counts from when the message was sent (UX-097), not from when applying began
    var t = { turnId: turnId || '', order: ++aiTurnOrder, before: null, ptr: -1, formIds: [], pageChanged: false, status: 'applying', button: null, card: card, result: result, startedAt: sent.sentAt || Date.now(), bubble: bubble, live: true };
    // the Undo of the folded bar (UX-094) is this change's Undo, through one function the panel can match
    t.peekFn = function () { return undoAiTurn(t); };
    /* the change as steps, planned before anything is done — each lit as it runs and as it ends. A step about one
       section offers "Show" once it is done (UX-094); the design and wording steps say what they become (UX-099) */
    var S = {};
    // the new picture is made first (before forms, before the page changes): every later step may need it
    if (np) {
      S.picMake = card.step('Make a new picture: ' + (np.subject || np.alt || 'as you asked'));
      if (np.apply === 'swap') S.picPlace = card.step('Put it in “' + np.label + '” as its ' + AI_PICTURE_WHERE[np.placement], null, { key: np.sectionId });
    }
    /* each later picture of the plan: its own steps (an option has no place step: it waits for the owner) */
    extras.forEach(function (J) {
      J.step.make = card.step((J.option ? 'Make another option: ' : 'Make a new picture: ') + (J.np.subject || J.np.alt || 'as you asked'));
      if (J.np.apply === 'swap' && !J.option) J.step.place = card.step('Put it in “' + J.np.label + '” as its ' + AI_PICTURE_WHERE[J.np.placement], null, { key: J.np.sectionId });
    });
    if (newForms.length) S.forms = card.step(newForms.length === 1 ? 'Create the form “' + refNames[newForms[0].ref] + '”' : 'Create ' + newForms.length + ' forms');
    if (logo) {
      var logoSec = (canvas.doc.querySelector('[data-rv-logo-unit]') || logoHome()).closest('[data-rv-section]');
      S.logo = card.step('Put the new logo in the banner' + (logoWords ? ' with “' + logoWords + '”' : ''), null, { key: logoSec ? logoSec.getAttribute('data-rv-key') || '' : '' });
    }
    if (Object.keys(design).length) S.design = card.step('Update the design', null, { lines: Object.keys(design).map(function (k) { return designLine(k, design[k]); }) });
    var textBy = {};
    textEdits.forEach(function (te) { (textBy[te.sectionId] = textBy[te.sectionId] || []).push(te); });
    Object.keys(textBy).forEach(function (sid) {
      var all = textBy[sid], pairs = all.slice(0, 2).map(function (te) { return te.replace ? '“' + te.find + '” → “' + te.replace + '”' : '“' + te.find + '” removed'; });
      if (all.length > 2) pairs.push('and ' + (all.length - 2) + ' more');
      S['text:' + sid] = card.step('Change the wording in “' + sectionLabel(sid) + '”', null, { key: sid, lines: pairs });
    });
    var OP_STEP = { hide: 'Hide', show: 'Show', remove: 'Remove', move: 'Move' };
    ops.forEach(function (o, i) { S['op' + i] = card.step(OP_STEP[o.op] + ' “' + sectionLabel(o.sectionId) + '”', null, { key: o.op === 'remove' ? '' : o.sectionId }); });
    swaps.forEach(function (s, i) { S['swap' + i] = card.step('Put ' + pictureWords([{ n: s.picture }]) + ' in “' + sectionLabel(s.sectionId) + '”' + swapWhere(s), null, { key: s.sectionId }); });
    /* the pictures from a document an entry puts in */
    var docPicturesIn = function (entry) { return picturesFor(entry).filter(function (x) { return !!docPics[x.n]; }); };
    var jobSteps = edits.map(function (e) {
      var fromDoc = docPicturesIn(e);
      return card.step('Rework “' + sectionLabel(e.sectionId) + '”' + (usesNew(e) || extraUsing(e) ? ' with the new picture' : fromDoc.length ? ' with ' + pictureWords(fromDoc) : ''), null, { key: e.sectionId });
    })
      .concat(additions.map(function (n) { return card.step('Add the section “' + n.name + '”'); }));
    if (ctaLinks.length || formEmbeds.length) S.formOps = card.step(ctaLinks.length && formEmbeds.length ? 'Link buttons to forms and place forms on the page'
      : ctaLinks.length ? 'Link ' + (ctaLinks.length === 1 ? 'a button' : ctaLinks.length + ' buttons') + ' to ' + (ctaLinks.length === 1 ? 'its form' : 'their forms')
      : 'Place ' + (formEmbeds.length === 1 ? 'the form' : formEmbeds.length + ' forms') + ' on the page');
    notDone.forEach(function (n) { card.step(n, 'fail'); });
    // what is entered under Content (speakers, agenda…): a way there, under the card (UX-098)
    drawGoTo(bubble.parentNode, result);
    if (!usable) {
      t.status = 'failed';
      card.status('failed');
      card.note('Nothing on the page changed. Ask again in other words, or make the change yourself on the page.');
      reportTurn(t.turnId, 'failed', [], notDone);
      return Promise.resolve(t);
    }
    if (!canvas || remounting) {
      t.status = 'failed';
      card.status('failed');
      card.note('The page was being reloaded, so nothing changed. Ask again in a moment.');
      reportTurn(t.turnId, 'failed', [], ['the page was being reloaded']);
      return Promise.resolve(t);
    }
    aiTurns.push(t);
    deselect();
    flush();                          // what was pending stays its own undo step
    t.before = canvas.snapshot();     // the page as it was just before this change: its checkpoint
    currentAiTurn = t;                // until setAiWorking(false); Stop asks it to stop
    setAiWorking(true);
    /* Stop (UX-097): no step starts after it, what is still being waited for is let go of, and what was already
       done stays on the page, which Undo takes back. Once stopped, the panel is the person's again: nothing here
       says "working" in it any more. */
    var STOPPED = { stopped: true };
    t.stopSignal = new Promise(function (resolve) { t.stopNow = function () { resolve(STOPPED); }; });
    t.stoppedSteps = 0;
    function untilStopped(p) { return Promise.race([p, t.stopSignal]); }
    function stopStep(st) { t.stoppedSteps++; st.set('fail', CHAT_TEXT.stoppedStep); }
    card.onProgress = function (n, of) { if (!t.stopAsked) setChatStatus('working', 'Applying your change — ' + n + ' of ' + of + ' steps done'); };
    card.onProgress(0, card.count());
    /* Stop is on this card from now on: the panel offers its own Stop only while a message waits for its answer
       (editor-chat-client.js), as that one puts the message back for Try again. The box stays locked, saying so,
       until the step in progress has ended. */
    card.offerStop(function () { if (chatStop()) setChatStatus('working', CHAT_TEXT.stopping); });

    /* the new picture first (it takes about half a minute; nothing on the page has changed while it is made), then
       forms: a button or an embed can only point at a form that exists. If one cannot be made, those already made
       are deleted again and nothing on the page changes. */
    var madePic = null;               // { url, placed } once the new picture is made
    var heldFix = '';                 // for a picture kept off the page: the edit its Critic says would fix it
    /* set before makeNewPicture() runs: the function's `return formsMade…` below comes before any later var (eval of 16 Nov 2026:
       with `plan` on no picture was ever started, and the card said Stop was pressed) */
    var AI_PICTURES_AT_ONCE = 2, AI_BRIEF_WAIT_MS = 60000;
    /* the fit check's numbers, and the document photos this change put in (placeDocPicture) for fitDocPlaced. Set here,
       before this function returns: set beside fitPlaced, below the return, they were never given a value (the 5% rule
       was not applied, so every placed picture asked the server; the wait was the default 20 s, not 12) */
    var FIT_OFF = Math.log(1.05), FIT_WAIT_MS = 12000, docPlaced = [];
    var pictureMade = np ? makeNewPicture() : Promise.resolve();
    var formsMade = pictureMade.then(function () {
      if (t.stopAsked) throw STOPPED;
      if (!newForms.length) return { ids: {}, forms: [] };
      S.forms.set('run');
      return fApi.createForms(newForms).then(function (made) { S.forms.set('done'); return made; });
    });
    return formsMade.then(function (made) {
      if (!canvas || remounting) {
        if ((made.forms || []).length) formsChanged();
        throw new Error('the page was being reloaded' + ((made.forms || []).length ? ' (the forms were created: find them in the Forms panel)' : ''));
      }
      if (t.stopAsked) {
        // forms already made stay: they are the event's now, in the Forms panel
        if ((made.forms || []).length) { formsChanged(); t.formsLeft = made.forms.length; }
        throw STOPPED;
      }
      return applyPage(made);
    }).then(null, function (err) {
      // the editor was left mid-change (stopAiTurn, B04): the turn is reported already, and nothing more is drawn
      if (t.stopped) return t;
      var stopped = err === STOPPED;
      var why = stopped ? CHAT_TEXT.stoppedStep : (err && err.message) || 'a form could not be created';
      if (S.forms && S.forms.state !== 'done' && !stopped) S.forms.set('fail', why);
      card.steps().forEach(function (st) { if (st.state === 'wait' || st.state === 'run') st.set('fail', stopped ? CHAT_TEXT.stoppedStep : 'not done'); });
      t.status = stopped ? 'stopped' : 'failed';
      card.status(t.status);
      // a picture already made is not lost with the rest: it waits in the tray to be placed
      var keptPic = keepMadePicture('The new picture');
      extras.forEach(function (J) { var k2 = keepExtra(J, 'The new picture for “' + J.np.label + '”'); if (k2 && !keptPic) keptPic = k2; });
      var formsLeft = t.formsLeft ? ' ' + (t.formsLeft === 1 ? 'The form was' : 'The ' + t.formsLeft + ' forms were') + ' made before you pressed Stop: find ' + (t.formsLeft === 1 ? 'it' : 'them') + ' in the Forms panel.' : '';
      card.note((stopped ? 'Stopped. ' : '') + 'Nothing on the page changed.' + (keptPic ? ' ' + keptPic : '') + formsLeft);
      // nothing to undo: a keyboard user who pressed the card's Stop is put back in the message box
      if (card.stopHadFocus && viewCan('focusInput')) chatView.focusInput();
      reportTurn(t.turnId, t.status, [], [stopped ? 'stopped before anything on the page was changed' : why]);
      setAiWorking(false);
      return t;
    });

    /* POST /api/chat-edit { step: 'picture' } for the first picture (job 0): resolves either way — a picture that could
       not be made is a step not done, the rest of the change still goes ahead */
    function makeFirstPicture() {
      S.picMake.set('run');
      setChatStatus('working', 'Making a new picture — about half a minute…');
      card.note('Making a new picture takes about half a minute.');
      return untilStopped(requestPicture(t.turnId)).then(function (r) {
        card.note('');
        // stopped while it was being made: the server still finishes it, and the conversation offers it after a reload
        if (r === STOPPED) { stopStep(S.picMake); return; }
        var got = aiPictureRules.outcome(r, madeHere);
        heldFix = got.held && got.fix ? got.fix : '';
        /* made, but kept off the page by its check: it waits in the tray, nothing is put in with it, and why is said.
           held: never swapped in later either (QA, 16 Nov 2026: the card said "I did not put it on the page" while the
           swap step put it in the Overview frame, two people in a no-people picture) */
        if (got.url && got.held) {
          madePic = { url: got.url, placed: false, offered: false, held: true };
          return pictureHeld(got.why);
        }
        if (got.url) {
          madePic = { url: got.url, placed: false, offered: false, focus: got.focus || null };
          attached[np.n - 1] = madePic.url;        // a rework that uses it finds it by its number (picturesFor)
          S.picMake.set('done');
          drawMadePicture(bubble, madePic.url, np.alt || np.subject, true);
          /* its own size, so a rework that puts it in gives its frame the picture's shape (owner, 16 Nov 2026: "AI has
             created a square image for a rectangular placeholder"); a picture that cannot be measured goes without */
          return pictureSize(madePic.url).then(function (s) { if (s) sizes[np.n] = s; });
        }
        pictureFailed(got.why);
      }, function (err) {
        card.note('');
        if (window.console) console.error(err);
        pictureFailed('The picture could not be made. Nothing on your site changed — ask again.');
      });
    }
    /* The plan's pictures (the advanced picture assistant, functions/lib/picture-job.js): the briefs first, in one step
       (lib/picture-brief.js; a server without briefs answers at once that there are none), then the pictures two at a
       time — the first through makeFirstPicture as always, each later one through makeExtra (the job loop, CONTRACT
       runJobs). A turn of one picture with no plan asks exactly as it always did. Resolves either way: a picture that
       cannot be made is a step not done. */
    function makeNewPicture() {
      var planned = Array.isArray(result.pictureJobs) && result.pictureJobs.length > 0;
      if (!planned) return makeFirstPicture();
      var tasks = [makeFirstPicture].concat(extras.map(function (J) { return function () { return makeExtra(J); }; }));
      var left = tasks.length;
      if (left > 1) {
        setChatStatus('working', 'Making ' + left + ' new pictures side by side — about a minute…');
        card.note('Making ' + left + ' new pictures side by side takes about a minute.');
      }
      function next() {
        var task = tasks.shift();
        if (!task || t.stopAsked) return Promise.resolve();
        return Promise.resolve().then(task).then(null, function (err) { if (window.console) console.error(err); }).then(function () {
          left--;
          if (left > 0 && !t.stopAsked) card.note('Still making ' + (left === 1 ? '1 new picture' : left + ' new pictures') + '…');
          return next();
        });
      }
      return untilStopped(requestStep({ eventId: eventId, step: 'brief', turnId: t.turnId }, AI_BRIEF_WAIT_MS)).then(function () {
        var lanes = [];
        for (var i = 0; i < AI_PICTURES_AT_ONCE; i++) lanes.push(next());
        return Promise.all(lanes);
      }).then(function () {
        /* stopped before some started: each one not started is a step not done */
        extras.forEach(function (J) { if (J.step.make.state === 'wait') stopStep(J.step.make); });
        if (S.picMake && S.picMake.state === 'wait') stopStep(S.picMake);
        card.note('');
      });
    }
    /* one later picture of the plan: as makeFirstPicture, for its own k */
    function makeExtra(J) {
      J.step.make.set('run');
      return untilStopped(requestPicture(t.turnId, J.k)).then(function (r) {
        if (r === STOPPED) { stopStep(J.step.make); return; }
        var got = aiPictureRules.outcome(r, madeHere);
        J.line = r && r.body && typeof r.body.line === 'string' ? r.body.line : '';
        /* held by its check: never placed, it waits for the owner (as the first picture's) */
        if (got.url && got.held) {
          J.madePic = { url: got.url, placed: false, offered: false, held: true };
          J.fix = got.fix || '';        // the edit its Critic says would fix it (the held card's Fix it)
          return extraHeld(J, got.why);
        }
        if (got.url) {
          J.madePic = { url: got.url, placed: false, offered: false, focus: got.focus || null };
          attached[J.np.n - 1] = J.madePic.url;
          J.step.make.set('done', J.option ? 'another option — it waits under my message' : '');
          drawMadePicture(bubble, J.madePic.url, J.np.alt || J.np.subject, true);
          if (J.option) { J.madePic.offered = true; drawUsePicture(bubble, J.madePic.url); }
          return pictureSize(J.madePic.url).then(function (s) { if (s) sizes[J.np.n] = s; });
        }
        extraFailed(J, got.why);
      }, function (err) {
        if (window.console) console.error(err);
        extraFailed(J, 'The picture could not be made. Nothing on your site changed — ask again.');
      });
    }
    function extraFailed(J, why) {
      var line = aiPictureRules.failedLine(why, items.length, edits.filter(function (e) { return aiPictureRules.usesPicture(e, J.np.n); }).length);
      J.why = line;
      J.step.make.set('fail', line);
      notDone.push(line);
      withoutExtra(J, 'the new picture could not be made');
    }
    function extraHeld(J, why) {
      J.why = why;
      J.step.make.set('fail', why);
      notDone.push(why);
      withoutExtra(J, 'the new picture was kept off the page');
    }
    /* the steps that needed that picture are not done: its placing, and the rework that would have put it in */
    function withoutExtra(J, because) {
      if (J.step.place) J.step.place.set('fail', 'not done — ' + because);
      for (var i = edits.length - 1; i >= 0; i--) {
        if (!aiPictureRules.usesPicture(edits[i], J.np.n)) continue;
        jobSteps[i].set('fail', 'not done — ' + because);
        notDone.push('“' + sectionLabel(edits[i].sectionId) + '” was not reworked: ' + stopDot(because) + '.');
        edits.splice(i, 1);
        jobSteps.splice(i, 1);
      }
    }
    /* a later picture made and not on the page waits in the tray (keepMadePicture's way); '' when it is placed */
    function keepExtra(J, lead) {
      if (!J.madePic || J.madePic.placed) return '';
      if (J.option) return '';
      /* held by its check: shown with its reason and what the owner may do with it, once (keepMadePicture's way) */
      if (J.madePic.held && !J.madePic.heldDrawn) {
        J.madePic.heldDrawn = true;
        drawHeldPicture(bubble, { url: J.madePic.url, sectionId: J.np.sectionId, label: J.np.label, placement: J.np.placement, slot: J.np.slot, apply: J.np.apply,
          kind: J.np.kind, alt: J.np.alt, subject: J.np.subject, frame: J.np.frame, n: J.np.n, fix: J.fix || '' });
      }
      if (offerPicture && offerPicture(J.madePic.url, true)) return J.where = lead + ' is in the tray above the message box: tell me where it goes.';
      if (!J.madePic.offered) { J.madePic.offered = true; drawUsePicture(bubble, J.madePic.url); }
      return J.where = lead + ' is under my message: “Use this picture” puts it in the tray, then tell me where it goes.';
    }
    /* A later picture swapped into its place: placeNewPicture itself, run for that job (the same target, the same
       logo-unit and frame checks, the same words), with the first picture's own state put back after — it is
       synchronous, so nothing else runs while it reads the job's. */
    function placeExtra(J, changedEls, done, said) {
      var kept = { np: np, madePic: madePic, place: S.picPlace };
      np = J.np; madePic = J.madePic; S.picPlace = J.step.place;
      try { placeNewPicture(changedEls, done, said, J); }
      catch (err) { if (window.console) console.error('[ETB2B AI] a picture of the plan could not be put in:', err); }
      finally { np = kept.np; madePic = kept.madePic; S.picPlace = kept.place; }
      if (J.madePic.told) J.told = true;
    }
    /* the frame a rework made for a later picture, held to the shape it was made in (fitNewFrame's way) */
    function fitExtraFrame(fresh, J) {
      if (!P || typeof P.fitFrame !== 'function' || !J.np.frame) return;
      try {
        onDesktop(function () {
          Array.prototype.forEach.call(fresh.querySelectorAll('img'), function (img) {
            if (img.getAttribute('src') === J.madePic.url) P.fitFrame(img, J.np.frame, aiPictureHelpers());
          });
        });
      } catch (err) { if (window.console) console.error('[ETB2B AI] the new picture\'s frame could not be shaped:', err); }
    }
    /* The fit check (W4, only for an answer with a plan of pictures): each new picture now on the page is measured
       against the frame it is shown in, on the desktop layout; one more than 5% off its frame's shape (a layout that
       would not take the shape it was made in) is cut again on the server from the picture as first made — POST step
       'fit', sharp, no AI — and swapped in inside this change, so the change's Undo takes it back. -> Promise, never
       rejected. done: the change's list of what took effect. */
    function fitPlaced(done) {
      if (!Array.isArray(result.pictureJobs) || !result.pictureJobs.length || !canvas || !canvas.doc) return Promise.resolve();
      var placed = [];
      if (np && madePic && madePic.placed) placed.push({ k: 0, url: madePic.url, label: np.label });
      extras.forEach(function (J) { if (J.madePic && J.madePic.placed) placed.push({ k: J.k, url: J.madePic.url, label: J.np.label }); });
      return Promise.all(placed.map(function (p) {
        var seen = null;
        try {
          seen = onDesktop(function () {
            var img = Array.prototype.filter.call(canvas.doc.querySelectorAll('img'), function (x) { return x.getAttribute('src') === p.url; })[0];
            if (!img || !(img.naturalWidth > 0 && img.naturalHeight > 0)) return null;
            var r = img.getBoundingClientRect();
            return r.width > 0 && r.height > 0 ? { img: img, w: Math.round(r.width), h: Math.round(r.height) } : null;
          });
        } catch (err) { seen = null; }
        if (!seen || Math.abs(Math.log((seen.w / seen.h) / (seen.img.naturalWidth / seen.img.naturalHeight))) <= FIT_OFF) return null;
        return requestStep({ eventId: eventId, step: 'fit', turnId: t.turnId, job: p.k, frame: seen.w + ':' + seen.h }, FIT_WAIT_MS).then(function (r) {
          var url = r && r.ok && r.body && typeof r.body.url === 'string' && r.body.same !== true ? r.body.url : '';
          if (!url || !madeHere(url) || !seen.img.isConnected) return;
          seen.img.setAttribute('src', url);
          if (seen.img.hasAttribute('srcset')) seen.img.removeAttribute('srcset');
          done.push('“' + p.label + '”: the new picture cut again to fit the frame it is shown in');
        });
      })).then(null, function (err) { if (window.console) console.error('[ETB2B AI] the fit check could not be done:', err); });
    }
    /* The same check for the photos taken out of a document that this change put in (placeDocPicture): one whose shape
       is more than 5% off the frame it is shown in is cut to that frame on the server (POST step 'fit' with `doc`, sharp,
       no AI: the owner's photo is cropped about its centre, never redrawn) and put in again inside this change, so the
       change's Undo takes it back. Before, a deck photo put in the banner kept its own shape (eval of 16 Nov 2026, R1:
       16:9 in a 1.457 banner) while a made picture was cut. One of a section's pictures is fitted either way; a
       background or the banner only when the photo is WIDER than its frame — its sides are cut, which every narrower
       screen cuts anyway — never when it is taller (a phone's taller banner would then show less of it).
       -> Promise, never rejected. */
    function fitDocPlaced(done) {
      if (!docPlaced.length || !canvas || !canvas.doc || !t.turnId) return Promise.resolve();
      return Promise.all(docPlaced.map(function (p) {
        var seen = null;
        if (!p.size || !(p.size.w > 0 && p.size.h > 0) || !p.tg || !p.tg.el) return null;
        try {
          seen = onDesktop(function () {
            if (!p.tg.el.isConnected) return null;
            var r = p.tg.el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 ? { w: Math.round(r.width), h: Math.round(r.height) } : null;
          });
        } catch (err) { seen = null; }
        if (!seen) return null;
        var off = Math.log((p.size.w / p.size.h) / (seen.w / seen.h));     // above 0: the photo is wider than its frame
        if (Math.abs(off) <= FIT_OFF || (p.tg.how !== 'picture' && off < 0)) return null;
        return requestStep({ eventId: eventId, step: 'fit', turnId: t.turnId, doc: p.url, frame: seen.w + ':' + seen.h }, FIT_WAIT_MS).then(function (r) {
          var url = r && r.ok && r.body && typeof r.body.url === 'string' && r.body.same !== true ? r.body.url : '';
          var sec = canvas.sectionByKey(p.sectionId);
          /* only while the place still shows that photo, and never if the logo unit would read differently */
          if (!url || !madeHere(url) || !p.tg.el.isConnected || !isLive(sec) || !sec.contains(p.tg.el) || sec.outerHTML.indexOf(p.url) === -1) return;
          var kept = keepPictureEls(p.touched), unitBefore = P.unitState(canvas.doc), put = false;
          try { put = P.place(p.tg, url, p.alt, aiPictureHelpers()) === true; } catch (err) { if (window.console) console.error(err); }
          if (!put || !sameLogoUnit(unitBefore, P.unitState(canvas.doc))) { putPictureElsBack(kept); return; }
          done.push('“' + p.label + '”: the photo cut to fit the frame it is shown in');
        });
      })).then(null, function (err) { if (window.console) console.error('[ETB2B AI] the fit check of a document photo could not be done:', err); });
    }
    /* The last line of a message of several pictures (picture-facts.js): what happened to each, from the page itself */
    function pictureFactsLine() {
      var F = window.RevampPictureFacts;
      function outcomeOf(m, makeStep, why, option, where, line, label) {
        var o = { label: label, why: why || (makeStep && makeStep.why) || '', where: where || '', line: line || '' };
        if (option && m) o.outcome = 'option';
        else if (m && m.held) o.outcome = 'held';
        else if (m && m.placed) o.outcome = 'placed';
        else if (m) o.outcome = 'kept';
        else o.outcome = makeStep && makeStep.why === CHAT_TEXT.stoppedStep ? 'stopped' : 'failed';
        if (o.outcome === 'option' && !o.where) o.where = '“Use this picture” under my message puts it in the tray';
        return o;
      }
      var jobs = [outcomeOf(madePic, S.picMake, '', false, madePic && !madePic.placed ? madePic.where || '' : '', '', np.label)]
        .concat(extras.map(function (J) { return outcomeOf(J.madePic, J.step.make, J.why, J.option, J.where || (J.madePic && !J.madePic.placed ? J.madePic.where || '' : ''), J.line, J.np.label); }));
      return F && typeof F.closingLine === 'function' ? F.closingLine(jobs, { status: t.status }) : '';
    }
    /* POST /api/chat-edit with a step of the plan that is not a picture ('brief', 'fit'): -> Promise<{ ok, status, body } |
       null>, never rejected, at most waitMs */
    function requestStep(body, waitMs) {
      if (!window.RevampAuth || !RevampAuth.authedFetch) return Promise.resolve(null);
      var asked = RevampAuth.authedFetch('/api/chat-edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (res) {
        return res.text().then(function (text) { var b = null; try { b = JSON.parse(text); } catch (e) { /* not JSON */ } return { ok: res.ok, status: res.status, body: b }; });
      }).then(null, function () { return null; });
      return Promise.race([asked, pause(waitMs || 20000).then(function () { return null; })]);
    }
    /* The new picture's frame in a reworked section, held to the shape the picture was made in (RevampAiPicture.fitFrame,
       on the desktop layout): every <img> of the section that shows it. A layout that will not take the shape keeps
       the rework's own, and the picture still fills it (object-fit: cover). */
    function fitNewFrame(fresh) {
      if (!P || typeof P.fitFrame !== 'function') return;
      try {
        onDesktop(function () {
          Array.prototype.forEach.call(fresh.querySelectorAll('img'), function (img) {
            if (img.getAttribute('src') === madePic.url) P.fitFrame(img, np.frame, aiPictureHelpers());
          });
        });
      } catch (err) { if (window.console) console.error('[ETB2B AI] the new picture\'s frame could not be shaped:', err); }
    }
    /* Every picture of this event's in a reworked section, its frame held to the picture's own shape (owner, 16 Nov
       2026, ET DAVOS 2027: "the image dimension issue is still not fixed"): a document's picture (its size is in the
       answer), one the section showed before (measured then: before), the new picture (the shape it was made in), or
       any other once it has loaded. Done at once for the sizes known, and again once the section's pictures have
       loaded (at most FRAME_LOAD_MS): -> Promise, never rejected. */
    var FRAME_LOAD_MS = 5000;
    function holdFrames(fresh, before) {
      if (!P || typeof P.holdOwnFrames !== 'function' || !fresh) return Promise.resolve();
      var known = {};
      Object.keys(docPics).forEach(function (n) { var s = sizes[n]; if (s && s.w && s.h) known[docPics[n].url] = s; });
      Object.keys(before || {}).forEach(function (u) { if (!known[u]) known[u] = before[u]; });
      if (madePic && np && np.frame) {
        var m = /^(\d{1,5}):(\d{1,5})$/.exec(String(np.frame));
        if (m) known[madePic.url] = { w: +m[1], h: +m[2] };
      }
      /* the plan's later pictures, each in the shape it was made in */
      extras.forEach(function (J) {
        var mx = J.madePic && /^(\d{1,5}):(\d{1,5})$/.exec(String(J.np.frame || ''));
        if (mx) known[J.madePic.url] = { w: +mx[1], h: +mx[2] };
      });
      function once() {
        if (!isLive(fresh)) return;
        try {
          var held = onDesktop(function () { return P.holdOwnFrames(fresh, function (src) { return known[src] || null; }, aiPictureHelpers()); });
          if (held && held.length && window.console) console.info('[ETB2B AI] picture frames held to their pictures\' shape:', held);
        } catch (err) { if (window.console) console.error('[ETB2B AI] a picture\'s frame could not be shaped:', err); }
      }
      once();
      var waiting = Array.prototype.filter.call(fresh.querySelectorAll('img'), function (img) { return !img.complete && isOwnPicture(img.getAttribute('src')); });
      if (!waiting.length) return Promise.resolve();
      return Promise.race([
        Promise.all(waiting.map(function (img) {
          return new Promise(function (resolve) { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); });
        })),
        pause(FRAME_LOAD_MS)
      ]).then(once, once);
    }
    /* the natural size of each of this event's own pictures a section shows now, by address: a rework is told them, so
       their frames take their shape, and they are held to it after (holdFrames) */
    function ownSizesOf(sec) {
      var out = {};
      if (!sec || !sec.querySelectorAll) return out;
      Array.prototype.forEach.call(sec.querySelectorAll('img'), function (img) {
        var src = img.getAttribute('src');
        if (isOwnPicture(src) && img.naturalWidth > 0 && img.naturalHeight > 0 && !out[src]) out[src] = { w: img.naturalWidth, h: img.naturalHeight };
      });
      return out;
    }
    /* A picture that could not be made: its sentence (aiPictureRules.failedLine words it for a message that changes
       other things too), and the steps that needed the picture are not done. */
    function pictureFailed(why) {
      var line = aiPictureRules.failedLine(why, items.length, edits.filter(usesNew).length);
      S.picMake.set('fail', line);
      notDone.push(line);
      withoutNewPicture('the new picture could not be made');
    }
    /* A picture made but kept off the page by its check (the server's sentence says why): it is not put anywhere, and
       neither is any rework that would have used it; it waits in the tray (keepMadePicture, when the change ends). */
    function pictureHeld(why) {
      S.picMake.set('fail', why);
      notDone.push(why);
      withoutNewPicture('the new picture was kept off the page');
    }
    /* the steps that needed the new picture are not done: its placing, and each rework that would have used it */
    function withoutNewPicture(because) {
      if (S.picPlace) S.picPlace.set('fail', 'not done — ' + because);
      for (var i = edits.length - 1; i >= 0; i--) {
        if (!usesNew(edits[i])) continue;
        jobSteps[i].set('fail', 'not done — ' + because);
        notDone.push('“' + sectionLabel(edits[i].sectionId) + '” was not reworked: ' + stopDot(because) + '.');
        edits.splice(i, 1);
        jobSteps.splice(i, 1);
      }
    }
    /* A picture made and paid for that is not on the page is never lost: it goes in the tray above the message box,
       to be sent with where it goes; when the tray cannot take it, "Use this picture" under this message puts it
       there later. lead: how the sentence names it ('It' or 'The new picture').
       -> the sentence that says where it is; '' when it is on the page or none was made */
    function keepMadePicture(lead) {
      if (!madePic || madePic.placed) return '';
      /* a picture kept off the page by its check: shown with its reason and what the owner may do with it, once */
      if (madePic.held && !madePic.heldDrawn && np) {
        madePic.heldDrawn = true;
        drawHeldPicture(bubble, { url: madePic.url, sectionId: np.sectionId, label: np.label, placement: np.placement, slot: np.slot, apply: np.apply,
          kind: np.kind, alt: np.alt, subject: np.subject, frame: np.frame, n: np.n, fix: heldFix });
      }
      /* where it is, kept too for the last line of a message of several pictures (pictureFactsLine) */
      if (offerPicture && offerPicture(madePic.url, true)) return (madePic.where = lead + ' is in the tray above the message box: tell me where it goes.');
      if (!madePic.offered) { madePic.offered = true; drawUsePicture(bubble, madePic.url); }
      return (madePic.where = lead + ' is under my message: “Use this picture” puts it in the tray, then tell me where it goes.');
    }
    /* A swap: the picture goes on the element RevampAiPicture.target() chooses — the banner's picture, a section's
       background or one of its pictures — and on nothing else. Never inside the logo unit or the ET logo; and if
       the logo unit reads differently afterwards (its picture, its dark copy, its note), the place is put back as it
       was. A place that is gone (the section removed meanwhile) leaves the picture in the tray: nothing is reworked
       to make up for it, which would be a second paid call nobody asked for. */
    function placeNewPicture(changedEls, done, said) {
      var label = np.label, sec = canvas.sectionByKey(np.sectionId), step = S.picPlace;
      function lost(why) {
        var line = 'I made the picture but could not put it in “' + label + '” — ' + why + '. ' + keepMadePicture('It');
        said.push(line);
        step.set('fail', line);
        madePic.told = true;            // the step says where it is: the card's last line need not say it again
      }
      if (!isLive(sec)) return lost('the section is no longer on the page');
      var help = aiPictureHelpers();
      if (madePic.focus) help.focus = madePic.focus;          // the point it is about stays in view (object-position)
      var focusEl = sent.pictureEl && sent.pictureEl.isConnected && sec.contains(sent.pictureEl) ? sent.pictureEl : null;
      var tg = null;
      try { tg = onDesktop(function () { return P.target(sec, np, focusEl, help); }); } catch (err) { if (window.console) console.error(err); }
      if (!tg || tg.none || !tg.el || tg.el.nodeType !== 1 || !sec.contains(tg.el)) return lost(String((tg && tg.none) || 'it has no place for a picture now'));
      if (tg.el.closest('[data-rv-logo-unit], [data-rv-logo], [data-rv-etnav]')) return lost('that place belongs to the logo');
      var touched = [tg.el];
      Object.keys(tg).forEach(function (k) { if (tg[k] && tg[k].nodeType === 1) touched.push(tg[k]); });
      Array.prototype.forEach.call(sec.querySelectorAll('.hero-veil'), function (v) { touched.push(v); });
      var kept = keepPictureEls(touched), unitBefore = P.unitState(canvas.doc), put = false, frameBefore = swapFrameOf(tg);
      // place() answers false, having changed nothing, for a place or an address it may not use
      try { put = P.place(tg, madePic.url, np.alt, help) === true; } catch (err) { if (window.console) console.error(err); }
      if (!put) {
        putPictureElsBack(kept);
        return lost('the picture could not be set there');
      }
      if (!sameLogoUnit(unitBefore, P.unitState(canvas.doc))) {
        putPictureElsBack(kept);
        said.push('“' + label + '” was left as it was — the change would have altered the logo unit. ' + keepMadePicture('The new picture'));
        return step.set('fail', 'left as it was — the change would have altered the logo unit');
      }
      madePic.placed = true;
      var m = /^(\d{1,5}):(\d{1,5})$/.exec(String(np.frame || ''));
      keepSwapFrame(tg, frameBefore, m ? { w: +m[1], h: +m[2] } : null);
      changedEls.push(tg.el);
      done.push('New picture made and put in “' + label + '” (' + AI_PICTURE_WHERE[np.placement] + ')');
      step.set('done');
    }
    /* The frame a picture is shown in, read before a swap on the desktop layout (as the slots were read), so the place
       keeps it: where the frame's height came from its old picture (height: auto), a picture of another shape would
       otherwise take the frame over (QA, 16 Nov 2026: a 900 x 1600 portrait swapped into Overview grew its 644 x 745
       frame to 644 x 1145, with empty space under the text). Only for one of a section's pictures (an <img>). */
    function swapFrameOf(tg) {
      if (!tg || tg.how !== 'picture' || !tg.el || tg.el.tagName !== 'IMG' || !P || typeof P.frameBox !== 'function') return null;
      try { return onDesktop(function () { return P.frameBox(tg.el); }); } catch (err) { return null; }
    }
    /* after the swap: the frame held to that box's shape (fitFrame, with the picture filling it by cropping), unless the
       new picture is known to have that shape already */
    function keepSwapFrame(tg, box, size) {
      if (!box || !tg || !tg.el || typeof P.fitFrame !== 'function') return;
      if (size && size.w && size.h && P.shapeGap(box.w, box.h, size.w, size.h) <= 0.02) return;
      try { onDesktop(function () { P.fitFrame(tg.el, box.w + ':' + box.h, aiPictureHelpers()); }); }
      catch (err) { if (window.console) console.error('[ETB2B AI] the picture\'s frame could not be kept:', err); }
    }
    /* A picture taken out of a document, put where a section already has one: the same target and the same checks as
       a new picture's swap (never the logo unit, nor anything Content owns; put back if the logo unit would read
       differently). The frame stays as the section was designed, and the picture fills it by cropping. */
    function placeDocPicture(s, step, changedEls, done, said) {
      var label = sectionLabel(s.sectionId), sec = canvas.sectionByKey(s.sectionId), words = pictureWords([{ n: s.picture }]);
      function lost(why) {
        said.push(words.charAt(0).toUpperCase() + words.slice(1) + ' was not put in “' + label + '” — ' + why + '.');
        step.set('fail', why);
      }
      if (!isLive(sec)) return lost('the section is no longer on the page');
      var help = aiPictureHelpers(), tg = null;
      /* on the desktop layout, as the slot numbers the AI was told were read (sectionsContext) */
      try { tg = onDesktop(function () { return P.target(sec, { placement: s.placement, slot: s.slot }, null, help); }); } catch (err) { if (window.console) console.error(err); }
      if (!tg || tg.none || !tg.el || tg.el.nodeType !== 1 || !sec.contains(tg.el)) return lost(String((tg && tg.none) || 'it has no place for a picture now'));
      if (tg.el.closest('[data-rv-logo-unit], [data-rv-logo], [data-rv-etnav]')) return lost('that place belongs to the logo');
      var touched = [tg.el];
      Object.keys(tg).forEach(function (k) { if (tg[k] && tg[k].nodeType === 1) touched.push(tg[k]); });
      Array.prototype.forEach.call(sec.querySelectorAll('.hero-veil'), function (v) { touched.push(v); });
      var kept = keepPictureEls(touched), unitBefore = P.unitState(canvas.doc), put = false, frameBefore = swapFrameOf(tg);
      try { put = P.place(tg, attached[s.picture - 1], s.alt, help) === true; } catch (err) { if (window.console) console.error(err); }
      if (!put) {
        putPictureElsBack(kept);
        return lost('the picture could not be set there');
      }
      if (!sameLogoUnit(unitBefore, P.unitState(canvas.doc))) {
        putPictureElsBack(kept);
        return lost('the change would have altered the logo unit');
      }
      /* the place keeps its frame; the picture fills it by cropping (the server let through only a picture close to its
         shape: lib/doc-pictures.js cleanSwaps) */
      keepSwapFrame(tg, frameBefore, sizes[s.picture] || null);
      docPlaced.push({ tg: tg, touched: touched, url: attached[s.picture - 1], alt: s.alt, label: label, sectionId: s.sectionId, size: sizes[s.picture] || null });
      changedEls.push(tg.el);
      done.push('“' + label + '”: ' + words + ' put in' + swapWhere(s));
      step.set('done');
    }

    /* the new logo in the banner's logo unit, as one picture (never boxed: out of a plate), the event's name its
       description; its copy for a dark background is asked for once the change is done (darkCopyFor) */
    function placeChatLogo(changedEls, done, said) {
      var unit = canvas.doc.querySelector('[data-rv-logo-unit]');
      /* a banner the owner took the logo out of, who now asks for it: a new unit at the top of the banner's column, as
         a site is made with one. That it is there again takes the "no logo" mark off as the change is recorded
         (followLogoChoice). */
      var home = unit ? null : logoHome();
      if (home) {
        unit = canvas.doc.createElement('div');
        unit.className = 'rv-lu rv-lu-pic rv-lu-on-' + (home.closest('.hero-root').classList.contains('hero-on-dark') ? 'dark' : 'light');
        unit.setAttribute('data-rv-logo-unit', '');
        home.insertBefore(unit, home.firstChild);
      }
      if (!unit) { S.logo.set('fail', 'the banner no longer has a logo'); said.push('The new logo was not put in: the banner no longer has a logo.'); return; }
      var pic = unit.querySelector('img.rv-lu-img:not(.rv-lu-dark)');
      if (!pic) {
        while (unit.firstChild) unit.removeChild(unit.firstChild);
        pic = canvas.doc.createElement('img');
        pic.className = 'rv-lu-img';
        pic.setAttribute('decoding', 'async');
        unit.appendChild(pic);
        unit.classList.add('rv-lu-pic');
      } else if (pic.parentNode !== unit) {
        unit.replaceChild(pic, pic.parentNode);
      }
      canvas.setPicture(pic, logo.url);
      Array.prototype.forEach.call(unit.querySelectorAll('img.rv-lu-dark'), function (d) { d.remove(); });
      pic.setAttribute('alt', (currentEvent && currentEvent.name) || pic.getAttribute('alt') || '');
      if (+logo.width > 0 && +logo.height > 0) { pic.setAttribute('width', Math.round(logo.width)); pic.setAttribute('height', Math.round(logo.height)); }
      else { pic.removeAttribute('width'); pic.removeAttribute('height'); }
      /* the note was about the logo that is gone */
      unit.removeAttribute('data-rv-logo-note');
      clearAiGenerated(pic);
      changedEls.push(pic);
      done.push((home ? 'The logo put in the banner' : 'The banner’s logo replaced') + (logoWords ? ', with “' + logoWords + '” in it' : ''));
      if (logo.note) said.push(String(logo.note));
      S.logo.set('done', logo.note ? String(logo.note) : '');
      logoUnitNotice();
      whenAiIdle(function () { var u = canvas && canvas.doc && canvas.doc.querySelector('[data-rv-logo-unit]'); if (u) darkCopyFor(u); });
    }
    function applyPage(made) {
      var formIds = (made.forms || []).map(function (f) { return f.id; });
      var leftOut = applyAiDesignToCanvas(canvas, design);
      var changedEls = [], done = [], said = [];
      /* each setting as the canvas reads it once set: read again before the change is called made, so a setting that
         did not hold is not reported as done */
      var designSet = {};
      Object.keys(design).forEach(function (k) { if (leftOut.indexOf(k) === -1) designSet[k] = canvas.design.get(k); });
      var textChanges = [];             // { sectionId, before, after } for each text whose words changed
      Object.keys(design).forEach(function (k) { if (leftOut.indexOf(k) === -1) done.push(plainText(designChangeHtml(k, design[k]))); });
      if (S.design) {
        if (leftOut.length === Object.keys(design).length) S.design.set('fail', 'this site has no such setting');
        else S.design.set('done', leftOut.length ? 'not changed: ' + leftOut.map(function (k) { return designLabel(k); }).join(', ') : '');
      }
      Object.keys(textBy).forEach(function (sid) {
        var missed = 0;
        textBy[sid].forEach(function (te) {
          var el = applyTextEdit(te, textChanges);
          if (!el) { missed++; said.push('“' + te.find + '” in “' + sectionLabel(te.sectionId) + '” was no longer there.'); return; }
          changedEls.push(el);
          clearAiGenerated(el);
          done.push(sectionLabel(te.sectionId) + ': ' + (te.replace ? '“' + te.find + '” → “' + te.replace + '”' : '“' + te.find + '” removed'));
        });
        if (missed === textBy[sid].length) S['text:' + sid].set('fail', 'that wording is no longer on the page');
        else S['text:' + sid].set('done', missed ? missed + ' of them no longer on the page' : '');
      });
      /* whole sections: hidden, shown, removed, moved */
      ops.forEach(function (o, i) {
        var sec = canvas.sectionByKey(o.sectionId), step = S['op' + i];
        if (!isLive(sec)) { step.set('fail', 'the section is no longer on the page'); return; }
        var label = '“' + sectionLabel(o.sectionId) + '”';
        if (o.op === 'hide' || o.op === 'show') { canvas.setHidden(sec, o.op === 'hide'); done.push(label + (o.op === 'hide' ? ' hidden' : ' shown')); step.set('done'); }
        else if (o.op === 'remove') { canvas.removeSection(sec); done.push(label + ' removed'); step.set('done'); }
        else if (o.op === 'move') {
          var before = o.beforeSectionId ? canvas.sectionByKey(o.beforeSectionId) : null;
          if (canvas.moveSection(sec, before || null)) { done.push(label + ' moved'); step.set('done'); }
          else { said.push(label + ' could not be moved there — the page’s first and last sections keep their places.'); step.set('fail', 'the first and last sections keep their places'); }
        }
      });
      if (canvas.retag) canvas.sections().forEach(function (sec) { canvas.retag(sec); });
      /* the new logo, before any rework: a rework of the banner then keeps it as it is */
      if (logo) placeChatLogo(changedEls, done, said);
      /* a picture its check kept off the page is never put in: it waits in the tray (keepMadePicture) */
      if (madePic && !madePic.held && np.apply === 'swap') placeNewPicture(changedEls, done, said);
      /* the plan's later pictures, each in its own place — never a held one, nor an option waiting to be chosen */
      extras.forEach(function (J) { if (J.madePic && !J.madePic.held && J.np.apply === 'swap' && !J.option) placeExtra(J, changedEls, done, said); });
      swaps.forEach(function (s, i) { placeDocPicture(s, S['swap' + i], changedEls, done, said); });

      /* sections reworked or written by the AI: asked for side by side (each takes a while), then ONE undo step.
         A new section's empty place is made first, in order, so two after the same section keep their order. */
      var lastAfter = {};
      var jobs = edits.map(function (e) { return { edit: e, sec: canvas.sectionByKey(e.sectionId), label: sectionLabel(e.sectionId) }; })
        .concat(additions.map(function (n) {
          var anchor = lastAfter[n.afterSectionId || ''] || (n.afterSectionId ? canvas.sectionByKey(n.afterSectionId) : null);
          var sec = addBlankSection(n.name, anchor);
          lastAfter[n.afterSectionId || ''] = sec;
          return { add: n, sec: sec, label: n.name };
        }));
      jobs.forEach(function (job, i) { job.step = jobSteps[i]; });
      if (jobs.length) card.note(jobs.length === 1 ? 'Reworking a section takes about half a minute.' : 'The ' + jobs.length + ' sections are being worked on side by side — about half a minute.');
      return Promise.all(jobs.map(function (job) {
        if (!isLive(job.sec)) { said.push('“' + job.label + '” is no longer on the page, so it was left out.'); job.step.set('fail', 'no longer on the page'); return null; }
        job.step.set('run');
        // the rework that puts the new picture in (a background or a picture for a section that has no place for one)
        var withPic = !!job.edit && !!madePic && usesNew(job.edit);
        /* … or one of the plan's later pictures (made, and not held: withoutExtra took the rework of one that was not) */
        var withEx = job.edit && !withPic ? extraUsing(job.edit) : null;
        if (withEx && (!withEx.madePic || withEx.madePic.held)) withEx = null;
        var guard = withPic || !!withEx;
        /* the section's own pictures and their own sizes, as they are now: the rework gives each frame its picture's
           shape, and holdFrames makes sure of it after */
        var ownBefore = job.edit ? ownSizesOf(job.sec) : {};
        var asked = requestSectionCode(job.sec, job.edit ? 'edit' : 'create', (job.edit || job.add).instruction, picturesFor(job.edit || job.add), ownBefore);
        /* The section is locked on the canvas while it is rewritten (the request above has already read it), and its
           words are noted: an answer that comes back after they changed is not put over them (QA, UX-092). Stop
           lets go of a rework still on its way: its answer, when it comes, is not put on the page (UX-097). */
        var wordsBefore = sectionWords(job.sec);
        lockSection(job.sec, true);
        return untilStopped(asked).then(function (code) {
          lockSection(job.sec, false);
          if (code === STOPPED) { t.stoppedSteps++; throw new Error(CHAT_TEXT.stoppedStep); }
          if (!isLive(job.sec)) throw new Error('the section was removed meanwhile');
          if (sectionWords(job.sec) !== wordsBefore) throw new Error('you edited it meanwhile, so it was left as you had it');
          /* the logo unit is never the new picture's to change: a rewrite that leaves it reading differently is
             taken back, section and CSS */
          /* … nor any rework's: a rework of the banner keeps its logo exactly as it is (owner, 19 Nov 2026: the TechGig Pro
             banner was reworked with another site's logo file and "Pro" typed beside it). The logo changes by the logo tool. */
          var unitGuard = guard || !!job.sec.querySelector('[data-rv-logo-unit]');
          var unitBefore = unitGuard ? logoUnitsState() : null;
          var oldHtml = unitGuard ? canvas.copyOf(job.sec).outerHTML : '';
          var oldCss = unitGuard && code.cssIsOwn && canvas.sectionCss ? canvas.sectionCss(job.sec) : null;
          /* the section's records from Content (a section of records, or one holding Content's items), as they are
             before the rework: '' when it shows none */
          var recordsBefore = withPic ? P.recordsState(job.sec) : '';
          var fresh = applySectionCode(job.sec, code);
          if (!fresh) throw new Error('the AI’s answer was not a usable section');
          function putBack(why) {
            if (isLive(fresh)) canvas.replaceSection(fresh, oldHtml, oldCss);
            if (canvas.retag) canvas.sections().forEach(function (s) { canvas.retag(s); });
            throw new Error(why);
          }
          if (unitGuard && !sameLogoUnit(unitBefore, logoUnitsState())) putBack(guard ? 'left as it was — the change would have altered the logo unit' : 'left as it was — it would have changed the banner’s logo. To change the logo, ask for that by itself, for example “use this logo” with the picture attached');
          /* A section of records reworked around the new picture is kept only if every record in it comes out as it
             was: its records are drawn into the rewrite first (the AI writes one example item; fillRecords draws them
             without touching the undo history), then read again. Records that could not be drawn count as changed. */
          var recordsKept = !recordsBefore ? Promise.resolve(true) : fillRecords(false).then(null, function () { return false; }).then(function () {
            return isLive(fresh) && P.recordsState(fresh) === recordsBefore;
          });
          return recordsKept.then(function (same) {
            if (!same) putBack(aiPictureRules.RECORDS_CHANGED);
            /* The new picture is put in only if the rewritten section really draws it: the model may leave out the
               picture it was given, and the server does not say so. Then the rework stands (Undo takes it back), the
               card does not claim the picture, and the picture, made and paid for, waits in the tray. */
            var drawn = fresh.outerHTML + '\n' + (code.cssIsOwn && canvas.sectionCss ? canvas.sectionCss(fresh) : '');
            var picShown = withPic && aiPictureRules.shows(drawn, madePic.url);
            if (picShown) madePic.placed = true;
            /* the frame the rework made for it holds the shape it was made in (owner, 16 Nov 2026: "AI has created a
               square image for a rectangular placeholder") */
            if (picShown && np.placement === 'picture' && np.frame) fitNewFrame(fresh);
            /* a later picture of the plan: the same, for its own job */
            var exShown = !!withEx && aiPictureRules.shows(drawn, withEx.madePic.url);
            if (exShown) withEx.madePic.placed = true;
            if (exShown && withEx.np.placement === 'picture' && withEx.np.frame) fitExtraFrame(fresh, withEx);
            /* and every other picture of this event's in it, the document's and its own, holds its own shape */
            var framesHeld = holdFrames(fresh, ownBefore);
            changedEls.push(fresh);
            /* a document's picture is said to be in only when the rewritten section really draws it */
            var docIn = docPicturesIn(job.edit || job.add), docShown = docIn.filter(function (x) { return aiPictureRules.shows(drawn, x.url); });
            var docMissed = docIn.filter(function (x) { return docShown.indexOf(x) === -1; });
            done.push('“' + job.label + '” ' + (job.edit ? 'reworked' : 'added') + (picShown ? ' with the new picture' : docShown.length ? ' with ' + pictureWords(docShown) : ''));
            if (exShown) done[done.length - 1] += ' with the new picture';
            if (docMissed.length) said.push('“' + job.label + '” was ' + (job.edit ? 'reworked' : 'added') + ', but ' + pictureWords(docMissed) + (docMissed.length === 1 ? ' was' : ' were') + ' not used in it.');
            var unused = withPic && !picShown ? keepMadePicture('It') : '';
            var exUnused = !unused && withEx && !exShown ? keepExtra(withEx, 'It') : '';
            if (unused) {
              said.push('“' + job.label + '” was reworked, but the new picture was not used in it. ' + unused);
              job.step.set('done', 'the new picture was not used in it. ' + unused);
              madePic.told = true;
            } else if (exUnused) {
              said.push('“' + job.label + '” was reworked, but its new picture was not used in it. ' + exUnused);
              job.step.set('done', 'the new picture was not used in it. ' + exUnused);
              withEx.told = true;
            } else {
              // a section written new has its key only now: its "Show" can find it
              if (job.add && job.step.setKey) job.step.setKey(fresh.getAttribute('data-rv-key') || '');
              job.step.set('done', docMissed.length ? pictureWords(docMissed) + ' not used in it' : '');
            }
            return framesHeld;
          });
        }).then(null, function (err) {
          lockSection(job.sec, false);
          if (job.add && isLive(job.sec)) canvas.removeSection(job.sec);       // an empty shell is not left behind
          var why = stopDot((err && err.code && CHAT_TEXT.rework[err.code]) || (err && err.message) || 'the AI could not do it');
          // the picture was made and paid for: it waits in the tray to be placed
          var kept = withPic ? keepMadePicture('The new picture') : '';
          if (!kept && withEx) { kept = keepExtra(withEx, 'The new picture'); withEx.told = true; }
          said.push('“' + job.label + '” was not ' + (job.edit ? 'changed' : 'added') + ': ' + why + '.' + (kept ? ' ' + kept : ''));
          job.step.set('fail', why);
        });
      })).then(function () { return t.stopped || t.stopAsked ? null : untilStopped(fitPlaced(done).then(function () { return fitDocPlaced(done); })); }).then(function () {
        /* the editor is being left and the change was reported as not finished (stopAiTurn): nothing more is
           recorded or reported — the requests cut off by leaving would otherwise say "Failed to fetch" over it */
        if (t.stopped) return t;
        card.note('');
        // buttons that open a form, and forms put in the page: after the sections are written, in the same step
        if (S.formOps && t.stopAsked) stopStep(S.formOps);
        else if (ctaLinks.length || formEmbeds.length) {
          var doneBefore = done.length, saidBefore = said.length;
          applyFormOps(made.ids || {}, ctaLinks, formEmbeds, changedEls, done, said);
          if (done.length > doneBefore) S.formOps.set('done', said.length > saidBefore ? said.slice(saidBefore).join(' ') : '');
          else S.formOps.set('fail', said.slice(saidBefore).join(' ') || 'not done');
        }
        /* a setting that does not read as it was set (the page changed under the change) is not reported as made */
        var slipped = Object.keys(designSet).filter(function (k) { return canvas.design.get(k) !== designSet[k]; });
        if (slipped.length) {
          slipped.forEach(function (k) {
            var line = plainText(designChangeHtml(k, design[k])), at = done.indexOf(line);
            if (at !== -1) done.splice(at, 1);
          });
          said.push('Not kept: ' + slipped.map(designLabel).join(', ') + ' — the page changed while it was being applied.');
          if (S.design) S.design.set(slipped.length === Object.keys(designSet).length ? 'fail' : 'done', 'not kept: ' + slipped.map(designLabel).join(', '));
        }
        var redraw = changedEls.some(function (el) { return el.querySelector && el.querySelector('[data-rv-repeat-template]'); });
        /* An undo step only when something the AI did took effect (each one is in `done`). Otherwise — a picture
           that could not be made, wording no longer on the page — the turn changed nothing, and the editor's own
           marks set while it ran (retag above; restore sets them again after an Undo) are not a change to record:
           recorded, they made such a turn read "partly made" with an Undo that does nothing visible. */
        var changed = done.length ? commitNow() : false;
        if (formIds.length || ctaLinks.length || formEmbeds.length) {
          drawFormPreviews(false);
          if (fApi) fApi.afterAiChange();
          formsChanged();
        }
        if (formIds.length) {
          done.unshift((formIds.length === 1 ? 'Form “' + made.forms[0].name + '” created' : formIds.length + ' forms created: ' + made.forms.map(function (f) { return '“' + f.name + '”'; }).join(', ')) +
            (ctaLinks.length || formEmbeds.length ? '' : ' — not on the page yet: place it from the Forms panel, or ask me to add a button for it'));
        }
        // a setting this site has nothing for is said, not counted as done
        if (leftOut.length) said.push('Not changed: ' + leftOut.map(function (k) { return designLabel(k) + ' — ' + (unsupportedReason(k) || 'nothing on the page changed for it.'); }).join(' '));
        if (!changed) designChanged();
        t.formIds = formIds;
        t.pageChanged = !!changed;
        t.ptr = undoPtr;
        t.after = changed ? canvas.snapshot() : null;        // the page as this change left it
        var notAll = said.concat(notDone);
        t.status = workSafety.turnStatus(done, notAll, changed, formIds.length);
        // stopped part of the way: what was done stays (Undo takes it back); stopped before anything changed: said so
        if (t.stopAsked && t.stoppedSteps) {
          notAll.push('stopped before every step was done');
          t.status = t.status === 'failed' ? 'stopped' : 'partly';
        }
        /* Nothing took effect: the page goes back exactly as it was, so marks the editor set while it ran (retag,
           a section shell) leave nothing behind, and there is no Undo for a change that did not happen. */
        if ((t.status === 'failed' || t.status === 'stopped') && !changed && t.before) { canvas.restore(t.before, restoreOpts()); sectionsChanged(); }
        /* a change of settings and wording only can be undone on its own later, leaving the person's later edits */
        var onlyWords = !ops.length && !jobs.length && !formIds.length && !ctaLinks.length && !formEmbeds.length && !(madePic && madePic.placed) &&
          !extras.some(function (J) { return J.madePic && J.madePic.placed; });
        t.inverse = changed && onlyWords ? { design: Object.keys(designSet).filter(function (k) { return slipped.indexOf(k) === -1; }), text: textChanges } : null;
        /* the photos offered, not placed: said on the card's last line and kept with the turn (never called placed) */
        var PFacts = window.RevampPictureFacts;
        var offerLine = docOffers.length && PFacts && typeof PFacts.offeredLine === 'function'
          ? PFacts.offeredLine(docOffers.map(function (o) { return { label: o.label, page: o.page, why: o.why, place: !!o.placement }; })) : '';
        reportTurn(t.turnId, t.status, done, offerLine ? notAll.concat([offerLine]) : notAll);
        if (t.status !== 'failed' && t.status !== 'stopped') keepCheckpoint(t); else t.before = null;
        var first = changedEls.filter(function (el) { return el && el.isConnected; })[0];
        if (first) {
          // the first change is brought into view; inside an accordion item, the whole item, opened
          var around = canvas.itemAround(first) || first;
          canvas.openItem(first);
          canvas.scrollToSection(isShown(around) ? around : first.closest('[data-rv-section]'));
        }
        /* the event's records, drawn into what was rewritten. The "Edit with AI" live view was drawn at the commit
           above, from the rewrite as the AI sent it back (one model session, no day tabs), so it is told again once
           the records are in — else it shows a one-session agenda until the next change (QA, 3 Nov 2026: "give
           the Agenda a background picture"). */
        if (redraw) drawRecords(false).then(function () { pageChanged(); });
        // "Done" is said once the change shows (UX-094): the live view of "Edit with AI" has it on screen
        return aiChangeShown(t, first).then(function () {
          /* A made picture that is not on the page waits in the tray, and the card's last line says so — also when it
             was put back to protect Content's records or the logo unit and nothing else changed (QA follow-up 2, F3:
             the card ended with only "Nothing on the page changed.") — unless a step already says where it is. */
          finishAiCard(t, madePic && !madePic.told ? keepMadePicture('The new picture') : '');
          if (madePic && madePic.placed && t.status !== 'failed') {
            /* Undo takes back the whole change: said so when the picture was not all of it (QA, 16 Nov 2026: the card
               said only "Undo puts “Agenda” back" while Undo took back nine changes) */
            var more = done.length > 1;
            card.note(more ? 'Undo takes back all of this change, the new picture with it.'
              : np.apply === 'swap' ? 'Undo brings the old picture back.' : 'Undo puts “' + np.label + '” back as it was, without the new picture.');
          }
          /* a message of several pictures ends with what became of each, from the page itself (picture-facts.js) */
          if (extras.length) {
            var placedAll = (madePic && madePic.placed ? 1 : 0) + extras.filter(function (J) { return J.madePic && J.madePic.placed; }).length;
            var facts = pictureFactsLine();
            if (facts) card.note(facts + (placedAll && t.status !== 'failed' ? ' Undo takes back all of this change, ' + (placedAll === 1 ? 'the new picture' : 'the new pictures') + ' with it.' : ''));
          }
          /* the document photos offered, not placed: each under the message with "Put it in", and the last line */
          docOffers.forEach(function (o) { drawOfferedPicture(bubble, o); });
          if (offerLine) card.note(offerLine);
          if (t.stopAsked && t.status === 'partly') card.note(CHAT_TEXT.stoppedAfter(card.steps().filter(function (st) { return st.state === 'done'; }).length, card.count()));
          setAiWorking(false);
          // the card's foot, with its Undo, in sight once a long change ends (UX-096)
          if (card.foot && !card.foot.hidden && viewCan('reveal')) chatView.reveal(card.foot);
          return t;
        });
      });
    }
  }

  /* After a change is on the canvas: whoever listens (editor-chat-client.js) is told its first changed section, and
     what it gives back — the "Edit with AI" live view showing it — is waited for before the card says Done, at most
     AI_SHOWN_WAIT_MS (a live view that never comes back must not keep the change "in progress"). Stop lets go of
     the wait too. */
  var aiChangeListeners = [], AI_SHOWN_WAIT_MS = 10000;
  function topSectionOf(el) {
    var sec = el && el.closest ? el.closest('[data-rv-section]') : null;
    while (sec && sec.parentElement && sec.parentElement.closest('[data-rv-section]')) sec = sec.parentElement.closest('[data-rv-section]');
    return sec;
  }
  function aiChangeShown(t, first) {
    var sec = first ? topSectionOf(first) : null, key = sec ? sec.getAttribute('data-rv-key') || '' : '';
    if (!key || t.status === 'failed' || t.status === 'stopped' || !aiChangeListeners.length) return Promise.resolve();
    var change = { key: key, name: sec.getAttribute('data-sec-name') || key, peekFn: t.peekFn, turnId: t.turnId };
    var waits = [];
    aiChangeListeners.forEach(function (fn) {
      try { var r = fn(change); if (r && typeof r.then === 'function') waits.push(r.then(null, function () {})); }
      catch (err) { if (window.console) console.error(err); }
    });
    if (!waits.length) return Promise.resolve();
    t.card.note(CHAT_TEXT.showing);
    if (!t.stopAsked) setChatStatus('working', CHAT_TEXT.showing);
    return Promise.race([Promise.all(waits), pause(AI_SHOWN_WAIT_MS), t.stopSignal || new Promise(function () {})]).then(function () { t.card.note(''); });
  }

  /* "Show" on a step: the section brought into view where the person is looking — the live view of "Edit with AI"
     (the view's show(), which answers true), else the canvas */
  function showChange(key) {
    if (!key) return;
    try { if (viewCan('show') && chatView.show(key) === true) return; } catch (err) { if (window.console) console.error(err); }
    var sec = canvas && !remounting ? canvas.sectionByKey(key) : null;
    if (isLive(sec)) canvas.scrollToSection(sec);
  }

  /* ---------- a change as a task: its steps, each waiting, in progress, done or not done ----------
     taskCard(host) -> { step(text, state, o) -> { state, set(state, why), setKey(key) }, steps(), count(),
     status(kind), note(text), foot, onProgress(n, of) } — kind: run | applied | partly | failed | stopped | undone.
     o: { key: the section the step is about ("Show" once it is done), lines: [text | { text, chip, after }] — what
     it becomes, under the step }. A reason a step failed for that an earlier step already gives is said once. */
  var TASK_BADGE = { run: 'In progress', applied: 'Done', partly: 'Partly done', failed: 'Not done', stopped: 'Stopped', undone: 'Undone' };
  var TASK_TITLE = { run: 'Changing your site', applied: 'Change made', partly: 'Change partly made', failed: 'Couldn’t make this change', stopped: 'Change stopped', undone: 'Change undone' };
  function taskCard(host) {
    var el = document.createElement('div');
    el.className = 'ai-task is-run';
    el.setAttribute('role', 'group');
    el.innerHTML = '<div class="ai-task-head"><span class="ai-task-title"></span><span class="ai-task-badge"></span></div>' +
      '<div class="ai-task-bar"><i></i></div><ol class="ai-task-steps"></ol><div class="ai-task-note" hidden></div><div class="ai-task-foot" hidden></div>';
    host.appendChild(el);
    var list = el.querySelector('.ai-task-steps'), bar = el.querySelector('.ai-task-bar i'), note = el.querySelector('.ai-task-note');
    var steps = [];
    var api = { el: el, foot: el.querySelector('.ai-task-foot'), onProgress: null, stopHadFocus: false };
    var stopBtn = null;
    function progress() {
      var n = steps.filter(function (s) { return s.state === 'done' || s.state === 'fail'; }).length;
      bar.style.width = steps.length ? Math.round(100 * n / steps.length) + '%' : '0';
      if (api.onProgress) api.onProgress(n, steps.length);
    }
    api.step = function (text, state, o) {
      o = o || {};
      var li = document.createElement('li'), span = document.createElement('span'), why = null, show = null;
      span.className = 'ai-step-text';
      span.textContent = text;
      li.appendChild(span);
      (o.lines || []).forEach(function (line) {
        var row = document.createElement('span');
        row.className = 'ai-step-line';
        var l = typeof line === 'string' ? { text: line } : line || {};
        row.appendChild(document.createTextNode(String(l.text || '')));
        if (l.chip && /^#[0-9a-f]{3,8}$/i.test(l.chip)) {
          var chip = document.createElement('span');
          chip.className = 'cp-chip';
          chip.setAttribute('aria-hidden', 'true');
          chip.style.background = l.chip;
          row.appendChild(document.createTextNode(' '));
          row.appendChild(chip);
        }
        if (l.after) row.appendChild(document.createTextNode(' ' + l.after));
        li.appendChild(row);
      });
      // the panel follows a growing card only for someone already at the end of the conversation
      var thread = chatThread();
      var atEnd = !thread || thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
      list.appendChild(li);
      var st = { state: state || 'wait', text: text, key: o.key || '', why: '' };
      st.setKey = function (key) { st.key = key || ''; };
      st.set = function (s, reason) {
        st.state = s;
        li.className = 'ai-step is-' + s;
        if (reason) {
          var same = s === 'fail' && reason.length > 24 && steps.some(function (x) { return x !== st && x.state === 'fail' && x.why === reason; });
          st.why = reason;
          if (!why) { why = document.createElement('span'); why.className = 'ai-step-why'; li.appendChild(why); }
          why.textContent = same ? CHAT_TEXT.sameReason : reason;
        }
        if (s === 'done' && st.key && !show) {
          show = document.createElement('button');
          show.type = 'button';
          show.className = 'ai-step-show';
          show.textContent = CHAT_TEXT.show;
          show.title = CHAT_TEXT.showTitle;
          show.setAttribute('aria-label', CHAT_TEXT.show + ': ' + text);
          show.addEventListener('click', function () { showChange(st.key); });
          span.appendChild(document.createTextNode(' '));
          span.appendChild(show);
        }
        progress();
      };
      li.className = 'ai-step is-' + st.state;
      steps.push(st);
      progress();
      if (thread && atEnd) thread.scrollTop = thread.scrollHeight;
      return st;
    };
    api.steps = function () { return steps.slice(); };
    api.count = function () { return steps.length; };
    api.status = function (kind) {
      el.className = 'ai-task is-' + kind;
      el.querySelector('.ai-task-title').textContent = TASK_TITLE[kind] || '';
      el.querySelector('.ai-task-badge').textContent = TASK_BADGE[kind] || '';
      // the change has ended: its Stop goes (finishAiCard puts Undo where it was, and the focus on it)
      if (kind !== 'run' && stopBtn) {
        api.stopHadFocus = document.activeElement === stopBtn;
        if (stopBtn.parentNode) stopBtn.parentNode.removeChild(stopBtn);
        stopBtn = null;
        if (!api.foot.firstChild) api.foot.hidden = true;
      }
    };
    /* Stop while the change is being applied (runAiTurn): in the card's foot, where its Undo comes once it ends.
       Pressed once; fn asks the change to stop before its next step. */
    api.offerStop = function (fn) {
      api.foot.textContent = '';
      stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'btn btn-secondary btn-sm chat-stop';
      stopBtn.textContent = CHAT_TEXT.stop;
      stopBtn.setAttribute('aria-label', CHAT_TEXT.stopLabel);
      stopBtn.title = CHAT_TEXT.stopTitle;
      var b = stopBtn;
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        b.textContent = CHAT_TEXT.stopPressed;
        fn();
      });
      api.foot.appendChild(b);
      api.foot.hidden = false;
    };
    api.note = function (text) { note.textContent = text || ''; note.hidden = !text; };
    api.status('run');
    return api;
  }
  /* how a change ended: its badge, and Undo with how long it took (also for a turn read back from the server).
     kept: where a picture ETB2B AI made and did not put on the page is now ("The new picture is in the tray above
     the message box: tell me where it goes."), said last on the card; '' when there is none. */
  function finishAiCard(t, kept) {
    var card = t.card;
    card.status(t.status === 'applying' ? 'run' : t.status);
    // the AI's own sentence, when it did not happen or only in part, reads as what it set out to do (QA, UX-091)
    if (t.bubble) markPlan(t.bubble, t.status);
    if (t.status === 'failed' || t.status === 'stopped') {
      card.note((t.status === 'stopped' ? 'Stopped. ' : '') + 'Nothing on the page changed.' + (kept ? ' ' + kept : ''));
      if (card.stopHadFocus && viewCan('focusInput')) chatView.focusInput();
      return;
    }
    if (kept) card.note(kept);
    var foot = card.foot;
    foot.textContent = '';
    foot.hidden = false;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary btn-sm chat-undo'; b.textContent = 'Undo';
    b.title = 'Put the page back to how it was before this change';
    b.addEventListener('click', function () { undoAiTurn(t); });
    foot.appendChild(b);
    if (card.stopHadFocus) { card.stopHadFocus = false; b.focus(); }
    if (t.startedAt) {
      var took = document.createElement('span'); took.className = 'ai-task-time';
      took.textContent = 'Took ' + Math.max(1, Math.round((Date.now() - t.startedAt) / 1000)) + 's';
      foot.appendChild(took);
    }
    t.button = b;
    if (t.status === 'undone') markUndone(t);
    // made in this session: kept only in this browser until Save, which its card offers (QA, UX-093)
    else if (t.live) drawCardSave(t);
  }
  /* "What I tried: …" / "What I planned: …" before the AI's sentence, greyed */
  function markPlan(bubble, status) {
    var lead = workSafety.planLead(status), had = bubble.querySelector ? bubble.querySelector('.chat-plan-lead') : null;
    if (had) had.remove();
    bubble.classList.toggle('is-plan', !!lead);
    if (!lead) return;
    var b = document.createElement('span'); b.className = 'chat-plan-lead'; b.textContent = lead;
    bubble.insertBefore(b, bubble.firstChild);
  }
  /* a turn read back from the server: its steps as they ended (what changed, what could not be done) */
  function drawAiOutcome(t, done, notDone) {
    var card = t.card;
    done.forEach(function (d) { card.step(d, 'done'); });
    notDone.forEach(function (n) { card.step(n, 'fail'); });
    finishAiCard(t);
  }
  /* ETB2B AI's state, in its panel: ready, thinking (waiting for its answer) or working (applying a change). While
     it is not ready the box takes no message, and the panel says what it is doing, with Stop — it never looks ready
     while it is busy (the owner, 28 Oct 2026). Save, Publish changes, Undo, Redo and leaving wait while it is busy
     (B04), so the state is also kept here for them. */
  var aiState = 'ready';             // 'ready' | 'thinking' | 'working', for Save, Publish, Undo, Redo and leaving
  function setChatStatus(state, text) {
    aiState = state === 'thinking' || state === 'working' ? state : 'ready';
    syncBusyControls();
    if (!viewCan('status')) return;
    try { chatView.status(state, state === 'ready' ? '' : text || (state === 'thinking' ? CHAT_TEXT.reading : CHAT_TEXT.applying)); }
    catch (err) { if (window.console) console.error(err); }
  }
  /* Save, Publish changes, Undo and Redo wait while ETB2B AI is busy, and their titles say why */
  function syncBusyControls() {
    var line = workSafety.busyLine(aiState), pub = document.getElementById('btn-publish');
    if (pub) {
      if (!pub.hasAttribute('data-title')) pub.setAttribute('data-title', pub.title || '');
      pub.disabled = !!line || !eventId || !canvas || remounting;
      pub.title = line || pub.getAttribute('data-title');
    }
    renderSiteState();
    updateHistoryButtons();
  }
  /* while a change is being applied the next message waits: two changes at once would overwrite each other. The
     same flag reaches every control that changes the page or its undo history: Save, Publish changes, Undo, Redo,
     the canvas and the side panels wait until the change is on the page (QA, UX-089 / UX-090). */
  var currentAiTurn = null;         // the change being applied, while there is one
  function setAiWorking(on) {
    aiWorking = !!on;
    if (!on) currentAiTurn = null;
    setChatStatus(on ? 'working' : 'ready');
    if (!on) repositionToolbars();    // the pills that waited (positionToolbars)
    if (!on) afterAiQueue.splice(0).forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } });
  }
  /* what changes the page in its own time (an answer from the server) waits until ETB2B AI's change is on the page,
     so it is a step of its own and not part of the AI's */
  var afterAiQueue = [];
  function whenAiIdle(fn) { if (aiWorking) afterAiQueue.push(fn); else fn(); }

  /* ---------- a section's code, asked of the AI ----------
     requestSectionCode: the section as it stands (devSource: no editor marks, records as their one model
     item) goes to POST /api/redesign-section with what is wanted — mode "edit" (change this, keep the rest),
     "create" (write a new one) or "redesign" — and the answer is { html, css, summary }.
     applySectionCode puts an answer on the page: on a site whose section CSS is its own the section's
     stylesheet is replaced; elsewhere the CSS is added inside the section. The caller records the undo step. */
  var aiWorking = false;
  /* ownSizes: { address: { w, h } } of this event's own pictures the section shows (their own sizes): the rework gives
     each one's frame that shape (functions/lib/api-generate.js buildRedesignPrompt) */
  function requestSectionCode(sec, mode, instruction, addPictures, ownSizes) {
    var secs = canvas.sections(), at = secs.indexOf(sec), src = devSource(sec);
    var sized = Object.keys(ownSizes || {}).slice(0, 12).map(function (u) { return { url: u, w: ownSizes[u].w, h: ownSizes[u].h }; });
    return RevampAuth.authedFetch('/api/redesign-section', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: eventId, sectionId: sec.getAttribute('data-rv-section'), mode: mode, instruction: instruction,
        html: src.html, css: src.css, generated: /^gen-/.test(canvas.template.id || ''), addPictures: addPictures || [], ownSizes: sized,
        above: sectionOutline(secs[at - 1]), below: sectionOutline(secs[at + 1])
      })
    }).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = JSON.parse(text); } catch (e) { /* an error page from in front of the API */ }
        if (!res.ok || !body || body.error || !body.html) {
          var err = new Error((body && body.error) || 'the AI could not answer (error ' + res.status + ')');
          err.code = (body && body.code) || '';           // the step's reason is worded by it (CHAT_TEXT.rework)
          throw err;
        }
        body.js = src.js;
        body.cssIsOwn = src.cssIsOwn;
        return body;
      });
    });
  }
  function applySectionCode(sec, code) {
    var t = document.createElement('template');
    t.innerHTML = String(code.html || '').trim();
    var root = t.content.firstElementChild;
    if (!root || /^(SCRIPT|STYLE|TEMPLATE)$/.test(root.tagName)) return null;
    Array.prototype.forEach.call(root.querySelectorAll('style[data-rv-custom-css], script[data-rv-js]'), function (n) { n.remove(); });
    if (!code.cssIsOwn && code.css) {
      var st = document.createElement('style');
      st.setAttribute('data-rv-custom-css', '');
      st.textContent = code.css;
      root.appendChild(st);
    }
    if (code.js) {
      var holder = document.createElement('script');
      holder.setAttribute('type', 'text/plain');
      holder.setAttribute('data-rv-js', '');
      holder.textContent = code.js;
      root.appendChild(holder);
    }
    /* The logo unit's note and its copy for a dark background are not the AI's to drop (it is asked to keep them):
       put back on the unit when the rewrite lost them and still shows the same picture */
    var oldUnit = sec.querySelector ? sec.querySelector('[data-rv-logo-unit]') : null;
    var keptNote = oldUnit ? oldUnit.getAttribute('data-rv-logo-note') : null;
    var keptCopy = oldUnit ? oldUnit.querySelector('img.rv-lu-dark') : null;
    var keptMain = oldUnit ? oldUnit.querySelector('img.rv-lu-img:not(.rv-lu-dark)') : null;
    keptCopy = keptCopy ? keptCopy.cloneNode(true) : null;
    var keptSrc = keptMain ? keptMain.getAttribute('src') : null;
    var fresh = canvas.replaceSection(sec, root.outerHTML, code.cssIsOwn ? code.css : null);
    if (fresh) fresh.setAttribute('data-ai-generated', 'true');      // written by the AI: asked about before publishing
    var newUnit = fresh && fresh.querySelector ? fresh.querySelector('[data-rv-logo-unit]') : null;
    if (newUnit) {
      if (keptNote && !newUnit.hasAttribute('data-rv-logo-note')) newUnit.setAttribute('data-rv-logo-note', keptNote);
      var newMain = newUnit.querySelector('img.rv-lu-img:not(.rv-lu-dark)');
      if (keptCopy && newMain && newMain.getAttribute('src') === keptSrc && !newUnit.querySelector('img.rv-lu-dark')) newMain.parentNode.insertBefore(newUnit.ownerDocument.importNode(keptCopy, true), newMain.nextSibling);
    }
    if (oldUnit) logoUnitNotice();
    return fresh;
  }
  /* A section being rewritten by ETB2B AI is locked on the canvas: dimmed, not clickable (editor-canvas.css), with
     "ETB2B AI is rewriting this section…" over it. The mark is the editor's own: never in a snapshot or a saved page
     (editor-canvas.js counts it as transient). */
  var busyPills = [];               // { sec, el } — the caption over each locked section
  function lockSection(sec, on) {
    if (!sec || sec.nodeType !== 1) return;
    if (on) {
      sec.setAttribute('data-rv-ai-busy', '');
      var pill = document.createElement('div');
      pill.className = 'tpl-ai-busy';
      pill.setAttribute('role', 'status');
      pill.textContent = 'ETB2B AI is rewriting this section…';
      frame.appendChild(pill);
      busyPills.push({ sec: sec, el: pill });
    } else {
      sec.removeAttribute('data-rv-ai-busy');
      busyPills = busyPills.filter(function (p) { if (p.sec !== sec) return true; p.el.remove(); return false; });
    }
    positionBusyPills();
  }
  /* each caption at the top of its section, kept inside the canvas as it scrolls */
  function positionBusyPills() {
    if (!busyPills.length) return;
    var fr = frame.getBoundingClientRect();
    busyPills.forEach(function (p) {
      if (!canvas || remounting || !p.sec.isConnected) { p.el.hidden = true; return; }
      var r = canvas.screenRect(p.sec);
      p.el.hidden = r.bottom <= fr.top || r.top >= fr.bottom;
      if (p.el.hidden) return;
      p.el.style.top = Math.max(8, Math.min(r.top - fr.top + 12, r.bottom - fr.top - p.el.offsetHeight - 8)) + 'px';
      p.el.style.left = Math.max(8, r.left - fr.left + (r.width - p.el.offsetWidth) / 2) + 'px';
    });
  }
  /* what a section says (its texts and buttons): an answer for it is not put over words changed since it was asked */
  function sectionWords(sec) {
    if (!sec || !sec.querySelectorAll) return '';
    return Array.prototype.map.call(sec.querySelectorAll('[data-editable="text"], [data-editable="button"]'), function (el) {
      return String(el.textContent || '').replace(/\s+/g, ' ').trim();
    }).join('\u0001');
  }

  /* an empty section of its own type, for the AI to write into */
  function addBlankSection(name, afterSec) {
    var doc = canvas.doc, base = String(name || 'section').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'section';
    var type = base, n = 2;
    while (doc.querySelector('[data-rv-section="' + type + '"]') || doc.getElementById(type)) type = base + '-' + (n++);
    var el = doc.createElement('section');
    el.setAttribute('data-rv-section', type);
    el.setAttribute('data-sec-name', name || 'New section');
    el.id = type;
    canvas.insertSection(el, isLive(afterSec) ? afterSec : null);
    return el;
  }

  /* A real back-and-forth, not a one-shot command box. The conversation is kept on the server under the person
     who had it (POST /api/chat-edit stores each turn; GET /api/chat/history reads it back), and the AI's memory is
     that stored conversation with what really happened after each answer — applied, partly, undone. Only an
     editor with no event (a template opened on its own) keeps a short memory of its own here. */
  var localHistory = [];
  function pushLocal(role, text) {
    localHistory.push({ role: role, text: text });
    if (localHistory.length > 16) localHistory.splice(0, localHistory.length - 16);
  }
  /* a message read back: what it was about (the section selected) and how many pictures went with it (a new message
     is drawn by the panel itself, with its own pictures) */
  function drawUserTurn(text, focusName, pictureCount, at) {
    var n = Math.max(0, parseInt(pictureCount, 10) || 0);
    return appendChatMsg('user', text, { at: at, context: focusName || '', pictures: n, picturesText: n ? CHAT_TEXT.picturesAttached(n) : '' });
  }
  /* A turn read back with a picture ETB2B AI made: the picture under its message. One that may not be on the page
     (the editor was closed while it was being made, the change could not be applied, or it was left out of the
     change and went to the tray, which a reload empties) is not lost: "Use this picture" puts it in the tray, to be
     sent with a message that says where it goes (aiPictureRules.offerAgain). */
  function drawHistoryPicture(bubble, h) {
    var pic = h && h.newPicture;
    if (!pic || pic.state !== 'made' || !madeHere(pic.url)) return;
    drawMadePicture(bubble, pic.url, String(pic.subject || '').slice(0, 140));
    // only a "partly" change needs the page read: whether the picture is on it now (null: the page cannot be read)
    var onPage = null;
    if (h.status === 'partly' && canvas && !remounting && canvas.doc && canvas.doc.documentElement) {
      try { onPage = aiPictureRules.shows(canvas.doc.documentElement.outerHTML, pic.url); } catch (e) { onPage = null; }
    }
    if (aiPictureRules.offerAgain(h.status, onPage)) drawUsePicture(bubble, pic.url);
  }
  /* A picture ETB2B AI made but kept off the page by its check (the advanced picture assistant, plan of 16 Nov 2026,
     W2): under its message, three ways on, each only on the owner's click —
       Fix it               asks ETB2B AI, in the owner's words, for the edit its Critic says would fix it;
       Use it anyway        puts it in its place as it is, with its own Undo (the owner's choice, never automatic);
       Try a different scene asks ETB2B AI for that place again with another scene.
     Fix it and Try a different scene are messages like any other (the conversation, the checks, Undo). spec: the
     picture's address and where it was for (its section, placement, slot, alt, frame), and its fix ('' for none). */
  function drawHeldPicture(bubble, spec) {
    if (!bubble || !spec || !spec.url) return;
    var box = document.createElement('div');
    box.className = 'chat-held-pic';
    var label = spec.label || sectionLabel(spec.sectionId) || 'this section';
    function button(text, title, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-secondary btn-sm';
      b.textContent = text;
      b.title = title;
      b.addEventListener('click', function () { fn(b); });
      box.appendChild(b);
      return b;
    }
    if (viewCan('ask')) {
      button('Fix it', 'Ask ETB2B AI to fix this picture and put it in “' + label + '”', function () {
        chatAskAsOwner('Fix the new picture for “' + label + '” that you kept off the page' + (spec.fix ? ': ' + spec.fix.replace(/[.\s]+$/, '') + '.' : ', so that it follows that place\'s picture rules.'));
      });
    }
    button('Use it anyway', 'Put this picture in “' + label + '” as it is — Undo takes it out again', function (b) { useHeldPicture(spec, b); });
    if (viewCan('ask')) {
      button('Try a different scene', 'Ask ETB2B AI for a new picture with another scene for “' + label + '”', function () {
        chatAskAsOwner('Make the picture for “' + label + '” again with a different scene.');
      });
    }
    bubble.appendChild(box);
  }
  /* a message sent as if the owner had typed it (a held picture's Fix it or Try a different scene) */
  function chatAskAsOwner(text) {
    if (!viewCan('ask')) return;
    if (aiWorking) { showToast('One moment — ETB2B AI is still applying a change.'); return; }
    try { chatView.ask(text); } catch (err) { if (window.console) console.error(err); }
  }
  /* "Use it anyway": the held picture put in its place as it is, on the owner's click only, with an Undo of its own. It
     goes where the picture was for, and only there (RevampAiPicture.target and place, as a picture ETB2B AI made always
     does): never in the logo unit, and put back if the logo unit would read differently. */
  function useHeldPicture(spec, btn) {
    var P = aiPictures();
    if (aiWorking || !canvas || remounting) { showToast('One moment — ETB2B AI is still applying a change.'); return; }
    var sec = P ? canvas.sectionByKey(spec.sectionId) : null;
    function cannot(why) {
      showToast('The picture could not be put in “' + (spec.label || 'that section') + '” — ' + why + '. Use this picture puts it in the tray: then say where it goes.', { kind: 'error' });
    }
    if (!P) return cannot('this editor could not load the part that puts pictures in');
    if (!isLive(sec)) return cannot('the section is no longer on the page');
    deselect();
    flush();
    var before = canvas.snapshot(), help = aiPictureHelpers(), tg = null, put = false;
    try { tg = onDesktop(function () { return P.target(sec, spec, null, help); }); } catch (err) { if (window.console) console.error(err); }
    if (!tg || tg.none || !tg.el || tg.el.nodeType !== 1 || !sec.contains(tg.el) || tg.el.closest('[data-rv-logo-unit], [data-rv-logo], [data-rv-etnav]')) return cannot(String((tg && tg.none) || 'it has no place for a picture now'));
    var unitBefore = P.unitState(canvas.doc), box = tg.how === 'picture' && tg.el.tagName === 'IMG' && typeof P.frameBox === 'function' ? onDesktop(function () { return P.frameBox(tg.el); }) : null;
    try { put = P.place(tg, spec.url, spec.alt, help) === true; } catch (err) { if (window.console) console.error(err); }
    if (!put || !sameLogoUnit(unitBefore, P.unitState(canvas.doc))) {
      canvas.restore(before, restoreOpts());
      return cannot(put ? 'it would have altered the logo unit' : 'the picture could not be set there');
    }
    /* the frame keeps the shape it had (its old picture's), the picture filling it */
    if (box && typeof P.fitFrame === 'function') { try { onDesktop(function () { P.fitFrame(tg.el, box.w + ':' + box.h, aiPictureHelpers()); }); } catch (err) { if (window.console) console.error(err); } }
    commitNow();
    var ptr = undoPtr, after = canvas.snapshot();
    showToast('The picture is in “' + (spec.label || 'the section') + '”. Undo under the message takes it out again.');
    if (!btn) return;
    btn.textContent = 'Undo';
    btn.title = 'Take this picture out of “' + (spec.label || 'the section') + '” again';
    var fresh = btn.cloneNode(true);
    btn.parentNode.replaceChild(fresh, btn);
    fresh.addEventListener('click', function () {
      if (aiWorking || !canvas || remounting) { showToast('One moment — ETB2B AI is still applying a change.'); return; }
      deselect();
      flush();
      function done() { fresh.disabled = true; fresh.textContent = 'Taken out'; }
      if (undoPtr === ptr) { undo(); return done(); }
      var now = canvas.snapshot();
      /* the top bar's Undo took it out already */
      if (canvas.sameSnapshot && canvas.sameSnapshot(now, before)) return done();
      if (canvas.sameSnapshot && canvas.sameSnapshot(now, after)) { canvas.restore(before, restoreOpts()); commitNow(); return done(); }
      var q = workSafety.undoQuestion(0, Math.max(1, undoPtr - ptr));
      ask({ title: q.title, text: q.text, actions: [
        { key: 'keep', label: 'Keep my edits', kind: 'secondary', autofocus: true },
        { key: 'undo', label: 'Undo all of it', kind: 'danger' }
      ] }).then(function (a) {
        if (a !== 'undo' || !canvas || remounting || aiWorking) return;
        canvas.restore(before, restoreOpts()); commitNow(); done();
      });
    });
  }
  /* The document photos an answer offered and did not place (lib/doc-pictures.js cleanSwaps / cleanReworks: a photo that
     shows people, or one whose people check is missing, is never put on the page by ETB2B AI itself, in any section —
     the owner, 17 Nov 2026), each with its photo from the answer's numbered document pictures (docPics: { n: { url,
     page, doc } }, aiPictureRules.docPicturesOf): only those the answer names by a number it has, each once. An offer
     with a place (one of the section's pictures, its background, the banner's) gets "Put it in"; one without (the
     section has no place for one, or it is a new section) only "Use this picture".
     -> [{ url, sectionId, label, placement, slot, alt, why: 'people' | 'unknown', page, doc }] */
  function docOffersOf(list, docPics) {
    var seen = {};
    docPics = docPics || {};
    return (Array.isArray(list) ? list : []).map(function (o) {
      var d = o && typeof o === 'object' ? docPics[o.picture] : null;
      if (!d || !d.url || seen[o.picture]) return null;
      seen[o.picture] = true;
      var place = !!o.sectionId && ['picture', 'background', 'hero'].indexOf(o.placement) !== -1;
      var label = o.sectionId ? sectionLabel(String(o.sectionId)) : String(o.name || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'the new section';
      return { url: d.url, sectionId: place ? String(o.sectionId) : '', label: label, placement: place ? o.placement : '', slot: Math.max(0, parseInt(o.slot, 10) || 0),
        alt: String(o.alt || '').slice(0, 150), why: o.why === 'people' ? 'people' : 'unknown', page: d.page, doc: d.doc || '' };
    }).filter(Boolean);
  }
  /* One offered photo under the message: the photo, where it would go and why it was not put there, then "Put it in"
     (useHeldPicture, as a held picture's "Use it anyway": that place only, never the logo unit, one click, its own
     Undo) and "Use this picture" (the tray). Nothing is placed until the owner clicks. */
  function drawOfferedPicture(bubble, spec) {
    if (!bubble || !spec || !spec.url) return;
    var label = spec.label || 'this section', from = 'Page ' + (spec.page || 1) + (spec.doc ? ' of “' + spec.doc + '”' : '');
    var pic = document.createElement('div');
    pic.className = 'chat-made-pic';
    var im = document.createElement('img');
    im.alt = 'Photo from ' + from.charAt(0).toLowerCase() + from.slice(1) + ', offered for “' + label + '”';
    im.src = spec.url;
    pic.appendChild(im);
    bubble.appendChild(pic);
    var say = document.createElement('p');
    say.className = 'ai-task-note';
    say.textContent = from + ', for “' + label + '”: ' + (spec.why === 'people' ? 'it shows people' : 'I could not check whether it shows people') + ', so it was offered, not placed.';
    bubble.appendChild(say);
    var box = document.createElement('div');
    box.className = 'chat-held-pic';
    if (spec.placement && spec.sectionId) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-secondary btn-sm';
      b.textContent = 'Put it in';
      b.title = 'Put this photo in “' + label + '” — Undo takes it out again';
      b.addEventListener('click', function () { useHeldPicture(spec, b); });
      box.appendChild(b);
    }
    drawUsePicture(box, spec.url);
    bubble.appendChild(box);
    /* a photo that is no longer kept cannot be put in: its offer goes, with a line that says so */
    im.addEventListener('error', function () {
      [pic, box].forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
      say.textContent = from + ', for “' + label + '”: this photo is no longer kept — attach the document again to use it.';
    });
  }
  /* a reply whose answer only offered photos: drawn under it the same way (after: the pictures attached to the message,
     which the document pictures are numbered after) */
  function drawReplyOffers(bubble, body, after) {
    if (!body || !Array.isArray(body.docOffers) || !body.docOffers.length) return;
    var docPics = {};
    aiPictureRules.docPicturesOf(body.docPictures, after, eventId).forEach(function (p) { docPics[p.n] = p; });
    var offers = docOffersOf(body.docOffers, docPics);
    offers.forEach(function (o) { drawOfferedPicture(bubble, o); });
    /* the reply's own words say they were offered; when they do not (another sentence took their place), the last line does */
    var PFacts = window.RevampPictureFacts;
    if (offers.length && !/\boffered\b/i.test(String(body.summary || '')) && PFacts && typeof PFacts.offeredLine === 'function') {
      var line = document.createElement('p');
      line.className = 'ai-task-note';
      line.textContent = PFacts.offeredLine(offers.map(function (o) { return { label: o.label, page: o.page, why: o.why, place: !!o.placement }; }));
      bubble.appendChild(line);
    }
  }
  /* The document photos a turn read back had offered and not placed (GET /api/chat/history docOffers, kept on the turn
     by lib/doc-pictures.js turnOffers): each offered again under its message, as when it was first answered — before,
     the offer was gone once the chat was opened again. Only this event's own stored document photos; "Put it in" for
     one offered for a place (a section that has gone since is said on the click), else "Use this picture" alone; a photo no longer kept
     (documents' pictures are kept 30 days) is not drawn. Nothing is placed until the owner clicks. */
  function drawHistoryOffers(bubble, h) {
    var list = h && Array.isArray(h.docOffers) ? h.docOffers : [];
    if (!bubble || !list.length || !eventId || h.status === 'failed') return;
    var own = ownPictureRe('(?:chat-docs|brief-photos)/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+'), seen = {};
    list.slice(0, 12).forEach(function (o) {
      var url = o && typeof o.url === 'string' ? o.url : '';
      if (!url || seen[url] || !own.test(url)) return;
      seen[url] = true;
      /* its place is checked when the button is clicked (useHeldPicture says so when the section has gone): the
         conversation may be read back before the page is drawn */
      var sid = String(o.sectionId || ''), live = !!sid && ['picture', 'background', 'hero'].indexOf(o.placement) !== -1, label = '';
      try { if (sid && canvas && !remounting) label = sectionLabel(sid); } catch (e) { label = ''; }
      label = label || String(o.name || '').replace(/\s+/g, ' ').trim().slice(0, 60) || (sid ? 'this section' : 'the new section');
      try {
        drawOfferedPicture(bubble, { url: url, sectionId: live ? sid : '', label: label, placement: live ? o.placement : '', slot: Math.max(0, parseInt(o.slot, 10) || 0),
          alt: String(o.alt || '').slice(0, 150), why: o.why === 'people' ? 'people' : 'unknown', page: Math.max(1, parseInt(o.page, 10) || 1),
          doc: String(o.doc || '').replace(/\s+/g, ' ').trim().slice(0, 120) });
      } catch (err) { if (window.console) console.error('[ETB2B AI] an offered photo could not be shown again:', err); }
    });
  }
  /* "Use this picture" under a picture ETB2B AI made: puts it in the tray above the message box */
  function drawUsePicture(bubble, url) {
    if (!bubble || !url) return;
    var use = document.createElement('button');
    use.type = 'button';
    use.className = 'btn btn-secondary btn-sm chat-use-pic';
    use.textContent = 'Use this picture';
    use.title = 'Put this picture in the tray above the message box, then say where it goes';
    use.addEventListener('click', function () {
      if (!offerPicture(url)) return;
      showToast('The picture is in the tray above the message box — say where it goes and send.');
      if (viewCan('focusInput')) chatView.focusInput();
    });
    bubble.appendChild(use);
  }
  /* One turn of the conversation read back (GET /api/chat/history): as it was, with what happened; Undo where this
     browser still keeps the change's checkpoint. Drawn at once — its time (at) puts it with the earlier turns in the
     panel, even when a new message has gone ahead of a late replay — and the checkpoint is looked up after.
     A turn read back is older than any change made since the editor opened, so it goes before them in aiTurns and
     never counts as "the newest change" (lastAiTurn). -> true when it was drawn */
  var replayOrder = -1000000;
  function replayTurn(h) {
    if (!h || typeof h !== 'object') return false;
    drawUserTurn(h.question, h.focus, h.pictures, h.at);
    var bubble = appendChatMsg('ai', h.answer, { at: h.at });
    drawHistoryPicture(bubble, h);
    drawHistoryOffers(bubble, h);
    if (h.status === 'stopped') {
      var said = document.createElement('p');
      said.className = 'ai-task-note';
      said.textContent = CHAT_TEXT.stoppedReplay;
      bubble.appendChild(said);
      return true;
    }
    if (h.kind !== 'edit') return true;
    var t = { turnId: h.id, order: ++replayOrder, before: null, ptr: -1, formIds: [], pageChanged: h.status !== 'failed', status: h.status, button: null, card: taskCard(bubble.parentNode), bubble: bubble, replayed: true };
    t.peekFn = function () { return undoAiTurn(t); };
    var firstLive = 0;
    while (firstLive < aiTurns.length && aiTurns[firstLive].replayed) firstLive++;
    aiTurns.splice(firstLive, 0, t);
    if (h.status === 'applying') { t.card.status('failed'); t.card.note('This change was still being applied when the editor was closed; its result is not known.'); return true; }
    drawAiOutcome(t, h.done || [], h.notDone || []);
    if (t.status === 'undone' || t.status === 'failed') return true;
    /* Undo needs the checkpoint kept in this browser */
    localGet(checkpointKey(h.id)).then(function (kept) {
      if (kept && kept.before) { t.before = kept.before; t.after = kept.after || null; t.formIds = kept.formIds || []; t.pageChanged = kept.pageChanged !== false; t.inverse = kept.inverse || null; return; }
      /* the top bar's Undo has nothing from before this session: the card says how to get back instead (QA, UX-093) */
      if (t.button) { t.button.disabled = true; t.button.title = workSafety.UNDO_GONE; }
      t.card.note(workSafety.UNDO_GONE);
    });
    return true;
  }
  /* The whole conversation of this event read back, oldest first, between "Earlier in this conversation" and "Now".
     A turn the events side answered (brain 'dash', asked from this editor or another page of the event) is the
     writer's to draw (writer.other), else its words only. -> Promise<{ turns, event }>; rejects when it could not
     be read, so the panel says so */
  function loadChatHistory(writer) {
    if (!eventId || !window.RevampAuth) return Promise.resolve({ turns: 0, event: null });
    return RevampAuth.authedFetch('/api/chat/history?eventId=' + encodeURIComponent(eventId)).then(function (res) {
      if (!res.ok) throw new Error('the conversation could not be read (' + res.status + ')');
      return res.json();
    }).then(function (body) {
      var turns = (body && Array.isArray(body.turns)) ? body.turns : [];
      var ev = body && body.event && typeof body.event === 'object' ? body.event : null;
      if (!turns.length) return { turns: 0, event: ev };
      if (viewCan('divider')) chatView.divider('Earlier in this conversation');
      // one odd old turn never hides the rest
      turns.forEach(function (h) {
        if (!h || typeof h !== 'object') return;
        try {
          /* the events side's turns and the post and mailer editors' (brain 'promo') are not this editor's changes */
          if (h.brain !== 'dash' && h.brain !== 'promo') { replayTurn(h); return; }
          if (writer && typeof writer.other === 'function' && writer.other(h) !== false) return;
          drawUserTurn(h.question, '', 0, h.at);
          appendChatMsg('ai', h.answer, { at: h.at });
        } catch (err) { if (window.console) console.error(err); }
      });
      if (viewCan('divider')) chatView.divider('Now');
      return { turns: turns.length, event: ev };
    });
  }

  /* ---------- what ETB2B AI sees of the page ----------
     A picture of the page as it looks in the editor goes with each message, so the AI judges the look itself (the
     owner, 28 Oct 2026: "I can't see the page as visitors do" is not what an AI should say). html-to-image draws the
     canvas's own nodes in the canvas's own window (its fonts and styles), one section at a time (a whole page in one
     drawing is too large for a browser to load), and the sections are put one under another:
       - a section selected: that section;
       - a request about the look of the site: every section, top to bottom, in up to four slices;
       - otherwise: the sections in view (at most two).
     Pictures: our Storage and ET's image hosts send no CORS headers, so while it draws, a picture from another host is
     fetched through /api/promo/image as a small copy, signed in — the SEE_PICTURES largest on the page, six at a time;
     the rest stand as boxes marked "picture" (a page of 140 photos took a minute). The fonts are read once (Latin only)
     and kept for the editor's session. A section that cannot be drawn is drawn again without its pictures, else
     stands as a grey block with its name. Never holds a message back for long: with no picture, the AI is told it
     has none. -> Promise<{ what, shots: [dataUrl] }> */
  var SEE_WIDTH = 1000, SEE_SLICES = 4, SEE_SLICE_H = 2400, SEE_PICTURE_W = 480, SEE_PICTURES = 16, SEE_AT_ONCE = 3;
  var SEE_WAIT_MS = { page: 20000, section: 12000, visible: 12000 };
  var LOOK_WORDS = /\b(looks?|design|layout|premium|modern|ugly|beautiful|better|improve|review|check|wrong|messy|clean|spacing|spaced|align\w*|colou?rs?|fonts?|style|visual\w*|see|appear\w*|feel|polish\w*|consistent|balance|hierarchy|whole|overall|attractive|professional|bland|boring|empty|blank|cluttered)\b/i;
  var BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  /* a picture left out of the drawing (past SEE_PICTURES): a hatched grey box marked "picture", so the AI can tell it
     from a page that really has an empty box (it is told so too) */
  var LEFT_OUT = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
    '<defs><pattern id="h" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#cfd3da"/><rect width="6" height="16" fill="#bfc4cd"/></pattern></defs>' +
    '<rect width="400" height="300" fill="url(#h)"/><text x="200" y="160" font-family="Arial" font-size="34" font-weight="700" fill="#5b6170" text-anchor="middle">picture</text></svg>');
  var seeFontCss = null;            // { doc, css: Promise<string> } — the canvas's fonts, read once
  /* the pictures drawn for the AI's view, kept for the editor's session (per canvas window and event; at most
     SEE_KEEP, the oldest let go first) */
  var SEE_KEEP = 40, seeKept = { win: null, event: '', blobs: {}, order: [] };
  function keepSeen(u, blob) {
    if (seeKept.blobs[u]) return;
    seeKept.blobs[u] = blob;
    seeKept.order.push(u);
    while (seeKept.order.length > SEE_KEEP) delete seeKept.blobs[seeKept.order.shift()];
  }
  function captureLib(win) {
    if (win.htmlToImage) return Promise.resolve(win.htmlToImage);
    return new Promise(function (resolve) {
      var sc = win.document.createElement('script');
      sc.src = '/assets/vendor/html-to-image.js';
      sc.setAttribute('data-rv-editor', '');                 // the editor's, never saved with the page
      sc.onload = function () { sc.remove(); resolve(win.htmlToImage || null); };
      sc.onerror = function () { sc.remove(); resolve(null); };
      (win.document.head || win.document.documentElement).appendChild(sc);
    });
  }
  /* the canvas's web fonts as one stylesheet, Latin faces only (the rest, every other alphabet, made it 1.8 MB) */
  function fontCssFor(h2i, doc) {
    if (seeFontCss && seeFontCss.doc === doc) return seeFontCss.css;
    var css = h2i.getFontEmbedCSS(doc.body).then(function (all) {
      return String(all || '').split(/(?=@font-face)/).filter(function (block) {
        var range = /unicode-range:\s*([^;}]+)/i.exec(block);
        return !range || /U\+0000-00FF/i.test(range[1]);
      }).join('');
    }, function () { return ''; });
    seeFontCss = { doc: doc, css: css };
    return css;
  }
  function seePage(instruction, focusSec) {
    if (!canvas || !canvas.win || !canvas.doc || !eventId) return Promise.resolve({ what: '', shots: [] });
    var win = canvas.win, doc = canvas.doc;
    var what = focusSec ? 'section' : LOOK_WORDS.test(instruction) ? 'page' : 'visible';
    var token = window.RevampAuth && RevampAuth.getIdToken ? RevampAuth.getIdToken().then(null, function () { return ''; }) : Promise.resolve('');
    var stopped = false;
    return Promise.all([captureLib(win), token]).then(function (got) {
      var h2i = got[0], bearer = got[1];
      if (!h2i) return { what: what, shots: [] };
      /* pictures from other hosts, through our address as small copies: the first SEE_PICTURES, six at a time */
      var realFetch = win.fetch, here = win.location.origin, seen = [], active = 0, waiting = [], leftOut = 0, undrawn = [];
      function slot() { return new Promise(function (go) { if (active < 6) { active++; go(); } else waiting.push(go); }); }
      function free() { active--; var next = waiting.shift(); if (next) { active++; next(); } }
      win.fetch = function (url, init) {
        var u = String((url && url.url) || url || '');
        if (!/^https:\/\//i.test(u) || u.indexOf(here) === 0 || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(u)) return realFetch.apply(win, arguments);
        if (seen.indexOf(u) === -1) seen.push(u);
        if (stopped || !allowed[u]) { leftOut++; return realFetch.call(win, LEFT_OUT); }
        /* fetched early (seeEarly: while the fonts are read), or kept from an earlier message of this session */
        if (early[u]) return early[u].then(function (got) { return got.blob ? new win.Response(got.blob, { headers: { 'Content-Type': got.blob.type || 'image/jpeg' } }) : proxied(u); });
        return proxied(u);
      };
      /* a picture the proxy will not give (another event's file, one that is gone) or that does not come is drawn as a
         box marked "picture", never as nothing: a banner drawn blank was read as an empty banner (QA, 16 Nov 2026) */
      function proxied(u) {
        return slot().then(function () {
          return realFetch.call(win, '/api/promo/image?eventId=' + encodeURIComponent(eventId) + '&w=' + SEE_PICTURE_W + '&url=' + encodeURIComponent(u), { headers: bearer ? { Authorization: 'Bearer ' + bearer } : {} });
        }).then(function (r) {
          free();
          if (r && r.ok) return r;
          leftOut++;
          return realFetch.call(win, LEFT_OUT);
        }, function () { free(); leftOut++; return realFetch.call(win, LEFT_OUT); });
      }
      /* The pictures to draw are asked for at once, side by side with the fonts, instead of one by one while each section
         is drawn, and kept for the editor's session (the banner's picture and the logo unit are the same message after
         message): the banner took longer than a drawing's time on a copy that owns its pictures (QA, 16 Nov 2026), and
         was left out of what the AI saw. A picture that did not come is not kept: it is asked again when it is drawn. */
      var early = {};
      function seeEarly(u) {
        var kept = seeKept.event === eventId ? seeKept.blobs[u] : null;
        if (kept) return (early[u] = Promise.resolve({ blob: kept }));
        early[u] = Promise.resolve().then(function () { return proxied(u); }).then(function (r) {
          var good = !!r && r.ok && !/^data:/i.test(String(r.url || ''));
          return r.blob().then(function (b) {
            if (good && b && b.size) keepSeen(u, b);
            else leftOut--;                 // counted again when it is drawn (proxied, once more)
            return good && b && b.size ? { blob: b } : {};
          });
        }).then(null, function () { return {}; });
        return early[u];
      }
      var bg = win.getComputedStyle(doc.body).backgroundColor || '#ffffff';
      function keep(n) {
        if (n.nodeType !== 1) return true;
        if (n.hasAttribute('data-rv-editor') || n.hasAttribute('data-rv-edge') || /^(IFRAME|VIDEO|SCRIPT|NOSCRIPT|TEMPLATE)$/.test(n.tagName)) return false;
        /* a picture with no address yet (a partner's logo still to come): fetching "" brings the editor page back, and the
           drawing fails */
        if (n.tagName === 'IMG' && !String(n.getAttribute('src') || '').trim()) return false;
        return !(n.classList && n.classList.contains('is-hidden-sec'));
      }
      function keepNoPictures(n) { return keep(n) && !(n.nodeType === 1 && n.tagName === 'IMG'); }
      var scale = Math.min(1, SEE_WIDTH / (doc.body.scrollWidth || win.innerWidth || SEE_WIDTH));
      /* one section; drawn again without its pictures when it cannot be drawn with them; else a grey block with its name */
      function drawSection(sec, fonts) {
        var opts = { pixelRatio: scale, backgroundColor: bg, imagePlaceholder: BLANK_GIF, filter: keep, cacheBust: false, fontEmbedCSS: fonts };
        return h2i.toCanvas(sec, opts).then(null, function () {
          return h2i.toCanvas(sec, Object.assign({}, opts, { filter: keepNoPictures })).then(null, function () {
            undrawn.push(sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-section') || 'a section');
            var c = document.createElement('canvas'), g;
            c.width = Math.round((sec.offsetWidth || SEE_WIDTH / scale) * scale); c.height = Math.max(40, Math.round((sec.offsetHeight || 80) * scale));
            g = c.getContext('2d'); g.fillStyle = '#d9dbe1'; g.fillRect(0, 0, c.width, c.height);
            g.fillStyle = '#4a4f5c'; g.font = '16px Arial'; g.fillText('[' + (sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-section') || 'section') + ' — could not be drawn]', 16, Math.min(c.height - 12, 28));
            return c;
          });
        });
      }
      /* the drawings one under another, then cut into slices of at most SEE_SLICES */
      function stackAndSlice(parts) {
        if (!parts.length) return [];
        var w = Math.max.apply(null, parts.map(function (c) { return c.width; }));
        var total = parts.reduce(function (h, c) { return h + c.height; }, 0);
        var n = Math.min(SEE_SLICES, Math.max(1, Math.ceil(total / SEE_SLICE_H))), sliceH = Math.ceil(total / n), out = [];
        for (var i = 0; i < n; i++) {
          var part = document.createElement('canvas'), g, top = i * sliceH, y = 0;
          part.width = w; part.height = Math.min(sliceH, total - top);
          g = part.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, part.width, part.height);
          parts.forEach(function (c) {
            if (y + c.height > top && y < top + part.height) g.drawImage(c, 0, y - top);
            y += c.height;
          });
          out.push(part.toDataURL('image/jpeg', 0.72));
        }
        return out;
      }
      var shown = canvas.sections().filter(function (sec) { return isShown(sec) && sec.offsetHeight > 2; });
      var targets = what === 'section' ? [focusSec] : what === 'page' ? shown : shown.filter(function (sec) { return canvas.inView(sec); }).slice(0, 2);
      /* the pictures drawn for real: the SEE_PICTURES largest on the page (banners and section photos, not the first
         rows of a wall of logos), each by the largest place it fills */
      var area = {};
      function note(u, el) {
        u = String(u || '').replace(/^url\(["']?|["']?\)$/g, '');
        if (!/^https:\/\//i.test(u) || u.indexOf(here) === 0) return;
        var r = el.getBoundingClientRect(), a = Math.max(0, r.width) * Math.max(0, r.height);
        if (!(area[u] >= a)) area[u] = a;
      }
      targets.forEach(function (sec) {
        /* every address a picture may be drawn from: what it shows, its src, and each of its srcset */
        Array.prototype.forEach.call(sec.querySelectorAll('img'), function (img) {
          note(img.currentSrc, img); note(img.getAttribute('src'), img); note(img.src, img);
          String(img.getAttribute('srcset') || '').split(',').forEach(function (c) { note(c.trim().split(/\s+/)[0], img); });
        });
        Array.prototype.forEach.call([sec].concat(Array.prototype.slice.call(sec.querySelectorAll('*'))), function (el) {
          var bgi = win.getComputedStyle(el).backgroundImage;
          if (bgi && bgi !== 'none') (bgi.match(/url\([^)]+\)/g) || []).forEach(function (u) { note(u, el); });
        });
      });
      /* a picture counts once, whichever of its addresses is drawn: its addresses are allowed together */
      var allowed = {}, byPicture = {};
      Object.keys(area).forEach(function (u) { var k = u.replace(/\.rv-[0-9a-f]{8}\.\d+x\d+\.w\d+\.webp$/, ''); (byPicture[k] = byPicture[k] || { a: 0, urls: [] }).urls.push(u); byPicture[k].a = Math.max(byPicture[k].a, area[u]); });
      Object.keys(byPicture).sort(function (a, b) { return byPicture[b].a - byPicture[a].a; }).slice(0, SEE_PICTURES).forEach(function (k) { byPicture[k].urls.forEach(function (u) { allowed[u] = true; }); });
      /* each picture to draw, asked for now (or taken from this session's), while the fonts are read */
      if (seeKept.win !== win) seeKept = { win: win, event: eventId, blobs: {}, order: [] };
      Object.keys(allowed).forEach(function (u) { seeEarly(u); });
      /* SEE_AT_ONCE sections drawn side by side; each drawing kept in its place in the page */
      var done = [], next = 0;
      function drawnSoFar() { var out = []; for (var i = 0; i < targets.length && done[i]; i++) out.push(done[i]); return out; }
      var work = fontCssFor(h2i, doc).then(function (fonts) {
        function lane() {
          if (stopped || next >= targets.length) return Promise.resolve();
          var i = next++;
          return drawSection(targets[i], fonts).then(function (c) { if (!stopped) done[i] = c; return lane(); });
        }
        var lanes = [];
        for (var k = 0; k < SEE_AT_ONCE; k++) lanes.push(lane());
        return Promise.all(lanes);
      }).then(function () { return true; });
      /* out of time: what is drawn so far goes, and the sections still to draw are named as not drawn */
      var late = new Promise(function (resolve) { setTimeout(function () { resolve(false); }, SEE_WAIT_MS[what] || 12000); });
      return Promise.race([work, late]).then(function (finished) {
        stopped = true;
        win.fetch = realFetch;
        var drawn = drawnSoFar();
        if (!finished) {
          targets.slice(drawn.length).forEach(function (sec) { undrawn.push(sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-section') || 'a section'); });
          if (window.console) console.warn('[ETB2B AI] the page took too long to draw; ' + drawn.length + ' of ' + targets.length + ' sections go with the message');
        }
        return { what: what, shots: stackAndSlice(drawn).slice(0, SEE_SLICES), leftOut: leftOut, undrawn: undrawn };
      }, function (err) {
        stopped = true;
        win.fetch = realFetch;
        if (window.console) console.warn('[ETB2B AI] the page could not be drawn:', err);
        return { what: what, shots: [] };
      });
    });
  }

  /* ---------- ETB2B AI: what a message goes with, and how its answer is used (RevampTemplateUI.chat) ----------
     The panel (editor-chat-client.js) asks; this part reads the page, asks the server, and applies the answer on
     the canvas. A conversation is kept on the server under the person who had it. */

  /* What the owner has selected on the page goes with the message, so "make this shorter" needs no section named:
     the panel's chip says what it is ("Selected: Why attend · “Six reasons…”"), and its × sends without it until
     something else is selected. */
  var focusOff = '', focusListeners = [];
  function liveSection() { return activeSectionEl && activeSectionEl.isConnected && activeSectionEl.getAttribute('data-rv-key') ? activeSectionEl : null; }
  function focusNow() {
    var sec = liveSection();
    if (!sec) return null;
    var f = { sectionId: sec.getAttribute('data-rv-key'), name: sec.getAttribute('data-sec-name') || sec.getAttribute('data-rv-key') };
    if (selectedEl && selectedEl.isConnected && sec.contains(selectedEl)) {
      var text = String(selectedEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      var kind = selectedEl.getAttribute('data-editable') || selectedEl.tagName.toLowerCase();
      if (text || kind === 'image') f.element = { kind: kind, text: text };
    }
    return f;
  }
  function focusKey(f) { return f ? f.sectionId + '|' + (f.element ? f.element.kind + ':' + f.element.text : '') : ''; }
  function chatFocus() { var f = focusNow(); return f && focusKey(f) !== focusOff ? f : null; }
  /* the selection or the sections changed: the chip follows, and one sent without comes back for something else */
  function notifyFocus() {
    var f = focusNow();
    if (f && focusOff && focusKey(f) !== focusOff) focusOff = '';
    focusListeners.forEach(function (fn) { try { fn(); } catch (err) { if (window.console) console.error(err); } });
  }
  function clearFocus() {
    var f = focusNow();
    if (!f) return;
    focusOff = focusKey(f);
    notifyFocus();
  }

  /* Pictures for the AI to place: the tray above the message box (the panel's chips), numbered as the AI is told
     them. Each is stored with the event as it is added, the editor's own way (RevampCore.uploadImage, 'media': the
     server checks what it really is, refuses an SVG that carries scripts, and keeps it with the event), so a message
     sends only their addresses. */
  var MAX_ATTACHED = 6;
  function uploadPicture(file) {
    if (!eventId || !window.RevampCore || !RevampCore.uploadImage) return Promise.reject(new Error(CHAT_TEXT.noEventPictures));
    return RevampCore.uploadImage(eventId, 'media', file).then(function (up) {
      if (!up || typeof up.url !== 'string' || !up.url) throw new Error(CHAT_TEXT.uploadFailed);
      return { url: up.url, name: String((file && file.name) || '') };
    });
  }
  /* -> Promise<number of pictures put in the tray>; one that could not be uploaded is said in the conversation */
  function attachFiles(files) {
    var added = 0;
    return Array.prototype.slice.call(files || []).reduce(function (chain, file) {
      return chain.then(function () {
        return uploadPicture(file).then(function (p) { if (offerPicture(p.url, false, p.name)) added++; }, function (err) {
          appendChatMsg('ai error', (err && err.message) || CHAT_TEXT.uploadFailed);
        });
      });
    }, Promise.resolve()).then(function () { return added; });
  }
  /* A picture already stored with the event — one ETB2B AI made that could not go where it was meant to, or one
     carried here from another page of the event — in the tray, ready to go with the next message ("put it in the
     agenda"). quiet: a full tray is not said in a toast (the caller says where the picture is instead).
     -> true when it is in the tray */
  function offerPicture(url, quiet, name) {
    if (!url || !viewCan('addAttachment')) return false;
    var ok = false;
    try { ok = chatView.addAttachment(String(url), name || 'New picture made by ETB2B AI') === true; } catch (err) { if (window.console) console.error(err); }
    if (!ok && !quiet) showToast(CHAT_TEXT.trayFull, { kind: 'error' });
    return ok;
  }

  /* An answer about what is entered under Content (a speaker, the agenda…) ends with the way there (UX-098): the
     server names it (goTo); the panel also reads it from the answer's own words */
  function drawGoTo(host, answer) {
    if (!host || !answer || !viewCan('goTo')) return;
    var words = [String(answer.summary || '')].concat(Array.isArray(answer.unsupported) ? answer.unsupported.map(String) : []).join(' ');
    try { chatView.goTo(host, typeof answer.goTo === 'string' ? answer.goTo : '', words); } catch (err) { if (window.console) console.error(err); }
  }

  /* No usable answer: the panel words it from what came back (RevampAssistant.errorFor, by the server's code) and
     offers Try again; the message and its pictures go back in the box. status 0: no answer at all (network: why). */
  function chatFailure(status, body, network) {
    var err = new Error(body && typeof body.error === 'string' ? body.error : '');
    err.status = status || 0;
    err.body = body && typeof body === 'object' ? body : null;
    err.network = status ? null : network || {};
    err.code = body && typeof body.code === 'string' ? body.code : status ? (body ? '' : 'no-json') : 'network';
    err.retryable = !(body && body.retryable === false);
    return err;
  }
  /* a message this editor cannot take just now, said as it is */
  function chatRefusal(message) {
    var err = new Error(message);
    err.code = 'editor-busy';
    err.local = true;
    err.retryable = true;
    return err;
  }

  /* One message at a time: each is a paid call, and two changes at once would overwrite each other.
     -> Promise<{ kind, turnId, status }>, settled once the answer is used: for a change, once it is on the page. */
  var sending = null;                 // the message being answered: { stopped, applying, over, resolve, reject }
  function chatSend(text, o) {
    o = o || {};
    var instruction = String(text == null ? '' : text).trim();
    if (aiWorking) return Promise.reject(chatRefusal(CHAT_TEXT.stillApplying));
    if (sending) return Promise.reject(chatRefusal(CHAT_TEXT.stillAnswering));
    if (!canvas || remounting) return Promise.reject(chatRefusal(CHAT_TEXT.notReady));
    if (!instruction) return Promise.reject(chatRefusal('Say what the picture is for — e.g. “use this as the hero background”.'));
    var sent = (Array.isArray(o.attachments) ? o.attachments : []).filter(function (u) { return typeof u === 'string' && !!u; }).slice(0, MAX_ATTACHED);
    var sentAt = typeof o.sentAt === 'number' ? o.sentAt : Date.now();
    var handedFrom = o.handedFrom === 'dash' ? 'dash' : '';
    var focus = o.focus !== undefined ? o.focus : chatFocus();
    /* a picture selected on the page is the one a new picture replaces: it is remembered for when the change is
       made (the selection is let go of then), and the AI is told its place among the section's pictures */
    var pictureEl = null;
    if (focus && focus.element && focus.element.kind === 'image' && selectedEl && selectedEl.isConnected) {
      pictureEl = selectedEl;
      var slot = pictureSlotOf(canvas.sectionByKey(focus.sectionId), pictureEl);
      if (slot) focus.slot = slot;
    }
    var me = { stopped: false, applying: false, over: false };
    sending = me;
    return new Promise(function (resolve, reject) {
      function end() { me.over = true; if (sending === me) sending = null; }
      me.resolve = function (v) { if (me.over) return; end(); resolve(v); };
      me.reject = function (err) { if (me.over) return; end(); setChatStatus('ready'); reject(err); };
      /* signed in, as every other request of the editor (the server keeps the turn under the person who sent it) */
      var send$ = window.RevampAuth && RevampAuth.authedFetch ? RevampAuth.authedFetch : fetch;
      /* the page as it looks goes with the message, so the AI sees it (seePage) */
      var focusSec = focus && focus.sectionId ? canvas.sectionByKey(focus.sectionId) : null;
      setChatStatus('thinking', CHAT_TEXT.looking);
      seePage(instruction, focusSec).then(function (view) {
        // stopped while the page was being looked at: nothing is asked, nothing is paid for
        if (me.stopped) return 'stopped';
        setChatStatus('thinking', CHAT_TEXT.reading);
        return send$('/api/chat-edit', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: eventId || '', instruction: instruction, history: eventId ? [] : localHistory, design: currentDesignContext(), sections: sectionsContext(instruction, focus && focus.sectionId), focus: focus || undefined, attachmentCount: sent.length, attachments: sent, screen: chatScreen(),
            view: view.shots, viewWhat: view.what, viewLeftOut: view.leftOut || 0, viewUndrawn: view.undrawn || [],
            // the event's forms, so "add an Express interest button" reuses a form that exists instead of making another
            forms: formsApi() ? formsApi().list().map(function (f) { return { id: f.id, name: f.name, purpose: f.purpose, fields: (f.fields || []).map(function (x) { return x.label; }) }; }) : [],
            // ETB2B AI may make a new picture only for an editor that can put one in (an older one is never offered it)
            canMakePictures: !!aiPictures(),
            /* the logo tool (functions/lib/chat-logo.js): this editor puts a new logo in the banner (placeChatLogo) */
            canPlaceLogo: true,
            // this editor puts in the pictures taken out of a document by their numbers (runAiTurn, answer.docPictures)
            canPlaceDocPictures: true,
            // handed over by the events side: this answer is the last word, never handed back
            handedFrom: handedFrom || undefined,
            // PDFs and PowerPoint decks to read (owner decision 14, lib/ai-docs.js): a document is never numbered with the
            // pictures, but the pictures taken out of it are, after them (lib/doc-pictures.js; the answer's docPictures)
            documents: Array.isArray(o.documents) && o.documents.length ? o.documents.slice(0, 3) : undefined })
        }).then(function (res) {
          return res.text().then(function (txt) {
            var body = null;
            try { body = JSON.parse(txt); } catch (e) { /* not JSON: an error page from in front of the API */ }
            return { ok: res.ok, status: res.status, body: body };
          });
        }, function (err) { return { network: err || {} }; });       // no answer at all
      }).then(function (r) {
        if (r === 'stopped') return;
        // Stop was pressed while the answer was on its way: it is not used, and the conversation keeps it as stopped
        if (me.stopped) { if (r && r.body && typeof r.body.turnId === 'string' && r.body.turnId) reportTurn(r.body.turnId, 'stopped'); return; }
        if (!r || r.network) { me.reject(chatFailure(0, null, r && r.network)); return; }
        if (!r.ok || !r.body || r.body.error) { me.reject(chatFailure(r.status, r.body)); return; }
        useAnswer(r.body);
      }).then(null, function (err) {
        if (window.console) console.error(err);
        if (me.applying && aiWorking) setAiWorking(false);
        me.reject(chatFailure(0, null));
      });

      function useAnswer(body) {
        if (body.kind === 'handoff') {
          // about something other than this page: the events side answers it (editor-chat-client.js); nothing was kept
          if (!handedFrom) { me.resolve({ kind: 'handoff', turnId: '', status: '' }); return; }
          setChatStatus('ready');
          appendChatMsg('ai', CHAT_TEXT.unclear);
          me.resolve({ kind: 'reply', turnId: '', status: 'answered' });
          return;
        }
        setChatStatus('ready');
        if (!eventId) pushLocal('user', instruction + (sent.length ? ' [' + sent.length + ' picture' + (sent.length === 1 ? '' : 's') + ' attached]' : ''));
        if (body.notKept) appendChatMsg('ai error', CHAT_TEXT.notKept);
        notePictureAbilities(body);
        if (body.kind === 'undo') {
          /* "undo that": the page goes back exactly, at no cost — never a guess at the old look */
          var last = lastAiTurn();
          if (!last) { appendChatMsg('ai', CHAT_TEXT.nothingToUndo); me.resolve({ kind: 'undo', turnId: body.turnId || '', status: 'answered' }); return; }
          var reply = appendChatMsg('ai', body.summary);
          undoAiTurn(last).then(function (ok) {
            if (!ok) { var no = document.createElement('p'); no.className = 'ai-task-note'; no.textContent = undoWhyLine(last); reply.appendChild(no); }
            if (!eventId) pushLocal('assistant', body.summary + (ok ? ' (undone)' : ''));
            me.resolve({ kind: 'undo', turnId: body.turnId || '', status: ok ? 'undone' : 'answered' });
          });
          return;
        }
        if (body.kind === 'reply') {
          var said = appendChatMsg('ai', body.summary);
          drawGoTo(said, body);
          /* photos offered, not placed, when that was all the answer did (its words say so: lib/doc-pictures.js offerLines) */
          drawReplyOffers(said, body, sent.length);
          if (!eventId) pushLocal('assistant', body.summary);
          me.resolve({ kind: 'reply', turnId: body.turnId || '', status: 'answered' });
          return;
        }
        me.applying = true;
        runAiTurn(body, body.turnId, sent, { pictureEl: pictureEl, sentAt: sentAt }).then(function (t) {
          if (!eventId) pushLocal('assistant', body.summary + ' (' + (t && t.status) + ')');
          me.resolve({ kind: 'edit', turnId: body.turnId || '', status: (t && t.status) || '' });
        }, function (err) {
          if (window.console) console.error(err);
          if (aiWorking) setAiWorking(false);
          me.resolve({ kind: 'edit', turnId: body.turnId || '', status: 'failed' });
        });
      }
    });
  }
  /* Stop (UX-097). While waiting for the answer: it is not used when it comes (the server is told, so the
     conversation reads "stopped"), and the panel is free at once. While a change is applied: no further step starts,
     and what was done stays, with its Undo. -> true when there was something to stop */
  function chatStop() {
    var me = sending;
    if (me && !me.over && !me.applying) {
      me.stopped = true;
      appendChatMsg('ai', CHAT_TEXT.stoppedWaiting);
      setChatStatus('ready');
      me.resolve({ kind: 'stopped', turnId: '', status: 'stopped' });
      return true;
    }
    var t = currentAiTurn;
    if (t && !t.stopAsked) {
      t.stopAsked = true;
      if (t.stopNow) t.stopNow();
      return true;
    }
    return false;
  }
  /* why an ETB2B AI change was not undone (t.undoWhy, set by undoAiTurn), in the panel's words (B04) */
  function undoWhyLine(t) {
    var why = t && t.undoWhy;
    return why === 'gone' ? workSafety.UNDO_GONE.replace('Ask ETB2B AI to change it back', 'Ask me to change it back')
      : why === 'busy' ? 'One moment — I am still applying a change. Ask again when it is done.'
      : why === 'changed' ? 'There is nothing of that change left to take back: its words have been changed again since.'
      : CHAT_TEXT.leftAsIs;
  }
  /* "undo that", without asking the AI: the newest change of ETB2B AI still on the page. -> Promise<{ ok, why }> */
  function chatUndoLast() {
    if (aiWorking) return Promise.resolve({ ok: false, why: CHAT_TEXT.undoBusy });
    var last = lastAiTurn();
    if (!last) return Promise.resolve({ ok: false, why: CHAT_TEXT.nothingToUndo });
    return undoAiTurn(last).then(function (ok) { return ok ? { ok: true, why: '' } : { ok: false, why: undoWhyLine(last) }; },
      function (err) { if (window.console) console.error(err); return { ok: false, why: CHAT_TEXT.leftAsIs }; });
  }
  /* the panel registers once the site is on the canvas the first time (boot) */
  var chatReadyResolve = null;
  var chatReadyPromise = new Promise(function (resolve) { chatReadyResolve = resolve; });
  function chatSeamReady() {
    if (!chatReadyResolve) return;
    chatReadyResolve(true);
    chatReadyResolve = null;
  }

  /* What the generator had to say about the logo unit (a year it could not change, a sponsor's mark drawn into
     it, a banner with no copy of the logo for a dark background): the note travels on the unit itself
     (data-rv-logo-note) and is removed from a published page. It is shown for as long as it is on the page —
     a dismissal would not answer it — and answered only by "Looks right" or a picture of the owner's own (Replace
     image). Nothing goes live while it is open (logoUnitGate; the server refuses too: api.js unansweredLogoNote).
     Shown again whenever the page changes under it (an Undo, an AI edit), and gone when no note is left. A note in
     a hidden section does not count: that section is not saved, so it never goes live. */
  function shownLogoNotes() {
    if (!canvas || !canvas.doc) return [];
    return Array.prototype.filter.call(canvas.doc.querySelectorAll('[data-rv-logo-note]'), function (el) { return !el.closest('.is-hidden-sec'); });
  }
  var logoNoticeShown = '';
  function logoUnitNotice() {
    if (!canvas || !canvas.doc) return;
    var unit = shownLogoNotes()[0];
    var row = document.querySelector('#ed-notices [data-notice="logo-unit"]');
    if (!unit) { logoNoticeShown = ''; if (row && host && host.clearNotice) host.clearNotice('logo-unit'); return; }
    /* one line saying what to check, the generator's whole note behind Details, in plain words; that it must be
       answered before publishing is said by Publish itself (logoUnitGate), not on every view (UX-082) */
    var note = unit.getAttribute('data-rv-logo-note');
    var text = editorWords.logoHeadline(note), details = editorWords.plainLogoNote(note);
    var canReplace = !!unit.querySelector('img.rv-lu-img:not(.rv-lu-dark)');
    var drawn = text + '\n' + details + '\n' + canReplace;
    if (row && drawn === logoNoticeShown) return;           // as it is: not drawn again on every change
    logoNoticeShown = drawn;
    var actions = [
      { label: 'Show me', onClick: revealLogoUnit },
      /* checked and fine: the note comes off the unit, so it is not shown again the next time the site opens */
      { label: 'Looks right', onClick: function () {
        if (aiWorking) { busyToast(); return; }
        Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-logo-note]'), function (el) { el.removeAttribute('data-rv-logo-note'); });
        commitNow();
        logoUnitNotice();
      } }
    ];
    /* this edition's own artwork in its place: the logo brought into view and the picture dialog opened on it. A
       logo set in type (the event's name, where no picture could be used) has no picture to replace. */
    if (canReplace) actions.push({ label: 'Replace logo', onClick: function () {
      if (aiWorking) { busyToast(); return; }
      var u = shownLogoNotes()[0], pic = u && u.querySelector('img.rv-lu-img:not(.rv-lu-dark)');
      if (!pic) return;
      revealLogoUnit();
      replacePicture(pic, 'Replace the logo');
    } });
    showNotice('logo-unit', { kind: 'warn', text: text, details: details, actions: actions });
  }
  /* the unit with the open note (else the hero's unit) brought into view and its picture selected, so the
     toolbar offers Replace image: in the manual editor (not the AI live view), on the home page (the banner's) */
  function revealLogoUnit() {
    var unit = shownLogoNotes()[0] || (canvas && canvas.doc && canvas.doc.querySelector('[data-rv-logo-unit]'));
    if (!unit) return;
    function go() {
      if (!unit.isConnected) return;
      if (currentPage !== 'home' && sitePages().length) showPage('home');
      revealElement(unit.querySelector('img.rv-lu-img:not(.rv-lu-dark)') || unit);
    }
    var aiMode = window.RevampEditorMode;
    if (aiMode && aiMode.mode && aiMode.mode() === 'ai') {
      aiMode.setMode('manual');
      /* once the canvas has been put back and fitted (setMode waits two frames, then scrolls it back) */
      setTimeout(go, 120);
    } else go();
  }
  /* Publishing waits for the logo unit's notice: true when it is open — it is shown again and the unit brought
     into view. The server refuses such a page as well; this says why before anything is asked or saved. */
  function logoUnitGate() {
    if (!canvas || remounting) return false;
    flush();
    /* a copy for a dark background still being made: what is saved now would go without it, or without the word
       that none could be made */
    if (Object.keys(darkPending).length) {
      showToast('The logo\'s copy for a dark background is still being made. Publish again in a moment.', { kind: 'error' });
      return true;
    }
    var open = shownLogoNotes();
    if (!open.length) return false;
    logoUnitNotice();
    revealLogoUnit();
    var pic = open[0].querySelector('img.rv-lu-img:not(.rv-lu-dark)');
    showToast('Answer the logo check before publishing: look at the logo, then press “Looks right”' + (pic ? ' or “Replace logo”' : '') + ' in the notice above the page.', { kind: 'error' });
    return true;
  }
  var DARK_COPY_FAILED = 'In a dark theme the banner stays light, so the logo shows as drawn: its copy for a dark background could not be made just now. Replace the picture again to try once more.';
  /* A picture the owner put into the logo unit of a light banner gets its copy for a dark background
     (POST /api/event/logo-unit-dark), as the unit made with the site has one (canvas.setPicture dropped the old
     copy, which showed the picture that was there). Where none can be made, the owner is told on the unit's
     notice — it is about the logo, and answered like the rest. */
  var darkPending = {};          // the pictures whose copy for a dark background is being made (logoUnitGate waits)
  /* The copy (or the word that none could be made) comes back from the server a moment after the picture went in, and
     the editor puts it beside the picture by itself: it is never the person's own change (UX-076, B05 verify: after
     the owner's logo went in as the editor opened, the copy arriving was taken for an edit of the person's, the chip
     said "Unsaved changes" and an untouched Save made "1 section edited" in their name). commitAutoStep keeps it with
     the editor's automatic updates while nothing of the person's is on the page; after an edit of theirs (their own
     Replace image) it is a step on top of it, saved with it. */
  var DARK_COPY_NAME = 'the logo’s copy for a dark background';
  function darkCopyFor(unit) {
    if (!unit || !eventId || !window.RevampCore || !RevampCore.logoUnitDark) return;
    var hero = unit.closest('.hero-root');
    if (!hero || !hero.classList.contains('hero-on-light') || unit.querySelector('.rv-lu-plate')) return;
    var pic = unit.querySelector('img.rv-lu-img:not(.rv-lu-dark)'), src = pic ? String(pic.getAttribute('src') || '') : '';
    if (!/^https:\/\//i.test(src) || darkPending[src]) return;
    /* where the answer goes: the unit on a light banner that still shows this picture with no copy — found again, as
       an Undo or a remade canvas puts new elements in; none (the picture changed again): the answer is not wanted */
    function target() {
      if (!canvas || remounting || !canvas.doc) return null;
      var units = canvas.doc.querySelectorAll('[data-rv-logo-unit]');
      for (var i = 0; i < units.length; i++) {
        var u = units[i], p = u.querySelector('img.rv-lu-img:not(.rv-lu-dark)'), h = u.closest('.hero-root');
        if (p && p.getAttribute('src') === src && !u.querySelector('img.rv-lu-dark') && h && h.classList.contains('hero-on-light')) return { unit: u, pic: p };
      }
      return null;
    }
    function tell(t, note) {
      var was = t.unit.getAttribute('data-rv-logo-note') || '';
      if (was.indexOf(note) === -1) t.unit.setAttribute('data-rv-logo-note', (was ? was + ' ' : '') + note);
      logoUnitNotice();
    }
    darkPending[src] = true;
    RevampCore.logoUnitDark(eventId, src).then(function (r) { whenAiIdle(function () {
      delete darkPending[src];
      var t = target();
      if (!t) return;
      if (r && r.url) {
        var copy = canvas.doc.createElement('img');
        copy.className = 'rv-lu-img rv-lu-dark';
        copy.setAttribute('src', r.url); copy.setAttribute('alt', ''); copy.setAttribute('aria-hidden', 'true'); copy.setAttribute('decoding', 'async');
        if (t.pic.getAttribute('width') && t.pic.getAttribute('height')) { copy.setAttribute('width', t.pic.getAttribute('width')); copy.setAttribute('height', t.pic.getAttribute('height')); }
        t.pic.parentNode.insertBefore(copy, t.pic.nextSibling);
      } else tell(t, (r && r.note) || DARK_COPY_FAILED);
      commitAutoStep(DARK_COPY_NAME);
    }); }, function () { whenAiIdle(function () {
      delete darkPending[src];
      var t = target();
      if (!t) return;
      tell(t, DARK_COPY_FAILED);
      commitAutoStep(DARK_COPY_NAME);
    }); });
  }
  /* The saved page still has the logo unit's notice open (the server refused it). Where this page has it too, it is
     shown and the logo brought up; where this page has answered it — the saved version came from elsewhere — the page
     is marked unsaved, so Save sends what is shown here. */
  function logoNoteRefused(err) {
    if (shownLogoNotes().length) {
      showToast((err && err.message) || 'Answer the logo unit\'s notice first.', { kind: 'error' });
      logoUnitNotice(); revealLogoUnit();
      return;
    }
    if (savedMark) savedMark = { version: savedMark.version, hash: '' };
    renderSiteState();
    showToast('The saved version still has the logo unit\'s notice, though this page has answered it. Save to replace it with what you see here, then publish.', { kind: 'error' });
  }

  /* The logo the owner uploaded is the hero's logo unit (functions/lib/api.js, buildLogoUnit and
     POST /api/event/logo-unit), once examined: its year brought to this edition's, never redrawn. A site
     opened from a copy made before that — saved, or kept in this browser — can still show the unit it was
     made with. Where the hero still shows that automatic unit (the previous edition's lock-up, or one drawn
     for the event), the owner's logo is put in its place here, as an ordinary change: one Undo step, kept
     only once the owner saves. Where the owner has put a picture of their own there, it is only offered. */
  /* made automatically: a unit the server made (generated/…-logo-unit), or an earlier logo the owner
     uploaded in Basics (logo/…) that was used as uploaded — a picture put in with Replace image is media/… */
  var AUTO_UNIT = /\/events\/[^\/]+\/(generated\/\d+-logo-unit(-on-dark)?\.(png|svg|jpe?g|webp)|logo\/[^\/?#]+)(\?|$)/i;
  /* The previous edition's lock-up made for the design after the site was saved (tools/repair-logo-unit.js:
     ETCIO Annual Conclave 2027 was saved with its name drawn, the 2026 lock-up having been passed over) is
     put in the same way — only where the hero still shows a unit made automatically, never over a picture
     the owner chose. */
  /* as api.js darkCopyOfUnit: the design's copy for a dark background was made of its unit — logoUnitDarkOf says so, or,
     in a design written before that was kept, both files come from the same run (generated/<stamp>-logo-unit…) */
  function darkCopyOfUnit(design) {
    if (!design || !design.logoUnitDarkUrl) return false;
    if (design.logoUnitDarkOf) return design.logoUnitDarkOf === design.logoUnitUrl;
    var run = function (p) { var m = /\/generated\/(\d+)-logo-unit[.-]/.exec(String(p || '')); return m ? m[1] : ''; };
    var a = run(design.logoUnitStoragePath), b = run(design.logoUnitDarkStoragePath);
    return !!a && a === b;
  }
  function ownerLogoOffer() {
    var design = currentEvent && currentEvent.designPlan && currentEvent.designPlan.design;
    var source = design ? String(design.logoUnitSource || '') : '';
    if (!canvas || !canvas.doc || !design || (source !== 'owner' && source !== 'previous-edition') || !/^https:\/\//i.test(String(design.logoUnitUrl || ''))) return;
    var unit = canvas.doc.querySelector('[data-rv-logo-unit]');
    if (!unit) return;
    var img = unit.querySelector('img.rv-lu-img');
    var shown = img ? String(img.getAttribute('src') || '') : '';
    var hero = unit.closest('.hero-root');
    var heroTone = hero ? (hero.classList.contains('hero-on-dark') ? 'dark' : hero.classList.contains('hero-on-light') ? 'light' : '') : '';
    /* the unit's copy for a dark background, when it was made of this unit (darkCopyOfUnit) */
    var darkCopy = /^https:\/\//i.test(String(design.logoUnitDarkUrl || '')) && darkCopyOfUnit(design) ? design.logoUnitDarkUrl : '';
    var drawnFor = /^(dark|light)$/.test(String(design.logoUnitHeroMode || '')) ? design.logoUnitHeroMode : '';
    /* on a dark banner a unit drawn for a light one is shown as its copy, as the site was made (api.js handleGenerateContent) */
    var unitUrl = heroTone === 'dark' && drawnFor === 'light' && darkCopy ? darkCopy : design.logoUnitUrl;
    if (shown === unitUrl || shown === design.logoUnitUrl) return;
    var automatic = img ? AUTO_UNIT.test(shown) : !!unit.querySelector('.rv-lu-name');
    var previous = source === 'previous-edition';
    if (previous && !automatic) return;
    var key = 'rv.ownerLogoOffer:' + eventId + ':' + design.logoUnitUrl;
    /* a logo drawn for the other ground than this hero's would vanish on it: it is only offered, and said so */
    var clash = heroTone && drawnFor && drawnFor !== heroTone && unitUrl === design.logoUnitUrl;
    var before = null, putAt = -1;
    function noticeGone() { var n = document.querySelector('#ed-notices [data-notice="owner-logo"]'); if (n) n.remove(); }
    /* byItself: put in as the page opened (an Undo step, but not the person's own change: commitAutomatic) */
    function putIn(byItself) {
      if (aiWorking) { busyToast(); return; }
      /* an Undo or a reload of the canvas since the offer was made puts new elements in: found again */
      if (!unit.isConnected) unit = canvas && canvas.doc && canvas.doc.querySelector('[data-rv-logo-unit]');
      if (!unit) return;
      var pic = unit.querySelector('img.rv-lu-img');
      if (!pic) {
        /* a unit set in type becomes the picture */
        while (unit.firstChild) unit.removeChild(unit.firstChild);
        pic = canvas.doc.createElement('img');
        pic.className = 'rv-lu-img';
        pic.setAttribute('decoding', 'async');
        unit.appendChild(pic);
        unit.classList.add('rv-lu-pic');
      } else if (pic.parentNode !== unit) {
        unit.replaceChild(pic, pic.parentNode);                   // out of a plate: a logo is never boxed
      }
      canvas.setPicture(pic, unitUrl);
      pic.setAttribute('alt', (currentEvent && currentEvent.name) || pic.getAttribute('alt') || '');
      if (+design.logoUnitWidth > 0 && +design.logoUnitHeight > 0) { pic.setAttribute('width', Math.round(design.logoUnitWidth)); pic.setAttribute('height', Math.round(design.logoUnitHeight)); }
      else { pic.removeAttribute('width'); pic.removeAttribute('height'); }
      /* the note was about the unit that is gone; what there is to check about the new one is its own note, answered
         like any other (logoUnitNotice) */
      if (about) unit.setAttribute('data-rv-logo-note', about); else unit.removeAttribute('data-rv-logo-note');
      /* a light banner keeps the unit's copy for a dark background beside it (canvas.setPicture dropped the old one);
         where the server could not make one its note says so already, else one is asked for */
      var hasCopy = false;
      if (heroTone !== 'dark' && darkCopy && unitUrl === design.logoUnitUrl) {
        var copy = canvas.doc.createElement('img');
        copy.className = 'rv-lu-img rv-lu-dark';
        copy.setAttribute('src', darkCopy); copy.setAttribute('alt', ''); copy.setAttribute('aria-hidden', 'true'); copy.setAttribute('decoding', 'async');
        if (pic.getAttribute('width') && pic.getAttribute('height')) { copy.setAttribute('width', pic.getAttribute('width')); copy.setAttribute('height', pic.getAttribute('height')); }
        pic.parentNode.insertBefore(copy, pic.nextSibling);
        hasCopy = true;
      }
      clearAiGenerated(pic);
      if (byItself) commitAutomatic(); else commitNow();
      putAt = undoPtr;
      logoUnitNotice();
      if (!hasCopy && !/no copy of it for a dark background/.test(about)) darkCopyFor(unit);
    }
    /* Undo on the notice takes back the logo, not whatever was done last: the editor's own Undo when that
       is still the newest step, else the unit as it was put back, as a step of its own */
    function takeBack() {
      if (aiWorking) { busyToast(); return; }
      if (putAt !== -1 && putAt === undoPtr) { undo(); return; }
      var now = canvas && canvas.doc && canvas.doc.querySelector('[data-rv-logo-unit]');
      if (!now || !before) return;
      now.parentNode.replaceChild(before.cloneNode(true), now);
      commitNow();
    }
    var about = String(design.logoUnitNote || '').replace(/\s+/g, ' ').trim();
    /* the owner said no to this logo here (Keep this picture, or Undo): not again for this logo */
    function keepOld() { try { localStorage.setItem(key, '1'); } catch (e) { /* asked again next time */ } }
    try { if (localStorage.getItem(key)) return; } catch (e) { /* storage blocked: asked as if new */ }
    before = unit.cloneNode(true);
    if (automatic && !clash) {
      putIn(true);
      tagAutoStep(previous ? 'the previous edition’s logo in the banner' : 'the event’s logo in the banner');
      /* what there is to check about the logo is on the unit's own notice (logoUnitNotice), to be answered */
      showNotice('owner-logo', {
        kind: 'info', dismissible: true,
        text: (previous ? 'The hero now shows the previous edition\'s logo, in place of the event\'s name drawn for it. '
          : 'The hero now shows the event logo you uploaded, in place of the one made automatically. ') + 'Save to keep it.',
        actions: [{ label: 'Undo', onClick: function () { takeBack(); keepOld(); noticeGone(); } }]
      });
      return;
    }
    if (previous) return;               // drawn for the other ground: left to the owner (Replace image)
    showNotice('owner-logo', {
      kind: 'info', dismissible: true,
      text: 'The event has a new logo. ' + (about ? about + ' ' : '') +
        (clash ? 'It is drawn for a ' + design.logoUnitHeroMode + ' background and this hero is ' + heroTone + ', so it may not show here. ' : '') +
        'Use it in the hero in place of the picture there now?',
      actions: [
        { label: 'Use the new logo', onClick: function () { putIn(); noticeGone(); } },
        { label: 'Keep this picture', onClick: function () { keepOld(); noticeGone(); } }
      ]
    });
  }

  /* ---------- device / preview / publish ---------- */
  function setDevice(name) {
    deviceName = name;
    if (!canvas) return;
    canvas.setDevice(name);
    repositionToolbars();
    setTimeout(repositionToolbars, 120);      // again once the page has settled into its new width
  }

  /* Real preview: stages canvas.serialize()'s output to a real, stable, reloadable URL (POST /api/event/
     stage — the same mechanism Publish uses, a separate Storage folder, never marks the event published)
     instead of the old window.open('', '_blank') + document.write(), which opened a blank about:blank tab
     with no real URL at all — reloading it just erased the content, and it could never be reloaded to pick
     up a later edit. A NAMED window target (not '_blank') means clicking Preview again reuses the SAME tab
     rather than piling up new ones, so "make a change, click Preview again" naturally lands back on a tab
     the user may already have open. The tab is opened SYNCHRONOUSLY, in the same click handler, with a
     "Loading…" placeholder — opening it only after the stage() fetch resolves would lose the user-gesture
     context most browsers require to allow a new tab at all. */
  function openPreview() {
    if (!canvas) return;
    deselect();
    flush();
    if (!eventId) {
      // a template preview belongs to no event, so there is nowhere to stage it: the page is opened as it is
      // from this tab's memory, with the editor's address as the base its relative links resolve against
      var page = canvas.serialize().replace(/<head([^>]*)>/i, function (m) { return m + '<base href="' + escHtml(location.href) + '">'; });
      var blobUrl = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      if (!window.open(blobUrl, '_blank')) showToast('Allow pop-ups to open the preview in a new tab.');
      setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 60000);
      return;
    }
    var win = window.open('', '_blank');   // always a new tab: a named tab is reused even when it is this one (a tab keeps its name when it navigates)
    if (!win) { showToast('Allow pop-ups to open the preview in a new tab.'); return; }
    win.document.open();
    win.document.write('<!doctype html><title>Loading preview…</title><body style="font:14px/1.5 system-ui,sans-serif;padding:40px;color:#666">Loading preview…</body>');
    win.document.close();
    /* the page as it is in this editor, saved or not: this person's own preview. Staging changes on Save. */
    var pageShown = currentPage;
    RevampCore.previewDraft(eventId, canvas.serialize()).then(function (result) {
      var url = result.stagingUrl;
      // the page shown in the editor: its own address (/preview/<id>/<slug>?draft=1)
      if (pageShown !== 'home' && typeof url === 'string') url = url.replace(/^([^?#]*?)\/?(?=[?#]|$)/, '$1/' + encodeURIComponent(pageShown));
      win.location.href = url;
    }).catch(function (err) {
      win.document.open();
      win.document.write('<!doctype html><title>Preview failed</title><body style="font:14px/1.5 system-ui,sans-serif;padding:40px;color:#a23b36">Could not load the preview — ' + escHtml(err && err.message ? err.message : 'please try again.') + '</body>');
      win.document.close();
    });
  }

  /* ---------- what the editor changes by itself as it opens (UX-076) ----------
     Opening a site can change it before anybody touches it: the event's records are drawn in (Content), the ET logo
     is brought up to date, section headings are held to the type scale, the owner's new logo goes into the banner.
     Those changes are the starting point, not edits: they are no Undo step (the logo's is, so it can be taken back,
     and it is named like the rest), the chip says "Updated automatically" rather than "Unsaved changes", leaving
     does not ask about them, and Save keeps them as a version of their own, recorded as automatic and in nobody's
     name (PUT /api/event/site, automatic: true), before the person's changes — so the summary of their save, and of
     the approval request, names only what they changed.
     That can be told apart whenever the page opened as a saved version with nothing of the person's own on it: the
     version saved on the server, which every browser opens (workSafety.openPlan takes it and onSavedVersion marks it
     as this browser's), including after "Open version N" over an older copy, or this browser's own last save. A copy
     holding the person's unsaved changes opens as "Unsaved changes", and the updates then go with their save. */
  var autoNames = [];        // what changed by itself since the page opened ("the ET logo and menu", "FAQs from Content")
  var autoPoints = [];       // [{ ptr, hash, html, names }]: an undo step holding them, and the page that is saved for it
  var openedSaved = false;   // the page opened as a saved version, nothing of the person's own on it
  var openPtr = 0;           // the undo step the page opened on (1 after "Open version N" over this browser's older copy)
  var autoReady = false;     // the page has opened: a change made by itself now updates autoPoints at once

  function noteOpening() {
    var mark = savedMark || readMark();
    autoNames = []; autoPoints = []; autoReady = false;
    openPtr = undoPtr;
    openedSaved = !!(mark && mark.hash && undoStack[undoPtr] && mark.hash === snapHash(undoStack[undoPtr]));
  }
  function noteAuto(names) {
    (names || []).forEach(function (n) { if (n && autoNames.indexOf(n) === -1) autoNames.push(n); });
  }
  /* What a visitor reads and sees in root (a page's body, or one record's card): its words, its pictures and links,
     what is hidden or marked empty, the agenda's days and the speakers' pop-up profiles; not what only the editor and
     the records' own bookkeeping carry (the id each record carries since B05, data-rv-filled). Two answers that are
     the same look the same to a visitor: on every site saved before records carried their ids, drawing the records
     at opening adds only those ids, which is no update anybody would see (UX-076, B05 verify). */
  var SEEN_PARTS = 'img, a, [hidden], [style], [data-rv-empty], [data-rv-nav-empty], [data-rv-day], template';
  function pageSeen(root) {
    if (!root || !root.querySelectorAll) return '';
    var parts = [String(root.textContent || '').replace(/\s+/g, ' ').trim()];
    [root].concat(Array.prototype.slice.call(root.querySelectorAll(SEEN_PARTS))).forEach(function (el) {
      function a(name) { return el.getAttribute(name) || ''; }
      var style = a('style');
      var line = el.tagName + (el.hasAttribute('hidden') ? '!' : '') + '|' + a('src') + '|' + a('href') + '|' + a('data-rv-empty') +
        (el.hasAttribute('data-rv-nav-empty') ? '|nav-empty' : '') + '|' + a('data-rv-day') + '|' + a('data-rv-day-name') + '|' + a('data-rv-day-date') +
        '|' + (/url\(/i.test(style) ? style : '');
      // a <template>'s words are not in the page's text, and a speaker's profile, which the visitor's pop-up shows, is one
      if (el.content && el.content.querySelectorAll) {
        line += '|' + String(el.content.textContent || '').replace(/\s+/g, ' ').trim() + '|' +
          Array.prototype.map.call(el.content.querySelectorAll('a[href]'), function (l) { return l.getAttribute('href'); }).join(' ');
      }
      parts.push(line);
    });
    return parts.join('\u0001');
  }
  /* the records each list shows, kind -> what a visitor sees of them: to name the kinds that drawing them changed */
  function recordsSeen() {
    var out = {};
    if (!canvas || !canvas.doc || !window.RevampRecords) return out;
    Array.prototype.forEach.call(canvas.doc.querySelectorAll('[data-rv-repeat-template], [data-rv-item]'), function (el) {
      var kind = el.getAttribute('data-rv-repeat-template') || el.getAttribute('data-rv-item');
      if (!tabOfKind(kind)) return;
      out[kind] = (out[kind] || '') + '\u0002' + pageSeen(el);
    });
    // the previous edition's speakers' profiles, which the same step adds to a page saved before them (refreshPreviousProfiles)
    out.previous = String(canvas.doc.querySelectorAll('[data-rv-profiles]').length);
    return out;
  }
  function recordsNamed(before) {
    var after = recordsSeen(), names = [];
    RevampRecords.KINDS.forEach(function (kind) {
      if ((before[kind] || '') !== (after[kind] || '')) names.push(RevampRecords.TABS[kind].many + ' from Content');
    });
    /* the event's own lists (Content › Lists), each by its name */
    Object.keys(before).concat(Object.keys(after)).filter(function (kind, i, all) { return isOwnList(kind) && all.indexOf(kind) === i; }).forEach(function (kind) {
      if ((before[kind] || '') !== (after[kind] || '')) names.push('“' + tabOfKind(kind).list + '” from Content');
    });
    if (before.previous !== after.previous) names.push('the previous edition’s speaker profiles');
    return names.length ? names : ['the event’s records from Content'];
  }
  /* a change the editor made by itself: part of the page as it opened while nobody has changed anything yet, a step
     of the editor's own (not the person's: commitAutomatic) once somebody has */
  function bakeAuto(names) {
    if (!canvas || remounting || aiWorking) return;
    if (undoPtr !== openPtr || editingEl) { commitAutoStep(names); return; }
    var snap = canvas.snapshot(undoStack[openPtr]);
    if (canvas.sameSnapshot(snap, undoStack[openPtr])) return;
    undoStack[openPtr] = snap;
    persist(snap);
    noteAuto(names);
    if (autoReady) settleAuto();
    scheduleServerSave();
    sectionsChanged();
    designChanged();
    pageChanged();
  }
  /* once the page has opened, and again when it changes by itself before anybody has touched it: the page these
     changes are saved as, taken while the canvas shows exactly that step */
  function settleAuto() {
    autoReady = true;
    autoPoints = [];
    if (!openedSaved || !autoNames.length || !canvas || undoPtr !== openPtr) return;
    autoPoints.push({ ptr: openPtr, hash: snapHash(undoStack[openPtr]), html: canvas.serialize(), names: autoNames.slice() });
  }
  /* an automatic change that is an Undo step of its own, right after the page opened (ownerLogoOffer) */
  function tagAutoStep(name) {
    if (!openedSaved || !canvas || undoPtr !== openPtr + 1) return;
    autoPoints.push({ ptr: openPtr + 1, hash: snapHash(undoStack[openPtr + 1]), html: canvas.serialize(), names: autoNames.concat([name]) });
  }
  /* A change the editor makes by itself once the page has opened, as an Undo step of its own (the logo's copy for a
     dark background answered by the server after the owner's logo went in, the ET logo checked again once the page has
     laid out): recorded as the editor's (commitAutomatic), and, when the page held nothing of the person's own just
     before — only the opening's updates (the latest automatic step), or exactly the version this browser last saved —
     tagged as one more of those updates, so the chip still says "Updated automatically" and Save keeps them apart
     (UX-076). While the person is typing, or after an edit of theirs, it is only recorded: it goes with their save. */
  function commitAutoStep(names) {
    if (!canvas || remounting || aiWorking) return false;
    var p = editingEl ? null : autoOnly() ? autoPoint() : null;
    var asSaved = !p && !editingEl && !localEdited && !!savedMark && !!savedMark.hash && savedMark.hash === snapHash(undoStack[undoPtr]);
    if (!commitAutomatic()) return false;
    if (!p && !asSaved) return true;
    var told = p ? p.names.slice() : [];
    (Array.isArray(names) ? names : [names]).forEach(function (n) { if (n && told.indexOf(n) === -1) told.push(n); });
    openedSaved = true;               // the page stands on a saved version with nothing of the person's on it
    autoPoints.push({ ptr: undoPtr, hash: snapHash(undoStack[undoPtr]), html: canvas.serialize(), names: told });
    return true;
  }
  /* the latest of those steps that the page still stands on, or null */
  function autoPoint() {
    for (var i = autoPoints.length - 1; i >= 0; i--) {
      var p = autoPoints[i];
      if (p.ptr <= undoPtr && undoStack[p.ptr] && snapHash(undoStack[p.ptr]) === p.hash) return p;
    }
    return null;
  }
  /* nothing but those changes since the page opened */
  function autoOnly() { var p = autoPoint(); return !!p && p.ptr === undoPtr; }

  /* workSafety:begin
     What the editor decides about keeping work, that needs nothing but what it is given: which copy of the site
     opens (this browser's or the one saved on the server), what a save that meets a newer saved version says, what
     is asked before the editor is left, how an ETB2B AI change that ran is reported, and why Save, Publish, Undo
     and Redo wait while ETB2B AI is busy. functions/lib/editor-safety.test.js runs the code between the two
     workSafety marks in node, so nothing in it may use the rest of this file. */
  var workSafety = (function () {
    function isVersion(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && Math.floor(v) === v; }

    /* ETB2B AI's state ('ready', 'thinking': waiting for its answer, 'working': applying it) -> why Save,
       Publish changes, Undo and Redo wait, or '' when they need not */
    function busyLine(state) {
      if (state === 'working') return 'ETB2B AI is still changing the page — one moment';
      if (state === 'thinking') return 'ETB2B AI is still working on your request — one moment';
      return '';
    }

    /* Which copy of the site the editor opens. The server's saved version is the truth; this browser's copy wins
       only while it holds changes of the person's own made on that same version.
       o: { site: GET /api/event/site ({ version, snapshot, updatedAt, updatedBy, templateId, eventCreatedAt }),
                null when the site has never been saved, undefined when it could not be read;
            templateId: the site being opened;
            local: this browser's copy ({ snapshot, savedAt, baseVersion, edited, eventCreatedAt }) or nothing;
            mark: what this browser last saved or opened from the server ({ version, hash }) or nothing;
            hash(snapshot): the editor's fingerprint of a snapshot;
            newRun: this open puts a new Create Event result on the page;
            generationNewer: the site was generated again after it was last saved }
       -> { take: 'browser' (the editor's own rules for this browser's copy, the hand-off and the generation)
                | 'server' (the saved version) | 'ask' (this browser holds changes made on an older version),
            baseVersion: the saved version a save from this editor is made on (the server refuses another),
            why } */
    function openPlan(o) {
      var site = o.site, mark = o.mark || null;
      var local = o.local && o.local.snapshot ? o.local : null;
      var localBase = local && isVersion(local.baseVersion) ? local.baseVersion : mark && isVersion(mark.version) ? mark.version : 0;
      if (site === undefined) return { take: 'browser', baseVersion: localBase, why: 'unreadable' };
      if (!site || !site.version) return { take: 'browser', baseVersion: 0, why: 'never-saved' };
      /* a page saved without a snapshot (an editor of the previous release), or for another site: it cannot be
         reopened, and a save from here is still asked about */
      if (!site.snapshot || (site.templateId && o.templateId && site.templateId !== o.templateId)) return { take: 'browser', baseVersion: localBase, why: 'not-reopenable' };
      // a new Create Event result, or a site generated again since its last save, is what the person asked for
      if (o.newRun || o.generationNewer) return { take: 'browser', baseVersion: site.version, why: 'new-run' };
      // a copy made for an earlier event at the same address is not this event's
      if (local && local.eventCreatedAt && site.eventCreatedAt && local.eventCreatedAt !== site.eventCreatedAt) local = null;
      if (!local) return { take: 'server', baseVersion: site.version, why: 'fresh' };
      var localHash = o.hash(local.snapshot);
      if (localHash === o.hash(site.snapshot)) return { take: 'server', baseVersion: site.version, why: 'same' };
      /* nothing of the person's own is waiting in this browser: the copy is what it last saved or opened, or it
         differs only by what the editor updated by itself when it opened */
      if ((mark && mark.hash === localHash) || local.edited === false) {
        return { take: 'server', baseVersion: site.version, why: localBase && localBase < site.version ? 'newer' : 'same' };
      }
      if (localBase === site.version) return { take: 'browser', baseVersion: site.version, why: 'unsaved' };
      return { take: 'ask', baseVersion: localBase, why: 'older-changes' };
    }

    /* The question when this browser holds changes made on an older version than the one saved.
       c: { base: the version they were made on (0: never saved), localAt, version, by, at } (times in words) */
    function olderCopyWords(c) {
      var lead = c.base
        ? 'This browser has changes to this site' + (c.localAt ? ' from ' + c.localAt : '') + ', made on version ' + c.base + ', that were not saved.'
        : 'This browser has its own copy of this site' + (c.localAt ? ' from ' + c.localAt : '') + ', which was never saved.';
      return {
        title: 'A newer version was saved',
        text: lead + ' Since then, version ' + c.version + ' was saved' + (c.by ? ' by ' + c.by : '') + (c.at ? ' on ' + c.at : '') + '.',
        more: 'Open version ' + c.version + ' to work on what was saved: Undo in the top bar brings this browser’s changes back while the editor stays open. ' +
          'Keep my changes opens them instead, and Save then asks before it replaces version ' + c.version + '.',
        open: 'Open version ' + c.version, keep: 'Keep my changes'
      };
    }

    /* What Save says when the server holds a version this editor did not open (PUT /api/event/site answered 409).
       cur: { version, updatedBy }; me: this person, as the server names them; at: when it was saved, in words */
    function conflictWords(cur, me, at) {
      var v = cur.version, on = at ? ' on ' + at : '';
      var mine = !!me && cur.updatedBy === me;
      return {
        title: 'A newer version was saved',
        text: mine
          ? 'You saved version ' + v + on + ' in another tab or browser while this editor was open. Replace it with what is in this editor? Version ' + v + ' is kept in the history.'
          : (cur.updatedBy || 'Someone') + ' saved version ' + v + on + ' while you were editing. Replace it with yours? Theirs is kept in the history.',
        open: 'Open version ' + v + ' instead',
        replace: mine ? 'Replace it' : 'Replace with mine'
      };
    }

    /* What is asked before the editor is left. s: { ai: ETB2B AI's state, saving, dirty }
       -> null (leave at once) | { kind: 'wait' } (a save is on its way: it finishes first) |
          { kind: 'ai' | 'unsaved', title, text } */
    function leaveAsk(s) {
      var rest = s.dirty ? ' Your other changes stay only in this browser until you save.' : '';
      if (s.ai === 'working') return { kind: 'ai', title: 'ETB2B AI is still changing the page', text: 'Leave anyway? This change will be lost.' + rest };
      if (s.ai === 'thinking') return { kind: 'ai', title: 'ETB2B AI is still working on your request', text: 'Leave anyway? The change you asked for will not be made.' + rest };
      if (s.saving) return { kind: 'wait' };
      /* s.added: a section the editor added as it opened, which the site shows only once it is saved (NEW-1) */
      /* s.back: the earlier version the person is going back to (More › Earlier versions): the same question, asked
         before that version takes the place of what is in the editor */
      if (s.dirty) return { kind: 'unsaved', title: s.back ? 'Go back to version ' + s.back + ' without saving?' : 'Leave without saving?', text: s.added
        ? 'You have changes that are not saved, among them ' + s.added + '. They stay only in this browser until you save, and the site does not show them.'
        : 'You have changes that are not saved. They stay only in this browser until you save.' };
      return null;
    }
    /* Whether leaving would leave work behind unsaved (leaveAsk's dirty). s: { dirty: the page is not the saved
       version, savedVersion: 0 when the site was never saved, edited: the page holds something of the person's own
       (an edit, an ETB2B AI change, what Create Event handed over) }. A site never saved is never the saved version,
       but a default page left as it opened is the same page next time: nothing to ask about (QA, B04 verify). */
    function unsavedWork(s) {
      if (!s.dirty) return false;
      return !!s.savedVersion || !!s.edited;
    }
    /* Whether an ETB2B AI change's card says "In this browser only until you Save", with its Save: only while the
       page has unsaved changes and this change is one of them. A change a save has kept is not, whatever is edited
       after it (QA, B04 verify: a saved navy change said it again once Why now was typed in), and a change that
       only made forms is on the server already. c: { status, pageChanged, ptr: the undo step the change made,
       savedPtr: the step the newest save in this session kept, -1 for none } */
    function cardAsksSave(c, dirty) {
      if (!dirty || !c.pageChanged || (c.status !== 'applied' && c.status !== 'partly')) return false;
      return !(c.ptr >= 0 && c.savedPtr >= c.ptr);
    }

    /* How an ETB2B AI change ended. done: what took effect; notDone: what could not be done; changed: the page
       was changed; forms: how many forms it made. 'partly' only when something really happened. */
    function turnStatus(done, notDone, changed, forms) {
      if (!((changed && done.length > 0) || forms > 0)) return 'failed';
      return notDone.length ? 'partly' : 'applied';
    }
    /* the AI's own sentence above a change that did not happen, or happened in part: marked as what it set out to do */
    function planLead(status) {
      return status === 'failed' ? 'What I tried: ' : status === 'partly' ? 'What I planned: ' : '';
    }

    /* Undo of an ETB2B AI change that the page can only lose together with what came after it.
       laterAi: changes ETB2B AI made after it; ownSteps: the person's own edits since -> { title, text } */
    function undoQuestion(laterAi, ownSteps) {
      var gone = [];
      if (laterAi) gone.push(laterAi === 1 ? 'the change ETB2B AI made after it' : 'the ' + laterAi + ' changes ETB2B AI made after it');
      if (ownSteps) gone.push(ownSteps === 1 ? 'the edit you made since' : 'the ' + ownSteps + ' edits you made since');
      return {
        title: 'Undo this change?',
        text: 'The page goes back to how it was before this change' + (gone.length ? ', so ' + gone.join(' and ') + ' will be undone too' : '') +
          '. Undo in the top bar brings it all back.'
      };
    }
    /* said where a change can no longer be undone from the chat (another browser, or too long ago) */
    var UNDO_GONE = 'This change can’t be undone here: it was made in another browser, or too long ago. Ask ETB2B AI to change it back, or change it yourself on the page.';

    return { busyLine: busyLine, openPlan: openPlan, olderCopyWords: olderCopyWords, conflictWords: conflictWords, leaveAsk: leaveAsk,
      unsavedWork: unsavedWork, cardAsksSave: cardAsksSave,
      turnStatus: turnStatus, planLead: planLead, undoQuestion: undoQuestion, UNDO_GONE: UNDO_GONE };
  })();
  /* workSafety:end */

  /* editorPolish:begin — small things the editor works out and says (UX batch B21). Plain functions of their
     arguments that use nothing of the editor or the page: functions/lib/editor-polish.test.js runs this block as it is.
       stepWhat(older, newer)     what one undo step changed, in a few words ("“Agenda” deleted"), read from the two
                                  snapshots on either side of it, for the toast after Undo and Redo (UX-084)
       topbarMeta(ev, fmtRange)   the line under the event's name in the top bar: published or not, the event's dates
                                  as its site shows them (never a time nobody chose) and its place (UX-086)
       navRule(sel, total, order) the canvas menu's rule: the links in the order visitors get them, the others out of
                                  sight (order: the indexes of the links kept, from the site runtime's navPlan; UX-088) */
  var editorPolish = (function () {
    function squash(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
    function unescape(s) {
      return s.replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    }
    /* the opening tag of a node's HTML as the browser writes it (attribute values always in double quotes) */
    function openTag(html) {
      var m = /^<[^\s>\/]+(?:\s+[^\s=>"'\/]+(?:="[^"]*")?)*\s*\/?>/.exec(String(html || ''));
      return m ? m[0] : '';
    }
    function attr(tag, name) {
      var m = new RegExp('\\s' + name + '="([^"]*)"').exec(tag);
      return m ? unescape(m[1]) : null;
    }
    /* the sections of a snapshot (editor-canvas.js snapshot: the page's top-level nodes as HTML), with the key and
       name the editor gives each (data-rv-key, data-sec-name) and whether it is hidden */
    function sectionsOf(snap) {
      var out = [];
      ((snap && snap.nodes) || []).forEach(function (html, i) {
        var tag = openTag(html), type = tag ? attr(tag, 'data-rv-section') : null;
        if (type === null) return;
        var cls = attr(tag, 'class') || '';
        out.push({
          key: attr(tag, 'data-rv-key') || type + '@' + i,
          name: squash(attr(tag, 'data-sec-name')) || squash(type.replace(/[-_]+/g, ' ')) || 'a section',
          hidden: /(^|\s)is-hidden-sec(\s|$)/.test(cls),
          html: html
        });
      });
      return out;
    }
    function quoted(s) { return '“' + s.slice(0, 60) + '”'; }
    function keys(list) { return list.map(function (s) { return s.key; }); }
    function byKey(list, key) { return list.filter(function (s) { return s.key === key; })[0] || null; }
    function without(list, key) { return list.filter(function (k) { return k !== key; }).join('\n'); }

    /* older: the page before the step, newer: after it. Undo passes the step it takes back the other way round
       than Redo would, so both read the step itself: "Undone: “Agenda” deleted", "Redone: “Agenda” deleted". */
    /* base: the page list the design came with, as a snapshot holds one (editor-canvas.js snapshot: `pages`, a
       string, only while it differs from that) — a page added, renamed or removed by hand is named first */
    function pagesOf(snap, base) {
      var text = typeof snap.pages === 'string' ? snap.pages : (base || '');
      try { var list = text ? JSON.parse(text) : []; return Array.isArray(list) ? list : []; } catch (e) { return []; }
    }
    function pageStep(older, newer, base) {
      var a = pagesOf(older, base), b = pagesOf(newer, base);
      function has(list, slug) { return list.filter(function (p) { return p.slug === slug; })[0] || null; }
      var come = b.filter(function (p) { return !has(a, p.slug); }), gone = a.filter(function (p) { return !has(b, p.slug); });
      if (come.length === 1 && gone.length === 1) return 'the page ' + quoted(gone[0].title) + ' renamed ' + quoted(come[0].title);
      if (come.length === 1 && !gone.length) return 'the page ' + quoted(come[0].title) + ' added';
      if (gone.length === 1 && !come.length) return 'the page ' + quoted(gone[0].title) + ' removed';
      if (come.length || gone.length) return 'changes to the site’s pages';
      var named = b.filter(function (p) { return has(a, p.slug).title !== p.title; });
      if (named.length === 1) return 'the page ' + quoted(has(a, named[0].slug).title) + ' renamed ' + quoted(named[0].title);
      return named.length ? 'changes to the site’s pages' : '';
    }
    function stepWhat(older, newer, base) {
      if (!older || !newer) return 'the last change';
      var paged = pageStep(older, newer, base);
      if (paged) return paged;
      var a = sectionsOf(older), b = sectionsOf(newer), ak = keys(a), bk = keys(b);
      var added = b.filter(function (s) { return ak.indexOf(s.key) === -1; });
      var gone = a.filter(function (s) { return bk.indexOf(s.key) === -1; });
      if (added.length === 1 && !gone.length) return quoted(added[0].name) + ' added';
      if (gone.length === 1 && !added.length) return quoted(gone[0].name) + ' deleted';
      if (added.length || gone.length) return 'changes to ' + (added.length + gone.length) + ' sections';
      var shown = b.filter(function (s) { return byKey(a, s.key).hidden !== s.hidden; });
      if (shown.length === 1) return quoted(shown[0].name) + (shown[0].hidden ? ' hidden' : ' shown again');
      if (ak.join('\n') !== bk.join('\n')) {
        /* two neighbours that changed places (Move up / Move down): which of them was moved cannot be told, so both
           are named; otherwise the one section whose move explains the new order; several moved at once are "the order" */
        var at = [];
        ak.forEach(function (k, i) { if (bk[i] !== k) at.push(i); });
        if (at.length === 2 && at[1] === at[0] + 1 && ak[at[0]] === bk[at[1]] && ak[at[1]] === bk[at[0]]) {
          return quoted(byKey(a, ak[at[0]]).name) + ' and ' + quoted(byKey(a, ak[at[1]]).name) + ' swapped places';
        }
        var moved = bk.filter(function (k) { return without(ak, k) === without(bk, k); })[0];
        return moved ? quoted(byKey(b, moved).name) + ' moved' : 'the order of the sections';
      }
      var changed = b.filter(function (s) { return byKey(a, s.key).html !== s.html; });
      if (changed.length === 1) return 'the change to ' + quoted(changed[0].name);
      if (changed.length > 1) return 'changes to ' + changed.length + ' sections';
      if (older.design !== newer.design || older.html !== newer.html || older.body !== newer.body) return 'a change to the whole site’s look';
      return 'the last change';
    }

    /* As the site's own bar prints them (functions/lib/et-nav.js shortDate and placeOf): "5–7 Dec 2026 · Taj
       Wellington Mews, Chennai". fmtRange: RevampCore.fmtRange, which gives no time; a month, a quarter or "to be
       announced" has no start, only the words Create Event wrote for it (dateLabel). */
    function placeOf(ev) {
      var venue = squash(ev.venue), city = squash(ev.city);
      if (venue && city && venue.toLowerCase().indexOf(city.toLowerCase()) !== -1) city = '';
      return [venue, city].filter(Boolean).join(', ') || squash(ev.location);
    }
    function topbarMeta(ev, fmtRange) {
      if (!ev) return '';
      var when = (ev.start && typeof fmtRange === 'function' ? squash(fmtRange(ev.start, ev.end)) : '') || squash(ev.dateLabel);
      return [ev.published ? 'Published' : 'Not published', when, placeOf(ev)].filter(Boolean).join(' · ');
    }

    function navRule(sel, total, order) {
      var out = [], kept = {};
      (order || []).forEach(function (i, at) {
        if (i < 0 || kept[i]) return;
        kept[i] = 1;
        out.push(sel + ' > li:nth-child(' + (i + 1) + '){order:' + at + '}');
      });
      for (var i = 0; i < total; i++) if (!kept[i]) out.push(sel + ' > li:nth-child(' + (i + 1) + '){display:none!important}');
      return out.join('\n');
    }

    /* Where "Add element" may not put a new element: beside something whose box lays its children out as cells or
       as a row of items alike. A new child there is one more cell or one more item: a Button added with a row of
       pills selected filled a grid cell and pushed the picture beside it down (user test, 5 Dec 2026). The new
       element goes after that box instead (editor-template-ui.js blockPlace climbs while this says true).
         box: { display, direction, columns } as the browser computes them for the box (display, flex-direction,
              grid-template-columns), list: it is a list of items by its markup (ul, ol, a carousel's track),
              alike: the thing the element would follow has a brother built the same way (same tag and classes)
       A grid of two or more columns: always (every child is a cell). A row (a flex box set in a row) or a list by
       its markup: when the items are alike. A column, a plain box, a grid of one column: never, the new element
       simply stacks there as before. Two different buttons side by side are not items alike: a third joins them. */
    function gridColumns(columns) {
      var c = squash(columns).toLowerCase();
      if (!c || c === 'none') return 0;
      if (/repeat\(/.test(c)) return 2;                 // not laid out yet (a hidden box): as written, more than one
      return c.replace(/\[[^\]]*\]/g, ' ').replace(/\([^()]*\)/g, '').split(/\s+/).filter(function (t) { return !!t; }).length;
    }
    function rowOfItems(box) {
      box = box || {};
      var display = squash(box.display).toLowerCase();
      if (/grid/.test(display) && gridColumns(box.columns) >= 2) return true;
      if (box.list && box.alike) return true;
      return /flex/.test(display) && /^row/.test(squash(box.direction).toLowerCase() || 'row') && !!box.alike;
    }

    return { stepWhat: stepWhat, topbarMeta: topbarMeta, navRule: navRule, rowOfItems: rowOfItems, gridColumns: gridColumns };
  })();
  /* editorPolish:end */

  /* editorWords:begin — what the editor says about the logo's check (UX-082) and about copy that came with a section
     or block the owner added (UX-081), and when such copy still counts as a placeholder. Plain functions of their
     arguments that use nothing of the editor or the page: functions/lib/editor-tools.test.js runs this block as it is.
       logoHeadline(note)  the notice's one line, read from the note the generator wrote on the logo
       plainLogoNote(note) the note itself, for "Details", without the words only the team uses ("logo unit", "lock-up")
       placeholderLeft(kind, original, text, hasPicture)  true while a marked element still shows what it came with
       placeholderAsk(texts, pictures, sample, publishLabel)  the question before publishing while some are left */
  var editorWords = (function () {
    function squash(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

    /* Read from the note's first sentence that says something: a note is several of them, joined (the owner's upload
       first, then the previous edition's logo). The earliest one a rule finds decides the line. */
    var LOGO_LINES = [
      [/The year in (the logo unit|your logo) was changed from (\S+) to (\S+?)(?=[\s;,.]|$)/, function (m) {
        return m[1] === 'your logo' ? 'Check your logo: its year was changed from ' + m[2] + ' to ' + m[3] + '.'
          : 'Check the logo: the year in the previous edition’s logo was changed from ' + m[2] + ' to ' + m[3] + '.';
      }],
      [/Your uploaded logo could not be (used|checked)/, function (m) { return 'Your uploaded logo could not be ' + m[1] + ', so the banner does not show it.'; }],
      [/The previous edition's logo shows (\S+) and could not be updated/, function (m) { return 'Check the logo: the previous edition’s logo shows ' + m[1] + ', so the event’s name is shown instead.'; }],
      [/The previous edition's logo could not be used/, function () { return 'Check the logo: the previous edition’s logo could not be used, so the event’s name is shown instead.'; }],
      [/Your logo shows (\S+), not (\S+?),/, function (m) { return 'Check your logo: it shows ' + m[1] + ', not ' + m[2] + '.'; }],
      [/could not be cropped out cleanly/, function () { return 'Check the logo: it still carries a mark that is not this edition’s own.'; }],
      [/was cropped out of/, function () { return 'Check the logo: part of it was cropped out.'; }],
      [/could not be (read|checked)|too large a file/, function () { return 'Check the logo: it could not be checked for you.'; }],
      [/taller than it is wide/, function () { return 'Check the logo: the previous edition’s logo is used whole.'; }],
      [/for a dark background/, function () { return 'Check the logo: it has no copy for a dark background.'; }],
      [/^Your logo was checked/, function () { return 'Check your logo: it is used exactly as you uploaded it.'; }]
    ];
    function logoHeadline(note) {
      var n = squash(note), best = null;
      if (!n) return '';
      LOGO_LINES.forEach(function (rule) {
        var m = rule[0].exec(n);
        if (m && (!best || m.index < best.m.index)) best = { m: m, say: rule[1] };
      });
      return best ? best.say(best.m) : 'Check the logo at the top of the site.';
    }
    function plainLogoNote(note) {
      return squash(note)
        .replace(/\b(t|T)he logo unit\b/g, '$1he logo').replace(/\blogo unit\b/gi, 'logo')
        .replace(/\block-ups\b/g, 'logos').replace(/\block-up\b/g, 'logo')
        .replace(/\bthe hero\b/g, 'the banner');
    }

    /* A placeholder is marked with what it said when it came (data-rv-placeholder) — with a section or block the owner
       added, or with the design itself (a real template's samples, markTemplateSamples); it stops being one once its
       words are different by any road (typed, ETB2B AI, a paste), or, for a picture box, once it shows a picture.
       Emptied, it is not a placeholder either: nothing of it would go live. */
    function placeholderLeft(kind, original, text, hasPicture) {
      if (kind === 'image') return !hasPicture;
      var now = squash(text);
      return now !== '' && now === squash(original);
    }
    /* photos: another event's pictures the design came with (the banner's own, NEW-4) */
    function placeholderAsk(texts, pictures, sample, publishLabel, photos) {
      texts = texts || 0; pictures = pictures || 0; photos = photos || 0;
      var parts = [];
      if (texts) parts.push(texts === 1 ? '1 placeholder text' : texts + ' placeholder texts');
      if (pictures) parts.push(pictures === 1 ? '1 empty picture' : pictures + ' empty pictures');
      if (photos) parts.push(photos === 1 ? '1 sample picture' : photos + ' sample pictures');
      if (parts.length > 2) parts = [parts.slice(0, -1).join(', '), parts[parts.length - 1]];
      var one = texts + pictures + photos === 1;
      sample = squash(sample);
      if (sample.length > 60) sample = sample.slice(0, 57).replace(/\s+\S*$/, '') + '…';
      return {
        title: parts.join(' and ') + (one ? ' is' : ' are') + ' still on the page',
        text: (one ? 'It came' : 'They came') + ' with the design, or with a section or block you added' + (sample ? ', such as “' + sample + '”' : '') +
          ', and would go live as ' + (one ? 'it is' : 'they are') + '. ' +
          (texts || pictures ? 'Write this event’s own words in, or delete what the site does not need. ' : '') +
          (photos ? (photos === 1 ? 'The sample picture is' : 'The sample pictures are') + ' from another event: replace ' + (photos === 1 ? 'it' : 'them') + ' with this event’s own. ' : '') +
          (one ? 'It has' : 'They have') + ' a dashed amber outline on the page.',
        show: one ? 'Show it' : 'Show them',
        anyway: squash(publishLabel || 'Publish') + ' anyway'
      };
    }
    return { logoHeadline: logoHeadline, plainLogoNote: plainLogoNote, placeholderLeft: placeholderLeft, placeholderAsk: placeholderAsk };
  })();
  /* editorWords:end */

  /* ---------- save to staging / publish changes ----------
     The editor keeps every change in this browser as it is made. Nothing reaches the server until Save: that
     stores the site as a new version, puts it on the staging address and records what changed, by whom.
     Publish changes sends everything saved since what is live for approval; approving it is what makes it
     live (see "SAVE -> STAGING -> APPROVAL -> LIVE" in functions/lib/api.js). */
  var siteInfo = null;          // { savedVersion, publishedVersion, published, pending, required, me } from the server
  var savedMark = null;         // { version, hash } — what this browser last saved or opened from the server
  var saving = false, stateTimer = null;
  var publishBusy = false;      // Publish is saving and asking where the site stands: its button says so
  var savingNow = null;         // the save on its way, while there is one (leaving waits for it)
  /* The saved version this editor's page is made on (workSafety.openPlan, then each save): the server refuses a
     save made on another one, and the person is asked. */
  var baseVersion = 0;
  /* whether this browser's copy holds changes of the person's own that are not saved (an edit, an ETB2B AI change),
     rather than only what the editor updated by itself as it opened: kept with the copy, read when it next opens */
  var localEdited = false;

  function markKey() { return 'rv-site-saved:' + eventId; }
  function readMark() { try { return JSON.parse(localStorage.getItem(markKey()) || 'null'); } catch (e) { return null; } }
  function writeMark(mark) { savedMark = mark; try { localStorage.setItem(markKey(), JSON.stringify(mark)); } catch (e) { /* kept in memory */ } }
  function snapHash(snap) {
    var text = JSON.stringify(snap || null), h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return text.length + ':' + h;
  }
  function isDirty() {
    if (!savedMark || !siteInfo || !siteInfo.savedVersion) return true;
    return savedMark.hash !== snapHash(undoStack[undoPtr]);
  }
  /* what leaving asks about: isDirty() is true for a site never saved, which Save needs, but only the person's own
     work there is worth a question (workSafety.unsavedWork) */
  function hasUnsavedWork() {
    /* what the editor updated by itself as it opened is nothing of the person's: it makes the same updates next time —
       except a section it added, which the console sent the person here to keep with Save (NEW-1) */
    var added = addedUnsaved();
    return workSafety.unsavedWork({ dirty: isDirty() && (!autoOnly() || added), savedVersion: siteInfo ? siteInfo.savedVersion : baseVersion, edited: localEdited || added });
  }

  function loadSiteInfo() {
    if (!eventId) return Promise.resolve();
    // set as the page opened (resolveInitialContent); read here only when that could not
    if (!savedMark) savedMark = readMark();
    /* the answer to the question asked as the editor opened (prefetchApproval) — unless something was saved meanwhile
       (siteInfo is set by a save): that answer may be older than the save, so it is asked again */
    var asked = approvalAsk && !siteInfo ? approvalAsk : RevampCore.fetchApproval(eventId);
    approvalAsk = null;
    return asked.then(takeApproval, function () { siteInfo = siteInfo || { savedVersion: 0, published: false, publishedVersion: 0, pending: null, required: true, me: '', last: null }; })
      .then(renderSiteState);
  }
  /* fetchApproval's answer -> siteInfo, and what became of the last request under the top bar */
  function takeApproval(a) {
    siteInfo = {
      savedVersion: a.savedVersion || 0, published: !!a.published, publishedVersion: a.publishedVersion || 0,
      pending: a.request && a.request.status === 'pending' ? a.request : null, required: a.required !== false,
      me: a.me || '',
      /* the newest request when it is not the one waiting: a rejection is told on the chip and under the top bar
         (UX-103) */
      last: !(a.request && a.request.status === 'pending') && Array.isArray(a.requests) && a.requests[0] ? a.requests[0] : null
    };
    paintDecision(a);
  }
  /* what became of the last request for approval, for whoever asked (publish-flow.js decisionNotice): a line under the
     top bar on the next visit, "Priya rejected version 5: “…”", until it is dismissed (UX-103) */
  function paintDecision(a) {
    if (window.RevampPublishFlow) RevampPublishFlow.paintDecision(document.getElementById('pf-decision'), a, { me: a && a.me, eventId: eventId });
  }
  /* siteInfo in fetchApproval's shape, for publish-flow.js's readings */
  function approvalShape() {
    var i = siteInfo || {};
    return { savedVersion: i.savedVersion, published: i.published, publishedVersion: i.publishedVersion, required: i.required !== false,
      request: i.pending ? { status: 'pending', id: i.pending.id, toVersion: i.pending.toVersion } : null };
  }
  function reviewHref(id) { return '/review.html?event=' + encodeURIComponent(eventId) + '&request=' + encodeURIComponent(id); }

  /* the words under the event's name: where this site stands, and the way to it */
  function renderSiteState() {
    var chip = document.getElementById('site-state'), save = document.getElementById('btn-save'), pub = document.getElementById('btn-publish');
    if (!chip || !save) return;
    chip.hidden = save.hidden = !eventId || !canvas;
    if (!eventId || !canvas || !siteInfo) return;
    var dirty = isDirty(), v = siteInfo.savedVersion, kind = 'plain', text, href = '', title = '';
    var pend = siteInfo.pending, last = siteInfo.last, saved = '/preview/' + eventId + '?staged=1';
    /* words a marketer uses: saved, not live yet, waiting for approval, live; the version number only where two have
       to be told apart (UX-112) */
    /* a section the editor added as it opened is waiting for Save, said as unsaved (NEW-1) */
    var added = dirty ? addedSectionsLeft() : [];
    if (!v) { kind = 'warn'; text = 'Not saved yet'; title = 'Save keeps the site on the server, where your team can see it. Nothing goes live until it is published.'; }
    else if (dirty && added.length) {
      kind = 'warn'; text = 'Unsaved changes'; href = saved;
      title = cap(addedPhrase(added)) + ' as the editor opened ' + (added.length > 1 ? 'are' : 'is') + ' only in this browser until you press Save (' + saveKeys() + '); the saved site still shows version ' + v + '.';
    }
    else if (dirty && autoOnly()) {
      kind = 'plain'; text = 'Updated automatically'; href = saved;
      title = 'Updated automatically when the editor opened: ' + autoPoint().names.join(', ') + '. Nothing of yours is waiting to be saved; Save keeps these updates apart from your own changes.';
    }
    else if (dirty) { kind = 'warn'; text = 'Unsaved changes'; title = 'Your changes are only in this browser until you press Save (' + saveKeys() + '). The editor does not save by itself; the saved site still shows version ' + v + '.'; href = saved; }
    /* live is said before a request: a request for a version that is already live is over, whatever it still says
       (UX-108: the chip read "waiting for approval" for the live version) */
    else if (siteInfo.published && siteInfo.publishedVersion === v) { kind = 'ok'; text = 'Live'; href = '/e/' + eventId; title = 'What you see is the live site (version ' + v + '). Open it.'; }
    else if (pend && pend.toVersion === v) { kind = 'wait'; text = 'Waiting for approval'; href = reviewHref(pend.id); title = 'Version ' + v + ' was sent for approval' + (pend.requestedBy ? ' by ' + pend.requestedBy : '') + '. Open the review page.'; }
    /* saved again after sending: the request still holds the older version, and the newer save is not in it (UX-111) */
    else if (pend && pend.toVersion < v) { kind = 'wait'; text = 'v' + v + ' saved · v' + pend.toVersion + ' waiting'; href = reviewHref(pend.id); title = 'Version ' + v + ' is not in the request yet: Send for approval adds it. Version ' + pend.toVersion + ' is waiting for approval.'; }
    else if (last && last.status === 'rejected' && last.toVersion === v) { kind = 'bad'; text = 'Changes rejected'; href = reviewHref(last.id); title = 'Rejected' + (last.decidedBy ? ' by ' + last.decidedBy : '') + (last.decisionNote ? ': “' + last.decisionNote + '”' : '') + '. Change what is asked, save and send it again.'; }
    else { text = 'Saved · not live yet'; href = saved; title = 'Version ' + v + ' is saved. Open the saved site; it goes live once it is published.'; }
    chip.className = 'site-state ' + kind;
    chip.textContent = text; chip.title = title;
    /* Work waiting to be saved says how to keep it, beside the words (NU-035): Create Event and the console save as you
       type, the editor only on Save, and the newcomer took "Unsaved changes" for something that would pass by itself.
       The hint is put away where the bar has no room for it (custom_editor.html, .ss-hint). Save shows a dot meanwhile. */
    /* nor while the first save of a site Create Event just made is due (NU-011: an AI-designed site said "press Save" for
       the moment before its first save started) */
    var due = kind === 'warn' && (dirty || !v) && !saving && !firstSavePending && !firstSaveDue;
    if (due) {
      var hint = document.createElement('span');
      hint.className = 'ss-hint';
      hint.textContent = '— press Save (' + saveKeys() + ')';
      chip.appendChild(hint);
    }
    save.classList.toggle('is-due', due && dirty);
    if (due && dirty && editedThisVisit) firstUnsavedNote();
    noteAddedSections();
    /* Preview's menu has the live site while there is one: what visitors see (owner decision 13) */
    var liveItem = document.getElementById('pv-live');
    if (liveItem) {
      liveItem.hidden = !siteInfo.published;
      if (siteInfo.published) liveItem.setAttribute('href', window.RevampCore && RevampCore.publicUrl ? RevampCore.publicUrl(currentEvent || eventId) : '/e/' + eventId);
    }
    if (href) { chip.href = href; chip.target = '_blank'; chip.rel = 'noopener'; } else { chip.removeAttribute('href'); }
    /* while ETB2B AI is busy a save would keep half of its change: Save waits, and says why */
    var busy = workSafety.busyLine(aiState);
    if (!save.hasAttribute('data-title')) save.setAttribute('data-title', save.title || '');
    save.disabled = saving || !dirty || !!busy;
    save.title = busy || save.getAttribute('data-title');
    save.textContent = saving ? 'Saving…' : 'Save';
    /* Publish says what it would do before it is pressed, in the console's words (publish-flow.js, UX-105) */
    if (pub && window.RevampPublishFlow) {
      if (publishBusy) { pub.textContent = 'Checking…'; pub.setAttribute('aria-busy', 'true'); pub.removeAttribute('aria-label'); }
      else { pub.removeAttribute('aria-busy'); RevampPublishFlow.paintButton(pub, RevampPublishFlow.buttonState(approvalShape(), { dirty: dirty })); }
    }
    syncCardSaves(dirty);
  }
  /* Save's keys as this computer writes them: "⌘S" on a Mac, iPhone or iPad, "Ctrl+S" elsewhere */
  function saveKeys() {
    var p = '';
    try { p = String((navigator && (navigator.platform || navigator.userAgent)) || ''); } catch (e) { p = ''; }
    return /Mac|iPhone|iPad|iPod/i.test(p) ? '⌘S' : 'Ctrl+S';
  }
  /* The first change a person makes in the editor, once per person in this browser (NU-035): said in a sentence that the
     editor keeps changes until Save, as Create Event and the console save by themselves. */
  var unsavedNoted = false, editedThisVisit = false, bootDone = false;
  function firstUnsavedNote() {
    if (unsavedNoted) return;
    unsavedNoted = true;
    var key = 'revamp.editorSaveNote.' + personKey();
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    /* said short, and for the usual time of a message: the longer sentence stayed about 12 seconds and lay over the
       buttons of a dialog opened meanwhile (user test, 5 Dec 2026) */
    showToast('Press Save (' + saveKeys() + ') to keep your changes. Nothing goes live until it is published.');
  }
  /* who is signed in, for what this browser remembers per person */
  function personKey() {
    var u = null;
    try { u = window.RevampAuth && RevampAuth.currentUser ? RevampAuth.currentUser() : null; } catch (e) { u = null; }
    return (u && (u.uid || u.email)) || 'anon';
  }
  /* The site lives in this browser's copy until Save; a change only moves the chip to "Unsaved changes". */
  function scheduleServerSave() {
    clearTimeout(stateTimer);
    stateTimer = setTimeout(renderSiteState, 250);
  }

  /* "3 Nov 2026, 12:24 pm": RevampCore's one way of writing a moment, as in the console (UX-010); '' with none */
  function when(iso) { return window.RevampCore && RevampCore.fmtDate && iso ? RevampCore.fmtDate(iso, { time: true }).replace(/^—$/, '') : ''; }

  function cancelled() { return Object.assign(new Error('cancelled'), { cancelled: true }); }
  /* One question in the editor's own dialog (host.openDialog). spec: { title, text, more, modal, actions: [{ key,
     label, kind, aside, autofocus }] } -> Promise<the key of the button pressed, or '' when it was closed> */
  function ask(spec) {
    return new Promise(function (resolve) {
      if (!host || !host.openDialog) { resolve(''); return; }
      var answer = '';
      host.openDialog({
        title: spec.title, modal: !!spec.modal,
        bodyHtml: '<p>' + escHtml(spec.text) + '</p>' + (spec.more ? '<p>' + escHtml(spec.more) + '</p>' : ''),
        actions: spec.actions.map(function (a) {
          return { label: a.label, kind: a.kind, aside: a.aside, autofocus: a.autofocus, onClick: function () { answer = a.key; } };
        }),
        onClose: function () { resolve(answer); }
      });
    });
  }

  /* the editor is from now on on this saved version, with what is on the canvas as that version: Save is
     clean, and the next save is made on it */
  function onSavedVersion(version) {
    baseVersion = version;
    localEdited = false;
    writeMark({ version: version, hash: snapHash(undoStack[undoPtr]) });
    persist(undoStack[undoPtr]);
  }

  /* "Open version N instead": the saved site replaces what is in this editor as a step of its own, so Undo in
     the top bar brings back what was there; the editor is on that version from then on */
  function openSavedVersion() {
    return RevampCore.fetchSite(eventId).then(function (site) {
      if (!site || !site.snapshot || !canvas || remounting) throw new Error('The saved version could not be opened here. Reload the editor to see it.');
      deselect();
      flush();
      canvas.restore(site.snapshot, restoreOpts());
      commitNow();
      onSavedVersion(site.version);
      siteInfo = siteInfo || { required: true };
      siteInfo.savedVersion = site.version;
      renderSiteState();
      showToast('Opened version ' + site.version + '. Undo brings back what you had.');
      // Content's records are drawn as they are today, as on opening
      drawRecords(false);
    }).catch(function (err) {
      showToast('Could not open the saved version — ' + whyNot(err), { kind: 'error' });
    });
  }

  /* ---------- More › Earlier versions (editor-versions.js; the owner, 5 Dec 2026) ----------
     The list of this site's saved versions, newest first. "Go back to this version" puts that version's page in the
     editor the way "Open version N" does (a step of its own, so Undo brings back what was there), but as UNSAVED work:
     the editor stays on the newest saved version, the chip says "Unsaved changes", and Save keeps it as a NEW version.
     Nothing is deleted; the history only grows. */
  var broughtBack = null;     // { version, ptr }: the earlier version in the editor, while it stands unsaved on that step
  function versionsState() {
    var dirty = isDirty();
    var back = broughtBack && dirty && broughtBack.ptr === undoPtr ? broughtBack.version : 0;
    return { here: back || (siteInfo && siteInfo.savedVersion) || baseVersion || 0, dirty: dirty && !back && hasUnsavedWork() };
  }
  function openVersions() {
    if (!eventId || !canvas || !window.RevampVersions) return null;
    flush();
    return RevampVersions.open({ eventId: eventId, core: RevampCore, host: host, state: versionsState, bringBack: bringBackVersion });
  }
  /* -> Promise<true when that version is now in the editor> */
  function bringBackVersion(version) {
    if (!canvas || !eventId) return Promise.resolve(false);
    var busy = workSafety.busyLine(aiState);
    if (busy) { showToast(busy + '.'); return Promise.resolve(false); }
    if (saving) {
      showToast('Finishing the save first…');
      var again = function () { return bringBackVersion(version); };
      return (savingNow || Promise.resolve()).then(again, again);
    }
    deselect();
    flush();
    /* unsaved changes: the question the editor asks before it is left, about going back (workSafety.leaveAsk). Not
       asked from one earlier version to another: an earlier version nobody has touched is kept already. */
    var untouched = !!broughtBack && broughtBack.ptr === undoPtr;
    var q = !untouched && hasUnsavedWork() ? workSafety.leaveAsk({ ai: aiState, saving: false, dirty: true, back: version,
      added: addedUnsaved() ? addedPhrase(addedSectionsLeft()) : '' }) : null;
    var ready = !q ? Promise.resolve(true) : ask({ title: q.title, text: q.text, actions: [
      { key: 'stay', label: 'Cancel', kind: 'ghost', aside: true },
      { key: 'discard', label: 'Go back without saving', kind: 'secondary' },
      { key: 'save', label: 'Save, then go back', kind: 'primary', autofocus: true }
    ] }).then(function (answer) {
      if (answer === 'discard') return true;
      // not saved (the reason has been shown, or the person cancelled): the editor stays as it is
      if (answer === 'save') return saveToStaging({ quiet: true }).then(function () { return true; }, function () { return false; });
      return false;
    });
    return ready.then(function (go) {
      if (!go) return false;
      return RevampCore.fetchSiteVersion(eventId, version).then(function (v) {
        if (!v || !v.snapshot || !canvas || remounting || aiWorking) throw new Error('That version could not be opened here. Reload the editor and try again.');
        if (v.templateId && templateId && v.templateId !== templateId) throw new Error('That version was made on another design.');
        deselect();
        flush();
        canvas.restore(v.snapshot, restoreOpts());
        /* a step of the person's own: unsaved until they press Save, which makes a new version of it */
        if (!commitNow()) { showToast('Version ' + version + ' is what the editor shows already.'); return true; }
        broughtBack = { version: version, ptr: undoPtr };
        renderSiteState();
        showToast(RevampVersions.backDoneLine(version) + ' Undo brings back what you had.');
        // Content's records are drawn as they are today, as on opening
        drawRecords(false);
        return true;
      }).catch(function (err) {
        showToast('Could not go back to version ' + version + ' — ' + whyNot(err), { kind: 'error' });
        return false;
      });
    });
  }

  /* ---------- pictures held inside the page (ED-056) ----------
     A picture that reached the page as data (data:image/…;base64 — a picture pasted into a text, a page made before
     every picture was uploaded) would be saved inside the site itself: its whole file as text in every version and on
     every published page. Before a Save each one is stored as a file of the event (RevampCore.storePicture, kind
     'media') and the page names its address instead; one upload per picture for the editor's session. A picture that
     cannot be stored stays as it is, the save goes on, and the person is told. The editor's own notes on the page
     ([data-rv-editor], never saved) are not looked at. */
  var INLINE_PICTURE = /data:image\/(?:png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+\/=]+/gi;
  var PICTURE_ATTRS = ['src', 'srcset', 'poster', 'href', 'xlink:href', 'style'];
  var storedPictures = {};      // data: address -> the address of the file it was stored as, for this session
  function pictureHolders(doc) {
    if (!doc || !doc.documentElement) return [];
    return [doc.documentElement].concat(Array.prototype.slice.call(doc.documentElement.querySelectorAll('*'))).filter(function (el) {
      return !(el.closest && el.closest('[data-rv-editor]'));
    });
  }
  // -> [{ data, name }] each picture held as data once, named after what it is (a logo keeps a logo's sharp copies)
  function inlinePictures(doc) {
    var out = [], seen = {};
    pictureHolders(doc).forEach(function (el) {
      PICTURE_ATTRS.forEach(function (a) {
        var v = el.getAttribute(a);
        if (!v || v.indexOf('data:image/') === -1) return;
        (v.match(INLINE_PICTURE) || []).forEach(function (data) {
          if (seen[data]) return;
          seen[data] = true;
          var said = [el.getAttribute('alt'), el.getAttribute('class'), el.getAttribute('data-rv-bind'), el.parentNode && el.parentNode.getAttribute && el.parentNode.getAttribute('class')].join(' ');
          out.push({ data: data, name: /logo/i.test(said) ? 'site logo' : 'site picture' });
        });
      });
    });
    return out;
  }
  // every picture of `stored` (data -> address) named by its address in the page -> how many attributes changed
  function swapInlinePictures(doc, stored) {
    var changed = 0;
    pictureHolders(doc).forEach(function (el) {
      PICTURE_ATTRS.forEach(function (a) {
        var v = el.getAttribute(a);
        if (!v || v.indexOf('data:image/') === -1) return;
        var next = v.replace(INLINE_PICTURE, function (data) { return stored[data] || data; });
        if (next !== v) { el.setAttribute(a, next); changed++; }
      });
    });
    return changed;
  }
  function storeInlinePictures() {
    var doc = canvas.doc, found = inlinePictures(doc), failed = 0;
    return Promise.all(found.map(function (p) {
      if (storedPictures[p.data]) return null;
      return RevampCore.storePicture(eventId, 'media', p.data, p.name).then(function (url) {
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) storedPictures[p.data] = url; else failed++;
      }, function (err) {
        failed++;
        if (window.console) console.warn('[RevampTemplateUI] A picture in the page could not be stored as a file:', err && err.status, err && err.message);
      });
    })).then(function () {
      if (!canvas || canvas.doc !== doc) return;
      /* the page with the addresses is the newest step as it is (not a step of its own: Undo has nothing to show),
         and an older step that still holds the data is given the same addresses when it is saved again */
      if (!canvas.sameSnapshot(canvas.snapshot(undoStack[undoPtr]), undoStack[undoPtr])) commitNow();
      if (swapInlinePictures(doc, storedPictures)) undoStack[undoPtr] = canvas.snapshot(undoStack[undoPtr]);
      if (failed) showToast(failed === 1 ? 'A picture in the page could not be uploaded, so it is saved inside the page for now. Save again to try once more.'
        : failed + ' pictures in the page could not be uploaded, so they are saved inside the page for now. Save again to try once more.', { kind: 'error' });
    });
  }

  /* -> a promise of the save's answer; rejects when it was not saved (the reason has been shown) */
  function saveToStaging(opts) {
    opts = opts || {};
    if (!canvas || !eventId) return Promise.reject(new Error('no site'));
    if (saving) return Promise.reject(new Error('busy'));
    /* a save while ETB2B AI is busy would keep half of its change (QA: an empty new section went to staging) */
    var busy = workSafety.busyLine(aiState);
    if (busy) { showToast(busy + '.'); return Promise.reject(cancelled()); }
    deselect();
    flush();
    /* a picture held in the page as data is stored as a file first, and the page names its address (ED-056) */
    if (!opts.picturesStored && inlinePictures(canvas.doc).length) {
      saving = true; renderSiteState();
      savingNow = storeInlinePictures().then(function () {
        saving = false; savingNow = null;
        return saveToStaging(Object.assign({}, opts, { picturesStored: true }));
      }, function (err) {
        saving = false; savingNow = null; renderSiteState();
        throw err;
      });
      return savingNow;
    }
    /* The event's date typed in a line since the page opened ("Doors open Sat 30 Jan 2027") is marked to follow Basics
       now (rv-draw.js bindDates: the mark only, the words stay), as the page is when it opens: the snapshot kept says
       so too. Before (QA 19 Dec 2026) only the next opening marked it, so with the date changed in Basics in between
       the editor opened the line with the old date and the next Save kept it. */
    if (currentEvent && window.RevampDraw && typeof RevampDraw.bindDates === 'function' && !/^imported-/.test(String(templateId || ''))) {
      try { RevampDraw.bindDates(canvas.doc, currentEvent); } catch (err) { if (window.console) console.error(err); }
    }
    /* The page and the snapshot sent are one and the same: the page as it stands is recorded first if it differs
       from the newest step, so what is saved is never a page the editor would not reopen. */
    if (!canvas.sameSnapshot(canvas.snapshot(undoStack[undoPtr]), undoStack[undoPtr])) commitNow();
    var snap = undoStack[undoPtr], hash = snapHash(snap), html = canvas.serialize();
    var keptPtr = undoPtr;            // the step this save keeps: the ETB2B AI changes up to it are saved (syncCardSaves)
    var auto = openedSaved && savedMark ? autoPoint() : null;
    saving = true; renderSiteState();
    /* the editor's own updates first, as a version of their own (UX-076); when that cannot be done (a conflict, a
       failure) they go with the person's save, as before */
    function sendAuto() {
      if (!auto) return Promise.resolve(null);
      return RevampCore.saveSite(eventId, {
        templateId: templateId, baseVersion: baseVersion, snapshot: undoStack[auto.ptr], html: auto.html,
        automatic: true, note: 'Updated automatically: ' + auto.names.join(', ')
      }).then(function (out) {
        // the version they are (or the one already showing them): the person's own save is made on it
        writeMark({ version: out.version, hash: auto.hash });
        baseVersion = out.version;
        autoPoints = []; openedSaved = false;
        return out;
      }, function (err) {
        if (window.console) console.warn('[RevampTemplateUI] The automatic updates go with this save:', err);
        return null;
      });
    }
    var autoOut = null;
    function send(force) {
      return RevampCore.saveSite(eventId, { templateId: templateId, baseVersion: force ? 0 : baseVersion, snapshot: snap, html: html, force: force });
    }
    /* The server holds a version this editor was not opened on: someone (or this person, elsewhere) saved in the
       meantime. Only then is the person asked, and they can also open that version instead. */
    function conflict(err) {
      if (!err || err.status !== 409 || err.code !== 'site-conflict') throw err;
      var cur = err.current || {};
      /* nobody has saved this site: nothing can be overwritten */
      if (!cur.version) return send(true);
      var words = workSafety.conflictWords(cur, siteInfo && siteInfo.me, when(cur.updatedAt));
      return ask({ title: words.title, text: words.text, actions: [
        { key: '', label: 'Cancel', kind: 'ghost', aside: true },
        { key: 'open', label: words.open, kind: 'secondary' },
        { key: 'replace', label: words.replace, kind: 'primary', autofocus: true }
      ] }).then(function (answer) {
        if (answer === 'replace') return send(true);
        if (answer === 'open') { saving = false; openSavedVersion(); }
        throw cancelled();
      });
    }
    savingNow = sendAuto().then(function (a) {
      autoOut = a;
      /* nothing but the automatic updates to save */
      if (a && hash === auto.hash) return a;
      return send(false).then(null, conflict);
    }).then(function (out) {
      saving = false; savingNow = null;
      /* the red "Could not save" of an earlier try stays until dismissed: once a save has gone through it is no
         longer true, and it was read as "still not saved" beside the green line (user test, 5 Dec 2026) */
      if (saveFailToast) { saveFailToast.dismiss(); saveFailToast = null; }
      writeMark({ version: out.version, hash: hash });
      baseVersion = out.version;
      // what was saved is this browser's copy; an edit made while the save was on its way is still unsaved
      if (undoStack[undoPtr] === snap) localEdited = false;
      persist(undoStack[undoPtr]);
      keepThemeChoice(snap);          // the theme of the page just saved is the one the site is kept in
      siteInfo = siteInfo || { required: true };
      siteInfo.savedVersion = out.version;
      savedPtr = keptPtr;
      renderSiteState();
      if (!opts.quiet) {
        var autoTold = autoOut && !autoOut.unchanged ? 'updated automatically (' + auto.names.join(', ') + ')' : '';
        var text = out === autoOut
          ? (autoOut.unchanged ? 'Nothing new to save: version ' + out.version + ' already has it.' : 'Saved (version ' + out.version + '): ' + autoTold + '.')
          : out.unchanged ? 'Nothing new to save: version ' + out.version + ' already has it.'
            : 'Saved (version ' + out.version + ')' + (out.summary ? ': ' + out.summary : '') + '.' + (autoTold ? ' Also ' + autoTold + ', as version ' + autoOut.version + '.' : '');
        var pend = siteInfo.pending;
        /* the request waiting for approval holds an older version: this save is not in it until it is added (UX-111) */
        if (pend && pend.toVersion < out.version) {
          showToast(text + ' The request waiting for approval still holds version ' + pend.toVersion + '.', {
            action: { label: 'Add this save', onClick: function () { publish(); } }
          });
        } else {
          showToast(text + (siteInfo.published || out.unchanged ? '' : ' Not live yet.'), {
            action: { label: 'Open the saved site', onClick: function () { window.open('/preview/' + eventId + '?staged=1', '_blank'); } }
          });
        }
      }
      return out;
    }, function (err) {
      saving = false; savingNow = null; renderSiteState();
      if (!(err && err.cancelled)) {
        if (saveFailToast) saveFailToast.dismiss();          // one line about it, the newest
        saveFailToast = showToast('Could not save — ' + whyNot(err), { kind: 'error' }) || null;
      }
      throw err;
    });
    return savingNow;
  }

  /* Publish: saves what is unsaved, then goes on through the one Publish the console uses too (publish-flow.js,
     RevampCore.openPublishFlow, UX-105): nothing new is said kindly, a request already waiting is shown with its link
     and who approves, a new one is asked for with a note, and where approval has been switched off (Review page ›
     Who approves) it asks once and publishes. The AI-written sections, the logo unit's notice and the sample words
     are asked about before (custom_editor.html). */
  /* o.recheck: custom_editor.html went round its questions (sample words, the AI check) because siteInfo said there
     was nothing to send. siteInfo was read as the editor opened, so the server may have moved on (the request was
     decided, Content saved a newer version): then the flow sends nothing, siteInfo takes the fresh reading, and
     o.recheck() starts the press again, questions first. */
  function publish(o) {
    o = o || {};
    if (!canvas || !eventId || saving || publishBusy) return;
    // Publish saves first: while ETB2B AI is busy that would send half of its change for approval
    var busy = workSafety.busyLine(aiState);
    if (busy) { showToast(busy + '.'); return; }
    deselect();
    flush();
    if (logoUnitGate()) return;
    publishBusy = true; renderSiteState();
    var ready = isDirty() ? saveToStaging({ quiet: true }) : Promise.resolve();
    ready.then(function () {
      publishBusy = false; renderSiteState();
      if (!RevampCore.openPublishFlow) throw new Error('The publish window could not load. Reload the editor and try again.');
      return RevampCore.openPublishFlow(eventId, {
        from: 'editor', name: currentEvent && currentEvent.name, opener: document.getElementById('btn-publish'),
        busy: function (on) { publishBusy = !!on; renderSiteState(); },
        toast: function (text, o) { showToast(text, o && o.kind === 'error' ? { kind: 'error' } : null); },
        onDone: function (out) {
          if (out.kind === 'published') {
            siteInfo.published = true; siteInfo.publishedVersion = out.result.publishedVersion; siteInfo.pending = null;
            if (currentEvent) { currentEvent.published = true; renderTopbar(); }
          } else if (out.kind === 'sent') {
            var r = out.request;
            siteInfo.pending = { id: r.id, toVersion: r.toVersion, requestedBy: (siteInfo.pending && siteInfo.pending.requestedBy) || siteInfo.me || '' };
          }
          siteInfo.last = null;
          renderSiteState();
          paintDecision(null);
        },
        /* the saved page still has the logo unit's notice open: the dialog goes, and the notice and the logo come up */
        onError: function (err) { if (err && err.code === 'logo-unit-unanswered') { logoNoteRefused(err); return true; } return false; },
        /* a "put it right" link of the check before Publish: the section, selected here (its key, else its id — the
           same rule as ?section=, focusAskedSection) */
        showSection: function (key) {
          if (!canvas) return false;
          var sec = canvas.sections().filter(function (el) { return el.getAttribute('data-rv-key') === key || el.getAttribute('data-rv-section') === key; })[0];
          if (!sec || !isLive(sec)) { showToast('That section is not on the page now.'); return false; }
          selectSection(sec);
          return true;
        },
        recheck: typeof o.recheck === 'function'
      });
    }).then(function (out) {
      if (out && out.kind === 'recheck') { takeApproval(out.approval); renderSiteState(); o.recheck(); }
    }).catch(function (err) {
      publishBusy = false; renderSiteState();
      if (err && (err.cancelled || err.message === 'busy')) return;
      if (err && err.code === 'logo-unit-unanswered') { logoNoteRefused(err); return; }
      showToast('Could not publish — ' + whyNot(err), { kind: 'error' });
    });
  }

  /* What Publish would do with what is saved, for custom_editor.html to ask the AI and sample-words questions only
     when there is something to send (UX-104): 'nothing-new' and 'waiting' go straight on, so nobody ticks a list
     to be told there was nothing to publish. Unsaved changes are always something to send. */
  function publishPlan() {
    if (!siteInfo || !window.RevampPublishFlow || isDirty()) return 'send';
    var k = RevampPublishFlow.planOf(approvalShape()).kind;
    return k === 'nothing-new' || k === 'waiting' ? k : 'send';
  }

  /* Every way out of the editor that this page starts itself (the event rail, Back to events) comes through
     here: what is still pending is recorded, and the person is asked before work only this browser has, a save on
     its way or a change ETB2B AI is still making is left behind (workSafety.leaveAsk). Closing or reloading the tab
     is asked by the browser itself (wireLeaving). */
  var leavingNow = false;       // the person chose to go: the browser does not ask again
  function leave(url) {
    flush();
    function go() { leavingNow = true; location.href = url; }
    var q = workSafety.leaveAsk({ ai: aiState, saving: saving, dirty: !!eventId && !!canvas && hasUnsavedWork(),
      added: canvas && addedUnsaved() ? addedPhrase(addedSectionsLeft()) : '' });
    if (!q) { go(); return; }
    if (q.kind === 'wait') {
      // the server is finishing the version: this browser records it before the page goes, then asks again if need be
      showToast('Finishing the save first…');
      var again = function () { leave(url); };
      (savingNow || Promise.resolve()).then(again, again);
      return;
    }
    if (q.kind === 'ai') {
      ask({ title: q.title, text: q.text, actions: [
        { key: 'stay', label: 'Stay', kind: 'secondary', autofocus: true },
        { key: 'go', label: 'Leave anyway', kind: 'danger' }
      ] }).then(function (answer) {
        if (answer !== 'go') return;
        // the conversation and the History say the change was not finished, before the page goes
        stopAiTurn(false).then(go, go);
      });
      return;
    }
    ask({ title: q.title, text: q.text, actions: [
      { key: 'stay', label: 'Stay', kind: 'ghost', aside: true },
      { key: 'discard', label: 'Leave without saving', kind: 'secondary' },
      { key: 'save', label: 'Save and leave', kind: 'primary', autofocus: true }
    ] }).then(function (answer) {
      if (answer === 'discard') go();
      // not saved (the reason has been shown, or the person cancelled): the editor stays
      else if (answer === 'save') saveToStaging({ quiet: true }).then(go, function () {});
    });
  }

  /* The editor is left while ETB2B AI is applying a change. The change was never recorded as a step, so it is not
     in this browser's copy: the turn is reported as not finished, which the conversation and the History then say
     (instead of "still being applied"). keepalive: the tab is closing, so the request must outlive the page. */
  var STOPPED_LINE = 'The editor was closed before this change was finished, so it was not kept.';
  function stopAiTurn(keepalive) {
    var t = currentAiTurn;
    if (!aiWorking || !t || t.status !== 'applying') return Promise.resolve();
    t.status = 'failed';
    t.stopped = true;
    // a slow answer does not keep the person on the page
    return Promise.race([reportTurn(t.turnId, 'failed', [], [STOPPED_LINE], keepalive), pause(1500)]);
  }

  /* An ETB2B AI change made in this session stays only in this browser until Save: its card says so, with a Save
     beside Undo, until a save keeps it (renderSiteState keeps them in step; workSafety.cardAsksSave decides). */
  var cardSaves = [];
  var savedPtr = -1;                // the undo step the newest save in this session kept (-1: none yet)
  function drawCardSave(t) {
    if (!eventId || !t.card || !t.card.foot) return;
    var foot = t.card.foot;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-primary btn-sm chat-save'; b.textContent = 'Save';
    b.title = 'Save the site, so the change is kept on the server';
    b.addEventListener('click', function () { saveToStaging().then(null, function () {}); });
    var note = document.createElement('span'); note.className = 'ai-task-local'; note.textContent = 'In this browser only until you Save.';
    foot.insertBefore(b, t.button ? t.button.nextSibling : foot.firstChild);
    foot.appendChild(note);
    cardSaves.push({ t: t, button: b, note: note });
    syncCardSaves(isDirty());
  }
  function syncCardSaves(dirty) {
    cardSaves.forEach(function (c) {
      var show = workSafety.cardAsksSave({ status: c.t.status, pageChanged: c.t.pageChanged, ptr: c.t.ptr, savedPtr: savedPtr }, !!dirty);
      c.button.hidden = c.note.hidden = !show;
      c.button.disabled = saving || !!workSafety.busyLine(aiState);
    });
  }

  /* The side panels change the page through these. While ETB2B AI is applying a change they wait (and say so),
     like the canvas: a step recorded in between would hold half of its change. Selecting waits too (Layers → a
     section's name, Forms → Show on page): it brings up the pills whose tools change the page (QA, UX-090). */
  function whenPageFree(fn) {
    return function () {
      if (aiWorking) { busyToast(); return false; }
      return fn.apply(null, arguments);
    };
  }

  window.RevampTemplateUI = {
    openDevZone: whenPageFree(openDevZone),
    openVersions: whenPageFree(openVersions),     // More › Earlier versions (editor-versions.js)
    languagesOn: function () { return languagesOn; },   // More › Languages… (editor-languages.js): the server's switch
    open: open, leave: leave, handoffFor: handoffFor,
    setDevice: setDevice, openPreview: openPreview, publish: publish, save: saveToStaging, siteState: function () { return { info: siteInfo, dirty: isDirty(), saving: saving, firstSave: firstSaveDue || firstSavePending }; }, undo: undo, redo: redo, flush: flush,
    /* why Save, Publish changes, Undo and Redo wait while ETB2B AI is busy ('' when they need not): the Ctrl/Cmd+S
       shortcuts say it rather than doing nothing */
    busyLine: function () { return workSafety.busyLine(aiState); },
    /* true (and the logo unit's notice brought up) when publishing has to wait for it */
    logoUnitGate: logoUnitGate,
    /* true when copy that came with an added section or block is still on the page: the person is asked, and
       go() runs on "… anyway" (UX-081) */
    placeholderGate: placeholderGate,
    /* the design's samples still on the site, { words, pictures, total }, and the next one shown and selected (the
       legend above the page and the steps in Help, editor-start.js, NU-008 / NU-009) */
    samplesLeft: function () { return canvas && !remounting ? samplesLeft() : { words: 0, pictures: 0, photos: 0, banner: 0, total: 0 }; },
    showNextSample: whenPageFree(showNextSample),
    /* what made the site: 'gen' (ETB2B AI, from a brief), 'imported' (Lovable), 'template' (a gallery design), '' none */
    siteKind: function () { return !templateId ? '' : /^gen-/.test(templateId) ? 'gen' : /^imported-/.test(templateId) ? 'imported' : 'template'; },
    /* "… changed across the whole site — Undo" for a change made from the Theme panel or the "Aa" pop-over: the
       change is recorded first, so Undo takes back that change and nothing older (UX-075) */
    offerUndo: function (msg) { flush(); if (!aiWorking) offerUndo(msg); },
    /* a picture from the computer or by its web address, checked to load first: apply(url), then said is shown
       (the Theme panel's background picture) */
    pickPicture: function (title, current, apply, said) { openPictureDialog(title, current, apply, said); },
    addRepeatItem: whenPageFree(addRepeatItem), removeRepeatItem: whenPageFree(removeRepeatItem),
    getDesign: getDesign, setDesign: whenPageFree(setDesign), designOptions: designOptions, checkImageUrl: checkImageUrl, themesInfo: themesInfo, applyTheme: whenPageFree(applyTheme),
    /* the Design panel's choices by picture (editor-design-presets.js): what this page can take, and one applied */
    designPresets: designPresets, applyPalette: whenPageFree(applyPalette), applyFontPair: whenPageFree(applyFontPair), applyShape: whenPageFree(applyShape),
    sectionEdgesInfo: sectionEdgesInfo, applySectionEdges: whenPageFree(applySectionEdges),
    selectedStyle: selectedStyle, styleSelected: whenPageFree(styleSelected),
    /* Content's records drawn into the page again after one was added, changed or deleted in the editor's own side
       panel (editor-content.js): see redrawRecords */
    redrawRecords: redrawRecords,
    listSections: listSections, sectionInView: sectionInView, recordsOnPage: recordsOnPage, librarySections: librarySections, recordSections: recordSections, selectSection: whenPageFree(selectSection), moveSection: whenPageFree(moveSection),
    pages: function () { return sitePages().map(function (p) { return { slug: p.slug, title: p.title }; }); },
    currentPage: function () { return currentPage; }, showPage: function (slug) { return showPage(slug); },
    canEditPages: canEditPages, addPage: addPage, renamePage: renamePage, removePage: removePage,
    /* the tools row's "Pages" menu (custom_editor.html): the page switch's own three lines, by name — 'add',
       'rename' (the page shown), 'remove' (the page shown): the same dialog, the same one undo step */
    askPage: function (what) { var act = PAGE_ACTS['__' + what]; if (act) act(); },
    setHidden: whenPageFree(setHidden), duplicateSection: whenPageFree(duplicateSection), deleteSection: whenPageFree(deleteSection), renameSection: whenPageFree(renameSection),
    insertSection: whenPageFree(insertSection), addBlock: whenPageFree(addBlock),
    galleryFamily: galleryFamily, galleryFits: galleryFits, galleryTabOf: galleryTabOf, galleryList: galleryList, galleryItem: galleryItem,
    galleryPreviewDoc: galleryPreviewDoc, galleryDelete: galleryDelete, addFromGallery: addFromGallery,
    /* Add section's pictures (custom_editor.html): a small page of a section before it is added; the kind of list a design's name stands for */
    sectionPreviewDoc: sectionPreviewDoc, recordKindOf: recordKindOf,
    /* forms (editor-forms.js): formsChanged() after the event's forms changed — previews drawn again and the
       live view told (onFormsChange(fn)); unlinkForm(id) before a form is deleted; placeFormSection(id, afterEl);
       revealElement(el) selects and shows a button or embed */
    formsChanged: formsChanged,
    heroVideoChanged: heroVideoChanged,
    onFormsChange: function (fn) { if (typeof fn === 'function') formsListeners.push(fn); },
    /* a form deleted while ETB2B AI is applying a change: the page lets go of it once the change is on the page, as
       a step of its own, and the delete waits for that (forms-builder.js waits for beforeDelete's promise) */
    unlinkForm: function (formId) {
      // said, so the Forms panel does not look stuck while it waits
      if (aiWorking) showToast('The form is deleted once ETB2B AI has finished changing the page.');
      return new Promise(function (done, fail) { whenAiIdle(function () { try { done(unlinkForm(formId)); } catch (err) { fail(err); } }); });
    },
    placeFormSection: whenPageFree(placeFormSection), revealElement: whenPageFree(revealElement),
    hasAiProvenance: hasAiProvenance, aiProvenanceSections: aiProvenanceSections, setAiMarkers: setAiMarkers,
    /* "Check what the AI wrote" (UX-104): markAiChecked(ids) once they are ticked, showAiSection(id) for "Show", and
       publishPlan() so the question is asked only when there is something to send */
    markAiChecked: whenPageFree(markAiChecked), showAiSection: whenPageFree(showAiSection), publishPlan: publishPlan,
    /* for editor-ai-mode.js (ETB2B AI beside the page; the phone's live view): the mounted canvas (null while there is none),
       onChange(fn) after every change to the page, and leaveEditing() — stops typing in place and lets go of the
       selected element, keeping the selected section (the chat's reference) */
    canvas: function () { return canvas && !remounting ? canvas : null; },
    onChange: function (fn) { if (typeof fn === 'function') changeListeners.push(fn); },
    leaveEditing: function () {
      if (!canvas || remounting) return;
      if (editingEl) exitEdit(editingEl);
      clearElementSelection();
      flush();
    },
    /* ETB2B AI's half of the shared panel (see the top of this file; editor-chat-client.js is the other half) */
    chat: {
      attachView: function (v) { chatView = v && typeof v === 'object' ? v : null; },
      ready: function () { return chatReadyPromise; },
      send: chatSend,
      stop: chatStop,
      busy: function () { return !!(aiWorking || sending); },
      undoLast: chatUndoLast,
      /* the Undo of one turn's change that is still on the page (null for none): the change's own handler, the one
         the folded bar's Undo is (t.peekFn), so every Undo of it says "Undone" together */
      undoHandle: function (turnId) {
        var t = aiTurns.filter(function (x) { return x.turnId && x.turnId === turnId && !x.replayed; })[0];
        if (!t || (t.status !== 'applied' && t.status !== 'partly') || !(t.pageChanged || (t.formIds || []).length)) return null;
        return t.peekFn || null;
      },
      focus: function () { return canvas && !remounting ? chatFocus() : null; },
      onFocusChange: function (fn) { if (typeof fn === 'function') focusListeners.push(fn); },
      clearFocus: clearFocus,
      upload: uploadPicture,
      attach: attachFiles,
      offerPicture: function (url, quiet) { return offerPicture(url, quiet); },
      replayTurn: replayTurn,
      loadHistory: loadChatHistory,
      onAiChange: function (fn) { if (typeof fn === 'function') aiChangeListeners.push(fn); },
      eventName: function () { return (currentEvent && currentEvent.name) || ''; }
    }
  };
})();
