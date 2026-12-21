import { lockInLimitedMode } from "@/lib/limited-gate";

// Locked while the plan has ended, on every visit (lib/limited-gate.ts).
export default async function LockedSection({ children }: { children: React.ReactNode }) {
  await lockInLimitedMode();
  return children;
}
