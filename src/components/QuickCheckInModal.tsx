"use client";

import React, { useEffect } from "react";
import { CalendarClock, Clock, X } from "lucide-react";
import SelfAttendanceCard from "@/components/SelfAttendanceCard";

export interface QuickCheckInModalProps {
  open: boolean;
  initialMode?: "checkin" | "request";
  onClose: () => void;
}

export default function QuickCheckInModal({
  open,
  initialMode = "checkin",
  onClose,
}: QuickCheckInModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isRequestMode = initialMode === "request";
  const title = isRequestMode ? "Check-In Request" : "Quick Check-In";

  return (
    <div
      data-ro-keep="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-checkin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        data-ro-keep="true"
        className="max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              {isRequestMode ? (
                <CalendarClock className="w-4 h-4" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
            </span>
            <h2
              id="quick-checkin-modal-title"
              className="text-sm font-bold text-slate-900 truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            data-ro-keep="true"
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 inline-flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4">
          <SelfAttendanceCard
            key={initialMode}
            compact
            defaultShowRequestForm={isRequestMode}
          />
        </div>
      </div>
    </div>
  );
}
