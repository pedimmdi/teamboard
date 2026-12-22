"use client";

import { createContext, Suspense, useContext, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "@/lib/preferences";
import { googleSignInUrl } from "@/lib/api";
import { saveInvitationReturn } from "@/lib/invitation-return";
import { getAiConsentReturn } from "@/lib/ai-consent";
import { getArticleReturn } from "@/lib/blog-return";
import styles from "./account-code.module.css";

const GoogleContext = createContext(false);
const RETURN_KEY = "teamboard:google-ai-return";

export function GoogleAvailability({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <GoogleContext.Provider value={enabled}>{children}</GoogleContext.Provider>;
}

export function readGoogleReturn() {
  try {
    if (new URLSearchParams(location.search).get("google") !== "success") return null;
    const saved = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return getAiConsentReturn(saved ?? "") ?? getArticleReturn(saved);
  } catch { return null; }
}

function GoogleSignInAction() {
  const enabled = useContext(GoogleContext);
  const { t } = useLocale();
  const result = useSearchParams().get("google");
  if (!enabled) return null;
  return <div className={styles.google}>
    <span className={styles.divider}>{t("or", "یا")}</span>
    {result && result !== "success" && <p role="alert" className={styles.error}>{result === "account"
      ? t("This email is already registered or unverified. Sign in with your password or register by email", "این ایمیل قبلاً ثبت شده یا هنوز تأیید نشده است، با گذرواژه وارد شوید یا با ایمیل ثبت‌نام کنید")
      : t("Please try signing in with Google again", "ورود با گوگل انجام نشد، دوباره تلاش کنید")}</p>}
    <a href={googleSignInUrl} onClick={() => {
      const next = new URLSearchParams(location.search).get("next");
      saveInvitationReturn(next);
      const destination = getAiConsentReturn(location.hash) ? location.hash : getArticleReturn(next);
      try { sessionStorage.setItem(RETURN_KEY, destination ?? ""); } catch {}
    }}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285f4" d="M23 12.2c0-.8-.1-1.6-.2-2.2H12v4.3h6.2a5.4 5.4 0 0 1-2.4 3.6l3.7 2.8c2.2-2 3.5-4.9 3.5-8.5" />
        <path fill="#34a853" d="M12 23.5c3.1 0 5.7-1 7.5-2.8l-3.7-2.8a7 7 0 0 1-10.4-3.7l-3.8 2.9A11.5 11.5 0 0 0 12 23.5" />
        <path fill="#fbbc05" d="M5.4 14.2a7 7 0 0 1 0-4.4L1.6 6.9a11.5 11.5 0 0 0 0 10.2Z" />
        <path fill="#ea4335" d="M12 5a6.3 6.3 0 0 1 4.5 1.8l3.4-3.3A11.5 11.5 0 0 0 1.6 6.9l3.8 2.9A7 7 0 0 1 12 5" />
      </svg>
      {t("Continue with Google", "ورود با حساب گوگل")}
    </a>
  </div>;
}

export default function GoogleSignIn() {
  return <Suspense fallback={null}><GoogleSignInAction /></Suspense>;
}
