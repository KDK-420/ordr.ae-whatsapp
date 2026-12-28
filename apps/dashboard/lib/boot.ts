/** Storage keys and the pre-paint script for the dashboard's language and theme (plain module: the root layout is a server component). */
export const LANG_KEY = "ordr-lang";
export const THEME_KEY = "ordr-theme";

/** Runs before the first paint (see the root layout), on dashboard pages only so the page never flashes light or left-to-right. */
/** Placed at the top of a page that has one light look: takes the dark theme off before the page paints. */
export const LIGHT_ONLY_SCRIPT = `document.documentElement.classList.remove("dark")`;

export const BOOT_SCRIPT = `try{if(/^\\/(home|roster|orders|shop-orders|calendar|classes|team|properties|inbox|sales|catalog|flyers|reports|financials|settings|demo|admin)(\\/|$)/.test(location.pathname)){var d=document.documentElement,l=localStorage.getItem("${LANG_KEY}"),t=localStorage.getItem("${THEME_KEY}");if(!t&&window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches)t="dark";if(l==="ar"){d.lang="ar";d.dir="rtl"}if(t==="dark")d.classList.add("dark")}else if(location.pathname==="/login"){var t2=localStorage.getItem("${THEME_KEY}");if(t2==="dark"||(!t2&&window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}}catch(e){}`;

