"use client";

import { useState } from "react";
import { CheckCheck, Clock3, RotateCcw, Trash2 } from "lucide-react";
import { REMINDER_OUTCOME_LABELS, type Reminder } from "@/lib/types";
import {
  deleteReminder,
  setReminderOutcome,
  snoozeReminder,
} from "@/lib/mock-store";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}
/** n days from now at 9:00 AM local, as an ISO datetime. */
function addDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}
/** A "YYYY-MM-DD" from a date input → that day at 9:00 AM local, ISO. */
function dayToIso(day: string): string {
  const d = new Date(`${day}T09:00`);
  return d.toISOString();
}

// Outcomes the user can record when resolving a reminder (FR-5.3).
const RESOLVE_OUTCOMES = [
  "response-received",
  "reminder-sent",
  "not-responded",
  "closed",
] as const;

const iconBtn =
  "inline-flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9";

/** Per-reminder actions: Resolve (record outcome) · Snooze/Reschedule · Delete. */
export function ReminderActions({ reminder }: { reminder: Reminder }) {
  const done = reminder.outcome !== "pending";
  const [custom, setCustom] = useState("");
  const { confirm, dialog } = useConfirm();

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {dialog}
      {done ? (
        <button
          type="button"
          aria-label="Reopen reminder"
          title="Reopen"
          onClick={() => setReminderOutcome(reminder.id, "pending")}
          className={iconBtn}
        >
          <RotateCcw className="size-4" aria-hidden />
        </button>
      ) : (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Resolve reminder"
              title="Resolve and record the outcome"
              className={`${iconBtn} hover:text-status-applied-foreground`}
            >
              <CheckCheck className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Record outcome</DropdownMenuLabel>
              </DropdownMenuGroup>
              {RESOLVE_OUTCOMES.map((o) => (
                <DropdownMenuItem
                  key={o}
                  onClick={() => setReminderOutcome(reminder.id, o)}
                >
                  {REMINDER_OUTCOME_LABELS[o]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Snooze or reschedule"
              title="Snooze / reschedule"
              className={iconBtn}
            >
              <Clock3 className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Snooze / reschedule</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => snoozeReminder(reminder.id, addDays(1))}
              >
                Tomorrow
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => snoozeReminder(reminder.id, addDays(3))}
              >
                In 3 days
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => snoozeReminder(reminder.id, addDays(7))}
              >
                In a week
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <div className="p-1.5">
                <span className="mb-1 block px-1 text-[11px] font-medium text-muted-foreground">
                  Custom date
                </span>
                <Input
                  type="date"
                  value={custom}
                  min={iso(new Date())}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCustom(v);
                    if (v) snoozeReminder(reminder.id, dayToIso(v));
                  }}
                  className="h-9"
                />
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      <button
        type="button"
        aria-label="Delete reminder"
        title="Delete"
        onClick={async () => {
          if (
            await confirm({
              title: "Delete reminder?",
              description:
                "This reminder and its follow-up task will be removed. This can't be undone.",
              confirmLabel: "Delete",
              destructive: true,
            })
          ) {
            deleteReminder(reminder.id);
          }
        }}
        className={`${iconBtn} hover:text-destructive`}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </div>
  );
}
