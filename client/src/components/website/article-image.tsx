"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { blogImageUrl, type Post } from "@/lib/website";
import styles from "@/app/(public)/website.module.css";

export function ArticleCover({ item, preview = false, children }: {
  item: Post;
  preview?: boolean;
  children?: ReactNode;
}) {
  const url = blogImageUrl(item.cover_image);
  const [failed, setFailed] = useState<string>();
  if (!url || failed === url) return children ?? null;
  return (
    <Image
      className={preview ? styles.cardCover : styles.articleCover}
      src={url}
      onError={() => setFailed(url)}
      alt={item.cover_alt || item.title}
      width={item.cover_width ?? 1200}
      height={item.cover_height ?? 630}
      loading={preview ? "lazy" : "eager"}
      fetchPriority={preview ? "auto" : "high"}
      unoptimized
    />
  );
}

export function MarkdownImage({ src, alt }: { src?: string | Blob; alt?: string }) {
  const url = typeof src === "string" ? blogImageUrl(src) : null;
  const [failed, setFailed] = useState<string>();
  return url && failed !== url
    ? <Image src={url} onError={() => setFailed(url)} alt={alt ?? ""} width={1200} height={675} unoptimized />
    : <span>{alt}</span>;
}
