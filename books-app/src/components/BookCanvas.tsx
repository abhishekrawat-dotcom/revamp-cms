import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Crop, Hand, RotateCw } from 'lucide-react';
import type {
  BookElement,
  BookPage,
  BookProject,
  ImageAsset,
  InDesignTool,
  PageDimensions,
  PageRotation,
} from '../types/bookstudio';
import { formatMeasurement, mmToUnit } from '../engines/dimensionEngine';
import { renderInfographicToSvgString } from '../engines/infographicEngine';
import { measureTextOverflow } from '../engines/textEngine';
import { useFontsVersion } from '../engines/textMeasure';
import { FRAME_TEXT_CLASS, frameTextBoxStyle, frameTextStyle, shownTextOf, textBlocksOf } from '../engines/frameText';
import { framesAtPoint, nextFrameBehind } from '../engines/layerOrder';
import { isDoublePress } from '../engines/gestureHistory';
import {
  fadeBoxes,
  orderKeyOf,
  planLeaf,
  turnOf,
  turnStyleOf,
  viewModeOf,
  type PageView,
  type PlanPage,
} from '../engines/pageTurn';
import { pageGrid } from '../engines/layoutSuggest';
import { drawnPage, findPage, pageRef, readingSequence, type DrawnFrame, type DrawnPage } from '../engines/pageFaces';
import { COVER_SLOT_LABEL, coverGridBook, coverSnapLines } from '../engines/coverWrap';
import { CoverGuides } from './CoverGuides';
import { isSpreadFrame, spreadOf, spreadSnapLines } from '../engines/spreadFrames';
import {
  buildSnapContext,
  dragAxisHeld,
  guidesForRect,
  rotatedBounds,
  snapMove,
  snapPoint,
  snapResize,
  snapToleranceMm,
  unionBox,
  type SmartGuide,
  type SnapContext,
  type SpacingMark,
} from '../engines/snap';
import {
  anchorScroll,
  PX_PER_MM_AT_100,
  RULER_PX,
  stageLayout,
  wheelZoom,
  type RulerPage,
} from '../engines/zoom';
import { CanvasRulers } from './CanvasRulers';
import type { ComponentDragKind } from './LeftSidebar';
import { PageTurn, prefersReducedMotion, type ActiveTurn, type VisiblePage } from './PageTurn';
import { TextFrameEditor } from './TextFrameEditor';

/* 100% is real size on screen (engines/zoom.ts): 96 px to the inch */
const BASE_PX_PER_MM = PX_PER_MM_AT_100;
/** a press that moves less than this is a click (it selects), not a drag: a frame never jumps to a guide on a click */
const DRAG_THRESHOLD_PX = 3;
/** how far each page's content reaches over the spine when both pages are shown (no hairline where they meet) */
const SPINE_SEAM_PX = 1;
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** the frames whose words are typed on the page (a page number frame's are its page's number) */
const TEXT_EDIT_TYPES = new Set<BookElement['type']>(['text', 'header', 'footer', 'logo']);

/** an empty photo frame's tooltip: its name (and the photo it is meant for), and what to do with it */
function emptyFrameTip(el: BookElement): string {
  const brief = el.image?.alt && el.image.alt !== 'Empty image frame' && el.image.alt !== el.name ? el.image.alt : '';
  return `${[el.name || 'Photo frame', brief].filter(Boolean).join(' · ')}: drag a photograph here, or choose one in Properties`;
}

/* What a frame draws (its photo, shape, chart or words): shared by the editor's pages and the turning leaf (PageTurn),
   so a page in mid-turn is the page itself. `textEditor`, while a frame's words are being typed, takes the place of its
   drawn words (the same style and blocks, engines/frameText.ts). `preview`: the page as it prints (Preview, the
   turning leaf): an empty photo frame draws nothing. Exported for functions/lib/books-frames.test.js. */
export function FrameArt({
  el,
  pageNumber,
  pxPerMm,
  textEditor,
  preview = false,
}: {
  el: BookElement;
  pageNumber: number;
  pxPerMm: number;
  textEditor?: React.ReactNode;
  preview?: boolean;
}) {
  return (
    <>
      {/* IMAGE FRAME (see-through: a photo set to fit shows what is under it, as it prints) */}
      {el.type === 'image' && (
        <div
          className="w-full h-full overflow-hidden relative"
          style={{
            borderRadius: `${(el.image?.borderRadiusMm || 0) * pxPerMm}px`,
          }}
        >
          {el.image?.src ? (
            <img
              src={el.image.src}
              alt={el.image.alt || el.name}
              draggable={false}
              referrerPolicy="no-referrer"
              className="w-full h-full select-none pointer-events-none"
              style={{
                objectFit: el.image.fit || 'cover',
                objectPosition: `${el.image.focalX ?? 50}% ${el.image.focalY ?? 50}%`,
                transform: `scale(${el.image.zoom || 1})`,
                filter: [
                  el.image.brightness !== undefined && el.image.brightness !== 100
                    ? `brightness(${el.image.brightness}%)`
                    : '',
                  el.image.contrast !== undefined && el.image.contrast !== 100
                    ? `contrast(${el.image.contrast}%)`
                    : '',
                  el.image.grayscale ? `grayscale(${el.image.grayscale}%)` : '',
                  el.image.sepia ? `sepia(${el.image.sepia}%)` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
              }}
            />
          ) : preview ? null : (
            /* an empty photo frame, as InDesign draws one: a thin edge and a cross, no words and no fill (what is
               under it shows, as it prints); its name is in the tooltip and the Layers panel. Preview, the turning
               leaf, thumbnails and exports draw nothing. */
            <div title={emptyFrameTip(el)} data-empty-photo-frame="" className="w-full h-full relative border border-[#9E998F]/80">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <line x1="0" y1="0" x2="100" y2="100" stroke="#9E998F" strokeOpacity="0.8" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <line x1="100" y1="0" x2="0" y2="100" stroke="#9E998F" strokeOpacity="0.8" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
          )}
        </div>
      )}

      {/* SHAPE / LINE / DECORATIVE */}
      {(el.type === 'shape' || el.type === 'line' || el.type === 'decorative') &&
        el.shape && (
          el.type === 'line' || el.shape.shapeKind === 'rule' ? (
            <div className="w-full h-full flex items-center">
              <div
                className="w-full"
                style={{
                  borderTopWidth: `${Math.max(1, (el.shape.strokeWidthMm || 0.4) * pxPerMm)}px`,
                  borderTopStyle: el.shape.dashStyle || 'solid',
                  borderTopColor: el.shape.stroke || '#C6A26B',
                }}
              />
            </div>
          ) : (
            <div
              className="w-full h-full"
              style={{
                backgroundColor: el.shape.fill || 'transparent',
                borderWidth:
                  el.shape.strokeWidthMm > 0
                    ? `${el.shape.strokeWidthMm * pxPerMm}px`
                    : 0,
                borderStyle: el.shape.dashStyle || 'solid',
                borderColor: el.shape.stroke || 'transparent',
                borderRadius:
                  el.shape.shapeKind === 'ellipse'
                    ? '50%'
                    : `${(el.shape.cornerRadiusMm || 0) * pxPerMm}px`,
              }}
            />
          )
        )}

      {/* INFOGRAPHIC SVG */}
      {/* the chart fills its frame at any zoom (its SVG has a viewBox; drawn at its own pixel size it showed
          oversized and cut off) */}
      {el.type === 'infographic' && el.infographic && (
        <div
          className="w-full h-full overflow-hidden pointer-events-none [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{
            __html: renderInfographicToSvgString(
              el.infographic,
              Math.round(el.widthMm * 3.2),
              Math.round(el.heightMm * 3.2)
            ),
          }}
        />
      )}

      {/* TEXT / HEADER / FOOTER / PAGE NUMBER / LOGO: drawn and typed alike (engines/frameText.ts) */}
      {(el.type === 'text' ||
        el.type === 'header' ||
        el.type === 'footer' ||
        el.type === 'pageNumber' ||
        el.type === 'logo') &&
        el.textStyle && (
          <div style={frameTextBoxStyle(el.textStyle, pxPerMm)}>
            {textEditor ? (
              textEditor
            ) : (
              <div className={`${FRAME_TEXT_CLASS} select-none pointer-events-none`} style={frameTextStyle(el, pxPerMm, pageNumber)}>
                {textBlocksOf(shownTextOf(el, pageNumber)).map((para, pi) => (
                  <div key={pi}>{para}</div>
                ))}
              </div>
            )}
          </div>
        )}
    </>
  );
}

/* A page drawn clean, as in preview (no guides, rulers, outlines, handles or caption): the turning leaf's faces and
   the pages under it. Drawn once per turn (memoised); isolated, so a frame's own stacking order stays inside it.
   `frames` and `dim`: what the page draws and its size (its DrawnPage, engines/pageFaces.ts); without them, the page
   alone, at its own size in the book. */
export const CleanPage = React.memo(function CleanPage({
  page,
  pageNumber,
  pxPerMm,
  paper,
  bookDimensions,
  frames,
  dim: drawnDim,
}: {
  page: BookPage;
  pageNumber: number;
  pxPerMm: number;
  paper: string;
  bookDimensions: PageDimensions;
  frames?: DrawnFrame[];
  dim?: PageDimensions;
}) {
  // words that don't fit are drawn as the PDF prints them, measured with the real font: drawn again once it arrives
  useFontsVersion();
  const alone = frames && drawnDim ? null : drawnPage({ pages: [page], dimensions: bookDimensions }, pageRef(page.id), page);
  const dim = drawnDim || alone.dim;
  const shown = frames || alone.frames;
  return (
    <div
      style={{
        position: 'relative',
        isolation: 'isolate',
        width: `${dim.widthMm * pxPerMm}px`,
        height: `${dim.heightMm * pxPerMm}px`,
        backgroundColor: page.backgroundColor || paper,
      }}
    >
      <div className="absolute inset-0 overflow-hidden">
        {shown
          .filter((f) => !f.el.hidden)
          .sort((a, b) => a.el.zIndex - b.el.zIndex)
          .map(({ el, dxMm }) => (
            <div
              key={el.id}
              className="absolute"
              style={{
                left: `${(el.xMm + dxMm) * pxPerMm}px`,
                top: `${el.yMm * pxPerMm}px`,
                width: `${el.widthMm * pxPerMm}px`,
                height: `${el.heightMm * pxPerMm}px`,
                transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                opacity: el.opacity ?? 1,
                zIndex: el.zIndex,
              }}
            >
              <FrameArt el={el} pageNumber={pageNumber} pxPerMm={pxPerMm} preview />
            </div>
          ))}
      </div>
    </div>
  );
});

interface BookCanvasProps {
  project: BookProject;
  /** the pages shown, each with where the reader meets it (and, for a panel of the cover's wrap, which face it is) */
  visiblePages: VisiblePage[];
  /** the editor's view; when it is not given it is worked out from the pages shown (only the cover, or a last page
      alone, is ambiguous: the mode seen before is kept) */
  viewMode?: 'spread' | 'single';
  activePageId: string;
  selectedElementIds: string[];
  zoom: number;
  canvasViewRotation: PageRotation;
  showGuides: boolean;
  /** View › Show bleed: what runs into the bleed is shown past the outer trim, under a veil (never at a spread's spine,
      where the facing page is; Preview shows the trim only) */
  showBleed?: boolean;
  showRulers: boolean;
  snapToGrid: boolean;
  snapToObjects: boolean;
  previewMode: boolean;
  activeTool: InDesignTool;
  /** false for a Content editor: frames are selected and their words and photos edited, never moved, resized,
      rotated or drawn (the design's) */
  canDesign: boolean;
  onSelectPage: (pageId: string) => void;
  onSelectElements: (pageId: string, ids: string[]) => void;
  onUpdateElement: (
    pageId: string,
    elementId: string,
    patch: Partial<BookElement>,
    commitHistory?: boolean
  ) => void;
  /** several frames at once (a selection or a group moved together); without it each is updated on its own */
  onUpdateElements?: (
    pageId: string,
    patches: Array<{ id: string; patch: Partial<BookElement> }>,
    commitHistory?: boolean
  ) => void;
  /** a gesture on the canvas has ended (a drag, a resize, a turn, moving a photo in its frame, drawing a frame, a
      typing session in a frame): App records its unrecorded changes as ONE undo step (nothing when nothing changed) */
  onGestureEnd?: () => void;
  onDropComponent: (pageId: string, kind: ComponentDragKind, xMm: number, yMm: number) => void;
  onDropImageOnPage: (
    pageId: string,
    asset: ImageAsset,
    xMm: number,
    yMm: number,
    targetElementId?: string
  ) => void;
  onCreateDrawnElement: (
    pageId: string,
    tool: InDesignTool,
    rectMm: { xMm: number; yMm: number; widthMm: number; heightMm: number }
  ) => void;
  /** one InDesign zoom step in (1) or out (-1): the zoom tool */
  onZoomStep: (dir: 1 | -1) => void;
  /** a zoom chosen on the canvas: a pinch, or Cmd/Ctrl + the wheel (kept about the pointer) */
  onZoomTo?: (zoom: number) => void;
  /** after Fit Page / Fit Spread: once the canvas is at `zoom`, the page being worked on (or the spread) is scrolled to
      the middle of the window */
  focusRequest?: { seq: number; target: 'page' | 'spread'; zoom: number } | null;
  onSelectTool: (tool: InDesignTool) => void;
  onRotateCanvasView: (dir: 'cw' | 'ccw') => void;
  onToggleSnapGrid: () => void;
  onToggleSnapObjects: () => void;
  onExitPreview: () => void;
  /** "Edit myself" (the Properties panel): the frame whose words to type on the page, once per new `seq` */
  editTextRequest?: { elementId: string; seq: number } | null;
  /** a right-click on a frame (it is selected first): the frame menu opens there (App.tsx, FrameContextMenu) */
  onFrameContextMenu?: (at: { pageId: string; elementId: string; x: number; y: number }) => void;
  /** frames dragged across a spread's spine go to the facing page (engines/spreadFrames.ts moveFramesToPage): taken off
      `fromPageId`, put on `toPageId` `dxMm` further right; part of the gesture (one undo step when it ends) */
  onMoveFrames?: (fromPageId: string, toPageId: string, ids: string[], dxMm: number) => void;
}

/** the smart guides and equal-spacing marks to draw, in the moving page's mm */
interface GuideView {
  pageId: string;
  guides: SmartGuide[];
  spacing: SpacingMark[];
  /** the guides are in the mm of a page not shown (a spread frame's left page, in single-page view): drawn this far
      right on `pageId`, the page that shows it */
  dxMm?: number;
}

interface DrawDraft {
  pageId: string;
  tool: InDesignTool;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

const DRAW_TOOLS = new Set<InDesignTool>([
  'type',
  'frame_image',
  'rect',
  'ellipse',
  'line',
  'infographic',
]);

export const BookCanvas: React.FC<BookCanvasProps> = ({
  project,
  visiblePages,
  viewMode,
  activePageId,
  selectedElementIds,
  zoom,
  canvasViewRotation,
  showGuides,
  showBleed = true,
  showRulers,
  snapToGrid,
  snapToObjects,
  previewMode,
  activeTool,
  canDesign,
  onSelectPage,
  onSelectElements,
  onUpdateElement,
  onUpdateElements,
  onGestureEnd,
  onDropComponent,
  onDropImageOnPage,
  onCreateDrawnElement,
  onZoomStep,
  onZoomTo,
  focusRequest,
  onSelectTool,
  onRotateCanvasView,
  onToggleSnapGrid,
  onToggleSnapObjects,
  onExitPreview,
  editTextRequest,
  onFrameContextMenu,
  onMoveFrames,
}) => {
  const pxPerMm = BASE_PX_PER_MM * zoom;
  // fit is measured with each frame's real font: once a font has loaded, every frame is measured again
  useFontsVersion();
  /* what each page shown draws (engines/pageFaces.ts): its size and its frames, each with the page that holds it and how
     far from its place there it is drawn; a page as the caller holds it (a turning leaf's face) is drawn as held */
  const drawnOf = useCallback(
    (vp: VisiblePage): DrawnPage => drawnPage(project, vp.ref || pageRef(vp.page.id), vp.page) as DrawnPage,
    [project]
  );
  const shownPages = useMemo(() => visiblePages.map(drawnOf), [visiblePages, drawnOf]);
  /** the frames drawn on a page shown */
  const framesShownOn = (pageId: string): DrawnFrame[] => shownPages.find((d) => d.page.id === pageId)?.frames || [];
  /** how many pages a reader meets, the cover's faces included (the view's mode at the last one) */
  const readingCount = useMemo(() => readingSequence(project).length, [project]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [croppingImageId, setCroppingImageId] = useState<string | null>(null);
  const [panMode, setPanMode] = useState(false);
  const [guideView, setGuideView] = useState<GuideView | null>(null);
  const [drawDraft, setDrawDraft] = useState<DrawDraft | null>(null);
  const [dragHud, setDragHud] = useState<{ xMm: number; yMm: number; wMm: number; hMm: number } | null>(
    null
  );
  const viewportRef = useRef<HTMLDivElement>(null);

  /* ---------- turning the pages (PageTurn.tsx; when, engines/pageTurn.ts) ----------
     The real pages are always the ones now shown, at once (a click, a drag or typing never waits); a turn is drawn
     above them only while it runs. A turn is one spread forward or back (one page in single view); several at once is
     one quick turn to the destination; the same spread drawn again (an edit, an autosave, a zoom), another view mode,
     another book or a change of the book's page order is never a turn. */
  const containerRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState<ActiveTurn | null>(null);
  const turnSeqRef = useRef(0);
  const shownRef = useRef<{ view: PageView; pages: VisiblePage[] } | null>(null);
  const firstShownIndex = visiblePages.length ? visiblePages[0].readingIndex : -1;
  const orderKey = useMemo(() => orderKeyOf(project.pages.map((p) => p.id)), [project.pages]);
  const viewKey = `${project.id}|${viewMode ?? ''}|${firstShownIndex}|${visiblePages.map((v) => v.page.id).join(',')}|${orderKey}`;
  const sizesOf = useCallback(
    (list: VisiblePage[]): PlanPage[] =>
      list.map((vp) => {
        const d = drawnOf(vp).dim;
        return { index: vp.readingIndex, w: d.widthMm * pxPerMm, h: d.heightMm * pxPerMm };
      }),
    [drawnOf, pxPerMm]
  );
  /* a zoom changes every size a running turn was planned with: it ends at once (declared before the turn's own effect,
     so a zoom and a turn in the same moment still turn, at the new size) */
  const turnPxRef = useRef(pxPerMm);
  useLayoutEffect(() => {
    if (turnPxRef.current === pxPerMm) return;
    turnPxRef.current = pxPerMm;
    setTurn(null);
  }, [pxPerMm]);
  useLayoutEffect(() => {
    const prev = shownRef.current;
    const mode = viewMode ?? viewModeOf(visiblePages.length, firstShownIndex, readingCount, prev?.view.mode);
    const view: PageView = { firstPageIndex: firstShownIndex, count: visiblePages.length, mode, bookId: project.id, orderKey };
    shownRef.current = { view, pages: visiblePages };
    const t = turnOf(prev?.view, view);
    if (!prev || t.kind === 'none') {
      setTurn(null);
      return;
    }
    const dir: 1 | -1 = t.distance > 0 ? 1 : -1;
    const leafPossible = mode === 'spread' && !!planLeaf(sizesOf(prev.pages), sizesOf(visiblePages), dir);
    const { style, durationMs } = turnStyleOf(t, mode, prefersReducedMotion(), leafPossible);
    if (style === 'none') {
      setTurn(null);
      return;
    }
    /* the free height above and below the spread, read once as the turn begins (the lifted leaf may rise into it but
       never past the canvas's edge, so a turn never makes the canvas scroll); a quarter-turned view keeps to the
       stage's margins */
    let roomY = 0;
    const vp = viewportRef.current;
    const box = containerRef.current;
    if (style === 'leaf' && vp && box && canvasViewRotation % 180 === 0) {
      const v = vp.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const top = v.top + vp.clientTop;
      roomY = Math.max(0, Math.min(b.top - top, top + vp.clientHeight - b.bottom) - 2);
    }
    /* a new turn replaces the one running (it stops at once): never a queue */
    turnSeqRef.current += 1;
    setTurn({ id: turnSeqRef.current, kind: t.kind, dir, style, durationMs, roomY, from: prev.pages, to: visiblePages });
    // only when what is shown changes (viewKey); the page content kept for the leaf is refreshed below on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);
  useLayoutEffect(() => {
    if (shownRef.current) shownRef.current.pages = visiblePages;
  });
  const endTurn = useCallback((id: number) => setTurn((t) => (t && t.id === id ? null : t)), []);
  const turnPlan = useMemo(
    () => (turn && turn.style === 'leaf' ? planLeaf(sizesOf(turn.from), sizesOf(turn.to), turn.dir, turn.roomY) : null),
    [turn, sizesOf]
  );
  const turnFade = useMemo(() => {
    if (!turn || turn.style !== 'fade') return null;
    const to = sizesOf(turn.to);
    const w = to.reduce((s, p) => s + p.w, 0);
    const h = Math.max(...to.map((p) => p.h));
    return { boxes: fadeBoxes(sizesOf(turn.from), w, h), w, h };
  }, [turn, sizesOf]);
  /* the real page the leaf lands on stays invisible until it lands (opacity, so it is still the page a click reaches) */
  const turnHiddenPageId =
    turn && turnPlan && turnPlan.hiddenTo !== null ? turn.to[turnPlan.hiddenTo]?.page.id ?? null : null;
  const paperColor = project.designSystem.colors.paper;
  const renderCleanPage = useCallback(
    (vp: VisiblePage) => {
      const d = drawnOf(vp);
      return (
        <CleanPage
          page={vp.page}
          pageNumber={vp.pageNumber}
          pxPerMm={pxPerMm}
          paper={paperColor}
          bookDimensions={project.dimensions}
          frames={d.frames}
          dim={d.dim}
        />
      );
    },
    [pxPerMm, paperColor, project.dimensions, drawnOf]
  );
  const spinePx = visiblePages.length === 2 ? shownPages[0].dim.widthMm * pxPerMm : 0;

  /* ---------- the viewport: real scrolling, zoom about the pointer, pan (design team feedback, 30 Nov 2026) ----------
     <main> is a fixed frame (the canvas strip, the HUD and the rulers are pinned in it); inside it the viewport scrolls
     a stage sized to the spread plus a pasteboard (engines/zoom.ts stageLayout), centred while it is smaller than the
     window, so every part of a zoomed spread can be scrolled to. A zoom keeps the point under the pointer (or the
     window's centre) in place; pan (Space + drag, the Hand tool, the middle button) scrolls. */
  const rulerPx = showRulers && !previewMode ? RULER_PX : 0;
  const [viewSize, setViewSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const measure = () =>
      setViewSize((v) => (v.w === vp.clientWidth && v.h === vp.clientHeight ? v : { w: vp.clientWidth, h: vp.clientHeight }));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);
  /* where each page shown sits in the spread (mm from the spread's top-left trim; pages of different heights are
     centred, as the row draws them) */
  const spreadGeom = useMemo(() => {
    const dims = shownPages.map((d) => d.dim);
    const heightMm = dims.reduce((m, d) => Math.max(m, d.heightMm), 0);
    let x = 0;
    const pages = visiblePages.map((vp, i) => {
      const d = dims[i];
      const g = { pageId: vp.page.id, pageIndex: vp.pageNumber - 1, leftMm: x, topMm: (heightMm - d.heightMm) / 2, widthMm: d.widthMm, heightMm: d.heightMm };
      x += d.widthMm;
      return g;
    });
    const bleedMm = dims.reduce((m, d) => Math.max(m, Number(d.bleedMm) || 0), 0);
    return { pages, widthMm: x, heightMm, bleedMm };
  }, [visiblePages, shownPages]);
  const turnedView = canvasViewRotation === 90 || canvasViewRotation === 270;
  const bleedBoxPx = spreadGeom.bleedMm * pxPerMm;
  const boxW = spreadGeom.widthMm * pxPerMm + bleedBoxPx * 2;
  const boxH = spreadGeom.heightMm * pxPerMm + bleedBoxPx * 2;
  const rotW = turnedView ? boxH : boxW;
  const rotH = turnedView ? boxW : boxH;
  const stage = useMemo(() => stageLayout(rotW, rotH, viewSize.w, viewSize.h), [rotW, rotH, viewSize.w, viewSize.h]);

  /* the zoom about a point: the scroll before (kept from scroll events, so a stage that shrank and clamped the scroll
     doesn't lose it), the stage before, and the point a pinch or the zoom tool asked for */
  const lastScrollRef = useRef({ left: 0, top: 0 });
  const lastStageRef = useRef<{ px: number; offX: number; offY: number } | null>(null);
  const zoomAnchorRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const focusDoneRef = useRef(0);
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !(viewSize.w > 0 && viewSize.h > 0)) return;
    const prev = lastStageRef.current;
    lastStageRef.current = { px: pxPerMm, offX: stage.offX, offY: stage.offY };
    let left: number | null = null;
    let top: number | null = null;
    if (!prev) {
      left = Math.max(0, (stage.stageW - vp.clientWidth) / 2);
      top = Math.max(0, (stage.stageH - vp.clientHeight) / 2);
    } else if (Math.abs(prev.px - pxPerMm) > 1e-9) {
      const a = zoomAnchorRef.current;
      const r = vp.getBoundingClientRect();
      const px = a ? a.clientX - r.left - vp.clientLeft : vp.clientWidth / 2;
      const py = a ? a.clientY - r.top - vp.clientTop : vp.clientHeight / 2;
      const next = anchorScroll(
        { scrollLeft: lastScrollRef.current.left, scrollTop: lastScrollRef.current.top, offX: prev.offX, offY: prev.offY },
        stage,
        pxPerMm / prev.px,
        px,
        py,
        vp.clientWidth,
        vp.clientHeight
      );
      left = next.scrollLeft;
      top = next.scrollTop;
    } else if (prev.offX !== stage.offX || prev.offY !== stage.offY) {
      // the window or the spread changed size: the same spot of the book stays in view
      left = Math.max(0, lastScrollRef.current.left + stage.offX - prev.offX);
      top = Math.max(0, lastScrollRef.current.top + stage.offY - prev.offY);
    }
    zoomAnchorRef.current = null;
    if (left !== null && top !== null) {
      vp.scrollLeft = left;
      vp.scrollTop = top;
    }
    /* Fit Page / Fit Spread: the page (or the spread) to the middle, once the canvas is at the fitted zoom */
    const f = focusRequest;
    if (f && f.seq !== focusDoneRef.current && Math.abs(f.zoom - zoom) < 1e-6) {
      focusDoneRef.current = f.seq;
      const target =
        f.target === 'page'
          ? Array.from(vp.querySelectorAll<HTMLElement>('[data-book-page]')).find((n) => n.dataset.bookPage === activePageId) || null
          : containerRef.current;
      if (target) {
        const t = target.getBoundingClientRect();
        const v = vp.getBoundingClientRect();
        vp.scrollLeft += t.left + t.width / 2 - (v.left + vp.clientLeft + vp.clientWidth / 2);
        vp.scrollTop += t.top + t.height / 2 - (v.top + vp.clientTop + vp.clientHeight / 2);
      }
    }
    lastScrollRef.current = { left: vp.scrollLeft, top: vp.scrollTop };
  }, [pxPerMm, zoom, stage, viewSize.w, viewSize.h, focusRequest, activePageId]);

  /* the zoom asked for most recently (several wheel events can come before the next drawing) */
  const zoomReqRef = useRef(zoom);
  useLayoutEffect(() => {
    zoomReqRef.current = zoom;
  }, [zoom]);
  const onZoomToRef = useRef(onZoomTo);
  onZoomToRef.current = onZoomTo;
  /* scroll positions are kept as they happen; Cmd/Ctrl + wheel and a trackpad pinch (a wheel with ctrlKey) zoom about
     the pointer instead of zooming the browser; Safari's pinch (gesture events) likewise. A plain wheel scrolls. */
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onScroll = () => {
      lastScrollRef.current = { left: vp.scrollLeft, top: vp.scrollTop };
    };
    const zoomTo = (next: number, clientX: number, clientY: number) => {
      if (!onZoomToRef.current || Math.abs(next - zoomReqRef.current) < 1e-4) return;
      zoomReqRef.current = next;
      zoomAnchorRef.current = { clientX, clientY };
      onZoomToRef.current(next);
    };
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomTo(wheelZoom(zoomReqRef.current, e.deltaY, e.deltaMode), e.clientX, e.clientY);
    };
    type Gesture = Event & { scale?: number; clientX?: number; clientY?: number };
    let gestureBase = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureBase = zoomReqRef.current;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Gesture;
      const r = vp.getBoundingClientRect();
      if (typeof g.scale === 'number' && g.scale > 0)
        zoomTo(Math.max(0.1, Math.min(8, gestureBase * g.scale)), g.clientX ?? r.left + r.width / 2, g.clientY ?? r.top + r.height / 2);
    };
    vp.addEventListener('scroll', onScroll, { passive: true });
    vp.addEventListener('wheel', onWheel, { passive: false });
    vp.addEventListener('gesturestart', onGestureStart);
    vp.addEventListener('gesturechange', onGestureChange);
    return () => {
      vp.removeEventListener('scroll', onScroll);
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('gesturestart', onGestureStart);
      vp.removeEventListener('gesturechange', onGestureChange);
    };
  }, []);

  /* Space held (not while typing, not on a button, not in Preview, where Space turns the page): the hand, as in
     InDesign. A repeat of the key is ignored. */
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  useEffect(() => {
    if (previewMode) {
      setSpaceHeld(false);
      return;
    }
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' || e.key === ' ';
    const onCanvas = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return true;
      if (!viewportRef.current?.contains(el)) return false;
      return !(el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName));
    };
    const onDown = (e: KeyboardEvent) => {
      if (!isSpace(e) || e.metaKey || e.ctrlKey || e.altKey || !onCanvas(e.target)) return;
      e.preventDefault();
      if (!e.repeat) setSpaceHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (isSpace(e)) setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [previewMode]);

  /* a gesture follows the pointer on the window until the button is let go; if the canvas closes first, its listeners
     go with it */
  const gestureCleanupsRef = useRef(new Set<() => void>());
  useEffect(() => {
    const cleanups = gestureCleanupsRef.current;
    return () => {
      for (const c of Array.from(cleanups)) c();
    };
  }, []);
  const followPointer = useCallback((onMove: (me: MouseEvent) => void, onUp: (me: MouseEvent) => void) => {
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', up);
      gestureCleanupsRef.current.delete(cleanup);
    };
    const up = (me: MouseEvent) => {
      cleanup();
      onUp(me);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', up);
    gestureCleanupsRef.current.add(cleanup);
  }, []);

  const startPan = (e: React.MouseEvent) => {
    const vp = viewportRef.current;
    if (!vp) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    const l0 = vp.scrollLeft;
    const t0 = vp.scrollTop;
    setPanning(true);
    followPointer(
      (me) => {
        vp.scrollLeft = l0 - (me.clientX - sx);
        vp.scrollTop = t0 - (me.clientY - sy);
      },
      () => setPanning(false)
    );
  };

  /* how far the canvas has scrolled since a gesture began (the browser scrolls it when a drag reaches its edge): a
     dragged frame keeps up with the pointer */
  const scrollDrift = () => {
    const vp = viewportRef.current;
    const l0 = vp ? vp.scrollLeft : 0;
    const t0 = vp ? vp.scrollTop : 0;
    return () => ({ x: vp ? vp.scrollLeft - l0 : 0, y: vp ? vp.scrollTop - t0 : 0 });
  };

  /* the pages as the rulers see them: each page's top-left trim on the stage, and its axes (a turned view) */
  const rulerPages = useMemo((): RulerPage[] => {
    const rad = (canvasViewRotation * Math.PI) / 180;
    const c = Math.round(Math.cos(rad));
    const sn = Math.round(Math.sin(rad));
    const cx = stage.offX + rotW / 2;
    const cy = stage.offY + rotH / 2;
    const map = (u: number, v: number): [number, number] => {
      const lx = u - boxW / 2;
      const ly = v - boxH / 2;
      return [cx + lx * c - ly * sn, cy + lx * sn + ly * c];
    };
    return spreadGeom.pages.map((p) => {
      const u0 = bleedBoxPx + p.leftMm * pxPerMm;
      const v0 = bleedBoxPx + p.topMm * pxPerMm;
      const corners = [map(u0, v0), map(u0 + p.widthMm * pxPerMm, v0), map(u0, v0 + p.heightMm * pxPerMm), map(u0 + p.widthMm * pxPerMm, v0 + p.heightMm * pxPerMm)];
      const xs = corners.map((k) => k[0]);
      const ys = corners.map((k) => k[1]);
      return {
        id: p.pageId,
        originX: corners[0][0],
        originY: corners[0][1],
        ux: [c, sn],
        uy: [-sn, c],
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        y0: Math.min(...ys),
        y1: Math.max(...ys),
      };
    });
  }, [canvasViewRotation, stage.offX, stage.offY, rotW, rotH, boxW, boxH, spreadGeom, bleedBoxPx, pxPerMm]);

  /* ---------- Smart Snap (engines/snap.ts) ---------- */
  /** what a frame on page `pageId` can snap to: this page's guides and frames, the facing page's frames in spread
      view, and the lines the cover and spread frames add (coverWrap.ts, spreadFrames.ts) */
  const snapContextFor = (pageId: string, exclude: Iterable<string>): SnapContext | null => {
    const me = spreadGeom.pages.find((p) => p.pageId === pageId);
    if (!me) return null;
    const other = spreadGeom.pages.find((p) => p.pageId !== pageId);
    /* a cover page is not one of the book's pages: its size, margins and frames come from coverWrap's stand-in */
    const asCover = coverGridBook(project, pageId);
    return buildSnapContext(asCover ? asCover.book : project, asCover ? asCover.index : me.pageIndex, {
      exclude,
      facing: other ? { pageIndex: other.pageIndex, offsetXMm: other.leftMm - me.leftMm, offsetYMm: other.topMm - me.topMm } : null,
      smart: snapToObjects,
      grid: snapToGrid,
      extraLines: [...coverSnapLines(project, pageId), ...spreadSnapLines(project, pageId)],
      pxPerMm,
    });
  };
  /** what a frame snaps to and where its guides are drawn, in its owner's mm: its owner's own (snapContextFor) when the
      owner is shown; else (a spread frame dragged on the right page in single-page view, its left page not shown) its
      owner's guides and spread lines with the page that shows it as the facing page, the guides drawn on that page */
  const snapFor = (ownerPageId: string, shownPageId: string, dxMm: number, exclude: Iterable<string>): { ctx: SnapContext | null; on: string; dx: number } => {
    if (spreadGeom.pages.some((p) => p.pageId === ownerPageId) || !dxMm) return { ctx: snapContextFor(ownerPageId, exclude), on: ownerPageId, dx: 0 };
    const index = project.pages.findIndex((p) => p.id === ownerPageId);
    const shown = spreadGeom.pages.find((p) => p.pageId === shownPageId);
    if (index < 0 || !shown) return { ctx: null, on: shownPageId, dx: dxMm };
    const ctx = buildSnapContext(project, index, {
      exclude,
      facing: { pageIndex: shown.pageIndex, offsetXMm: -dxMm, offsetYMm: 0 },
      smart: snapToObjects,
      grid: snapToGrid,
      extraLines: [...coverSnapLines(project, ownerPageId), ...spreadSnapLines(project, ownerPageId)],
      pxPerMm,
    });
    return { ctx, on: shownPageId, dx: dxMm };
  };
  /** the page facing this one when both are shown and they are one spread (engines/spreadFrames.ts spreadOf): where its
      top-left is from this page's, mm. A frame drawn or dragged across the spine goes to it; null otherwise. */
  const facingOf = (pageId: string) => {
    const me = spreadGeom.pages.find((p) => p.pageId === pageId);
    const other = spreadGeom.pages.find((p) => p.pageId !== pageId);
    const pair = me && other ? spreadOf(project, pageId) : null;
    if (!me || !other || !pair || (pair.left.id !== other.pageId && pair.right.id !== other.pageId)) return null;
    return { pageId: other.pageId, offsetXMm: other.leftMm - me.leftMm, offsetYMm: other.topMm - me.topMm, widthMm: other.widthMm, ownWidthMm: me.widthMm };
  };
  const showGuidesOf = (pageId: string, guides: SmartGuide[], spacing: SpacingMark[], dxMm = 0) =>
    setGuideView(guides.length || spacing.length ? { pageId, guides, spacing, ...(dxMm ? { dxMm } : {}) } : null);

  const isPanActive = panMode || activeTool === 'hand' || spaceHeld;
  const isDrawTool = canDesign && DRAW_TOOLS.has(activeTool);
  /* a locked frame stays put for a Designer; for a Content editor nothing moves anyway, so its words and photo can
     still be edited */
  const isFrozen = (el: BookElement) => el.locked && canDesign;

  /* ---------- frames: typing on the page, the frame underneath, the frame menu (design team feedback, 30 Nov) ---------- */
  /* the last press on a frame: where the caret goes when that press opens the frame's words (double-click, A, T) */
  const lastPressRef = useRef<{ id: string; x: number; y: number; at: number } | null>(null);
  const caretPointFor = (id: string) => {
    const p = lastPressRef.current;
    return p && p.id === id && Date.now() - p.at < 1500 ? { x: p.x, y: p.y } : null;
  };
  const endTyping = (id: string) => setEditingTextId((cur) => (cur === id ? null : cur));
  /* typing stops when its frame is no longer on the pages shown, or for Preview */
  useEffect(() => {
    if (!editingTextId) return;
    const shown = !previewMode && shownPages.some((d) => d.frames.some((f) => f.el.id === editingTextId && !f.el.hidden));
    if (!shown) setEditingTextId(null);
  }, [editingTextId, previewMode, shownPages]);
  /* "Edit myself": the frame's words are typed on the page, the caret after the last word */
  useEffect(() => {
    if (!editTextRequest) return;
    const el = shownPages.flatMap((d) => d.frames.map((f) => f.el)).find((e) => e.id === editTextRequest.elementId);
    if (!el || previewMode || el.hidden || !el.textStyle || !TEXT_EDIT_TYPES.has(el.type) || isFrozen(el)) return;
    lastPressRef.current = null;
    setCroppingImageId(null);
    setEditingTextId(el.id);
    // only a new request opens the words (not the pages being drawn again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTextRequest?.seq]);

  /* A frame's handlers get the page it is drawn on (`page`, `dim`: where the pointer is) and the frame's owner
     (`ownerPageId`, `dxMm`: engines/pageFaces.ts DrawnFrame): the page that holds it, where its changes, its selection
     and its guides go, and how far right of its place there it is drawn here. A page's own frames: (page.id, 0). */

  /** a press on a frame: Cmd/Ctrl+click selects the frame underneath; the Type tool on a text frame places the caret;
      anything else is the frame's own drag (startElementDrag) */
  const pressFrame = (
    e: React.MouseEvent<HTMLDivElement>,
    page: BookPage,
    dim: PageDimensions,
    el: BookElement,
    ownerPageId: string,
    dxMm: number
  ) => {
    const prevPress = lastPressRef.current;
    lastPressRef.current = { id: el.id, x: e.clientX, y: e.clientY, at: Date.now() };
    /* a double-click on a photo recrops it, for a Designer and a Content editor alike: crop mode from the second press,
       and the photo moves inside its frame from there (isDoublePress) */
    if (
      !previewMode &&
      e.button === 0 &&
      !e.metaKey &&
      !e.ctrlKey &&
      activeTool === 'select' &&
      el.type === 'image' &&
      el.image &&
      !isFrozen(el) &&
      isDoublePress(prevPress, lastPressRef.current)
    ) {
      setEditingTextId(null);
      setCroppingImageId(el.id);
      startElementDrag(e, page, dim, el, ownerPageId, dxMm, true);
      return;
    }
    if (!previewMode && e.button === 0 && (e.metaKey || e.ctrlKey) && !e.altKey && (activeTool === 'select' || activeTool === 'direct_select')) {
      e.stopPropagation();
      e.preventDefault();
      // the point on the page, in millimetres (the page box turns with the canvas view about its centre)
      const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
      const a = (-canvasViewRotation * Math.PI) / 180;
      const dx = e.clientX - (box.left + box.width / 2);
      const dy = e.clientY - (box.top + box.height / 2);
      const xMm = (dx * Math.cos(a) - dy * Math.sin(a)) / pxPerMm + dim.widthMm / 2;
      const yMm = (dx * Math.sin(a) + dy * Math.cos(a)) / pxPerMm + dim.heightMm / 2;
      // the frames as this page draws them (one held by another page where it is drawn here)
      const drawnHere = framesShownOn(page.id);
      const placed = drawnHere.map((f) => (f.dxMm ? { ...f.el, xMm: f.el.xMm + f.dxMm } : f.el));
      const hits = framesAtPoint(placed.filter((f) => !isFrozen(f)), xMm, yMm);
      const next = nextFrameBehind(hits, selectedElementIds);
      const nextOwner = drawnHere.find((f) => f.el.id === next)?.ownerPageId || page.id;
      onSelectPage(next ? nextOwner : ownerPageId);
      if (next) {
        setEditingTextId(null);
        setCroppingImageId(null);
        onSelectElements(nextOwner, [next]);
      }
      return;
    }
    if (
      !previewMode &&
      e.button === 0 &&
      activeTool === 'type' &&
      canDesign &&
      TEXT_EDIT_TYPES.has(el.type) &&
      el.textStyle &&
      !isFrozen(el) &&
      editingTextId !== el.id
    ) {
      // the Type tool on a text frame types into it, where it was clicked (it never draws a new frame over it)
      e.stopPropagation();
      e.preventDefault();
      onSelectPage(ownerPageId);
      onSelectElements(ownerPageId, [el.id]);
      setCroppingImageId(null);
      setEditingTextId(el.id);
      return;
    }
    startElementDrag(e, page, dim, el, ownerPageId, dxMm);
  };

  /** a right-click on a frame: it is selected (unless it already is) and the frame menu opens, on its owner's page */
  const openFrameMenu = (e: React.MouseEvent, page: BookPage, el: BookElement, ownerPageId: string) => {
    if (previewMode || !onFrameContextMenu) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectPage(ownerPageId);
    if (!selectedElementIds.includes(el.id)) {
      setEditingTextId(null);
      onSelectElements(ownerPageId, [el.id]);
    }
    onFrameContextMenu({ pageId: ownerPageId, elementId: el.id, x: e.clientX, y: e.clientY });
  };
  /* ---------- end of frames ---------- */

  const handleViewportMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const vp = e.currentTarget;
    /* a press on the viewport's own scrollbars scrolls; nothing else */
    if (e.target === vp && (e.nativeEvent.offsetX >= vp.clientWidth || e.nativeEvent.offsetY >= vp.clientHeight)) return;
    if (activeTool === 'zoom' && !previewMode && e.button === 0) {
      e.preventDefault();
      zoomAnchorRef.current = { clientX: e.clientX, clientY: e.clientY };
      onZoomStep(e.altKey || e.shiftKey ? -1 : 1);
      return;
    }
    if (isPanActive || e.button === 1) {
      startPan(e);
      return;
    }
    // a press on the pasteboard (not on a page) clears the selection
    if (e.button === 0 && !(e.target as HTMLElement).closest('[data-book-page]')) {
      onSelectElements(activePageId, []);
      setEditingTextId(null);
      setCroppingImageId(null);
    }
  };

  const handlePageMouseDown = (e: React.MouseEvent<HTMLDivElement>, page: BookPage, dim: PageDimensions) => {
    onSelectPage(page.id);
    if (previewMode) return;
    if (activeTool === 'zoom') {
      e.stopPropagation();
      if (e.button !== 0) return;
      zoomAnchorRef.current = { clientX: e.clientX, clientY: e.clientY };
      onZoomStep(e.altKey || e.shiftKey ? -1 : 1);
      return;
    }
    if (isPanActive || e.button === 1) return;

    if (isDrawTool && e.button === 0) {
      e.stopPropagation();
      e.preventDefault();
      const tool = activeTool;
      const rect = e.currentTarget.getBoundingClientRect();
      const bleed = Math.max(0, Number(dim.bleedMm) || 0);
      /* on a spread, a frame can be drawn across the spine onto the facing page (to its far edge and bleed) */
      const facing = facingOf(page.id);
      const minX = facing && facing.offsetXMm < 0 ? facing.offsetXMm - bleed : -bleed;
      const maxX = facing && facing.offsetXMm > 0 ? facing.offsetXMm + facing.widthMm + bleed : dim.widthMm + bleed;
      const clampX = (v: number) => Math.max(minX, Math.min(maxX, v));
      const clampY = (v: number) => Math.max(-bleed, Math.min(dim.heightMm + bleed, v));
      const ctx = snapContextFor(page.id, []);
      /* the first corner snaps too (Cmd/Ctrl held: no snapping) */
      const s0 = ctx ? snapPoint((e.clientX - rect.left) / pxPerMm, (e.clientY - rect.top) / pxPerMm, ctx, { bypass: e.metaKey || e.ctrlKey }) : null;
      const startXMm = clampX(s0 ? s0.x : (e.clientX - rect.left) / pxPerMm);
      const startYMm = clampY(s0 ? s0.y : (e.clientY - rect.top) / pxPerMm);
      let currentRect = { xMm: r2(startXMm), yMm: r2(startYMm), widthMm: 0, heightMm: 0 };
      setDrawDraft({ pageId: page.id, tool, ...currentRect });
      const drift = scrollDrift();

      followPointer(
        (me) => {
          const d = drift();
          const rawX = (me.clientX - rect.left + d.x) / pxPerMm;
          const rawY = (me.clientY - rect.top + d.y) / pxPerMm;
          const sp = ctx ? snapPoint(rawX, rawY, ctx, { bypass: me.metaKey || me.ctrlKey }) : null;
          const curX = clampX(sp ? sp.x : rawX);
          const curY = clampY(sp ? sp.y : rawY);
          const round = (v: number, snapped: boolean) => (snapped ? r2(v) : r1(v));
          const xMm = round(Math.min(startXMm, curX), !!sp?.snappedX || !!s0?.snappedX);
          const yMm = round(Math.min(startYMm, curY), !!sp?.snappedY || !!s0?.snappedY);
          const widthMm = r2(Math.abs(curX - startXMm));
          const heightMm = tool === 'line' ? Math.max(2, r2(Math.abs(curY - startYMm))) : r2(Math.abs(curY - startYMm));
          currentRect = { xMm, yMm, widthMm, heightMm };
          setDrawDraft({ pageId: page.id, tool, ...currentRect });
          setDragHud({ xMm, yMm, wMm: widthMm, hMm: heightMm });
          if (ctx && sp && (sp.snappedX || sp.snappedY)) {
            showGuidesOf(page.id, guidesForRect({ x: xMm, y: yMm, w: widthMm, h: heightMm }, curX, curY, ctx), []);
          } else setGuideView(null);
        },
        () => {
          setDrawDraft(null);
          setDragHud(null);
          setGuideView(null);
          const defaultW = tool === 'infographic' ? 140 : tool === 'line' ? 100 : 88;
          const defaultH = tool === 'infographic' ? 92 : tool === 'line' ? 2 : 52;
          const finalRect = {
            xMm: currentRect.xMm,
            yMm: currentRect.yMm,
            widthMm: currentRect.widthMm >= 6 ? currentRect.widthMm : defaultW,
            heightMm: tool === 'line' ? 2 : currentRect.heightMm >= 6 ? currentRect.heightMm : defaultH,
          };
          /* drawn mostly on the facing page: it is made there, in the same place on the spread */
          const mid = finalRect.xMm + finalRect.widthMm / 2;
          if (facing && (facing.offsetXMm > 0 ? mid > dim.widthMm : mid < 0)) {
            onCreateDrawnElement(
              facing.pageId,
              tool,
              { ...finalRect, xMm: r2(finalRect.xMm - facing.offsetXMm), yMm: r2(finalRect.yMm - facing.offsetYMm) }
            );
          } else onCreateDrawnElement(page.id, tool, finalRect);
          onSelectTool('select');
          onGestureEnd?.();
        }
      );
    }
  };

  const startElementDrag = (
    e: React.MouseEvent,
    page: BookPage,
    dim: PageDimensions,
    el: BookElement,
    ownerPageId: string,
    dxMm: number,
    /** recrop from this press: the second press of a double-click on a photo (pressFrame) */
    cropNow = false
  ) => {
    if (previewMode || isFrozen(el) || editingTextId === el.id || isDrawTool || isPanActive || activeTool === 'zoom') return;
    // only the main button moves a frame (the middle one pans, the other one is the browser's)
    if (e.button !== 0) return;
    e.stopPropagation();

    /* the page that holds the frame: what moves with it (the selection, its group) and whose guides it snaps to; a drag
       moves the frame by the pointer's distance, the same on its owner as where it is drawn (dxMm from it) */
    const owner = ownerPageId === page.id ? page : findPage(project, ownerPageId) || page;

    // Direct Selection Tool (A): immediately enters text edit or image crop pan
    if (activeTool === 'direct_select') {
      onSelectPage(ownerPageId);
      onSelectElements(ownerPageId, [el.id]);
      if (el.type === 'text' || el.type === 'header' || el.type === 'footer' || el.type === 'logo') {
        setEditingTextId(el.id);
        setCroppingImageId(null);
        return;
      }
      if (el.type === 'image' && el.image) {
        setCroppingImageId(el.id);
        setEditingTextId(null);
      }
    }

    // Crop panning inside fixed image frame
    if ((cropNow || croppingImageId === el.id || (activeTool === 'direct_select' && el.type === 'image')) && el.type === 'image' && el.image) {
      // the pointer pans the photo: no text is selected on the way
      e.preventDefault();
      if (cropNow) {
        onSelectPage(ownerPageId);
        onSelectElements(ownerPageId, [el.id]);
      }
      const startX = e.clientX;
      const startY = e.clientY;
      const origFx = el.image.focalX ?? 50;
      const origFy = el.image.focalY ?? 50;
      followPointer(
        (me) => {
          const dxPct = ((me.clientX - startX) / Math.max(20, el.widthMm * pxPerMm)) * 100;
          const dyPct = ((me.clientY - startY) / Math.max(20, el.heightMm * pxPerMm)) * 100;
          onUpdateElement(
            ownerPageId,
            el.id,
            {
              image: {
                ...el.image!,
                focalX: Math.max(0, Math.min(100, Math.round(origFx - dxPct))),
                focalY: Math.max(0, Math.min(100, Math.round(origFy - dyPct))),
              },
            },
            false
          );
        },
        () => onGestureEnd?.()
      );
      return;
    }

    onSelectPage(ownerPageId);
    // a Content editor selects a frame (to edit its words, photo or data) but never drags it
    if (!canDesign) {
      onSelectElements(ownerPageId, [el.id]);
      return;
    }
    let selection = selectedElementIds;
    if (e.shiftKey) {
      const exists = selectedElementIds.includes(el.id);
      selection = exists ? selectedElementIds.filter((i) => i !== el.id) : [...selectedElementIds, el.id];
      onSelectElements(ownerPageId, selection);
      // a Shift-click that takes a frame out of the selection doesn't move anything
      if (exists) return;
    } else if (!selectedElementIds.includes(el.id)) {
      selection = [el.id];
      onSelectElements(ownerPageId, selection);
    }

    /* what moves: the selection on this page (when the frame pressed is in it) and every frame grouped with any of
       them; locked frames stay put. They move as one box, and that box snaps. */
    const chosen = new Set(selection.includes(el.id) ? selection : [el.id]);
    /* a selection can hold frames of both pages of a spread (a spread photo is drawn on both, so it is picked on the
       right page beside that page's own frames): the facing page's chosen frames move too, by the same distance, and
       stay on their own page */
    const pair = spreadOf(project, owner.id);
    const facingPage = pair ? (pair.left.id === owner.id ? pair.right : pair.left) : null;
    const facingDx = !pair ? 0 : pair.left.id === owner.id ? pair.leftW : -pair.leftW;
    const groups = new Set(
      [...owner.elements, ...(facingPage?.elements || [])].filter((o) => chosen.has(o.id) && o.groupId).map((o) => o.groupId as string)
    );
    const pick = (els: BookElement[]) => els.filter((o) => (chosen.has(o.id) || (o.groupId && groups.has(o.groupId))) && !o.hidden && !isFrozen(o));
    const movers = pick(owner.elements);
    if (!movers.some((o) => o.id === el.id)) movers.push(el);
    const alongside = facingPage ? pick(facingPage.elements).filter((o) => !movers.some((m) => m.id === o.id)) : [];
    const alongStarts = alongside.map((o) => ({ id: o.id, x: o.xMm, y: o.yMm, master: !!o.masterElementId, overridden: o.overriddenFromMaster }));
    let starts = movers.map((o) => ({ id: o.id, x: o.xMm, y: o.yMm, master: !!o.masterElementId, overridden: o.overriddenFromMaster }));
    // the box that snaps holds both pages' frames, in the owner page's mm
    let startBox = unionBox([
      ...movers.map((o) => rotatedBounds(o)),
      ...alongside.map((o) => {
        const b = rotatedBounds(o);
        return { ...b, x: b.x + facingDx };
      }),
    ])!;
    const moving = new Set([...movers, ...alongside].map((o) => o.id));
    /* the page the frames are on now: an ordinary frame dragged across a spread's spine goes to the facing page once
       its middle is over it (and back again), in the same place on the spread; a frame across the spread
       (engines/spreadFrames.ts) always stays with its left-hand page */
    let curOwner = ownerPageId;
    const snapAt = snapFor(ownerPageId, page.id, dxMm, moving);
    let ctx = snapAt.ctx;
    const canCross = !!onMoveFrames && !movers.some(isSpreadFrame) && !alongside.length;
    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const drift = scrollDrift();
    let dragging = false;

    followPointer(
      (me) => {
        if (!dragging && Math.hypot(me.clientX - startMouseX, me.clientY - startMouseY) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        const d = drift();
        const rawDx = (me.clientX - startMouseX + d.x) / pxPerMm;
        const rawDy = (me.clientY - startMouseY + d.y) / pxPerMm;
        if (canCross) {
          const facing = facingOf(curOwner);
          const mid = startBox.x + rawDx + startBox.w / 2;
          if (facing && (facing.offsetXMm > 0 ? mid > facing.ownWidthMm : mid < 0)) {
            const sx = -facing.offsetXMm;
            const sy = -facing.offsetYMm;
            const ids = starts.map((st) => st.id);
            onMoveFrames!(curOwner, facing.pageId, ids, sx);
            curOwner = facing.pageId;
            // from here in the new page's mm; the master link was let go with the move
            starts = starts.map((st) => ({ ...st, x: st.x + sx, y: st.y + sy, master: false, overridden: undefined }));
            startBox = { ...startBox, x: startBox.x + sx, y: startBox.y + sy };
            ctx = snapContextFor(curOwner, moving);
            snapAt.on = curOwner;
            onSelectElements(curOwner, ids);
          }
        }
        /* a drag along one axis keeps the other where it started (snap.ts dragAxisHeld): a frame dragged straight across
           the spread never slips up or down to snap; Cmd/Ctrl (no snapping) moves it exactly as the pointer goes */
        const bypass = me.metaKey || me.ctrlKey;
        const held = bypass ? null : dragAxisHeld(rawDx, rawDy, ctx ? ctx.tolMm : snapToleranceMm(pxPerMm));
        const moveX = held === 'x' ? 0 : rawDx;
        const moveY = held === 'y' ? 0 : rawDy;
        const snap = ctx ? snapMove({ ...startBox, x: startBox.x + moveX, y: startBox.y + moveY }, ctx, { bypass, held }) : null;
        // a snapped move is exact (to 0.01 mm, so edges line up); a free one moves in tenths of a mm
        const dx = snap?.snappedX ? moveX + snap.dx : r1(moveX);
        const dy = snap?.snappedY ? moveY + snap.dy : r1(moveY);
        if (snap) showGuidesOf(snapAt.on, snap.guides, snap.spacing, snapAt.dx);
        const only = starts.length === 1 && !alongside.length ? movers[0] : null;
        setDragHud(
          only
            ? { xMm: r2(starts[0].x + dx), yMm: r2(starts[0].y + dy), wMm: only.widthMm, hMm: only.heightMm }
            : { xMm: r2(startBox.x + dx), yMm: r2(startBox.y + dy), wMm: r2(startBox.w), hMm: r2(startBox.h) }
        );
        const patches = starts.map((st) => ({
          id: st.id,
          patch: { xMm: r2(st.x + dx), yMm: r2(st.y + dy), overriddenFromMaster: st.master ? true : st.overridden } as Partial<BookElement>,
        }));
        if (patches.length > 1 && onUpdateElements) onUpdateElements(curOwner, patches, false);
        else for (const p of patches) onUpdateElement(curOwner, p.id, p.patch, false);
        if (alongside.length && facingPage) {
          const along = alongStarts.map((st) => ({
            id: st.id,
            patch: { xMm: r2(st.x + dx), yMm: r2(st.y + dy), overriddenFromMaster: st.master ? true : st.overridden } as Partial<BookElement>,
          }));
          if (along.length > 1 && onUpdateElements) onUpdateElements(facingPage.id, along, false);
          else for (const p of along) onUpdateElement(facingPage.id, p.id, p.patch, false);
        }
      },
      () => {
        setGuideView(null);
        setDragHud(null);
        onGestureEnd?.();
      }
    );
  };

  const startResize = (
    e: React.MouseEvent,
    page: BookPage,
    el: BookElement,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    ownerPageId: string,
    dxMm: number
  ) => {
    if (el.locked || !canDesign || isPanActive || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const { xMm, yMm, widthMm, heightMm } = el;
    const aspect = widthMm / Math.max(1, heightMm);
    const edges = { left: handle.includes('w'), right: handle.includes('e'), top: handle.includes('n'), bottom: handle.includes('s') };
    /* a turned frame is resized in its own direction: its edges don't snap */
    const turned = (((Number(el.rotation) || 0) % 360) + 360) % 360 !== 0;
    // the frame's edges in its owner's mm, against its owner's guides (on `page` it is drawn dxMm from there)
    const snapAt = snapFor(ownerPageId, page.id, dxMm, [el.id]);
    const ctx = turned ? null : snapAt.ctx;
    const drift = scrollDrift();

    followPointer(
      (me) => {
        const d = drift();
        const dx = (me.clientX - startMouseX + d.x) / pxPerMm;
        const dy = (me.clientY - startMouseY + d.y) / pxPerMm;
        let nx = xMm;
        let ny = yMm;
        let nw = widthMm;
        let nh = heightMm;
        const keepAspect = me.shiftKey && handle.length === 2;

        if (edges.right) nw = Math.max(8, widthMm + dx);
        if (edges.bottom) nh = Math.max(6, heightMm + dy);
        if (edges.left) {
          nw = Math.max(8, widthMm - dx);
          nx = xMm + (widthMm - nw);
        }
        if (edges.top) {
          nh = Math.max(6, heightMm - dy);
          ny = yMm + (heightMm - nh);
        }
        let snappedX = false;
        let snappedY = false;
        let guides: SmartGuide[] = [];
        if (ctx) {
          // with Shift on a corner the height follows the width: only the side edge snaps
          const s = snapResize({ x: nx, y: ny, w: nw, h: nh }, keepAspect ? { left: edges.left, right: edges.right } : edges, ctx, {
            bypass: me.metaKey || me.ctrlKey,
          });
          if (s.box.w >= 8 && s.box.h >= 6) {
            nx = s.box.x;
            ny = s.box.y;
            nw = s.box.w;
            nh = s.box.h;
            snappedX = s.snappedX;
            snappedY = s.snappedY;
            guides = s.guides;
          }
        }
        if (keepAspect) {
          nh = Math.max(6, nw / aspect);
          if (edges.top) ny = yMm + heightMm - nh;
          snappedY = false;
        }
        showGuidesOf(snapAt.on, guides, [], snapAt.dx);

        const patch = {
          xMm: snappedX ? r2(nx) : r1(nx),
          yMm: snappedY ? r2(ny) : r1(ny),
          widthMm: snappedX ? r2(nw) : r1(nw),
          heightMm: snappedY ? r2(nh) : r1(nh),
          overriddenFromMaster: el.masterElementId ? true : el.overriddenFromMaster,
        };
        setDragHud({ xMm: patch.xMm, yMm: patch.yMm, wMm: patch.widthMm, hMm: patch.heightMm });
        onUpdateElement(ownerPageId, el.id, patch, false);
      },
      () => {
        setDragHud(null);
        setGuideView(null);
        onGestureEnd?.();
      }
    );
  };

  const startRotate = (e: React.MouseEvent, page: BookPage, el: BookElement, ownerPageId: string, dxMm: number) => {
    if (el.locked || !canDesign || isPanActive || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    // turned about its centre as drawn (the handle's frame box), the same turn on its owner
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    followPointer(
      (me) => {
        const angle = (Math.atan2(me.clientY - cy, me.clientX - cx) * 180) / Math.PI + 90;
        const snapped = me.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
        onUpdateElement(ownerPageId, el.id, { rotation: (snapped + 360) % 360 }, false);
      },
      () => onGestureEnd?.()
    );
  };

  /* the selected frames as the spread shows them, each ONCE: a frame across the spread is drawn on both pages (its
     owner's and, as a ghost, the facing page), and its outline and handles are one set across the spread, placed
     where its own page has it when that page is shown */
  const selectionShown: Array<{ f: DrawnFrame; page: BookPage; leftMm: number; topMm: number }> = [];
  if (!previewMode) {
    const at = new Map<string, number>();
    shownPages.forEach((d, i) => {
      const g = spreadGeom.pages[i];
      if (!g) return;
      for (const f of d.frames) {
        if (f.el.hidden || !(selectedElementIds.includes(f.el.id) || croppingImageId === f.el.id)) continue;
        const k = at.get(f.el.id);
        const item = { f, page: d.page, leftMm: g.leftMm, topMm: g.topMm };
        if (k === undefined) {
          at.set(f.el.id, selectionShown.length);
          selectionShown.push(item);
        } else if (selectionShown[k].f.ghost && !f.ghost) selectionShown[k] = item;
      }
    });
  }

  const spreadSummary = useMemo(() => {
    const totalW = shownPages.reduce((sum, d) => sum + d.dim.widthMm, 0);
    const maxH = Math.max(...shownPages.map((d) => d.dim.heightMm));
    return `${formatMeasurement(totalW, project.unit)} × ${formatMeasurement(maxH, project.unit)}`;
  }, [shownPages, project.unit]);

  return (
    <main
      className="flex-1 relative overflow-hidden bg-[#121214]"
      onContextMenu={(e) => {
        if (panning) e.preventDefault();
      }}
    >
      {/* The scrolling viewport (inside the rulers): the stage is the spread plus its pasteboard */}
      <div
        ref={viewportRef}
        data-book-viewport=""
        onMouseDown={handleViewportMouseDown}
        className={`absolute overflow-auto overscroll-contain ${
          panning
            ? 'cursor-grabbing'
            : isPanActive
              ? 'cursor-grab'
              : activeTool === 'zoom'
                ? 'cursor-zoom-in'
                : isDrawTool
                  ? 'cursor-crosshair'
                  : ''
        }`}
        style={{ top: rulerPx, left: rulerPx, right: 0, bottom: 0 }}
      >
        <div
          className="relative"
          style={{
            width: `${stage.stageW}px`,
            height: `${stage.stageH}px`,
            backgroundImage: previewMode ? 'none' : 'radial-gradient(rgba(255,255,255,0.035) 1px, transparent 0)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* the spread's box as drawn (turned with the view), centred on the stage */}
          <div
            className="absolute"
            style={{ left: `${stage.offX}px`, top: `${stage.offY}px`, width: `${rotW}px`, height: `${rotH}px` }}
          >
            <div
              className="absolute"
              style={{
                left: `${(rotW - boxW) / 2}px`,
                top: `${(rotH - boxH) / 2}px`,
                width: `${boxW}px`,
                height: `${boxH}px`,
                padding: `${bleedBoxPx}px`,
                transform: canvasViewRotation ? `rotate(${canvasViewRotation}deg)` : undefined,
              }}
            >
        {/* Facing Pages / Spread Flex Container */}
        <div ref={containerRef} className="relative flex items-center justify-center">
          {/* the book's shadow on the desk (its own layer, so it can follow the book when the cover opens) */}
          <div
            ref={shadowRef}
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none shadow-[0_28px_70px_rgba(0,0,0,0.65)]"
            style={{ transformOrigin: '0 0' }}
          />
          {visiblePages.map(({ page, pageNumber }, shownAt) => {
            /* the page as it is drawn (engines/pageFaces.ts): its size, and the frames on it with their owners */
            const drawn = shownPages[shownAt];
            const dim = drawn.dim;
            const pageW = dim.widthMm * pxPerMm;
            const pageH = dim.heightMm * pxPerMm;
            const bleedPx = dim.bleedMm * pxPerMm;
            const isActivePage = page.id === activePageId;
            /* the margins as they fall on this page (a right-hand page has its inside margin on the left), as Smart
               Snap, the design check and layout suggestions take them: layoutSuggest's pageGrid */
            const asCover = coverGridBook(project, page.id);
            const grid = asCover ? pageGrid(asCover.book, asCover.index) : pageGrid(project, pageNumber - 1);
            const leftMarginMm = grid.margins.left;
            const rightMarginMm = grid.margins.right;
            const colW = grid.columns.length ? grid.columns[0].rightMm - grid.columns[0].leftMm : 0;
            /* what runs into the bleed is shown (View › Show bleed; never in Preview, which shows the trim): the frames
               are clipped to the bleed box on the outer edges, and at the trim on the spine side when the facing page
               is shown (its own page is there) */
            const spineEdge: 'left' | 'right' | null = visiblePages.length === 2 ? (shownAt === 0 ? 'right' : 'left') : null;
            // (not while a page turns: the turning leaf is drawn to the trim)
            const shownBleedPx = showBleed && !previewMode && !turn && dim.bleedMm > 0 ? bleedPx : 0;
            /* at the spine the two pages meet at a fraction of a pixel at most zooms: each page's content reaches one
               pixel over the spine, so a photo across the spread shows no hairline there (the facing page is drawn
               over that pixel with the same photo) */
            const clipLeftPx = spineEdge === 'left' ? SPINE_SEAM_PX : shownBleedPx;
            const clipRightPx = spineEdge === 'right' ? SPINE_SEAM_PX : shownBleedPx;
            // the bleed veil only on the outer edges (never over the spine)
            const veilLeftPx = spineEdge === 'left' ? 0 : shownBleedPx;
            const veilRightPx = spineEdge === 'right' ? 0 : shownBleedPx;

            return (
              <div
                key={page.id}
                data-book-page={page.id}
                onMouseDown={(e) => handlePageMouseDown(e, page, dim)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const dropXMm = Math.max(0, (e.clientX - rect.left) / pxPerMm);
                  const dropYMm = Math.max(0, (e.clientY - rect.top) / pxPerMm);
                  const compKind = e.dataTransfer.getData('application/x-bookstudio-component');
                  if (compKind) {
                    onDropComponent(page.id, compKind as ComponentDragKind, dropXMm, dropYMm);
                    return;
                  }
                  const imgJson = e.dataTransfer.getData('application/x-bookstudio-image');
                  if (imgJson) {
                    try {
                      const asset = JSON.parse(imgJson) as ImageAsset;
                      onDropImageOnPage(page.id, asset, dropXMm, dropYMm);
                    } catch {
                      // ignore
                    }
                  }
                }}
                style={{
                  width: `${pageW}px`,
                  height: `${pageH}px`,
                  backgroundColor: page.backgroundColor || project.designSystem.colors.paper,
                  // the page a turning leaf lands on shows when it lands (still there for a click meanwhile)
                  opacity: turnHiddenPageId === page.id ? 0 : undefined,
                }}
                className={`relative shrink-0 overflow-visible transition-shadow ${
                  isActivePage && !previewMode
                    ? 'ring-1 ring-[#C6A26B]/50'
                    : 'ring-1 ring-black/25'
                }`}
              >
                {/* Bleed Guide Box (Outside Trim) */}
                {showGuides && !previewMode && dim.bleedMm > 0 && (
                  <div
                    style={{
                      top: `-${bleedPx}px`,
                      left: `-${bleedPx}px`,
                      right: `-${bleedPx}px`,
                      bottom: `-${bleedPx}px`,
                    }}
                    className="absolute border border-dashed border-[#E07A5F]/55 pointer-events-none z-20"
                  />
                )}

                {/* Safe Area Guide */}
                {showGuides && !previewMode && dim.safeAreaMm > 0 && (
                  <div
                    style={{
                      top: `${dim.safeAreaMm * pxPerMm}px`,
                      left: `${dim.safeAreaMm * pxPerMm}px`,
                      right: `${dim.safeAreaMm * pxPerMm}px`,
                      bottom: `${dim.safeAreaMm * pxPerMm}px`,
                    }}
                    className="absolute border border-dashed border-[#6AA87E]/40 pointer-events-none z-20"
                  />
                )}

                {/* the cover's folds, spine, hinges, safe zones and glue area (CoverGuides.tsx) */}
                {showGuides && !previewMode && asCover && <CoverGuides project={project} pageId={page.id} pxPerMm={pxPerMm} />}

                {/* Margin & Column Guides */}
                {showGuides && !previewMode && asCover?.slot !== 'outside' && (
                  <div
                    style={{
                      top: `${dim.margins.top * pxPerMm}px`,
                      bottom: `${dim.margins.bottom * pxPerMm}px`,
                      left: `${leftMarginMm * pxPerMm}px`,
                      right: `${rightMarginMm * pxPerMm}px`,
                    }}
                    className="absolute border border-[#56A8D8]/45 pointer-events-none z-20 flex"
                  >
                    {Array.from({ length: Math.max(1, dim.columns) }).map((_, ci) => (
                      <div
                        key={ci}
                        style={{
                          width: `${colW * pxPerMm}px`,
                          marginRight: ci < dim.columns - 1 ? `${dim.columnGapMm * pxPerMm}px` : 0,
                        }}
                        className="h-full border-x border-[#56A8D8]/20 bg-[#56A8D8]/[0.02]"
                      />
                    ))}
                  </div>
                )}

                {/* Baseline Grid Lines */}
                {showGuides && !previewMode && dim.baselineGridMm >= 2 && (
                  <div
                    className="absolute inset-0 pointer-events-none z-10 opacity-20"
                    style={{
                      backgroundImage: `linear-gradient(to bottom, rgba(86, 168, 216, 0.38) 1px, transparent 1px)`,
                      backgroundSize: `100% ${dim.baselineGridMm * pxPerMm}px`,
                    }}
                  />
                )}

                {/* Clipped Page Content Layer: its own stacking (each frame keeps its layer, always; the selection is
                    drawn above it) and clipped, never scrolled (the caret of words past the page's edge moves nothing).
                    Clipped to the bleed box when the bleed is shown, else the trim; the frames are placed from the trim
                    (the inner box). Only the frames take the pointer: a press on the bleed around them is the desk's. */}
                <div
                  className="absolute overflow-clip isolate pointer-events-none"
                  data-page-content=""
                  style={{ left: -clipLeftPx, top: -shownBleedPx, right: -clipRightPx, bottom: -shownBleedPx }}
                >
                  <div className="absolute" style={{ left: clipLeftPx, top: shownBleedPx, width: pageW, height: pageH }}>
                  {drawn.frames
                    .filter((f) => !f.el.hidden)
                    .sort((a, b) => a.el.zIndex - b.el.zIndex)
                    .map(({ el, ownerPageId, dxMm }) => {
                      const isSelected = !previewMode && selectedElementIds.includes(el.id);
                      const isEditingText = editingTextId === el.id;
                      const isCropping = croppingImageId === el.id;
                      const ov = el.type === 'text' ? measureTextOverflow(el) : null;

                      return (
                        <div
                          key={el.id}
                          data-frame-id={el.id}
                          onMouseDown={(e) => pressFrame(e, page, dim, el, ownerPageId, dxMm)}
                          onContextMenu={(e) => openFrameMenu(e, page, el, ownerPageId)}
                          onDoubleClick={(e) => {
                            if (previewMode || isFrozen(el)) return;
                            e.stopPropagation();
                            if (
                              el.type === 'text' ||
                              el.type === 'header' ||
                              el.type === 'footer' ||
                              el.type === 'logo'
                            ) {
                              setEditingTextId(el.id);
                              setCroppingImageId(null);
                            } else if (el.type === 'image') {
                              setCroppingImageId(el.id);
                              setEditingTextId(null);
                            }
                          }}
                          onDragOver={(e) => {
                            if (el.type === 'image') {
                              e.preventDefault();
                              e.stopPropagation();
                            }
                          }}
                          onDrop={(e) => {
                            if (el.type !== 'image') return;
                            const imgJson = e.dataTransfer.getData('application/x-bookstudio-image');
                            if (!imgJson) return;
                            e.preventDefault();
                            e.stopPropagation();
                            try {
                              const asset = JSON.parse(imgJson) as ImageAsset;
                              onDropImageOnPage(ownerPageId, asset, el.xMm, el.yMm, el.id);
                            } catch {
                              // ignore
                            }
                          }}
                          style={{
                            left: `${(el.xMm + dxMm) * pxPerMm}px`,
                            top: `${el.yMm * pxPerMm}px`,
                            width: `${el.widthMm * pxPerMm}px`,
                            height: `${el.heightMm * pxPerMm}px`,
                            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                            opacity: el.opacity ?? 1,
                            // a frame is drawn at its own layer, selected or not (the selection is drawn above all)
                            zIndex: el.zIndex,
                          }}
                          data-overflow={!previewMode && ov?.isOverflowing ? 'true' : undefined}
                          className={`absolute group pointer-events-auto ${
                            previewMode
                              ? ''
                              : isCropping
                                ? 'cursor-move'
                                : isSelected
                                  ? ''
                                  : 'hover:ring-1 hover:ring-[#56A8D8]/60'
                          } ${
                            /* text that does not fit: a clear red outline on the frame, for both roles (editor only:
                               preview and exports never show it) */
                            !previewMode && ov?.isOverflowing ? 'outline-2 outline-dashed outline-offset-1 outline-[#D94F3D]' : ''
                          }`}
                        >
                          <FrameArt
                            el={el}
                            pageNumber={pageNumber}
                            pxPerMm={pxPerMm}
                            textEditor={
                              isEditingText && el.textStyle && !previewMode ? (
                                <TextFrameEditor
                                  el={el}
                                  pxPerMm={pxPerMm}
                                  text={el.text || ''}
                                  caretPoint={caretPointFor(el.id)}
                                  onChange={(next) =>
                                    onUpdateElement(
                                      ownerPageId,
                                      el.id,
                                      // the master link is the design's: a Content editor's edit changes the words only
                                      canDesign
                                        ? { text: next, overriddenFromMaster: el.masterElementId ? true : el.overriddenFromMaster }
                                        : { text: next },
                                      false
                                    )
                                  }
                                  onGestureEnd={onGestureEnd}
                                  onExit={() => endTyping(el.id)}
                                />
                              ) : undefined
                            }
                            preview={previewMode}
                          />

                          {/* OVERFLOW WARNING INDICATOR (Never shown in Preview or Exports) */}
                          {!previewMode && ov?.isOverflowing && (
                            <div
                              title={`${ov.overflowWords} ${ov.overflowWords === 1 ? "word doesn't" : "words don't"} fit this frame (measured with its font). Select the frame to fix it in the Properties panel.`}
                              className="absolute -bottom-2.5 right-0 translate-y-1/2 px-1 h-[18px] bg-[#D94F3D] text-white flex items-center gap-0.5 rounded-sm shadow z-40 text-[11px] font-semibold whitespace-nowrap pointer-events-none"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>+{ov.overflowWords} words don't fit</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* the bleed, veiled: the strip between the trim and the bleed box on the outer edges, so what runs
                    into it shows as past the page (above the frames, under the guides) */}
                {shownBleedPx > 0 && (
                  <div aria-hidden="true" data-bleed-veil="" className="absolute inset-0 pointer-events-none z-[15]">
                    <div className="absolute bg-[#121214]/55" style={{ left: -veilLeftPx, right: -veilRightPx, top: -shownBleedPx, height: shownBleedPx }} />
                    <div className="absolute bg-[#121214]/55" style={{ left: -veilLeftPx, right: -veilRightPx, bottom: -shownBleedPx, height: shownBleedPx }} />
                    {veilLeftPx > 0 && <div className="absolute bg-[#121214]/55" style={{ left: -veilLeftPx, width: veilLeftPx, top: 0, bottom: 0 }} />}
                    {veilRightPx > 0 && <div className="absolute bg-[#121214]/55" style={{ right: -veilRightPx, width: veilRightPx, top: 0, bottom: 0 }} />}
                  </div>
                )}

                {/* Page Footer Caption below trim (Editor Only): within its own page's width, each part shortened
                    with an ellipsis when the page is narrow (QA, 30 Nov 2026: a spread's captions ran into each other
                    at the spine; a little room at each end keeps two pages' captions apart there); the page's number
                    and name keep their room first, the size gives way */}
                {!previewMode && (
                  <div
                    className="absolute left-0 right-0 px-1.5 flex items-center gap-3 overflow-hidden whitespace-nowrap text-[11px] text-[#8F8C84] pointer-events-none"
                    style={{ bottom: -24 - shownBleedPx }}
                    data-page-caption=""
                  >
                    <span className="min-w-0 truncate">
                      {asCover?.slot ? COVER_SLOT_LABEL[asCover.slot] : `Page ${pageNumber} · ${page.label}`}
                    </span>
                    <span className="ml-auto min-w-0 truncate font-mono-tabular" style={{ flexShrink: 100 }}>
                      {formatMeasurement(dim.widthMm, project.unit, 0)} ×{' '}
                      {formatMeasurement(dim.heightMm, project.unit, 0)}
                      {page.dimensionsOverride ? ' (Custom)' : ''}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {/* SELECTION: one layer over the whole spread, above every frame (selecting a frame never changes the order
              frames are drawn in): the outline and handles of each selected frame, once, even for a frame across the
              spread; only the handles take the pointer */}
          {!previewMode && (
            <div className="absolute inset-0 pointer-events-none z-30" data-selection-overlay="">
              {selectionShown.map(({ f: { el, ownerPageId, dxMm }, page, leftMm, topMm }) => {
                const isSelected = selectedElementIds.includes(el.id);
                const isEditingText = editingTextId === el.id;
                const isCropping = croppingImageId === el.id;
                return (
                  <div
                    key={el.id}
                    className={`absolute ${isCropping ? 'ring-2' : 'ring-1'} ring-[#C6A26B]`}
                    style={{
                      left: `${(leftMm + el.xMm + dxMm) * pxPerMm}px`,
                      top: `${(topMm + el.yMm) * pxPerMm}px`,
                      width: `${el.widthMm * pxPerMm}px`,
                      height: `${el.heightMm * pxPerMm}px`,
                      transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                    }}
                  >
                    {/* RESIZE & ROTATE HANDLES */}
                    {isSelected && canDesign && !el.locked && !isEditingText && !isCropping && (
                      <>
                        {/* a right-click on a handle opens the frame's menu, as on the frame (QA, 30 Nov 2026: on a thin
                            rule the handles cover the middle of the frame) */}
                        {(
                          [
                            ['nw', '-top-1 -left-1 cursor-nwse-resize'],
                            ['n', '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize'],
                            ['ne', '-top-1 -right-1 cursor-nesw-resize'],
                            ['e', 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize'],
                            ['se', '-bottom-1 -right-1 cursor-nwse-resize'],
                            ['s', '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize'],
                            ['sw', '-bottom-1 -left-1 cursor-nesw-resize'],
                            ['w', 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize'],
                          ] as const
                        ).map(([h, cls]) => (
                          <div
                            key={h}
                            onMouseDown={(e) => startResize(e, page, el, h, ownerPageId, dxMm)}
                            onContextMenu={(e) => openFrameMenu(e, page, el, ownerPageId)}
                            className={`absolute w-2 h-2 bg-white border border-[#C6A26B] pointer-events-auto ${cls}`}
                          />
                        ))}
                        <div
                          onMouseDown={(e) => startRotate(e, page, el, ownerPageId, dxMm)}
                          onContextMenu={(e) => openFrameMenu(e, page, el, ownerPageId)}
                          title="Drag to rotate element (Shift snaps 15°)"
                          className="absolute -top-5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#18181B] border border-[#C6A26B] cursor-grab pointer-events-auto"
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* LIVE INDESIGN RUBBER-BAND DRAW PREVIEW: over the spread, so a frame drawn across the spine shows whole */}
          {drawDraft &&
            (() => {
              const g = spreadGeom.pages.find((p) => p.pageId === drawDraft.pageId);
              if (!g) return null;
              return (
                <div
                  style={{
                    left: `${(g.leftMm + drawDraft.xMm) * pxPerMm}px`,
                    top: `${(g.topMm + drawDraft.yMm) * pxPerMm}px`,
                    width: `${Math.max(2, drawDraft.widthMm * pxPerMm)}px`,
                    height: `${Math.max(2, drawDraft.heightMm * pxPerMm)}px`,
                    borderRadius: drawDraft.tool === 'ellipse' ? '50%' : '0px',
                  }}
                  className="absolute border border-[#C6A26B] bg-[#C6A26B]/12 pointer-events-none z-50 overflow-hidden"
                >
                  {drawDraft.tool === 'frame_image' && (
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
                      <line x1="0" y1="0" x2="100" y2="100" stroke="#C6A26B" strokeWidth="0.8" />
                      <line x1="100" y1="0" x2="0" y2="100" stroke="#C6A26B" strokeWidth="0.8" />
                    </svg>
                  )}
                </div>
              );
            })()}

          {/* Realistic Book Binding Spine Shadow on Facing Spreads */}
          {/* on the spine itself (the left page's width in), its half over the page being uncovered while a leaf turns */}
          {visiblePages.length === 2 && (
            <div
              className="absolute top-0 bottom-0 -translate-x-1/2 w-10 book-spine-shadow pointer-events-none z-20"
              style={{
                left: `${spinePx}px`,
                clipPath: turnPlan ? (turnPlan.spineHalf === 'right' ? 'inset(0 0 0 50%)' : 'inset(0 50% 0 0)') : undefined,
              }}
            />
          )}

          {/* Smart guides: only the stretch spanning the aligned things, and equal gaps marked (engines/snap.ts) */}
          {guideView && !previewMode && (() => {
            const g = spreadGeom.pages.find((p) => p.pageId === guideView.pageId);
            if (!g) return null;
            // on whole screen pixels (+0.5), so a 1 px guide is one crisp line, not two faint ones
            const gx = guideView.dxMm || 0;
            const X = (mm: number) => Math.round((g.leftMm + gx + mm) * pxPerMm) + 0.5;
            const Y = (mm: number) => Math.round((g.topMm + mm) * pxPerMm) + 0.5;
            const cap = 4;
            return (
              <svg
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none overflow-visible"
                style={{ zIndex: 45 }}
                width={spreadGeom.widthMm * pxPerMm}
                height={spreadGeom.heightMm * pxPerMm}
              >
                {guideView.guides.map((l, i) =>
                  l.axis === 'x' ? (
                    <line key={`g${i}`} x1={X(l.pos)} x2={X(l.pos)} y1={Y(l.from)} y2={Y(l.to)} stroke="#F0369A" strokeWidth={1} />
                  ) : (
                    <line key={`g${i}`} y1={Y(l.pos)} y2={Y(l.pos)} x1={X(l.from)} x2={X(l.to)} stroke="#F0369A" strokeWidth={1} />
                  )
                )}
                {guideView.spacing.map((m, i) =>
                  m.axis === 'x' ? (
                    <g key={`s${i}`} stroke="#2DD4BF" strokeWidth={1}>
                      <line x1={X(m.from)} x2={X(m.to)} y1={Y(m.at)} y2={Y(m.at)} />
                      <line x1={X(m.from)} x2={X(m.from)} y1={Y(m.at) - cap} y2={Y(m.at) + cap} />
                      <line x1={X(m.to)} x2={X(m.to)} y1={Y(m.at) - cap} y2={Y(m.at) + cap} />
                    </g>
                  ) : (
                    <g key={`s${i}`} stroke="#2DD4BF" strokeWidth={1}>
                      <line y1={Y(m.from)} y2={Y(m.to)} x1={X(m.at)} x2={X(m.at)} />
                      <line y1={Y(m.from)} y2={Y(m.from)} x1={X(m.at) - cap} x2={X(m.at) + cap} />
                      <line y1={Y(m.to)} y2={Y(m.to)} x1={X(m.at) - cap} x2={X(m.at) + cap} />
                    </g>
                  )
                )}
              </svg>
            );
          })()}

          {/* Turning the pages: above the real pages only while a turn runs; pointer-events none */}
          {turn && (
            <PageTurn
              key={turn.id}
              turn={turn}
              plan={turnPlan}
              fade={turnFade}
              renderPage={renderCleanPage}
              containerRef={containerRef}
              shadowRef={shadowRef}
              onDone={endTurn}
            />
          )}
        </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pinned over the canvas (they stay put while it scrolls): the rulers, the canvas strip, the HUD, the crop banner */}
      {rulerPx > 0 && (
        <CanvasRulers viewportRef={viewportRef} pages={rulerPages} activePageId={activePageId} pxPerMm={pxPerMm} unit={project.unit} />
      )}

      {/* Floating Canvas Utility Strip (Hidden in Presentation Preview) */}
      {!previewMode ? (
        <div
          className="absolute z-20 flex items-center justify-between pointer-events-none"
          style={{ top: rulerPx + 10, left: rulerPx + 12, right: 12 }}
        >
          <div className="pointer-events-auto flex items-center gap-2 bg-[#18181B]/95 border border-white/[0.08] rounded px-2.5 py-1 text-[11px] text-[#A19E95]">
            <span className="font-mono-tabular text-[#ECEAE4]">{spreadSummary}</span>
            <span className="text-white/20">·</span>
            <span>
              Bleed {formatMeasurement(project.dimensions.bleedMm, project.unit)}
            </span>
            <span className="text-white/20">·</span>
            <span>
              Gutter {formatMeasurement(project.dimensions.gutterMm, project.unit)}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1 bg-[#18181B]/95 border border-white/[0.08] rounded p-0.5 text-[11px]">
            <button
              onClick={() => setPanMode((p) => !p)}
              title="Pan the canvas by dragging (or hold Space, or drag with the middle button)"
              aria-pressed={panMode}
              className={`px-2 py-1 rounded flex items-center gap-1 cursor-pointer ${
                panMode ? 'bg-[#C6A26B] text-[#121214] font-medium' : 'text-[#A19E95] hover:text-white'
              }`}
            >
              <Hand className="w-3 h-3" />
              <span>Pan</span>
            </button>
            <button
              onClick={onToggleSnapGrid}
              title="Snap to Grid: frames snap to the baseline grid, counted from the top margin"
              aria-pressed={snapToGrid}
              className={`px-2 py-1 rounded cursor-pointer ${
                snapToGrid ? 'bg-[#28282F] text-[#ECEAE4]' : 'text-[#8F8C84] hover:text-white'
              }`}
            >
              Snap to Grid
            </button>
            <button
              onClick={onToggleSnapObjects}
              title="Smart Guides: frames snap to margins, columns, the trim and bleed, the page centre and other frames (hold Cmd or Ctrl while dragging to place freely)"
              aria-pressed={snapToObjects}
              className={`px-2 py-1 rounded cursor-pointer ${
                snapToObjects ? 'bg-[#28282F] text-[#ECEAE4]' : 'text-[#8F8C84] hover:text-white'
              }`}
            >
              Smart Guides
            </button>
            <button
              onClick={() => onRotateCanvasView('cw')}
              title={`Rotate Canvas View Only (Currently ${canvasViewRotation}°) — does not alter physical print geometry`}
              className="px-2 py-1 rounded text-[#A19E95] hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span className="font-mono-tabular">{canvasViewRotation}°</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="absolute top-4 right-5 z-30">
          <button
            onClick={onExitPreview}
            className="px-3.5 py-1.5 bg-[#18181B]/90 hover:bg-[#232328] border border-white/[0.15] text-xs text-[#ECEAE4] rounded cursor-pointer"
          >
            Exit Preview
          </button>
        </div>
      )}

      {/* Drag Measurement HUD */}
      {dragHud && !previewMode && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 bg-[#18181B] border border-[#C6A26B]/50 rounded px-3 py-1 font-mono-tabular text-[11px] text-[#ECEAE4] shadow-lg pointer-events-none">
          X {formatMeasurement(dragHud.xMm, project.unit)} · Y{' '}
          {formatMeasurement(dragHud.yMm, project.unit)} · W{' '}
          {formatMeasurement(dragHud.wMm, project.unit)} · H{' '}
          {formatMeasurement(dragHud.hMm, project.unit)}
        </div>
      )}

      {/* Active Crop Mode Banner */}
      {croppingImageId && !previewMode && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-30 bg-[#1C1C20] border border-[#C6A26B]/60 rounded px-3 py-1.5 flex items-center gap-2 text-xs text-[#ECEAE4] shadow-lg"
          style={{ top: rulerPx + 48 }}
        >
          <Crop className="w-3.5 h-3.5 text-[#C6A26B]" />
          <span>Crop Mode: Drag inside frame to reposition photograph without moving the frame</span>
          <button
            onClick={() => setCroppingImageId(null)}
            className="ml-2 px-2 py-0.5 bg-[#C6A26B] text-[#121214] rounded text-[11px] font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      )}
    </main>
  );
};
