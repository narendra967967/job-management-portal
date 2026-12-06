"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Users,
  Clock,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  ListChecks,
  MessagesSquare,
  Award,
  CheckCircle2,
  Archive,
  UserPlus,
  BellPlus,
  Bell,
  Send,
  Gauge,
  Flag,
  AlertTriangle,
  SlidersHorizontal,
  X,
  Trash2,
  Check,
} from "lucide-react";
import {
  CLOSE_OUTCOME_LABELS,
  LEAD_STATUS_LABELS,
  OPEN_LEAD_STATUSES,
  isJobOpen,
  isLeadStale,
  isReadyForAction,
  READY_LEAD_STATUSES,
  fitScoreKey,
  normalizeLeadStatus,
  type CloseOutcome,
  type JobLead,
  type LeadStatus,
} from "@/lib/types";
import { StatusBadge } from "@/components/leads/status-badge";
import { countryOf } from "@/lib/geo";
import { useLeadActionDialogs } from "@/components/leads/lead-actions";
import { PracticeChip } from "@/components/leads/lead-practice";
import { LeadDetailDialog } from "@/components/leads/lead-detail-dialog";
import { LeadRemindersDialog } from "@/components/leads/lead-reminders-dialog";
import {
  ORIGIN_OPTIONS,
  TOP_CHOICE_OPTIONS,
  countLeadMetaFilters,
  matchesLeadMeta,
  sourceOptions,
  type OriginFilter,
  type SourceFilter,
  type TopChoiceFilter,
  type PracticeFilter,
  PRACTICE_OPTIONS,
} from "@/components/leads/lead-filters";
import {
  LeadCardMenu,
  SourceChip,
  TOP_CHOICE_CARD,
  STALE_CARD,
  StaleChip,
  AutoActionNote,
  TopChoiceStar,
  discardWithFollowUpsConfirm,
} from "@/components/leads/lead-meta";
import { fitBand } from "@/lib/fit";
import { BulkBar, SelectToggle } from "@/components/leads/bulk-bar";
import { useSearchQuery } from "@/lib/search-store";
import {
  useLeads,
  useResumes,
  useContactsForLead,
  useRemindersForLead,
  useDefaultResumeId,
  useAppSettings,
  useStaleCutoff,
  useStaleWarning,
  useFitScore,
  useAllFitScores,
  discardLead,
  setLeadStatus,
  deleteLeads,
  usePractice,
  setLeadResume,
} from "@/lib/mock-store";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | LeadStatus;
type LocationFilter = "all" | "remote";
type DateRange = "all" | "7d" | "30d" | "90d" | "custom";
type Sort =
  | "newest"
  | "oldest"
  | "score-desc"
  | "score-asc"
  | "ready-first"
  | "due-first"
  | "stale-first"
  | "company-asc"
  | "title-asc";

// Grouped sort options for the list toolbar (mirrors the Kanban sort menu).
const SORT_GROUPS: {
  label: string;
  options: { value: Sort; label: string }[];
}[] = [
  {
    label: "Date added",
    options: [
      { value: "newest", label: "Newest first" },
      { value: "oldest", label: "Oldest first" },
    ],
  },
  {
    label: "Fit score",
    options: [
      { value: "score-desc", label: "High → low" },
      { value: "score-asc", label: "Low → high" },
    ],
  },
  {
    label: "Act now",
    options: [
      { value: "ready-first", label: "Ready first" },
      { value: "due-first", label: "Due reminder first" },
      { value: "stale-first", label: "Stale first" },
    ],
  },
  {
    label: "Alphabetical",
    options: [
      { value: "company-asc", label: "Company A–Z" },
      { value: "title-asc", label: "Title A–Z" },
    ],
  },
];

const PAGE_SIZE = 15; // 3 columns × 5 rows on desktop.

/** Local YYYY-MM-DD (matches the format of JobLead.capturedAt). */
function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

// Country derivation lives in lib/geo.ts (shared with the salary insight).
export { countryOf };

const STATUS_META: Record<
  LeadStatus,
  { icon: typeof Sparkles; bar: string; chip: string; num: string; tint: string }
> = {
  new: {
    icon: Sparkles,
    bar: "bg-status-new-foreground",
    chip: "bg-status-new text-status-new-foreground",
    num: "text-status-new-foreground",
    tint: "from-status-new/40",
  },
  shortlisted: {
    icon: ListChecks,
    bar: "bg-status-shortlisted-foreground",
    chip: "bg-status-shortlisted text-status-shortlisted-foreground",
    num: "text-status-shortlisted-foreground",
    tint: "from-status-shortlisted/40",
  },
  applied: {
    icon: CheckCircle2,
    bar: "bg-status-applied-foreground",
    chip: "bg-status-applied text-status-applied-foreground",
    num: "text-status-applied-foreground",
    tint: "from-status-applied/45",
  },
  interview: {
    icon: MessagesSquare,
    bar: "bg-status-interview-foreground",
    chip: "bg-status-interview text-status-interview-foreground",
    num: "text-status-interview-foreground",
    tint: "from-status-interview/45",
  },
  "offer-received": {
    icon: Award,
    bar: "bg-status-offer-received-foreground",
    chip: "bg-status-offer-received text-status-offer-received-foreground",
    num: "text-status-offer-received-foreground",
    tint: "from-status-offer-received/45",
  },
  discarded: {
    icon: Archive,
    bar: "bg-status-discarded-foreground",
    chip: "bg-status-discarded text-status-discarded-foreground",
    num: "text-foreground",
    tint: "from-status-discarded/70",
  },
  closed: {
    icon: Flag,
    bar: "bg-status-closed-foreground",
    chip: "bg-status-closed text-status-closed-foreground",
    num: "text-status-closed-foreground",
    tint: "from-status-closed/45",
  },
};

// Stale leads live only in Archive, so sorting by them means nothing elsewhere.
const SORT_GROUPS_NO_STALE = SORT_GROUPS.map((g) => ({
  ...g,
  options: g.options.filter((o) => o.value !== "stale-first"),
}));

type ArchiveBucket = "stale" | "closed" | "discarded";

const BUCKET_META: Record<
  ArchiveBucket,
  { icon: typeof Sparkles; bar: string; chip: string; num: string; tint: string; label: string }
> = {
  stale: {
    icon: AlertTriangle,
    bar: "bg-destructive",
    chip: "bg-destructive/15 text-destructive",
    num: "text-destructive",
    tint: "from-destructive/20",
    label: "Stale",
  },
  closed: { ...STATUS_META.closed, label: LEAD_STATUS_LABELS.closed },
  discarded: { ...STATUS_META.discarded, label: LEAD_STATUS_LABELS.discarded },
};
const ARCHIVE_BUCKETS: ArchiveBucket[] = ["stale", "closed", "discarded"];

export type LeadsScope = "all" | "archive" | "ready" | "outreached";

export function LeadsBrowser({ scope = "all" }: { scope?: LeadsScope }) {
  const allLeads = useLeads();
  const resumes = useResumes();
  const fitScores = useAllFitScores();
  const staleCutoff = useStaleCutoff();
  const isStale = (l: JobLead) => isLeadStale(l, staleCutoff);
  const bucketOf = (l: JobLead): ArchiveBucket =>
    l.status === "closed"
      ? "closed"
      : l.status === "discarded"
        ? "discarded"
        : "stale";

  // Each scope narrows the base set:
  //  - archive: terminal (closed/discarded) + stale
  //  - ready: shortlisted/applied leads
  //  - outreached: open leads that have had outreach sent
  //  - all (default): open leads
  // Stale leads appear only in Archive, so the other three leave them out.
  const leads = useMemo(
    () => {
      switch (scope) {
        case "archive":
          return allLeads.filter(
            (l) =>
              l.status === "closed" || l.status === "discarded" || isStale(l),
          );
        case "ready":
          return allLeads.filter((l) => isReadyForAction(l) && !isStale(l));
        case "outreached":
          return allLeads.filter((l) => isJobOpen(l.status) && l.hasOutreach && !isStale(l));
        default:
          return allLeads.filter((l) => isJobOpen(l.status) && !isStale(l));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allLeads, scope, staleCutoff],
  );

  // The stages this list can hold, for its tiles and status filter.
  const scopeStatuses = scope === "ready" ? READY_LEAD_STATUSES : OPEN_LEAD_STATUSES;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [bucketFilter, setBucketFilter] = useState<ArchiveBucket | "all">("all");
  const [locationFilter, setLocationFilter] = useState<LocationFilter>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [titleFilter, setTitleFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [topChoiceFilter, setTopChoiceFilter] = useState<TopChoiceFilter>("all");
  const [practiceFilter, setPracticeFilter] = useState<PracticeFilter>("all");
  const { open: practiceOpen } = usePractice();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  // Default order is latest first (applies on mobile and desktop alike).
  const [sort, setSort] = useState<Sort>("newest");
  const [page, setPage] = useState(1);
  const search = useSearchQuery();

  // Persist the toolbar (filters + sort) per scope across reloads — on mobile
  // and desktop alike. Session-scoped so it resets on logout (cleared by
  // clearSessionPersistedState).
  const filtersKey = `jmp.leadsBrowser.${scope}`;
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(filtersKey);
      if (raw) {
        const v = JSON.parse(raw) as Record<string, unknown>;
        // A saved status may predate a rename ("reviewing" → "shortlisted").
        if (typeof v.statusFilter === "string")
          setStatusFilter(
            v.statusFilter === "all" ? "all" : (normalizeLeadStatus(v.statusFilter) ?? "all"),
          );
        if (typeof v.topChoiceFilter === "string") setTopChoiceFilter(v.topChoiceFilter as TopChoiceFilter);
        if (typeof v.practiceFilter === "string") setPracticeFilter(v.practiceFilter as PracticeFilter);
        if (typeof v.sourceFilter === "string") setSourceFilter(v.sourceFilter as SourceFilter);
        if (typeof v.originFilter === "string") setOriginFilter(v.originFilter as OriginFilter);
        if (typeof v.bucketFilter === "string") setBucketFilter(v.bucketFilter as ArchiveBucket | "all");
        if (typeof v.locationFilter === "string") setLocationFilter(v.locationFilter as LocationFilter);
        if (typeof v.countryFilter === "string") setCountryFilter(v.countryFilter);
        if (typeof v.titleFilter === "string") setTitleFilter(v.titleFilter);
        if (typeof v.tagFilter === "string") setTagFilter(v.tagFilter);
        if (typeof v.dateRange === "string") setDateRange(v.dateRange as DateRange);
        if (typeof v.customFrom === "string") setCustomFrom(v.customFrom);
        if (typeof v.customTo === "string") setCustomTo(v.customTo);
        if (typeof v.sort === "string") setSort(v.sort as Sort);
      }
    } catch {
      /* ignore corrupt value */
    }
    setFiltersLoaded(true);
  }, [filtersKey]);
  useEffect(() => {
    if (!filtersLoaded) return;
    try {
      sessionStorage.setItem(
        filtersKey,
        JSON.stringify({
          statusFilter,
          bucketFilter,
          locationFilter,
          countryFilter,
          titleFilter,
          tagFilter,
          topChoiceFilter,
          practiceFilter,
          sourceFilter,
          originFilter,
          dateRange,
          customFrom,
          customTo,
          sort,
        }),
      );
    } catch {
      /* ignore quota/private-mode errors */
    }
  }, [
    filtersLoaded,
    filtersKey,
    statusFilter,
    bucketFilter,
    locationFilter,
    countryFilter,
    titleFilter,
    tagFilter,
    topChoiceFilter,
    practiceFilter,
    sourceFilter,
    originFilter,
    dateRange,
    customFrom,
    customTo,
    sort,
  ]);
  const allTags = useMemo(
    () => [...new Set(leads.flatMap((l) => l.tags))].sort(),
    [leads],
  );
  // Distinct job titles, so the Title filter grows automatically as new roles
  // are ingested.
  const allTitles = useMemo(
    () => [...new Set(leads.map((l) => l.title))].sort((a, b) => a.localeCompare(b)),
    [leads],
  );
  const allCountries = useMemo(
    () =>
      [...new Set(leads.map((l) => countryOf(l.location)))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [leads],
  );
  // Which lead's "View details" modal is open (null = closed).
  const [detailLead, setDetailLead] = useState<JobLead | null>(null);
  // Archive-only trash: multi-select + a confirm dialog holding the ids to
  // permanently delete (null = closed).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Select mode on Leads, Ready and Outreached: tick leads, then move them together.
  const [selecting, setSelecting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Default resume drives the fit score; per-lead choices override it.
  const [defaultResumeId] = useDefaultResumeId();
  const [resumeChoice, setResumeChoice] = useState<Record<string, string>>({});

  // A choice made here, else the one saved on the lead, else the default.
  const savedResumeOf = (id: string) => allLeads.find((l) => l.id === id)?.resumeId;
  const resumeIdFor = (id: string) => resumeChoice[id] || savedResumeOf(id) || defaultResumeId;
  const setResumeFor = (id: string, resumeId: string) => {
    void setLeadResume(id, resumeId);
    rememberResumeFor(id, resumeId);
  };
  const rememberResumeFor = (id: string, resumeId: string) =>
    setResumeChoice((prev) => ({ ...prev, [id]: resumeId }));

  const statusOf = (lead: JobLead): LeadStatus => lead.status;

  const setStatus = (
    id: string,
    status: LeadStatus,
    outcome: CloseOutcome | null = null,
  ) => setLeadStatus(id, status, outcome);

  const counts = useMemo(() => {
    const c: Record<LeadStatus, number> = {
      new: 0,
      shortlisted: 0,
      applied: 0,
      interview: 0,
      "offer-received": 0,
      discarded: 0,
      closed: 0,
    };
    for (const l of leads) c[statusOf(l)]++;
    return c;
  }, [leads]);

  const archiveCounts = useMemo(() => {
    const c: Record<ArchiveBucket, number> = { stale: 0, closed: 0, discarded: 0 };
    for (const l of leads) c[bucketOf(l)]++;
    return c;
  }, [leads]);

  // Resolve the active capture-date window [from, to] (inclusive, YYYY-MM-DD).
  const dateBounds = useMemo(() => {
    if (dateRange === "custom") {
      return { from: customFrom || null, to: customTo || null };
    }
    const days =
      dateRange === "7d" ? 7 : dateRange === "30d" ? 30 : dateRange === "90d" ? 90 : null;
    if (days === null) return { from: null as string | null, to: null as string | null };
    const from = new Date();
    from.setDate(from.getDate() - (days - 1));
    return { from: toISODate(from), to: null as string | null };
  }, [dateRange, customFrom, customTo]);

  const visible = useMemo(() => {
    let out = leads.slice();
    if (scope === "archive") {
      if (bucketFilter !== "all")
        out = out.filter((l) => bucketOf(l) === bucketFilter);
    } else if (statusFilter !== "all") {
      out = out.filter((l) => statusOf(l) === statusFilter);
    }
    if (locationFilter === "remote") out = out.filter((l) => l.remote);
    if (countryFilter !== "all")
      out = out.filter((l) => countryOf(l.location) === countryFilter);
    if (titleFilter !== "all") out = out.filter((l) => l.title === titleFilter);
    if (tagFilter !== "all") out = out.filter((l) => l.tags.includes(tagFilter));
    out = out.filter((l) =>
      matchesLeadMeta(l, {
        topChoice: topChoiceFilter,
        source: sourceFilter,
        origin: originFilter,
        // A saved "practiced" filter does nothing while interviews are closed.
        practice: practiceOpen ? practiceFilter : "all",
      }),
    );
    const q = search.trim().toLowerCase();
    if (q)
      out = out.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.company.toLowerCase().includes(q) ||
          l.location.toLowerCase().includes(q) ||
          l.tags.some((t) => t.toLowerCase().includes(q)),
      );
    if (dateBounds.from) out = out.filter((l) => l.capturedAt >= dateBounds.from!);
    if (dateBounds.to) out = out.filter((l) => l.capturedAt <= dateBounds.to!);

    const scoreOf = (l: JobLead) =>
      fitScores[fitScoreKey(l.id, resumeChoice[l.id] || l.resumeId || defaultResumeId)]?.score;
    const staleOf = (l: JobLead) => isLeadStale(l, staleCutoff);
    const newest = (a: JobLead, b: JobLead) =>
      b.capturedAt.localeCompare(a.capturedAt);

    switch (sort) {
      case "oldest":
        out.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
        break;
      case "company-asc":
        out.sort(
          (a, b) =>
            a.company.localeCompare(b.company) || a.title.localeCompare(b.title),
        );
        break;
      case "title-asc":
        out.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case "score-desc":
      case "score-asc": {
        const dir = sort === "score-desc" ? -1 : 1;
        out.sort((a, b) => {
          const sa = scoreOf(a);
          const sb = scoreOf(b);
          if (sa === undefined && sb === undefined) return newest(a, b);
          if (sa === undefined) return 1; // NC last
          if (sb === undefined) return -1;
          return (sa - sb) * dir;
        });
        break;
      }
      case "ready-first":
        out.sort(
          (a, b) =>
            Number(isReadyForAction(b)) - Number(isReadyForAction(a)) ||
            newest(a, b),
        );
        break;
      case "due-first":
        out.sort(
          (a, b) =>
            Number(b.hasDueReminder) - Number(a.hasDueReminder) ||
            newest(a, b),
        );
        break;
      case "stale-first":
        out.sort(
          (a, b) =>
            Number(staleOf(b)) - Number(staleOf(a)) ||
            a.capturedAt.localeCompare(b.capturedAt),
        );
        break;
      case "newest":
      default:
        out.sort(newest);
    }
    return out;
  }, [leads, scope, statusFilter, bucketFilter, locationFilter, countryFilter, titleFilter, tagFilter, topChoiceFilter, practiceFilter, practiceOpen, sourceFilter, originFilter, search, dateBounds, sort, fitScores, resumeChoice, defaultResumeId, staleCutoff]);

  // Reset to the first page (and clear any selection) whenever the result set
  // changes.
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [scope, statusFilter, bucketFilter, locationFilter, countryFilter, titleFilter, tagFilter, topChoiceFilter, practiceFilter, sourceFilter, originFilter, search, dateBounds, sort]);

  const activeFilterCount =
    ((scope === "archive" ? bucketFilter !== "all" : statusFilter !== "all")
      ? 1
      : 0) +
    (locationFilter !== "all" ? 1 : 0) +
    (countryFilter !== "all" ? 1 : 0) +
    (titleFilter !== "all" ? 1 : 0) +
    (tagFilter !== "all" ? 1 : 0) +
    countLeadMetaFilters({
      topChoice: topChoiceFilter,
      source: sourceFilter,
      origin: originFilter,
      practice: practiceOpen ? practiceFilter : "all",
    }) +
    (dateRange !== "all" ? 1 : 0);

  const clearAllFilters = () => {
    setStatusFilter("all");
    setBucketFilter("all");
    setLocationFilter("all");
    setCountryFilter("all");
    setTitleFilter("all");
    setTagFilter("all");
    setTopChoiceFilter("all");
    setPracticeFilter("all");
    setSourceFilter("all");
    setOriginFilter("all");
    setDateRange("all");
    setCustomFrom("");
    setCustomTo("");
  };

  // Lock body scroll + close on Escape while the filter drawer is open.
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [filtersOpen]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = visible.slice(start, start + PAGE_SIZE);

  // Trash selection (archive scope). "Select all" spans the whole filtered set,
  // not just the current page.
  const selectedCount = selected.size;
  const allVisibleSelected =
    visible.length > 0 && visible.every((l) => selected.has(l.id));
  const toggleSelectAll = () =>
    setSelected(allVisibleSelected ? new Set() : new Set(visible.map((l) => l.id)));
  // Only ticks the current filters still show count (a filter change can hide some).
  const selectedVisible = visible.filter((l) => selected.has(l.id));
  const setSelectMode = (on: boolean) => {
    setSelecting(on);
    if (!on) setSelected(new Set());
  };

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteLeads(pendingDelete);
      setSelected((prev) => {
        const next = new Set(prev);
        for (const id of pendingDelete) next.delete(id);
        return next;
      });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Metric row — each box also filters the list. Hidden on mobile. */}
      <div
        data-tour="status-tiles"
        className={cn(
          "hidden gap-2.5 sm:grid",
          scope === "ready" ? "sm:grid-cols-2" : "sm:grid-cols-3",
          scope !== "archive" && scope !== "ready" && "lg:grid-cols-5",
        )}
      >
        {scope === "archive"
          ? ARCHIVE_BUCKETS.map((b) => {
              const meta = BUCKET_META[b];
              return (
                <MetricBox
                  key={b}
                  label={meta.label}
                  count={archiveCounts[b]}
                  icon={meta.icon}
                  meta={meta}
                  active={bucketFilter === b}
                  onClick={() => setBucketFilter(bucketFilter === b ? "all" : b)}
                />
              );
            })
          : scopeStatuses.map((s) => {
              const meta = STATUS_META[s];
              return (
                <MetricBox
                  key={s}
                  label={LEAD_STATUS_LABELS[s]}
                  count={counts[s]}
                  icon={meta.icon}
                  meta={meta}
                  active={statusFilter === s}
                  onClick={() => setStatusFilter(statusFilter === s ? "all" : s)}
                />
              );
            })}
      </div>

      {/* Filter bar: open the drawer + quick sort */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium shadow-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters
          {activeFilterCount > 0 && (
            <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </button>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear all
          </button>
        )}
        {scope !== "archive" && visible.length > 0 && (
          <SelectToggle on={selecting} onChange={setSelectMode} className="ml-auto" />
        )}
        <FilterSelect
          label="Sort by"
          value={sort}
          onValueChange={(v) => setSort(v as Sort)}
          className={scope !== "archive" && visible.length > 0 ? undefined : "ml-auto"}
          groups={scope === "archive" ? SORT_GROUPS : SORT_GROUPS_NO_STALE}
        />
      </div>

      {/* Select bar — tick leads (across pages), then Shortlist, Discard or Close them together. */}
      {scope !== "archive" && selecting && (
        <BulkBar
          selected={selectedVisible}
          selectable={visible}
          onSelectAll={() => setSelected(new Set(visible.map((l) => l.id)))}
          onClear={() => setSelected(new Set())}
          onDone={() => setSelected(new Set())}
        />
      )}

      {/* Trash toolbar — select across pages, then permanently delete. */}
      {scope === "archive" && visible.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-3 py-2">
          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-2 text-sm font-medium hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <CheckBox checked={allVisibleSelected} />
            {allVisibleSelected ? "Clear selection" : `Select all (${visible.length})`}
          </button>
          {selectedCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {selectedCount} selected
            </span>
          )}
          <Button
            variant="destructive"
            onClick={() => setPendingDelete([...selected])}
            disabled={selectedCount === 0}
            className="ml-auto h-9"
          >
            <Trash2 className="size-4" aria-hidden />
            Delete{selectedCount > 0 ? ` (${selectedCount})` : ""}
          </Button>
        </div>
      )}

      {filtersOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <button
              type="button"
              aria-label="Close filters"
              tabIndex={-1}
              onClick={() => setFiltersOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <aside className="absolute inset-y-0 right-0 flex w-80 max-w-[88%] flex-col border-l bg-card shadow-xl">
              <div className="flex items-center justify-between border-b p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <SlidersHorizontal className="size-4" aria-hidden />
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
                      {activeFilterCount}
                    </span>
                  )}
                </h2>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setFiltersOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {scope === "archive" ? (
                  <DrawerSelect
                    label="Bucket"
                    value={bucketFilter}
                    onValueChange={(v) => setBucketFilter(v as ArchiveBucket | "all")}
                    options={[
                      { value: "all", label: "All (stale, closed, discarded)" },
                      ...ARCHIVE_BUCKETS.map((b) => ({
                        value: b,
                        label: BUCKET_META[b].label,
                      })),
                    ]}
                  />
                ) : (
                  <DrawerSelect
                    label="Status"
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                    options={[
                      { value: "all", label: "All statuses" },
                      ...scopeStatuses.map((s) => ({
                        value: s,
                        label: LEAD_STATUS_LABELS[s],
                      })),
                    ]}
                  />
                )}
                <DrawerSelect
                  label="Top Choice"
                  value={topChoiceFilter}
                  onValueChange={(v) => setTopChoiceFilter(v as TopChoiceFilter)}
                  options={TOP_CHOICE_OPTIONS}
                />
                {practiceOpen && (
                  <DrawerSelect
                    label="Interview practice"
                    value={practiceFilter}
                    onValueChange={(v) => setPracticeFilter(v as PracticeFilter)}
                    options={PRACTICE_OPTIONS}
                  />
                )}
                <DrawerSelect
                  label="Source"
                  value={sourceFilter}
                  onValueChange={(v) => setSourceFilter(v as SourceFilter)}
                  options={sourceOptions(leads)}
                />
                <DrawerSelect
                  label="Added by"
                  value={originFilter}
                  onValueChange={(v) => setOriginFilter(v as OriginFilter)}
                  options={ORIGIN_OPTIONS}
                />
                <DrawerSelect
                  label="Workplace"
                  value={locationFilter}
                  onValueChange={(v) => setLocationFilter(v as LocationFilter)}
                  options={[
                    { value: "all", label: "All" },
                    { value: "remote", label: "Remote only" },
                  ]}
                />
                {allCountries.length > 0 && (
                  <DrawerSelect
                    label="Country"
                    value={countryFilter}
                    onValueChange={setCountryFilter}
                    options={[
                      { value: "all", label: "All countries" },
                      ...allCountries.map((c) => ({ value: c, label: c })),
                    ]}
                  />
                )}
                {allTitles.length > 0 && (
                  <DrawerSelect
                    label="Title"
                    value={titleFilter}
                    onValueChange={setTitleFilter}
                    options={[
                      { value: "all", label: "All titles" },
                      ...allTitles.map((t) => ({ value: t, label: t })),
                    ]}
                  />
                )}
                {allTags.length > 0 && (
                  <DrawerSelect
                    label="Tag"
                    value={tagFilter}
                    onValueChange={setTagFilter}
                    options={[
                      { value: "all", label: "All tags" },
                      ...allTags.map((t) => ({ value: t, label: t })),
                    ]}
                  />
                )}
                <DrawerSelect
                  label="Captured"
                  value={dateRange}
                  onValueChange={(v) => setDateRange(v as DateRange)}
                  options={[
                    { value: "all", label: "Any time" },
                    { value: "7d", label: "Last 7 days" },
                    { value: "30d", label: "Last 30 days" },
                    { value: "90d", label: "Last 90 days" },
                    { value: "custom", label: "Custom range…" },
                  ]}
                />
                {dateRange === "custom" && (
                  <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
                    <DateField
                      label="From"
                      value={customFrom}
                      max={customTo || undefined}
                      onChange={setCustomFrom}
                    />
                    <DateField
                      label="To"
                      value={customTo}
                      min={customFrom || undefined}
                      onChange={setCustomTo}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t p-4">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  disabled={activeFilterCount === 0}
                  className="text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-40"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Show {visible.length} {visible.length === 1 ? "lead" : "leads"}
                </button>
              </div>
            </aside>
          </div>,
          document.body,
        )}

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          No leads match these filters.
        </div>
      ) : (
        <>
          {/* Card grid — 1 col on mobile, 2 on sm, 3 on lg. 15 cards per page. */}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pageItems.map((lead) => (
              <li key={lead.id}>
                <LeadCard
                  lead={lead}
                  status={statusOf(lead)}
                  resumeId={resumeIdFor(lead.id)}
                  onResumeChange={(rid) => setResumeFor(lead.id, rid)}
                  onOpen={() => (selecting ? toggleSelect(lead.id) : setDetailLead(lead))}
                  onStatusChange={(s, o) => setStatus(lead.id, s, o)}
                  selectable={scope === "archive" || selecting}
                  selected={selected.has(lead.id)}
                  onToggleSelect={() => toggleSelect(lead.id)}
                  onDelete={
                    scope === "archive"
                      ? () => setPendingDelete([lead.id])
                      : undefined
                  }
                />
              </li>
            ))}
          </ul>

          <Pagination
            page={currentPage}
            totalPages={totalPages}
            total={visible.length}
            start={start}
            shown={pageItems.length}
            onPage={setPage}
          />
        </>
      )}

      <LeadDetailDialog
        lead={detailLead}
        resumes={resumes}
        resumeId={detailLead ? resumeIdFor(detailLead.id) : undefined}
        onResumeChange={(rid) =>
          detailLead && setResumeFor(detailLead.id, rid)
        }
        open={detailLead !== null}
        onOpenChange={(o) => !o && setDetailLead(null)}
      />

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && !deleting && setPendingDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Delete {pendingDelete?.length ?? 0}{" "}
              {(pendingDelete?.length ?? 0) === 1 ? "lead" : "leads"}?
            </DialogTitle>
            <DialogDescription>
              This permanently removes the{" "}
              {(pendingDelete?.length ?? 0) === 1 ? "lead" : "leads"} and all
              their contacts, outreach, reminders, and notes. This can&apos;t be
              undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleting}
            >
              <Trash2 className="size-4" aria-hidden />
              {deleting ? "Deleting…" : "Delete permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Small square checkbox (no dedicated UI primitive in the repo yet). */
function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
        checked
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input bg-card",
      )}
    >
      {checked && <Check className="size-3.5" aria-hidden />}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Filter dropdown                                                     */
/* ------------------------------------------------------------------ */

function FilterSelect({
  label,
  value,
  onValueChange,
  options,
  groups,
  className,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Flat options, or use `groups` for labelled sections. */
  options?: { value: string; label: string }[];
  groups?: { label: string; options: { value: string; label: string }[] }[];
  className?: string;
}) {
  const flat = groups ? groups.flatMap((g) => g.options) : (options ?? []);
  return (
    <label className={cn("flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2", className)}>
      <span className="text-xs font-medium text-muted-foreground sm:sr-only">
        {label}
      </span>
      <Select
        items={Object.fromEntries(flat.map((o) => [o.value, o.label]))}
        value={value}
        onValueChange={(v) => onValueChange(v ?? value)}
      >
        <SelectTrigger
          aria-label={label}
          className="min-h-11 w-full sm:min-h-9 sm:w-auto sm:min-w-40"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups
            ? groups.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectLabel>{g.label}</SelectLabel>
                  {g.options.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))
            : flat.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
        </SelectContent>
      </Select>
    </label>
  );
}

/** A metric/quick-filter box in the top row (status or archive bucket). */
function MetricBox({
  label,
  count,
  icon: Icon,
  meta,
  active,
  onClick,
}: {
  label: string;
  count: number;
  icon: typeof Sparkles;
  meta: { bar: string; chip: string; num: string; tint: string };
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "group relative overflow-hidden rounded-2xl border bg-gradient-to-br to-card p-3.5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        meta.tint,
        active ? "border-primary/50 ring-2 ring-primary/30" : "border-transparent",
      )}
    >
      <span className={cn("absolute inset-y-0 left-0 w-1", meta.bar)} aria-hidden />
      <div className="flex items-center justify-between">
        <span
          className={cn("text-2xl font-semibold tabular-nums leading-none", meta.num)}
        >
          {count}
        </span>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg shadow-xs",
            meta.chip,
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="mt-2 text-xs font-medium text-foreground/70">{label}</div>
    </button>
  );
}

/** Full-width labeled select for the filter drawer. */
function DrawerSelect({
  label,
  value,
  onValueChange,
  options,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Select
        items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
        value={value}
        onValueChange={(v) => onValueChange(v ?? value)}
      >
        <SelectTrigger aria-label={label} className="min-h-10 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-1 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full sm:min-h-9"
      />
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Pagination                                                          */
/* ------------------------------------------------------------------ */

/** Compact page list: 1 … (page-1) page (page+1) … last, deduped + ordered. */
function pageList(page: number, total: number): (number | "…")[] {
  const wanted = new Set([1, total, page, page - 1, page + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const p of pages) {
    if (p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}

function Pagination({
  page,
  totalPages,
  total,
  start,
  shown,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  start: number;
  shown: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return (
      <p className="text-center text-xs text-muted-foreground sm:text-left">
        {total} {total === 1 ? "lead" : "leads"}
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-xs text-muted-foreground">
        Showing {start + 1}–{start + shown} of {total}
      </p>
      <div className="flex items-center gap-1">
        <PageButton
          disabled={page === 1}
          onClick={() => onPage(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </PageButton>
        {pageList(page, totalPages).map((n, i) =>
          n === "…" ? (
            <span
              key={`gap-${i}`}
              className="inline-flex size-9 items-center justify-center text-sm text-muted-foreground"
              aria-hidden
            >
              …
            </span>
          ) : (
            <PageButton
              key={n}
              active={n === page}
              onClick={() => onPage(n)}
              aria-label={`Page ${n}`}
              aria-current={n === page ? "page" : undefined}
            >
              {n}
            </PageButton>
          ),
        )}
        <PageButton
          disabled={page === totalPages}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="size-4" aria-hidden />
        </PageButton>
      </div>
    </div>
  );
}

function PageButton({
  active,
  disabled,
  onClick,
  children,
  ...props
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
} & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex size-11 items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors sm:size-9",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Lead card                                                           */
/* ------------------------------------------------------------------ */

function LeadCard({
  lead,
  status,
  resumeId,
  onResumeChange,
  onOpen,
  onStatusChange,
  selectable = false,
  selected = false,
  onToggleSelect,
  onDelete,
}: {
  lead: JobLead;
  status: LeadStatus;
  resumeId: string;
  onResumeChange: (resumeId: string) => void;
  onOpen: () => void;
  onStatusChange: (status: LeadStatus, outcome?: CloseOutcome | null) => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onDelete?: () => void;
}) {
  const resumes = useResumes();
  const { openDialog, dialogs } = useLeadActionDialogs(lead, resumes, {
    selectedResumeId: resumeId,
    onResumeChange,
  });
  const [remindersOpen, setRemindersOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const leadReminders = useRemindersForLead(lead.id);
  const contactCount = useContactsForLead(lead.id).length;

  const cached = useFitScore(lead.id, resumeId);
  const band = cached ? fitBand(cached.score) : null;
  const resumeLabel =
    resumes.find((r) => r.id === resumeId)?.label ?? "resume";
  const open = isJobOpen(status);
  const hasContacts = contactCount > 0;
  const [{ staleLeadDays }] = useAppSettings();
  const staleCutoff = useStaleCutoff();
  const hasPendingReminder = leadReminders.some((r) => r.outcome === "pending");
  const stale = isLeadStale(lead, staleCutoff);
  const staleSoon = useStaleWarning({ ...lead, status });
  const ready = isReadyForAction(lead);

  // One tap, except when discarding would cancel follow-ups, which Undo can't restore.
  async function discard() {
    if (hasPendingReminder && !(await confirm(discardWithFollowUpsConfirm(lead.title)))) return;
    await discardLead(lead.id, status);
  }

  // Stop card-body clicks/keys from firing on the header & footer controls.
  const stop = {
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        data-tour="lead-card"
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen();
          }
        }}
        aria-label={`View details for ${lead.title}`}
        className={cn(
          "group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border bg-card transition-all hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          staleSoon
            ? cn("shadow-xs hover:shadow-md", STALE_CARD[staleSoon.level])
            : lead.topChoice
              ? TOP_CHOICE_CARD
              : "shadow-xs hover:border-primary/40 hover:shadow-md",
          selected && "border-primary/60 ring-2 ring-primary/30",
        )}
      >
      {/* HEADER — current state + jump out to the source listing */}
      <div
        {...stop}
        className="flex items-center justify-between gap-2 border-b bg-muted/30 px-3 py-1.5"
      >
        <div className="flex items-center gap-1.5">
          {selectable && (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={selected ? `Deselect ${lead.title}` : `Select ${lead.title}`}
              onClick={onToggleSelect}
              className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
            >
              <CheckBox checked={selected} />
            </button>
          )}
          <StatusControl status={status} onChange={onStatusChange} />
        </div>
        <div className="flex items-center gap-0.5">
          {onDelete && (
            <button
              type="button"
              aria-label={`Delete ${lead.title}`}
              title="Delete permanently"
              onClick={onDelete}
              className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            aria-label={`Reminders${
              leadReminders.length ? `, ${leadReminders.length}` : ""
            }`}
            title="Reminders"
            onClick={() => setRemindersOpen(true)}
            className="relative inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
          >
            <Bell className="size-4" aria-hidden />
            {leadReminders.length > 0 && (
              <span className="absolute top-1 right-1 flex min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] leading-none font-medium text-primary-foreground tabular-nums sm:top-0.5 sm:right-0.5">
                {leadReminders.length}
              </span>
            )}
          </button>
          {/* "Open on <platform>" lives in this menu (keeps the header narrow). */}
          <LeadCardMenu lead={lead} resumeId={resumeId} />
        </div>
      </div>

      {/* BODY — clicking anywhere here opens the detail modal */}
      <div className="flex flex-1 flex-col p-4">
        {lead.topChoice && <TopChoiceStar className="mb-1.5 self-start" />}
        <h3 className="text-sm leading-snug font-medium group-hover:text-primary">
          {lead.title}
        </h3>
        <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          {lead.company} · {lead.location}
        </p>
        {/* Fit score vs the default (or chosen) resume */}
        <div
          className="mt-2.5 flex items-center gap-2"
          title={`Fit for ${resumeLabel}`}
        >
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              cached && band ? band.chip : "bg-muted text-muted-foreground",
            )}
          >
            <Gauge className="size-3" aria-hidden />
            {cached ? cached.score : "NC"}
          </span>
          <span className="min-w-0 truncate text-[11px] text-muted-foreground">
            {cached && band ? band.label : "Not scored"} · {resumeLabel}
          </span>
        </div>
        <AutoActionNote lead={{ id: lead.id, status }} className="mt-2.5" />
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
          <SourceChip lead={lead} />
          {lead.tags.map((tag, i) => (
            <span
              key={`${tag}-${i}`}
              className="rounded-md bg-ai-muted px-2 py-0.5 text-[11px] font-medium text-ai"
            >
              {tag}
            </span>
          ))}
          {lead.remote && (
            <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Remote
            </span>
          )}
          {contactCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              <Users className="size-3" aria-hidden />
              {contactCount}
            </span>
          )}
          {ready && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-status-applied px-2 py-0.5 text-[11px] font-medium text-status-applied-foreground"
              title="In Ready to action"
            >
              <CheckCircle2 className="size-3" aria-hidden />
              Ready
            </span>
          )}
          <PracticeChip leadId={lead.id} />
          {lead.hasDueReminder && (
            <span className="inline-flex items-center gap-1 rounded-md bg-status-shortlisted px-2 py-0.5 text-[11px] font-medium text-status-shortlisted-foreground">
              <Clock className="size-3" aria-hidden />
              Follow-up due
            </span>
          )}
          {staleSoon && <StaleChip warning={staleSoon} />}
          {stale && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive"
              title={`No activity for ${staleLeadDays}+ days`}
            >
              <AlertTriangle className="size-3" aria-hidden />
              Stale
            </span>
          )}
          <span className="ml-auto text-[11px] text-muted-foreground">
            {lead.postedRelative}
          </span>
        </div>
      </div>

      {/* FOOTER — create actions for this lead (only while the job is open) */}
      <div
        {...stop}
        className={cn(
          "grid divide-x border-t",
          open ? "grid-cols-[1fr_1fr_1fr_auto]" : "grid-cols-3",
        )}
      >
        <CardActionButton
          icon={UserPlus}
          label="Contact"
          onClick={() => openDialog("contact")}
          disabled={!open}
          title={open ? "Add contact" : "Reopen this job to add contacts"}
        />
        <CardActionButton
          icon={BellPlus}
          label="Reminder"
          onClick={() => openDialog("reminder")}
          disabled={!open}
          title={open ? "Add reminder" : "Reopen this job to add reminders"}
        />
        <CardActionButton
          icon={Send}
          label="Draft"
          onClick={() => openDialog("outreach")}
          disabled={!open || !hasContacts}
          title={
            !open
              ? "Reopen this job to draft outreach"
              : hasContacts
                ? "Draft outreach"
                : "Add a contact first to draft outreach"
          }
        />
        {open && (
          <button
            type="button"
            aria-label={`Discard ${lead.title}`}
            title="Discard"
            onClick={discard}
            className="inline-flex min-h-11 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-10"
          >
            <Archive className="size-4" aria-hidden />
          </button>
        )}
      </div>

      </div>

      {/* Dialogs are SIBLINGS of the clickable card (not descendants), so their
          portalled clicks never bubble to `onOpen` — and there's no
          stopPropagation wrapper to interfere with the dialogs' own dismissal. */}
      {dialogs}
      {confirmDialog}
      <LeadRemindersDialog
        lead={lead}
        open={remindersOpen}
        onOpenChange={setRemindersOpen}
        onAddReminder={() => openDialog("reminder")}
      />
    </>
  );
}

/** Clickable status pill in the card header that changes the lead's status. */
function StatusControl({
  status,
  onChange,
}: {
  status: LeadStatus;
  onChange: (status: LeadStatus, outcome?: CloseOutcome | null) => void;
}) {
  const { confirm, dialog } = useConfirm();
  return (
    <>
      {dialog}
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Change status"
        title="Change status"
        className="inline-flex min-h-11 items-center gap-1 rounded-full pr-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-8"
      >
        <StatusBadge status={status} />
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Pipeline</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuRadioGroup
          value={isJobOpen(status) ? status : ""}
          onValueChange={(v) => onChange(v as LeadStatus)}
        >
          {OPEN_LEAD_STATUSES.map((s) => (
            <DropdownMenuRadioItem key={s} value={s}>
              {LEAD_STATUS_LABELS[s]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Close out</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuItem
          onClick={async () => {
            if (
              await confirm({
                title: "Discard this lead?",
                description:
                  "It moves to Archive and any pending follow-ups are canceled. You can reopen it later.",
                confirmLabel: "Discard",
                destructive: true,
              })
            ) {
              onChange("discarded");
            }
          }}
        >
          <Archive className="size-4" aria-hidden />
          Discard
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Flag className="size-4" aria-hidden />
            Close job…
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {(Object.keys(CLOSE_OUTCOME_LABELS) as CloseOutcome[]).map((o) => (
              <DropdownMenuItem key={o} onClick={() => onChange("closed", o)}>
                {CLOSE_OUTCOME_LABELS[o]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

/** Footer action button: icon + short label, full-height touch target. */
function CardActionButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  title,
}: {
  icon: typeof UserPlus;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex min-h-11 items-center justify-center gap-1.5 px-2 py-2 text-xs font-medium text-muted-foreground transition-colors enabled:hover:bg-muted enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-10"
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </button>
  );
}
