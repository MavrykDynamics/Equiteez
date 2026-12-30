import {
  useEffect,
  useMemo,
  type PropsWithChildren,
  type RefObject,
} from "react";
import type { Instance, Placement } from "tippy.js";
import useTippy, { type UseTippyOptions } from "~/lib/ui/useTippy";
import classNames from "clsx";
import styles from "./RTooltip.module.css";

export type RTooltipProps = PropsWithChildren<{
  content: string;
  placement?: Placement;
  className?: string;
  allowHTML?: boolean;
  maxWidth?: UseTippyOptions["maxWidth"];
  theme?: string;
  /**
   * Hides on a click of the trigger: for buttons that open a popup, so the
   * tooltip doesn't stay over it
   */
  hideOnClick?: boolean;
  /** False: no tooltip on touch screens, where a tap would leave it open */
  isTouchEnabled?: boolean;
  /**
   * Draws the tooltip over the page, not inside the trigger's parent: for
   * triggers in a scrolling popup, which would cut it off
   */
  isPortal?: boolean;
  /** Part of the trigger the tooltip points at, e.g. its icon */
  anchorRef?: RefObject<Element>;
}>;

/**
 * Redesign tooltip matching the Equiteez 2.0 Figma component.
 * Wrap an interactive or inline element; the tooltip opens on hover and focus.
 */
export function RTooltip({
  children,
  className,
  content,
  placement = "top",
  allowHTML = false,
  maxWidth,
  theme = "r-tooltip",
  hideOnClick = false,
  isTouchEnabled = true,
  isPortal = false,
  anchorRef,
}: RTooltipProps) {
  const tippyProps = useMemo(
    () => ({
      allowHTML,
      animation: "shift-away-subtle",
      arrow: true,
      content,
      hideOnClick,
      placement,
      role: "tooltip" as const,
      theme,
      maxWidth,
      touch: isTouchEnabled,
      trigger: "mouseenter focus",
      getReferenceClientRect: anchorRef
        ? () => anchorRef.current?.getBoundingClientRect() ?? new DOMRect()
        : undefined,
      // Outside the wrapper the tooltip needs its class for the styles.
      onCreate: ({ popper }: Instance) => {
        if (isPortal)
          popper.classList.add(
            ...classNames(styles.wrapper, className).split(" ")
          );
      },
    }),
    [
      allowHTML,
      anchorRef,
      className,
      content,
      hideOnClick,
      isPortal,
      isTouchEnabled,
      maxWidth,
      placement,
      theme,
    ]
  );
  const tooltipRef = useTippy<HTMLSpanElement>({
    ...tippyProps,
    appendTo: (reference) =>
      (isPortal ? null : reference.parentElement) ?? document.body,
  });
  // In the page body an open tooltip would outlive a trigger that is gone.
  useEffect(() => {
    const trigger = tooltipRef.current as
      | (HTMLElement & { _tippy?: Instance })
      | null;
    return () => {
      if (isPortal) trigger?._tippy?.unmount();
    };
  }, [isPortal, tooltipRef]);

  return (
    <span className={classNames(styles.wrapper, className)}>
      <span ref={tooltipRef}>{children}</span>
    </span>
  );
}
