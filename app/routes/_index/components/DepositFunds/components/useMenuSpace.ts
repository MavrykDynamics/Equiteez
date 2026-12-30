import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

/** Room for the search, the chips, the button and about three rows. */
const MIN_MENU_HEIGHT = 336;
/** Kept under a menu the popup had to scroll to. */
const MENU_EDGE = 16;

/**
 * Keeps an open dropdown inside the popup: the menus float over the form, so
 * the form grows until the menu fits (a menu past the popup's edge would be
 * cut), and `--deposit-menu-max-height` limits the menu to the room the popup
 * has in this window. Only a very low window has less than the smallest menu;
 * the popup then scrolls to the menu's end. Takes the name of the open menu,
 * and returns the refs of the form and of the menu's content, and the form's
 * style while a menu is open.
 */
export function useMenuSpace<
  Form extends HTMLElement = HTMLDivElement,
  Content extends HTMLElement = HTMLDivElement,
>(
  openMenu: string | null
): {
  formRef: RefObject<Form>;
  contentRef: RefObject<Content>;
  formStyle: CSSProperties | undefined;
} {
  const formRef = useRef<Form>(null);
  const contentRef = useRef<Content>(null);
  const [space, setSpace] = useState<{
    minHeight: number;
    maxMenuHeight: number | null;
  } | null>(null);

  useEffect(() => {
    const form = formRef.current;
    const content = contentRef.current;
    // The dropdown body is the positioned element around the content.
    const menu = content?.offsetParent;
    const anchor = (menu as HTMLElement | null | undefined)?.offsetParent;
    if (!openMenu || !form || !(menu instanceof HTMLElement) || !anchor) {
      setSpace(null);
      return;
    }
    const popup = form.closest<HTMLElement>('[role="dialog"]');
    // Offsets, not the menu's box: it is still scaled while it opens.
    const update = () => {
      const formBox = form.getBoundingClientRect();
      const menuTop =
        anchor.getBoundingClientRect().top - formBox.top + menu.offsetTop;
      const maxMenuHeight = getMaxMenuHeight(popup, formBox, menuTop);
      const menuHeight = Math.min(
        menu.offsetHeight,
        maxMenuHeight ?? Number.POSITIVE_INFINITY
      );
      const minHeight = Math.ceil(menuTop + menuHeight);
      setSpace((current) =>
        current?.minHeight === minHeight &&
        current.maxMenuHeight === maxMenuHeight
          ? current
          : { minHeight, maxMenuHeight }
      );
    };
    update();
    window.addEventListener("resize", update);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(menu);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [openMenu]);

  // After the form has grown: nothing to do unless the menu's end is hidden.
  useEffect(() => {
    const popup = formRef.current?.closest<HTMLElement>('[role="dialog"]');
    const menu = contentRef.current?.offsetParent;
    if (!space || !popup || !(menu instanceof HTMLElement)) return;
    const menuBottom =
      (menu.offsetParent?.getBoundingClientRect().top ?? 0) +
      menu.offsetTop +
      menu.offsetHeight;
    const hidden = menuBottom - popup.getBoundingClientRect().bottom;
    if (hidden > 0) popup.scrollTop += hidden + MENU_EDGE;
  }, [space]);

  return {
    formRef,
    contentRef,
    formStyle: space
      ? ({
          minHeight: space.minHeight,
          "--deposit-menu-max-height":
            space.maxMenuHeight === null
              ? undefined
              : `${space.maxMenuHeight}px`,
        } as CSSProperties)
      : undefined,
  };
}

/** What the popup's largest size leaves under the menu's top edge. */
function getMaxMenuHeight(
  popup: HTMLElement | null,
  formBox: DOMRect,
  menuTop: number
) {
  const screen = popup?.firstElementChild;
  if (!popup || !screen) return null;
  const maxPopupHeight = parseFloat(getComputedStyle(popup).maxHeight);
  if (Number.isNaN(maxPopupHeight)) return null;
  const screenBox = screen.getBoundingClientRect();
  const aboveForm = formBox.top - screenBox.top;
  const belowForm = screenBox.bottom - formBox.bottom;
  return Math.max(
    MIN_MENU_HEIGHT,
    Math.floor(maxPopupHeight - aboveForm - menuTop - belowForm)
  );
}
