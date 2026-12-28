"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { WebsiteLocale } from "@/lib/website";

const Discussion = lazy(() => import("./article-discussion"));

export default function LazyDiscussion(props: { slug: string; locale: WebsiteLocale }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (location.hash === "#comments" || !window.IntersectionObserver) {
      const timer = window.setTimeout(() => setVisible(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "600px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const placeholder = <div ref={ref} id="comments" style={{ minHeight: 160 }} />;
  return visible ? <Suspense fallback={placeholder}><Discussion {...props} /></Suspense> : placeholder;
}
