"use client";

import { useEffect, useState } from "react";
import { RouteLoading } from "@/components/route-feedback";
import Button from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/preferences";
import styles from "../../dashboard.module.css";
import connectionStyles from "./connection-manager.module.css";

type Connection = { id: number; name: string; scopes: string[]; current_grant_at: string };
type ConnectionPage = { results: Connection[]; next_page: number | null };
const base = "/api/v1/ai/connections/";

export default function ConnectionManager() {
  const { formatDate, t } = useLocale();
  const { accessToken } = useAuth();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [load, setLoad] = useState<{ token: string; key: string; data: ConnectionPage | null }>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<"success" | "failure">();
  const key = `${page}:${revision}`;

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    const options = { token: accessToken, signal: controller.signal, timeoutMs: 10_000 };
    apiFetch<ConnectionPage>(`${base}?page=${page}`, options).then(
      (data) => {
        if (!controller.signal.aborted) setLoad({ token: accessToken, key, data });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ token: accessToken, key, data: null });
      },
    );
    return () => controller.abort();
  }, [accessToken, key, page]);

  async function revoke(id?: number) {
    if (!accessToken || pending || !window.confirm(id === undefined
      ? t("Revoke all AI connections for this account?", "دسترسی همه اتصال‌های هوش مصنوعی این حساب لغو شود؟")
      : t("Revoke access for this AI connection?", "دسترسی این اتصال هوش مصنوعی لغو شود؟"))) return;
    setPending(true);
    setNotice(undefined);
    try {
      await apiFetch(`${base}${id === undefined ? "" : `${id}/`}revoke/`, {
        token: accessToken, method: "POST", timeoutMs: 10_000,
      });
      setPage(1);
      setRevision((current) => current + 1);
      setNotice("success");
    } catch {
      setNotice("failure");
    } finally {
      setPending(false);
    }
  }

  const data = load?.token === accessToken && load?.key === key ? load.data : undefined;

  const connected = Boolean(data?.results.length);

  return (
    <section className={`${styles.page} ${styles.securityPage}`}>
      <div className={`${styles.content} ${connectionStyles.content}`}>
        <header className={styles.pageHeader}>
          <div>
            <h1>{t("AI connections", "اتصال‌های هوش مصنوعی")}</h1>
            <p>{t("Manage the apps that can access your account", "دسترسی برنامه‌ها به حساب خود را مدیریت کنید")}</p>
          </div>
        </header>
        {notice === "success" && <p role="status">{t("Access revoked", "دسترسی لغو شد")}</p>}
        {notice === "failure" && <p role="alert">{t("Revocation failed. Please try again", "دسترسی لغو نشد، دوباره تلاش کنید")}</p>}
        {data === undefined && <RouteLoading label={t("Loading connections…", "در حال بارگذاری اتصال‌ها…")} />}
        {data === null && <div className={connectionStyles.actions}>
          <p role="alert">{t("Connections could not be loaded", "فهرست اتصال‌ها بارگذاری نشد")}</p>
          <Button type="button" onClick={() => setRevision(revision + 1)}>{t("Try again", "تلاش دوباره")}</Button>
        </div>}
        {data && !connected && (
          <p className={connectionStyles.empty}>{t("You have no active AI connections", "هنوز برنامه هوش مصنوعی به حساب شما متصل نشده است")}</p>
        )}
        {data && connected && (
          <>
            <div className={connectionStyles.table}>
              <div className={connectionStyles.columns} aria-hidden="true">
                <span>{t("App", "برنامه")}</span>
                <span>{t("Access", "دسترسی")}</span>
                <span>{t("Connected on", "تاریخ اتصال")}</span>
              </div>
              <ul className={connectionStyles.list}>
                {data.results.map((connection) => (
                  <li key={connection.id} className={connectionStyles.row}>
                    <span className={connectionStyles.icon}>
                      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                        <path d="m10 3 2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4L10 3ZM20 2v6m-3-3h6" />
                      </svg>
                    </span>
                    <strong><bdi>{connection.name}</bdi></strong>
                    <span className={connectionStyles.scope}>{connection.scopes.includes("teamboard.write")
                      ? t("Read and write access", "دسترسی مشاهده و ویرایش")
                      : t("Read access", "فقط مشاهده")}</span>
                    <time dateTime={connection.current_grant_at}>{formatDate(connection.current_grant_at, { dateStyle: "medium", timeStyle: "short" })}</time>
                    <Button type="button" className={connectionStyles.revoke} disabled={pending}
                      aria-label={t(`Revoke ${connection.name}`, `لغو دسترسی ${connection.name}`)}
                      onClick={() => void revoke(connection.id)}>
                      {t("Revoke", "لغو دسترسی")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
            <Button className={`${connectionStyles.revoke} ${connectionStyles.all}`} type="button" disabled={pending} onClick={() => void revoke()}>
              {t("Revoke all", "لغو همه دسترسی‌ها")}
            </Button>
            <p className={connectionStyles.hint}>{t("Revoking access takes effect immediately", "دسترسی برنامه بلافاصله لغو می‌شود")}</p>
          </>
        )}
        {data && (page > 1 || data.next_page) && (
          <div className={connectionStyles.actions}>
            {page > 1 && <Button type="button" onClick={() => setPage(page - 1)}>{t("Previous", "قبلی")}</Button>}
            {data.next_page && <Button type="button" onClick={() => setPage(data.next_page!)}>{t("Next", "بعدی")}</Button>}
          </div>
        )}
      </div>
    </section>
  );
}
