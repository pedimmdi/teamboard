import Link from "next/link";
import McpUrlCopy from "@/components/website/mcp-url-copy";
import { WebsiteIcon } from "@/components/website/website-icons";
import { getLocale } from "@/lib/server-preferences";
import { chatGptGuide, getMcpPublicUrl, mcpPageCopy, officialMcpUrl } from "@/lib/mcp-public";
import { publicMetadata, websitePath } from "@/lib/website";
import HeroPreview from "../hero-preview";
import styles from "../website.module.css";

export async function generateMetadata() {
  const locale = await getLocale();
  const copy = mcpPageCopy[locale];
  return publicMetadata(copy.seoTitle, copy.description, "/mcp", locale);
}

export default async function McpPage() {
  const locale = await getLocale();
  const copy = mcpPageCopy[locale];
  const number = new Intl.NumberFormat(locale);
  const url = process.env.TEAMBOARD_MCP_UI === "1" ? getMcpPublicUrl(process.env.TEAMBOARD_MCP_PUBLIC_URL) : null;
  return (
    <article>
      <header className={styles.masthead}>
        <div>
          <h1>{copy.title}</h1>
          <p>{copy.lead}</p>
          <HeroPreview page="mcp" locale={locale} alt={copy.preview} />
          <div className={styles.mcpActions}>
            <Link className={styles.primary} href="#setup">{copy.seeSetup}</Link>
            <Link className={styles.secondary} href={chatGptGuide}>{copy.developerGuide}</Link>
          </div>
        </div>
      </header>

      <div className={styles.mcpBody}>
        <section className={styles.mcpCard} aria-labelledby="mcp-address">
          <h2 id="mcp-address">{url ? copy.serverUrl : locale === "fa" ? "وضعیت اتصال" : "Connection status"}</h2>
          <p>{url ? copy.endpointDescription : locale === "fa" ? "اتصال MCP در این نسخه هنوز فعال نیست" : "MCP connections are awaiting activation on this deployment"}</p>
          {url && <McpUrlCopy url={url} labels={copy.copy} />}
        </section>

        <section className={styles.mcpGroup} aria-labelledby="mcp-prompts">
          <h2 id="mcp-prompts">{copy.promptsTitle}</h2>
          <p>{copy.promptsDescription}</p>
          <div className={styles.prompts}>
            {copy.prompts.map(({ question, caption, capability, icon }) => (
              <div className={styles.mcpCard} key={caption}>
                <h3><span className={styles.featureIcon}><WebsiteIcon name={icon} /></span>{caption}</h3>
                <p>{capability}</p>
                <blockquote>{question}</blockquote>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.setup} aria-labelledby="setup">
          <h2 id="setup">{copy.setupTitle}</h2>
          <ol>{copy.setupSteps.map((step, index) => (
            <li key={step}>
              <span aria-hidden="true">{number.format(index + 1)}</span>
              <div>{step}{index === 1 && <code dir="ltr">{officialMcpUrl}</code>}</div>
            </li>
          ))}</ol>
          <p>{copy.developerNote}</p>
          <Link className={styles.primary} href="https://chatgpt.com/plugins">
            {copy.openChatGpt}<WebsiteIcon name="arrow" className={styles.arrow} />
          </Link>
        </section>

        <section className={styles.mcpCard} aria-labelledby="mcp-use">
          <h2 id="mcp-use">{copy.useTitle}</h2>
          <p>{copy.useDescription}</p>
          <blockquote><bdi dir="ltr">@TeamBoard</bdi> {copy.useExample}</blockquote>
        </section>

        <div className={styles.mcpGrid}>
          <section className={styles.mcpCard}>
            <h2>{copy.securityTitle}</h2>
            <p>{copy.security}</p>
            <Link href={websitePath("/privacy", locale)}>{copy.privacy}</Link>
          </section>
          <section className={styles.mcpCard}>
            <h2>{copy.disconnectTitle}</h2>
            <p>{copy.disconnect}</p>
            {url && <Link href="/dashboard/security/ai">{copy.manage}</Link>}
          </section>
        </div>

      </div>
    </article>
  );
}
