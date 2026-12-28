import Link from "next/link";
import { PublicAuth } from "@/components/website/public-auth";
import BrandWordmark from "@/components/ui/BrandWordmark";
import { WebsiteNavLink } from "@/components/website/website-nav-link";
import { WebsitePreferences } from "@/components/website/website-preferences";
import { getLocale } from "@/lib/server-preferences";
import { websitePath } from "@/lib/website";
import { websiteCopy } from "@/lib/website-copy";
import styles from "./website.module.css";

const headerLinks = ["blog", "mcp", "about", "contact"] as const;
const footerGroups = [["about", "blog", "mcp", "contact"], ["support", "privacy", "terms"]] as const;

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const copy = websiteCopy[locale];
  const label = (page: (typeof footerGroups)[number][number]) => page === "mcp"
    ? "MCP"
    : page === "support" ? (locale === "fa" ? "حمایت" : "Support") : copy[page];
  const brand = (
    <Link href={websitePath("/", locale)} className={styles.brand}>
      <BrandWordmark locale={locale} />
    </Link>
  );

  return (
    <div className={styles.site}>
      <a className={styles.skip} href="#public-content">{copy.skip}</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          {brand}
          <nav className={styles.nav} aria-label={copy.nav}>
            {headerLinks.map((page) => (
              <WebsiteNavLink key={page} href={websitePath(`/${page}`, locale)}>
                {page === "mcp" ? copy.aiNav : label(page)}
              </WebsiteNavLink>
            ))}
          </nav>
          <div className={styles.headerActions}>
            <WebsitePreferences locale={locale} />
            <PublicAuth locale={locale} />
          </div>
        </div>
      </header>
      <main tabIndex={-1} id="public-content">{children}</main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div>
            {brand}
            <p>{copy.tagline}</p>
          </div>
          <nav aria-label={copy.footerNav}>
            {footerGroups.map((pages) => (
              <ul key={pages[0]}>
                {pages.map((page) => (
                  <li key={page}>
                    <Link href={websitePath(`/${page}`, locale)} prefetch={false}>{label(page)}</Link>
                  </li>
                ))}
              </ul>
            ))}
          </nav>
          <small>© {new Intl.NumberFormat(locale, { useGrouping: false }).format(new Date().getUTCFullYear())} <bdi>TeamBoard</bdi></small>
        </div>
      </footer>
    </div>
  );
}
