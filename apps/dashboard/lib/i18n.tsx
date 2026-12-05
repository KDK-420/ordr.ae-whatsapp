"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AR } from "@/lib/ar";
import { setFormatLocale } from "@/lib/format";

/**
 * Language and theme of the merchant dashboard. Text is written in English in the components and
 * looked up by that same English text: `t("Orders")` gives "الطلبات" in Arabic, and the English
 * itself when no translation exists yet, so a missing entry never breaks a page. `{name}` marks a
 * value to fill in: `t("{n} waiting for a person", { n: 3 })`.
 */
export type Lang = "en" | "ar";
export type Theme = "light" | "dark";

import { LANG_KEY, THEME_KEY } from "@/lib/boot";

interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  t: (en: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<Ctx>({ lang: "en", setLang: () => undefined, theme: "light", setTheme: () => undefined, t: (en) => en });

export const useI18n = () => useContext(I18nContext);
export const useT = () => useContext(I18nContext).t;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    if (read(LANG_KEY) === "ar") setLangState("ar");
    const saved = read(THEME_KEY);
    setThemeState(saved === "dark" || (!saved && window.matchMedia?.("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
  }, []);

  // The dashboard owns the page's language, direction and theme only while it is open.
  useEffect(() => {
    const el = document.documentElement;
    const before = { lang: el.lang, dir: el.dir };
    setFormatLocale(lang);
    el.lang = lang;
    el.dir = lang === "ar" ? "rtl" : "ltr";
    return () => {
      el.lang = before.lang || "en";
      el.dir = before.dir || "ltr";
    };
  }, [lang]);
  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle("dark", theme === "dark");
    return () => el.classList.remove("dark");
  }, [theme]);

  const setLang = useCallback((l: Lang) => {
    write(LANG_KEY, l);
    setLangState(l);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    write(THEME_KEY, t);
    setThemeState(t);
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      lang,
      setLang,
      theme,
      setTheme,
      t: (en, vars) => {
        let out = lang === "ar" ? AR[en] ?? en : en;
        if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
        return out;
      },
    }),
    [lang, setLang, theme, setTheme],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
