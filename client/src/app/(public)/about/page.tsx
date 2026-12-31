import Link from "next/link";
import { PublicStart } from "@/components/website/public-auth";
import { WebsiteIcon } from "@/components/website/website-icons";
import { getLocale } from "@/lib/server-preferences";
import { publicMetadata, websitePath } from "@/lib/website";
import { websiteCopy } from "@/lib/website-copy";
import HeroPreview from "../hero-preview";
import styles from "../website.module.css";

const valueIcons = ["check", "chat", "code", "heart"] as const;

export async function generateMetadata() {
  const locale = await getLocale();
  const copy = websiteCopy[locale];
  return publicMetadata(copy.aboutSeoTitle, copy.aboutDescription, "/about", locale);
}

export default async function About() {
  const locale = await getLocale();
  const copy = websiteCopy[locale];
  return (
    <article className={styles.about}>
      <header className={styles.masthead}>
        <h1>{copy.aboutTitle}</h1>
        <p>{copy.aboutLead}</p>
        <HeroPreview page="about" locale={locale} alt={copy.aboutPreview} />
      </header>
      <div className={styles.section}>
        <div className={styles.aboutRows}>
          {copy.aboutSections.map(([title, first, second]) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{first}</p>
              <p>{second}</p>
            </section>
          ))}
        </div>
        <section className={styles.aboutValues}>
          <h2>{copy.aboutValuesTitle}</h2>
          <div className={styles.features}>
            {copy.aboutValues.map(([title, body], index) => (
              <article key={title}>
                <span className={styles.featureIcon}><WebsiteIcon name={valueIcons[index]} /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className={styles.aboutAudience}>
          <h2>{copy.aboutAudienceTitle}</h2>
          <p>{copy.aboutAudienceLead}</p>
          <ul>
            {copy.aboutAudience.map(group => <li key={group}>{group}</li>)}
          </ul>
        </section>
        <section className={styles.aboutCommunity}>
          <h2>{copy.aboutCommunityTitle}</h2>
          {copy.aboutCommunity.map(text => <p key={text}>{text}</p>)}
          <div className={styles.aboutLinks}>
            <a className={styles.primary} href="https://github.com/pedimmdi/teamboard">
              <WebsiteIcon name="code" />{copy.aboutGithub}
            </a>
            <Link className={styles.secondary} href={websitePath("/contact", locale)} prefetch={false}>{copy.aboutContact}</Link>
            <Link className={styles.secondary} href={websitePath("/support", locale)} prefetch={false}>{copy.aboutSupport}</Link>
          </div>
        </section>
        <section className={styles.cta}>
          <div>
            <h2>{copy.aboutCta}</h2>
            <p>{copy.aboutCtaDescription}</p>
          </div>
          <PublicStart locale={locale}>{copy.aboutAction}<WebsiteIcon name="arrow" className={styles.arrow} /></PublicStart>
        </section>
      </div>
    </article>
  );
}
