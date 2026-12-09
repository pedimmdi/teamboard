"use client";

import { formatAccountDate } from "@/lib/account-dates";
import { useLocale } from "@/lib/preferences";
import type { WebsiteLocale } from "@/lib/website";

export default function ArticleDate({ value, language }: { value: string; language: WebsiteLocale }) {
  const { calendar, timeZone } = useLocale();
  return <time dateTime={value}>{formatAccountDate(value, language, calendar, timeZone, { dateStyle: "long" })}</time>;
}
