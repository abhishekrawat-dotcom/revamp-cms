import React, { useState } from 'react';
import { Copy, Eye, Lock, Pencil, Star, Tag, Trash2 } from 'lucide-react';
import {
  MY_TEMPLATES_CATEGORY,
  orientationOf,
  previewSpreads,
  sameSize,
  savedPreview,
  savedTemplateUse,
  sizeLabel,
  type LibrarySavedTemplate,
} from '../engines/templateLibrary';
import { personName } from '../services/people';
import { SpreadPreview } from './PagePreview';

/* My Templates (Books Phase 5): the team's saved books, spreads and pages. A Designer inserts a saved page or spread
   after the current page, starts a book from a saved book, and renames, recategorises, copies or deletes a template,
   each after a confirm. Who saved it, and when, is on every card. A Content editor sees them read-only. */

interface MyTemplatesSectionProps {
  templates: LibrarySavedTemplate[];
  canDesign: boolean;
  categories: string[];
  favourites: string[];
  onToggleFavourite: (id: string) => void;
  /** "after page 5" when a book is open (a saved page or spread goes in there), else null */
  insertAfter: string | null;
  /** the open book's page size, to say when a saved page comes from another size */
  bookSize: { widthMm: number; heightMm: number } | null;
  onPreview: (t: LibrarySavedTemplate) => void;
  onInsert: (t: LibrarySavedTemplate) => void;
  onUse: (t: LibrarySavedTemplate) => void;
  onRename: (t: LibrarySavedTemplate, title: string) => Promise<void>;
  onChangeCategory: (t: LibrarySavedTemplate, category: string) => Promise<void>;
  onDuplicate: (t: LibrarySavedTemplate) => Promise<void>;
  onDelete: (t: LibrarySavedTemplate) => Promise<void>;
  /** what an empty section says */
  emptyText: string;
}

export function savedDate(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "Saved by priya.sharma on 27 Nov 2026 · changed by arjun.mehta on 29 Nov 2026" */
export function savedByLine(t: LibrarySavedTemplate): string {
  if (!t.createdBy && !savedDate(t.createdAt)) return '';
  const first = `Saved${t.createdBy ? ` by ${personName(t.createdBy)}` : ''}${savedDate(t.createdAt) ? ` on ${savedDate(t.createdAt)}` : ''}`;
  const changed = t.updatedAt && t.createdAt && t.updatedAt !== t.createdAt && savedDate(t.updatedAt);
  if (!changed) return first;
  return `${first} · changed${t.updatedBy ? ` by ${personName(t.updatedBy)}` : ''} on ${savedDate(t.updatedAt)}`;
}

const NEW_CATEGORY = '__new__';

type Pending = { id: string; action: 'rename' | 'category' | 'duplicate' | 'delete' };

export const MyTemplatesSection: React.FC<MyTemplatesSectionProps> = ({
  templates,
  canDesign,
  categories,
  favourites,
  onToggleFavourite,
  insertAfter,
  bookSize,
  onPreview,
  onInsert,
  onUse,
  onRename,
  onChangeCategory,
  onDuplicate,
  onDelete,
  emptyText,
}) => {
  const [pending, setPending] = useState<Pending | null>(null);
  const [draft, setDraft] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const start = (t: LibrarySavedTemplate, action: Pending['action']) => {
    setPending({ id: t.id, action });
    setDraft(action === 'rename' ? t.title : action === 'category' ? t.category || MY_TEMPLATES_CATEGORY : '');
    setNewCategory('');
    setErrors((e) => ({ ...e, [t.id]: '' }));
  };

  const run = async (t: LibrarySavedTemplate, fn: () => Promise<void>) => {
    setBusyId(t.id);
    try {
      await fn();
      setPending(null);
    } catch (err) {
      setErrors((e) => ({ ...e, [t.id]: err instanceof Error && err.message ? err.message : 'That did not work. Please try again.' }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      {!canDesign && (
        <p className="px-3 py-2 bg-[#1B1A17] border border-[#C6A26B]/30 rounded text-xs text-[#E6CFA5] flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Only Designers can use or change templates. You can look through them and preview them here.</span>
        </p>
      )}
      {templates.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-[#A19E95] bg-[#141417] border border-white/[0.06] rounded-md">{emptyText}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {templates.map((t) => {
            const view = savedPreview(t);
            if (!view) return null;
            const use = savedTemplateUse(t);
            const kindWord = use === 'pages' ? (t.templateKind === 'spread' ? 'Spread' : 'Page') : 'Book';
            const first = previewSpreads(view.pages.length, use === 'pages' ? (t.templateKind === 'spread' ? 'spread' : 'page') : 'book')[0] || [0];
            const thumbPx = Math.min(118 / view.heightMm, 300 / (view.widthMm * first.length));
            const isFav = favourites.includes(t.id);
            const otherSize = use === 'pages' && bookSize && !sameSize(view, bookSize);
            const busy = busyId === t.id;
            const p = pending && pending.id === t.id ? pending.action : null;
            const insertReason = insertAfter ? '' : 'Open a book first: a saved page or spread goes in after the page you are on.';
            return (
              <article key={t.id} className="bg-[#141417] border border-white/[0.08] hover:border-[#C6A26B]/50 rounded-md overflow-hidden flex flex-col">
                <button
                  onClick={() => onPreview(t)}
                  aria-label={`Preview ${t.title}`}
                  className="relative h-36 bg-[#0E0E10] flex items-center justify-center overflow-hidden cursor-pointer"
                >
                  <span className="pointer-events-none">
                    <SpreadPreview pages={first.map((i) => view.pages[i]).filter(Boolean)} widthMm={view.widthMm} heightMm={view.heightMm} pxPerMm={thumbPx} firstNumber={first[0] + 1} book={view.pages} />
                  </span>
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/70 text-[11px] text-[#E6CFA5] rounded">
                    {kindWord}
                    {use !== 'pages' ? ` · ${view.pages.length} pages` : ''}
                  </span>
                </button>
                <div className="p-3.5 flex-1 flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#F4F1EA] break-words">{t.title}</div>
                      <div className="text-[11px] text-[#C6A26B]">{t.category || MY_TEMPLATES_CATEGORY}</div>
                    </div>
                    <button
                      onClick={() => onToggleFavourite(t.id)}
                      aria-pressed={isFav}
                      aria-label={isFav ? `Remove ${t.title} from your favourites` : `Add ${t.title} to your favourites`}
                      className="p-1 rounded text-[#98958D] hover:text-[#C6A26B] cursor-pointer shrink-0"
                    >
                      <Star className="w-3.5 h-3.5" fill={isFav ? '#C6A26B' : 'none'} color={isFav ? '#C6A26B' : 'currentColor'} />
                    </button>
                  </div>
                  {t.description && <p className="text-[11px] text-[#A19E95] leading-relaxed line-clamp-3">{t.description}</p>}
                  <p className="text-[11px] text-[#98958D] font-mono-tabular">
                    {sizeLabel(view.widthMm, view.heightMm)}, {orientationOf(view.widthMm, view.heightMm)}
                  </p>
                  {otherSize && (
                    <p className="text-[11px] text-[#E6CFA5]">
                      Saved from a book of another size: its frames keep their places, so check them after inserting.
                    </p>
                  )}
                  {t.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {t.tags.slice(0, 6).map((tag) => (
                        <span key={tag} className="px-1.5 py-0.5 text-[11px] bg-[#1F1F24] text-[#A19E95] rounded">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {savedByLine(t) && <p className="text-[11px] text-[#8F8C84]">{savedByLine(t)}</p>}

                  {canDesign && p === null && (
                    <div className="mt-auto pt-2 border-t border-white/[0.06] space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onPreview(t)}
                          className="px-2.5 py-1.5 text-[11px] bg-[#232329] hover:bg-[#2F2F37] text-[#ECEAE4] rounded flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                        {use === 'pages' ? (
                          <button
                            onClick={() => onInsert(t)}
                            disabled={!insertAfter}
                            title={insertReason || undefined}
                            className="flex-1 py-1.5 text-[11px] bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-40 disabled:cursor-not-allowed text-[#121214] font-medium rounded cursor-pointer"
                          >
                            {insertAfter ? `Insert ${insertAfter}` : 'Insert'}
                          </button>
                        ) : (
                          <button
                            onClick={() => onUse(t)}
                            className="flex-1 py-1.5 text-[11px] bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] font-medium rounded cursor-pointer"
                          >
                            Use: start a new book
                          </button>
                        )}
                      </div>
                      {!insertAfter && use === 'pages' && <p className="text-[11px] text-[#8F8C84]">{insertReason}</p>}
                      <div className="flex flex-wrap items-center gap-1">
                        <button onClick={() => start(t, 'rename')} className="px-2 py-1 text-[11px] text-[#C8C5BC] hover:text-white hover:bg-white/[0.06] rounded flex items-center gap-1 cursor-pointer">
                          <Pencil className="w-3 h-3" />
                          <span>Rename</span>
                        </button>
                        <button onClick={() => start(t, 'category')} className="px-2 py-1 text-[11px] text-[#C8C5BC] hover:text-white hover:bg-white/[0.06] rounded flex items-center gap-1 cursor-pointer">
                          <Tag className="w-3 h-3" />
                          <span>Category</span>
                        </button>
                        <button onClick={() => start(t, 'duplicate')} className="px-2 py-1 text-[11px] text-[#C8C5BC] hover:text-white hover:bg-white/[0.06] rounded flex items-center gap-1 cursor-pointer">
                          <Copy className="w-3 h-3" />
                          <span>Duplicate</span>
                        </button>
                        <button onClick={() => start(t, 'delete')} className="px-2 py-1 text-[11px] text-[#C8C5BC] hover:text-[#E07A5F] hover:bg-white/[0.06] rounded flex items-center gap-1 cursor-pointer">
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {canDesign && p !== null && (
                    <div className="mt-auto pt-2 border-t border-white/[0.06] space-y-2" role="group" aria-label={`Confirm: ${p} ${t.title}`}>
                      {p === 'rename' && (
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px] text-[#A19E95]">New name</span>
                          <input
                            autoFocus
                            value={draft}
                            maxLength={160}
                            onChange={(e) => setDraft(e.target.value)}
                            className="bg-[#121214] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#ECEAE4] focus:outline-none focus:border-[#C6A26B]/60"
                          />
                        </label>
                      )}
                      {p === 'category' && (
                        <>
                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] text-[#A19E95]">Move to the category</span>
                            <select
                              autoFocus
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              className="bg-[#121214] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#ECEAE4]"
                            >
                              {[...new Set([...categories, t.category || MY_TEMPLATES_CATEGORY])].map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                              <option value={NEW_CATEGORY}>A new category…</option>
                            </select>
                          </label>
                          {draft === NEW_CATEGORY && (
                            <input
                              value={newCategory}
                              maxLength={80}
                              onChange={(e) => setNewCategory(e.target.value)}
                              placeholder="The new category's name"
                              aria-label="The new category's name"
                              className="w-full bg-[#121214] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#ECEAE4] placeholder-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/60"
                            />
                          )}
                        </>
                      )}
                      {p === 'duplicate' && <p className="text-[11px] text-[#ECEAE4]">Make a copy of “{t.title}” in My Templates?</p>}
                      {p === 'delete' && (
                        <p className="text-[11px] text-[#F7D6CB]">Delete “{t.title}” for the whole team? This can't be undone. Books made from it stay as they are.</p>
                      )}
                      {errors[t.id] && (
                        <p role="alert" className="text-[11px] text-[#E07A5F]">
                          {errors[t.id]}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={
                            busy ||
                            (p === 'rename' && (!draft.trim() || draft.trim() === t.title)) ||
                            (p === 'category' && (draft === NEW_CATEGORY ? !newCategory.trim() : draft === (t.category || MY_TEMPLATES_CATEGORY)))
                          }
                          onClick={() =>
                            void run(t, () =>
                              p === 'rename'
                                ? onRename(t, draft.trim())
                                : p === 'category'
                                  ? onChangeCategory(t, draft === NEW_CATEGORY ? newCategory.trim() : draft)
                                  : p === 'duplicate'
                                    ? onDuplicate(t)
                                    : onDelete(t)
                            )
                          }
                          className={`flex-1 py-1.5 text-[11px] font-medium rounded disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                            p === 'delete' ? 'bg-[#B5432F] hover:bg-[#C9503A] text-white' : 'bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214]'
                          }`}
                        >
                          {busy ? 'Working…' : p === 'rename' ? 'Rename' : p === 'category' ? 'Move' : p === 'duplicate' ? 'Make a copy' : 'Delete'}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setPending(null)}
                          className="px-3 py-1.5 text-[11px] bg-[#24242A] hover:bg-[#303038] text-[#ECEAE4] rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {!canDesign && (
                    <div className="mt-auto pt-2 border-t border-white/[0.06]">
                      <button
                        onClick={() => onPreview(t)}
                        className="w-full py-1.5 text-[11px] bg-[#232329] hover:bg-[#2F2F37] text-[#ECEAE4] rounded flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
