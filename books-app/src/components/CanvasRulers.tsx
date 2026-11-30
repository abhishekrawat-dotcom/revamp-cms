import React, { useEffect, useState } from 'react';
import type { MeasurementUnit } from '../types/bookstudio';
import { RULER_PX, rulerSegments, rulerTicks, type RulerPage } from '../engines/zoom';

/* The canvas's rulers (design team feedback, 30 Nov 2026): pinned at the canvas's top and left edges while the spread
   scrolls under them, following the scroll and the zoom. Each page counts from its own top-left trim, in the book's
   unit, as a frame's X and Y do. Only the rulers draw again on a scroll (not the pages). */
export function CanvasRulers({
  viewportRef,
  pages,
  activePageId,
  pxPerMm,
  unit,
}: {
  /** the scrolling canvas */
  viewportRef: React.RefObject<HTMLDivElement | null>;
  /** the pages as the ruler sees them, on the stage (BookCanvas) */
  pages: RulerPage[];
  activePageId: string;
  pxPerMm: number;
  unit: MeasurementUnit;
}) {
  const [view, setView] = useState({ left: 0, top: 0, w: 0, h: 0 });
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setView((v) =>
        v.left === vp.scrollLeft && v.top === vp.scrollTop && v.w === vp.clientWidth && v.h === vp.clientHeight
          ? v
          : { left: vp.scrollLeft, top: vp.scrollTop, w: vp.clientWidth, h: vp.clientHeight }
      );
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    read();
    vp.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onScroll) : null;
    ro?.observe(vp);
    return () => {
      vp.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [viewportRef]);
  /* the stage changed (a zoom, another spread): read the scroll again once it has been set */
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    setView((v) =>
      v.left === vp.scrollLeft && v.top === vp.scrollTop && v.w === vp.clientWidth && v.h === vp.clientHeight
        ? v
        : { left: vp.scrollLeft, top: vp.scrollTop, w: vp.clientWidth, h: vp.clientHeight }
    );
  }, [viewportRef, pages, pxPerMm]);

  const xTicks = rulerTicks(rulerSegments('x', pages, activePageId, view.left, view.w), pxPerMm, unit);
  const yTicks = rulerTicks(rulerSegments('y', pages, activePageId, view.top, view.h), pxPerMm, unit);
  const S = RULER_PX;
  return (
    <>
      {/* the corner: the book's unit */}
      <div
        aria-hidden="true"
        className="absolute top-0 left-0 z-20 bg-[#18181B] border-r border-b border-white/[0.1] flex items-center justify-center font-mono-tabular text-[11px] text-[#8F8C84] select-none pointer-events-none"
        style={{ width: S, height: S }}
      >
        {unit}
      </div>
      {/* the top ruler */}
      <svg
        aria-hidden="true"
        className="absolute top-0 z-20 bg-[#18181B] border-b border-white/[0.1] select-none pointer-events-none"
        style={{ left: S, right: 0, height: S }}
        width={Math.max(0, view.w)}
        height={S}
        shapeRendering="crispEdges"
      >
        {xTicks.map((t, i) => (
          <line key={i} x1={Math.round(t.at) + 0.5} x2={Math.round(t.at) + 0.5} y1={t.major ? 3 : S - 5} y2={S} stroke="rgba(255,255,255,0.28)" />
        ))}
        {xTicks.map((t, i) =>
          t.label !== undefined ? (
            <text key={`l${i}`} x={Math.round(t.at) + 3} y={11} fontSize={11} fill="#8F8C84" className="font-mono-tabular">
              {t.label}
            </text>
          ) : null
        )}
      </svg>
      {/* the left ruler */}
      <svg
        aria-hidden="true"
        className="absolute left-0 z-20 bg-[#18181B] border-r border-white/[0.1] select-none pointer-events-none"
        style={{ top: S, bottom: 0, width: S }}
        width={S}
        height={Math.max(0, view.h)}
        shapeRendering="crispEdges"
      >
        {yTicks.map((t, i) => (
          <line key={i} y1={Math.round(t.at) + 0.5} y2={Math.round(t.at) + 0.5} x1={t.major ? 3 : S - 5} x2={S} stroke="rgba(255,255,255,0.28)" />
        ))}
        {yTicks.map((t, i) =>
          t.label !== undefined ? (
            <text
              key={`l${i}`}
              x={11}
              y={Math.round(t.at) + 3}
              fontSize={11}
              fill="#8F8C84"
              className="font-mono-tabular"
              transform={`rotate(-90 11 ${Math.round(t.at) + 3})`}
              textAnchor="end"
            >
              {t.label}
            </text>
          ) : null
        )}
      </svg>
    </>
  );
}
