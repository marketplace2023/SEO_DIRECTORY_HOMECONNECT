import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PiCaretLeft, PiCaretRight } from "react-icons/pi";
import type { IconType } from "react-icons";
import "@/styles/contractor-carousel.css";

export function ContractorCarousel({
  title,
  subtitle,
  icon: Icon,
  previousLabel,
  nextLabel,
  sequence,
  children,
  className = "",
  trackClassName = "",
}: {
  title: string;
  subtitle: string;
  icon?: IconType;
  previousLabel: string;
  nextLabel: string;
  sequence: string;
  children: ReactNode;
  className?: string;
  trackClassName?: string;
}) {
  const titleId = useId();
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ previous: false, next: false });

  function updateCarousel() {
    const row = track.current;
    if (!row) return;
    const previous = row.scrollLeft > 1;
    const next = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    setPosition((current) => current.previous === previous && current.next === next ? current : { previous, next });
  }

  useEffect(() => {
    const row = track.current;
    if (!row) return;
    row.scrollLeft = 0;
    updateCarousel();
    const observer = new ResizeObserver(updateCarousel);
    observer.observe(row);
    return () => observer.disconnect();
  }, [sequence]);

  function move(direction: number) {
    const row = track.current;
    const first = row?.firstElementChild;
    if (!row || !first) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    row.scrollBy({
      left: direction * (first.getBoundingClientRect().width + gap),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <section className={`contractor-carousel ${className}`.trim()} aria-labelledby={titleId}>
      <div className="contractor-carousel-heading">
        <div>
          {Icon && <Icon className="contractor-carousel-icon" aria-hidden="true" />}
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>{subtitle}</p>
          </div>
        </div>
        {(position.previous || position.next) && (
          <div className="contractor-carousel-controls">
            <button type="button" aria-label={previousLabel} disabled={!position.previous} onClick={() => move(-1)}>
              <PiCaretLeft aria-hidden="true" />
            </button>
            <button type="button" aria-label={nextLabel} disabled={!position.next} onClick={() => move(1)}>
              <PiCaretRight aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div className={`contractor-carousel-track ${trackClassName}`.trim()} ref={track} onScroll={updateCarousel}>
        {children}
      </div>
    </section>
  );
}
