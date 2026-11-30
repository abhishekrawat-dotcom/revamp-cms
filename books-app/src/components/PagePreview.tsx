import React from 'react';
import type { BookElement, BookPage, BookTemplate } from '../types/bookstudio';
import { renderInfographicToSvgString } from '../engines/infographicEngine';

/* A page drawn as the editor's preview draws it (photos with their crop, text with its styles, live charts): the
   template library's cards, its full preview and My Templates all use it. */

/* ---------- page previews ---------- */

const PT_TO_MM = 25.4 / 72;

/** an infographic's SVG, sized to fill its frame */
function fittedInfographicSvg(el: BookElement): string {
  if (!el.infographic) return '';
  return renderInfographicToSvgString(el.infographic, Math.round(el.widthMm * 3.2), Math.round(el.heightMm * 3.2)).replace(
    /^<svg([^>]*?) width="[\d.]+" height="[\d.]+"/,
    '<svg$1 width="100%" height="100%" preserveAspectRatio="xMidYMid meet"'
  );
}

function PreviewElement({ el, pxPerMm, pageNumber }: { el: BookElement; pxPerMm: number; pageNumber: number }) {
  const box: React.CSSProperties = {
    position: 'absolute',
    left: el.xMm * pxPerMm,
    top: el.yMm * pxPerMm,
    width: el.widthMm * pxPerMm,
    height: el.heightMm * pxPerMm,
    opacity: el.opacity ?? 1,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    overflow: 'hidden',
  };
  if (el.type === 'image') {
    const im = el.image;
    if (!im?.src) {
      /* an empty frame: the tint behind it shows, as it prints; its name only when the page is large enough to read */
      return (
        <div style={{ ...box, outline: '1px dashed rgba(0,0,0,0.18)', outlineOffset: -1 }}>
          {pxPerMm >= 1.2 && (
            <div className="w-full h-full flex items-center justify-center px-2 text-center text-[11px] leading-snug text-black/45">
              {el.name}
            </div>
          )}
        </div>
      );
    }
    const filter = [
      im.brightness !== undefined && im.brightness !== 100 ? `brightness(${im.brightness}%)` : '',
      im.contrast !== undefined && im.contrast !== 100 ? `contrast(${im.contrast}%)` : '',
      im.grayscale ? `grayscale(${im.grayscale}%)` : '',
      im.sepia ? `sepia(${im.sepia}%)` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <div style={{ ...box, borderRadius: (im.borderRadiusMm || 0) * pxPerMm }}>
        <img
          src={im.src}
          alt={im.alt || el.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: im.fit || 'cover',
            objectPosition: `${im.focalX ?? 50}% ${im.focalY ?? 50}%`,
            transform: `scale(${im.zoom || 1})`,
            filter: filter || undefined,
          }}
        />
      </div>
    );
  }
  if ((el.type === 'shape' || el.type === 'line' || el.type === 'decorative') && el.shape) {
    const sh = el.shape;
    if (el.type === 'line' || sh.shapeKind === 'rule') {
      return (
        <div style={{ ...box, display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              borderTopWidth: Math.max(0.5, (sh.strokeWidthMm || 0.4) * pxPerMm),
              borderTopStyle: sh.dashStyle || 'solid',
              borderTopColor: sh.stroke || '#C6A26B',
            }}
          />
        </div>
      );
    }
    return (
      <div
        style={{
          ...box,
          backgroundColor: sh.fill || 'transparent',
          borderWidth: sh.strokeWidthMm > 0 ? sh.strokeWidthMm * pxPerMm : 0,
          borderStyle: sh.dashStyle || 'solid',
          borderColor: sh.stroke || 'transparent',
          borderRadius: sh.shapeKind === 'ellipse' ? '9999px' : (sh.cornerRadiusMm || 0) * pxPerMm,
        }}
      />
    );
  }
  if (el.type === 'infographic' && el.infographic) {
    return <div style={box} dangerouslySetInnerHTML={{ __html: fittedInfographicSvg(el) }} />;
  }
  if (el.textStyle && (el.type === 'text' || el.type === 'header' || el.type === 'footer' || el.type === 'pageNumber' || el.type === 'logo')) {
    const ts = el.textStyle;
    return (
      <div
        style={{
          ...box,
          display: 'flex',
          flexDirection: 'column',
          padding: (ts.insetMm || 0) * pxPerMm,
          justifyContent: ts.verticalAlign === 'middle' ? 'center' : ts.verticalAlign === 'bottom' ? 'flex-end' : 'flex-start',
        }}
      >
        <div
          style={{
            fontFamily: `"${ts.fontFamily}", serif`,
            fontSize: ts.fontSizePt * PT_TO_MM * pxPerMm,
            fontWeight: ts.fontWeight,
            fontStyle: ts.fontStyle || 'normal',
            color: ts.color,
            lineHeight: ts.lineHeight,
            letterSpacing: `${ts.letterSpacingEm}em`,
            textAlign: ts.textAlign,
            textTransform: ts.textTransform || 'none',
            columnCount: ts.columns || 1,
            columnGap: (ts.columnGapMm || 5) * pxPerMm,
            whiteSpace: 'pre-wrap',
          }}
        >
          {el.type === 'pageNumber'
            ? (el.text || '{{page}}').replace('{{page}}', String(pageNumber).padStart(2, '0'))
            : el.text || ''}
        </div>
      </div>
    );
  }
  return null;
}

/** one page drawn as the editor's preview draws it: photos with their crop, text with its styles, live charts */
export const PagePreview = React.memo(function PagePreview({
  page,
  widthMm,
  heightMm,
  pxPerMm,
  pageNumber,
}: {
  page: BookPage;
  widthMm: number;
  heightMm: number;
  pxPerMm: number;
  pageNumber: number;
}) {
  return (
    <div
      style={{
        position: 'relative',
        width: widthMm * pxPerMm,
        height: heightMm * pxPerMm,
        backgroundColor: page.backgroundColor,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {[...page.elements]
        .filter((e) => !e.hidden)
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((el) => (
          <PreviewElement key={el.id} el={el} pxPerMm={pxPerMm} pageNumber={pageNumber} />
        ))}
    </div>
  );
});

/** the cover and a few spreads of a template, side by side, scaled to fit the given box */
export function TemplateShowcase({
  template,
  pages,
  showcase,
  maxHeightPx,
  maxWidthPx,
}: {
  template: BookTemplate;
  pages: BookPage[];
  showcase: number[][];
  maxHeightPx: number;
  maxWidthPx: number;
}) {
  const { widthMm: W, heightMm: H } = template.dimensions;
  const groups = showcase.map((g) => g.filter((i) => pages[i]));
  const gapPx = 12;
  const totalMm = groups.reduce((s, g) => s + g.length * W, 0);
  const pxPerMm = Math.min(maxHeightPx / H, (maxWidthPx - gapPx * Math.max(0, groups.length - 1)) / Math.max(1, totalMm));
  return (
    <div className="flex items-end" style={{ gap: gapPx }}>
      {groups.map((g) => (
        <div key={g.join('-')} className="flex shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
          {g.map((i) => (
            <PagePreview key={pages[i].id} page={pages[i]} widthMm={W} heightMm={H} pxPerMm={pxPerMm} pageNumber={i + 1} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** pages side by side (a spread, or one page), each drawn at `pxPerMm`, numbered from `firstNumber` */
export function SpreadPreview({
  pages,
  widthMm,
  heightMm,
  pxPerMm,
  firstNumber,
}: {
  pages: BookPage[];
  widthMm: number;
  heightMm: number;
  pxPerMm: number;
  firstNumber: number;
}) {
  return (
    <div className="flex shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      {pages.map((p, i) => (
        <PagePreview key={p.id} page={p} widthMm={widthMm} heightMm={heightMm} pxPerMm={pxPerMm} pageNumber={firstNumber + i} />
      ))}
    </div>
  );
}
