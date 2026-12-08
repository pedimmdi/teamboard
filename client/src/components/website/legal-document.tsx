import Link from "next/link";
import { getLocale } from "@/lib/server-preferences";
import { publicMetadata, websitePath } from "@/lib/website";
import { contactRetentionDays } from "@/lib/website-data";
import { websiteCopy } from "@/lib/website-copy";
import styles from "@/app/(public)/website.module.css";

type LegalPage = "privacy" | "terms";

export async function legalMetadata(page: LegalPage) {
  const locale = await getLocale();
  const copy = websiteCopy[locale];
  return publicMetadata(copy[`${page}Title`], copy[`${page}Description`], `/${page}`, locale);
}

export async function LegalDocument({ page }: { page: LegalPage }) {
  const [locale, days] = await Promise.all([getLocale(), page === "privacy" ? contactRetentionDays() : null]);
  const copy = websiteCopy[locale];
  return (
    <article className={styles.document}>
      <header className={styles.documentHeading}>
        <h1>{copy[`${page}Title`]}</h1>
        <p>{copy[`${page}Description`]}</p>
      </header>
      {copy[`${page}Sections`].map(([title, body]) => (
        <section key={title}><h2>{title}</h2><p>{typeof body === "function" ? body(days) : body}</p></section>
      ))}
      {page === "privacy" && <section>
        <h2>{locale === "fa" ? "پردازش اطلاعات توسط سرویس‌های هوش مصنوعی" : "Data shared with AI providers"}</h2>
        <p>{locale === "fa" ? "اگر اتصال MCP را فعال کنید، اطلاعاتی که ابزار در محدودهٔ مجوز حساب‌تان درخواست می‌کند ممکن است برای پردازش به ارائه‌دهندهٔ هوش مصنوعی منتقل شود. شیوهٔ پردازش و نگهداری پس از انتقال تابع سیاست حریم خصوصی همان ارائه‌دهنده است. دسترسی آینده را می‌توانید از تنظیمات امنیت تیم‌برد قطع کنید." : "If you connect an AI provider through MCP, the data requested by its tools within your account permissions may be transferred to that provider for processing. The provider’s privacy terms govern its processing and retention. You can revoke future access in TeamBoard’s security settings."}</p>
      </section>}
      <Link className={styles.textLink} href={websitePath(page === "privacy" ? "/contact" : "/privacy", locale)}>{page === "privacy" ? copy.contact : copy.privacy}</Link>
    </article>
  );
}
