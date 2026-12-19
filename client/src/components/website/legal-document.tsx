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
  const sections = copy[`${page}Sections`];
  const contents = locale === "fa" ? "در این صفحه" : "On this page";
  return (
    <article>
      <header className={styles.masthead}>
        <h1>{copy[`${page}Title`]}</h1>
        <p>{copy[`${page}Description`]}</p>
      </header>
      <div className={styles.legal}>
        <nav aria-label={contents}>
          <h2>{contents}</h2>
          {sections.map(([title], index) => <a key={title} href={`#${page}-${index + 1}`}>{title}</a>)}
        </nav>
        <div className={styles.legalText}>
          {sections.map(([title, body], index) => (
            <section key={title} id={`${page}-${index + 1}`}>
              <h2>{title}</h2>
              <p>{typeof body === "function" ? body(days) : body}</p>
            </section>
          ))}
          <Link className={styles.textLink} href={websitePath(page === "privacy" ? "/contact" : "/privacy", locale)}>
            {page === "privacy" ? copy.contact : copy.privacy}
          </Link>
        </div>
      </div>
    </article>
  );
}
