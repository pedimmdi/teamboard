"use client";

import { useLocale } from "@/lib/preferences";
import { localizeAccountMessage } from "@/lib/account-message";
import { useEffect, useState } from "react";

import {
  ApiError,
  getSessions,
  revokeOtherSessions,
  revokeSession,
  type PaginatedSessions,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { regionalLocale } from "@/lib/locale";
import { WebsiteIcon } from "@/components/website/website-icons";

import styles from "../dashboard.module.css";
import account from "../account-mobile.module.css";
import mobile from "./sessions.module.css";

function MonitorIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect
        x="2.5"
        y="3"
        width="15"
        height="10"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M7 17H13M10 13V17"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect
        x="5.5"
        y="2.5"
        width="9"
        height="15"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M9 14.5H11"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

type Translator = ReturnType<typeof useLocale>["t"];

function getDeviceInfo(userAgent: string, t: Translator) {
  const ua = userAgent.toLowerCase();

  const isIPhone = ua.includes("iphone");
  const isIPad = ua.includes("ipad");
  const isAndroid = ua.includes("android");

  let browser = t("Browser", "مرورگر");

  if (ua.includes("edg/")) {
    browser = t("Edge", "اج");
  } else if (ua.includes("chrome") && !ua.includes("edg/")) {
    browser = t("Chrome", "کروم");
  } else if (ua.includes("firefox")) {
    browser = t("Firefox", "فایرفاکس");
  } else if (ua.includes("safari") && !ua.includes("chrome")) {
    browser = t("Safari", "سافاری");
  }

  let system = t("Desktop", "رایانه");
  if (isIPhone) system = t("iPhone", "آیفون");
  else if (isIPad) system = t("iPad", "آیپد");
  else if (isAndroid) system = t("Android", "اندروید");
  else if (ua.includes("mac os")) system = t("macOS", "مک");
  else if (ua.includes("windows")) system = t("Windows", "ویندوز");
  else if (ua.includes("linux")) system = t("Linux", "لینوکس");

  return {
    name: t(`${browser} on ${system}`, `${browser} در ${system}`),
    shortName: `${browser} · ${system}`,
    phone: isIPhone || isIPad || isAndroid,
  };
}

function formatRelativeTime(dateString: string, locale: ReturnType<typeof useLocale>["locale"], t: Translator) {
  const timestamp = new Date(dateString).getTime();

  if (Number.isNaN(timestamp)) {
    return t("Unknown", "نامشخص");
  }

  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);

  if (minutes < 1) {
    return t("just now", "همین حالا");
  }

  const formatter = new Intl.RelativeTimeFormat(regionalLocale(locale));
  if (minutes < 60) {
    return formatter.format(-minutes, "minute");
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return formatter.format(-hours, "hour");
  }

  const days = Math.floor(hours / 24);

  return formatter.format(-days, "day");
}

export default function SessionsPage() {
  const { locale, t, formatNumber, formatDate } = useLocale();
  const { accessToken, isAuthenticated, isLoading } = useAuth();

  const [loadedPage, setLoadedPage] = useState<{ number: number; data: PaginatedSessions } | null>(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isRevokingOthers, setIsRevokingOthers] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (isLoading || !isAuthenticated || !accessToken) {
      return;
    }

    let cancelled = false;

    const fetchSessions = async () => {
      setIsLoadingSessions(true);
      setErrorMessage("");

      try {
        const data = await getSessions(accessToken, page);

        if (!cancelled) {
          setLoadedPage({ number: page, data });
        }
      } catch (error) {
        if (!cancelled) {
          if (page > 1 && error instanceof ApiError && error.status === 404) {
            setPage(1);
            return;
          }
          setErrorMessage(
            error instanceof Error
              ? error.message
              : t("Unable to load active sessions.", "نشست‌های فعال بارگیری نشدند."),
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingSessions(false);
        }
      }
    };

    void fetchSessions();

    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthenticated, isLoading, page, revision, t]);

  if (isLoading || !isAuthenticated || !accessToken) {
    return null;
  }

  const sessionPage = loadedPage?.data;
  const displayedPage = loadedPage?.number ?? 1;

  const loadPage = (nextPage: number) => {
    setPage(nextPage);
    setRevision((current) => current + 1);
  };

  const handleRevoke = async (sessionId: string) => {
    setRevokingId(sessionId);
    setErrorMessage("");

    try {
      await revokeSession(accessToken, sessionId);
      const emptiedPage = sessionPage?.results.length === 1 && displayedPage > 1;
      loadPage(emptiedPage ? displayedPage - 1 : displayedPage);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : t("Unable to revoke this session.", "پایان دادن به این نشست انجام نشد."),
      );
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeOthers = async () => {
    setIsRevokingOthers(true);
    setErrorMessage("");

    try {
      await revokeOtherSessions(accessToken);
      loadPage(1);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : t("Unable to sign out of other devices.", "خروج از حساب در سایر دستگاه‌ها انجام نشد."),
      );
    } finally {
      setIsRevokingOthers(false);
    }
  };

  const sessions = sessionPage?.results ?? [];
  const paginated = Boolean(sessionPage?.previous || sessionPage?.next);
  const hasOtherSessions = (sessionPage?.count ?? 0) > 1 || sessions.some((session) => !session.is_current);
  const busy = isLoadingSessions || isRevokingOthers || revokingId !== null;

  return (
    <section className={`${styles.page} ${mobile.sessions}`}>
      <div className={`${styles.content} ${mobile.content}`}>
        <header className={`${styles.pageHeaderWithAction} ${mobile.header}`}>
          <div className={account.intro}>
            <h1>{t("Active sessions", "نشست‌های فعال")}</h1>
            <p>{t("Devices that are currently signed in to your account.", "دستگاه‌هایی که اکنون به حساب شما وارد شده‌اند.")}</p>
          </div>

          <button
            type="button"
            className={`${styles.dangerButton} ${mobile.danger}`}
            onClick={handleRevokeOthers}
            disabled={busy || !hasOtherSessions}
          >
            {isRevokingOthers
              ? t("Signing out...", "در حال خروج…")
              : t("Sign out of other devices", "خروج از حساب در سایر دستگاه‌ها")}
          </button>
          <button
            type="button"
            aria-label={t("Refresh sessions", "به‌روزرسانی نشست‌ها")}
            className={mobile.refresh}
            onClick={() => loadPage(displayedPage)}
            disabled={busy}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 5v6h-6m6-1a8 8 0 1 0-2 8" />
            </svg>
          </button>
        </header>

        {errorMessage && (
          <div>
            <p role="alert" className={styles.errorMessage}>
              {localizeAccountMessage(locale, errorMessage, "عملیات نشست انجام نشد. دوباره تلاش کنید.")}
            </p>
            <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => loadPage(page)}>
              {t("Reload sessions", "بارگیری دوبارهٔ نشست‌ها")}
            </button>
          </div>
        )}

        <div className={styles.sessionsList}>
          {!isLoadingSessions && sessions.length > 0 && <div className={styles.sessionColumns}>
            <span>{t("Device", "دستگاه")}</span><span>{t("IP", "نشانی IP")}</span>
            <span>{t("Last active", "آخرین فعالیت")}</span><span>{t("Actions", "عملیات")}</span>
          </div>}
          {isLoadingSessions ? (
            <div className={styles.emptyState}>{t("Loading sessions...", "در حال بارگیری نشست‌ها…")}</div>
          ) : sessions.length === 0 ? (
            <div className={styles.emptyState}>{t("No active sessions found.", "نشست فعالی پیدا نشد.")}</div>
          ) : (
            sessions.map((session) => {
              const device = getDeviceInfo(session.user_agent, t);
              const lastSeen = session.last_seen_at;
              const relative = formatRelativeTime(lastSeen, locale, t);
              const date = formatDate(lastSeen, { day: "numeric", month: "short", year: "numeric" });
              const time = formatDate(lastSeen, { hour: "2-digit", minute: "2-digit", hour12: false });

              return (
                <div
                  key={session.id}
                  className={`${styles.sessionCard} ${mobile.card}`}
                  data-current={session.is_current}
                >
                  <div className={`${styles.sessionDetails} ${mobile.details}`}>
                    <div className={`${styles.deviceIcon} ${mobile.icon}`}>
                      {device.phone ? <PhoneIcon /> : <MonitorIcon />}
                    </div>
                    <span className={`${styles.sessionTitle} ${mobile.title}`}>
                      <span className={mobile.wide}>{device.name}</span>
                      <span className={mobile.compact}>{device.shortName}</span>
                    </span>
                  </div>
                  <span className={mobile.address}>
                    <span className={`${styles.mobileLabel} ${mobile.wide}`}>{t("IP", "نشانی IP")} </span>
                    <bdi><span className={mobile.compact}>{t("IP", "نشانی IP")} </span><bdi>{session.ip_address ?? t("Unavailable", "در دسترس نیست")}</bdi></bdi>
                  </span>
                  <span className={mobile.activity}>
                    <span className={`${styles.mobileLabel} ${account.intro}`}>{t("Last active", "آخرین فعالیت")} </span>
                    <time dateTime={lastSeen}>
                      <span className={mobile.wide}>{relative}</span>
                      <span className={mobile.compact}>{session.is_current ? relative : `${date} · ${time}`}</span>
                    </time>
                  </span>
                  {session.is_current ? (
                    <span className={`${styles.successBadge} ${mobile.current}`}>{t("This device", "این دستگاه")}</span>
                  ) : (
                    <button
                      type="button"
                      className={`${styles.dangerButton} ${mobile.danger}`}
                      onClick={() => handleRevoke(session.id)}
                      disabled={busy}
                    >
                      {revokingId === session.id ? t("Revoking...", "در حال پایان دادن…") : (
                        <>
                          <span className={mobile.wide}>{t("Revoke", "پایان دادن به نشست")}</span>
                          <span className={mobile.compact}>{t("Revoke", "پایان نشست")}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {sessionPage && sessions.length > 0 && (
          <nav className={`${styles.sessionsPagination} ${mobile.pagination}`} data-paginated={paginated}
            aria-label={t("Session pages", "صفحه‌های نشست‌ها")}>
            <button type="button" className={styles.secondaryButton}
              aria-label={t("Previous page", "صفحهٔ قبل")}
              disabled={busy || !sessionPage.previous} onClick={() => loadPage(displayedPage - 1)}>
              <span className={mobile.wide}>{t("Previous page", "صفحهٔ قبل")}</span>
              <span className={mobile.compact}>{t("Previous", "قبلی")}</span>
            </button>
            <span aria-live="polite">
              {paginated ? t(`Page ${formatNumber(displayedPage)}`, `صفحهٔ ${formatNumber(displayedPage)}`) :
                t(`Showing 1–${formatNumber(sessions.length)} of ${formatNumber(sessionPage.count)}`,
                  `نمایش ۱ تا ${formatNumber(sessions.length)} از ${formatNumber(sessionPage.count)}`)}
            </span>
            <button type="button" className={styles.secondaryButton}
              aria-label={t("Next page", "صفحهٔ بعد")}
              disabled={busy || !sessionPage.next} onClick={() => loadPage(displayedPage + 1)}>
              <span className={mobile.wide}>{t("Next page", "صفحهٔ بعد")}</span>
              <span className={mobile.compact}>{t("Next", "بعدی")}</span>
            </button>
          </nav>
        )}

        <p className={`${styles.sessionHint} ${mobile.hint}`}>
          <WebsiteIcon name="lock" width="18" height="18" />
          {t("Revoking a session signs that device out immediately", "با پایان نشست، آن دستگاه بلافاصله از حساب خارج می‌شود")}
        </p>
      </div>
    </section>
  );
}
