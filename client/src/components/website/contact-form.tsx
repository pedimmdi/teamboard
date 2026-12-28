"use client";

import { useRef, useState, type FormEvent } from "react";
import { WebsiteIcon } from "./website-icons";
import EmojiField from "@/components/ui/EmojiField";
import Link from "next/link";
import styles from "@/app/(public)/website.module.css";
import { websitePath, type WebsiteLocale } from "@/lib/website";
import { retentionSchedule, websiteCopy } from "@/lib/website-copy";
import { useAuth } from "@/lib/auth";

const fields = [
  { name: "name", maxLength: 120, autoComplete: "name" },
  { name: "email", maxLength: 254, autoComplete: "email" },
  { name: "subject", maxLength: 180, autoComplete: "off" },
  { name: "message", maxLength: 5000 },
] as const;

export default function ContactForm({ locale, retentionDays }: { locale: WebsiteLocale; retentionDays: number | null }) {
  const copy = websiteCopy[locale];
  const { accessToken, isAuthenticated, isLoading, sessionUnavailable, retrySession } = useAuth();
  const visibleFields = isAuthenticated ? fields.slice(2) : fields;
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    busy.current = true;
    setPending(true);
    setError("");
    setFieldErrors({});
    setSuccess(false);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}/api/v1/website/contact/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(isAuthenticated && accessToken ? { Authorization: "Bearer " + accessToken } : {}),
          },
          body: JSON.stringify(data),
          credentials: "omit",
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (response.status === 413) {
        setError(copy.form.large);
      } else if (response.status === 429) {
        const delay = Number(response.headers.get("Retry-After"));
        const seconds = new Intl.NumberFormat(locale).format(delay);
        setError(delay > 0 && Number.isFinite(delay)
          ? locale === "fa"
            ? `برای ارسال پیام بعدی، ${seconds} ثانیه صبر کنید`
            : `Too many messages. Please wait ${seconds} seconds before trying again`
          : copy.form.rate);
      } else if (response.status === 400) {
        const body = await response.json().catch(() => ({}));
        const errors = body?.errors ?? body ?? {};
        const matchingErrors = visibleFields.flatMap(({ name }) => {
          const value = errors[name];
          return value
            ? [[name, locale === "fa" ? copy.form.field : Array.isArray(value) ? value.join(" ").replace(/\.$/, "") : String(value).replace(/\.$/, "")]]
            : [];
        });
        setFieldErrors(Object.fromEntries(matchingErrors));
        setError(matchingErrors.length ? copy.form.check : copy.form.failed);
      } else if (response.status === 401) {
        setError(locale === "fa" ? "برای ارسال پیام، دوباره وارد حساب کاربری‌تان شوید" : "Your session expired. Sign in again to send your message");
      } else if (!response.ok) {
        setError(copy.form.failed);
      } else {
        setSuccess(true);
        form.reset();
      }
    } catch {
      setError(copy.form.network);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function localizeValidation(event: FormEvent<HTMLFormElement>) {
    if (locale !== "fa") return;
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const message = field.validity.valueMissing ? "تکمیل این قسمت ضروری است"
      : field.validity.typeMismatch ? "لطفاً یک نشانی ایمیل معتبر وارد کنید"
      : copy.form.field;
    field.setCustomValidity(message);
  }

  if (isLoading) return <p role="status">{locale === "fa" ? "در حال آماده‌سازی فرم…" : "Loading contact form…"}</p>;
  if (sessionUnavailable) return <div role="status">
    <p>{locale === "fa" ? "بررسی وضعیت ورود ممکن نشد" : "Could not check your sign-in status"}</p>
    <button type="button" onClick={retrySession}>{locale === "fa" ? "تلاش دوباره" : "Try again"}</button>
  </div>;

  return (
    <form className={styles.form} onSubmit={submit} onInvalid={localizeValidation} onInput={(event) => {
      const field = event.target;
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.setCustomValidity("");
    }}>
      {success && <p role="status">{copy.form.success}</p>}
      {error && <p role="alert">{error}</p>}
      {visibleFields.map(({ name, ...options }) => {
        const field = {
          id: `contact-${name}`, name, required: true, maxLength: options.maxLength, disabled: pending,
          "aria-invalid": Boolean(fieldErrors[name]),
          "aria-describedby": fieldErrors[name] ? `${name}-error` : undefined,
        };
        return (
          <div className={name === "name" || name === "email" ? styles.formSplit : undefined} key={name}>
            <label htmlFor={field.id}>{copy.form[name]}</label>
            {name === "message" ? <EmojiField><textarea {...field} dir="auto" rows={4} /></EmojiField> : (
              <input {...field} dir={name === "email" ? "ltr" : "auto"} type={name === "email" ? "email" : "text"}
                autoComplete={"autoComplete" in options ? options.autoComplete : undefined} />
            )}
            {fieldErrors[name] && <small id={`${name}-error`}>{fieldErrors[name]}</small>}
          </div>
        );
      })}
      <div className={styles.honeypot} aria-hidden="true">
        <label htmlFor="website-url">{copy.form.trap}</label>
        <input id="website-url" name="website_url" tabIndex={-1} autoComplete="off" />
      </div>
      <p>{retentionSchedule(locale, retentionDays)} <Link href={websitePath("/privacy", locale)}>{copy.privacyTitle}</Link></p>
      <button type="submit" className={styles.primary} disabled={pending}>
        {pending ? copy.form.pending : copy.form.submit}
        <WebsiteIcon name="arrow" className={styles.arrow} />
      </button>
    </form>
  );
}
