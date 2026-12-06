"use client";

// Kanban board for the Leads page (laptop). Columns are lead statuses you pick;
// dragging a card to another column changes its status (drag to Closed asks for
// an outcome). Uses @dnd-kit. Mobile keeps the list view for now.

import { Fragment, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  MapPin,
  Gauge,
  Users,
  Clock,
  Archive,
  CheckCircle2,
  ArrowDownUp,
} from "lucide-react";
import {
  LEAD_STATUS_LABELS,
  LEAD_STATUSES,
  fitScoreKey,
  isJobOpen,
  isLeadStale,
  isReadyForAction,
  type FitScore,
  type JobLead,
  type LeadStatus,
} from "@/lib/types";
import {
  useLeads,
  useResumes,
  useDefaultResumeId,
  useStaleCutoff,
  useStaleWarning,
  useFitScore,
  useAllFitScores,
  discardLead,
  setLeadStatus,
} from "@/lib/mock-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSearchQuery } from "@/lib/search-store";
import { fitBand } from "@/lib/fit";
import { StatusBadge } from "@/components/leads/status-badge";
import { PracticeChip } from "@/components/leads/lead-practice";
import { LeadDetailDialog } from "@/components/leads/lead-detail-dialog";
import {
  LeadFilters,
  applyLeadFilters,
  EMPTY_LEAD_FILTERS,
  type LeadFilterValue,
} from "@/components/leads/lead-filters";
import { usePersistentState, PERSIST_KEYS } from "@/lib/use-persistent-state";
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
import { useConfirm } from "@/components/ui/confirm-dialog";
import { CloseOutcomeDialog } from "@/components/leads/close-outcome-dialog";
import { BulkBar, SelectBox, SelectToggle } from "@/components/leads/bulk-bar";
import { cn } from "@/lib/utils";

const COL_ACCENT: Record<LeadStatus, string> = {
  new: "bg-status-new-foreground",
  shortlisted: "bg-status-shortlisted-foreground",
  applied: "bg-status-applied-foreground",
  interview: "bg-status-interview-foreground",
  "offer-received": "bg-status-offer-received-foreground",
  discarded: "bg-status-discarded-foreground",
  closed: "bg-status-closed-foreground",
};

// Colour-coded, prominent count pill per column.
const COL_COUNT: Record<LeadStatus, string> = {
  new: "bg-status-new text-status-new-foreground",
  shortlisted: "bg-status-shortlisted text-status-shortlisted-foreground",
  applied: "bg-status-applied text-status-applied-foreground",
  interview: "bg-status-interview text-status-interview-foreground",
  "offer-received": "bg-status-offer-received text-status-offer-received-foreground",
  discarded: "bg-status-discarded text-status-discarded-foreground",
  closed: "bg-status-closed text-status-closed-foreground",
};

const DEFAULT_COLUMNS: LeadStatus[] = ["new", "shortlisted", "applied", "interview", "offer-received"];

// Per-column card sorting.
type SortKey =
  | "added-desc"
  | "added-asc"
  | "score-desc"
  | "score-asc"
  | "ready-first"
  | "due-first"
  | "company-asc"
  | "title-asc";

const DEFAULT_SORT: SortKey = "added-desc";

// Grouped by purpose so the menu is easy to scan.
const SORT_GROUPS: {
  label: string;
  options: { value: SortKey; label: string }[];
}[] = [
  {
    label: "Date added",
    options: [
      { value: "added-desc", label: "Newest first" },
      { value: "added-asc", label: "Oldest first" },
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

// Flat lookup for the active-sort label (used in the trigger's title/aria).
const SORT_LABELS: Record<SortKey, string> = Object.fromEntries(
  SORT_GROUPS.flatMap((g) =>
    g.options.map((o) => [o.value, `${g.label}: ${o.label}`]),
  ),
) as Record<SortKey, string>;

/**
 * Sort a column's cards. Unscored ("NC") cards sink to the bottom on a score
 * sort; the actionability sorts (ready/due) bring matching cards to the
 * top, then fall back to a sensible secondary order.
 */
function sortLeads(
  leads: JobLead[],
  sort: SortKey,
  scores: Record<string, FitScore>,
  resumeId: string,
): JobLead[] {
  const arr = [...leads];
  const scoreOf = (l: JobLead) => scores[fitScoreKey(l.id, l.resumeId || resumeId)]?.score;
  switch (sort) {
    case "added-asc":
      arr.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
      break;
    case "company-asc":
      arr.sort(
        (a, b) =>
          a.company.localeCompare(b.company) || a.title.localeCompare(b.title),
      );
      break;
    case "title-asc":
      arr.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "score-desc":
    case "score-asc": {
      const dir = sort === "score-desc" ? -1 : 1;
      arr.sort((a, b) => {
        const sa = scoreOf(a);
        const sb = scoreOf(b);
        if (sa === undefined && sb === undefined)
          return b.capturedAt.localeCompare(a.capturedAt);
        if (sa === undefined) return 1; // NC last
        if (sb === undefined) return -1;
        return (sa - sb) * dir;
      });
      break;
    }
    case "ready-first":
      // Ready-to-action leads first, then newest.
      arr.sort(
        (a, b) =>
          Number(isReadyForAction(b)) - Number(isReadyForAction(a)) ||
          b.capturedAt.localeCompare(a.capturedAt),
      );
      break;
    case "due-first":
      // Leads with a due follow-up first, then newest.
      arr.sort(
        (a, b) =>
          Number(b.hasDueReminder) - Number(a.hasDueReminder) ||
          b.capturedAt.localeCompare(a.capturedAt),
      );
      break;
    case "added-desc":
    default:
      arr.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }
  return arr;
}

export function LeadsKanban() {
  const allLeads = useLeads();
  const resumes = useResumes();
  const [defaultResumeId] = useDefaultResumeId();
  const search = useSearchQuery();
  const { confirm, dialog: confirmDialog } = useConfirm();

  // Columns persist across reload AND logout/login (localStorage); filters
  // persist across reload but reset on logout (sessionStorage).
  const [columns, setColumns] = usePersistentState<LeadStatus[]>(
    PERSIST_KEYS.kanbanColumns,
    DEFAULT_COLUMNS,
  );
  const [filters, setFilters] = usePersistentState<LeadFilterValue>(
    PERSIST_KEYS.leadsFilters,
    EMPTY_LEAD_FILTERS,
    "session",
  );
  // Per-column sort (persists across reload/login).
  const [sorts, setSorts] = usePersistentState<Partial<Record<LeadStatus, SortKey>>>(
    PERSIST_KEYS.kanbanSort,
    {},
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detailLead, setDetailLead] = useState<JobLead | null>(null);
  // Lead awaiting a close outcome (dragged onto the Closed column).
  const [closingLead, setClosingLead] = useState<JobLead | null>(null);
  // Select mode: tick cards (or a whole column), then move them together.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setSelectMode = (on: boolean) => {
    setSelecting(on);
    if (!on) setSelected(new Set());
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const staleCutoff = useStaleCutoff();

  const filtered = useMemo(() => {
    // Stale leads appear only in Archive.
    let out = applyLeadFilters(
      allLeads.filter((l) => !isLeadStale(l, staleCutoff)),
      filters,
    );
    const q = search.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.company.toLowerCase().includes(q) ||
          l.location.toLowerCase().includes(q) ||
          l.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    return out;
  }, [allLeads, filters, search, staleCutoff]);

  const byStatus = useMemo(() => {
    const map: Record<LeadStatus, JobLead[]> = {
      new: [],
      shortlisted: [],
      applied: [],
      interview: [],
      "offer-received": [],
      discarded: [],
      closed: [],
    };
    for (const l of filtered) map[l.status].push(l);
    // Ordering is applied per-column (by each column's chosen sort).
    return map;
  }, [filtered]);

  const activeLead = activeId
    ? (allLeads.find((l) => l.id === activeId) ?? null)
    : null;

  function toggleColumn(s: LeadStatus) {
    setColumns((prev) =>
      prev.includes(s) ? prev.filter((c) => c !== s) : [...prev, s],
    );
  }

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  async function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const lead = allLeads.find((l) => l.id === String(active.id));
    const target = String(over.id) as LeadStatus;
    if (!lead || lead.status === target) return;
    if (target === "closed") {
      setClosingLead(lead); // ask for an outcome before closing
      return;
    }
    if (target === "discarded") {
      const ok = await confirm({
        title: "Discard this lead?",
        description: `"${lead.title}" moves to Archive and any pending follow-ups are canceled. You can reopen it later.`,
        confirmLabel: "Discard",
        destructive: true,
      });
      if (!ok) return;
    }
    setLeadStatus(lead.id, target);
  }

  // One tap, except when discarding would cancel follow-ups, which Undo can't restore.
  async function discardFromCard(lead: JobLead) {
    if (lead.hasDueReminder && !(await confirm(discardWithFollowUpsConfirm(lead.title)))) return;
    await discardLead(lead.id, lead.status);
  }

  // Columns shown, in canonical pipeline order.
  const shown = LEAD_STATUSES.filter((s) => columns.includes(s));
  // What "Select all" ticks: every lead on the board as filtered.
  const selectable = filtered.filter((l) => shown.includes(l.status));
  const selectedLeads = selectable.filter((l) => selected.has(l.id));
  const toggleColumnSelect = (s: LeadStatus) => {
    const ids = byStatus[s].map((l) => l.id);
    const all = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {confirmDialog}
      {/* Column picker */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Filters (everything but status, which is the columns) and Bulk move, on the right. */}
        <div className="order-last ml-auto flex items-center gap-2">
          <LeadFilters leads={allLeads} value={filters} onChange={setFilters} />
          <SelectToggle on={selecting} onChange={setSelectMode} />
        </div>
        <span className="text-xs font-medium text-muted-foreground">Columns:</span>
        {LEAD_STATUSES.map((s) => {
          const on = columns.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => toggleColumn(s)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                on
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              <span className={cn("size-2 rounded-full", COL_ACCENT[s])} aria-hidden />
              {LEAD_STATUS_LABELS[s]}
            </button>
          );
        })}
      </div>

      {selecting && (
        <BulkBar
          selected={selectedLeads}
          selectable={selectable}
          onSelectAll={() => setSelected(new Set(selectable.map((l) => l.id)))}
          onClear={() => setSelected(new Set())}
          onDone={() => setSelected(new Set())}
        />
      )}

      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <div className="flex h-[calc(100dvh-15rem)] min-h-[24rem] gap-3 overflow-x-auto pb-2">
          {shown.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
              Pick at least one column above.
            </div>
          ) : (
            shown.map((s) => (
              <Column
                key={s}
                status={s}
                leads={byStatus[s]}
                resumeId={defaultResumeId}
                sort={sorts[s] ?? DEFAULT_SORT}
                onSortChange={(k) => setSorts((prev) => ({ ...prev, [s]: k }))}
                onOpen={setDetailLead}
                onDiscard={discardFromCard}
                selecting={selecting}
                selected={selected}
                onToggle={toggleSelect}
                onToggleColumn={() => toggleColumnSelect(s)}
              />
            ))
          )}
        </div>

        {/* No drop animation: the card lands where it's dropped (the move shows
            at once, see setLeadStatus), instead of flying back to its old column. */}
        <DragOverlay dropAnimation={null}>
          {activeLead ? (
            <KanbanCard
              lead={activeLead}
              resumeId={defaultResumeId}
              overlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <LeadDetailDialog
        lead={detailLead}
        resumes={resumes}
        resumeId={detailLead ? detailLead.resumeId || defaultResumeId : undefined}
        open={detailLead !== null}
        onOpenChange={(o) => !o && setDetailLead(null)}
      />

      {/* Close-outcome prompt when a card is dropped on the Closed column */}
      <CloseOutcomeDialog
        open={closingLead !== null}
        title="Close this job"
        description={closingLead ? `${closingLead.company} · ${closingLead.title}` : ""}
        onCancel={() => setClosingLead(null)}
        onPick={(o) => {
          if (closingLead) setLeadStatus(closingLead.id, "closed", o);
          setClosingLead(null);
        }}
      />
    </div>
  );
}

function Column({
  status,
  leads,
  resumeId,
  sort,
  onSortChange,
  onOpen,
  onDiscard,
  selecting,
  selected,
  onToggle,
  onToggleColumn,
}: {
  status: LeadStatus;
  leads: JobLead[];
  resumeId: string;
  sort: SortKey;
  onSortChange: (sort: SortKey) => void;
  onOpen: (lead: JobLead) => void;
  onDiscard: (lead: JobLead) => void;
  selecting: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleColumn: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const scores = useAllFitScores();
  const sortedLeads = useMemo(
    () => sortLeads(leads, sort, scores, resumeId),
    [leads, sort, scores, resumeId],
  );
  const sortLabel = SORT_LABELS[sort] ?? "Sort";
  const sorted = sort !== DEFAULT_SORT;

  return (
    <div className="flex h-full w-72 shrink-0 flex-col rounded-xl border bg-muted/30">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {selecting && leads.length > 0 && (
            <button
              type="button"
              role="checkbox"
              aria-checked={leads.every((l) => selected.has(l.id))}
              aria-label={`Select every lead in ${LEAD_STATUS_LABELS[status]}`}
              title={`Select all ${leads.length} in ${LEAD_STATUS_LABELS[status]}`}
              onClick={onToggleColumn}
              className="-m-1.5 inline-flex size-8 items-center justify-center rounded-md hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <SelectBox checked={leads.every((l) => selected.has(l.id))} />
            </button>
          )}
          <span className={cn("size-2.5 rounded-full", COL_ACCENT[status])} aria-hidden />
          <span className="truncate text-sm font-semibold">
            {LEAD_STATUS_LABELS[status]}
          </span>
          <span
            className={cn(
              "inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
              COL_COUNT[status],
            )}
          >
            {leads.length}
          </span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Sort ${LEAD_STATUS_LABELS[status]} · ${sortLabel}`}
            title={`Sort: ${sortLabel}`}
            className={cn(
              "relative flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              sorted && "text-primary",
            )}
          >
            <ArrowDownUp className="size-4" aria-hidden />
            {sorted && (
              <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(v) => onSortChange(v as SortKey)}
            >
              {SORT_GROUPS.map((g, i) => (
                <Fragment key={g.label}>
                  {i > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="text-[11px] font-semibold tracking-wide text-muted-foreground/70 uppercase">
                    {g.label}
                  </DropdownMenuLabel>
                  {g.options.map((o) => (
                    <DropdownMenuRadioItem key={o.value} value={o.value}>
                      {o.label}
                    </DropdownMenuRadioItem>
                  ))}
                </Fragment>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex-1 space-y-2 overflow-y-auto p-2 transition-colors",
          isOver && "bg-primary/5 ring-2 ring-inset ring-primary/30",
        )}
      >
        {sortedLeads.map((lead) => (
          <DraggableCard
            key={lead.id}
            lead={lead}
            resumeId={resumeId}
            onOpen={selecting ? () => onToggle(lead.id) : onOpen}
            onDiscard={onDiscard}
            selecting={selecting}
            selected={selected.has(lead.id)}
          />
        ))}
        {leads.length === 0 && (
          <p className="rounded-lg border border-dashed p-4 text-center text-[11px] text-muted-foreground">
            Drop a lead here
          </p>
        )}
      </div>
    </div>
  );
}

function DraggableCard({
  lead,
  resumeId,
  onOpen,
  onDiscard,
  selecting = false,
  selected = false,
}: {
  lead: JobLead;
  resumeId: string;
  onOpen: (lead: JobLead) => void;
  onDiscard: (lead: JobLead) => void;
  selecting?: boolean;
  selected?: boolean;
}) {
  // No dragging while ticking cards: a tap only ticks.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
    disabled: selecting,
  });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(lead)}
      aria-pressed={selecting ? selected : undefined}
      className={cn(selecting ? "cursor-pointer" : "cursor-grab active:cursor-grabbing", isDragging && "opacity-40")}
    >
      <KanbanCard
        lead={lead}
        resumeId={lead.resumeId || resumeId}
        onDiscard={selecting ? undefined : onDiscard}
        selecting={selecting}
        selected={selected}
      />
    </div>
  );
}

function KanbanCard({
  lead,
  resumeId,
  overlay,
  onDiscard,
  selecting = false,
  selected = false,
}: {
  lead: JobLead;
  resumeId: string;
  overlay?: boolean;
  onDiscard?: (lead: JobLead) => void;
  selecting?: boolean;
  selected?: boolean;
}) {
  const cached = useFitScore(lead.id, resumeId);
  const band = cached ? fitBand(cached.score) : null;
  const open = isJobOpen(lead.status);
  const ready = isReadyForAction(lead);
  const staleSoon = useStaleWarning(lead);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-3",
        staleSoon ? cn("shadow-xs", STALE_CARD[staleSoon.level]) : lead.topChoice ? TOP_CHOICE_CARD : "shadow-xs",
        overlay ? "w-72 rotate-2 shadow-lg" : !lead.topChoice && !staleSoon && "hover:border-primary/40",
        selected && "border-primary/60 ring-2 ring-primary/30",
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {selecting && <SelectBox checked={selected} />}
          <StatusBadge status={lead.status} />
        </div>
        <div className="flex items-center gap-0.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
              cached && band ? band.chip : "bg-muted text-muted-foreground",
            )}
          >
            <Gauge className="size-2.5" aria-hidden />
            {cached ? cached.score : "NC"}
          </span>
          {!overlay && !selecting && <LeadCardMenu lead={lead} resumeId={resumeId} className="-my-2 -mr-2" />}
        </div>
      </div>
      {lead.topChoice && <TopChoiceStar className="mb-1" />}
      <p className="line-clamp-2 text-sm font-medium leading-snug">{lead.title}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="size-3 shrink-0" aria-hidden />
        <span className="truncate">
          {lead.company} · {lead.location}
        </span>
      </p>
      {!overlay && <AutoActionNote lead={lead} className="mt-2" />}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <SourceChip lead={lead} className="px-1.5 text-[10px]" />
        {ready && (
          <Badge className="bg-status-applied text-status-applied-foreground">
            <CheckCircle2 className="size-2.5" aria-hidden />
            Ready
          </Badge>
        )}
        {lead.hasDueReminder && (
          <Badge className="bg-status-shortlisted text-status-shortlisted-foreground">
            <Clock className="size-2.5" aria-hidden />
            Due
          </Badge>
        )}
        <PracticeChip leadId={lead.id} className="px-1.5 text-[10px]" />
        {staleSoon && <StaleChip warning={staleSoon} className="px-1.5 text-[10px]" />}
        {lead.contactCount > 0 && (
          <Badge className="bg-muted text-muted-foreground">
            <Users className="size-2.5" aria-hidden />
            {lead.contactCount}
          </Badge>
        )}
        {open && onDiscard && (
          // Stops the tap from opening the card or starting a drag.
          <button
            type="button"
            aria-label={`Discard ${lead.title}`}
            title="Discard"
            onClick={(e) => {
              e.stopPropagation();
              onDiscard(lead);
            }}
            onPointerDown={stop}
            onKeyDown={stop}
            className="-my-1 -mr-1 ml-auto inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-7"
          >
            <Archive className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

function Badge({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}
