import { useEffect, useLayoutEffect, useState } from "react";

import { TABLET_MIN_WIDTH } from "./useWindowDimensions";

const getIsMobileViewport = (breakpoint: number) =>
  typeof window !== "undefined" && window.innerWidth <= breakpoint;

// useLayoutEffect warns during SSR (React 18)
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

// Starts as desktop on the server and on the first client render alike, so
// hydration matches the server HTML (reading innerWidth in the initial state
// made the header logo and the mobile pages mismatch). The real viewport is
// read in a layout effect, before the first paint. `breakpoint` is the
// widest viewport that counts, e.g. 670 for --media-phone-max.
export const useIsMobileViewport = (breakpoint = TABLET_MIN_WIDTH) => {
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(getIsMobileViewport(breakpoint));
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, [breakpoint]);

  return isMobileViewport;
};
