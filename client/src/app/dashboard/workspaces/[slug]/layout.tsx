"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useEffect, useState, type ReactNode } from "react";
import { useParams, usePathname } from "next/navigation";
import Link from "next/link";
import { WorkspaceProvider } from "./workspace-context";

import { ApiError, getWorkspace, type Workspace } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import styles from "./workspace-layout.module.css";

type Props = {
  children: ReactNode;
};

export default function WorkspaceLayout({ children }: Props) {
  const { ui } = useWorkspaceLocale();
  const { slug } = useParams<{ slug: string }>();
  const pathname = usePathname();
  const isProjects = pathname === `/dashboard/workspaces/${encodeURIComponent(slug)}/dashboard` || pathname.startsWith(
    `/dashboard/workspaces/${encodeURIComponent(slug)}/projects`,
  );
  const { accessToken } = useAuth();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!accessToken || !slug) return;

    let cancelled = false;

    async function loadWorkspace() {
      setIsLoading(true);
      setError(null);
      setWorkspace(null);

      try {
        const data = await getWorkspace(accessToken!, slug);

        if (!cancelled) {
          setWorkspace(data);
        }
      } catch (err) {
        if (cancelled) return;

        if (err instanceof ApiError && [403, 404].includes(err.status)) {
          setError("Workspace not found or access denied.");
        } else {
          setError("Unable to load workspace.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadWorkspace();

    return () => {
      cancelled = true;
    };
  }, [accessToken, slug, reloadKey]);

  return (
    <div className={isProjects ? undefined : styles.page}>
      <div className={isProjects ? undefined : styles.content}>
        {isLoading ? (
          <div role="status" className={styles.statusCard}>{ui("Loading workspace...")}</div>
        ) : error ? (
          <div className={styles.statusCard} role="alert">
            <p className={styles.error}>{ui(error)}</p>
            <button
              type="button"
              className={styles.retryButton}
              onClick={() => setReloadKey((value) => value + 1)}
            >{ui("Try again")}</button>
            <Link className={styles.retryButton} href="/dashboard/workspaces">{ui("Back to workspaces")}</Link>
          </div>
        ) : workspace ? (
            <WorkspaceProvider
              workspace={workspace}
              updateWorkspace={setWorkspace}
            >
              <div key={workspace.slug} className={styles.pageContent}>
                {children}
              </div>
            </WorkspaceProvider>
        ) : (
          <div className={styles.statusCard}>{ui("Workspace information is unavailable.")}</div>
        )}
      </div>
    </div>
  );
}
