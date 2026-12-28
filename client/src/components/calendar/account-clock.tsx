"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "@/lib/preferences";
import styles from "./calendar.module.css";

const minute = () => Math.floor(Date.now() / 60_000) * 60_000;
const serverSnapshot = () => null;

function subscribe(onChange: () => void) {
  const delay = 60_000 - Date.now() % 60_000;
  let interval: ReturnType<typeof setInterval> | undefined;
  const first = setTimeout(() => {
    onChange();
    interval = setInterval(onChange, 60_000);
  }, delay);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearTimeout(first);
    clearInterval(interval);
    document.removeEventListener("visibilitychange", onChange);
  };
}

export default function AccountClock() {
  const now = useSyncExternalStore<number | null>(subscribe, minute, serverSnapshot);
  const { formatDate, t, timeZone } = useLocale();
  if (now === null) return null;
  return <span className={styles.clock} title={timeZone === "UTC" ? "UTC" : t("Iran time", "ساعت ایران")}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" />
    </svg>
    <time dateTime={new Date(now).toISOString()}>{formatDate(now, { timeStyle: "short", hourCycle: "h23" })}</time>
    {timeZone === "UTC" && <span>UTC</span>}
  </span>;
}
