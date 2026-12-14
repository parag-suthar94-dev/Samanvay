"use client";

import React, { useState } from "react";
import { Info } from "lucide-react";

interface InfoTooltipProps {
  content?: string;
  text?: string;
  title?: string;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  size?: "sm" | "md";
}

export function InfoTooltip({
  content,
  text,
  title,
  side = "top",
  className = "",
  size = "sm",
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const body = content || text || "";

  const posClasses: Record<NonNullable<InfoTooltipProps["side"]>, string> = {
    top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
    bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
    left: "right-full top-1/2 -translate-y-1/2 mr-2",
    right: "left-full top-1/2 -translate-y-1/2 ml-2",
  };

  return (
    <span
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        data-ro-keep="true"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={title || body}
        className={`inline-flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-help focus:outline-none focus:ring-2 focus:ring-indigo-400 shrink-0 ${
          size === "sm" ? "w-7 h-7" : "w-8 h-8"
        }`}
      >
        <Info className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} />
      </button>
      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-[90] w-64 rounded-xl bg-slate-900 text-white px-3 py-2 text-[11px] leading-relaxed shadow-xl border border-slate-700/80 text-left font-normal normal-case tracking-normal ${posClasses[side]}`}
        >
          {title && (
            <span className="block font-bold text-indigo-300 mb-0.5 text-[11px]">
              {title}
            </span>
          )}
          <span className="block text-slate-100">{body}</span>
        </span>
      )}
    </span>
  );
}

export default InfoTooltip;
