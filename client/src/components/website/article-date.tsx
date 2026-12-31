"use client";

import { formatAccountDate } from "@/lib/account-dates";
import { useLocale } from "@/lib/preferences";
import type { WebsiteLocale } from "@/lib/website";

export default function ArticleDate({ value, language, withTime = false }: { value: string; language: WebsiteLocale; withTime?: boolean }) {
  const { calendar, timeZone } = useLocale();
  const options = withTime ? { dateStyle: "medium", timeStyle: "short" } as const : { dateStyle: "long" } as const;
  return <time dateTime={value}>{formatAccountDate(value, language, language === "en" ? "gregory" : calendar, timeZone, options)}</time>;
}
