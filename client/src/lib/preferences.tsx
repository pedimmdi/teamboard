"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { direction, LOCALE_COOKIE, publicLocale, regionalLocale, THEME_COOKIE, type Locale, type Theme } from "./locale";
import { useAuth } from "./auth";
import { formatAccountDate, type AccountTimeZone, type CalendarSystem } from "./account-dates";

export type { Locale, Theme } from "./locale";

const PreferencesContext = createContext({
  locale: "fa" as Locale,
  theme: "light" as Theme,
  setLocale: (_locale: Locale, _remember = false) => { void _locale; void _remember; },
  setTheme: (_theme: Theme) => { void _theme; },
});

function writePreference(name: string, value: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function persistLocale(locale: Locale) {
  writePreference(LOCALE_COOKIE, locale);
}

export function PreferencesProvider({
  initialLocale, preferredLocale, initialTheme, children,
}: {
  initialLocale: Locale;
  preferredLocale: Locale;
  initialTheme: Theme;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [selectedLocale, setSelectedLocale] = useState(preferredLocale);
  const [theme, setSelectedTheme] = useState(initialTheme);
  const locale = pathname ? publicLocale(pathname) ?? selectedLocale : initialLocale;

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = direction(locale);
    document.documentElement.dataset.theme = theme;
  }, [initialLocale, initialTheme, locale, theme]);

  // Only restore an explicit choice on a fresh visit to the bare homepage.
  // Public URLs, server-rendered metadata and direct links stay language-specific.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (pathname !== "/" || search || hash) return;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type !== "navigate") return;
    try {
      if (localStorage.getItem(LOCALE_COOKIE) === "fa") window.location.replace("/fa");
    } catch {
      // Storage can be disabled by the browser.
    }
  }, []);

  const setLocale = useCallback((next: Locale, remember = false) => {
    persistLocale(next);
    setSelectedLocale(next);
    if (remember) {
      try {
        localStorage.setItem(LOCALE_COOKIE, next);
      } catch {
        // The cookie still carries the preference into the app.
      }
    }
  }, []);
  const setTheme = useCallback((next: Theme) => {
    writePreference(THEME_COOKIE, next);
    setSelectedTheme(next);
  }, []);
  const value = useMemo(() => ({ locale, theme, setLocale, setTheme }), [locale, theme, setLocale, setTheme]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function useLocale() {
  const { locale } = useContext(PreferencesContext);
  const { user } = useAuth();
  const calendar: CalendarSystem = user?.calendar_system ?? "gregory";
  const timeZone: AccountTimeZone = user?.time_zone ?? "UTC";
  return useMemo(() => {
    const region = regionalLocale(locale);
    return {
      locale,
      calendar,
      timeZone,
      t: (english: string, persian: string) => (locale === "fa" ? persian : english).replace(/\.{3}$/, "…").replace(/\.$/, ""),
      formatDate: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
        formatAccountDate(value, locale, calendar, timeZone, options),
      formatNumber: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(region, options).format(value),
    };
  }, [locale, calendar, timeZone]);
}

export function usePreferences() {
  return useContext(PreferencesContext);
}
