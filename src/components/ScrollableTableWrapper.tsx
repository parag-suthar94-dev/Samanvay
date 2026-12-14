"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export interface ScrollableTableWrapperProps {
  children: React.ReactNode;
  className?: string;
}

export default function ScrollableTableWrapper({
  children,
  className = "",
}: ScrollableTableWrapperProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const nextLeft = el.scrollLeft > 2;
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setCanScrollLeft(nextLeft);
    setCanScrollRight(nextRight);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollIndicators();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        updateScrollIndicators();
      });
      observer.observe(el);
      if (el.firstElementChild) {
        observer.observe(el.firstElementChild);
      }
      return () => observer.disconnect();
    }

    window.addEventListener("resize", updateScrollIndicators);
    return () => window.removeEventListener("resize", updateScrollIndicators);
  }, [updateScrollIndicators, children]);

  return (
    <div className={`relative ${className}`.trim()}>
      <div
        ref={scrollerRef}
        onScroll={updateScrollIndicators}
        className="overflow-x-auto"
      >
        {children}
      </div>

      {canScrollLeft ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-white via-white/75 to-transparent lg:hidden"
        />
      ) : null}

      {canScrollRight ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-white via-white/75 to-transparent lg:hidden"
        />
      ) : null}
    </div>
  );
}
