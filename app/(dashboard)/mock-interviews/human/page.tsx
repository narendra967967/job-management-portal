import { redirect } from "next/navigation";

// The old address of Expert interviews, for saved links.
export default function OldExpertInterviewsPage() {
  redirect("/mock-interviews/expert");
}
