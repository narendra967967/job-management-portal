import { lockIfDeactivated } from "@/lib/limited-gate";

// Open when a plan has ended, but never to a deactivated account, on every visit (lib/limited-gate.ts).
export default async function OpenSection({ children }: { children: React.ReactNode }) {
  await lockIfDeactivated();
  return children;
}
