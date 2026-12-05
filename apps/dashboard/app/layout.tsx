import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { BOOT_SCRIPT } from "@/lib/boot";

export const metadata: Metadata = {
  title: { default: "ordr.ae", template: "%s | ordr.ae" },
  description: "WhatsApp ordering for restaurants, salons and clinics in the UAE.",
  // Home-screen install on iPhone: the only way Apple delivers Web Push to a site.
  appleWebApp: { capable: true, title: "ordr.ae", statusBarStyle: "default" },
};

export const viewport = { themeColor: "#16a34a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Dashboard pages only: sets the saved language, direction and theme before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
