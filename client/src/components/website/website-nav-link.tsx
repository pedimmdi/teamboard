"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function WebsiteNavLink({ href, children }: { href: string; children: string }) {
  const path = usePathname();
  const current = path === href ? "page" : path.startsWith(href + "/") ? "location" : undefined;
  return <Link href={href} prefetch={false} aria-current={current}>{children}</Link>;
}
