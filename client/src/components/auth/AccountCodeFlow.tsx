"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useLocale } from "@/lib/preferences";
import { ApiError, confirmAccountCode, requestPasswordReset, resendVerificationEmail } from "@/lib/api";
import { localizeAccountMessage } from "@/lib/account-message";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { WebsiteIcon } from "@/components/website/website-icons";
import AuthShell from "./AuthShell";
import VerificationStatus from "./VerificationStatus";
import PasswordField from "./PasswordField";
import CodeField from "./CodeField";
import styles from "./account-code.module.css";
import form from "./auth-form.module.css";

export default function AccountCodeFlow({ mode, initialEmail = "", loginHref = "/login" }: {
  mode: "verify" | "reset"; initialEmail?: string; loginHref?: string;
}) {
  const { t, locale, formatNumber } = useLocale();
  const verify = mode === "verify";
  const [email, setEmail] = useState(initialEmail);
  const [stage, setStage] = useState(initialEmail ? "code" : "email");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [until, setUntil] = useState(() => initialEmail ? Date.now() + 60_000 : 0);
  const [remaining, setRemaining] = useState(initialEmail ? 60 : 0);

  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  async function submit(action: () => Promise<unknown>) {
    setError("");
    setBusy(true);
    try { await action(); }
    catch (failure) {
      const field = failure instanceof ApiError ? Object.values(failure.errors ?? {})[0] : undefined;
      setError((Array.isArray(field) ? field[0] : field) || (failure instanceof Error ? failure.message : ""));
    } finally { setBusy(false); }
  }

  async function send() {
    await (verify ? resendVerificationEmail(email.trim()) : requestPasswordReset(email.trim()));
    setCode("");
    setStage("code");
    setRemaining(60);
    setUntil(Date.now() + 60_000);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(stage === "email" ? send : async () => {
      await confirmAccountCode(mode, email.trim(), code, verify ? undefined : password, verify ? undefined : confirmation);
      setStage("done");
    });
  }

  if (stage === "done") return <AuthShell variant="recovery"><VerificationStatus tone="success"
    title={verify ? t("Email verified", "ایمیل تأیید شد") : t("Password updated", "گذرواژه تغییر کرد")}
    description={t("You can now sign in to TeamBoard", "حالا می‌توانید وارد تیم بورد شوید")}>
    <Link className={form.submit} href={loginHref}>{t("Sign in", "ورود")}</Link></VerificationStatus></AuthShell>;

  const variant = verify
    ? (stage === "code" ? "verify" : "resend")
    : (stage === "code" ? "reset-code" : "recovery");
  return <AuthShell variant={variant}>
    <header className={form.header}>
      <span className={form.headerIcon}><WebsiteIcon name={verify ? "inbox" : "lock"} width="23" height="23" /></span>
      <h1>{verify ? t("Verify your email", "ایمیلتان را تأیید کنید") : t("Reset your password", "بازیابی گذرواژه")}</h1>
      <p>{stage === "email"
        ? t("Enter your email to receive a five-digit code", "برای دریافت کد پنج‌رقمی، ایمیلتان را وارد کنید")
        : t("Enter the five-digit code sent to this address", "کد پنج‌رقمی ارسال‌شده به این ایمیل را وارد کنید")}</p>
    </header>
    <form className={form.form} onSubmit={onSubmit}>
      {stage === "email" ? <Input id="code-email" placeholder="you@example.com" type="email" autoComplete="email" label={t("Email address", "نشانی ایمیل")} value={email} onChange={(event) => setEmail(event.target.value)} required /> : <>
        <div className={styles.recipient}>
          <bdi>{email.trim()}</bdi>
          <Button className={styles.textButton} type="button" disabled={busy} onClick={() => { setStage("email"); setError(""); }}>{t("Change email", "تغییر ایمیل")}</Button>
        </div>
        <CodeField label={t("Five-digit code", "کد پنج‌رقمی")} value={code} onChange={setCode} autoFocus />
        {!verify && <>
          <PasswordField id="new-password" placeholder={t("Enter a new password", "گذرواژه جدید را وارد کنید")} name="new_password" label={t("New password", "گذرواژه جدید")} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <PasswordField id="password-confirm" placeholder={t("Repeat your password", "گذرواژه را دوباره وارد کنید")} name="password_confirm" label={t("Confirm password", "تکرار گذرواژه")} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
        </>}
        <p className={styles.hint}>{t("Codes expire after 10 minutes. Check spam if needed", "کد تا ۱۰ دقیقه معتبر است، پوشه هرزنامه را هم بررسی کنید")}</p>
      </>}
      {error && <p className={form.errorBanner} role="alert">{localizeAccountMessage(locale, error, "درخواست انجام نشد، دوباره تلاش کنید")}</p>}
      <Button className={form.submit} type="submit" loading={busy} disabled={stage === "code" && code.length !== 5}>
        {stage === "email" ? t("Send code", "ارسال کد") : verify ? t("Verify and continue", "تأیید و ادامه") : t("Reset password", "بازنشانی گذرواژه")}
      </Button>
      <div className={styles.actions}>
        <Link className={styles.backLink} href={loginHref}><WebsiteIcon name="arrow" width="16" height="16" />{t("Back to sign in", "بازگشت به صفحه ورود")}</Link>
        {stage === "code" && <Button className={styles.textButton} type="button" disabled={busy || remaining > 0} onClick={() => void submit(send)}>
          {remaining ? `${t("Resend in", "ارسال مجدد تا")} ${formatNumber(remaining)} ${t("s", "ثانیه")}` : t("Resend code", "ارسال مجدد کد")}
        </Button>}
      </div>
    </form>
  </AuthShell>;
}
