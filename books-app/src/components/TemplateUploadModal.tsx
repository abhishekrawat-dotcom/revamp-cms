import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BookPage,
  BookProject,
  ContentSection,
  DesignSystem,
  ImageAsset,
  PageDimensions,
  PageOrientation,
  TemplateAnalysisReport,
} from '../types/bookstudio';
import { analyzeUploadedTemplates } from '../services/aiService';
import { apiGet, errorText, imageForAi } from '../services/api';
import { parseIdmlFile, uploadImageAssets, uploadManuscript } from '../services/storageService';
import { createDefaultMasterPages } from '../data/sampleProject';
import { CURATED_IMAGE_ASSETS, EDITORIAL_PHOTOS } from '../data/curatedAssets';
import { inferOrientation } from '../engines/dimensionEngine';
import { loadGoogleFont } from '../engines/fontEngine';
import { COLOUR_LABELS, normaliseHex } from '../engines/designSystemApply';
import {
  IDML_WHOLE_MAX_BYTES,
  MAX_REFERENCE_FILE_BYTES,
  MAX_REFERENCE_PICTURES,
  PDF_PAGES_FOR_AI,
  PDF_WHOLE_MAX_BYTES,
  PDF_WHOLE_MAX_PAGES,
  readReferencePdf,
  referencePdfErrorCode,
  sizeMb,
  tooLargeText
} from '../engines/referencePages';
import {
  applyMeasurements,
  measurementForAi,
  measurementSummary,
  mmText,
  pct,
  type GoogleFamily,
  type MeasuredMarks,
  type PdfMeasurement,
  type TypeRole,
} from '../engines/pdfMeasure';

interface TemplateUploadModalProps {
  onClose: () => void;
  onCreateProjectFromApprovedReport: (project: BookProject) => void;
}

/* ======================================================================================================================
   Shared with MatchReferenceModal (Books Phase 6): the reference upload + ETB2B AI analysis, and the editable review of
   the design system it found.
   ==================================================================================================================== */

export interface UploadedRefFile {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl?: string;
  /** the PDF this came from (a PDF sent whole, or one of its pages), for its measurement */
  sourceId?: string;
}

/** the report's typography, with the two sizes the review lets the Designer set beyond the AI's four */
export type ReviewTypography = TemplateAnalysisReport['typography'] & { quoteSizePt?: number; numericalSizePt?: number };

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

/** loads the six fonts a report names, so the review shows each in its real font */
export function loadReportFonts(report: TemplateAnalysisReport | null | undefined): void {
  const t = report?.typography;
  if (!t) return;
  [t.displayFont, t.headingFont, t.bodyFont, t.captionFont, t.quoteFont, t.numericalFont].forEach((f) => {
    if (f && String(f).trim()) void loadGoogleFont(String(f));
  });
}

/* the whole Google Fonts list (GET /api/books/fonts), asked once, to tell a PDF's Google fonts from the rest; without
   it (slow or unavailable) the editor's own list is used (readReferencePdf waits for it at most 3 s, while it reads) */
let googleFontsAsked: Promise<GoogleFamily[] | null> | null = null;
function googleFontList(): Promise<GoogleFamily[] | null> {
  if (!googleFontsAsked) {
    googleFontsAsked = apiGet<{ items?: Array<{ family?: string; category?: string }> }>('/fonts')
      .then((r) => {
        const items = (r?.items || []).filter((f) => f && typeof f.family === 'string').map((f) => ({ family: String(f.family), category: f.category }));
        if (!items.length) googleFontsAsked = null;
        return items.length ? items : null;
      })
      .catch(() => {
        googleFontsAsked = null;
        return null;
      });
  }
  return googleFontsAsked;
}

let sourceSeq = 0;

/** the reference pages a person has chosen (JPG, PNG, PDF, IDML) and the ETB2B AI analysis of them */
export function useReferenceAnalysis(setErrorMsg: (msg: string | null) => void) {
  const [templateFiles, setTemplateFiles] = useState<UploadedRefFile[]>([]);
  const [idmlMetadata, setIdmlMetadata] = useState<Record<string, unknown> | null>(null);
  const [inddNotice, setInddNotice] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  /** the file being read in the browser ("Reading X.pdf: page 3 of 8"), null when none */
  const [reading, setReading] = useState<string | null>(null);
  /** what was measured from each PDF chosen (engines/pdfMeasure.ts), and what the last analysis took from it */
  const [measurements, setMeasurements] = useState<Array<PdfMeasurement & { sourceId: string }>>([]);
  const [measuredMarks, setMeasuredMarks] = useState<MeasuredMarks | null>(null);
  const previews = useRef<string[]>([]);
  /** the files chosen so far, for the size and picture count of the next choice */
  const filesRef = useRef<UploadedRefFile[]>([]);
  useEffect(() => {
    filesRef.current = templateFiles;
  }, [templateFiles]);

  useEffect(
    () => () => {
      previews.current.forEach((u) => URL.revokeObjectURL(u));
    },
    []
  );

  const handleTemplateFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setInddNotice(null);

    const nextRefs: UploadedRefFile[] = [];
    const nextMeasured: Array<PdfMeasurement & { sourceId: string }> = [];
    /* what this choice read, said together (a notice from an IDML in the same choice is kept) */
    const addNotice = (text: string) => setInddNotice((prev) => (prev ? `${prev} ${text}` : text));
    const chosen = () => [...filesRef.current, ...nextRefs];
    const bytesOf = (list: UploadedRefFile[]) => list.reduce((n, f) => n + Math.floor((f.base64.length * 3) / 4), 0);
    const picturesOf = (list: UploadedRefFile[]) => list.filter((f) => f.mimeType.startsWith('image/')).length;
    const picked = Array.from(files);
    e.target.value = '';
    for (const file of picked) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (file.size > MAX_REFERENCE_FILE_BYTES) {
        setErrorMsg(tooLargeText(file.name, file.size));
        continue;
      }
      if (ext === 'indd' || ext === 'idml') {
        try {
          // a large IDML is cut down here first (engines/referencePages.ts slimIdml): say so, and hold the buttons
          if (file.size > IDML_WHOLE_MAX_BYTES) setReading(`Reading ${file.name} (${sizeMb(file.size)})…`);
          let data: Awaited<ReturnType<typeof parseIdmlFile>>;
          try {
            data = await parseIdmlFile(file);
          } finally {
            setReading(null);
          }
          if (data.isNativeIndd) {
            setInddNotice(data.guidance || 'InDesign (.indd) files cannot be read here. Export an .idml or PDF spreads from InDesign and upload those.');
          } else if (data.idml) {
            const meta = data.idml;
            setIdmlMetadata(meta as unknown as Record<string, unknown>);
            setInddNotice(
              `Read ${file.name}: ${meta.widthMm} × ${meta.heightMm} mm, ${meta.pageCount || meta.spreadCount} ${meta.pageCount ? 'pages' : 'spreads'}, ` +
                `${meta.columns} column${meta.columns === 1 ? '' : 's'}, ${meta.detectedFonts.length} font${meta.detectedFonts.length === 1 ? '' : 's'}` +
                (meta.detectedFonts.length ? ` (${meta.detectedFonts.slice(0, 4).join(', ')}${meta.detectedFonts.length > 4 ? '…' : ''})` : '') +
                `, ${meta.detectedColors.length} colour${meta.detectedColors.length === 1 ? '' : 's'}.`
            );
          }
        } catch (err) {
          setErrorMsg(errorText(err, `${file.name} could not be read.`));
        }
        continue;
      }

      try {
        if (file.type === 'application/pdf' || ext === 'pdf') {
          // Every PDF is opened here and measured (its page size, fonts and colours: engines/pdfMeasure.ts). One that fits
          // with what is already chosen and has at most PDF_WHOLE_MAX_PAGES pages goes whole; a longer or larger one (up
          // to 500 MB) goes as a few of its pages, spread across it, drawn as pictures (engines/referencePages.ts).
          const fitsWhole = file.size <= PDF_WHOLE_MAX_BYTES && bytesOf(chosen()) + file.size <= PDF_WHOLE_MAX_BYTES;
          const room = MAX_REFERENCE_PICTURES - picturesOf(chosen());
          const sourceId = `ref_${Date.now()}_${++sourceSeq}`;
          const what = `${file.name} (${sizeMb(file.size)})`;
          setReading(`Reading ${what}…`);
          try {
            let read: Awaited<ReturnType<typeof readReferencePdf>>;
            try {
              read = await readReferencePdf(file, {
                mayGoWhole: fitsWhole,
                want: Math.min(PDF_PAGES_FOR_AI, room),
                googleFonts: googleFontList(),
                onProgress: (done, total, stage) =>
                  setReading(
                    stage === 'measure'
                      ? `Measuring ${what}: page ${Math.min(done + 1, total)} of the ${total} read for its size, fonts and colours…`
                      : `Reading ${what}: page ${Math.min(done + 1, total)} of the ${total} ETB2B AI will look at…`
                  ),
              });
            } catch (err) {
              // a small PDF this browser cannot open still goes whole, as before, unmeasured (not one with a password)
              const code = referencePdfErrorCode(err);
              if (!fitsWhole || (code !== 'no-reader' && code !== 'unreadable')) throw err;
              nextRefs.push({ name: file.name, mimeType: 'application/pdf', base64: await readFileAsBase64(file), sourceId });
              addNotice(`${file.name} could not be measured in this browser; ETB2B AI will read the whole PDF and work out its size, fonts and colours from the pages.`);
              continue;
            }
            if (read.mode === 'whole') {
              nextRefs.push({ name: file.name, mimeType: 'application/pdf', base64: await readFileAsBase64(file), previewUrl: read.thumbnailUrl, sourceId });
              addNotice(`Read ${file.name} (${read.pageCount} page${read.pageCount === 1 ? '' : 's'}); ETB2B AI will read the whole PDF. ${measurementSummary(read.measurement)}`);
            } else {
              nextRefs.push(...read.pages.map((p) => ({ ...p, sourceId })));
              addNotice(
                (read.pageCount > read.pages.length
                  ? `${file.name} has ${read.pageCount} pages. ETB2B AI will look at ${read.pages.length} of them, spread from the first page to the last.`
                  : `Read all ${read.pageCount} page${read.pageCount === 1 ? '' : 's'} of ${file.name}.`) + ` ${measurementSummary(read.measurement)}`
              );
            }
            nextMeasured.push({ ...read.measurement, sourceId });
          } finally {
            setReading(null);
          }
        } else if (file.type.startsWith('image/')) {
          if (picturesOf(chosen()) >= MAX_REFERENCE_PICTURES) {
            setErrorMsg(`ETB2B AI looks at up to ${MAX_REFERENCE_PICTURES} reference pages at once. Remove some to add ${file.name}.`);
            continue;
          }
          if (file.size > 40 * 1024 * 1024) setReading(`Reading ${file.name} (${sizeMb(file.size)})…`);
          // ETB2B AI looks at a copy at most 1600 px on its long side: enough to read the layout, a fraction of the upload
          const small = await imageForAi(file);
          const previewUrl = URL.createObjectURL(file);
          previews.current.push(previewUrl);
          nextRefs.push({ name: file.name, mimeType: small.mimeType, base64: small.base64, previewUrl });
          setReading(null);
        } else {
          setErrorMsg(`${file.name} is not a JPG, PNG, WebP, PDF or IDML file.`);
        }
      } catch (err) {
        setReading(null);
        setErrorMsg(errorText(err, `${file.name} could not be read.`));
      }
    }

    filesRef.current = chosen();
    setTemplateFiles((prev) => [...prev, ...nextRefs]);
    if (nextMeasured.length) setMeasurements((prev) => [...prev, ...nextMeasured]);
  };

  /* a PDF's measurement goes with the last of its pages */
  const removeFile = (idx: number) => {
    const gone = templateFiles[idx];
    const rest = templateFiles.filter((_, i) => i !== idx);
    filesRef.current = rest;
    setTemplateFiles(rest);
    if (gone?.sourceId && !rest.some((f) => f.sourceId === gone.sourceId))
      setMeasurements((prev) => prev.filter((m) => m.sourceId !== gone.sourceId));
  };

  /** the ETB2B AI analysis of the chosen pages; null (with the reason shown) when it cannot run or fails */
  const runAnalysis = async (bookBrief: string): Promise<TemplateAnalysisReport | null> => {
    if (reading) {
      setErrorMsg('Wait until the reference file has been read, then try again.');
      return null;
    }
    if (templateFiles.length === 0 && !idmlMetadata) {
      setErrorMsg('Upload at least one reference page (JPG, PNG, PDF or IDML) first.');
      return null;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const result = await analyzeUploadedTemplates({
        files: templateFiles.map(({ name, mimeType, base64 }) => ({ name, mimeType, base64 })),
        idmlMetadata,
        bookBrief,
        measured: measurements.map(measurementForAi),
      });
      // the measured page size and fonts are put in (ETB2B AI was told them too), and the review marks them
      const { report, marks } = applyMeasurements(result, measurements);
      setMeasuredMarks(marks);
      loadReportFonts(report);
      return report;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ETB2B AI could not read the reference design. Try again, or upload fewer pages.');
      return null;
    } finally {
      setAnalyzing(false);
    }
  };

  return {
    templateFiles,
    idmlMetadata,
    inddNotice,
    analyzing,
    reading,
    measurements,
    measuredMarks,
    handleTemplateFilesSelect,
    removeFile,
    runAnalysis,
  };
}

export type ReferenceAnalysis = ReturnType<typeof useReferenceAnalysis>;

/** the box where reference pages are chosen, with a thumbnail of each */
export const ReferenceUploadBox: React.FC<{ upload: ReferenceAnalysis; title?: string }> = ({
  upload,
  title = '1. Upload Existing Design Template (Required)',
}) => (
  <div className="p-4 bg-[#141417] border border-dashed border-[#C6A26B]/50 rounded-md space-y-3">
    <div className="flex items-center gap-2 text-xs font-medium text-[#ECEAE4]">
      <Layers className="w-4 h-4 text-[#C6A26B]" />
      <span>{title}</span>
    </div>
    <p className="text-[11px] text-[#98958D] leading-relaxed">
      Accepts JPG, JPEG, PNG, PDF spreads, or Adobe InDesign <span className="text-[#ECEAE4]">.IDML</span> packages (with guidance for .INDD export).
      Each file can be up to 500 MB. A PDF's page size, fonts and colours are measured from the file in your browser; a PDF of more than{' '}
      {PDF_WHOLE_MAX_PAGES} pages, or a large one, is read as pages, and ETB2B AI looks at up to {PDF_PAGES_FOR_AI} of them.
    </p>
    <label
      className={`inline-flex items-center gap-2 px-3.5 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded ${
        upload.reading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
      }`}
    >
      <Upload className="w-3.5 h-3.5" />
      <span>Choose Template Spreads / IDML</span>
      <input
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.pdf,.idml,.indd"
        onChange={upload.handleTemplateFilesSelect}
        disabled={!!upload.reading}
        className="hidden"
      />
    </label>

    {upload.reading && (
      <div role="status" className="flex items-center gap-2 text-[11px] text-[#E6CFA5]">
        <span className="w-3 h-3 rounded-full border-2 border-[#C6A26B] border-t-transparent animate-spin" aria-hidden="true" />
        <span>{upload.reading}</span>
      </div>
    )}

    {upload.inddNotice && (
      <div className="p-2.5 bg-[#23211C] border border-[#C6A26B]/35 rounded text-[11px] text-[#E6CFA5]">{upload.inddNotice}</div>
    )}

    {upload.templateFiles.length > 0 && (
      <div className="grid grid-cols-3 gap-2 pt-1">
        {upload.templateFiles.map((tf, idx) => (
          <div key={`${tf.name}_${idx}`} className="bg-[#1E1E22] border border-white/[0.08] rounded p-1.5 space-y-1 relative">
            {tf.previewUrl ? (
              <img
                src={tf.previewUrl}
                alt={tf.mimeType === 'application/pdf' ? `First page of ${tf.name}` : tf.name}
                className={`w-full h-16 rounded-sm ${tf.mimeType === 'application/pdf' ? 'object-contain bg-[#121214]' : 'object-cover'}`}
              />
            ) : (
              <div className="w-full h-16 bg-[#121214] rounded-sm flex items-center justify-center text-[11px] text-[#98958D]">PDF</div>
            )}
            <div className="flex items-center gap-1">
              <div className="flex-1 text-[11px] text-[#D7D4CC] truncate" title={tf.name}>
                {tf.name}
              </div>
              <button
                type="button"
                onClick={() => upload.removeFile(idx)}
                title={`Remove ${tf.name}`}
                aria-label={`Remove ${tf.name}`}
                className="p-0.5 text-[#98958D] hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

/* ---------- the review: every value ETB2B AI found, editable before it is approved ---------- */

const inputCls =
  'bg-[#121214] border border-white/[0.1] rounded px-2 py-1 text-xs text-[#ECEAE4] focus:outline-none focus:border-[#C6A26B]';

/** a hex colour: a picker and the hex typed in; a value that is not a colour is not kept */
const HexField: React.FC<{ label: string; value: string; onChange: (hex: string) => void; onRemove?: () => void }> = ({
  label,
  value,
  onChange,
  onRemove,
}) => {
  const hex = normaliseHex(value);
  const [draft, setDraft] = useState(hex || String(value || ''));
  useEffect(() => setDraft(hex || String(value || '')), [hex, value]);
  // said only once enough has been typed to be a whole code
  const bad = draft.trim().length >= 7 && !normaliseHex(draft);
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={(hex || '#000000').toLowerCase()}
        onChange={(e) => onChange(normaliseHex(e.target.value))}
        aria-label={`${label} colour`}
        className="w-8 h-8 shrink-0 rounded border border-white/15 bg-transparent cursor-pointer"
      />
      <label className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-[11px] text-[#98958D] truncate">{label}</span>
        <input
          type="text"
          value={draft}
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value);
            // a full six-digit code is kept at once; a short one (#abc) when the field is left
            if (/^#?[0-9a-f]{6}$/i.test(e.target.value.trim())) onChange(normaliseHex(e.target.value));
          }}
          onBlur={() => {
            const n = normaliseHex(draft);
            if (n && n !== hex) onChange(n);
            else setDraft(hex || '');
          }}
          placeholder="#RRGGBB"
          aria-invalid={bad}
          className={`${inputCls} w-full font-mono-tabular ${bad ? 'border-[#D94F3D]' : ''}`}
        />
        {bad && <span className="text-[11px] text-[#F5CFC7]">Type a colour like #1C1917.</span>}
      </label>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          title={`Remove ${label}`}
          aria-label={`Remove ${label}`}
          className="p-1 text-[#98958D] hover:text-white cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

const NumField: React.FC<{
  label: string;
  value: number | undefined;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
}> = ({ label, value, onChange, min, max, step = 1 }) => {
  const shown = Number.isFinite(Number(value)) && value !== undefined ? String(Number(value)) : '';
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const inRange = (n: number) => (min === undefined || n >= min) && (max === undefined || n <= max);
  return (
    <label className="text-[11px] text-[#98958D] flex flex-col gap-1">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          // kept while typing only when it is a number in range; anything else is put right when the field is left
          if (e.target.value !== '' && Number.isFinite(n) && inRange(n)) onChange(n);
        }}
        onBlur={() => {
          const n = Number(draft);
          if (draft === '' || !Number.isFinite(n)) {
            setDraft(shown);
            return;
          }
          const c = Math.min(max ?? n, Math.max(min ?? n, n));
          if (c !== Number(value)) onChange(c);
          setDraft(String(c));
        }}
        className={`${inputCls} font-mono-tabular`}
      />
    </label>
  );
};

/** "Measured from the PDF": a value read from the reference PDF itself, not guessed by ETB2B AI */
export const MeasuredBadge: React.FC = () => (
  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#C6A26B]/15 border border-[#C6A26B]/40 text-[11px] text-[#E6CFA5] whitespace-nowrap">
    <Check className="w-3 h-3" aria-hidden="true" />
    Measured from the PDF
  </span>
);

function sameFont(a: string | undefined, b: string | undefined): boolean {
  const k = (s: string | undefined) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return !!k(a) && k(a) === k(b);
}

/** one typography role, its sample set in the real Google font */
const FontRoleRow: React.FC<{
  label: string;
  family: string;
  sizePt: number | undefined;
  sample: string;
  onFamily: (f: string) => void;
  onSize: (n: number) => void;
  /** the PDF's font this role was measured as, when the reference was a PDF */
  measured?: { family: string; google: string; reason: string } | null;
}> = ({ label, family, sizePt, sample, onFamily, onSize, measured }) => {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error' | 'empty'>('loading');
  useEffect(() => {
    const f = String(family || '').trim();
    if (!f) {
      setStatus('empty');
      return;
    }
    let live = true;
    let tries = 0;
    setStatus('loading');
    /* Google Fonts answers a family it does not have with no font faces: look for the family's faces for a few seconds */
    const hasFaces = () => {
      let found = false;
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.forEach((ff) => {
          if (ff.family.replace(/["']/g, '').trim().toLowerCase() === f.toLowerCase()) found = true;
        });
      }
      return found;
    };
    let poll = 0;
    const look = () => {
      if (!live) return;
      if (hasFaces()) {
        setStatus('loaded');
        return;
      }
      if (++tries >= 12) {
        setStatus('error');
        return;
      }
      poll = window.setTimeout(look, 400);
    };
    const t = window.setTimeout(() => {
      void loadGoogleFont(f).then(look);
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(t);
      window.clearTimeout(poll);
    };
  }, [family]);
  const previewPx = Math.max(13, Math.min(30, Math.round((Number(sizePt) || 11) * 1.2)));
  return (
    <div className="py-2 border-b border-white/[0.06] last:border-b-0 space-y-1.5">
      <div className="grid grid-cols-[88px_1fr_76px] gap-2 items-end">
        <span className="text-[11px] font-medium text-[#D7D4CC] pb-1.5">{label}</span>
        <label className="text-[11px] text-[#98958D] flex flex-col gap-1">
          <span>Google font</span>
          <input type="text" value={family || ''} onChange={(e) => onFamily(e.target.value)} className={inputCls} />
        </label>
        <NumField label="Size (pt)" value={sizePt} min={4} max={200} step={0.5} onChange={onSize} />
      </div>
      <div
        className="text-[#ECEAE4] truncate leading-tight"
        style={{ fontFamily: `"${family}", serif`, fontSize: `${previewPx}px` }}
        title={`${family} at ${sizePt ?? '—'} pt`}
      >
        {sample}
      </div>
      {measured && sameFont(family, measured.google) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#A19E95]" title={measured.reason}>
          <MeasuredBadge />
          <span>
            {sameFont(measured.family, measured.google)
              ? `${measured.family} is the font in the PDF.`
              : `The PDF uses ${measured.family}; ${measured.google} is the nearest Google font.`}
          </span>
        </div>
      )}
      {status === 'error' && (
        <div className="text-[11px] text-[#F5CFC7]">
          {family} was not found on Google Fonts. Check the spelling, or type another Google font.
        </div>
      )}
      {status === 'empty' && <div className="text-[11px] text-[#F5CFC7]">Type a Google font for this role.</div>}
    </div>
  );
};

/** a small drawing of the page: trim, margins, columns and the baseline grid */
export const PageGridDiagram: React.FC<{
  widthMm: number;
  heightMm: number;
  margins: { top: number; bottom: number; inner: number; outer: number };
  columns: number;
  gapMm: number;
  baselineMm: number;
  size?: number;
  label?: string;
}> = ({ widthMm, heightMm, margins, columns, gapMm, baselineMm, size = 120, label }) => {
  const W = Math.max(1, Number(widthMm) || 1);
  const H = Math.max(1, Number(heightMm) || 1);
  const k = size / Math.max(W, H);
  const w = W * k;
  const h = H * k;
  const m = {
    top: Math.max(0, Number(margins?.top) || 0) * k,
    bottom: Math.max(0, Number(margins?.bottom) || 0) * k,
    inner: Math.max(0, Number(margins?.inner) || 0) * k,
    outer: Math.max(0, Number(margins?.outer) || 0) * k,
  };
  const cw = Math.max(0, w - m.inner - m.outer);
  const ch = Math.max(0, h - m.top - m.bottom);
  const n = Math.max(1, Math.min(12, Math.round(Number(columns) || 1)));
  const g = Math.max(0, Number(gapMm) || 0) * k;
  const colW = Math.max(0, (cw - g * (n - 1)) / n);
  const step = Math.max(0, Number(baselineMm) || 0) * k;
  const lines: number[] = [];
  if (step >= 1.5) for (let y = m.top + step; y < m.top + ch; y += step) lines.push(y);
  return (
    <figure className="flex flex-col items-center gap-1">
      <svg width={w + 2} height={h + 2} viewBox={`-1 -1 ${w + 2} ${h + 2}`} role="img" aria-label={label || 'Page grid'}>
        <rect x={0} y={0} width={w} height={h} fill="#F4F1EA" stroke="#98958D" strokeWidth={1} />
        {lines.map((y) => (
          <line key={y} x1={m.inner} x2={m.inner + cw} y1={y} y2={y} stroke="#C6A26B" strokeOpacity={0.35} strokeWidth={0.5} />
        ))}
        {Array.from({ length: n }).map((_, i) => (
          <rect key={i} x={m.inner + i * (colW + g)} y={m.top} width={colW} height={ch} fill="#C6A26B" fillOpacity={0.22} />
        ))}
        <rect x={m.inner} y={m.top} width={cw} height={ch} fill="none" stroke="#A67C46" strokeDasharray="3 2" strokeWidth={1} />
      </svg>
      {label && <figcaption className="text-[11px] text-[#98958D]">{label}</figcaption>}
    </figure>
  );
};

const SAMPLES: Record<string, string> = {
  displayFont: 'The Quiet Courtyard',
  headingFont: 'Chapter One: Light and Stone',
  bodyFont: 'Morning light falls across the old stone floor of the house.',
  captionFont: 'Plate 12 · The north courtyard at dawn',
  quoteFont: '“A house remembers everyone who lived in it.”',
  numericalFont: '0123456789 · 24 · 2026',
};

export const TYPE_ROWS: Array<{
  label: string;
  font: 'displayFont' | 'headingFont' | 'bodyFont' | 'captionFont' | 'quoteFont' | 'numericalFont';
  size: 'displaySizePt' | 'headingSizePt' | 'bodySizePt' | 'captionSizePt' | 'quoteSizePt' | 'numericalSizePt';
}> = [
  { label: 'Display', font: 'displayFont', size: 'displaySizePt' },
  { label: 'Heading', font: 'headingFont', size: 'headingSizePt' },
  { label: 'Body', font: 'bodyFont', size: 'bodySizePt' },
  { label: 'Caption', font: 'captionFont', size: 'captionSizePt' },
  { label: 'Quote', font: 'quoteFont', size: 'quoteSizePt' },
  { label: 'Numbers', font: 'numericalFont', size: 'numericalSizePt' },
];

const ListCard: React.FC<{ title: string; items: string[]; empty?: string }> = ({ title, items, empty = 'Nothing found.' }) => (
  <div className="space-y-1">
    <div className="text-[11px] font-semibold text-[#D7D4CC] uppercase tracking-wide">{title}</div>
    {items.length ? (
      <ul className="space-y-1 text-xs text-[#A19E95] list-disc pl-4">
        {items.map((c, i) => (
          <li key={`${title}_${i}`}>{c}</li>
        ))}
      </ul>
    ) : (
      <p className="text-xs text-[#8F8C84]">{empty}</p>
    )}
  </div>
);

/** the page size measured from a reference PDF: marked when the review has it, offered back when it has been changed */
const MeasuredPageNote: React.FC<{
  page: { widthMm: number; heightMm: number };
  mp: NonNullable<MeasuredMarks['page']>;
  onUse: (widthMm: number, heightMm: number) => void;
}> = ({ page, mp, onUse }) => {
  const w = Number(page.widthMm), h = Number(page.heightMm);
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
  const half = Math.round((mp.widthMm / 2) * 10) / 10;
  const isWhole = near(w, mp.widthMm) && near(h, mp.heightMm);
  const isHalf = mp.spreads === 'maybe' && near(w, half) && near(h, mp.heightMm);
  const btn = 'px-2.5 py-1 bg-[#26262C] hover:bg-[#313139] text-[11px] text-[#ECEAE4] rounded cursor-pointer';
  return (
    <div className="p-2.5 bg-[#1B1A17] border border-[#C6A26B]/30 rounded space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {isWhole || isHalf ? (
          <>
            <MeasuredBadge />
            <span className="text-[11px] text-[#D7D4CC]">
              {mmText(w)} × {mmText(h)} mm{isHalf ? ', one page of a spread' : ''}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-[#E6CFA5]">
            Measured from the PDF: {mmText(mp.widthMm)} × {mmText(mp.heightMm)} mm. The size here has been changed.
          </span>
        )}
      </div>
      <p className="text-[11px] text-[#98958D]">
        {mp.fileName}: read {mp.boxNote}.
      </p>
      {mp.note && <p className="text-[11px] text-[#E6CFA5]">{mp.note}</p>}
      {(!(isWhole || isHalf) || mp.spreads === 'maybe') && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {!(isWhole || isHalf) && (
            <button type="button" className={btn} onClick={() => onUse(mp.widthMm, mp.heightMm)}>
              Use the measured size
            </button>
          )}
          {mp.spreads === 'maybe' && !isHalf && (
            <button type="button" className={btn} onClick={() => onUse(half, mp.heightMm)}>
              Use half the width (one page of a spread)
            </button>
          )}
          {mp.spreads === 'maybe' && isHalf && (
            <button type="button" className={btn} onClick={() => onUse(mp.widthMm, mp.heightMm)}>
              Use the whole width (single pages)
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** the design system ETB2B AI found in the reference pages, every value editable before approval; `measured`: what
    was read from a reference PDF itself (engines/pdfMeasure.ts applyMeasurements), marked "Measured from the PDF" */
export const DesignReportReview: React.FC<{
  report: TemplateAnalysisReport;
  onChange: (next: TemplateAnalysisReport) => void;
  measured?: MeasuredMarks | null;
}> = ({ report, onChange, measured }) => {
  const palette = (report.colourPalette || {}) as TemplateAnalysisReport['colourPalette'];
  const typo = (report.typography || {}) as ReviewTypography;
  const grid = (report.gridSystem || {}) as TemplateAnalysisReport['gridSystem'];
  const margins = grid.margins || { top: 20, bottom: 22, inner: 24, outer: 18 };
  const page = (report.pageSize || {}) as TemplateAnalysisReport['pageSize'];
  const swatches = Array.isArray(palette.swatches) ? palette.swatches : [];

  const setPalette = (patch: Partial<TemplateAnalysisReport['colourPalette']>) =>
    onChange({ ...report, colourPalette: { ...palette, ...patch } });
  const setTypo = (patch: Partial<ReviewTypography>) =>
    onChange({ ...report, typography: { ...typo, ...patch } as TemplateAnalysisReport['typography'] });
  const setGrid = (patch: Partial<TemplateAnalysisReport['gridSystem']>) =>
    onChange({ ...report, gridSystem: { ...grid, margins, ...patch } });
  const setPage = (patch: Partial<TemplateAnalysisReport['pageSize']>) => {
    const next = { ...page, ...patch };
    next.orientation = inferOrientation(Number(next.widthMm) || 1, Number(next.heightMm) || 1);
    onChange({ ...report, pageSize: next });
  };
  const setOrientation = (o: PageOrientation) => {
    const w = Number(page.widthMm) || 240;
    const h = Number(page.heightMm) || 300;
    const long = Math.max(w, h);
    const short = Math.min(w, h);
    if (o === 'portrait') setPage({ widthMm: short, heightMm: long });
    else if (o === 'landscape') setPage({ widthMm: long, heightMm: short });
    else if (o === 'square') setPage({ widthMm: short, heightMm: short });
  };
  const orientation = inferOrientation(Number(page.widthMm) || 1, Number(page.heightMm) || 1);
  const measuredColours = measured?.colours || [];
  const missingColours = measuredColours.map((c) => c.hex).filter((hex) => !swatches.some((sw) => normaliseHex(sw) === hex));
  const measuredParts = [
    measured?.page ? 'the page size' : '',
    measured?.fontList?.length ? 'the fonts' : '',
    measuredColours.length ? 'the main colours' : '',
  ].filter(Boolean);
  const measuredLine = measuredParts.join(', ').replace(/, ([^,]*)$/, ' and $1');

  return (
    <div className="space-y-5">
      {/* what ETB2B AI saw */}
      <div className="p-4 bg-[#141417] border border-[#C6A26B]/35 rounded-md space-y-3">
        <div>
          <div className="text-xs font-medium text-[#C6A26B]">What ETB2B AI found</div>
          <p className="text-xs text-[#D7D4CC] leading-relaxed mt-1">{report.summary || 'No summary was given.'}</p>
        </div>
        {measured && (
          <div className="p-2.5 bg-[#1B1A17] border border-[#C6A26B]/30 rounded space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <MeasuredBadge />
              <span className="text-[11px] text-[#D7D4CC]">
                {measuredParts.length
                  ? `${measuredLine.charAt(0).toUpperCase()}${measuredLine.slice(1)} ${measuredParts.length === 1 ? 'was' : 'were'} read from ${measured.files.join(', ')} itself; ETB2B AI was told to use ${measuredParts.length === 1 ? 'it' : 'them'}, not guess.`
                  : `Nothing could be measured from ${measured.files.join(', ')}; ETB2B AI read the pages.`}
              </span>
            </div>
            {measured.notes.length > 0 && (
              <ul className="list-disc pl-4 text-[11px] text-[#98958D] space-y-0.5">
                {measured.notes.map((n, i) => (
                  <li key={`mn_${i}`}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <ListCard title="Page layouts" items={[...(report.pageLayoutCategories || []), ...(report.imagePlacementPatterns || [])]} />
          <ListCard
            title="Text and decoration"
            items={[
              ...(report.textHierarchy || []),
              ...(report.decorativePatterns || []),
              ...(report.chapterOpeningStyle ? [`Chapter openings: ${report.chapterOpeningStyle}`] : []),
              ...(typo.notes ? [`Type notes: ${typo.notes}`] : []),
            ]}
          />
          <ListCard
            title="Master pages it suggests"
            items={(report.masterPageRecommendations || []).map((m) => (m.description ? `${m.name}: ${m.description}` : m.name))}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* colours */}
        <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
          <div>
            <div className="text-xs font-semibold text-[#ECEAE4]">Colours</div>
            <p className="text-[11px] text-[#98958D]">Pick a colour or type its hex code.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(Object.keys(COLOUR_LABELS) as Array<keyof typeof COLOUR_LABELS>).map((key) => (
              <HexField key={key} label={COLOUR_LABELS[key]} value={palette[key] || ''} onChange={(hex) => setPalette({ [key]: hex })} />
            ))}
          </div>
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#D7D4CC] uppercase tracking-wide">Other swatches</span>
              <button
                type="button"
                onClick={() => setPalette({ swatches: [...swatches, '#808080'] })}
                className="inline-flex items-center gap-1 text-[11px] text-[#C6A26B] hover:text-[#E6CFA5] cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add a swatch
              </button>
            </div>
            {swatches.length === 0 && <p className="text-xs text-[#8F8C84]">No other swatches.</p>}
            <div className="grid grid-cols-2 gap-3">
              {swatches.map((sw, i) => (
                <HexField
                  key={`sw_${i}`}
                  label={`Swatch ${i + 1}`}
                  value={sw}
                  onChange={(hex) => setPalette({ swatches: swatches.map((s, j) => (j === i ? hex : s)) })}
                  onRemove={() => setPalette({ swatches: swatches.filter((_, j) => j !== i) })}
                />
              ))}
            </div>
          </div>
          {measuredColours.length > 0 && (
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#D7D4CC] uppercase tracking-wide">Sampled from the PDF</span>
                {missingColours.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPalette({ swatches: [...swatches, ...missingColours].slice(0, 10) })}
                    className="inline-flex items-center gap-1 text-[11px] text-[#C6A26B] hover:text-[#E6CFA5] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add to the swatches
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-2">
                {measuredColours.map((c) => (
                  <span key={c.hex} className="inline-flex items-center gap-1.5" title={`${c.hex}: ${pct(c.share)} of the coloured area`}>
                    <span className="w-4 h-4 rounded border border-white/20 shrink-0" style={{ backgroundColor: c.hex }} aria-hidden="true" />
                    <span className="font-mono-tabular text-[11px] text-[#D7D4CC]">{c.hex}</span>
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[#98958D]">The main flat colours of the pages read, largest first: white paper is left out, and photographs can add colours.</p>
            </div>
          )}
        </div>

        {/* typography */}
        <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md">
          <div className="text-xs font-semibold text-[#ECEAE4]">Typography</div>
          <p className="text-[11px] text-[#98958D] mb-1">Each line is set in its real Google font. Change a name to try another.</p>
          {TYPE_ROWS.map((row) => (
            <FontRoleRow
              key={row.font}
              label={row.label}
              family={typo[row.font] || ''}
              sizePt={typo[row.size] as number | undefined}
              sample={SAMPLES[row.font]}
              onFamily={(f) => setTypo({ [row.font]: f })}
              onSize={(n) => setTypo({ [row.size]: n })}
              measured={measured?.fonts?.[row.font as TypeRole] || null}
            />
          ))}
          {measured && measured.fontList.length > 0 && (
            <div className="pt-3 mt-1 border-t border-white/[0.06] space-y-1.5">
              <div className="text-[11px] font-semibold text-[#D7D4CC] uppercase tracking-wide">Fonts in the PDF</div>
              <ul className="space-y-2">
                {measured.fontList.slice(0, 8).map((f) => {
                  // the PDF's own names, when they say more than the family
                  const names = f.pdfNames.filter((n) => !sameFont(n, f.family));
                  return (
                  <li key={f.family} className="text-[11px] text-[#A19E95] leading-relaxed">
                    <span className="text-[#ECEAE4]">{f.family}</span>
                    {names.length > 0 && (
                      <span className="text-[#8F8C84]">
                        {' '}
                        ({names.slice(0, 3).join(', ')}
                        {names.length > 3 ? '…' : ''})
                      </span>
                    )}
                    <span aria-hidden="true"> → </span>
                    <span className="sr-only"> nearest Google font: </span>
                    <span className="text-[#E6CFA5]">{f.google}</span>
                    {f.uses.length > 0 && ` · ${f.uses.slice(0, 3).map((u) => mmText(u.sizePt)).join(', ')} pt`}
                    {` · ${pct(f.share)} of the text`}
                    <span className="block text-[#8F8C84]">{f.reason}</span>
                  </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* page and grid */}
      <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
        <div className="text-xs font-semibold text-[#ECEAE4]">Page size, margins and grid</div>
        {measured?.page && (
          <MeasuredPageNote
            page={{ widthMm: Number(page.widthMm) || 0, heightMm: Number(page.heightMm) || 0 }}
            mp={measured.page}
            onUse={(widthMm, heightMm) => setPage({ widthMm, heightMm })}
          />
        )}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-5 items-start">
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <NumField label="Width (mm)" value={page.widthMm} min={60} max={2000} onChange={(n) => setPage({ widthMm: n })} />
              <NumField label="Height (mm)" value={page.heightMm} min={60} max={2000} onChange={(n) => setPage({ heightMm: n })} />
              <label className="text-[11px] text-[#98958D] flex flex-col gap-1">
                <span>Orientation</span>
                <select value={orientation} onChange={(e) => setOrientation(e.target.value as PageOrientation)} className={inputCls}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                  <option value="square">Square</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <NumField label="Top margin" value={margins.top} min={0} step={0.5} onChange={(n) => setGrid({ margins: { ...margins, top: n } })} />
              <NumField label="Bottom margin" value={margins.bottom} min={0} step={0.5} onChange={(n) => setGrid({ margins: { ...margins, bottom: n } })} />
              <NumField label="Inner margin" value={margins.inner} min={0} step={0.5} onChange={(n) => setGrid({ margins: { ...margins, inner: n } })} />
              <NumField label="Outer margin" value={margins.outer} min={0} step={0.5} onChange={(n) => setGrid({ margins: { ...margins, outer: n } })} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <NumField label="Columns" value={grid.columns} min={1} max={12} onChange={(n) => setGrid({ columns: Math.round(n) })} />
              <NumField label="Column gap (mm)" value={grid.columnGapMm} min={0} step={0.5} onChange={(n) => setGrid({ columnGapMm: n })} />
              <NumField label="Baseline grid (mm)" value={grid.baselineMm} min={1} step={0.5} onChange={(n) => setGrid({ baselineMm: n })} />
            </div>
            <p className="text-[11px] text-[#98958D]">Margins are in millimetres. Inner is the binding side, outer the page edge.</p>
          </div>
          <PageGridDiagram
            widthMm={Number(page.widthMm) || 240}
            heightMm={Number(page.heightMm) || 300}
            margins={margins}
            columns={grid.columns}
            gapMm={grid.columnGapMm}
            baselineMm={grid.baselineMm}
            size={140}
            label={`${Number(page.widthMm) || '—'} × ${Number(page.heightMm) || '—'} mm`}
          />
        </div>
      </div>
    </div>
  );
};

/* ==================================================================================================================== */

export const TemplateUploadModal: React.FC<TemplateUploadModalProps> = ({
  onClose,
  onCreateProjectFromApprovedReport,
}) => {
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [projectName, setProjectName] = useState('Untitled Editorial Monograph');
  const [bookBrief, setBookBrief] = useState('');
  const [uploadedAssets, setUploadedAssets] = useState<ImageAsset[]>([]);
  const [parsedSections, setParsedSections] = useState<ContentSection[]>([]);
  const [pastedText, setPastedText] = useState('');

  const [uploadingContent, setUploadingContent] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [report, setReport] = useState<TemplateAnalysisReport | null>(null);
  const upload = useReferenceAnalysis(useCallback((m: string | null) => setErrorMsg(m), []));
  const analyzing = upload.analyzing;

  const handleContentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingContent(true);
    setErrorMsg(null);
    try {
      const data = await uploadManuscript(file);
      const incoming: ContentSection[] = (data.sections || []).map(
        (s: ContentSection, i: number) => ({
          id: `sec_up_${Date.now()}_${i}`,
          title: s.title || `Section ${i + 1}`,
          kind: s.kind || 'body',
          body: s.body,
          orderIndex: parsedSections.length + i,
        })
      );
      setParsedSections((prev) => [...prev, ...incoming]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Content upload failed');
    } finally {
      setUploadingContent(false);
      e.target.value = '';
    }
  };

  const handleBulkImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingImages(true);
    setErrorMsg(null);
    try {
      const { assets, failed } = await uploadImageAssets(files, (done, total) =>
        setUploadProgress(done < total ? `Uploading photo ${done + 1} of ${total}…` : '')
      );
      setUploadedAssets((prev) => [...prev, ...assets]);
      if (failed.length) {
        setErrorMsg(
          failed.length === 1
            ? `${failed[0].name} was not added: ${failed[0].error}`
            : `${failed.length} photos were not added: ` + failed.map((f) => `${f.name} (${f.error})`).join('; ')
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk image upload failed');
    } finally {
      setUploadingImages(false);
      setUploadProgress('');
      e.target.value = '';
    }
  };

  const handleRunAnalysis = async () => {
    const result = await upload.runAnalysis(bookBrief);
    if (!result) return;
    setReport(result);
    setStep('review');
  };

  const handleApproveAndCreateBook = () => {
    if (!report) return;

    const approvedReport: TemplateAnalysisReport = { ...report, approved: true };
    const W = Math.max(100, Number(approvedReport.pageSize.widthMm) || 240);
    const H = Math.max(100, Number(approvedReport.pageSize.heightMm) || 300);
    const m = approvedReport.gridSystem.margins || { top: 20, bottom: 22, inner: 24, outer: 18 };
    const contentW = Math.max(40, W - m.inner - m.outer);

    const dimensions: PageDimensions = {
      widthMm: W,
      heightMm: H,
      orientation: inferOrientation(W, H),
      rotation: 0,
      margins: m,
      gutterMm: 12,
      bleedMm: 3,
      safeAreaMm: 6,
      columns: approvedReport.gridSystem.columns || 2,
      columnGapMm: approvedReport.gridSystem.columnGapMm || 6,
      baselineGridMm: approvedReport.gridSystem.baselineMm || 4,
      spreadMode: 'facing',
      presetName: approvedReport.pageSize.recommendedPreset || 'Extracted Template Format',
    };

    const designSystem: DesignSystem = {
      name: `${projectName} Master System`,
      approved: true,
      sourceTemplateName: approvedReport.sourceFiles.join(', ') || 'Uploaded Design Template',
      colors: {
        paper: approvedReport.colourPalette.paper || '#FBF9F5',
        surface: approvedReport.colourPalette.surface || '#EFECE4',
        ink: approvedReport.colourPalette.ink || '#1C1917',
        mutedInk: approvedReport.colourPalette.mutedInk || '#6B665F',
        primaryAccent: approvedReport.colourPalette.primaryAccent || '#A67C46',
        secondaryAccent: approvedReport.colourPalette.secondaryAccent || '#3D4C52',
        palette:
          approvedReport.colourPalette.swatches?.length > 0
            ? approvedReport.colourPalette.swatches
            : [
                approvedReport.colourPalette.paper,
                approvedReport.colourPalette.surface,
                approvedReport.colourPalette.ink,
                approvedReport.colourPalette.primaryAccent,
                approvedReport.colourPalette.secondaryAccent,
              ],
      },
      typography: {
        primaryFont: approvedReport.typography.headingFont || 'Playfair Display',
        secondaryFont: approvedReport.typography.bodyFont || 'Lora',
        displayFont: approvedReport.typography.displayFont || 'Playfair Display',
        headingFont: approvedReport.typography.headingFont || 'Playfair Display',
        bodyFont: approvedReport.typography.bodyFont || 'Lora',
        captionFont: approvedReport.typography.captionFont || 'Plus Jakarta Sans',
        quoteFont: approvedReport.typography.quoteFont || 'Cormorant Garamond',
        numericalFont: approvedReport.typography.numericalFont || 'JetBrains Mono',
        scale: {
          displayPt: approvedReport.typography.displaySizePt || 38,
          headingPt: approvedReport.typography.headingSizePt || 22,
          subheadingPt: Math.max(12, Math.round((approvedReport.typography.headingSizePt || 22) * 0.65)),
          bodyPt: approvedReport.typography.bodySizePt || 10.5,
          captionPt: approvedReport.typography.captionSizePt || 8.5,
          quotePt: Number((approvedReport.typography as ReviewTypography).quoteSizePt) || 17,
          folioPt: Number((approvedReport.typography as ReviewTypography).numericalSizePt) || 8.5,
        },
        minApprovedBodyPt: 8.5,
      },
      spacing: {
        baselineMm: dimensions.baselineGridMm,
        paragraphGapMm: 4,
        sectionGapMm: 10,
        imageCaptionGapMm: 3,
      },
      grid: {
        columns: dimensions.columns,
        gutterMm: dimensions.columnGapMm,
        margins: dimensions.margins,
      },
    };

    const masters = createDefaultMasterPages({
      paper: designSystem.colors.paper,
      surface: designSystem.colors.surface,
      ink: designSystem.colors.ink,
      mutedInk: designSystem.colors.mutedInk,
      accent: designSystem.colors.primaryAccent,
      headingFont: designSystem.typography.headingFont,
      bodyFont: designSystem.typography.bodyFont,
      captionFont: designSystem.typography.captionFont,
      numericalFont: designSystem.typography.numericalFont,
      widthMm: W,
      heightMm: H,
    });

    // Combine uploaded assets + curated editorial assets
    const allAssets = [...uploadedAssets, ...structuredClone(CURATED_IMAGE_ASSETS)];
    // each photo placed with its own pixel size, so the print check's resolution warning is true
    const photoAt = (i: number, fallbackId: string): ImageAsset =>
      uploadedAssets[i] || (CURATED_IMAGE_ASSETS.find((a) => a.id === fallbackId) as ImageAsset);
    const lead = photoAt(0, 'asset_courtyard');
    const second = photoAt(1, 'asset_interior');
    const third = photoAt(2, 'asset_panorama');
    const leadPhoto = lead?.url || EDITORIAL_PHOTOS.courtyard;
    const secondPhoto = second?.url || EDITORIAL_PHOTOS.interior;

    // Combine parsed + pasted manuscript sections
    const extraPasted: ContentSection[] = pastedText
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((para, idx) => ({
        id: `sec_paste_${Date.now()}_${idx}`,
        title: `Pasted Section ${idx + 1}`,
        kind: 'body',
        body: para,
        orderIndex: parsedSections.length + idx,
      }));
    const allSections = [...parsedSections, ...extraPasted];

    const firstCopy =
      allSections[0]?.body ||
      'This editable coffee table book preserves the approved design system extracted from your uploaded reference template. Double-click any text frame to edit copy, or drag photographs directly into fixed frames without disturbing layout proportions.';
    const secondCopy =
      allSections[1]?.body ||
      'Additional manuscript sections uploaded during setup remain queued in the Content Manager so you can place them intentionally across spreads without overflowing or breaking approved typography.';

    const pages: BookPage[] = [
      {
        id: `pg_cover_${Date.now()}`,
        orderIndex: 0,
        label: 'Front Cover',
        role: 'front_cover',
        backgroundColor: designSystem.colors.ink,
        elements: [
          {
            id: 'el_cov_img',
            name: 'Cover Hero Photograph',
            type: 'image',
            xMm: 0,
            yMm: 0,
            widthMm: W,
            heightMm: Math.round(H * 0.62),
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 1,
            image: {
              src: leadPhoto,
              alt: projectName,
              fit: 'cover',
              zoom: 1,
              focalX: 50,
              focalY: 50,
              naturalWidth: lead?.widthPx || 1200,
              naturalHeight: lead?.heightPx || 896,
            },
          },
          {
            id: 'el_cov_title',
            name: 'Cover Title',
            type: 'text',
            xMm: m.outer,
            yMm: Math.round(H * 0.67),
            widthMm: contentW,
            heightMm: 36,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 2,
            textRole: 'display',
            text: projectName,
            textStyle: {
              fontFamily: designSystem.typography.displayFont,
              fontSizePt: designSystem.typography.scale.displayPt,
              fontWeight: 500,
              color: designSystem.colors.paper,
              lineHeight: 1.08,
              letterSpacingEm: -0.01,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 4,
              columns: 1,
              columnGapMm: 5,
              insetMm: 0,
            },
          },
          {
            id: 'el_cov_sub',
            name: 'Cover Subtitle',
            type: 'text',
            xMm: m.outer,
            yMm: Math.round(H * 0.84),
            widthMm: contentW,
            heightMm: 18,
            rotation: 0,
            opacity: 0.8,
            locked: false,
            hidden: false,
            zIndex: 3,
            textRole: 'caption',
            text: approvedReport.summary.slice(0, 120),
            textStyle: {
              fontFamily: designSystem.typography.captionFont,
              fontSizePt: 9.5,
              fontWeight: 400,
              color: designSystem.colors.paper,
              lineHeight: 1.45,
              letterSpacingEm: 0.04,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 2,
              columns: 1,
              columnGapMm: 5,
              insetMm: 0,
            },
          },
        ],
      },
      {
        id: `pg_ch1_${Date.now()}`,
        orderIndex: 1,
        label: 'Chapter Opener',
        role: 'chapter_opener',
        masterPageId: masters[1]?.id,
        backgroundColor: designSystem.colors.surface,
        elements: [
          {
            id: 'el_ch1_num',
            name: 'Chapter Eyebrow',
            type: 'text',
            xMm: m.outer,
            yMm: m.top + 8,
            widthMm: contentW,
            heightMm: 10,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 2,
            textRole: 'caption',
            text: 'CHAPTER ONE · APPROVED TEMPLATE SYSTEM',
            textStyle: {
              fontFamily: designSystem.typography.captionFont,
              fontSizePt: 8.5,
              fontWeight: 600,
              color: designSystem.colors.primaryAccent,
              lineHeight: 1.2,
              letterSpacingEm: 0.16,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 0,
              columns: 1,
              columnGapMm: 5,
              insetMm: 0,
              textTransform: 'uppercase',
            },
          },
          {
            id: 'el_ch1_title',
            name: 'Chapter Title',
            type: 'text',
            xMm: m.outer,
            yMm: m.top + 22,
            widthMm: contentW,
            heightMm: 34,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 2,
            textRole: 'heading',
            text: allSections[0]?.title || 'Design Heritage & Editorial Narrative',
            textStyle: {
              fontFamily: designSystem.typography.headingFont,
              fontSizePt: Math.max(24, designSystem.typography.scale.headingPt + 4),
              fontWeight: 500,
              color: designSystem.colors.ink,
              lineHeight: 1.12,
              letterSpacingEm: -0.01,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 4,
              columns: 1,
              columnGapMm: 5,
              insetMm: 0,
            },
          },
          {
            id: 'el_ch1_img',
            name: 'Chapter Plate',
            type: 'image',
            xMm: m.outer,
            yMm: m.top + 68,
            widthMm: contentW,
            heightMm: Math.max(60, H - m.top - m.bottom - 76),
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 1,
            image: {
              src: secondPhoto,
              alt: 'Chapter Plate',
              fit: 'cover',
              zoom: 1,
              focalX: 50,
              focalY: 50,
              naturalWidth: second?.widthPx || 896,
              naturalHeight: second?.heightPx || 1200,
            },
          },
        ],
      },
      {
        id: `pg_ed1_${Date.now()}`,
        orderIndex: 2,
        label: 'Editorial Spread',
        role: 'editorial_text',
        masterPageId: masters[0]?.id,
        backgroundColor: designSystem.colors.paper,
        elements: [
          {
            id: 'el_ed_hd',
            name: 'Essay Heading',
            type: 'text',
            xMm: m.inner,
            yMm: m.top + 6,
            widthMm: contentW,
            heightMm: 22,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 2,
            textRole: 'heading',
            text: allSections[0]?.title || 'Opening Curatorial Essay',
            textStyle: {
              fontFamily: designSystem.typography.headingFont,
              fontSizePt: designSystem.typography.scale.headingPt,
              fontWeight: 500,
              color: designSystem.colors.ink,
              lineHeight: 1.2,
              letterSpacingEm: 0,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 3,
              columns: 1,
              columnGapMm: 5,
              insetMm: 0,
            },
          },
          {
            id: 'el_ed_body',
            name: 'Primary Essay Body',
            type: 'text',
            xMm: m.inner,
            yMm: m.top + 34,
            widthMm: contentW,
            heightMm: Math.max(80, H - m.top - m.bottom - 48),
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 2,
            textRole: 'body',
            text: `${firstCopy}\n\n${secondCopy}`,
            textStyle: {
              fontFamily: designSystem.typography.bodyFont,
              fontSizePt: designSystem.typography.scale.bodyPt,
              fontWeight: 400,
              color: designSystem.colors.ink,
              lineHeight: 1.55,
              letterSpacingEm: 0,
              textAlign: 'left',
              verticalAlign: 'top',
              paragraphSpacingMm: 4,
              columns: Math.min(2, dimensions.columns),
              columnGapMm: dimensions.columnGapMm,
              insetMm: 0,
            },
          },
        ],
      },
      {
        id: `pg_plate_${Date.now()}`,
        orderIndex: 3,
        label: 'Full-Bleed Plate',
        role: 'full_bleed_image',
        masterPageId: masters[2]?.id,
        backgroundColor: designSystem.colors.paper,
        elements: [
          {
            id: 'el_pl_img',
            name: 'Full-Bleed Archival Plate',
            type: 'image',
            xMm: -3,
            yMm: -3,
            widthMm: W + 6,
            heightMm: H + 6,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
            zIndex: 1,
            image: {
              src: third?.url || EDITORIAL_PHOTOS.panorama,
              alt: 'Full-bleed plate',
              fit: 'cover',
              zoom: 1,
              focalX: 50,
              focalY: 50,
              naturalWidth: third?.widthPx || 1376,
              naturalHeight: third?.heightPx || 768,
            },
          },
        ],
      },
    ];

    const now = new Date().toISOString();
    const newProject: BookProject = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: projectName.trim() || 'Untitled Monograph',
      subtitle: approvedReport.summary,
      category: 'Uploaded Template Edition',
      status: 'draft',
      unit: 'mm',
      coverThumbnail: leadPhoto,
      dimensions,
      designSystem,
      masterPages: masters,
      chapters: [
        {
          id: 'ch_1',
          number: 1,
          title: 'Chapter I — Primary Folio',
          masterPageId: masters[0].id,
          orderIndex: 0,
        },
      ],
      contentSections: allSections,
      imageAssets: allAssets,
      pages,
      templateReport: approvedReport,
      printSettings: {
        bindingType: 'smyth_hardcover',
        paperStockName: '170 gsm Matte Museum Art Paper',
        paperCaliperMm: 0.145,
        coverBoardCaliperMm: 2.5,
        printerToleranceMm: 1.5,
        includeBleed: true,
        includeCropMarks: true,
        includeRegistrationMarks: true,
        colorSpace: 'CMYK_SIMULATED',
        targetDpi: 300,
        exportSpreads: false,
      },
      customDimensionPresets: [],
      createdAt: now,
      updatedAt: now,
    };

    onCreateProjectFromApprovedReport(newProject);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#18181B] border border-white/[0.1] rounded-lg flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-medium text-[#F4F1EA]">
              {step === 'upload'
                ? 'Upload Design Template, Manuscript & Photographs'
                : 'Check the Design ETB2B AI Found, Then Approve'}
            </h2>
            <p className="text-xs text-[#98958D] mt-0.5">
              {step === 'upload'
                ? 'Your uploaded template serves as the master design authority. Nothing is recreated until you review and approve the extracted design system.'
                : 'Check every colour, font, margin and grid value ETB2B AI found. Change anything that is not right, then approve to make the new book.'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#98958D] hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {errorMsg && (
            <div className="p-3 bg-[#2B1B19] border border-[#D94F3D]/50 rounded text-xs text-[#F5CFC7] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E07A5F]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'upload' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: Template Reference Upload */}
              <div className="space-y-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[#D7D4CC]">Publication Title</span>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="bg-[#121214] border border-white/[0.1] rounded px-3 py-2 text-xs text-[#ECEAE4] focus:outline-none focus:border-[#C6A26B]"
                  />
                </label>

                <ReferenceUploadBox upload={upload} />

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[#D7D4CC]">
                    Editorial Brief / Notes (Optional)
                  </span>
                  <textarea
                    rows={3}
                    value={bookBrief}
                    onChange={(e) => setBookBrief(e.target.value)}
                    placeholder="e.g., 160-page museum architectural monograph, preserve warm limestone paper stock and serif headings..."
                    className="bg-[#121214] border border-white/[0.1] rounded p-2.5 text-xs text-[#ECEAE4] placeholder-[#73706A] focus:outline-none focus:border-[#C6A26B]"
                  />
                </label>
              </div>

              {/* Right Column: Content & Bulk Photographs */}
              <div className="space-y-4">
                <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#ECEAE4]">
                      <FileText className="w-4 h-4 text-[#C6A26B]" />
                      <span>2. Upload Manuscript Content (Optional)</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#98958D]">
                      {parsedSections.length} sections
                    </span>
                  </div>
                  <p className="text-[11px] text-[#98958D]">
                    DOCX, PDF, TXT, RTF, CSV, or direct text paste below.
                  </p>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#26262C] hover:bg-[#313139] text-xs text-[#ECEAE4] rounded cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingContent ? 'Extracting Manuscript...' : 'Upload Manuscript File'}</span>
                    <input
                      type="file"
                      accept=".docx,.pdf,.txt,.rtf,.csv"
                      onChange={handleContentFileUpload}
                      className="hidden"
                    />
                  </label>
                  <textarea
                    rows={3}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Or paste chapters, essays, or captions directly here..."
                    className="w-full bg-[#121214] border border-white/[0.08] rounded p-2 text-xs text-[#ECEAE4] placeholder-[#73706A]"
                  />
                </div>

                <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#ECEAE4]">
                      <ImageIcon className="w-4 h-4 text-[#C6A26B]" />
                      <span>3. Bulk Upload Photographs (Optional)</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#98958D]">
                      {uploadedAssets.length} uploaded
                    </span>
                  </div>
                  <p className="text-[11px] text-[#98958D]">
                    JPG, PNG, TIFF or WebP, up to 30 MB each, kept in this book's photo library.
                  </p>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#26262C] hover:bg-[#313139] text-xs text-[#ECEAE4] rounded cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImages ? uploadProgress || 'Uploading…' : 'Select Bulk Photographs'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff"
                      onChange={handleBulkImagesUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : (
            report && <DesignReportReview report={report} onChange={setReport} measured={upload.measuredMarks} />
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between">
          {step === 'upload' ? (
            <>
              <span className="text-xs text-[#8F8C84]">
                Step 1 of 2 · Analysis runs server-side before creating any pages
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs text-[#A19E95] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRunAnalysis}
                  disabled={analyzing || !!upload.reading}
                  className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                >
                  {analyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{analyzing ? 'Analyzing Template System...' : 'Analyze Design Template'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                onClick={() => setStep('upload')}
                className="px-3 py-2 text-xs text-[#A19E95] hover:text-white cursor-pointer"
              >
                ← Back to Upload
              </button>
              <button
                onClick={handleApproveAndCreateBook}
                className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve Design System & Create Editable Book</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
