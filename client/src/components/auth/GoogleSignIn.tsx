"use client";

import { createContext, Suspense, useContext, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "@/lib/preferences";
import { googleSignInUrl } from "@/lib/api";
import { saveInvitationReturn } from "@/lib/invitation-return";
import { getAiConsentReturn } from "@/lib/ai-consent";
import styles from "./account-code.module.css";

const GoogleContext = createContext(false);
const RETURN_KEY = "teamboard:google-ai-return";

export function GoogleAvailability({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <GoogleContext.Provider value={enabled}>{children}</GoogleContext.Provider>;
}

export function readGoogleAiReturn() {
  try {
    if (new URLSearchParams(location.search).get("google") !== "success") return null;
    const hash = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return getAiConsentReturn(hash ?? "");
  } catch { return null; }
}

function GoogleSignInAction() {
  const enabled = useContext(GoogleContext);
  const { t } = useLocale();
  const result = useSearchParams().get("google");
  if (!enabled) return null;
  return <div className={styles.google}>
    {result && result !== "success" && <p role="alert" className={styles.error}>{result === "account"
      ? t("This email already has an account or needs email verification. Sign in with your password or register by email.", "این ایمیل از قبل حساب دارد یا به تأیید ایمیل نیاز دارد. با گذرواژه وارد شوید یا با ایمیل ثبت‌نام کنید.")
      : t("Google sign-in could not be completed. Try again.", "ورود با گوگل انجام نشد. دوباره تلاش کنید.")}</p>}
    <a href={googleSignInUrl} onClick={() => {
      saveInvitationReturn(new URLSearchParams(location.search).get("next"));
      try { sessionStorage.setItem(RETURN_KEY, getAiConsentReturn(location.hash) ? location.hash : ""); } catch {}
    }}>{t("Continue with Google", "ورود با حساب گوگل")}</a>
  </div>;
}

export default function GoogleSignIn() {
  return <Suspense fallback={null}><GoogleSignInAction /></Suspense>;
}
