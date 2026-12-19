"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { useLocale, usePreferences, type Locale } from "@/lib/preferences";
import { AuthHeader, HomeIcon } from "./auth/AuthShell";
import styles from "./route-feedback.module.css";

export function RouteLoading({ label }: { label?: string }) {
  const { t } = useLocale();
  return (
    <section className={styles.loading}>
      <p role="status">{label ?? t("Loading…", "در حال بارگذاری…")}</p>
      <div className={styles.skeleton} aria-hidden="true"><i /><i /><i /></div>
    </section>
  );
}

export function RouteFeedback({ title, description, onRetry, children, language, pageHeader }: {
  title: string;
  description: string;
  onRetry?: () => void;
  children?: ReactNode;
  language?: Locale;
  pageHeader?: boolean;
}) {
  const { locale } = usePreferences();
  const persian = (language ?? locale) === "fa";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const notFound = /^(?:404|۴۰۴)(?: — |$)/.test(title);
  const retryLabel = persian ? "تلاش دوباره" : "Try again";
  return (
    <>
      {pageHeader && <AuthHeader />}
      <section className={styles.feedback}>
        {notFound ? (
          <span className={styles.code} aria-hidden="true">{persian ? "۴۰۴" : "404"}</span>
        ) : (
          <span className={styles.warning} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 4 2.5 18A2 2 0 0 0 4 21h16a2 2 0 0 0 1.5-3L14 4a2.3 2.3 0 0 0-4 0Z" />
              <path d="M12 9v5m0 3h.01" />
            </svg>
          </span>
        )}
        <h1 tabIndex={-1} ref={heading} aria-label={notFound ? title : undefined}>
          {notFound ? (persian ? "صفحه پیدا نشد" : "Page not found") : title}
        </h1>
        <p>{description.replace(/\.$/, "")}</p>
        <div className={styles.actions}>
          {onRetry && <button type="button" onClick={onRetry}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 5v6h6M4 11a8 8 0 1 1 2 7" />
            </svg>
            {retryLabel}
          </button>}
          <Link href={persian ? "/fa" : "/"}><HomeIcon />{persian ? "رفتن به خانه" : "Go to home"}</Link>
          {children}
        </div>
      </section>
    </>
  );
}

export function BoundaryError({ retry, reset, language, pageHeader }: {
  retry?: () => void;
  reset?: () => void;
  language?: Locale;
  pageHeader?: boolean;
}) {
  const { locale } = usePreferences();
  const persian = (language ?? locale) === "fa";
  return (
    <RouteFeedback
      language={language}
      pageHeader={pageHeader}
      title={persian ? "این صفحه نمایش داده نشد" : "This page couldn’t be displayed"}
      description={persian ? "دوباره تلاش کنید یا به صفحه اصلی برگردید" : "Try again or return to the home page"}
      onRetry={retry ?? reset ?? (() => window.location.reload())}
    />
  );
}
