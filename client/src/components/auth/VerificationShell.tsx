
"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { PreferencesControls } from "@/components/preferences-controls";
import BrandWordmark from "@/components/ui/BrandWordmark";
import { useLocale } from "@/lib/preferences";
import styles from "./VerificationShell.module.css";

type VerificationShellProps = {
  children: ReactNode;
};

export default function VerificationShell({
  children,
}: VerificationShellProps) {
  const { locale } = useLocale();
  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <Link href={locale === "fa" ? "/fa" : "/"} className={styles.brand}>
            <BrandWordmark locale={locale} />
          </Link>
          <PreferencesControls compact />
        </header>

        <section className={styles.card}>{children}</section>

      </div>
    </main>
  );
}
