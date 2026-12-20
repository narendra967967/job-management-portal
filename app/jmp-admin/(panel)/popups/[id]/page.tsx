import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { PopupEditor } from "@/components/admin/popups/popup-editor";
import { POPUPS_PREVIEW } from "@/lib/popups/preview";

// One popup, or /new (docs/popups/plan.md).
export const dynamic = "force-dynamic";

export default async function AdminPopupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  if (!POPUPS_PREVIEW) notFound();
  const { id } = await params;
  return <PopupEditor id={id === "new" ? null : id} />;
}
