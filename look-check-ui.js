/* "Does the copy look like the original?" — how the check made after every Lovable import (functions/lib/
   api-look-check.js) is shown: one line when all is well, else the list of differences, each with its pair of small
   screens (the original | this copy). Used by Create Event (the summary before the event is created) and the event
   console's site check (edit-event-site-check.js). Plain ES5; text goes in through esc(), pictures are the check's
   own data: URLs (image/jpeg), nothing else.

     RevampLookCheck.html(state)   -> HTML string ('' when there is nothing to say)
        state: GET/POST /api/import-lovable/check's answer { status: 'none'|'running'|'done'|'failed', check }
     RevampLookCheck.listHtml(check) -> the differences with their pictures (no heading)
     RevampLookCheck.styles()      puts the few styles in the page once */
(function (global) {
  'use strict';

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /* only the check's own small JPEGs */
  function pic(src, label) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(src || ''))) return '';
    return '<figure class="lk-fig"><img src="' + src + '" alt="' + esc(label) + '"><figcaption>' + esc(label) + '</figcaption></figure>';
  }

  function listHtml(check) {
    var list = (check && check.differences) || [];
    return '<ul class="lk-list">' + list.map(function (d) {
      var shots = (d.shots || []).slice(0, 2).map(function (s) {
        return '<span class="lk-pair lk-' + (s.size === 'phone' ? 'phone' : 'computer') + '">' + pic(s.original, 'Original') + pic(s.copy, 'This copy') + '</span>';
      }).join('');
      return '<li><span class="lk-words">' + esc(d.words) + '</span>' + (shots ? '<span class="lk-shots">' + shots + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  function html(state) {
    state = state || {};
    if (state.status === 'running' || state.status === 'none' || state.status === 'starting') {
      return '<p class="lk-line lk-wait"><span class="lk-spin" aria-hidden="true"></span>Comparing your imported page with the original Lovable site, on a computer and a phone…</p>';
    }
    if (state.status !== 'done' || !state.check) return '';
    var c = state.check, n = (c.differences || []).length;
    if (!n) return '<p class="lk-line lk-ok"><span class="lk-tick" aria-hidden="true">✓</span>Looks the same as the original Lovable site, on a computer and a phone.</p>';
    return '<div class="lk-box" role="status"><p class="lk-title">' + (n === 1 ? '1 difference' : n + ' differences') + ' from the original Lovable site</p>' +
      listHtml(c) + '<p class="lk-note">Found by comparing the two pages screen by screen and pressing their buttons. The list stays in the event console’s site check.</p></div>';
  }

  function styles() {
    if (!global.document || document.getElementById('lk-styles')) return;
    var st = document.createElement('style');
    st.id = 'lk-styles';
    st.textContent =
      '.lk-line{display:flex;align-items:center;gap:8px;margin:8px 0;font-size:13.5px;line-height:1.45}' +
      '.lk-ok{color:var(--ok,#1d7a46)}.lk-tick{font-weight:700}' +
      '.lk-wait{color:var(--muted,#5b6270)}' +
      '.lk-spin{width:13px;height:13px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:lk-spin .8s linear infinite;flex:none}' +
      '@keyframes lk-spin{to{transform:rotate(360deg)}}' +
      '.lk-box{margin:8px 0;padding:10px 12px;border-radius:10px;background:var(--amber-bg,#fff7e6);border:1px solid var(--amber-line,#f1d29a)}' +
      '.lk-title{margin:0 0 6px;font-weight:600;font-size:13.5px}' +
      '.lk-list{margin:0;padding:0 0 0 18px;font-size:13px;line-height:1.45}.lk-list li{margin:0 0 10px}' +
      '.lk-words{display:block}.lk-shots{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}' +
      '.lk-pair{display:inline-flex;gap:4px}.lk-fig{margin:0}.lk-fig figcaption{font-size:11px;color:var(--muted,#5b6270);margin-top:2px}' +
      '.lk-fig img{display:block;border:1px solid var(--line,#d6dae2);border-radius:4px;background:#000}' +
      '.lk-computer .lk-fig img{width:168px;height:auto}.lk-phone .lk-fig img{width:72px;height:auto}' +
      '.lk-note{margin:4px 0 0;font-size:12px;color:var(--muted,#5b6270)}';
    (document.head || document.documentElement).appendChild(st);
  }

  global.RevampLookCheck = { html: html, listHtml: listHtml, styles: styles };
})(typeof window !== 'undefined' ? window : this);
