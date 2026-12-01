import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Lock, Star } from 'lucide-react';
import type { BookPage } from '../types/bookstudio';
import { loadGoogleFont } from '../engines/fontEngine';
import { SpreadPreview } from './PagePreview';

/* The template library's full preview (Books Phase 5): every page or spread of a template, drawn with the same page
   preview the library's cards use, with previous and next, a strip of all the spreads to jump to, and the template's
   own action ("Use this template", or "Insert after page N" for a saved page or spread). The arrow keys step through it;
   Escape goes back to the library. A Content editor sees it without the action, and is told why. */

export interface TemplatePreviewAction {
  label: string;
  /** given the page indexes on screen */
  onClick: (shown: number[]) => void;
  /** set: the button is off, and this says why */
  disabledReason?: string;
}

export interface TemplatePreviewProps {
  title: string;
  /** the facts under the name: group, pages, size, master pages, typefaces */
  details: string[];
  /** one line on what makes it itself */
  note?: string;
  premium?: boolean;
  pages: BookPage[];
  widthMm: number;
  heightMm: number;
  /** the page indexes shown together: a book's cover alone, then facing pages */
  spreads: number[][];
  fonts: string[];
  isFavourite?: boolean;
  onToggleFavourite?: () => void;
  /** the main button (left out for a Content editor) */
  primary?: TemplatePreviewAction | null;
  secondary?: TemplatePreviewAction[];
  /** shown instead of the main button: a Content editor's line */
  readOnlyNote?: string;
  onClose: () => void;
}

function useWindowSize(): { w: number; h: number } {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

function pagesLabel(group: number[]): string {
  if (!group.length) return '';
  return group.length === 1 ? `Page ${group[0] + 1}` : `Pages ${group[0] + 1}–${group[group.length - 1] + 1}`;
}

export const TemplatePreview: React.FC<TemplatePreviewProps> = ({
  title,
  details,
  note,
  premium,
  pages,
  widthMm,
  heightMm,
  spreads,
  fonts,
  isFavourite,
  onToggleFavourite,
  primary,
  secondary = [],
  readOnlyNote,
  onClose,
}) => {
  const groups = spreads.map((g) => g.filter((i) => !!pages[i])).filter((g) => g.length > 0);
  const [idx, setIdx] = useState(0);
  const at = Math.min(idx, Math.max(0, groups.length - 1));
  const group = groups[at] || [];
  const { w, h } = useWindowSize();
  const stripRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  /* the template's typefaces, loaded as the editor loads them */
  const fontKey = fonts.join('|');
  useEffect(() => {
    fontKey
      .split('|')
      .filter(Boolean)
      .forEach((f) => void loadGoogleFont(f));
  }, [fontKey]);

  useEffect(() => {
    backRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIdx((i) => Math.min(groups.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [groups.length, onClose]);

  /* the strip keeps the spread shown in view */
  useEffect(() => {
    stripRef.current?.querySelector<HTMLElement>(`[data-spread="${at}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [at]);

  const maxW = Math.max(240, Math.min(1180, w - 190));
  const maxH = Math.max(200, h - 330);
  const pxPerMm = Math.min(maxH / heightMm, maxW / (widthMm * Math.max(1, group.length)), 3.2);
  const thumbPx = 62 / heightMm;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${title}`}
      className="fixed inset-0 z-[60] bg-[#0E0E10] flex flex-col"
    >
      <div className="px-5 py-3 border-b border-white/[0.08] bg-[#18181B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            ref={backRef}
            onClick={onClose}
            className="mt-0.5 px-2.5 py-1 text-xs bg-[#24242A] hover:bg-[#303038] text-[#ECEAE4] rounded flex items-center gap-1 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to the library</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {premium && (
                <span className="px-1.5 py-0.5 rounded-sm border border-[#C6A26B]/60 text-[11px] font-medium text-[#E6CFA5]">Premium</span>
              )}
              <h2 className="text-sm font-semibold text-[#F4F1EA] truncate">{title}</h2>
              {onToggleFavourite && (
                <button
                  onClick={onToggleFavourite}
                  aria-pressed={!!isFavourite}
                  aria-label={isFavourite ? `Remove ${title} from your favourites` : `Add ${title} to your favourites`}
                  title={isFavourite ? 'In your favourites' : 'Add to your favourites'}
                  className="p-1 rounded text-[#98958D] hover:text-[#C6A26B] cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5" fill={isFavourite ? '#C6A26B' : 'none'} color={isFavourite ? '#C6A26B' : 'currentColor'} />
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#A19E95] font-mono-tabular">{details.filter(Boolean).join(' · ')}</p>
            {note && <p className="text-[11px] text-[#B8B5AD]">{note}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {secondary.map((a) => (
            <button
              key={a.label}
              onClick={() => a.onClick(group)}
              disabled={!!a.disabledReason}
              title={a.disabledReason || undefined}
              className="px-3 py-1.5 text-xs bg-[#232329] hover:bg-[#2F2F37] disabled:opacity-40 disabled:cursor-not-allowed text-[#ECEAE4] rounded cursor-pointer"
            >
              {a.label}
            </button>
          ))}
          {primary ? (
            <button
              onClick={() => primary.onClick(group)}
              disabled={!!primary.disabledReason}
              title={primary.disabledReason || undefined}
              className="px-4 py-1.5 text-xs bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-40 disabled:cursor-not-allowed text-[#121214] font-medium rounded cursor-pointer"
            >
              {primary.label}
            </button>
          ) : readOnlyNote ? (
            <span className="px-2.5 py-1.5 text-[11px] text-[#E6CFA5] bg-[#26231D] border border-[#C6A26B]/40 rounded flex items-center gap-1.5">
              <Lock className="w-3 h-3" />
              <span>{readOnlyNote}</span>
            </span>
          ) : null}
          {primary?.disabledReason && <span className="w-full text-right text-[11px] text-[#A19E95]">{primary.disabledReason}</span>}
          {secondary
            .filter((a) => a.disabledReason && a.disabledReason !== primary?.disabledReason)
            .map((a) => (
              <span key={`why-${a.label}`} className="w-full text-right text-[11px] text-[#A19E95]">
                {a.label}: {a.disabledReason}
              </span>
            ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center gap-4 px-4 py-4">
        <button
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          disabled={at === 0}
          aria-label="Previous pages"
          className="p-2.5 bg-[#232329] hover:bg-[#2E2E36] disabled:opacity-30 rounded-full text-[#ECEAE4] cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex flex-col items-center gap-2 min-w-0">
          {group.length > 0 && (
            <SpreadPreview
              pages={group.map((i) => pages[i])}
              widthMm={widthMm}
              heightMm={heightMm}
              pxPerMm={pxPerMm}
              firstNumber={group[0] + 1}
              book={pages}
            />
          )}
          <p className="text-[11px] text-[#A19E95] font-mono-tabular text-center" aria-live="polite">
            {pagesLabel(group)} of {pages.length}
            {group.length > 0 && ': '}
            {group.map((i) => pages[i].label).filter(Boolean).join(' · ')}
          </p>
        </div>
        <button
          onClick={() => setIdx((i) => Math.min(groups.length - 1, i + 1))}
          disabled={at >= groups.length - 1}
          aria-label="Next pages"
          className="p-2.5 bg-[#232329] hover:bg-[#2E2E36] disabled:opacity-30 rounded-full text-[#ECEAE4] cursor-pointer shrink-0"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div ref={stripRef} className="shrink-0 border-t border-white/[0.08] bg-[#141417] px-4 py-3 overflow-x-auto flex items-end gap-3" aria-label="All pages">
        {groups.map((g, gi) => (
          <button
            key={g.join('-')}
            data-spread={gi}
            onClick={() => setIdx(gi)}
            aria-current={gi === at ? 'true' : undefined}
            aria-label={`${pagesLabel(g)}: ${g.map((i) => pages[i].label).join(', ')}`}
            className={`shrink-0 flex flex-col items-center gap-1 p-1 rounded border cursor-pointer ${
              gi === at ? 'border-[#C6A26B] bg-[#25231F]' : 'border-transparent hover:border-white/[0.18]'
            }`}
          >
            <span className="pointer-events-none">
              <SpreadPreview pages={g.map((i) => pages[i])} widthMm={widthMm} heightMm={heightMm} pxPerMm={thumbPx} firstNumber={g[0] + 1} book={pages} />
            </span>
            <span className="text-[11px] text-[#A19E95] font-mono-tabular">{g.map((i) => i + 1).join('–')}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
