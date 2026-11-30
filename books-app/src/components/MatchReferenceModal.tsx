/* Books Phase 6 — "Match a reference design…" (Layout menu, Designers only). Puts an approved reference design onto the
   OPEN book: its colours and fonts, and — only when ticked — its margins, grid and page size. The reference is a new
   ETB2B AI analysis of uploaded pages, or the book's own approved reference (templateReport). The Designer sees every
   change, before and after, ticks the parts to apply, and Apply makes ONE change to the book (one Undo puts it back).
   Words, photos and chart data are never changed: engines/designSystemApply.ts does the mapping. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, Check, ChevronDown, ChevronRight, Loader2, Sparkles, X } from 'lucide-react';
import type { BookProject, ResizeStrategy, TemplateAnalysisReport } from '../types/bookstudio';
import { loadGoogleFont } from '../engines/fontEngine';
import { defaultMatchOptions, planDesignMatch, type DesignMatchOptions } from '../engines/designSystemApply';
import {
  DesignReportReview,
  PageGridDiagram,
  ReferenceUploadBox,
  loadReportFonts,
  useReferenceAnalysis,
} from './TemplateUploadModal';

export interface MatchReferenceModalProps {
  /** the open book */
  project: BookProject;
  /** gets the change to make: the caller runs it on the book as it is then, as one undoable step (commitProjectUpdate) */
  onApply: (update: (book: BookProject) => BookProject) => void;
  onClose: () => void;
}

const STRATEGIES: Array<{ id: ResizeStrategy; label: string; hint: string }> = [
  { id: 'reflow', label: 'Reflow', hint: 'Frames move into the new margins; text sizes stay.' },
  { id: 'scale', label: 'Scale', hint: 'Everything is scaled to the new size, text sizes too.' },
  { id: 'preserve', label: 'Keep positions', hint: 'Every frame stays where it is; check nothing falls off the page.' },
];

function hasDesign(r: TemplateAnalysisReport | null | undefined): r is TemplateAnalysisReport {
  return !!r && !!(r.colourPalette || r.typography || r.gridSystem || r.pageSize);
}

const Swatch: React.FC<{ hex: string }> = ({ hex }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="w-5 h-5 rounded border border-white/20 shrink-0" style={{ backgroundColor: hex }} aria-hidden />
    <span className="font-mono-tabular text-[11px] text-[#D7D4CC]">{hex}</span>
  </span>
);

const PartBox: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
  children?: React.ReactNode;
}> = ({ checked, disabled, onChange, title, hint, children }) => (
  <div className={`p-4 bg-[#141417] border rounded-md space-y-3 ${checked && !disabled ? 'border-[#C6A26B]/45' : 'border-white/[0.08]'}`}>
    <label className={`flex items-start gap-2.5 ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        checked={checked && !disabled}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-[#C6A26B]"
      />
      <span>
        <span className="block text-xs font-semibold text-[#ECEAE4]">{title}</span>
        <span className="block text-[11px] text-[#98958D]">{hint}</span>
      </span>
    </label>
    {children}
  </div>
);

export const MatchReferenceModal: React.FC<MatchReferenceModalProps> = ({ project, onApply, onClose }) => {
  const own = hasDesign(project.templateReport) ? project.templateReport : null;
  const [step, setStep] = useState<'source' | 'review'>('source');
  const [report, setReport] = useState<TemplateAnalysisReport | null>(null);
  const [fromBook, setFromBook] = useState(false);
  const [bookBrief, setBookBrief] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [options, setOptions] = useState<DesignMatchOptions>(defaultMatchOptions());
  const [showValues, setShowValues] = useState(false);
  const upload = useReferenceAnalysis(useCallback((m: string | null) => setErrorMsg(m), []));

  /* the book's own fonts, so "before" is set in them too */
  useEffect(() => {
    const t = project.designSystem?.typography;
    if (!t) return;
    [t.displayFont, t.headingFont, t.bodyFont, t.captionFont, t.quoteFont, t.numericalFont].forEach((f) => {
      if (f) void loadGoogleFont(f);
    });
  }, [project.designSystem]);

  const plan = useMemo(() => (report ? planDesignMatch(project, report, options) : null), [project, report, options]);
  const setOpt = (patch: Partial<DesignMatchOptions>) => setOptions((o) => ({ ...o, ...patch }));

  const pickOwn = () => {
    if (!own) return;
    const copy = structuredClone(own);
    loadReportFonts(copy);
    setReport(copy);
    setFromBook(true);
    setOptions(defaultMatchOptions());
    setStep('review');
  };
  const analyze = async () => {
    const r = await upload.runAnalysis(bookBrief);
    if (!r) return;
    setReport(r);
    setFromBook(false);
    setOptions(defaultMatchOptions());
    setStep('review');
  };
  const apply = () => {
    if (!report || !plan || !plan.changes.length) return;
    const ref = report;
    const opts = options;
    plan.fonts.forEach((f) => void loadGoogleFont(f.to));
    onApply((book) => planDesignMatch(book, ref, opts).project);
    onClose();
  };

  const layoutOn = options.margins || options.pageSize;
  const before = project.dimensions;
  const after = plan?.layout?.after || null;
  const rep = report;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Match a reference design">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#18181B] border border-white/[0.1] rounded-lg flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-medium text-[#F4F1EA]">Match a Reference Design</h2>
            <p className="text-xs text-[#98958D] mt-0.5">
              {step === 'source'
                ? 'Give this book the colours and fonts of a reference design. Choose the reference first.'
                : 'Tick the parts to change and check each change below. Words, photos and chart data stay as they are.'}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 text-[#98958D] hover:text-white rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-[#2B1B19] border border-[#D94F3D]/50 rounded text-xs text-[#F5CFC7] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E07A5F]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'source' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
                <div className="text-xs font-semibold text-[#ECEAE4]">This book's own reference design</div>
                {own ? (
                  <>
                    <p className="text-xs text-[#A19E95] leading-relaxed">{own.summary || 'The reference design this book was made from.'}</p>
                    {own.sourceFiles?.length > 0 && (
                      <p className="text-[11px] text-[#98958D]">From {own.sourceFiles.slice(0, 4).join(', ')}{own.sourceFiles.length > 4 ? '…' : ''}</p>
                    )}
                    <button
                      onClick={pickOwn}
                      className="px-3.5 py-2 bg-[#26262C] hover:bg-[#313139] text-xs text-[#ECEAE4] rounded inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>Use this reference</span>
                    </button>
                    <p className="text-[11px] text-[#98958D]">Useful when pages have drifted from the book's approved design.</p>
                  </>
                ) : (
                  <p className="text-xs text-[#8F8C84]">This book was not made from a reference design. Upload reference pages on the right.</p>
                )}
              </div>

              <div className="space-y-3">
                <ReferenceUploadBox upload={upload} title="New reference pages" />
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[#D7D4CC]">Notes for ETB2B AI (optional)</span>
                  <textarea
                    rows={2}
                    value={bookBrief}
                    onChange={(e) => setBookBrief(e.target.value)}
                    placeholder="e.g., keep the warm paper colour and the serif headings"
                    className="bg-[#121214] border border-white/[0.1] rounded p-2.5 text-xs text-[#ECEAE4] placeholder-[#73706A] focus:outline-none focus:border-[#C6A26B]"
                  />
                </label>
              </div>
            </div>
          )}

          {step === 'review' && rep && plan && (
            <div className="space-y-4">
              <p className="text-[11px] text-[#98958D]">
                Reference: {fromBook ? "this book's own reference design" : 'the pages you uploaded'}
                {rep.sourceFiles?.length ? ` (${rep.sourceFiles.slice(0, 3).join(', ')}${rep.sourceFiles.length > 3 ? '…' : ''})` : ''}.
              </p>

              {/* colours */}
              <PartBox
                checked={options.colours}
                disabled={!plan.available.colours}
                onChange={(v) => setOpt({ colours: v })}
                title="Colours"
                hint={
                  plan.available.colours
                    ? 'Each old colour becomes its new one everywhere: text, fills, lines, page backgrounds and charts.'
                    : 'Nothing to change: the colours already match.'
                }
              >
                {plan.colours.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                    {plan.colours.map((p) => (
                      <div key={`${p.role}_${p.from}`} className="flex items-center gap-2 text-xs">
                        <span className="w-28 shrink-0 text-[11px] text-[#98958D]">{p.label}</span>
                        <Swatch hex={p.from} />
                        <ArrowRight className="w-3 h-3 text-[#98958D] shrink-0" />
                        <Swatch hex={p.to} />
                        <span className="text-[11px] text-[#8F8C84] ml-auto">{p.uses ? `${p.uses} use${p.uses === 1 ? '' : 's'}` : 'not used yet'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </PartBox>

              {/* fonts */}
              <PartBox
                checked={options.fonts}
                disabled={!plan.available.fonts}
                onChange={(v) => setOpt({ fonts: v })}
                title="Fonts"
                hint={
                  plan.available.fonts
                    ? 'Each role gets its new font. Sizes, weights, line spacing and frames stay the same.'
                    : 'Nothing to change: the fonts already match.'
                }
              >
                {plan.fonts.length > 0 && (
                  <div className="space-y-2">
                    {plan.fonts.map((f) => (
                      <div key={f.role} className="grid grid-cols-[110px_1fr_16px_1fr_70px] items-center gap-2">
                        <span className="text-[11px] text-[#98958D]">{f.label}</span>
                        <span className="text-sm text-[#D7D4CC] truncate" style={{ fontFamily: `"${f.from}", serif` }} title={f.from}>
                          {f.from}
                        </span>
                        <ArrowRight className="w-3 h-3 text-[#98958D]" />
                        <span className="text-sm text-[#ECEAE4] truncate" style={{ fontFamily: `"${f.to}", serif` }} title={f.to}>
                          {f.to}
                        </span>
                        <span className="text-[11px] text-[#8F8C84] text-right">{f.uses ? `${f.uses} frame${f.uses === 1 ? '' : 's'}` : 'not used yet'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </PartBox>

              {/* margins, grid and page size: off unless asked */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <PartBox
                  checked={options.margins}
                  disabled={!plan.available.margins}
                  onChange={(v) => setOpt({ margins: v })}
                  title="Margins, columns and baseline grid"
                  hint={plan.available.margins ? 'Off unless you tick it.' : 'Nothing to change: they already match.'}
                />
                <PartBox
                  checked={options.pageSize}
                  disabled={!plan.available.pageSize}
                  onChange={(v) => setOpt({ pageSize: v })}
                  title="Page size"
                  hint={
                    plan.available.pageSize
                      ? `Off unless you tick it. ${before.widthMm} × ${before.heightMm} mm would become ${rep.pageSize?.widthMm} × ${rep.pageSize?.heightMm} mm.`
                      : 'Nothing to change: the page size already matches.'
                  }
                />
              </div>

              {layoutOn && (plan.available.margins || plan.available.pageSize) && (
                <div className="p-4 bg-[#23211C] border border-[#C6A26B]/40 rounded-md space-y-3">
                  <div className="flex items-start gap-2 text-xs text-[#E6CFA5]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      This moves frames on every page and master page, using the book's resize strategy below. Pages with a size of their own are kept.
                      Check the pages afterwards; one Undo puts everything back.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {STRATEGIES.map((s) => (
                      <label
                        key={s.id}
                        className={`p-2.5 rounded border cursor-pointer ${options.resizeStrategy === s.id ? 'border-[#C6A26B] bg-[#2A261E]' : 'border-white/[0.1]'}`}
                      >
                        <span className="flex items-center gap-2 text-xs text-[#ECEAE4]">
                          <input
                            type="radio"
                            name="match-resize"
                            checked={options.resizeStrategy === s.id}
                            onChange={() => setOpt({ resizeStrategy: s.id })}
                            className="accent-[#C6A26B]"
                          />
                          {s.label}
                        </span>
                        <span className="block text-[11px] text-[#98958D] mt-1">{s.hint}</span>
                      </label>
                    ))}
                  </div>
                  {after && (
                    <div className="flex items-end justify-center gap-6">
                      <PageGridDiagram
                        widthMm={before.widthMm}
                        heightMm={before.heightMm}
                        margins={before.margins}
                        columns={before.columns}
                        gapMm={before.columnGapMm}
                        baselineMm={before.baselineGridMm}
                        size={110}
                        label={`Now · ${before.widthMm} × ${before.heightMm} mm`}
                      />
                      <ArrowRight className="w-4 h-4 text-[#98958D] mb-10" />
                      <PageGridDiagram
                        widthMm={after.widthMm}
                        heightMm={after.heightMm}
                        margins={after.margins}
                        columns={after.columns}
                        gapMm={after.columnGapMm}
                        baselineMm={after.baselineGridMm}
                        size={110}
                        label={`After · ${after.widthMm} × ${after.heightMm} mm`}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* every change in words */}
              <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-2">
                <div className="text-xs font-semibold text-[#ECEAE4]">What will change</div>
                {plan.changes.length ? (
                  <ul className="space-y-1 text-xs text-[#A19E95] list-disc pl-4">
                    {plan.changes.map((c, i) => (
                      <li key={`ch_${i}`}>{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#8F8C84]">Nothing: tick a part above, or this book already matches the reference.</p>
                )}
                {plan.notes.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-[#98958D] pt-1">
                    {plan.notes.map((n, i) => (
                      <li key={`n_${i}`}>{n}</li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] text-[#98958D] pt-1">Words, photos, captions and chart data are not changed.</p>
              </div>

              {/* the reference's values, editable */}
              <div className="border border-white/[0.08] rounded-md">
                <button
                  type="button"
                  onClick={() => setShowValues((v) => !v)}
                  aria-expanded={showValues}
                  className="w-full px-4 py-3 flex items-center gap-2 text-xs text-[#ECEAE4] hover:bg-white/[0.03] cursor-pointer"
                >
                  {showValues ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <span className="font-semibold">Change the reference's colours, fonts or grid before applying</span>
                </button>
                {showValues && (
                  <div className="p-4 pt-0">
                    <DesignReportReview report={rep} onChange={setReport} measured={fromBook ? null : upload.measuredMarks} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between gap-3">
          {step === 'source' ? (
            <>
              <span className="text-xs text-[#8F8C84]">Nothing changes until you check the changes and press Apply.</span>
              <div className="flex items-center gap-2">
                <button onClick={onClose} className="px-3.5 py-2 text-xs text-[#A19E95] hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={analyze}
                  disabled={upload.analyzing || !!upload.reading || (upload.templateFiles.length === 0 && !upload.idmlMetadata)}
                  className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  {upload.analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{upload.analyzing ? 'ETB2B AI is reading the pages…' : 'Read the New Pages with ETB2B AI'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button onClick={() => setStep('source')} className="px-3 py-2 text-xs text-[#A19E95] hover:text-white cursor-pointer">
                ← Choose another reference
              </button>
              <button
                onClick={apply}
                disabled={!plan || !plan.changes.length}
                className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Apply to This Book</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
