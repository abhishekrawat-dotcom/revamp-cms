import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Loader2, X } from 'lucide-react';
import { MY_TEMPLATES_CATEGORY, parseTags, type SavedKind } from '../engines/templateLibrary';

/* "Save page / spread / book as template" (Books Phase 5, Designers only): a name, a category (the library's four
   groups, My Templates, the team's own, or a new one typed in), a description and tags. What is kept is said first,
   and a book too large to keep as one template is said before anything is typed, with spreads as the way out. */

export interface SaveTemplateForm {
  title: string;
  category: string;
  description: string;
  tags: string[];
}

interface SaveTemplateDialogProps {
  kind: SavedKind;
  /** what will be kept, in words: 'Page 5, "Gallery"' */
  what: string;
  defaultTitle: string;
  categories: string[];
  /** set when it is too large to keep: the sentence; Save is then off */
  sizeProblem: string | null;
  /** "About 120 KB of the 900 KB a template holds" */
  sizeText: string;
  /** resolves with a sentence when it could not be saved (shown here), or null when it was */
  onSave: (form: SaveTemplateForm) => Promise<string | null>;
  /** a book too large: save the spread on the canvas instead */
  onSaveSpreadInstead?: () => void;
  onClose: () => void;
}

const NEW_CATEGORY = '__new__';
const KIND_WORD: Record<SavedKind, string> = { page: 'page', spread: 'spread', book: 'book' };

export const SaveTemplateDialog: React.FC<SaveTemplateDialogProps> = ({
  kind,
  what,
  defaultTitle,
  categories,
  sizeProblem,
  sizeText,
  onSave,
  onSaveSpreadInstead,
  onClose,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [category, setCategory] = useState(MY_TEMPLATES_CATEGORY);
  const [newCategory, setNewCategory] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const chosenCategory = category === NEW_CATEGORY ? newCategory.trim() : category;
  const missing = !title.trim() ? 'Give the template a name.' : category === NEW_CATEGORY && !newCategory.trim() ? 'Type the new category.' : '';

  const submit = async () => {
    if (busy || sizeProblem || missing) return;
    setBusy(true);
    setError(null);
    const problem = await onSave({ title: title.trim(), category: chosenCategory, description: description.trim(), tags: parseTags(tags) });
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4" onMouseDown={() => !busy && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-template-title"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="w-full max-w-md bg-[#1D1D22] border border-white/[0.14] rounded-lg shadow-2xl flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-start justify-between gap-3">
          <div>
            <h2 id="save-template-title" className="text-sm font-semibold text-[#F4F1EA] flex items-center gap-1.5">
              <BookmarkPlus className="w-4 h-4 text-[#C6A26B]" />
              <span>Save {KIND_WORD[kind]} as template</span>
            </h2>
            <p className="text-[11px] text-[#A19E95] mt-0.5">
              {what}. It goes to My Templates for the whole team, and stays separate from this book: changing one never changes the other.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="p-1 text-[#A19E95] hover:text-white rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          {sizeProblem && (
            <div role="alert" className="px-3 py-2 bg-[#3A1F1A] border border-[#E07A5F]/50 rounded text-xs text-[#F7D6CB] space-y-2">
              <p>{sizeProblem}</p>
              {onSaveSpreadInstead && (
                <button
                  type="button"
                  onClick={onSaveSpreadInstead}
                  className="px-2.5 py-1 text-[11px] bg-[#2A2420] hover:bg-[#3A302A] border border-[#E07A5F]/40 text-[#F7D6CB] rounded cursor-pointer"
                >
                  Save the spread on the canvas instead
                </button>
              )}
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#A19E95]">Name</span>
            <input
              ref={nameRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              required
              className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] focus:outline-none focus:border-[#C6A26B]/60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#A19E95]">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4]"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={NEW_CATEGORY}>A new category…</option>
            </select>
          </label>
          {category === NEW_CATEGORY && (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#A19E95]">New category</span>
              <input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                maxLength={80}
                placeholder="For example: Chapter openers"
                className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/60"
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#A19E95]">Description</span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={600}
              placeholder="What it is for, so others can find it"
              className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/60"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[#A19E95]">Tags (separate them with commas)</span>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="gallery, full bleed, opener"
              className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-1.5 text-xs text-[#ECEAE4] placeholder-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/60"
            />
          </label>

          <p className="text-[11px] text-[#8F8C84]">{sizeText}. Photos are kept as links to the book's photos, not copied.</p>
          {error && (
            <p role="alert" className="text-xs text-[#E07A5F]">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-end gap-2">
          {missing && !sizeProblem && <span className="mr-auto text-[11px] text-[#A19E95]">{missing}</span>}
          <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 text-xs bg-[#24242A] hover:bg-[#303038] text-[#ECEAE4] rounded cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !!sizeProblem || !!missing}
            className="px-4 py-1.5 text-xs bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-40 disabled:cursor-not-allowed text-[#121214] font-medium rounded flex items-center gap-1.5 cursor-pointer"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{busy ? 'Saving…' : 'Save to My Templates'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
