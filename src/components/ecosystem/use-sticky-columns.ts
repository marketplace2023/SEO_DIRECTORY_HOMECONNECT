import { useLayoutEffect, type RefObject } from "react";

export function useStickyColumns(
  layoutRef: RefObject<HTMLDivElement | null>,
  layoutKey: string | undefined,
) {
  useLayoutEffect(() => {
    const layout = layoutRef.current;
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!layout || !header) return;

    const columns = layout.querySelectorAll<HTMLElement>(
      ":scope > [data-sticky-column]",
    );
    const update = () => {
      layout.style.setProperty(
        "--sticky-columns-top",
        `${header.offsetHeight + 12}px`,
      );
      for (const column of columns) {
        column.style.setProperty(
          "--sticky-column-height",
          `${column.offsetHeight}px`,
        );
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    for (const column of columns) observer.observe(column);
    return () => observer.disconnect();
  }, [layoutRef, layoutKey]);
}
