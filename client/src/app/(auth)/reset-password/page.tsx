"use client";

import { useLocale } from "@/lib/preferences";
import { localizeAccountMessage } from "@/lib/account-message";
import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import AccountCodeFlow from "@/components/auth/AccountCodeFlow";
import Link from "next/link";

import { WebsiteIcon } from "@/components/website/website-icons";
import AuthShell from "@/components/auth/AuthShell";
import PasswordField from "@/components/auth/PasswordField";
import Button from "@/components/ui/Button";
import { confirmPasswordReset } from "@/lib/api";

import styles from "@/components/auth/auth-form.module.css";

function ResetPasswordContent() {
  const { locale, t } = useLocale();
  const search = useSearchParams();
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const requirements = [
    {
      label: t("At least 8 characters", "حداقل ۸ کاراکتر"),
      met: password.length >= 8,
    },
    {
      label: t("Not entirely numeric", "فقط از اعداد تشکیل نشده باشد"),
      met: password.length > 0 && !/^\d+$/.test(password),
    },
    {
      label: t("Passwords match", "گذرواژه و تکرار آن یکسان باشند"),
      met: passwordConfirm.length > 0 && password === passwordConfirm,
    },
  ];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password !== passwordConfirm) {
      setError(t("Passwords do not match", "گذرواژه و تکرار آن یکسان نیستند"));
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const uid = params.get("uid");
    const token = params.get("token");

    if (!uid || !token) {
      setError(t("This password reset link is invalid or incomplete", "لینک بازیابی گذرواژه ناقص یا نامعتبر است"));
      return;
    }

    setLoading(true);

    try {
      const result = await confirmPasswordReset(
        uid,
        token,
        password,
        passwordConfirm,
      );

      setMessage(
        (locale === "en" && result.detail?.replace(/\.$/, "")) || t("Your password has been reset", "گذرواژه تغییر کرد"),
      );
      setPassword("");
      setPasswordConfirm("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Please try resetting your password again", "گذرواژه تغییر نکرد، دوباره تلاش کنید"),
      );
    } finally {
      setLoading(false);
    }
  }

  if (!search.get("uid") || !search.get("token")) return <AccountCodeFlow mode="reset" />;

  return (
    <AuthShell variant="reset">
      <div className={styles.header}>
        <span className={styles.headerIcon}><WebsiteIcon name="lock" width="22" height="22" /></span>
        <h1>{t("Set a new password", "گذرواژه جدید انتخاب کنید")}</h1>
        <p>
          {t("Choose a strong password you haven’t used before", "گذرواژه‌ای قوی و متفاوت با گذرواژه قبلی انتخاب کنید")}
        </p>
      </div>

      {message ? (
        <div className={styles.form}>
          <p className={styles.success} role="status">
            {message}
          </p>
          <Link href="/login" className={styles.submit}>
            {t("Continue to sign in", "رفتن به صفحه ورود")}
          </Link>
        </div>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit}>
          <PasswordField
            id="new-password"
            name="new-password"
            label={t("New password", "گذرواژه جدید")}
            placeholder={t("Enter a new password", "گذرواژه جدید را وارد کنید")}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />

          <PasswordField
            id="confirm-password"
            name="confirm-password"
            label={t("Confirm new password", "تکرار گذرواژه جدید")}
            placeholder={t("Repeat your new password", "گذرواژه جدید را دوباره وارد کنید")}
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(event) => setPasswordConfirm(event.target.value)}
            required
          />

          <div className={styles.requirements}>
            {requirements.map((requirement) => (
              <div
                key={requirement.label}
                className={`${styles.requirement} ${
                  requirement.met ? styles.met : ""
                }`}
              >
                <span aria-hidden="true">
                  {requirement.met ? "✓" : "○"}
                </span>
                {requirement.label}
              </div>
            ))}
          </div>

          {error && (
            <div className={styles.errorBanner} role="alert">
              {localizeAccountMessage(locale, error, "گذرواژه تغییر نکرد، دوباره تلاش کنید")}
            </div>
          )}

          <Button
            type="submit"
            className={styles.submit}
            loading={loading}
          >
            {t("Reset password", "بازنشانی گذرواژه")}
          </Button>
        </form>
      )}

      {!message && (
        <Link href="/login" className={styles.backLink}>
          <span aria-hidden="true">{t("←", "→")}</span>
          {t("Back to sign in", "بازگشت به صفحه ورود")}
        </Link>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={null}><ResetPasswordContent /></Suspense>;
}
