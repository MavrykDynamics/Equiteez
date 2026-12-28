import { useEffect, useRef, useState } from "react";

/**
 * Keeps an open dropdown inside the popup: the menus float over the form, so
 * the form grows until the menu fits (the popup itself scrolls, and a menu
 * past its edge would be cut). Takes the name of the open menu, and returns
 * the refs of the form and of the menu's content, and the form's height
 * while a menu is open.
 */
export function useMenuSpace<
  Form extends HTMLElement = HTMLDivElement,
  Content extends HTMLElement = HTMLDivElement,
>(openMenu: string | null) {
  const formRef = useRef<Form>(null);
  const contentRef = useRef<Content>(null);
  const [minHeight, setMinHeight] = useState<number | undefined>();

  useEffect(() => {
    const form = formRef.current;
    const content = contentRef.current;
    // The dropdown body is the positioned element around the content.
    const menu = content?.offsetParent;
    const anchor = (menu as HTMLElement | null | undefined)?.offsetParent;
    if (!openMenu || !form || !(menu instanceof HTMLElement) || !anchor) {
      setMinHeight(undefined);
      return;
    }
    // Offsets, not the menu's box: it is still scaled while it opens.
    const update = () =>
      setMinHeight(
        Math.ceil(
          anchor.getBoundingClientRect().top -
            form.getBoundingClientRect().top +
            menu.offsetTop +
            menu.offsetHeight
        )
      );
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(menu);
    return () => observer.disconnect();
  }, [openMenu]);

  return { formRef, contentRef, minHeight };
}
