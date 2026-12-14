"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  FestiveHolidayCard,
  HolidayIconBadge,
  HolidayIconPicker,
  notifyHolidayIconsUpdated,
  useHolidayIconCatalog,
} from "@/components/HolidayFestiveIcon";
import {
  getEffectiveHolidayIcons,
  getHolidayTimingMeta,
  inferHolidayIconFromName,
  resolveHolidayOption,
  type HolidayQuickTemplate,
} from "@/lib/holiday-icons";
import {
  defaultIconForMarkedCategory,
  formatOrdinal,
  MARKED_DAY_CATEGORIES,
  MARKED_DAY_CATEGORY_META,
  type MarkedDayCategory,
  type UnifiedCalendarEvent,
} from "@/lib/celebrations";
import {
  Award,
  Building2,
  Cake,
  Calendar,
  CalendarDays,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Edit3,
  LayoutGrid,
  ListChecks,
  PartyPopper,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type FilterScope =
  | "ALL"
  | "UPCOMING"
  | "MARKED_DAY"
  | "EMPLOYEE_BIRTHDAY"
  | "WORK_ANNIVERSARY"
  | "PUBLIC_HOLIDAY";

type DisplayMode = "both" | "calendar" | "list";
type StudioEntryMode = "MARKED_DAY" | "PUBLIC_HOLIDAY";
type StudioOrigin = "calendar" | "list";

function getLocalTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getSourcePillStyle(ev: UnifiedCalendarEvent): {
  label: string;
  badgeClass: string;
  cellClass: string;
} {
  if (ev.source === "PUBLIC_HOLIDAY") {
    return {
      label: ev.badgeLabel || "Public Holiday",
      badgeClass:
        ev.holidayType === "FESTIVAL"
          ? "bg-amber-50 text-amber-800 border border-amber-200"
          : ev.holidayType === "COMPANY"
          ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
          : ev.holidayType === "OPTIONAL"
          ? "bg-purple-50 text-purple-800 border border-purple-200"
          : "bg-rose-50 text-rose-800 border border-rose-200",
      cellClass:
        ev.holidayType === "FESTIVAL"
          ? "bg-amber-50 text-amber-900 border-amber-200"
          : "bg-rose-50 text-rose-900 border-rose-200",
    };
  }
  if (ev.source === "EMPLOYEE_BIRTHDAY") {
    return {
      label: "Team Birthday",
      badgeClass: "bg-rose-50 text-rose-800 border border-rose-200",
      cellClass: "bg-pink-50 text-pink-900 border-pink-200",
    };
  }
  if (ev.source === "WORK_ANNIVERSARY") {
    return {
      label: ev.badgeLabel || "Work Anniversary",
      badgeClass: "bg-amber-50 text-amber-900 border border-amber-200",
      cellClass: "bg-amber-50/90 text-amber-900 border-amber-200",
    };
  }
  const cat = ev.markedCategory || "CELEBRATION";
  const meta = MARKED_DAY_CATEGORY_META[cat];
  return {
    label: ev.badgeLabel || meta.shortLabel,
    badgeClass: meta.badgeClass,
    cellClass: meta.calendarPillClass,
  };
}

export default function CelebrationsCalendarPanel({
  year,
  onYearChange,
  onHolidaysChanged,
}: {
  year: string;
  onYearChange?: (nextYear: string) => void;
  onHolidaysChanged?: () => void;
}) {
  const searchParams = useSearchParams();
  const { formatDate } = useWorkspaceSession();
  const { version: iconCatalogVersion } = useHolidayIconCatalog();

  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [orgName, setOrgName] = useState("Workspace");
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [events, setEvents] = useState<UnifiedCalendarEvent[]>([]);
  const [banner, setBanner] = useState("");
  const [loadError, setLoadError] = useState("");

  // Calendar & Listed navigation state
  const targetYearNum = Number(year) || new Date().getFullYear();
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const [activeMonth, setActiveMonth] = useState<number>(() => {
    const now = new Date();
    return now.getFullYear() === targetYearNum ? now.getMonth() : 0;
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    return now.getFullYear() === targetYearNum
      ? todayISO
      : `${targetYearNum}-01-01`;
  });
  const [displayMode, setDisplayMode] = useState<DisplayMode>("both");
  const [listScope, setListScope] = useState<"YEAR" | "MONTH">("YEAR");
  const [filterScope, setFilterScope] = useState<FilterScope>("ALL");
  const [query, setQuery] = useState("");

  // Unified Add New Day / Mark Day Studio Modal state
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioOrigin, setStudioOrigin] = useState<StudioOrigin>("calendar");
  const [studioMode, setStudioMode] = useState<StudioEntryMode>("MARKED_DAY");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const modalBodyRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!studioOpen) return;
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTop = 0;
    }
    const scrollEl = document.querySelector<HTMLElement>(".workspace-main-scroll");
    const prevScrollOverflowY = scrollEl ? scrollEl.style.overflowY : "";
    const prevBodyOverflow = document.body.style.overflow;
    if (scrollEl) {
      scrollEl.style.overflowY = "hidden";
    }
    document.body.style.overflow = "hidden";
    return () => {
      if (scrollEl) {
        scrollEl.style.overflowY = prevScrollOverflowY;
      }
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [studioOpen]);

  useEffect(() => {
    if (!studioOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setStudioOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studioOpen, saving]);

  // Marked Day form fields
  const [mCategory, setMCategory] =
    useState<MarkedDayCategory>("COMPANY_FOUNDING");
  const [mDate, setMDate] = useState<string>(() => todayISO);
  const [mOriginYear, setMOriginYear] = useState<string>("");
  const [mTitle, setMTitle] = useState("");
  const [mSubLabel, setMSubLabel] = useState("");
  const [mNotes, setMNotes] = useState("");
  const [mIcon, setMIcon] = useState("company-founding");
  const [mManualIcon, setMManualIcon] = useState(false);
  const [mRecurring, setMRecurring] = useState(true);

  // Public Holiday form fields
  const [hDate, setHDate] = useState<string>(() => todayISO);
  const [hName, setHName] = useState("");
  const [hType, setHType] = useState("FESTIVAL");
  const [hIcon, setHIcon] = useState("diwali");
  const [hNotes, setHNotes] = useState("");
  const [hManualIcon, setHManualIcon] = useState(false);

  const loadCelebrations = useCallback(
    async (yr: string, silent = false) => {
      if (!silent) setLoading(true);
      setLoadError("");
      try {
        const res = await fetch(
          `/api/attendance/celebrations?year=${encodeURIComponent(yr)}`,
          { cache: "no-store" }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setLoadError(data.error || "Failed to load company calendar.");
          return;
        }
        if (Array.isArray(data.customIcons)) {
          notifyHolidayIconsUpdated(data.customIcons);
        }
        setCanManage(Boolean(data.canManage));
        setOrgName(String(data.activeOrganizationName || "Workspace"));
        if (Array.isArray(data.workingDays) && data.workingDays.length > 0) {
          setWorkingDays(data.workingDays);
        }
        setEvents(Array.isArray(data.events) ? data.events : []);
      } catch {
        setLoadError("Network error while loading company calendar.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadCelebrations(year);
    const onRefresh = () => {
      void loadCelebrations(year, true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [year, loadCelebrations]);

  // Keep selectedDate and activeMonth aligned when year changes
  useEffect(() => {
    const now = new Date();
    if (!selectedDate.startsWith(`${year}-`)) {
      if (now.getFullYear() === Number(year)) {
        setActiveMonth(now.getMonth());
        setSelectedDate(todayISO);
      } else {
        setSelectedDate(`${year}-${String(activeMonth + 1).padStart(2, "0")}-01`);
      }
    }
  }, [year, activeMonth, selectedDate, todayISO]);

  const openMarkDayModal = useCallback(
    (opts?: {
      mode?: StudioEntryMode;
      date?: string;
      category?: MarkedDayCategory;
      origin?: StudioOrigin;
    }) => {
      const targetDate =
        opts?.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date)
          ? opts.date
          : selectedDate || todayISO;
      const cat = opts?.category || "COMPANY_FOUNDING";
      setEditingId(null);
      setFormError("");
      setStudioOrigin(opts?.origin || "calendar");
      setStudioMode(opts?.mode || "MARKED_DAY");

      // Reset Marked Day fields
      setMCategory(cat);
      setMDate(targetDate);
      setMOriginYear("");
      setMTitle("");
      setMSubLabel("");
      setMNotes("");
      setMIcon(defaultIconForMarkedCategory(cat));
      setMManualIcon(false);
      setMRecurring(true);

      // Reset Holiday fields
      setHDate(targetDate);
      setHName("");
      setHType("FESTIVAL");
      setHIcon("diwali");
      setHNotes("");
      setHManualIcon(false);

      setStudioOpen(true);
    },
    [selectedDate, todayISO]
  );

  // Support deep link `/holidays?tab=celebrations-calendar&action=mark-day`
  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "mark-day" && canManage && !loading) {
      openMarkDayModal({ mode: "MARKED_DAY", category: "COMPANY_FOUNDING" });
    }
  }, [searchParams, canManage, loading, openMarkDayModal]);

  function openEditEvent(
    ev: UnifiedCalendarEvent,
    origin: StudioOrigin = "calendar"
  ) {
    setFormError("");
    setStudioOrigin(origin);
    if (ev.source === "MARKED_DAY") {
      const cat = ev.markedCategory || "CELEBRATION";
      setEditingId(ev.sourceId);
      setStudioMode("MARKED_DAY");
      setMCategory(cat);
      setMDate(ev.rawDate || ev.date);
      setMOriginYear(ev.originYear != null ? String(ev.originYear) : "");
      setMTitle(ev.title);
      setMSubLabel(ev.personOrSubLabel || "");
      setMNotes(ev.notes || "");
      setMIcon(ev.icon || defaultIconForMarkedCategory(cat));
      setMManualIcon(true);
      setMRecurring(ev.isRecurringYearly);
      setStudioOpen(true);
    } else if (ev.source === "PUBLIC_HOLIDAY") {
      setEditingId(ev.sourceId);
      setStudioMode("PUBLIC_HOLIDAY");
      setHDate(ev.rawDate || ev.date);
      setHName(ev.title);
      setHType(ev.holidayType || "PUBLIC");
      setHIcon(ev.icon || "public-holiday");
      setHNotes(ev.notes || "");
      setHManualIcon(true);
      setStudioOpen(true);
    }
  }

  async function saveDayEntry(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      if (studioMode === "MARKED_DAY") {
        const cleanTitle = mTitle.trim();
        if (!mDate || !cleanTitle) {
          setFormError("Please provide both Date and Title.");
          return;
        }
        const parsedOrigin =
          mOriginYear.trim() !== "" ? Number(mOriginYear.trim()) : null;
        const res = await fetch("/api/attendance/celebrations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingId || undefined,
            date: mDate,
            title: cleanTitle,
            category: mCategory,
            originYear: parsedOrigin,
            personOrSubLabel: mSubLabel.trim(),
            notes: mNotes.trim() || null,
            icon: mIcon,
            isRecurringYearly: mRecurring,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 202 && data.pendingApproval) {
          setBanner(
            data.message ||
              "Special Day update submitted for Admin/Manager approval."
          );
          setStudioOpen(false);
          return;
        }
        if (!res.ok) {
          setFormError(data.error || "Failed to save marked special day.");
          return;
        }
        setBanner(
          editingId
            ? `Updated "${cleanTitle}" on calendar.`
            : `Marked "${cleanTitle}" (${formatDate(mDate)}) on calendar.`
        );
        const savedMonth = Number(mDate.slice(5, 7)) - 1;
        const savedYear = mDate.slice(0, 4);
        if (Number.isFinite(savedMonth) && savedMonth >= 0 && savedMonth <= 11) {
          setActiveMonth(savedMonth);
        }
        const projectedMonthDay = mDate.slice(5);
        setSelectedDate(`${year}-${projectedMonthDay}`);
        if (!mRecurring && savedYear !== year && onYearChange) {
          onYearChange(savedYear);
        }
        setStudioOpen(false);
        await loadCelebrations(year, true);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        const cleanName = hName.trim();
        if (!hDate || !cleanName) {
          setFormError("Please provide both Holiday Date and Holiday Name.");
          return;
        }
        const res = await fetch("/api/attendance/holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingId || undefined,
            date: hDate,
            name: cleanName,
            type: hType,
            icon: hIcon,
            notes: hNotes.trim() || null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 202 && data.pendingApproval) {
          setBanner(
            data.message || "Holiday update submitted for Admin/Manager approval."
          );
          setStudioOpen(false);
          return;
        }
        if (!res.ok) {
          setFormError(data.error || "Failed to save public holiday.");
          return;
        }
        setBanner(
          editingId
            ? `Updated public holiday "${cleanName}".`
            : `Added public holiday "${cleanName}" (${formatDate(hDate)}).`
        );
        const holYear = hDate.slice(0, 4);
        const holMonth = Number(hDate.slice(5, 7)) - 1;
        if (Number.isFinite(holMonth) && holMonth >= 0 && holMonth <= 11) {
          setActiveMonth(holMonth);
        }
        setSelectedDate(hDate);
        setStudioOpen(false);
        if (holYear !== year && onYearChange) {
          onYearChange(holYear);
        } else {
          await loadCelebrations(year, true);
        }
        onHolidaysChanged?.();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent(ev: UnifiedCalendarEvent) {
    if (!ev.canEdit) return;
    if (ev.source === "MARKED_DAY") {
      const res = await fetch(
        `/api/attendance/celebrations?id=${encodeURIComponent(ev.sourceId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 && data.pendingApproval) {
        setBanner(data.message || "Removal submitted for approval.");
        return;
      }
      if (!res.ok) {
        setLoadError(data.error || "Failed to delete marked special day.");
        return;
      }
      setBanner(`Removed "${ev.title}" from special days.`);
      await loadCelebrations(year, true);
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    } else if (ev.source === "PUBLIC_HOLIDAY") {
      const res = await fetch(
        `/api/attendance/holidays?id=${encodeURIComponent(ev.sourceId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 && data.pendingApproval) {
        setBanner(data.message || "Removal submitted for approval.");
        return;
      }
      if (!res.ok) {
        setLoadError(data.error || "Failed to remove public holiday.");
        return;
      }
      setBanner(`Removed public holiday "${ev.title}".`);
      await loadCelebrations(year, true);
      onHolidaysChanged?.();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    }
  }

  function applyQuickHolidayTemplate(tpl: HolidayQuickTemplate) {
    setHName(tpl.name);
    setHType(tpl.type);
    setHIcon(tpl.icon);
    setHNotes(tpl.notes);
    setHManualIcon(true);
  }

  // Summary counts & Company Founding spotlight
  const counts = useMemo(() => {
    let holidaysCount = 0;
    let birthdaysCount = 0;
    let anniversariesCount = 0;
    let markedCount = 0;
    let companyFounding: UnifiedCalendarEvent | null = null;
    for (const ev of events) {
      if (ev.source === "PUBLIC_HOLIDAY") holidaysCount += 1;
      else if (ev.source === "EMPLOYEE_BIRTHDAY") birthdaysCount += 1;
      else if (ev.source === "WORK_ANNIVERSARY") anniversariesCount += 1;
      else if (ev.source === "MARKED_DAY") {
        markedCount += 1;
        if (!companyFounding && ev.markedCategory === "COMPANY_FOUNDING") {
          companyFounding = ev;
        }
      }
    }
    return {
      holidaysCount,
      birthdaysCount,
      anniversariesCount,
      markedCount,
      companyFounding,
    };
  }, [events]);

  // Declared public holiday date set (for long weekend indicator)
  const declaredHolidayDateSet = useMemo(() => {
    return new Set(
      events.filter((e) => e.source === "PUBLIC_HOLIDAY").map((e) => e.date)
    );
  }, [events]);

  // Filtered events matching search + filterScope
  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (filterScope === "UPCOMING") {
        if (ev.date < todayISO) return false;
      } else if (filterScope !== "ALL" && ev.source !== filterScope) {
        return false;
      }
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.subtitle.toLowerCase().includes(q) ||
        ev.badgeLabel.toLowerCase().includes(q) ||
        (ev.notes || "").toLowerCase().includes(q) ||
        ev.date.includes(q)
      );
    });
  }, [events, filterScope, query, todayISO]);

  // Map date -> events for monthly grid
  const eventsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  // Event counts per month (0-11) for month strip dots
  const monthEventCounts = useMemo(() => {
    const arr = Array.from({ length: 12 }, () => 0);
    for (const ev of filteredEvents) {
      const m = Number(ev.date.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) arr[m] += 1;
    }
    return arr;
  }, [filteredEvents]);

  // Calendar grid cells for (targetYearNum, activeMonth)
  const calendarCells = useMemo(() => {
    const firstDow = new Date(targetYearNum, activeMonth, 1).getDay();
    const daysInMonth = new Date(targetYearNum, activeMonth + 1, 0).getDate();
    const cells: Array<{
      day: number | null;
      dateISO: string | null;
      dow: number;
    }> = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ day: null, dateISO: null, dow: i % 7 });
    }
    const mm = String(activeMonth + 1).padStart(2, "0");
    for (let d = 1; d <= daysInMonth; d++) {
      const dd = String(d).padStart(2, "0");
      const dateISO = `${targetYearNum}-${mm}-${dd}`;
      const dow = new Date(targetYearNum, activeMonth, d).getDay();
      cells.push({ day: d, dateISO, dow });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, dateISO: null, dow: cells.length % 7 });
    }
    return cells;
  }, [targetYearNum, activeMonth]);

  // Events on currently selectedDate
  const selectedDayEvents = useMemo(() => {
    return eventsByDate.get(selectedDate) || [];
  }, [eventsByDate, selectedDate]);

  // Selected date timing metadata
  const selectedDayTiming = useMemo(() => {
    return getHolidayTimingMeta(
      selectedDate,
      workingDays,
      declaredHolidayDateSet
    );
  }, [selectedDate, workingDays, declaredHolidayDateSet]);

  // Chronological monthly groups for the Listed View
  const listedMonthGroups = useMemo(() => {
    const groups: Array<{
      monthIndex: number;
      monthName: string;
      items: UnifiedCalendarEvent[];
    }> = [];
    const byMonth = new Map<number, UnifiedCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const mIdx = Number(ev.date.slice(5, 7)) - 1;
      if (listScope === "MONTH" && mIdx !== activeMonth) continue;
      if (mIdx >= 0 && mIdx < 12) {
        const list = byMonth.get(mIdx) || [];
        list.push(ev);
        byMonth.set(mIdx, list);
      }
    }
    for (let m = 0; m < 12; m++) {
      const items = byMonth.get(m);
      if (items && items.length > 0) {
        groups.push({
          monthIndex: m,
          monthName: FULL_MONTH_NAMES[m],
          items,
        });
      }
    }
    return groups;
  }, [filteredEvents, listScope, activeMonth]);

  // Live preview event for Marked Day Studio
  const previewMarkedEvent: UnifiedCalendarEvent = useMemo(() => {
    const previewDate = /^\d{4}-\d{2}-\d{2}$/.test(mDate) ? mDate : todayISO;
    const rawYear = Number(previewDate.slice(0, 4));
    const explicitOrigin =
      mOriginYear.trim() !== "" && Number.isFinite(Number(mOriginYear.trim()))
        ? Math.trunc(Number(mOriginYear.trim()))
        : mCategory === "COMPANY_FOUNDING" || mCategory === "ANNIVERSARY"
        ? rawYear
        : null;
    const projectedDate = mRecurring
      ? `${targetYearNum}-${previewDate.slice(5)}`
      : previewDate;
    const years =
      explicitOrigin != null && targetYearNum >= explicitOrigin
        ? targetYearNum - explicitOrigin
        : null;
    const meta = MARKED_DAY_CATEGORY_META[mCategory];
    return {
      uid: "preview-marked",
      source: "MARKED_DAY",
      sourceId: editingId || "preview",
      date: projectedDate,
      rawDate: previewDate,
      monthDay: previewDate.slice(5),
      title: mTitle.trim() || meta.label,
      subtitle:
        [
          mSubLabel.trim(),
          explicitOrigin != null
            ? years != null && years >= 1
              ? `Since ${explicitOrigin} (${years} yr${years === 1 ? "" : "s"})`
              : `Started ${explicitOrigin}`
            : "",
          mNotes.trim(),
        ]
          .filter(Boolean)
          .join(" • ") || meta.defaultSubtitle,
      badgeLabel:
        years != null && years >= 1
          ? `${meta.shortLabel} • ${formatOrdinal(years)} Year`
          : meta.shortLabel,
      icon: mIcon,
      photoUrl: null,
      isWorkOff: false,
      yearsCompleted: years,
      originYear: explicitOrigin,
      markedCategory: mCategory,
      holidayType: null,
      isRecurringYearly: mRecurring,
      notes: mNotes.trim() || null,
      canEdit: false,
    };
  }, [
    mDate,
    todayISO,
    mOriginYear,
    mCategory,
    mRecurring,
    targetYearNum,
    editingId,
    mTitle,
    mSubLabel,
    mNotes,
    mIcon,
  ]);

  function shiftMonth(delta: number) {
    let nextMonth = activeMonth + delta;
    let nextYear = targetYearNum;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setActiveMonth(nextMonth);
    setSelectedDate(
      `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}-01`
    );
    if (String(nextYear) !== year && onYearChange) {
      onYearChange(String(nextYear));
    }
  }

  function jumpToToday() {
    const now = new Date();
    const yrStr = String(now.getFullYear());
    setActiveMonth(now.getMonth());
    setSelectedDate(todayISO);
    if (yrStr !== year && onYearChange) {
      onYearChange(yrStr);
    }
  }

  function renderUnifiedEventCard(ev: UnifiedCalendarEvent, compact = false) {
    // Use FestiveHolidayCard layout seamlessly + keep version dependency live
    void iconCatalogVersion;
    const opt = resolveHolidayOption({
      name: ev.title,
      type: ev.holidayType || "COMPANY",
      icon: ev.icon,
    });
    const effectiveWorkingDays =
      workingDays.length > 0 ? workingDays : [1, 2, 3, 4, 5, 6];
    const timing = getHolidayTimingMeta(
      ev.date,
      effectiveWorkingDays,
      declaredHolidayDateSet
    );
    const pill = getSourcePillStyle(ev);
    const nonHolidayDayStatus =
      ev.source !== "PUBLIC_HOLIDAY"
        ? declaredHolidayDateSet.has(ev.date)
          ? {
              label: "Official Off",
              badgeClass: "bg-rose-50 text-rose-700 border border-rose-200",
            }
          : timing.fallsOnWeeklyOff
          ? {
              label: "Weekly Off",
              badgeClass: "bg-amber-50 text-amber-800 border border-amber-200",
            }
          : {
              label: "Working Day",
              badgeClass:
                "bg-emerald-50 text-emerald-700 border border-emerald-200",
            }
        : null;

    return (
      <div
        key={ev.uid}
        data-testid={`celebration-card-${ev.source.toLowerCase()}`}
        className={`group relative rounded-2xl border ${opt.theme.border} ${opt.theme.cardBg} overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col justify-between`}
      >
        <div
          className={`h-1.5 w-full bg-gradient-to-r ${opt.theme.accentGradient}`}
        />

        <div className={compact ? "p-3.5 space-y-2.5" : "p-4 space-y-3"}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative shrink-0">
                <HolidayIconBadge
                  iconId={ev.icon}
                  holiday={{
                    name: ev.title,
                    type: ev.holidayType || "COMPANY",
                    icon: ev.icon,
                  }}
                  size={compact ? "md" : "lg"}
                />
                {ev.photoUrl && (
                  <img
                    src={ev.photoUrl}
                    alt={ev.title}
                    className="w-5 h-5 rounded-full object-cover border-2 border-white shadow-xs absolute -bottom-1 -right-1"
                  />
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${pill.badgeClass}`}
                  >
                    {pill.label}
                  </span>
                  {ev.yearsCompleted != null && ev.yearsCompleted >= 1 && (
                    <span className="px-2 py-0.5 rounded-full bg-white/90 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold whitespace-nowrap">
                      {ev.originYear
                        ? `Est. ${ev.originYear} • ${formatOrdinal(
                            ev.yearsCompleted
                          )} Year`
                        : `${formatOrdinal(ev.yearsCompleted)} Year`}
                    </span>
                  )}
                  {ev.isWorkOff && (
                    <span className="px-2 py-0.5 rounded-full bg-white/80 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                      Official Off
                    </span>
                  )}
                </div>

                <h4
                  className={`font-bold text-slate-900 mt-1.5 leading-snug ${
                    compact ? "text-sm" : "text-base"
                  }`}
                >
                  {ev.title}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                  {ev.subtitle}
                </p>
              </div>
            </div>

            {/* Tear-sheet calendar tile */}
            <div className="shrink-0 flex flex-col items-center">
              <div className="w-12 rounded-xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden text-center">
                <div
                  className={`py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white bg-gradient-to-r ${opt.theme.accentGradient}`}
                >
                  {timing.shortMonth}
                </div>
                <div className="py-1 text-base font-extrabold text-slate-900 leading-none">
                  {timing.dayNumber}
                </div>
                <div className="pb-1 text-[9px] font-semibold text-slate-500">
                  {timing.shortWeekday}
                </div>
              </div>
            </div>
          </div>

          {/* Footer strip */}
          <div className="pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-semibold text-slate-800">
                {timing.weekday}
              </span>
              <span className="text-slate-300">•</span>
              <span className="font-mono text-[11px] font-semibold text-slate-700">
                {formatDate(ev.date)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {nonHolidayDayStatus && (
                <span
                  data-testid="calendar-day-status-badge"
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${nonHolidayDayStatus.badgeClass}`}
                >
                  {nonHolidayDayStatus.label}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                  timing.status === "TODAY"
                    ? "bg-emerald-600 text-white"
                    : timing.status === "UPCOMING"
                    ? `${opt.theme.pillBg} ${opt.theme.pillText} border ${opt.theme.pillBorder}`
                    : "bg-slate-100 text-slate-500 border border-slate-200"
                }`}
              >
                {timing.status === "TODAY" ? "🎉 Today!" : timing.countdownLabel}
              </span>

              {canManage && ev.canEdit && (
                <>
                  <button
                    type="button"
                    data-testid={`edit-event-${ev.sourceId}`}
                    onClick={() =>
                      openEditEvent(ev, compact ? "calendar" : "list")
                    }
                    title="Edit Day & Icon"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white/90 transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid={`delete-event-${ev.sourceId}`}
                    onClick={() => deleteEvent(ev)}
                    title="Delete Day"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white/90 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="celebrations-calendar-panel">
      {/* Banners */}
      {banner && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
          <span>{banner}</span>
          <button
            type="button"
            data-ro-keep="true"
            onClick={() => setBanner("")}
            className="text-xs font-bold text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {loadError}
        </div>
      )}

      {/* Hero Header Banner */}
      <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/90 via-rose-50/40 to-amber-50/70 p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <HolidayIconBadge iconId="company-founding" size="lg" />
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/90 border border-indigo-200 text-indigo-800 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                <Sparkles className="w-3 h-3 text-amber-500" />
                <span>Company Calendar • {orgName}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Birthdays, Work Anniversaries, Company Milestones &amp; Holidays ({year})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                {canManage
                  ? "Every team birthday, work anniversary, declared public holiday, and manually marked special day (like Company Founding Day) in one interactive calendar and full-year directory."
                  : "Upcoming birthdays, work anniversaries, holidays and company milestones."}
              </p>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="mark-special-day-btn"
                onClick={() =>
                  openMarkDayModal({
                    mode: "MARKED_DAY",
                    category: counts.companyFounding
                      ? "CELEBRATION"
                      : "COMPANY_FOUNDING",
                  })
                }
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <PartyPopper className="w-4 h-4" />
                <span>Mark Special Day</span>
              </button>
              <button
                type="button"
                data-testid="add-new-day-btn"
                onClick={() =>
                  openMarkDayModal({
                    mode: "MARKED_DAY",
                    category: "COMPANY_FOUNDING",
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Day</span>
              </button>
            </div>
          )}
        </div>

        {/* 4 Summary KPI Filter Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            data-ro-keep="true"
            onClick={() =>
              setFilterScope(
                filterScope === "MARKED_DAY" ? "ALL" : "MARKED_DAY"
              )
            }
            className={`text-left p-3.5 rounded-2xl border bg-white/90 hover:bg-white transition flex items-center gap-3 cursor-pointer ${
              filterScope === "MARKED_DAY"
                ? "border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs"
                : "border-indigo-200/70"
            }`}
          >
            <HolidayIconBadge iconId="company-founding" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-indigo-700 uppercase">
                Company &amp; Marked Days
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {counts.markedCount}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {counts.companyFounding
                  ? counts.companyFounding.yearsCompleted != null &&
                    counts.companyFounding.yearsCompleted >= 1
                    ? `Founded ${counts.companyFounding.originYear} • ${formatOrdinal(
                        counts.companyFounding.yearsCompleted
                      )} Yr`
                    : counts.companyFounding.title
                  : canManage
                  ? "Mark Company Founding Day"
                  : "Special company days"}
              </div>
            </div>
          </button>

          <button
            type="button"
            data-ro-keep="true"
            onClick={() =>
              setFilterScope(
                filterScope === "EMPLOYEE_BIRTHDAY"
                  ? "ALL"
                  : "EMPLOYEE_BIRTHDAY"
              )
            }
            className={`text-left p-3.5 rounded-2xl border bg-white/90 hover:bg-white transition flex items-center gap-3 cursor-pointer ${
              filterScope === "EMPLOYEE_BIRTHDAY"
                ? "border-rose-500 ring-2 ring-rose-500/20 shadow-xs"
                : "border-rose-200/70"
            }`}
          >
            <HolidayIconBadge iconId="birthday-cake" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-rose-700 uppercase">
                Team Birthdays
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {counts.birthdaysCount}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Active staff birthdays
              </div>
            </div>
          </button>

          <button
            type="button"
            data-ro-keep="true"
            onClick={() =>
              setFilterScope(
                filterScope === "WORK_ANNIVERSARY" ? "ALL" : "WORK_ANNIVERSARY"
              )
            }
            className={`text-left p-3.5 rounded-2xl border bg-white/90 hover:bg-white transition flex items-center gap-3 cursor-pointer ${
              filterScope === "WORK_ANNIVERSARY"
                ? "border-amber-500 ring-2 ring-amber-500/20 shadow-xs"
                : "border-amber-200/70"
            }`}
          >
            <HolidayIconBadge iconId="work-anniversary" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-amber-800 uppercase">
                Work Anniversaries
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {counts.anniversariesCount}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Employee service milestones
              </div>
            </div>
          </button>

          <button
            type="button"
            data-ro-keep="true"
            onClick={() =>
              setFilterScope(
                filterScope === "PUBLIC_HOLIDAY" ? "ALL" : "PUBLIC_HOLIDAY"
              )
            }
            className={`text-left p-3.5 rounded-2xl border bg-white/90 hover:bg-white transition flex items-center gap-3 cursor-pointer ${
              filterScope === "PUBLIC_HOLIDAY"
                ? "border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs"
                : "border-emerald-200/70"
            }`}
          >
            <HolidayIconBadge iconId="diwali" size="md" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-emerald-700 uppercase">
                Public Holidays
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {counts.holidaysCount}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Official holidays in {year}
              </div>
            </div>
          </button>
        </div>

        {/* Helpful prompt CTA if Company Founding Day hasn't been marked yet */}
        {canManage && !counts.companyFounding && !loading && (
          <div className="rounded-xl border border-indigo-200 bg-white/85 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Want to commemorate when <b>{orgName}</b> started? Add your{" "}
                <b>Company Founding Day / Company Birthday</b> so the calendar tracks your anniversary milestones every year!
              </span>
            </div>
            <button
              type="button"
              data-testid="quick-mark-founding-day-btn"
              onClick={() =>
                openMarkDayModal({
                  mode: "MARKED_DAY",
                  category: "COMPANY_FOUNDING",
                })
              }
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Mark Company Founding Day</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter, Search & View Switcher Toolbar */}
      <div
        data-ro-keep="true"
        className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-ro-keep="true"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search birthdays, holidays, milestones..."
                className="h-8 w-full pl-8 pr-7 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800"
              />
              {query && (
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="h-8 inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 shrink-0">
              {(
                [
                  {
                    id: "both",
                    label: "Calendar + Listed",
                    icon: LayoutGrid,
                  },
                  {
                    id: "calendar",
                    label: "Calendar Grid",
                    icon: CalendarDays,
                  },
                  {
                    id: "list",
                    label: "Listed Directory",
                    icon: ListChecks,
                  },
                ] as const
              ).map((tab) => {
                const IconComp = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setDisplayMode(tab.id)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      displayMode === tab.id
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <IconComp className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="text-xs font-semibold text-slate-500">
            Showing <b className="text-slate-900">{filteredEvents.length}</b>{" "}
            {filteredEvents.length === 1 ? "day" : "days"} in {year}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ALL", label: `All (${events.length})` },
              { id: "UPCOMING", label: "Upcoming" },
              {
                id: "MARKED_DAY",
                label: `Company & Marked (${counts.markedCount})`,
              },
              {
                id: "EMPLOYEE_BIRTHDAY",
                label: `Birthdays (${counts.birthdaysCount})`,
              },
              {
                id: "WORK_ANNIVERSARY",
                label: `Work Anniversaries (${counts.anniversariesCount})`,
              },
              {
                id: "PUBLIC_HOLIDAY",
                label: `Public Holidays (${counts.holidaysCount})`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              data-ro-keep="true"
              onClick={() => setFilterScope(pill.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                filterScope === pill.id
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "bg-slate-100 hover:bg-slate-200/80 text-slate-700"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION A: INTERACTIVE MONTHLY CALENDAR + SELECTED DAY SPOTLIGHT */}
      {(displayMode === "both" || displayMode === "calendar") && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Monthly Grid (2/3 width on desktop) */}
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            {/* Month Header & Quick Month Strip */}
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => shiftMonth(-1)}
                    aria-label="Previous month"
                    className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 min-w-[160px] text-center">
                    {FULL_MONTH_NAMES[activeMonth]} {year}
                  </h3>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => shiftMonth(1)}
                    aria-label="Next month"
                    className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={jumpToToday}
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Today
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      data-testid="calendar-header-add-day-btn"
                      onClick={() =>
                        openMarkDayModal({
                          mode: "MARKED_DAY",
                          date:
                            selectedDate ||
                            `${year}-${String(activeMonth + 1).padStart(
                              2,
                              "0"
                            )}-01`,
                          category: "CELEBRATION",
                          origin: "calendar",
                        })
                      }
                      className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Day</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Month Jumper Strip */}
              <div
                data-ro-keep="true"
                className="flex flex-wrap items-center gap-1.5"
              >
                {SHORT_MONTH_NAMES.map((mName, mIdx) => {
                  const isActive = activeMonth === mIdx;
                  const evCount = monthEventCounts[mIdx] || 0;
                  return (
                    <button
                      key={mName}
                      type="button"
                      data-ro-keep="true"
                      onClick={() => {
                        setActiveMonth(mIdx);
                        setSelectedDate(
                          `${year}-${String(mIdx + 1).padStart(2, "0")}-01`
                        );
                      }}
                      className={`h-8 px-2.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                        isActive
                          ? "bg-indigo-600 text-white shadow-2xs"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/70"
                      }`}
                    >
                      <span>{mName}</span>
                      <span
                        className={`text-[9px] leading-none px-1.5 py-0.5 rounded-full ${
                          isActive
                            ? "bg-white/20 text-white"
                            : evCount > 0
                            ? "bg-indigo-100 text-indigo-800"
                            : "text-slate-400"
                        }`}
                      >
                        {evCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 7-Column Weekday Headers */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90">
              {WEEKDAY_HEADERS.map((wd, idx) => {
                const isOffDay =
                  workingDays.length > 0 && !workingDays.includes(idx);
                return (
                  <div
                    key={wd}
                    className={`py-2 text-center text-[11px] font-extrabold uppercase tracking-wider ${
                      isOffDay ? "text-rose-600" : "text-slate-600"
                    }`}
                  >
                    {wd}
                  </div>
                );
              })}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200/80">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateISO || !cell.day) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[96px] sm:min-h-[112px] bg-slate-50/50"
                    />
                  );
                }

                const dateISO = cell.dateISO;
                const dayEvents = eventsByDate.get(dateISO) || [];
                const isToday = dateISO === todayISO;
                const isSelected = dateISO === selectedDate;
                const isWeeklyOff =
                  workingDays.length > 0 && !workingDays.includes(cell.dow);
                const visibleEvents = dayEvents.slice(0, 3);
                const extraCount = dayEvents.length - visibleEvents.length;

                return (
                  <div
                    key={dateISO}
                    data-testid={`calendar-cell-${dateISO}`}
                    className={`group relative min-h-[96px] sm:min-h-[112px] p-1.5 flex flex-col justify-between transition ${
                      isSelected
                        ? "bg-indigo-50/70 ring-2 ring-inset ring-indigo-500"
                        : isWeeklyOff
                        ? "bg-slate-50/60 hover:bg-slate-100/70"
                        : "bg-white hover:bg-slate-50/70"
                    }`}
                  >
                    {/* Top Row: Clickable Day Number + Sibling Quick Add Button */}
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() => setSelectedDate(dateISO)}
                        className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center transition cursor-pointer ${
                          isToday
                            ? "bg-indigo-600 text-white shadow-2xs"
                            : isSelected
                            ? "bg-slate-900 text-white"
                            : isWeeklyOff
                            ? "text-rose-600 hover:bg-rose-50"
                            : "text-slate-800 hover:bg-slate-200/70"
                        }`}
                      >
                        {cell.day}
                      </button>

                      {canManage && (
                        <button
                          type="button"
                          data-testid={`calendar-add-day-${dateISO}`}
                          title={`Add new day on ${formatDate(dateISO)}`}
                          onClick={() =>
                            openMarkDayModal({
                              mode: "MARKED_DAY",
                              date: dateISO,
                              category: counts.companyFounding
                                ? "CELEBRATION"
                                : "COMPANY_FOUNDING",
                            })
                          }
                          className="w-5 h-5 rounded-md border border-indigo-200 bg-white/90 text-indigo-700 hover:bg-indigo-600 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Event Pills inside Day Cell */}
                    <div
                      onClick={() => setSelectedDate(dateISO)}
                      className="mt-1 space-y-1 flex-1 cursor-pointer overflow-hidden"
                    >
                      {visibleEvents.map((ev) => {
                        const style = getSourcePillStyle(ev);
                        return (
                          <div
                            key={ev.uid}
                            title={`${ev.title} (${style.label})`}
                            className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 truncate ${style.cellClass}`}
                          >
                            <span className="w-4 h-4 shrink-0 inline-flex items-center justify-center">
                              <HolidayIconBadge
                                iconId={ev.icon}
                                holiday={{
                                  name: ev.title,
                                  type: ev.holidayType || "COMPANY",
                                  icon: ev.icon,
                                }}
                                size="xs"
                              />
                            </span>
                            <span className="truncate flex-1">{ev.title}</span>
                          </div>
                        );
                      })}
                      {extraCount > 0 && (
                        <div className="text-[10px] font-bold text-indigo-700 px-1">
                          +{extraCount} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Date Spotlight Panel (1/3 width on desktop) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Selected Date Spotlight
                </div>
                <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                  {selectedDayTiming.weekday}, {formatDate(selectedDate)}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      declaredHolidayDateSet.has(selectedDate)
                        ? "bg-rose-50 text-rose-700 border border-rose-200"
                        : selectedDayTiming.fallsOnWeeklyOff
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}
                  >
                    {declaredHolidayDateSet.has(selectedDate)
                      ? "Official Off"
                      : selectedDayTiming.fallsOnWeeklyOff
                      ? "Weekly Off Day"
                      : "Working Day"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold whitespace-nowrap">
                    {selectedDayEvents.length}{" "}
                    {selectedDayEvents.length === 1 ? "Event" : "Events"}
                  </span>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  data-testid="spotlight-add-day-btn"
                  onClick={() =>
                    openMarkDayModal({
                      mode: "MARKED_DAY",
                      date: selectedDate,
                      category: counts.companyFounding
                        ? "CELEBRATION"
                        : "COMPANY_FOUNDING",
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Day</span>
                </button>
              )}
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2.5">
                <div className="flex justify-center">
                  <HolidayIconBadge iconId="celebration-party" size="md" />
                </div>
                <div className="text-xs font-bold text-slate-800">
                  No holidays or celebrations on {formatDate(selectedDate)}
                </div>
                <p className="text-[11px] text-slate-500">
                  {canManage
                    ? "Mark a Company Founding Day, Birthday, Anniversary, Milestone, or declare a Public Holiday right on this date."
                    : "No company events, birthdays, or public holidays scheduled on this date."}
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={() =>
                      openMarkDayModal({
                        mode: "MARKED_DAY",
                        date: selectedDate,
                        category: counts.companyFounding
                          ? "CELEBRATION"
                          : "COMPANY_FOUNDING",
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Mark {formatDate(selectedDate)}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-0.5">
                {selectedDayEvents.map((ev) =>
                  renderUnifiedEventCard(ev, true)
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION B: CHRONOLOGICAL LISTED DIRECTORY (ALL BIRTHDAYS, ANNIVERSARIES, MARKED DAYS & HOLIDAYS) */}
      {(displayMode === "both" || displayMode === "list") && (
        <div
          data-testid="celebrations-listed-directory"
          className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <CalendarHeart className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  All Celebrations, Birthdays, Work Anniversaries &amp; Public Holidays Listed
                </h3>
                <p className="text-xs text-slate-500">
                  {canManage
                    ? "Chronological directory with rich festive icons, founding/service milestone years, and direct add/edit controls"
                    : "Chronological directory of company milestones, birthdays, anniversaries & public holidays"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                data-ro-keep="true"
                className="h-8 inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 shrink-0"
              >
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setListScope("YEAR")}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                    listScope === "YEAR"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Full Year ({year})
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setListScope("MONTH")}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                    listScope === "MONTH"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {FULL_MONTH_NAMES[activeMonth]} Only
                </button>
              </div>

              {canManage && (
                <button
                  type="button"
                  data-testid="listed-header-add-day-btn"
                  onClick={() =>
                    openMarkDayModal({
                      mode: "MARKED_DAY",
                      category: "CELEBRATION",
                      origin: "list",
                    })
                  }
                  className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Day</span>
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Loading company calendar for {year}...
            </div>
          ) : listedMonthGroups.length === 0 ? (
            <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 space-y-2.5">
              <div className="flex justify-center">
                <HolidayIconBadge iconId="company-founding" size="lg" />
              </div>
              <div className="text-sm font-bold text-slate-800">
                No events match your current filters
              </div>
              <p className="text-xs text-slate-500">
                {listScope === "MONTH"
                  ? canManage
                    ? `Switch to Full Year (${year}) or mark a new special day in ${FULL_MONTH_NAMES[activeMonth]}.`
                    : `No events in ${FULL_MONTH_NAMES[activeMonth]} — switch to Full Year (${year}) to view all occasions.`
                  : canManage
                  ? "Reset your search/filter or add a new special day or public holiday."
                  : "Reset your search or filter to view all company occasions."}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {(filterScope !== "ALL" || query || listScope === "MONTH") && (
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => {
                      setFilterScope("ALL");
                      setQuery("");
                      setListScope("YEAR");
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    Show All {year} Days
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {listedMonthGroups.map((group) => (
                <div key={group.monthIndex} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-extrabold uppercase tracking-wider">
                        {group.monthName} {year}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "occasion" : "occasions"}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {group.items.map((ev) => renderUnifiedEventCard(ev, false))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* UNIFIED ADD NEW DAY / MARK SPECIAL DAY MODAL */}
      {studioOpen &&
        canManage &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-testid="add-day-studio-modal"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !saving) {
                setStudioOpen(false);
              }
            }}
            className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="opspulse-modal-pop bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex items-center gap-2.5">
                  <HolidayIconBadge
                    iconId={studioMode === "MARKED_DAY" ? mIcon : hIcon}
                    size="sm"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold text-slate-900 text-base">
                        {editingId
                          ? studioMode === "MARKED_DAY"
                            ? "Edit Marked Special Day"
                            : "Edit Public / Festival Holiday"
                          : "Add New Day to Calendar"}
                      </h3>
                      <span
                        data-testid="studio-origin-badge"
                        className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold"
                      >
                        {studioOrigin === "list"
                          ? "Listed Directory"
                          : "Calendar View"}{" "}
                        •{" "}
                        {formatDate(
                          (studioMode === "MARKED_DAY" ? mDate : hDate) ||
                            todayISO
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {studioMode === "MARKED_DAY"
                        ? "Mark Company Founding Day, Birthdays, Anniversaries, or Milestones (celebratory reminder — keeps payroll working days untouched)"
                        : "Declare an official Public or Festival Holiday (counts as non-working holiday off in Attendance & Payroll)"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStudioOpen(false)}
                  aria-label="Close Add New Day modal"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Form Body */}
              <form
                ref={modalBodyRef}
                onSubmit={saveDayEntry}
                className="p-5 overflow-y-auto space-y-5 flex-1"
              >
              {/* Entry Mode Switcher (only when creating new) */}
              {!editingId && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-slate-100 border border-slate-200/80">
                  <button
                    type="button"
                    data-testid="studio-mode-marked-day"
                    onClick={() => {
                      setStudioMode("MARKED_DAY");
                      setFormError("");
                    }}
                    className={`p-3 rounded-xl text-left transition flex items-start gap-2.5 cursor-pointer ${
                      studioMode === "MARKED_DAY"
                        ? "bg-white text-slate-900 shadow-xs ring-1 ring-indigo-500/30"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <PartyPopper className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-extrabold">
                        Mark Special Day (Founding Day, Birthday, Anniversary)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Shows with icons &amp; milestone years across Calendar &amp; Dashboard (no LOP/holiday deduction)
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="studio-mode-public-holiday"
                    onClick={() => {
                      setStudioMode("PUBLIC_HOLIDAY");
                      setFormError("");
                    }}
                    className={`p-3 rounded-xl text-left transition flex items-start gap-2.5 cursor-pointer ${
                      studioMode === "PUBLIC_HOLIDAY"
                        ? "bg-white text-slate-900 shadow-xs ring-1 ring-amber-500/30"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <CalendarHeart className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-extrabold">
                        Declare Public / Festival Holiday (Official Work Off)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Adds an official paid off holiday &amp; syncs automatically next Jan 1st
                      </div>
                    </div>
                  </button>
                </div>
              )}

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {studioMode === "MARKED_DAY" ? (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                  <div className="xl:col-span-2 space-y-4">
                    {/* 5 Visual Category Cards */}
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-2">
                        Special Day Category *
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {MARKED_DAY_CATEGORIES.map((catId) => {
                          const meta = MARKED_DAY_CATEGORY_META[catId];
                          const active = mCategory === catId;
                          return (
                            <button
                              key={catId}
                              type="button"
                              data-testid={`marked-category-${catId}`}
                              onClick={() => {
                                setMCategory(catId);
                                if (!mManualIcon) {
                                  setMIcon(defaultIconForMarkedCategory(catId));
                                }
                              }}
                              className={`p-2.5 rounded-xl border text-left transition flex flex-col items-center text-center gap-1.5 cursor-pointer ${
                                active
                                  ? "border-indigo-600 bg-indigo-50/90 ring-2 ring-indigo-500/20"
                                  : "border-slate-200 bg-white hover:bg-slate-50"
                              }`}
                            >
                              <HolidayIconBadge
                                iconId={meta.defaultIcon}
                                size="xs"
                              />
                              <span className="text-[11px] font-bold text-slate-800 leading-tight">
                                {meta.shortLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Main Details Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          {mCategory === "COMPANY_FOUNDING"
                            ? "Founding / Celebration Date *"
                            : "Date *"}
                        </label>
                        <input
                          type="date"
                          required
                          data-testid="marked-day-date-input"
                          value={mDate}
                          onChange={(e) => {
                            const nextDt = e.target.value;
                            setMDate(nextDt);
                            if (
                              (mCategory === "COMPANY_FOUNDING" ||
                                mCategory === "ANNIVERSARY") &&
                              /^\d{4}-\d{2}-\d{2}$/.test(nextDt) &&
                              Number(nextDt.slice(0, 4)) <
                                new Date().getFullYear()
                            ) {
                              setMOriginYear(nextDt.slice(0, 4));
                            }
                          }}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Day Title *
                        </label>
                        <input
                          type="text"
                          required
                          data-testid="marked-day-title-input"
                          placeholder={
                            mCategory === "COMPANY_FOUNDING"
                              ? `e.g., ${orgName} Founding Day`
                              : mCategory === "BIRTHDAY"
                              ? "e.g., Founder's Birthday"
                              : mCategory === "ANNIVERSARY"
                              ? "e.g., Mumbai HQ Inauguration Anniversary"
                              : "e.g., Product Launch / Team Appreciation Day"
                          }
                          value={mTitle}
                          onChange={(e) => setMTitle(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          {mCategory === "COMPANY_FOUNDING"
                            ? "Company Started Year (Optional)"
                            : "Origin / Start Year (Optional)"}
                        </label>
                        <input
                          type="number"
                          min="1800"
                          max="2100"
                          data-testid="marked-day-origin-year-input"
                          placeholder={
                            mCategory === "BIRTHDAY" ? "Optional" : "e.g., 2020"
                          }
                          value={mOriginYear}
                          onChange={(e) => setMOriginYear(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Used to show &ldquo;Celebrating Nth Year&rdquo; badge
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Person / Branch / Tag (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Leadership Team / All Offices"
                          value={mSubLabel}
                          onChange={(e) => setMSubLabel(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                      </div>

                      <div className="flex flex-col justify-center">
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Yearly Recurrence
                        </label>
                        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={mRecurring}
                            onChange={(e) => setMRecurring(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Repeat Every Year</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Celebration Note / Greeting (Optional)
                      </label>
                      <input
                        type="text"
                        data-testid="marked-day-notes-input"
                        placeholder="e.g., Celebrating our journey, milestones & incredible team!"
                        value={mNotes}
                        onChange={(e) => setMNotes(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      />
                    </div>

                    <HolidayIconPicker
                      selectedIconId={mIcon}
                      onSelectIcon={(iconId) => {
                        setMIcon(iconId);
                        setMManualIcon(true);
                      }}
                      onIconSaved={(savedIcon, { isNew }) => {
                        if (!mTitle.trim()) {
                          setMTitle(savedIcon.label);
                        }
                        if (!mNotes.trim() && isNew) {
                          setMNotes(savedIcon.defaultSubtitle);
                        }
                      }}
                      showTemplates={false}
                    />
                  </div>

                  {/* Live Celebration Preview & Submit */}
                  <div className="bg-slate-50/80 rounded-2xl border border-slate-200/80 p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>Live Calendar Card Preview</span>
                      </div>
                      {renderUnifiedEventCard(previewMarkedEvent, false)}
                      <div className="rounded-xl bg-white border border-slate-200/80 p-3 text-[11px] text-slate-600 space-y-1">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          <span>How Marked Days work</span>
                        </div>
                        <p>
                          Marked Special Days highlight celebrations on the Calendar &amp; Dashboard and do <b>not</b> deduct working days or change Payroll calculations.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80">
                      <button
                        type="button"
                        onClick={() => setStudioOpen(false)}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        data-testid="save-marked-day-btn"
                        disabled={saving}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Cake className="w-4 h-4" />
                        <span>
                          {saving
                            ? "Saving..."
                            : editingId
                            ? "Save Changes"
                            : "Save Marked Day"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                  <div className="xl:col-span-2 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Holiday Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={hDate}
                          onChange={(e) => setHDate(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Holiday Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., Diwali / Republic Day"
                          value={hName}
                          onChange={(e) => {
                            const nextName = e.target.value;
                            setHName(nextName);
                            if (!hManualIcon) {
                              setHIcon(inferHolidayIconFromName(nextName, hType));
                            }
                          }}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          Category
                        </label>
                        <select
                          value={hType}
                          onChange={(e) => {
                            const nextType = e.target.value;
                            setHType(nextType);
                            if (!hManualIcon) {
                              setHIcon(inferHolidayIconFromName(hName, nextType));
                            }
                          }}
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="FESTIVAL">Festival Holiday</option>
                          <option value="PUBLIC">
                            Public / National Holiday
                          </option>
                          <option value="COMPANY">Company Declared Off</option>
                          <option value="OPTIONAL">
                            Optional / Restricted Holiday
                          </option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Greeting / Subtitle Note (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Festival of Lights — Office closed across all branches"
                        value={hNotes}
                        onChange={(e) => setHNotes(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      />
                    </div>

                    <HolidayIconPicker
                      selectedIconId={hIcon}
                      onSelectIcon={(iconId) => {
                        setHIcon(iconId);
                        setHManualIcon(true);
                      }}
                      onApplyTemplate={applyQuickHolidayTemplate}
                      onIconSaved={(savedIcon, { isNew, previousLabel }) => {
                        if (
                          !hName.trim() ||
                          (previousLabel && hName.trim() === previousLabel)
                        ) {
                          setHName(savedIcon.label);
                        }
                        if (!hNotes.trim() && isNew) {
                          setHNotes(savedIcon.defaultSubtitle);
                        }
                      }}
                      showTemplates
                    />
                  </div>

                  {/* Live Holiday Card Preview */}
                  <div className="space-y-3 flex flex-col justify-between bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4">
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>Live Holiday Card Preview</span>
                      </div>
                      <FestiveHolidayCard
                        holiday={{
                          id: editingId || "preview-holiday",
                          date: hDate || todayISO,
                          name: hName || "Festival Holiday Preview",
                          type: hType,
                          icon: hIcon,
                          notes: hNotes || null,
                        }}
                        formattedDate={formatDate(hDate || todayISO)}
                        workingDaysArray={workingDays}
                        declaredDateSet={declaredHolidayDateSet}
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setStudioOpen(false)}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {saving
                            ? "Saving..."
                            : editingId
                            ? "Save Holiday"
                            : "Publish Public Holiday"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
