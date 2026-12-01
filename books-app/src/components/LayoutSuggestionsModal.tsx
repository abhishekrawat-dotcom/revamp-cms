import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, LayoutGrid, Loader2, Sparkles, X } from 'lucide-react';
import type { BookProject } from '../types/bookstudio';
import { getEffectivePageDimensions } from '../engines/dimensionEngine';
import { applySuggestion, pageForAi, type LayoutSuggestion } from '../engines/layoutSuggest';
import { useFontsVersion } from '../engines/textMeasure';
import { suggestLayoutsWithAi } from '../services/aiService';
import { errorText } from '../services/api';
import { drawnPage, pageRef } from '../engines/pageFaces';
import { PagePreview } from './PagePreview';

/* "Suggest layouts for this page" (Books Phase 6, 30 Nov 2026; a Designer's): ETB2B AI suggests up to 3 other
   arrangements of the frames on the page open on the canvas. Only positions and sizes change. Each one is shown next
   to the page as it is now and checked (engines/layoutSuggest.ts: margins, bleed, the column grid, text that fits,
   overlaps, locked frames); one with problems can't be applied, and says why. Nothing changes until Apply, which
   hands the new book to onApply as one change (Undo takes it back). Discard closes and changes nothing. */

interface LayoutSuggestionsModalProps {
  project: BookProject;
  /** the page open on the canvas */
  pageId: string;
  /** false: the layouts are shown but can't be applied (the menu item is a Designer's) */
  canDesign?: boolean;
  /** the book with the chosen layout on the page: commit it as one undoable change */
  onApply: (updated: BookProject, suggestion: LayoutSuggestion) => void;
  onClose: () => void;
}

type Phase = 'ask' | 'loading' | 'done' | 'error';

const PREVIEW_H = 170;
const PREVIEW_W = 130;

export const LayoutSuggestionsModal: React.FC<LayoutSuggestionsModalProps> = ({ project, pageId, canDesign = true, onApply, onClose }) => {
  const fonts = useFontsVersion();
  const [note, setNote] = useState('');
  const [phase, setPhase] = useState<Phase>('ask');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<LayoutSuggestion[]>([]);
  /* an answer that comes after the dialog closed, or after a newer request, is dropped */
  const asked = useRef(0);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const index = project.pages.findIndex((p) => p.id === pageId);
  const page = index >= 0 ? project.pages[index] : null;
  const dim = page ? getEffectivePageDimensions(page, project.dimensions) : project.dimensions;
  const pxPerMm = Math.min(PREVIEW_H / Math.max(1, dim.heightMm), PREVIEW_W / Math.max(1, dim.widthMm));
  const pageName = page ? (page.label ? `page ${index + 1}, "${page.label}"` : `page ${index + 1}`) : 'this page';

  /* re-checked when the book changes and when the real fonts have loaded (fonts) */
  const checked = useMemo(
    () => suggestions.map((s) => ({ suggestion: s, ...applySuggestion(project, pageId, s) })),
    [suggestions, project, pageId, fonts]
  );

  const ask = async () => {
    const request = pageForAi(project, pageId, { note });
    if (!request) {
      setError('This page is no longer in the book. Close this, choose a page and try again.');
      setPhase('error');
      return;
    }
    const mine = ++asked.current;
    setPhase('loading');
    setError('');
    try {
      const list = await suggestLayoutsWithAi(request);
      if (!open.current || asked.current !== mine) return;
      setSuggestions(list);
      setPhase('done');
    } catch (err) {
      if (!open.current || asked.current !== mine) return;
      setError(errorText(err, 'ETB2B AI could not suggest layouts just now. Please try again.'));
      setPhase('error');
    }
  };

  const usable = checked.filter((c) => !c.problems.length).length;

  return (
    <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="layout-suggest-title">
      <div className="w-full max-w-4xl max-h-[90vh] bg-[#18181B] border border-white/[0.1] rounded-lg flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div>
            <h2 id="layout-suggest-title" className="text-base font-semibold text-[#F4F1EA] flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#C6A26B]" />
              <span>Suggest layouts for this page</span>
            </h2>
            <p className="text-xs text-[#A19E95] mt-1 max-w-3xl leading-relaxed">
              ETB2B AI suggests up to 3 other arrangements of the frames on {pageName}. Only their positions and sizes change: the words,
              photos and charts stay as they are, and locked frames stay where they are. Each layout is checked against the margins, the
              column grid and whether the text still fits. Nothing changes until you apply one.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 text-[#A19E95] hover:text-white rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* the note, and the ask */}
          <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-2">
            <label htmlFor="layout-suggest-note" className="block text-xs font-semibold text-[#F4F1EA]">
              A note for ETB2B AI <span className="font-normal text-[#A19E95]">(optional)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="layout-suggest-note"
                type="text"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && phase !== 'loading' && page) void ask();
                }}
                placeholder="For example: more space for the photo"
                disabled={phase === 'loading'}
                className="flex-1 px-3 py-1.5 text-xs rounded bg-[#0F0F11] border border-white/[0.12] text-[#ECEAE4] placeholder:text-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/70 disabled:opacity-60"
              />
              <button
                onClick={() => void ask()}
                disabled={phase === 'loading' || !page}
                className="px-3.5 py-1.5 text-xs font-medium rounded bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {phase === 'done' || phase === 'error' ? 'Ask again' : 'Ask ETB2B AI'}
              </button>
            </div>
          </div>

          {phase === 'loading' && (
            <div className="flex items-center gap-3 p-4 text-xs text-[#C8C5BC]" aria-live="polite">
              <Loader2 className="w-5 h-5 animate-spin text-[#C6A26B]" />
              <span>ETB2B AI is arranging the page. This can take up to a minute and a half.</span>
            </div>
          )}

          {phase === 'error' && (
            <p role="alert" className="text-xs text-[#F5CFC7] p-3 rounded bg-[#2B1B19] border border-[#D94F3D]/45">
              {error}
            </p>
          )}

          {phase === 'done' && page && (
            <div className="space-y-4" aria-live="polite">
              <p className="text-[11px] text-[#A19E95]">
                {checked.length === 1 ? '1 layout' : `${checked.length} layouts`}
                {usable === checked.length ? '.' : `; ${usable === 0 ? 'none' : usable} can be applied.`}
              </p>
              {checked.map(({ suggestion, project: suggested, problems, moved }, i) => {
                const after = suggested.pages[index] || page;
                return (
                  <section key={i} className="p-4 bg-[#141417] border border-white/[0.08] rounded-md flex flex-col md:flex-row gap-5">
                    <div className="flex gap-3 shrink-0">
                      <figure className="space-y-1">
                        <div className="ring-1 ring-black/40 shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
                          <PagePreview page={page} widthMm={dim.widthMm} heightMm={dim.heightMm} pxPerMm={pxPerMm} pageNumber={index + 1} frames={drawnPage(project, pageRef(page.id), page)?.frames} />
                        </div>
                        <figcaption className="text-[11px] text-[#A19E95] text-center">Now</figcaption>
                      </figure>
                      <figure className="space-y-1">
                        <div className="ring-1 ring-[#C6A26B]/60 shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
                          <PagePreview page={after} widthMm={dim.widthMm} heightMm={dim.heightMm} pxPerMm={pxPerMm} pageNumber={index + 1} frames={drawnPage(suggested, pageRef(after.id), after)?.frames} />
                        </div>
                        <figcaption className="text-[11px] text-[#F2DDB3] text-center">Suggested</figcaption>
                      </figure>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <h3 className="text-sm font-semibold text-[#F4F1EA]">{suggestion.title}</h3>
                      {suggestion.rationale && <p className="text-xs text-[#C8C5BC] leading-relaxed">{suggestion.rationale}</p>}
                      <p className="text-[11px] text-[#A19E95]">
                        Moves or resizes {moved === 1 ? '1 frame' : `${moved} frames`}.
                      </p>
                      {problems.length > 0 ? (
                        <div className="text-[11px] text-[#F2DDB3] p-2.5 rounded bg-[#2A2418] border border-[#C6A26B]/40 space-y-1">
                          <p className="flex items-center gap-1.5 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            This layout can't be applied:
                          </p>
                          <ul className="list-disc pl-5 space-y-0.5 text-[#ECEAE4]">
                            {problems.slice(0, 6).map((p, k) => (
                              <li key={k}>{p}</li>
                            ))}
                            {problems.length > 6 && <li>and {problems.length - 6} more.</li>}
                          </ul>
                          <p className="text-[#C8C5BC]">Choose another layout, ask again with a note, or arrange the page yourself.</p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#BFE3C9] flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Inside the margins, on the column grid, and the text still fits.
                        </p>
                      )}
                      <div className="mt-auto pt-1">
                        <button
                          onClick={() => {
                            if (!problems.length && canDesign) onApply(suggested, suggestion);
                          }}
                          disabled={problems.length > 0 || !canDesign}
                          title={!canDesign ? 'Only a Designer can apply a layout.' : undefined}
                          className="px-3.5 py-1.5 text-xs font-medium rounded bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Apply this layout
                        </button>
                        {!canDesign && <span className="ml-2 text-[11px] text-[#A19E95]">Only a Designer can apply a layout.</span>}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#A19E95]">Apply makes one change: Undo takes all of it back.</span>
          <button onClick={onClose} className="px-3 py-1.5 text-xs rounded bg-white/[0.06] hover:bg-white/[0.12] text-[#ECEAE4] cursor-pointer">
            Discard
          </button>
        </div>
      </div>
    </div>
  );
};
