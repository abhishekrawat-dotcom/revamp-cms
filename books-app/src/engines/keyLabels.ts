/* =====================================================================================================================
   Keyboard shortcuts as the menus show them (QA, 30 Nov 2026: the menus said "Ctrl" on a Mac). Every shortcut is
   written once, the Windows way ("Shift+Ctrl+]", Ctrl meaning Cmd on a Mac), and shown by this one helper:
     - on a Mac: the Mac's symbols in Apple's order, Control ⌃, Option ⌥, Shift ⇧, Command ⌘ ("⇧⌘]"); Delete is ⌫;
     - elsewhere: as written ("Shift+Ctrl+]").
   Used by the menu bar (File, Edit, Object, View…), the frame's right-click menu and the buttons' tooltips.
   ===================================================================================================================== */

type NavigatorLike = { platform?: string; userAgent?: string; userAgentData?: { platform?: string } };

/** a Mac (or iPad) keyboard: Cmd where Windows has Ctrl */
export function isMacKeyboard(nav?: NavigatorLike | null): boolean {
  const n = nav === undefined ? (typeof navigator !== 'undefined' ? (navigator as NavigatorLike) : null) : nav;
  if (!n) return false;
  const p = n.userAgentData?.platform || n.platform || n.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(p);
}

const MAC_ORDER = ['Ctrl', 'Alt', 'Shift', 'Cmd'] as const;
const MAC_SYMBOL: Record<(typeof MAC_ORDER)[number], string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Cmd: '⌘' };
const MODIFIER: Record<string, (typeof MAC_ORDER)[number]> = {
  ctrl: 'Cmd', // the menus' Ctrl is the Mac's Cmd (the editor's shortcuts take either)
  cmd: 'Cmd',
  command: 'Cmd',
  meta: 'Cmd',
  control: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  opt: 'Alt',
  shift: 'Shift',
};
const MAC_KEY: Record<string, string> = { del: '⌫', delete: '⌫', backspace: '⌫', enter: '↩', return: '↩', esc: 'Esc', tab: '⇥' };

/** a shortcut written the Windows way ("Shift+Ctrl+]", "Ctrl+Alt+0", "Del", "W") as this keyboard shows it */
export function shortcutLabel(spec: string, mac: boolean = isMacKeyboard()): string {
  const s = String(spec || '');
  if (!mac || !s) return s;
  // the key is the last part ("Ctrl++" is Ctrl and the plus key)
  const parts = s.endsWith('++') ? [...s.slice(0, -2).split('+'), '+'] : s.split('+');
  const key = parts.pop() as string;
  const held = new Set<(typeof MAC_ORDER)[number]>();
  for (const p of parts) {
    const m = MODIFIER[p.trim().toLowerCase()];
    if (!m) return s; // not a shortcut this helper knows: shown as written
    held.add(m);
  }
  const shownKey = MAC_KEY[key.toLowerCase()] || key;
  return MAC_ORDER.filter((m) => held.has(m))
    .map((m) => MAC_SYMBOL[m])
    .join('') + shownKey;
}
