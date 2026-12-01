import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Info, ScanSearch, Wand2, X } from 'lucide-react';
import type { BookProject } from '../types/bookstudio';
import { applyFixes, checkDesign, groupFindings, type DesignFinding } from '../engines/designCheck';

/* The design check beside the canvas (Books Phase 6, 30 Nov 2026; no AI): fonts, sizes, colours, alignment, running
   heads and page numbers, and spacing that look like slips (engines/designCheck.ts). It follows every change to the
   book. Both roles see the list and can go to each finding; only a Designer can fix, one at a time or a whole kind at
   once, and each fix is one undoable change. Nothing here is printed or exported. */

export interface DesignCheckPanelProps {
  project: BookProject;
  /** Designers (and admins) may fix; Content editors see the list only */
  canDesign: boolean;
  /** select the frame (or the page) on the canvas */
  onGoTo: (pageId: string, elementId?: string) => void;
  /** the fixed book, committed as one undoable change */
  onApply: (next: BookProject) => void;
  onClose: () => void;
}

const SHOWN = 8;

const FindingRow: React.FC<{
  f: DesignFinding;
  canDesign: boolean;
  onGoTo: DesignCheckPanelProps['onGoTo'];
  onFix: (f: DesignFinding) => void;
}> = ({ f, canDesign, onGoTo, onFix }) => (
  <li className="p-2 rounded bg-white/[0.03] border border-white/[0.05] space-y-1.5">
    <div className="flex items-start gap-2">
      <span
        className={`shrink-0 mt-0.5 px-1.5 py-px rounded text-[11px] font-semibold uppercase tracking-wide ${
          f.severity === 'look' ? 'bg-[#D4A657]/20 text-[#F2DDB3]' : 'bg-white/[0.08] text-[#C8C5BC]'
        }`}
        title={f.severity === 'look' ? 'Most likely a slip' : 'Worth a look; it may well be meant'}
      >
        {f.severity === 'look' ? 'Check' : 'Note'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium text-[#ECEAE4]">{f.title}</div>
        <div className="text-[11px] text-[#A19E95] leading-relaxed">{f.detail}</div>
      </div>
    </div>
    <div className="flex items-center justify-end gap-1.5">
      {canDesign && f.fix && (
        <button
          onClick={() => onFix(f)}
          className="px-2 py-0.5 rounded bg-[#C6A26B]/90 hover:bg-[#D5B47F] text-[#121214] text-[11px] font-medium cursor-pointer"
        >
          {f.fix.label}
        </button>
      )}
      <button
        onClick={() => onGoTo(f.pageId, f.elementId)}
        className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[#ECEAE4] text-[11px] cursor-pointer"
        aria-label={f.pageNumber > 0 ? `Go to page ${f.pageNumber}` : 'Go to the cover'}
      >
        Go to
      </button>
    </div>
  </li>
);

const KindSection: React.FC<{
  label: string;
  about: string;
  findings: DesignFinding[];
  canDesign: boolean;
  onGoTo: DesignCheckPanelProps['onGoTo'];
  onFix: (f: DesignFinding) => void;
  onFixAll: (fs: DesignFinding[]) => void;
}> = ({ label, about, findings, canDesign, onGoTo, onFix, onFixAll }) => {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const fixable = findings.filter((f) => f.fix);
  const looks = findings.filter((f) => f.severity === 'look').length;
  const shown = all ? findings : findings.slice(0, SHOWN);
  const has = findings.length > 0;
  return (
    <section className={`rounded-md border ${has ? 'bg-[#2A231A]/60 border-[#D4A657]/30' : 'bg-[#141417] border-white/[0.08]'}`}>
      <button
        onClick={() => has && setOpen((o) => !o)}
        className={`w-full px-3 py-2 flex items-center gap-1.5 text-left ${has ? 'cursor-pointer' : 'cursor-default'}`}
        aria-expanded={has ? open : undefined}
      >
        {has ? (
          open ? <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#A19E95]" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#A19E95]" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#8AA678]" />
        )}
        <span className={`text-xs font-semibold flex-1 ${has ? 'text-[#F2DDB3]' : 'text-[#ECEAE4]'}`}>
          {label} ({findings.length})
        </span>
        {has && looks > 0 && <span className="text-[11px] text-[#E6C27E]">{looks} to check</span>}
      </button>
      {has && open && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[11px] text-[#C8C5BC] leading-relaxed">{about}</p>
          {canDesign && fixable.length > 0 && (
            <button
              onClick={() => onFixAll(fixable)}
              className="w-full px-3 py-1.5 rounded bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>
                Fix all of this kind ({fixable.length})
              </span>
            </button>
          )}
          <ul className="space-y-1.5">
            {shown.map((f) => (
              <FindingRow key={f.id} f={f} canDesign={canDesign} onGoTo={onGoTo} onFix={onFix} />
            ))}
          </ul>
          {findings.length > SHOWN && (
            <button onClick={() => setAll((a) => !a)} className="text-[11px] text-[#C6A26B] hover:text-[#DFC08E] cursor-pointer">
              {all ? 'Show fewer' : `Show all ${findings.length}`}
            </button>
          )}
        </div>
      )}
      {!has && <p className="px-3 pb-2 -mt-1 text-[11px] text-[#A19E95]">Nothing to check.</p>}
    </section>
  );
};

/** the design check beside the canvas: it stays open while the book is edited and follows every change */
export const DesignCheckPanel: React.FC<DesignCheckPanelProps> = ({ project, canDesign, onGoTo, onApply, onClose }) => {
  const findings = useMemo(() => checkDesign(project), [project]);
  const groups = useMemo(() => groupFindings(findings), [findings]);
  const fixableCount = findings.filter((f) => f.fix).length;

  const fixOne = (f: DesignFinding) => {
    if (!canDesign || !f.fix) return;
    const next = f.fix.apply(project);
    if (next !== project) onApply(next);
  };
  const fixAll = (fs: DesignFinding[]) => {
    if (!canDesign) return;
    const next = applyFixes(project, fs);
    if (next !== project) onApply(next);
  };

  return (
    <aside
      aria-label="Design check"
      className="absolute right-0 top-0 bottom-0 z-[45] w-[440px] max-w-full bg-[#18181B] border-l border-white/[0.1] shadow-2xl flex flex-col"
    >
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F4F1EA] flex items-center gap-1.5">
            <ScanSearch className="w-4 h-4 text-[#C6A26B]" />
            <span>Design check</span>
          </h2>
          <p className="text-[11px] text-[#A19E95] mt-0.5">
            {findings.length === 0
              ? 'Nothing looks out of place. Updates as the book changes.'
              : `${findings.length} thing${findings.length === 1 ? '' : 's'} to look at. Updates as the book changes.`}
          </p>
        </div>
        <button onClick={onClose} aria-label="Close design check" className="p-1.5 text-[#A19E95] hover:text-white rounded cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!canDesign && findings.length > 0 && (
          <div className="p-2.5 rounded-md bg-[#141417] border border-white/[0.08] text-[11px] text-[#C8C5BC] leading-relaxed flex items-start gap-2">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C6A26B]" />
            <span>
              You can see these and go to each one. A Designer can fix them, because they change the design. Tell your
              Designer if one needs fixing.
            </span>
          </div>
        )}
        {canDesign && fixableCount > 0 && (
          <div className="p-2.5 rounded-md bg-[#141417] border border-white/[0.08] text-[11px] text-[#C8C5BC] leading-relaxed flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E6C27E]" />
            <span>
              "Check" is most likely a slip; "Note" may well be meant. Fixes change only the design, never the words or
              photos, and each one is a single step that Undo (Ctrl+Z) takes back.
            </span>
          </div>
        )}
        {groups.map((g) => (
          <KindSection
            key={g.kind}
            label={g.label}
            about={g.about}
            findings={g.findings}
            canDesign={canDesign}
            onGoTo={onGoTo}
            onFix={fixOne}
            onFixAll={fixAll}
          />
        ))}
        <p className="text-[11px] text-[#A19E95] leading-relaxed">
          Larger differences are taken as meant and are not listed, nor are covers (only colours a shade off the palette),
          full-bleed photos, rotated, locked or hidden frames, and pages of their own size. Print problems are in the
          pre-export check. Nothing here is printed or exported.
        </p>
      </div>
    </aside>
  );
};

export default DesignCheckPanel;
