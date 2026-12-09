import Link from "next/link";
import McpUrlCopy from "@/components/website/mcp-url-copy";
import { WebsiteIcon } from "@/components/website/website-icons";
import { getLocale } from "@/lib/server-preferences";
import { chatGptGuide, getMcpPublicUrl, mcpPageCopy, officialMcpUrl } from "@/lib/mcp-public";
import { publicMetadata, websitePath } from "@/lib/website";
import styles from "../website.module.css";

export async function generateMetadata() {
  const locale = await getLocale();
  const copy = mcpPageCopy[locale];
  return publicMetadata(copy.title, copy.description, "/mcp", locale);
}

export default async function McpPage() {
  const locale = await getLocale();
  const copy = mcpPageCopy[locale];
  const url = process.env.TEAMBOARD_MCP_UI === "1" ? getMcpPublicUrl(process.env.TEAMBOARD_MCP_PUBLIC_URL) : null;
  return (
    <article>
      <header className={styles.masthead}>
        <div>
          <h1>{copy.title}</h1>
          <p>{copy.lead}</p>
          <div className={styles.mcpActions}>
            <Link className={styles.primary} href="#setup">{copy.seeSetup}</Link>
            <Link className={styles.secondary} href={chatGptGuide}>{copy.developerGuide}</Link>
          </div>
        </div>
      </header>

      <div className={styles.section}>
        <section className={styles.mcpCard} aria-labelledby="mcp-address">
          <h2 id="mcp-address">{url ? copy.serverUrl : locale === "fa" ? "وضعیت اتصال" : "Connection status"}</h2>
          <p>{url ? copy.endpointDescription : locale === "fa" ? "اتصال MCP در این استقرار هنوز فعال نشده است." : "MCP connections are awaiting activation on this deployment."}</p>
          {url && <McpUrlCopy url={url} labels={copy.copy} />}
        </section>

        <section className={styles.mcpGroup} aria-labelledby="mcp-prompts">
          <h2 id="mcp-prompts">{copy.promptsTitle}</h2>
          <p>{copy.promptsDescription}</p>
          <div className={styles.mcpGrid}>
            {copy.prompts.map(({ question, caption, capability, icon }) => (
              <div className={styles.mcpCard} key={caption}>
                <span className={styles.featureIcon}><WebsiteIcon name={icon} /></span>
                <h3>{caption}</h3>
                <p>{capability}</p>
                <p><q>{question}</q></p>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.mcpGroup} aria-labelledby="setup">
          <h2 id="setup">{copy.setupTitle}</h2>
          <div className={styles.mcpCard}>
            <ol>{copy.setupSteps.map((step, index) => (
              <li key={step}>{step}{index === 1 && <p><code dir="ltr">{officialMcpUrl}</code></p>}</li>
            ))}</ol>
            <p>{copy.developerNote}</p>
            <Link href="https://chatgpt.com/plugins">{copy.openChatGpt}</Link>
          </div>
        </section>

        <section className={styles.mcpCard} aria-labelledby="mcp-use">
          <h2 id="mcp-use">{copy.useTitle}</h2>
          <p>{copy.useDescription}</p>
          <p><q><bdi dir="ltr">@TeamBoard</bdi> {copy.useExample}</q></p>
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
