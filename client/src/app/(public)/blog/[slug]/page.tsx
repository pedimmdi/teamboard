import { headers } from "next/headers";
import { cache } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import ArticleDate from "@/components/website/article-date";
import PostList from "@/components/website/post-list";
import ArticleDiscussion from "@/components/website/lazy-discussion";
import { ArticleCover, MarkdownImage } from "@/components/website/article-image";
import { notFound } from "next/navigation";
import { WebsiteIcon } from "@/components/website/website-icons";
import { getLocale } from "@/lib/server-preferences";
import { articleMetadata, blogImageUrl, jsonLd, siteUrl, websitePath } from "@/lib/website";
import { post, posts } from "@/lib/website-data";
import { websiteCopy } from "@/lib/website-copy";
import styles from "../../website.module.css";

const read = cache(post);

type MarkdownNode = { type: string; depth?: number; children?: MarkdownNode[] };

function normalizeHeadings() {
  return (tree: MarkdownNode) => {
    let previous = 1;
    function visit(node: MarkdownNode) {
      if (node.type === "heading" && node.depth) {
        node.depth = Math.min(Math.max(2, node.depth), previous + 1);
        previous = node.depth;
      }
      node.children?.forEach(visit);
    }
    visit(tree);
  };
}
type ArticleProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: ArticleProps) {
  const [locale, { slug }] = await Promise.all([getLocale(), params]);
  try {
    return articleMetadata(await read(slug, locale), locale);
  } catch {
    return { title: websiteCopy[locale].articleUnavailable, robots: { index: false } };
  }
}

export default async function Article({ params }: ArticleProps) {
  const [locale, { slug }] = await Promise.all([getLocale(), params]);
  const copy = websiteCopy[locale];
  const item = await read(slug, locale).catch((error: Error) => {
    if (error.message === "404") notFound();
    throw error;
  });
  const fallback = locale === "fa" && !item.has_persian_translation;
  const contentLocale = fallback ? "en" : locale;
  const articleUrl = siteUrl + websitePath(`/blog/${encodeURIComponent(item.slug)}`, contentLocale);
  const blogUrl = websitePath("/blog", locale);
  const author = item.author_name?.trim();
  const related = await posts(1, 4, contentLocale).then(
    data => data.results.filter(post => post.id !== item.id).slice(0, 3),
    () => [],
  );
  return (
    <article className={styles.document}>
      {!fallback && (
        <script
          nonce={(await headers()).get("x-nonce") ?? undefined}
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "BlogPosting",
                  headline: item.title,
                  description: articleMetadata(item, locale).description,
                  image: blogImageUrl(item.cover_image) ?? siteUrl + `/brand/${contentLocale}-blog.png`,
                  author: author ? { "@type": "Person", name: author } : { "@type": "Organization", name: "TeamBoard", url: siteUrl },
                  datePublished: item.published_at,
                  dateModified: item.updated_at,
                  mainEntityOfPage: articleUrl,
                  inLanguage: contentLocale,
                  publisher: { "@type": "Organization", name: "TeamBoard", url: siteUrl },
                },
                {
                  "@type": "BreadcrumbList",
                  itemListElement: [
                    { "@type": "ListItem", position: 1, name: copy.blog, item: siteUrl + blogUrl },
                    { "@type": "ListItem", position: 2, name: item.title, item: articleUrl },
                  ],
                },
              ],
            }),
          }}
        />
      )}
      {fallback && <p className={styles.notice}>{copy.noTranslation}</p>}
      <div lang={contentLocale} dir={contentLocale === "fa" ? "rtl" : "ltr"}>
        <header className={styles.documentHeading}>
          <h1>{item.title}</h1>
          <div className={styles.articleDate}>
            <WebsiteIcon name="calendar" width="16" height="16" />
            <ArticleDate value={item.published_at} language={contentLocale} />
          </div>
          <p>{author || (contentLocale === "fa" ? "تیم بورد" : "TeamBoard")}
            {item.updated_at && item.updated_at !== item.published_at && <> · {contentLocale === "fa" ? "به‌روزرسانی" : "Updated"} <ArticleDate value={item.updated_at} language={contentLocale} /></>}
          </p>
          {item.excerpt && <p>{item.excerpt}</p>}
        </header>
        <ArticleCover item={item}>
          <div className={styles.illustration} aria-hidden="true">
            {websiteCopy[contentLocale].previewStatuses.map((status, index) => (
              <div key={status}>{status}<i />{index === 1 && <i />}</div>
            ))}
          </div>
        </ArticleCover>
        <div className={styles.markdown}>
          <Markdown skipHtml remarkPlugins={[normalizeHeadings]} components={{ img: MarkdownImage }}>{item.content ?? ""}</Markdown>
        </div>
        {related.length > 0 && <section className={styles.relatedPosts} aria-labelledby="related-posts">
          <h2 id="related-posts">{websiteCopy[contentLocale].moreFromBlog}</h2>
          <PostList items={related} locale={contentLocale} headingLevel={3} compact />
        </section>}
      </div>
      <ArticleDiscussion slug={item.slug} locale={locale} />
      <Link className={styles.textLink} href={blogUrl}><WebsiteIcon name="arrow" className={styles.directionBack} />{copy.backToBlog}</Link>
    </article>
  );
}
