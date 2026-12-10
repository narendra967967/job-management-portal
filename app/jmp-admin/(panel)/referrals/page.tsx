import { redirect } from "next/navigation";

// Referrals opens on its first page (each part is its own page under the menu).
export default function AdminReferralsPage() {
  redirect("/jmp-admin/referrals/partners");
}
