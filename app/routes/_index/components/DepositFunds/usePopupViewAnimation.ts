import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const SIZE_DURATION_MS = 380;
const SLIDE_DURATION_MS = 280;
const SLIDE_DISTANCE_PX = 24;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

// useLayoutEffect warns during SSR (React 18)
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Motion between the screens of one popup: the box grows or shrinks from its
 * last size and the new screen slides in, from the right going forward and
 * from the left going back. `position` orders the screens. Returns the ref
 * of the popup's content element.
 */
export function usePopupViewAnimation(view: string, position: number) {
  const nodeRef = useRef<HTMLElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number } | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const shownRef = useRef({ view, position });

  const contentRef = useCallback((node: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    nodeRef.current = node;
    sizeRef.current = null;
    if (!node || typeof ResizeObserver === "undefined") return;
    // The last size on screen, also when a screen changed by itself.
    observerRef.current = new ResizeObserver(() => {
      sizeRef.current = { width: node.offsetWidth, height: node.offsetHeight };
    });
    observerRef.current.observe(node);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const shown = shownRef.current;
    shownRef.current = { view, position };
    const node = nodeRef.current;
    const from = sizeRef.current;
    if (
      shown.view === view ||
      !node ||
      !from ||
      typeof node.animate !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const direction = position < shown.position ? -1 : 1;
    const box = node.animate(
      [
        {
          width: `${from.width}px`,
          height: `${from.height}px`,
          overflow: "hidden",
        },
        {
          width: `${node.offsetWidth}px`,
          height: `${node.offsetHeight}px`,
          overflow: "hidden",
        },
      ],
      { duration: SIZE_DURATION_MS, easing: EASING }
    );
    const screen = node.firstElementChild?.animate(
      [
        {
          opacity: 0,
          transform: `translateX(${direction * SLIDE_DISTANCE_PX}px)`,
        },
        { opacity: 1, transform: "none" },
      ],
      { duration: SLIDE_DURATION_MS, easing: EASING }
    );
    return () => {
      box.cancel();
      screen?.cancel();
    };
  }, [position, view]);

  return contentRef;
}
