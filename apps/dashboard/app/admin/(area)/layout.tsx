import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-area/shell";
import { I18nProvider } from "@/lib/i18n";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | ordr.ae Admin" }, robots: { index: false, follow: false } };

/** The admin area, for ordr.ae's own operators. The older admin screens read the dashboard's language helper, so it is provided here too. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <AdminShell>{children}</AdminShell>
    </I18nProvider>
  );
}
