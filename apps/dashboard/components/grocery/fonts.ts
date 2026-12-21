import { Bricolage_Grotesque, IBM_Plex_Sans_Arabic } from "next/font/google";

/** The grocery shop's own faces: a lively grotesque for headings and prices, and a proper Arabic face for the Arabic shop. */
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-grocery-display", display: "swap" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-grocery-arabic", display: "swap" });

export const groceryFonts = `${display.variable} ${arabic.variable}`;
