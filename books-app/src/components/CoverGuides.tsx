import React from 'react';
import type { BookProject } from '../types/bookstudio';
import { coverGeometryNow, coverSlotOf, coverSpineLabel } from '../engines/coverWrap';

/* The cover's guides on the canvas (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A), drawn over a cover page while
   guides are shown and never exported. All worked out from the size, never stored (functions/lib/book-cover.js
   coverGeometry):
     the outside wrap  the two spine folds (dashed), the spine as a tinted band, each panel's safe zone (dashed green,
                       as a page's safe area), the hinge scores beside the folds (dotted), each panel named, and above the
                       spine "Spine 14.2 mm · 160 pages";
     an inside page    the glue area beside the spine, hatched, named "Glue area".
   Nothing on an inner page. */
interface CoverGuidesProps {
  project: BookProject;
  pageId: string;
  pxPerMm: number;
}

const FOLD = '#C6A26B';
const HINGE = '#E07A5F';

export const CoverGuides: React.FC<CoverGuidesProps> = ({ project, pageId, pxPerMm }) => {
  const slot = coverSlotOf(project, pageId);
  const g = slot ? coverGeometryNow(project) : null;
  if (!slot || !g) return null;
  const px = (mm: number) => `${mm * pxPerMm}px`;
  const W = g.panels.back.w;

  if (slot !== 'outside') {
    const x0 = slot === 'insideFront' ? Math.max(0, W - g.glueMm) : 0;
    return (
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20" data-cover-guides="">
        <div
          className="absolute top-0 bottom-0"
          style={{
            left: px(x0),
            width: px(Math.min(W, g.glueMm)),
            backgroundImage: 'repeating-linear-gradient(135deg, rgba(224,122,95,0.22) 0px, rgba(224,122,95,0.22) 2px, transparent 2px, transparent 7px)',
            borderLeft: slot === 'insideFront' ? `1px dashed ${HINGE}99` : undefined,
            borderRight: slot === 'insideBack' ? `1px dashed ${HINGE}99` : undefined,
          }}
        />
        <span
          className="absolute top-1.5 px-1 py-0.5 rounded bg-[#18181B]/85 text-[11px] leading-none text-[#F5CFC7] whitespace-nowrap"
          style={slot === 'insideFront' ? { right: '4px' } : { left: '4px' }}
        >
          Glue area: keep it clear
        </span>
      </div>
    );
  }

  const panelName = (x: number, w: number, label: string) => (
    <span
      className="absolute top-1.5 -translate-x-1/2 px-1 py-0.5 rounded bg-[#18181B]/75 text-[11px] leading-none text-[#ECEAE4] whitespace-nowrap"
      style={{ left: px(x + w / 2) }}
    >
      {label}
    </span>
  );
  const safe = (r: { x: number; y: number; w: number; h: number }, key: string) =>
    r.w > 0 && r.h > 0 ? (
      <div
        key={key}
        className="absolute border border-dashed border-[#6AA87E]/45"
        style={{ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) }}
      />
    ) : null;

  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-20" data-cover-guides="">
      {/* the spine */}
      <div className="absolute top-0 bottom-0" style={{ left: px(g.folds[0]), width: px(g.spineMm), backgroundColor: 'rgba(198,162,107,0.10)' }} />
      {/* each panel's safe zone */}
      {safe(g.safe.back, 'back')}
      {safe(g.safe.spine, 'spine')}
      {safe(g.safe.front, 'front')}
      {/* the hinge scores */}
      {g.hinges.map((h, i) => (
        <div key={`h${i}`} className="absolute top-0 bottom-0" style={{ left: px(h), borderLeft: `1px dotted ${HINGE}B3` }} />
      ))}
      {/* the folds */}
      {g.folds.map((f, i) => (
        <div key={`f${i}`} className="absolute" style={{ left: px(f), top: px(-g.bleedMm), bottom: px(-g.bleedMm), borderLeft: `1px dashed ${FOLD}` }} />
      ))}
      {panelName(0, W, 'Back cover')}
      {panelName(g.panels.front.x, W, 'Front cover')}
      {/* the spine's width, above the trim */}
      <span
        className="absolute -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#26231D] border border-[#C6A26B]/50 text-[11px] leading-none text-[#E6C790] font-mono-tabular whitespace-nowrap"
        style={{ left: px(g.folds[0] + g.spineMm / 2), top: `calc(${px(-g.bleedMm)} - 22px)` }}
      >
        {coverSpineLabel(project)}
      </span>
    </div>
  );
};
