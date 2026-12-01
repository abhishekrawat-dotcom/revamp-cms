import React, { useLayoutEffect, useRef } from 'react';
import type { BookPage } from '../types/bookstudio';
import type { PageRef } from '../engines/pageFaces';
import {
  LEAF_SHADE_MAX,
  SLIDE_EASING,
  SLIDE_FROM_OPACITY,
  SLIDE_PX,
  TURN_EASING,
  bookShadowFrames,
  castShadowFrames,
  gutterShadeFrames,
  leafFrames,
  leafShadeFrames,
  type Box,
  type LeafPlan,
  type SpineEdge,
  type TurnKind,
  type TurnStyle,
} from '../engines/pageTurn';

/* Turning the pages on the canvas (BookCanvas decides when, engines/pageTurn.ts where).
   Drawn above the real pages only while a turn runs, never in the way: pointer-events none (a click goes to the real
   new page underneath), nothing focusable, aria-hidden, and gone the moment the turn ends — the real pages are always
   the new ones, so selection, dragging and typing never wait for it. Its pages are drawn clean, as in preview (no
   guides, outlines or captions), each once per turn. Exports never see it: they draw from the book, not the screen.
   Motion is CSS transforms and opacity only (the Web Animations API, run by the compositor), one eased progress for
   every part, and every animation is cancelled when the turn ends or a new turn replaces it. */

export interface VisiblePage {
  page: BookPage;
  pageNumber: number;
  side: 'single' | 'left' | 'right';
  /** where the reader meets it (engines/pageFaces.ts readingSequence): its side of the spine and its place in a turn
      (today its page index; the cover's faces come before page 1, keeping every page's side) */
  readingIndex: number;
  /** which face of the book it is, when it is not simply `page` itself (a panel of the cover's wrap) */
  ref?: PageRef;
}

export interface ActiveTurn {
  id: number;
  kind: TurnKind;
  dir: 1 | -1;
  style: TurnStyle;
  durationMs: number;
  /** the free height above and below the spread on screen when the turn began (the lifted leaf may rise into it) */
  roomY: number;
  /** the pages shown before (their latest content) and now */
  from: VisiblePage[];
  to: VisiblePage[];
}

/** the person asked their system for less motion: no rotation, no slide; a 120 ms cross-fade at most */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** above every frame of the pages (a frame's own stacking order can be high) */
const TURN_Z = 9000;

interface PageTurnProps {
  turn: ActiveTurn;
  /** a leaf turn's geometry (style 'leaf') */
  plan: LeafPlan | null;
  /** where the old pages were (style 'fade') */
  fade: { boxes: Box[]; w: number; h: number } | null;
  /** draws a page clean, as in preview */
  renderPage: (vp: VisiblePage) => React.ReactNode;
  /** the real pages' container (the book slides with it when the cover opens; single view slides it) */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** the real pages' shadow (it grows or shrinks with the book when one page alone becomes a spread) */
  shadowRef: React.RefObject<HTMLDivElement | null>;
  onDone: (turnId: number) => void;
}

const abs = (b: Box): React.CSSProperties => ({ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h });

/** the half of the spine's shadow that falls on a page, as BookCanvas's .book-spine-shadow draws it (40 px, centred
    on the spine), so a sheet is the page exactly as it looks in the spread */
function SpineStrip({ edge }: { edge: SpineEdge }) {
  if (!edge) return null;
  return (
    <div
      className="book-spine-shadow"
      style={{ position: 'absolute', top: 0, bottom: 0, width: 40, left: edge === 'left' ? -20 : undefined, right: edge === 'right' ? -20 : undefined }}
    />
  );
}

/** darker towards the spine edge */
function towardsSpine(edge: 'left' | 'right', stops: string): string {
  return `linear-gradient(to ${edge === 'left' ? 'right' : 'left'}, ${stops})`;
}

const FACE: React.CSSProperties = {
  position: 'absolute',
  overflow: 'hidden',
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
};

function PageTurnImpl({ turn, plan, fade, renderPage, containerRef, shadowRef, onDone }: PageTurnProps) {
  const leafRef = useRef<HTMLDivElement>(null);
  const frontShadeRef = useRef<HTMLDivElement>(null);
  const backShadeRef = useRef<HTMLDivElement>(null);
  const liftBandRef = useRef<HTMLDivElement>(null);
  const landBandRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);

  const liftBandW = plan?.revealed ? Math.max(28, plan.revealed.w * 0.22) : 0;
  const landBandW = plan?.under ? Math.max(28, plan.under.box.w * 0.22) : 0;

  useLayoutEffect(() => {
    const anims: Animation[] = [];
    const moved: HTMLElement[] = [];
    const run = (el: HTMLElement | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      if (!el || typeof el.animate !== 'function') return;
      anims.push(el.animate(frames, opts));
    };
    const willMove = (el: HTMLElement | null | undefined, what: string) => {
      if (!el) return;
      el.style.willChange = what;
      moved.push(el);
    };
    const duration = turn.durationMs;

    if (turn.style === 'leaf' && plan) {
      const o: KeyframeAnimationOptions = { duration, easing: TURN_EASING, fill: 'forwards' };
      run(leafRef.current, leafFrames(plan.dir), o);
      run(frontShadeRef.current, leafShadeFrames('front'), o);
      run(backShadeRef.current, leafShadeFrames('back'), o);
      run(gutterRef.current, gutterShadeFrames(), o);
      run(liftBandRef.current, castShadowFrames('lift', plan.dir > 0 ? 1 : -1, plan.front.box.w, liftBandW, plan.perspective), o);
      run(landBandRef.current, castShadowFrames('land', plan.dir > 0 ? -1 : 1, plan.back.box.w, landBandW, plan.perspective), o);
      if (plan.shiftPx) {
        willMove(containerRef.current, 'transform');
        run(containerRef.current, [{ transform: `translateX(${plan.shiftPx}px)` }, { transform: 'translateX(0px)' }], o);
      }
      const desk = bookShadowFrames(plan);
      if (desk) {
        willMove(shadowRef.current, 'transform');
        run(shadowRef.current, desk, o);
      }
    } else if (turn.style === 'slide') {
      willMove(containerRef.current, 'transform, opacity');
      run(
        containerRef.current,
        [
          { transform: `translateX(${turn.dir * SLIDE_PX}px)`, opacity: SLIDE_FROM_OPACITY },
          { transform: 'translateX(0px)', opacity: 1 },
        ],
        { duration, easing: SLIDE_EASING, fill: 'forwards' }
      );
    } else if (turn.style === 'fade') {
      run(fadeRef.current, [{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'linear', fill: 'forwards' });
    }

    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      onDone(turn.id);
    };
    /* nothing to animate (no Web Animations in this browser): the change is simply instant */
    const safety = window.setTimeout(finish, anims.length ? duration + 500 : 0);
    if (anims.length) Promise.all(anims.map((a) => a.finished)).then(finish, () => undefined);
    return () => {
      over = true;
      window.clearTimeout(safety);
      /* a new turn, the end, or the canvas going away: every part stops at once and the leaf is detached */
      for (const a of anims) {
        try {
          a.cancel();
        } catch {
          /* already gone */
        }
      }
      for (const el of moved) el.style.willChange = '';
    };
    // one turn per mount (PageTurn is keyed by the turn's id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn.id]);

  if (turn.style === 'fade' && fade) {
    return (
      <div
        ref={fadeRef}
        aria-hidden="true"
        className="book-turn book-turn-fade"
        style={{ position: 'absolute', left: 0, top: 0, width: fade.w, height: fade.h, pointerEvents: 'none', zIndex: TURN_Z }}
      >
        {turn.from.map((vp, i) =>
          fade.boxes[i] ? (
            <div key={vp.page.id} style={{ ...abs(fade.boxes[i]), overflow: 'hidden' }}>
              {renderPage(vp)}
              <SpineStrip edge={turn.from.length === 2 ? (i === 0 ? 'right' : 'left') : null} />
            </div>
          ) : null
        )}
      </div>
    );
  }

  if (turn.style !== 'leaf' || !plan) return null;

  const P = plan;
  const front = turn.from[P.front.at];
  const back = turn.to[P.back.at];
  const under = P.under ? turn.from[P.under.at] : null;
  const lw = P.leafBox.w;
  /* the spine edge of each face: going forward the leaf hinges on its left edge, going back on its right */
  const hinge: 'left' | 'right' = P.dir > 0 ? 'left' : 'right';
  const backHinge: 'left' | 'right' = P.dir > 0 ? 'right' : 'left';
  const frontX = P.dir > 0 ? 0 : lw - P.front.box.w;
  const backX = P.dir > 0 ? 0 : lw - P.back.box.w;
  const shade = 'rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.26) 45%, rgba(0,0,0,0.12) 100%';
  const band = 'rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.13) 45%, rgba(0,0,0,0) 100%';

  return (
    <div
      aria-hidden="true"
      className="book-turn book-turn-3d"
      style={{ ...abs(P.clip), overflow: 'hidden', pointerEvents: 'none', zIndex: TURN_Z }}
    >
      {/* the new spread's own pixels */}
      <div style={{ position: 'absolute', left: -P.clip.x, top: -P.clip.y, width: P.newW, height: P.newH }}>
        {/* the old page the leaf lands on: it stays until the leaf covers it, the leaf's shadow running ahead */}
        {under && P.under && (
          <div style={{ ...abs(P.under.box), overflow: 'hidden', isolation: 'isolate' }}>
            {renderPage(under)}
            <SpineStrip edge={P.under.spineEdge} />
            <div
              ref={landBandRef}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                width: landBandW,
                left: P.dir > 0 ? P.under.box.w : 0,
                opacity: 0,
                background: towardsSpine(P.dir > 0 ? 'right' : 'left', band),
                willChange: 'transform, opacity',
              }}
            />
          </div>
        )}

        {/* the new page the leaf uncovers is the real one; only the shadows on it are drawn here */}
        {P.revealed && (
          <div style={{ ...abs(P.revealed), overflow: 'hidden', isolation: 'isolate' }}>
            <div
              ref={gutterRef}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                width: Math.max(24, P.revealed.w * 0.14),
                left: P.dir > 0 ? 0 : undefined,
                right: P.dir > 0 ? undefined : 0,
                opacity: 0,
                background: towardsSpine(P.dir > 0 ? 'left' : 'right', 'rgba(0,0,0,0.32) 0%, rgba(0,0,0,0) 100%'),
                willChange: 'opacity',
              }}
            />
            <div
              ref={liftBandRef}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                width: liftBandW,
                left: P.dir > 0 ? 0 : P.revealed.w,
                opacity: 0,
                background: towardsSpine(P.dir > 0 ? 'left' : 'right', band),
                willChange: 'transform, opacity',
              }}
            />
          </div>
        )}

        {/* the leaf, turning about the spine */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: P.newW,
            height: P.newH,
            perspective: `${P.perspective}px`,
            perspectiveOrigin: `${P.spineX}px 50%`,
          }}
        >
          <div
            ref={leafRef}
            className="book-turn-leaf"
            style={{
              position: 'absolute',
              left: P.leafBox.x,
              top: 0,
              width: lw,
              height: P.newH,
              transformStyle: 'preserve-3d',
              transformOrigin: P.dir > 0 ? '0px 50%' : '100% 50%',
              willChange: 'transform',
            }}
          >
            <div className="book-turn-face" style={{ ...FACE, left: frontX, top: P.front.box.y, width: P.front.box.w, height: P.front.box.h }}>
              {renderPage(front)}
              <SpineStrip edge={P.front.spineEdge} />
              <div
                ref={frontShadeRef}
                style={{ position: 'absolute', inset: 0, opacity: 0, background: towardsSpine(hinge, shade), willChange: 'opacity' }}
              />
            </div>
            <div
              className="book-turn-face"
              style={{
                ...FACE,
                left: backX,
                top: P.back.box.y,
                width: P.back.box.w,
                height: P.back.box.h,
                transform: 'rotateY(180deg)',
              }}
            >
              {renderPage(back)}
              <SpineStrip edge={P.back.spineEdge} />
              <div
                ref={backShadeRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  opacity: LEAF_SHADE_MAX,
                  background: towardsSpine(backHinge, shade),
                  willChange: 'opacity',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const PageTurn = React.memo(PageTurnImpl);
