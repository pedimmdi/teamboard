"use client";

import { useLocale } from "@/lib/preferences";
import { localizeAccountMessage } from "@/lib/account-message";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AccountCodeFlow from "@/components/auth/AccountCodeFlow";
import { Suspense } from "react";

import AuthShell from "@/components/auth/AuthShell";
import VerificationStatus from "@/components/auth/VerificationStatus";
import { ApiError, verifyEmail } from "@/lib/api";

import styles from "@/components/auth/auth-form.module.css";

type VerificationState = "ready" | "loading" | "success" | "error";

function VerifyEmailContent() {
  const { locale, t } = useLocale();
  const searchParams = useSearchParams();
  const uid = searchParams.get("uid");
  const token = searchParams.get("token");

  const [status, setStatus] = useState<VerificationState>("ready");
  const [message, setMessage] = useState("");

  const missingParams = !uid || !token;
  const hasError = missingParams || status === "error";

  async function handleVerify() {
    if (!uid || !token || status !== "ready") {
      return;
    }

    setStatus("loading");
    setMessage("");

    try {
      await verifyEmail(uid, token);

      setStatus("success");

      window.history.replaceState(
        window.history.state,
        "",
        "/verify-email",
      );
    } catch (error) {
      if (error instanceof ApiError) {
        const detail = error.errors?.detail;
        const tokenError = error.errors?.token;
        const uidError = error.errors?.uid;
        const serverMessage = detail ?? tokenError ?? uidError;

        setMessage(
          typeof serverMessage === "string"
            ? serverMessage
            : Array.isArray(serverMessage)
              ? serverMessage.join(" ")
              : error.message,
        );
      } else {
        setMessage(
          t("Please try verifying your email again", "ایمیل تأیید نشد، دوباره تلاش کنید"),
        );
      }

      setStatus("error");
    }
  }

  if (missingParams && status !== "success") return <AccountCodeFlow mode="verify" />;

  return (
    <AuthShell variant="recovery">
      {status === "success" ? (
        <VerificationStatus
          tone="success"
          title={t("Email verified", "ایمیل تأیید شد")}
          description={t("Your account is ready to use", "حالا می‌توانید وارد حسابتان شوید")}
        >
          <Link href="/login" className={styles.submit}>
            {t("Continue to sign in", "رفتن به صفحه ورود")}
          </Link>
        </VerificationStatus>
      ) : hasError ? (
        <VerificationStatus
          tone="error"
          title={t("Unable to verify email", "تأیید ایمیل انجام نشد")}
          description={
            missingParams
              ? t("This verification link is missing or invalid", "لینک تأیید ناقص یا نامعتبر است")
              : localizeAccountMessage(locale, message, "ایمیل تأیید نشد، دوباره تلاش کنید")
          }
        >
          {!missingParams && (
            <button
              type="button"
              className={styles.submit}
              onClick={() => setStatus("ready")}
            >
              {t("Try again", "تلاش دوباره")}
            </button>
          )}

          <Link
            href="/resend-verification"
            className={styles.backLink}
          >
            {t("Request a new code", "دریافت کد جدید")}
          </Link>

          <Link href="/login" className={styles.backLink}>
            {t("Back to sign in", "بازگشت به صفحه ورود")}
          </Link>
        </VerificationStatus>
      ) : (
        <VerificationStatus
          tone="info"
          title={t("Verify your email", "ایمیلتان را تأیید کنید")}
          description={t("Confirm your email address to activate your TeamBoard account", "برای فعال‌سازی حساب تیم بورد، ایمیلتان را تأیید کنید")}
        >
          <button
            type="button"
            className={styles.submit}
            onClick={() => void handleVerify()}
            disabled={status === "loading"}
          >
            {status === "loading" ? t("Verifying…", "در حال تأیید…") : t("Verify email", "تأیید ایمیل")}
          </button>

          <Link href="/login" className={styles.backLink}>
            {t("Back to sign in", "بازگشت به صفحه ورود")}
          </Link>
        </VerificationStatus>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}
