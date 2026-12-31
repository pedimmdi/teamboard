"use client";

import { useRouter } from "next/navigation";
import { useLocale, usePreferences } from "@/lib/preferences";
import styles from "./preferences-controls.module.css";

export function PreferencesControls({ alternateHref, compact = false, expanded = false }: {
  alternateHref?: string;
  compact?: boolean;
  expanded?: boolean;
}) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const { theme, setLocale, setTheme } = usePreferences();
  const nextLocale = locale === "fa" ? "en" : "fa";
  const languageLabel = t("فارسی – Switch to Persian", expanded ? "English – تغییر زبان به انگلیسی" : "EN – تغییر زبان به انگلیسی");
  const themeLabel = t("Dark mode", "حالت تیره");
  const languageName = nextLocale === "fa" ? "فارسی" : "EN";

  function changeLocale() {
    setLocale(nextLocale, true);
    router.refresh();
  }

  return (
    <div className={styles.controls} role="group" aria-label={t("Appearance and language", "ظاهر و زبان")}>
      {alternateHref ? (
        <a className={styles.button} href={alternateHref} hrefLang={nextLocale}
          aria-label={languageLabel} onClick={() => setLocale(nextLocale, true)}>
          <span lang={nextLocale}>{expanded && nextLocale === "en" ? "English" : languageName}</span>
        </a>
      ) : (
        <button type="button" className={styles.button} onClick={changeLocale} aria-label={languageLabel}>
          <span lang={nextLocale}>{expanded && nextLocale === "en" ? "English" : languageName}</span>
        </button>
      )}
      <button type="button" className={styles.button} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label={themeLabel} title={themeLabel} aria-pressed={theme === "dark"}>
        <span className={theme === "dark" ? styles.sun : styles.moon} aria-hidden="true" />
        {!compact && <span aria-hidden="true">{t("Theme", "تم")}</span>}
      </button>
    </div>
  );
}
