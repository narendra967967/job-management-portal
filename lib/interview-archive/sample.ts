// Sample data for the Interview archive screens (docs/interview-archive/spec.md,
// step 1). Local only, and removed in step 3 when the screens read the database.

import type { AdminArchive, ArchivableState, ArchivedInterview, ArchiveTicket, InterviewArchive } from "./model";

/** The screens show only while developing, so sample rows never reach preprod or prod. */
export const ARCHIVE_PREVIEW = process.env.NODE_ENV !== "production";

/** /mock-interviews/report/<this> shows the page an archived report's link opens. */
export const SAMPLE_ARCHIVED_REPORT = "sample-archived";

type Seed = [role: string, category: string, difficulty: ArchivedInterview["difficulty"], durationMin: number, date: string, overall: number | null];
const interviews = (key: string, seeds: Seed[]): ArchivedInterview[] =>
  seeds.map(([role, category, difficulty, durationMin, date, overall], i) => ({ id: `${key}-${i}`, role, category, difficulty, durationMin, date: `${date}T10:30:00.000Z`, overall }));

const PRODUCT = interviews("pm", [
  ["Product manager", "Behavioral", "Medium", 30, "2026-09-18", 78],
  ["Product manager", "Technical", "Hard", 45, "2026-09-12", 64],
  ["Senior product manager", "HR", "Easy", 15, "2026-09-05", 86],
  ["Associate product manager with a focus on payments and growth", "Behavioral", "Medium", 30, "2026-08-29", 49],
  ["Product manager", "Behavioral", "Easy", 15, "2026-08-21", null],
]);
const ANALYST = interviews("da", [
  ["Data analyst", "Technical", "Medium", 30, "2026-06-14", 71],
  ["Business analyst", "HR", "Easy", 15, "2026-06-02", 58],
]);

export const SAMPLE_ARCHIVES: InterviewArchive[] = [
  { id: "a1", name: "Product manager search", archivedAt: "2026-10-02T09:15:00.000Z", interviews: PRODUCT },
  { id: "a2", name: "", archivedAt: "2026-06-20T14:40:00.000Z", interviews: ANALYST },
];

export const SAMPLE_READY: ArchivableState = {
  ready: interviews("now", [
    ["Frontend developer", "Technical", "Medium", 30, "2026-12-16", 74],
    ["Frontend developer", "Technical", "Hard", 45, "2026-12-11", 61],
    ["React developer", "Behavioral", "Easy", 15, "2026-12-04", 88],
  ]),
  booked: 2,
  running: 0,
  waiting: 1,
};

const USERS = [
  { id: "u1", name: "Priya Sharma", email: "priya@example.com", mobile: "+91 9876543210" },
  { id: "u2", name: "Arjun Mehta", email: "arjun@example.com", mobile: "+91 9812345678" },
  { id: "u3", name: "Neha Iyer", email: "neha@example.com", mobile: "" },
  { id: "u4", name: "Rohan Das", email: "rohan@example.com", mobile: "+91 9812345678" },
];

export const SAMPLE_ADMIN_ARCHIVES: AdminArchive[] = [
  { id: "b1", user: USERS[0], name: "Product manager search", archivedAt: "2026-12-18T09:15:00.000Z", interviews: PRODUCT, restored: null },
  { id: "b2", user: USERS[1], name: "", archivedAt: "2026-12-15T14:40:00.000Z", interviews: ANALYST, restored: null },
  { id: "b3", user: USERS[0], name: "First practice", archivedAt: "2026-11-28T07:05:00.000Z", interviews: ANALYST.slice(0, 1), restored: { at: "2026-12-01T11:20:00.000Z", by: "user" } },
  {
    id: "b4",
    user: USERS[2],
    name: "Old role",
    archivedAt: "2026-11-20T16:30:00.000Z",
    interviews: PRODUCT.slice(0, 3),
    restored: { at: "2026-11-24T10:10:00.000Z", by: "admin", admin: "Jobtiva Admin", ticket: 38, note: "Archived by mistake before an interview on November 26." },
  },
  { id: "b5", user: USERS[3], name: "", archivedAt: "2026-11-09T12:00:00.000Z", interviews: ANALYST, restored: { at: "2026-11-10T08:45:00.000Z", by: "admin", admin: "Jobtiva Admin", ticket: 35, note: "" } },
];

export const SAMPLE_TICKETS: ArchiveTicket[] = [
  { number: 42, userId: "u1", subject: "Please bring back my old interviews", status: "open" },
  { number: 40, userId: "u1", subject: "Question about my plan", status: "resolved" },
  { number: 38, userId: "u3", subject: "I archived my interviews by mistake", status: "resolved" },
  { number: 35, userId: "u4", subject: "Interviews missing", status: "resolved" },
];
