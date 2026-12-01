import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Package } from 'lucide-react';
import type { BookProject } from '../types/bookstudio';
import { downloadBlob } from '../engines/exportEngine';
import { formatBytes, idmlCoverFileName, idmlFileName, idmlPackageFileName, progressFraction, type GateState } from '../engines/exportGate';
import { chartKey, estimateIdmlPackageBytes, exportIdmlPackage, idmlFramesOf, LARGE_PACKAGE_BYTES, photoKey, type IdmlExportResult } from '../engines/idml';

/* "InDesign package (IDML)" in the export dialog (Books batch 2, C; engines/idml/). One button makes
   "<Book>-InDesign.zip": the book as an InDesign 2024 document (<Book>.idml), the photos' print copies and the charts
   in Links, the fonts if asked for, and README.txt with what to check. Never stopped by the pre-export check (the
   package keeps the pages as they are: exportGate's IDML rule); a progress bar with Cancel while it is made; a short
   summary and the README's warnings afterwards. The dialog is told while it runs, so it can't be closed mid-way. */

interface IdmlExportPanelProps {
  project: BookProject;
  gate: GateState;
  /** true while the package is being made (the dialog then can't be closed, and the other choices wait) */
  onBusyChange: (busy: boolean) => void;
}

type Run =
  | { phase: 'idle' }
  | { phase: 'running'; label: string; fraction: number }
  | { phase: 'done'; result: IdmlExportResult }
  | { phase: 'cancelled' }
  | { phase: 'failed'; text: string };

export const IdmlExportPanel: React.FC<IdmlExportPanelProps> = ({ project, gate, onBusyChange }) => {
  const [includeFonts, setIncludeFonts] = useState(true);
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  const busy = run.phase === 'running';

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);
  // the dialog going away mid-export stops the export
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (run.phase === 'idle') return;
    const el = document.getElementById('bk-idml-status');
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [run.phase]);

  /* what goes in Links: each photo once (its filters make another copy), each chart once; the cover's too */
  const counts = useMemo(() => {
    const photos = new Set<string>();
    const charts = new Set<string>();
    for (const el of idmlFramesOf(project)) {
      const p = el.type === 'image' ? photoKey(el) : '';
      if (p) photos.add(p);
      const c = el.type === 'infographic' ? chartKey(el) : '';
      if (c) charts.add(c);
    }
    return { photos: photos.size, charts: charts.size };
  }, [project]);
  const estimate = useMemo(() => estimateIdmlPackageBytes(project, includeFonts), [project, includeFonts]);
  const large = estimate > LARGE_PACKAGE_BYTES;

  const start = async () => {
    if (busy || !gate.canExport) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRun({ phase: 'running', label: 'Getting ready', fraction: 0 });
    try {
      const result = await exportIdmlPackage(
        project,
        { includeFonts },
        (done, total, what) => {
          if (controller.signal.aborted) return;
          setRun({ phase: 'running', label: what, fraction: progressFraction(done, total) });
        },
        controller.signal
      );
      if (controller.signal.aborted) {
        setRun({ phase: 'cancelled' });
        return;
      }
      downloadBlob(result.blob, result.fileName);
      setRun({ phase: 'done', result });
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (controller.signal.aborted || e?.name === 'AbortError') setRun({ phase: 'cancelled' });
      else
        setRun({
          phase: 'failed',
          text: `The InDesign package could not be made${e?.message ? `: ${e.message}` : '.'} Try again; if it keeps failing, export a review PDF meanwhile.`,
        });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const pages = project.pages.length;
  const idml = idmlFileName(project.name);

  return (
    <>
      <fieldset disabled={busy} className="p-3 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#D7D4CC]">In the package</div>
          <ul className="text-[11px] text-[#A19E95] leading-relaxed space-y-0.5">
            <li>
              <span className="text-[#ECEAE4] break-words">{idml}</span>: all {pages} {pages === 1 ? 'page' : 'pages'} as facing spreads, with the master
              pages, a text style for each type role and the colour swatches
            </li>
            {project.cover && (
              <li>
                <span className="text-[#ECEAE4] break-words">{idmlCoverFileName(project.name)}</span>: the cover, the outside wrap with guides at the folds and
                hinge scores{project.cover.insideFront || project.cover.insideBack ? ', and the inside of the cover' : ''}
              </li>
            )}
            <li>
              <span className="text-[#ECEAE4]">Links</span>: {counts.photos} {counts.photos === 1 ? 'photo' : 'photos'} (full-size copies)
              {counts.charts ? `, ${counts.charts} ${counts.charts === 1 ? 'chart' : 'charts'} (PDF)` : ''}
            </li>
            {includeFonts && (
              <li>
                <span className="text-[#ECEAE4]">Document fonts</span>: the font files the text uses
              </li>
            )}
            <li>
              <span className="text-[#ECEAE4]">README.txt</span>: how to open it and what to check
            </li>
          </ul>
        </div>
        <label
          className="flex items-start gap-2 text-xs text-[#D7D4CC] cursor-pointer"
          title="Google Fonts are free to share. InDesign shows the text in its own fonts once they are installed."
        >
          <input type="checkbox" checked={includeFonts} onChange={(e) => setIncludeFonts(e.target.checked)} className="accent-[#C6A26B] mt-0.5" />
          <span>Add the font files (Document fonts folder)</span>
        </label>
        <p className="text-[11px] text-[#A19E95] leading-relaxed">
          For InDesign 2024 or newer. About {formatBytes(estimate)}. The text is set by InDesign, so check the line breaks on every page.
        </p>
        {large && (
          <div className="p-2.5 rounded border border-[#D4A657]/40 bg-[#2A231A] text-[11px] text-[#F2DDB3] leading-relaxed flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-[#D4A657] shrink-0 mt-0.5" />
            <span>
              This package will be very large. Making it can take a while, and some unzip tools and file-sharing services can't handle a file over
              about 1.5 GB.
            </span>
          </div>
        )}
      </fieldset>

      <button
        disabled={busy || !gate.canExport}
        onClick={() => void start()}
        className="w-full py-2.5 px-4 bg-[#2A2A31] hover:bg-[#34343C] disabled:opacity-50 text-[#ECEAE4] text-xs font-semibold rounded flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
      >
        <Package className="w-4 h-4 text-[#C6A26B]" />
        <span>{gate.buttonLabel}</span>
      </button>

      {run.phase === 'running' && (
        <div id="bk-idml-status" className="p-3 bg-[#141417] border border-[#C6A26B]/40 rounded-md space-y-2" aria-live="polite">
          <div className="flex items-center justify-between gap-2 text-xs text-[#ECEAE4]">
            <span className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C6A26B] shrink-0" />
              <span className="truncate">Making the InDesign package</span>
            </span>
            <span className="font-mono-tabular text-[11px] text-[#A19E95]">{Math.round(run.fraction * 100)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={run.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(run.fraction * 100)}
            className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden"
          >
            <div className="h-full bg-[#C6A26B] transition-[width] duration-200" style={{ width: `${Math.round(run.fraction * 100)}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#A19E95] min-w-0 truncate">{run.label}</span>
            <button
              onClick={() => abortRef.current?.abort()}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#2B1B19] hover:bg-[#3A2320] border border-[#D94F3D]/45 text-[#F5CFC7] rounded shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {run.phase === 'cancelled' && (
        <div id="bk-idml-status" className="p-2.5 bg-[#141417] border border-white/[0.08] rounded text-[11px] text-[#D7D4CC]" aria-live="polite">
          Export cancelled. Nothing was downloaded.
        </div>
      )}

      {run.phase === 'failed' && (
        <div id="bk-idml-status" className="p-2.5 bg-[#2B1B19] border border-[#D94F3D]/45 rounded text-[11px] text-[#F5CFC7] leading-relaxed" aria-live="polite">
          {run.text}
        </div>
      )}

      {run.phase === 'done' && (
        <div id="bk-idml-status" className="p-3 bg-[#1D251C] border border-[#8AA678]/40 rounded space-y-2" aria-live="polite">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#8AA678] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#CDE2BF]">Your InDesign package is ready</div>
              <div className="text-[11px] text-[#B5CDA7] break-words">Downloaded as "{run.result.fileName}"</div>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
            {run.result.facts.map((f) => (
              <React.Fragment key={f.label}>
                <dt className="text-[#A19E95]">{f.label}</dt>
                <dd className="text-[#ECEAE4]">{f.value}</dd>
              </React.Fragment>
            ))}
            <dt className="text-[#A19E95]">File size</dt>
            <dd className="text-[#ECEAE4]">{formatBytes(run.result.sizeBytes)}</dd>
          </dl>
          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold text-[#F2DDB3]">Check in InDesign (also in README.txt)</div>
            <ul className="text-[11px] text-[#F2DDB3] list-disc pl-4 space-y-0.5">
              {run.result.warnings.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
          <button
            onClick={() => run.phase === 'done' && downloadBlob(run.result.blob, run.result.fileName)}
            className="px-2.5 py-1 text-[11px] bg-[#25252B] hover:bg-[#31313A] text-[#ECEAE4] rounded cursor-pointer"
          >
            Download again
          </button>
        </div>
      )}

      {run.phase === 'idle' && (
        <p className="text-[11px] text-[#A19E95] break-words">Downloads as "{idmlPackageFileName(project.name)}".</p>
      )}
    </>
  );
};
