import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { PopupEditor } from "@/components/admin/popups/popup-editor";
import { getPopup, popupNames } from "@/lib/popups/data";
import { POPUPS_PREVIEW } from "@/lib/popups/preview";
import { previewToken } from "@/lib/popups/serve";

// One popup, or /new (docs/popups/plan.md).
export const dynamic = "force-dynamic";

export default async function AdminPopupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  if (!POPUPS_PREVIEW) notFound();
  const { id } = await params;
  const names = await popupNames();
  if (id === "new") return <PopupEditor names={names} />;
  const popup = z.string().uuid().safeParse(id).success ? await getPopup(id, names) : null;
  return <PopupEditor names={names} popup={popup} preview={popup ? previewToken(popup.id) : ""} />;
}
