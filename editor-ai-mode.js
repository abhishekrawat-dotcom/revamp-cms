/* ETB2B AI beside the page (custom_editor.html).

   ONE editor (the owner, 12 Dec 2026: "not easy for a no-code user… no options to add section, design"). The site
   editor used to have two modes, switched at the top: "Edit with AI" put the whole tools row away and showed a live
   view of the site with only ETB2B AI beside it, and the choice was remembered, so people landed in an editor with
   no tools. Now there is one editor on every width: the canvas (editor-canvas.js) with its tools, always, and ETB2B
   AI as a panel that opens with the page ("Ask ETB2B AI", the one panel of every console page: etb2b-assistant.js;
   editor-chat-client.js is the editor's part of it). The section selected on the page is the one ETB2B AI is asked
   about (its "Selected" chip), its changes land on the page with their Undo. Nothing is remembered: there is
   nothing to choose.
     - ?mode=ai in the address (an old link, the preview's "Edit with AI" button) opens the editor with ETB2B AI's
       panel open, at ?section=<data-rv-key> with that section selected. Both are read once.
     - setMode('ai') and openAt(key) do the same: the panel opened, the section selected.

   A phone (a window of 720 px or less) has the same one editor (the owner, 19 Dec 2026): the canvas with
   tap-to-select, the tools row as a bar along the bottom, its panels as sheets, the selected element's tools docked
   above the bar, and ETB2B AI opened from its round button as a sheet over the page (custom_editor.html, the 720 px
   rules).

   The live view (a throw-away copy of the page in a frame of its own, the old "Edit with AI" and later the phone's
   only view) was taken out on 19 Dec 2026: nothing in the product opened it any more. What it gave the other
   scripts is still answered here, so they need no change: mode() is always "manual", show() and whenShown() settle
   with false (there is no other view to show a change on: the canvas shows it), sectionRect() is null.

   window.RevampEditorMode
     ready()           custom_editor.html calls it once the site is on the canvas
     mode()            "manual", always: the canvas
     setMode(m, opts)  "ai": ETB2B AI's panel opens with the canvas and opts.section is selected. "manual": nothing
                       to do
     onModeChange(fn)  kept for its callers; the mode never changes, so fn is never called
     openAt(key)       ETB2B AI at that section (as setMode('ai')); false when the site is not open yet
     show(key) -> Promise<false>, whenShown(key) -> Promise<false>, sectionRect(key) -> null   (see above)
     setChatOpen(open) ETB2B AI's panel opened or closed (editor-chat-client.js): body.ai-chat-open
     eventId()         the event this editor has open */
(function () {
  'use strict';

  var UI = null;
  var isReady = false;

  var qs = new URLSearchParams(location.search);
  var EVENT_ID = qs.get('slug') || qs.get('event') || '';

  /* ETB2B AI not given to this person (Settings › Access): the canvas only, and no panel */
  function aiAllowed() { return !(window.RevampAuth && RevampAuth.sectionOk && !RevampAuth.sectionOk('ai')); }
  /* What the editor opens with: the canvas with its tools, on every width, whatever the address asks (?mode=ai opens
     ETB2B AI's panel: ready). Nothing is remembered: an editor without tools is never come back to. */
  function startMode(asked, isNarrow) { return 'manual'; }

  /* ETB2B AI's panel opened or closed */
  function setChatOpen(open) { document.body.classList.toggle('ai-chat-open', !!open); }

  function assistant() { var A = window.RevampAssistant; return A && typeof A.open === 'function' && typeof A.isOpen === 'function' ? A : null; }

  /* ETB2B AI with the page: the canvas and its tools stay as they are, the section asked for is selected — the
     chat's reference, brought into view (the same as a click on it) — and the panel opens with its message box
     ready. This is what "Edit with AI" is now: no other view, nothing put away. */
  function beside(section) {
    var c = UI && UI.canvas();
    if (!c || !aiAllowed()) return;
    var sec = section ? c.sectionByKey(section) : null;
    if (sec) UI.selectSection(sec);
    var A = assistant();
    if (A && !A.isOpen()) A.open();
    else if (A && typeof A.focusInput === 'function') A.focusInput();
  }

  function setMode(next, opts) {
    opts = opts || {};
    if (next !== 'ai') return;        // "manual" is what there always is
    if (!aiAllowed()) return;
    if (!isReady || !UI || !UI.canvas()) return;
    beside(opts.section || '');
  }

  /* ---------- a phone: what is open, said to the page's styles ----------
     custom_editor.html lays the one editor out for a phone (its 720 px rules): the selected element's tools and the
     section's are docked above the bottom bar, and panels, menus and pop-ups are sheets. The page keeps clear of the
     docked rows, and ETB2B AI's round button gives way to a sheet, by these classes on <body> (a class, not :has(),
     which some browsers lack): ph-has-sel, ph-has-sec, ph-sheet-open. They are kept on every width and used on a
     phone only. */
  var SHEETS = '.side-panel, .tpl-pop, .tpl-tb-menu, #gt-style-pop, #rail-more-menu, #rail-pages-menu, #lyr-ctx-menu';
  function shown(sel) {
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) if (!list[i].hidden) return true;
    return false;
  }
  var marksFrame = 0;
  function phoneMarks() {
    if (marksFrame) return;
    marksFrame = requestAnimationFrame(function () {
      marksFrame = 0;
      var b = document.body;
      b.classList.toggle('ph-has-sel', shown('.tpl-sel-toolbar'));
      b.classList.toggle('ph-has-sec', shown('.tpl-sec-toolbar'));
      b.classList.toggle('ph-sheet-open', shown(SHEETS));
    });
  }
  function watchPhoneMarks() {
    if (!window.MutationObserver) return;
    new MutationObserver(phoneMarks).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    phoneMarks();
  }

  function ready() {
    if (isReady) return;
    UI = window.RevampTemplateUI;
    if (!UI || !UI.canvas || !UI.canvas()) return;
    isReady = true;
    watchPhoneMarks();
    // whether ETB2B AI's panel is open is told by editor-chat-client.js (setChatOpen); until then, as it is now
    var A = assistant();
    setChatOpen(!!A && A.isOpen());

    var asked = qs.get('mode'), section = qs.get('section') || '';
    if (asked || section) {
      // read once: a reload afterwards opens the editor as it always opens
      var url = new URL(location.href);
      url.searchParams.delete('mode'); url.searchParams.delete('section');
      try { history.replaceState(history.state, '', url.href); } catch (e) { /* the address stays as it is */ }
    }
    /* an old link or the preview's "Edit with AI" button (?mode=ai): the one editor, with ETB2B AI's panel open
       and the section it names selected */
    if (asked === 'ai' && aiAllowed()) beside(section);
    else if (section) {
      var c = UI.canvas(), sec = c.sectionByKey(section);
      if (sec) c.scrollToSection(sec);
    }
  }

  window.RevampEditorMode = {
    ready: ready,
    mode: function () { return 'manual'; },
    setMode: setMode,
    onModeChange: function (fn) { /* the mode never changes */ },
    show: function (key) { return Promise.resolve(false); },
    whenShown: function (key) { return Promise.resolve(false); },
    sectionRect: function (key) { return null; },
    setChatOpen: setChatOpen,
    eventId: function () { return EVENT_ID; },
    _test: { startMode: startMode },
    openAt: function (section) {
      if (!isReady) return false;
      /* called from the preview's tab, which closes straight after: the work is done on this page's own
         clock, not inside the other page's click */
      setTimeout(function () { setMode('ai', { section: String(section || '') }); }, 0);
      return true;
    }
  };
})();
