import type { Metadata } from "next";

export type WebsiteLocale = "en" | "fa";

export type Post = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  published_at: string;
  updated_at?: string;
  content?: string;
  cover_image?: string | null;
  cover_width?: number | null;
  cover_height?: number | null;
  cover_alt?: string;
  seo_title?: string;
  seo_description?: string;
  has_persian_translation: boolean;
  author_name?: string;
};

export function websitePath(path: string, locale: WebsiteLocale) {
  return locale === "fa" ? `/fa${path === "/" ? "" : path}` : path;
}

export function languageUrls(path: string) {
  return { en: websitePath(path, "en"), fa: websitePath(path, "fa"), "x-default": path };
}

export function jsonLd(value: Record<string, unknown>) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function articleDescription(title: string, excerpt: string, locale: WebsiteLocale) {
  return excerpt.trim() || (locale === "fa"
    ? `${title} را در وبلاگ تیم بورد بخوانید`
    : `Read “${title}” on the TeamBoard blog`);
}

export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

// Only serve images published through the blog. Markdown cannot embed a remote tracker.
const imagePath = /^\/api\/v1\/website\/blog-images\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/$/i;
export function blogImageUrl(path?: string | null) {
  if (!path || !imagePath.test(path)) return null;
  const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  return (api.replace(/\/$/, "") || siteUrl) + path;
}

export function articleMetadata(item: Post, locale: WebsiteLocale) {
  const translated = item.has_persian_translation;
  const contentLocale = locale === "fa" && !translated ? "en" : locale;
  const description = item.seo_description?.trim() || articleDescription(item.title, item.excerpt, contentLocale);
  const path = `/blog/${encodeURIComponent(item.slug)}`;
  const title = item.seo_title?.trim() || item.title;
  const brand = contentLocale === "fa" ? "تیم بورد" : "TeamBoard";
  const metadata = publicMetadata(title, description, path, contentLocale, translated);
  const url = blogImageUrl(item.cover_image);
  const image = url && {
    url, alt: item.cover_alt || item.title,
    width: item.cover_width ?? undefined, height: item.cover_height ?? undefined,
  };
  return {
    ...metadata,
    title: { absolute: /TeamBoard|تیم بورد/.test(title) ? title : `${title} | ${brand}` },
    description,
    robots: contentLocale === locale ? metadata.robots : { index: false, follow: true },
    openGraph: {
      ...metadata.openGraph,
      type: "article" as const,
      authors: [item.author_name || "TeamBoard"],
      publishedTime: item.published_at,
      modifiedTime: item.updated_at,
      ...(image && { images: [image] }),
    },
    twitter: { ...metadata.twitter, ...(image && { images: [image] }) },
  };
}

export function publicMetadata(
  title: string,
  description: string,
  path: string,
  locale: WebsiteLocale,
  hasAlternate = true,
): Metadata {
  const canonical = websitePath(path, locale);
  const page = path.split(/[/?]/)[1] || "home";
  const image = { url: `/brand/${locale}-${page}.png`, width: 1200, height: 630, alt: title };
  return {
    title: { absolute: title },
    description,
    robots: { index: true, follow: true },
    alternates: { canonical, languages: hasAlternate ? languageUrls(path) : undefined },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      siteName: locale === "fa" ? "تیم بورد" : "TeamBoard",
      locale: locale === "fa" ? "fa_IR" : "en_US",
      alternateLocale: hasAlternate ? [locale === "fa" ? "en_US" : "fa_IR"] : undefined,
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [{ url: image.url, alt: image.alt }] },
  };
}
