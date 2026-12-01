import React from 'react';
import { BookOpen, Plus } from 'lucide-react';
import type { BookProject, MeasurementUnit, PrintSettings } from '../types/bookstudio';
import { formatMeasurement } from '../engines/dimensionEngine';
import { coverGeometry, DEFAULT_SPINE_SAFE_MM, spineOf } from '../services/bookCover';
import { MIN_SPINE_TEXT_MM } from '../engines/coverWrap';
import type { CoverSettingsDraft } from '../engines/coverKit';

/* Document Setup › Cover (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A): the softcover's settings, a Designer's (the
   dialog is). Its spine is worked out from the pages and the print settings chosen above ("Spine 14.2 mm · 160 pages"),
   or the printer's own width; the hinge score and the glue's reach beside each fold; and whether the inside of the
   cover is printed. A book with no cover offers "Add a cover". Everything here waits for the dialog's Apply. */
interface CoverSetupSectionProps {
  project: BookProject;
  /** the print settings as the dialog has them now (the spine follows them) */
  print: PrintSettings;
  unit: MeasurementUnit;
  draft: CoverSettingsDraft;
  onChange: (next: CoverSettingsDraft) => void;
}

const field = 'bg-[#121214] border border-white/[0.1] rounded px-2 py-1 font-mono-tabular text-xs text-[#ECEAE4] w-full';

export const CoverSetupSection: React.FC<CoverSetupSectionProps> = ({ project, print, unit, draft, onChange }) => {
  const has = !!project.cover || draft.add;
  const pages = project.pages.length;
  const worked = spineOf({ pages: project.pages, printSettings: print, cover: null });
  const typed = Number(String(draft.spineOverride).trim().replace(',', '.'));
  const override = String(draft.spineOverride).trim() !== '' && Number.isFinite(typed) && typed >= 0 ? typed : null;
  const spine = override ?? worked;
  const g = coverGeometry({ widthMm: project.dimensions.widthMm, heightMm: project.dimensions.heightMm, spineMm: spine, bleedMm: project.dimensions.bleedMm });
  const set = (patch: Partial<CoverSettingsDraft>) => onChange({ ...draft, ...patch });

  return (
    <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3" data-cover-setup="">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F4F1EA] flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-[#C6A26B]" />
          Cover
        </span>
        {has && (
          <span className="font-mono-tabular text-xs font-semibold text-[#C6A26B]">
            Spine {(Math.round(spine * 10) / 10).toFixed(1)} mm · {pages} {pages === 1 ? 'page' : 'pages'}
          </span>
        )}
      </div>

      {!has ? (
        <div className="space-y-2">
          <p className="text-[11px] text-[#98958D] leading-relaxed">
            This book has no cover. A softcover (paperback) is one wrap: the back, the spine and the front, printed apart from the
            pages. Its spine is worked out from the pages.
          </p>
          <button
            type="button"
            onClick={() => set({ add: true })}
            className="px-3 py-1.5 bg-[#24242A] hover:bg-[#2F2F37] text-[11px] text-[#ECEAE4] rounded flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A26B]" />
            <span>Add a cover</span>
          </button>
        </div>
      ) : (
        <>
          <p className="text-[11px] text-[#98958D] leading-relaxed">
            Softcover (paperback) for perfect binding. The wrap is {formatMeasurement(g.widthMm, unit)} × {formatMeasurement(g.heightMm, unit)}
            {project.dimensions.bleedMm > 0 ? `, with ${formatMeasurement(project.dimensions.bleedMm, unit)} bleed all round` : ''}. Adding or
            taking away pages changes the spine, and the cover's frames move with it.
            {draft.add && !project.cover ? ' The cover is added when you apply.' : ''}
          </p>
          {print.bindingType !== 'perfect' && (
            <p className="text-[11px] text-[#E6C790] leading-relaxed">
              A softcover wraps a perfect-bound book: choose Perfect binding above, or check the spine width with your printer.
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#98958D]">Printer's spine width (mm)</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder={(Math.round(worked * 100) / 100).toString()}
                value={draft.spineOverride}
                onChange={(e) => set({ spineOverride: e.target.value })}
                aria-describedby="cover-spine-hint"
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#98958D]">Hinge (mm from the fold)</span>
              <input type="text" inputMode="decimal" placeholder="6" value={draft.hinge} onChange={(e) => set({ hinge: e.target.value })} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#98958D]">Glue area (mm past the fold)</span>
              <input type="text" inputMode="decimal" placeholder="6" value={draft.glue} onChange={(e) => set({ glue: e.target.value })} className={field} />
            </label>
          </div>
          <p id="cover-spine-hint" className="text-[11px] text-[#98958D] leading-relaxed">
            Leave the spine width empty to use the one worked out from the pages ({(Math.round(worked * 100) / 100).toString()} mm). Spine
            words keep {DEFAULT_SPINE_SAFE_MM} mm from each fold
            {spine < MIN_SPINE_TEXT_MM ? `; most printers need a spine of at least ${MIN_SPINE_TEXT_MM} mm for words` : ''}.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <label className="flex items-center gap-2 text-xs text-[#D7D4CC] cursor-pointer">
              <input type="checkbox" checked={draft.insideFront} onChange={(e) => set({ insideFront: e.target.checked })} className="accent-[#C6A26B]" />
              <span>Print the inside front cover</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-[#D7D4CC] cursor-pointer">
              <input type="checkbox" checked={draft.insideBack} onChange={(e) => set({ insideBack: e.target.checked })} className="accent-[#C6A26B]" />
              <span>Print the inside back cover</span>
            </label>
          </div>
          {((project.cover?.insideFront && !draft.insideFront) || (project.cover?.insideBack && !draft.insideBack)) && (
            <p className="text-[11px] text-[#E6C790]">Turning an inside page off takes away what is on it. Undo brings it back.</p>
          )}
        </>
      )}
    </div>
  );
};
