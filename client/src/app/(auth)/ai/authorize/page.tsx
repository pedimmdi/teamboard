"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import AuthShell from "@/components/auth/AuthShell";
import { WebsiteIcon } from "@/components/website/website-icons";
import Button from "@/components/ui/Button";
import { getAiCallback, getAiConsentInteraction } from "@/lib/ai-consent";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/preferences";
import styles from "./page.module.css";

const endpoint = "/api/v1/ai/consent/";

type Review = { client_name: string; account_email: string; scopes: string[]; callback: string };
type ReviewState = { interaction: string; userId: number; review: Review | null };

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export default function AiConsentPage() {
  const { t } = useLocale();
  const { accessToken, user, isLoading, sessionUnavailable, retrySession } = useAuth();
  const interaction = useSyncExternalStore(
    subscribe, () => getAiConsentInteraction(window.location.hash), () => undefined,
  );
  const [state, setState] = useState<ReviewState | null>(null);
  const [decisionError, setDecisionError] = useState(false);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    if (!interaction || !accessToken || userId === undefined) return;
    const controller = new AbortController();
    apiFetch<Review>(endpoint, {
      token: accessToken, headers: { "X-TeamBoard-AI-Interaction": interaction },
      signal: controller.signal, timeoutMs: 10_000, cache: "no-store",
    }).then(
      (review) => {
        if (!controller.signal.aborted) setState({ interaction, userId, review });
      },
      () => {
        if (!controller.signal.aborted) setState({ interaction, userId, review: null });
      },
    );
    return () => controller.abort();
  }, [accessToken, interaction, userId]);

  async function decide(allow: boolean) {
    if (!accessToken || !interaction || !review || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setDecisionError(false);
    try {
      const result = await apiFetch<{ redirect_url: string }>(endpoint, {
        method: "POST", token: accessToken, timeoutMs: 10_000,
        headers: { "X-TeamBoard-AI-Interaction": interaction },
        body: JSON.stringify({ allow }),
      });
      const redirect = getAiCallback(result.redirect_url, review.callback);
      if (!redirect) throw new Error("Invalid client callback");
      window.location.replace(redirect);
    } catch {
      setDecisionError(true);
      inFlight.current = false;
      setPending(false);
    }
  }

  const current = state?.interaction === interaction && state?.userId === userId ? state : null;
  const review = current?.review;
  const writeAccess = review?.scopes.includes("teamboard.write");
  const sensitiveAccess = review?.scopes.includes("teamboard.sensitive");
  const offlineAccess = review?.scopes.includes("offline_access");

  return (
    <AuthShell variant="review">
      <section className={styles.panel}>
        <span className={styles.icon}><WebsiteIcon name="lock" width="23" height="23" /></span>
        <h1>{t("Connect an AI client", "اتصال برنامه هوش مصنوعی")}</h1>
        {isLoading || interaction === undefined ? (
          <p role="status">{t("Restoring your session…", "در حال بازیابی نشست…")}</p>
        ) : sessionUnavailable ? (
          <div>
            <p role="alert">{t("Could not restore your session", "نشست شما بازیابی نشد")}</p>
            <Button type="button" className={styles.secondary} onClick={retrySession}>{t("Try again", "تلاش دوباره")}</Button>
          </div>
        ) : !interaction || (current && !review) ? (
          <p role="alert">{t("This request is unavailable. Start a new connection from your AI client", "این درخواست معتبر نیست، از برنامه هوش مصنوعی دوباره درخواست اتصال بدهید")}</p>
        ) : !accessToken ? (
          <Link className={styles.primary} href={`/login#ai=${interaction}`} prefetch={false}>{t("Sign in to review", "ورود برای بررسی درخواست")}</Link>
        ) : !review ? (
          <p role="status">{t("Loading connection request…", "در حال بارگیری درخواست اتصال…")}</p>
        ) : (
          <>
            <p>{t("Review the requested permissions before connecting", "پیش از تأیید، دسترسی‌های درخواستی را بررسی کنید")}</p>
            <div className={styles.details}>
              <strong className={styles.client}>
                <span className={styles.icon}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
                    <path d="m10 3 2.4 6.6L19 12l-6.6 2.4L10 21l-2.4-6.6L1 12l6.6-2.4L10 3ZM20 2v6m-3-3h6" />
                  </svg>
                </span>
                <bdi>{review.client_name}</bdi>
              </strong>
              <p>{t("TeamBoard account", "حساب تیم بورد")} <bdi>{review.account_email}</bdi></p>
            </div>
            <h2>{t("Requested access", "دسترسی‌های درخواستی")}</h2>
            <ul className={styles.permissions}>
              <li><WebsiteIcon name="check" />{t("Read records you can access", "مشاهده اطلاعاتی که به آن‌ها دسترسی دارید")}</li>
              {writeAccess && <li><WebsiteIcon name="board" />{t("Create and edit records you can manage", "ایجاد و ویرایش اطلاعات در محدوده دسترسی شما")}</li>}
              {sensitiveAccess && <li><WebsiteIcon name="lock" />{t("Request sensitive actions that require your explicit approval", "درخواست‌ کارهای حساس، فقط با تأیید شما")}</li>}
              {offlineAccess && <li><WebsiteIcon name="chat" />{t("Keep this connection available between conversations", "حفظ اتصال بین گفت‌وگوها")}</li>}
            </ul>
            {decisionError && <p role="alert">{t("The request could not be completed. Check the AI client or start again", "درخواست انجام نشد، برنامه هوش مصنوعی را بررسی کنید و دوباره تلاش کنید")}</p>}
            <div className={styles.actions}>
              <Button type="button" className={styles.primary} disabled={pending} onClick={() => void decide(true)}>{writeAccess ? t("Allow read and write access", "تأیید دسترسی مشاهده و ویرایش") : t("Allow read access", "تأیید دسترسی مشاهده")}</Button>
              <Button type="button" className={styles.secondary} disabled={pending} onClick={() => void decide(false)}>{t("Deny", "رد درخواست")}</Button>
            </div>
          </>
        )}
      </section>
    </AuthShell>
  );
}
