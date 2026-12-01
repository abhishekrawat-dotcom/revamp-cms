import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { BookProject } from '../types/bookstudio';
import {
  ONE_PASS_WORDS,
  TEXT_PASS_WORDS,
  autoFlowErrorText,
  blocksForRequest,
  blocksPass,
  extractLayoutSchemaForAutoFlow,
  firstPass,
  flowBlocksOf,
  planAutoFlow,
  schemaWithinBudget,
  textOfBlocks,
  type AutoFlowPlan,
  type BlockKind,
  type FlowBlock,
} from '../engines/autoFlowEngine';
import { kindKey } from '../engines/manuscriptText';
import { collectPlaceholderTexts, wordsIn } from '../engines/pourEngine';
import { fitTextToFrame } from '../engines/textEngine';
import { useFontsVersion } from '../engines/textMeasure';
import { renderInfographicToSvgString } from '../engines/infographicEngine';
import { requestAiAutoFlowPlan } from '../services/aiService';
import { uploadManuscript } from '../services/storageService';
import { errorText } from '../services/api';
import { designChanges } from '../services/bookRules';
import { BUILTIN_BOOK_TEMPLATES } from '../data/bookTemplates';

/* "Auto-Flow Data" (the toolbar, both roles; rebuilt after the design team's feedback of 30 Nov 2026): the person's text
   once, ETB2B AI's plan of which frame each part goes into, and a preview measured with the real fonts before anything
   changes: frames filled, pages added, photos, words that don't fit and words not placed. Apply is one change (one
   Undo). The rules are engines/autoFlowEngine.ts's.
   "Keep my exact words" (the default) places the text BY REFERENCE: it is sent as numbered blocks (a Word file's own
   headings, subheadings and captions kept) and ETB2B AI answers block ids only, so the words go in exactly and a pass of
   about 12,000 words is answered quickly. Unticked, ETB2B AI may tighten or rewrite and writes the words back, about
   3,000 words a pass. */

interface AiAutoFlowModalProps {
  project: BookProject;
  /** false for a Content editor: a flow that would change the design (a frame added, a name changed) is explained, not applied */
  canDesign: boolean;
  onApplyFlowedProject: (updatedProject: BookProject) => void;
  onClose: () => void;
}

const SAMPLE_USER_DATA = `TITLE: Meridian Clean Energy & Grid Resilience 2026 Annual Report
SUBTITLE: Accelerating Utility-Scale Storage, Industrial Decarbonization & Regional Transmission

EXECUTIVE SUMMARY
In 2026, Meridian Energy commissioned 4.8 GW of hybrid solar-plus-storage infrastructure across 14 regional corridors, lifting total renewable generation capacity by 42% year-over-year. Operating cash flow reached $1.42 billion while fleet-wide Scope 1 and 2 emissions intensity declined by 36% relative to our 2022 baseline.

CHAPTER 1: GRID-SCALE STORAGE & CORRIDOR EXPANSION
Our engineering division completed three 600 MWh iron-air and lithium-iron-phosphate substations ahead of schedule in Gujarat, Andalusia, and West Texas. By co-locating modular battery banks directly alongside high-voltage substations, curtailment losses fell from 11.4% to 2.8% during peak summer afternoon ramps.
Pull Quote: "Storage is no longer an accessory to renewable generation—it is the backbone of sovereign grid reliability."

CHAPTER 2: CAPITAL ALLOCATION & FINANCIAL DISCIPLINE
Capital expenditure totaled $2.15 billion in FY2026, funded through 64% green project finance bonds and 36% internal operating cash flow. Return on invested capital expanded to 13.8%, supported by 18-year inflation-indexed power purchase agreements with industrial data-center and steelmaking partners.

KEY PERFORMANCE METRICS (FOR INFOGRAPHIC):
- Solar & Wind Capacity: 74% of fleet
- Utility Battery Storage: 62% YoY growth
- Grid Uptime Reliability: 99.4%
- Scope 1 & 2 Carbon Reduction: 36% vs baseline
- Green Bond Financing Share: 64%
- Regional Output Mix: West India 38%, Iberia 27%, North America 24%, Nordics 11%

CHAPTER 3: 2027–2030 STRATEGIC OUTLOOK
Over the next 48 months, Meridian will deploy $6.4 billion across offshore wind interconnects, AI-dispatched virtual power plants, and green ammonia electrolyzer hubs. By 2030, our portfolio targets 18 GW of firm zero-carbon capacity delivering 24/7 hourly-matched clean power.`;

/* files read here: plain text in this browser; Word, RTF and PDF through the manuscript import (Word and RTF read on
   the server, a PDF in this browser) */
const ACCEPT = '.txt,.md,.csv,.json,.docx,.rtf,.pdf';
const READ_ON_SERVER = /\.(docx|rtf|pdf)$/i;

function n(v: number): string {
  return v.toLocaleString('en-IN');
}
function plural(v: number, one: string, many = `${one}s`): string {
  return `${n(v)} ${v === 1 ? one : many}`;
}

export const AiAutoFlowModal: React.FC<AiAutoFlowModalProps> = ({ project, canDesign, onApplyFlowedProject, onClose }) => {
  const fonts = useFontsVersion();
  const [rawData, setRawData] = useState('');
  const [preserveExactText, setPreserveExactText] = useState(true);
  const [imageMode, setImageMode] = useState<'placeholders' | 'keep_photos'>('keep_photos');
  const [autoExtendPages, setAutoExtendPages] = useState(true);
  const [updateDocumentTitle, setUpdateDocumentTitle] = useState(false);
  /* the cover's words are never written unless asked for (Books batch 2: off by default) */
  const [fillCover, setFillCover] = useState(false);

  const [loading, setLoading] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<AutoFlowPlan | null>(null);
  /* what was sent with the plan: by reference its blocks (the words placed are theirs, exactly), else the words to
     compare with what is placed; and the rest of the text, not sent in this pass */
  const [sent, setSent] = useState<{ mode: 'blocks'; blocks: FlowBlock[]; rest: string } | { mode: 'text'; text: string; rest: string } | null>(null);
  /* the kinds a Word file's own styles gave its paragraphs (headings, subheadings, captions), by their words */
  const [knownKinds, setKnownKinds] = useState<Map<string, BlockKind>>(() => new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, loading]);

  const placeholders = useMemo(() => collectPlaceholderTexts(project, BUILTIN_BOOK_TEMPLATES), [project.masterPages, project.designSystem]);
  const layoutSchema = useMemo(() => {
    void fonts;
    return extractLayoutSchemaForAutoFlow(project, { placeholders, includeCover: fillCover });
  }, [project, placeholders, fonts, fillCover]);
  const budget = useMemo(() => schemaWithinBudget(layoutSchema), [layoutSchema]);

  const layoutCounts = useMemo(() => {
    let textFrames = 0;
    let imageFrames = 0;
    let infographicFrames = 0;
    let capacity = 0;
    layoutSchema.forEach((p) => {
      textFrames += p.textFrames.length;
      imageFrames += p.imageFrames.length;
      infographicFrames += p.infographicFrames.length;
      p.textFrames.forEach((f) => {
        if (!f.hasWords) capacity += f.approxWords;
      });
    });
    return { pages: layoutSchema.length, textFrames, imageFrames, infographicFrames, capacity };
  }, [layoutSchema]);

  const wordCount = useMemo(() => wordsIn(rawData), [rawData]);
  /* one pass: by reference about 12,000 words in whole paragraphs; when ETB2B AI may rewrite, about 3,000 */
  const blocks = useMemo(() => flowBlocksOf(rawData, knownKinds), [rawData, knownKinds]);
  const blockPass = useMemo(() => blocksPass(blocks), [blocks]);
  const textPass = useMemo(() => firstPass(rawData, TEXT_PASS_WORDS), [rawData]);
  const pass = preserveExactText ? { words: blockPass.words, restWords: blockPass.restWords } : { words: textPass.words, restWords: textPass.restWords };
  /* a plan made one way is not shown under the other */
  const setExactWords = (on: boolean) => {
    setPreserveExactText(on);
    setPlan(null);
    setSent(null);
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReading(true);
    setError(null);
    const chunks: string[] = [];
    try {
      const kinds = new Map<string, BlockKind>();
      for (const f of Array.from(files)) {
        let txt: string;
        if (READ_ON_SERVER.test(f.name)) {
          const read = await uploadManuscript(f);
          txt = read.rawText;
          /* the kinds the import read (a Word file's from its styles), kept for the blocks */
          (read.sections || []).forEach((sec) => {
            if (sec.body && ['heading', 'subheading', 'body', 'caption', 'quote'].includes(sec.kind)) kinds.set(kindKey(sec.body), sec.kind as BlockKind);
          });
        } else txt = await f.text();
        if (String(txt || '').trim()) chunks.push(String(txt).trim());
      }
      if (kinds.size) setKnownKinds((prev) => new Map([...prev, ...kinds]));
      if (!chunks.length) setError('No text was found in that file.');
      else setRawData((prev) => (prev.trim() ? `${prev.trim()}\n\n${chunks.join('\n\n')}` : chunks.join('\n\n')));
    } catch (err) {
      setError(errorText(err, 'The file could not be read. Please try again.'));
    } finally {
      setReading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAnalyzeAndMap = async () => {
    if (!rawData.trim()) {
      setError('Paste your text first, or upload a Word, PDF, RTF or text file.');
      return;
    }
    setLoading(true);
    setError(null);
    setPlan(null);
    setSent(null);
    try {
      if (preserveExactText) {
        const result = await requestAiAutoFlowPlan({
          blocks: blocksForRequest(blockPass.blocks),
          preserveExactText: true,
          autoExtendPages,
          projectTitle: project.name,
          pagesSchema: budget.pages,
        });
        setPlan(result);
        setSent({ mode: 'blocks', blocks: blockPass.blocks, rest: textOfBlocks(blockPass.rest) });
      } else {
        const result = await requestAiAutoFlowPlan({
          rawData: textPass.text,
          preserveExactText: false,
          autoExtendPages,
          projectTitle: project.name,
          pagesSchema: budget.pages,
        });
        setPlan(result);
        setSent({ mode: 'text', text: textPass.text, rest: textPass.rest });
      }
    } catch (err) {
      setError(autoFlowErrorText(err, 'Auto-Flow could not make a plan. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  /* the book after the plan, measured with the real fonts: recomputed when an option changes */
  const result = useMemo(() => {
    void fonts;
    if (!plan || !sent) return null;
    return planAutoFlow(project, autoExtendPages ? plan : { ...plan, additionalPages: [] }, {
      imageMode,
      updateDocumentTitle,
      includeCover: fillCover,
      keepFrameNames: !canDesign,
      ...(sent.mode === 'blocks' ? { blocks: sent.blocks } : { sourceText: sent.text }),
      unsentText: sent.rest,
      placeholders,
      fit: fitTextToFrame,
    });
  }, [plan, sent, project, imageMode, updateDocumentTitle, fillCover, canDesign, placeholders, autoExtendPages, fonts]);

  /* the guard's own question, asked first: a Content editor's flow must leave the design as it is */
  const refusal = useMemo(() => (result && !canDesign ? designChanges(project, result.project) : []), [result, canDesign, project]);

  const handleCommitFlow = () => {
    if (!result || refusal.length) return;
    onApplyFlowedProject(result.project);
    onClose();
  };

  const ds = project.designSystem;
  const charts = plan ? [...plan.infographicUpdates, ...(autoExtendPages ? plan.additionalPages.filter((p) => p.infographic).map((p) => p.infographic!) : [])] : [];
  const flowedPreview = result
    ? result.project.pages.flatMap((p, i) =>
        p.elements
          .filter((el) => el.type === 'text' && el.contentSectionId && result.project.contentSections.some((s) => s.id === el.contentSectionId && !project.contentSections.some((o) => o.id === s.id)))
          .map((el) => ({ key: `${p.id}_${el.id}`, where: `Page ${i + 1} · ${el.name || 'Text frame'}`, text: el.text || '' }))
      )
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="autoflow-title">
      <div className="w-full max-w-6xl h-[88vh] bg-[#18181B] border border-white/[0.1] rounded-lg flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-[#C6A26B]/15 border border-[#C6A26B]/40 text-[#C6A26B] flex items-center justify-center shrink-0">
              <Wand2 className="w-4 h-4" />
            </div>
            <div>
              <h2 id="autoflow-title" className="font-display text-lg font-medium text-[#F4F1EA]">
                Auto-Flow Data
              </h2>
              <p className="text-[11px] text-[#98958D] max-w-3xl">
                Paste or upload your text once. ETB2B AI says which of the book's frames each part goes into; no frame moves and no font or colour
                changes. You see what it will do, measured with the book's fonts, before anything changes.
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 text-[#98958D] hover:text-white rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT: the text and the options */}
          <div className="lg:col-span-6 border-r border-white/[0.08] p-5 flex flex-col gap-3.5 overflow-y-auto bg-[#141417]">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#ECEAE4]">1. Your text (manuscript, report notes, tables, figures)</div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setRawData(SAMPLE_USER_DATA)}
                  className="px-2 py-1 text-[11px] bg-[#222228] hover:bg-[#2C2C34] text-[#D7D4CC] rounded cursor-pointer"
                >
                  Load sample text
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={reading}
                  className="px-2 py-1 text-[11px] bg-[#222228] hover:bg-[#2C2C34] text-[#E6CFA5] border border-[#C6A26B]/30 rounded flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {reading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                  <span>{reading ? 'Reading…' : 'Upload Word, PDF, RTF or text'}</span>
                </button>
                <input ref={fileInputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => void handleFileUpload(e.target.files)} />
              </div>
            </div>

            <textarea
              value={rawData}
              onChange={(e) => setRawData(e.target.value)}
              aria-label="Your text"
              placeholder={'Paste the whole text here: headings, paragraphs, quotes, captions and figures.\n\nETB2B AI puts each part into a frame of the right kind in this book, without moving any frame or changing the type.'}
              className="flex-1 min-h-[220px] w-full bg-[#101013] border border-white/[0.1] rounded-md p-3.5 text-xs text-[#ECEAE4] leading-relaxed placeholder-[#66635C] focus:outline-none focus:border-[#C6A26B]/60 resize-none"
            />

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#8F8C84] gap-3">
              <span>{plural(wordCount, 'word')}</span>
              <span>
                {layoutCounts.pages} pages · {layoutCounts.textFrames} text frames (about {n(layoutCounts.capacity)} words free) · {layoutCounts.imageFrames} photo frames ·{' '}
                {layoutCounts.infographicFrames} charts
              </span>
            </div>

            {pass.restWords > 0 && (
              <div className="p-2.5 bg-[#2A2418] border border-[#C6A26B]/40 rounded text-[11px] text-[#EAD9B8] flex gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C6A26B]" />
                <span>
                  {preserveExactText
                    ? `This is more than one Auto-Flow places (about ${n(ONE_PASS_WORDS)} words). The first ${plural(pass.words, 'word')} go in this pass, ending with a whole paragraph; the other ${plural(pass.restWords, 'word')} stay in the manuscript as not placed, for Pour manuscript or another Auto-Flow.`
                    : `When ETB2B AI may rewrite, one pass takes about ${n(TEXT_PASS_WORDS)} words. The first ${plural(pass.words, 'word')} go in this pass; the other ${plural(pass.restWords, 'word')} will need another pass (they stay in the manuscript as not placed). Tick "Keep my exact words" to place up to about ${n(ONE_PASS_WORDS)} words at once.`}
                </span>
              </div>
            )}
            {budget.omitted > 0 && (
              <div className="p-2.5 bg-[#2A2418] border border-[#C6A26B]/40 rounded text-[11px] text-[#EAD9B8] flex gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C6A26B]" />
                <span>
                  This book has more frames than ETB2B AI reads at once: the frames of the first {budget.pages.length} of {layoutCounts.pages} pages are sent.
                  {autoExtendPages ? ' Text that does not fit them goes on new pages.' : ''}
                </span>
              </div>
            )}
            {!autoExtendPages && wordCount > layoutCounts.capacity && layoutCounts.capacity > 0 && (
              <div className="p-2.5 bg-[#2A2418] border border-[#C6A26B]/40 rounded text-[11px] text-[#EAD9B8]">
                About {n(wordCount)} words for about {n(layoutCounts.capacity)} words of free frames: some text will not fit. Turn on "Add pages" or flow it in parts.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.08]">
              <label className="p-2.5 bg-[#19191E] border border-white/[0.07] rounded flex items-start gap-2 cursor-pointer">
                <input type="checkbox" checked={preserveExactText} onChange={(e) => setExactWords(e.target.checked)} className="mt-0.5 accent-[#C6A26B]" />
                <div>
                  <div className="text-[11px] font-medium text-[#ECEAE4]">Keep my exact words</div>
                  <div className="text-[11px] text-[#8F8C84]">
                    ETB2B AI only says where each paragraph goes; your words and figures go in exactly as written. Untick to let it tighten or rewrite (about{' '}
                    {n(TEXT_PASS_WORDS)} words at a time).
                  </div>
                </div>
              </label>

              <label className="p-2.5 bg-[#19191E] border border-white/[0.07] rounded flex items-start gap-2 cursor-pointer">
                <input type="checkbox" checked={autoExtendPages} onChange={(e) => setAutoExtendPages(e.target.checked)} className="mt-0.5 accent-[#C6A26B]" />
                <div>
                  <div className="text-[11px] font-medium text-[#ECEAE4]">Add pages when the frames run out</div>
                  <div className="text-[11px] text-[#8F8C84]">Copies of the book's own text pages, before the back cover, two at a time.</div>
                </div>
              </label>

              <div className="p-2.5 bg-[#19191E] border border-white/[0.07] rounded space-y-1.5">
                <label htmlFor="autoflow-photos" className="text-[11px] font-medium text-[#ECEAE4] block">
                  Photos
                </label>
                <select
                  id="autoflow-photos"
                  value={imageMode}
                  onChange={(e) => setImageMode(e.target.value as 'placeholders' | 'keep_photos')}
                  className="w-full bg-[#121214] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-[#ECEAE4]"
                >
                  <option value="keep_photos">Keep every photo (empty frames get a photo brief)</option>
                  <option value="placeholders">Take out the photos it names, to show the photo brief</option>
                </select>
              </div>

              <label className="p-2.5 bg-[#19191E] border border-white/[0.07] rounded flex items-start gap-2 cursor-pointer">
                <input type="checkbox" checked={updateDocumentTitle} onChange={(e) => setUpdateDocumentTitle(e.target.checked)} className="mt-0.5 accent-[#C6A26B]" />
                <div>
                  <div className="text-[11px] font-medium text-[#ECEAE4]">Name the book from the text</div>
                  <div className="text-[11px] text-[#8F8C84]">The title and subtitle in your text become the book's name.</div>
                </div>
              </label>

              {project.cover && (
                <label className="p-2.5 bg-[#19191E] border border-white/[0.07] rounded flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" checked={fillCover} onChange={(e) => setFillCover(e.target.checked)} className="mt-0.5 accent-[#C6A26B]" />
                  <div>
                    <div className="text-[11px] font-medium text-[#ECEAE4]">Also fill the cover text</div>
                    <div className="text-[11px] text-[#8F8C84]">
                      Off: the cover stays as it is. On: the cover's title, subtitle and back-cover words can come from your text too
                      (its photos and layout stay).
                    </div>
                  </div>
                </label>
              )}
            </div>

            {error && (
              <div role="alert" className="p-2.5 bg-[#2B1B19] border border-[#D94F3D]/50 rounded text-xs text-[#F5CFC7]">
                {error}
              </div>
            )}

            <button
              onClick={() => void handleAnalyzeAndMap()}
              disabled={loading || reading || !rawData.trim()}
              className="w-full py-2.5 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-45 text-[#121214] text-xs font-semibold rounded flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{loading ? 'ETB2B AI is placing your text…' : plan ? 'Make a new plan' : 'Make the plan'}</span>
            </button>
          </div>

          {/* RIGHT: the book's frames, then the preview */}
          <div className="lg:col-span-6 p-5 flex flex-col gap-4 overflow-y-auto bg-[#18181B]" aria-live="polite">
            {!result ? (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-semibold text-[#ECEAE4]">2. The book's frames</div>
                  <p className="text-[11px] text-[#8F8C84] mt-0.5">
                    The frames of <span className="text-[#ECEAE4]">{project.name}</span> your text can go into. Running heads and page numbers are never written.
                  </p>
                </div>
                <div className="space-y-2">
                  {layoutSchema.map((pg) => (
                    <div key={pg.pageId} className="p-3 bg-[#121214] border border-white/[0.06] rounded flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#ECEAE4] truncate">
                          Page {pg.pageNumber} · {pg.label}
                        </div>
                        <div className="text-[11px] text-[#8F8C84] mt-0.5 font-mono-tabular">
                          {pg.textFrames.length} text ({pg.textFrames.filter((f) => !f.hasWords).length} free) · {pg.imageFrames.length} photo ·{' '}
                          {pg.infographicFrames.length} chart
                        </div>
                      </div>
                      <span className="text-[11px] text-[#C6A26B] font-mono-tabular shrink-0">{pg.role.replace(/_/g, ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`p-3.5 rounded-md space-y-1 border ${
                    result.wordsNotPlaced || result.overflows.length ? 'bg-[#2A2418] border-[#C6A26B]/40' : 'bg-[#1D271E] border-[#6AA87E]/40'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#ECEAE4]">
                    <CheckCircle2 className="w-4 h-4 text-[#7BC28E]" />
                    <span>The plan, before anything changes</span>
                  </div>
                  <p className="text-[11px] text-[#D7D4CC]">{result.summary}.</p>
                  {plan?.summary && <p className="text-[11px] text-[#98958D]">ETB2B AI: {plan.summary}</p>}
                </div>

                {refusal.length > 0 && (
                  <div role="alert" className="p-3 bg-[#2B1B19] border border-[#D94F3D]/50 rounded text-[11px] text-[#F5CFC7]">
                    This flow would change the design ({refusal[0].replace(/[.\s]+$/, '')}), and only a Designer can do that.
                    {autoExtendPages ? ' Turn off "Add pages when the frames run out", or ask a Designer to add the pages it needs.' : ' Ask a Designer to add the frames it needs.'}
                  </div>
                )}

                <div className="grid grid-cols-4 gap-2 font-mono-tabular">
                  <div className="p-2.5 bg-[#121214] border border-white/[0.06] rounded">
                    <div className="text-[11px] text-[#8F8C84] flex items-center gap-1">
                      <FileText className="w-3 h-3 text-[#C6A26B]" /> Text
                    </div>
                    <div className="text-sm text-[#ECEAE4] font-medium mt-0.5">{plural(result.framesFilled, 'frame')}</div>
                  </div>
                  <div className="p-2.5 bg-[#121214] border border-white/[0.06] rounded">
                    <div className="text-[11px] text-[#8F8C84] flex items-center gap-1">
                      <ImageIcon className="w-3 h-3 text-[#C6A26B]" /> Photos
                    </div>
                    <div className="text-sm text-[#ECEAE4] font-medium mt-0.5">{result.photosCleared ? `${n(result.photosCleared)} out` : 'kept'}</div>
                  </div>
                  <div className="p-2.5 bg-[#121214] border border-white/[0.06] rounded">
                    <div className="text-[11px] text-[#8F8C84] flex items-center gap-1">
                      <BarChart3 className="w-3 h-3 text-[#C6A26B]" /> Charts
                    </div>
                    <div className="text-sm text-[#ECEAE4] font-medium mt-0.5">{n(result.chartsFilled)}</div>
                  </div>
                  <div className="p-2.5 bg-[#121214] border border-white/[0.06] rounded">
                    <div className="text-[11px] text-[#8F8C84] flex items-center gap-1">
                      <Layers className="w-3 h-3 text-[#C6A26B]" /> New pages
                    </div>
                    <div className="text-sm text-[#ECEAE4] font-medium mt-0.5">+{n(result.pagesAdded)}</div>
                  </div>
                </div>

                {result.wordsNotPlaced > 0 && (
                  <div className="p-3 bg-[#2A2418] border border-[#C6A26B]/40 rounded space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#EAD9B8]">{plural(result.wordsNotPlaced, 'word')} not placed</div>
                    <div className="text-[11px] text-[#D9C8A6]">
                      They stay in the manuscript as "Not placed by Auto-Flow", so nothing is lost: pour them with Pour manuscript, or flow them again.
                    </div>
                    <div className="text-[11px] text-[#A8A196] line-clamp-3 whitespace-pre-line">{result.notPlacedText.slice(0, 400)}</div>
                  </div>
                )}
                {result.wordsNotPlaced === 0 && sent?.mode === 'blocks' && result.wordsGiven > 0 && (
                  <div className="text-[11px] text-[#A8C9B0]">
                    Every word you gave is on a page{result.smallDifferences ? ` (${plural(result.smallDifferences, 'word')} differ here and there, such as labels like "TITLE:")` : ''}.
                  </div>
                )}

                {result.overflows.length > 0 && (
                  <div className="p-3 bg-[#2B1B19] border border-[#D94F3D]/45 rounded space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#F5CFC7]">
                      {plural(result.overflows.length, 'frame')} with words that don't fit (measured with the book's fonts)
                    </div>
                    <ul className="space-y-0.5">
                      {result.overflows.slice(0, 8).map((o) => (
                        <li key={o.elementId} className="text-[11px] text-[#E8BDB4]">
                          Page {o.pageNumber} · {o.elementName}: {plural(o.overflowWords, 'word')} don't fit
                        </li>
                      ))}
                      {result.overflows.length > 8 && <li className="text-[11px] text-[#E8BDB4]">and {n(result.overflows.length - 8)} more</li>}
                    </ul>
                    <div className="text-[11px] text-[#D7ACA3]">After applying, select a frame to shrink, tighten, continue on the next page or shorten it.</div>
                  </div>
                )}

                {result.pagesAdded > 0 && (
                  <div className="p-3 bg-[#121214] border border-[#C6A26B]/25 rounded text-[11px] text-[#D7D4CC] space-y-1">
                    <div>
                      {plural(result.pagesAdded, 'page')} added before the back cover (page{result.pagesAdded === 1 ? ` ${result.firstAddedPageNumber}` : `s ${result.firstAddedPageNumber}–${result.firstAddedPageNumber + result.pagesAdded - 1}`}),
                      copies of the book's own text pages with their master pages.
                      {result.emptyPagesAdded ? ' The last one is empty: pages are added two at a time so every later page stays on its side.' : ''}
                    </div>
                    {result.photoFramesToFill > 0 && (
                      <div className="text-[#C6A26B]">
                        {result.photoFramesToFill === 1
                          ? 'One photo frame on them is waiting for a photo (it says which photo it needs).'
                          : `${n(result.photoFramesToFill)} photo frames on them are waiting for photos (each says which photo it needs).`}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 bg-[#121214] border border-white/[0.06] rounded text-[11px] text-[#D7D4CC] space-y-1">
                  {imageMode === 'placeholders' ? (
                    <div>
                      {result.photosCleared
                        ? `${plural(result.photosCleared, 'photo')} will be taken out of the frames ETB2B AI named, to show the photo brief instead. Print needs a photo in them again.`
                        : 'No photo is taken out: ETB2B AI named no frame with a photo in it.'}{' '}
                      Photos it did not name stay.
                    </div>
                  ) : (
                    <div>No photo changes.{result.photoBriefs ? ` ${plural(result.photoBriefs, 'empty photo frame')} get a photo brief.` : ''}</div>
                  )}
                  {result.framesCleared > 0 && <div>Sample words are taken out of {plural(result.framesCleared, 'frame')} on the pages it writes on, so they don't print.</div>}
                  {result.captionsPlaced > 0 && <div>{plural(result.captionsPlaced, 'caption')} from your text go into the caption frame beside the photo.</div>}
                  {result.captionsNotPlaced > 0 && <div>{plural(result.captionsNotPlaced, 'caption')} had no caption frame beside the photo, so they are not placed.</div>}
                  {result.furnitureSkipped > 0 && <div>{plural(result.furnitureSkipped, 'change')} to running heads or page numbers set aside: they are never written.</div>}
                  <div>{plural(result.sectionsAdded, 'manuscript section')} added, each linked to its frames; your manuscript and chapters stay.</div>
                </div>

                {charts.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider text-[#C6A26B]">Charts</div>
                    {charts.map((inf, idx) => (
                      <div key={idx} className="p-2.5 bg-[#121214] border border-white/[0.08] rounded space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#ECEAE4]">{inf.title}</span>
                          <span className="font-mono-tabular text-[11px] text-[#8F8C84]">
                            {inf.variant.replace(/_/g, ' ')} · {plural(inf.items.length, 'row')}
                          </span>
                        </div>
                        <div
                          className="w-full aspect-[16/9] rounded-sm overflow-hidden"
                          dangerouslySetInnerHTML={{
                            __html: renderInfographicToSvgString(
                              {
                                templateId: `prev_${idx}`,
                                variant: inf.variant,
                                title: inf.title,
                                subtitle: inf.subtitle,
                                categoryLabel: inf.categoryLabel || '',
                                sourceNote: inf.sourceNote || '',
                                fontFamily: ds.typography.captionFont,
                                backgroundColor: ds.colors.surface,
                                textColor: ds.colors.ink,
                                accentColor: ds.colors.primaryAccent,
                                secondaryColor: ds.colors.secondaryAccent,
                                items: inf.items.map((it, i) => ({ id: `p_it_${i}`, ...it })),
                                showLegend: true,
                                showValues: true,
                              },
                              520,
                              292
                            ),
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {flowedPreview.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#8F8C84]">The text, frame by frame ({n(flowedPreview.length)})</div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {flowedPreview.slice(0, 40).map((tu) => (
                        <div key={tu.key} className="p-2 bg-[#121214] border border-white/[0.06] rounded">
                          <div className="text-[11px] text-[#C6A26B]">{tu.where}</div>
                          <div className="text-[11px] text-[#D7D4CC] line-clamp-2">{tu.text}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between gap-3">
          <div className="text-[11px] text-[#8F8C84]">
            {result ? 'Applying is one change: Undo (Ctrl+Z) takes all of it back.' : 'Nothing changes in the book until you apply the plan.'}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-3.5 py-1.5 text-xs text-[#A19E95] hover:text-white cursor-pointer">
              Cancel
            </button>
            <button
              onClick={handleCommitFlow}
              disabled={!result || refusal.length > 0 || loading}
              className="px-4 py-1.5 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-35 text-[#121214] text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Apply to the book</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
