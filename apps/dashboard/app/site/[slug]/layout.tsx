import { Poppins } from "next/font/google";
import type { ReactNode } from "react";

/** The customer pages use a geometric sans with heavy uppercase headings; the variable is read by `.store-modern` in globals.css. */
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-poppins", display: "swap" });

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <div className={poppins.variable}>{children}</div>;
}
