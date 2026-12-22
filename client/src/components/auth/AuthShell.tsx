"use client";

import { useLocale } from "@/lib/preferences";
import type { ReactNode } from "react";
import Link from "next/link";
import { PreferencesControls } from "@/components/preferences-controls";
import BrandWordmark from "@/components/ui/BrandWordmark";
import styles from "./AuthShell.module.css";

function BoardPreview() {
  const { t, formatNumber } = useLocale();
  const columns = [
    [t("To do", "در انتظار انجام"), t("Map the launch", "برنامه‌ریزی انتشار")],
    [t("In progress", "در حال انجام"), t("Review the agenda", "مرور دستور جلسه")],
    [t("Done", "انجام‌شده"), t("Share the brief", "ارسال شرح پروژه")],
  ];
  return (
    <div className={styles.board} aria-hidden="true">
      <div className={styles.boardHeader}>
        <strong dir="ltr">{"teamboard"}</strong>
        <span>{formatNumber(12)}</span>
      </div>
      <div className={styles.columns}>
        {columns.map(([name, task]) => (
          <div className={styles.column} key={name}>
            <strong>{name}</strong>
            <div className={styles.task}>{task}</div>
            <div className={styles.placeholder} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" width="18" height="18" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="m3 9 7-6 7 6v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9Z" />
      <path d="M8 17v-5h4v5" />
    </svg>
  );
}

export function AuthHeader() {
  const { locale, t } = useLocale();
  const home = locale === "fa" ? "/fa" : "/";
  return (
    <header className={styles.navigation}>
      <Link href={home} className={styles.logo}><BrandWordmark locale={locale} /></Link>
      <Link className={styles.homeLink} href={home} aria-label={t("Home", "خانه")}>
        <HomeIcon />
        <span>{t("Home", "خانه")}</span>
      </Link>
      <PreferencesControls compact />
    </header>
  );
}

type AuthShellProps = {
  children: ReactNode;
  variant?: "login" | "register" | "reset" | "recovery" | "compact" | "review"
    | "verify" | "resend" | "reset-code" | "deletion";
};

export default function AuthShell({ children, variant = "login" }: AuthShellProps) {
  const { locale, t } = useLocale();
  const centered = variant === "compact";
  return (
    <main className={styles.layout} data-variant={variant}>
      {!centered && (
        <aside className={styles.brandPanel}>
          <Link href={locale === "fa" ? "/fa" : "/"} className={styles.logo}>
            <BrandWordmark locale={locale} />
          </Link>
          <div className={styles.brandContent}>
            <p className={styles.tagline}>
              {t("Plan work", "کارها را برنامه‌ریزی کنید")}<br />
              {t("Ship together", "با هم پیش ببرید")}
            </p>
            <p className={styles.intro}>
              {t("One shared space for your team's", "پروژه‌ها، وظایف و پیشرفت تیمتان را")}<br />
              {t("projects, tasks, and progress", "در یک فضای مشترک دنبال کنید")}
            </p>
            <BoardPreview />
          </div>
        </aside>
      )}
      <section className={styles.formPanel}>
        <AuthHeader />
        <div className={styles.card}>{children}</div>
      </section>
    </main>
  );
}
