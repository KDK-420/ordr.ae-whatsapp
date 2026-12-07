import { redirect } from "next/navigation";

/** Reports moved into Financials; old links and bookmarks still land in the right place. */
export default function ReportsPage() {
  redirect("/financials");
}
