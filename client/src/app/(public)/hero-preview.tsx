import { getImageProps } from "next/image";
import type { WebsiteLocale } from "@/lib/website";
import styles from "./website.module.css";

export default function HeroPreview({ page, locale, alt }: {
  page: "home" | "about" | "mcp";
  locale: WebsiteLocale;
  alt: string;
}) {
  const prefix = page === "home" ? "teamboard" : `teamboard-${page}`;
  const source = (size: "desktop" | "mobile") => `/brand/${prefix}-${locale}-${size}.webp?v=2`;
  const { props: { alt: imageAlt, ...imageProps } } = getImageProps({
    src: source("desktop"),
    alt,
    width: 1536,
    height: 896,
    unoptimized: true,
    loading: "eager",
    fetchPriority: "high",
  });
  return (
    <div className={styles.previewStage}>
      <picture className={styles.preview}>
        <source media="(max-width: 640px)" srcSet={source("mobile")} width={900} height={720} />
        <img {...imageProps} alt={imageAlt} />
      </picture>
    </div>
  );
}
