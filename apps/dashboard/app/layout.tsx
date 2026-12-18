import type { Metadata } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { BOOT_SCRIPT } from "@/lib/boot";

export const metadata: Metadata = {
  title: { default: "ordr.ae", template: "%s | ordr.ae" },
  description: "WhatsApp ordering for restaurants, salons and clinics in the UAE.",
  // Home-screen install on iPhone: the only way Apple delivers Web Push to a site.
  appleWebApp: { capable: true, title: "ordr.ae", statusBarStyle: "default" },
};

/** The brand faces of ordr.ae: DM Sans for text, Manrope for headings. Arabic falls back to the system face. */
const text = DM_Sans({ subsets: ["latin"], variable: "--font-dmsans", display: "swap" });
const heading = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });

export const viewport = { themeColor: "#0a804a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${heading.variable}`} suppressHydrationWarning>
      <head>
        {/* Dashboard pages only: sets the saved language, direction and theme before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
