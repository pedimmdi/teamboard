"use client";

import { useLocale } from "@/lib/preferences";
import { localizeAccountMessage } from "@/lib/account-message";
import { getAiConsentReturn } from "@/lib/ai-consent";
import { articleAuthUrl, getArticleReturn } from "@/lib/blog-return";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import AuthShell from "@/components/auth/AuthShell";
import GoogleSignIn, { readGoogleReturn } from "@/components/auth/GoogleSignIn";
import PasswordField from "@/components/auth/PasswordField";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { WebsiteIcon } from "@/components/website/website-icons";
import { ApiError, getCurrentUser, login } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  clearInvitationReturn,
  getInvitationAuthUrl,
  getSafeInvitationReturn,
  readInvitationReturn,
  saveInvitationReturn,
} from "@/lib/invitation-return";

import styles from "@/components/auth/auth-form.module.css";

export default function LoginPage() {
  const { locale, t } = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { setTokens, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      const redirect = getAiConsentReturn(window.location.hash) ?? readGoogleReturn();
      if (redirect) {
        window.location.replace(redirect);
        return;
      }
      const value = new URLSearchParams(window.location.search).get("next");
      const next = getArticleReturn(value) ?? getSafeInvitationReturn(value) ?? readInvitationReturn();
      router.replace(next ?? "/dashboard");
    }
  }, [isLoading, isAuthenticated, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await login(email.trim(), password);
      const user = await getCurrentUser(data.access);

      const ai = getAiConsentReturn(window.location.hash);
      if (ai) {
        window.location.replace(ai);
        return;
      }
      setTokens(data.access, user);
      const params = new URLSearchParams(window.location.search);
      const article = getArticleReturn(params.get("next"));
      if (article) {
        router.replace(article);
        return;
      }
      const returnPath =
        getSafeInvitationReturn(params.get("next")) ??
        readInvitationReturn();

      if (returnPath) {
        saveInvitationReturn(returnPath);
      } else {
        clearInvitationReturn();
      }

      router.replace(returnPath ?? "/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : t("Please try signing in again", "ورود به حساب انجام نشد، دوباره تلاش کنید"),
      );
    } finally {
      setLoading(false);
    }
  }

  function getRegisterPath() {
    const params = new URLSearchParams(window.location.search);
    const article = getArticleReturn(params.get("next"));
    if (article) return articleAuthUrl("/register", article);
    const returnPath =
      getSafeInvitationReturn(params.get("next")) ??
      readInvitationReturn();

    if (returnPath) saveInvitationReturn(returnPath);

    return getInvitationAuthUrl("/register", returnPath);
  }

  if (isLoading || isAuthenticated) return (
    <AuthShell><p role="status">{t("Restoring your session…", "در حال بازیابی نشست شما…")}</p></AuthShell>
  );

  return (
    <AuthShell>
      <div className={styles.header}>
        <h1>{t("Welcome back", "خوش برگشتید")}</h1>
        <p>{t("Sign in to your TeamBoard account", "وارد حساب تیم بورد خود شوید")}</p>
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        {error && (
          <div className={styles.errorBanner} role="alert">
            <span aria-hidden="true">!</span>
            <p>{localizeAccountMessage(locale, error, "ورود به حساب انجام نشد، دوباره تلاش کنید")}</p>
          </div>
        )}

        <Input
          id="email"
          name="email"
          type="email"
          label={t("Email address", "نشانی ایمیل")}
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <PasswordField
          id="password"
          name="password"
          label={t("Password", "گذرواژه")}
          placeholder={t("Enter your password", "گذرواژه خود را وارد کنید")}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          action={<Link href="/forgot-password">{t("Forgot password?", "گذرواژه را فراموش کرده‌اید؟")}</Link>}
          required
        />

        <Button
          type="submit"
          loading={loading}
          className={styles.submit}
        >
          {t("Sign in", "ورود")}
        </Button>
      </form>

      <GoogleSignIn />
      <Link className={styles.verifyLink} href="/verify-email" aria-labelledby="verify-link-title" aria-describedby="verify-link-detail">
        <span className={styles.verifyIcon}><WebsiteIcon name="inbox" /></span>
        <span>
          <strong id="verify-link-title">{t("Verify your email", "تأیید ایمیل")}</strong>
          <span id="verify-link-detail" className={styles.verifyDetail}>{t("Request a five-digit verification code", "دریافت کد پنج‌رقمی تأیید ایمیل")}</span>
        </span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className={styles.verifyArrow} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m6 4 4 4-4 4" /></svg>
      </Link>

      <p className={styles.footer}>
        {t("Don't have an account?", "حساب کاربری ندارید؟")}{" "}
        <Link
          href="/register"
          onClick={(event) => {
            event.preventDefault();
            router.push(getRegisterPath());
          }}
        >
          {t("Create one", "ثبت‌نام")}
        </Link>
      </p>
    </AuthShell>
  );
}
