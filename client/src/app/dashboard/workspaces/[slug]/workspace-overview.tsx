"use client";

import { useEffect, useState } from "react";
import Avatar from "@/components/ui/Avatar";
import { getProjects, getWorkspaceMembers } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useWorkspace } from "./workspace-context";
import styles from "./workspace-detail.module.css";

export default function WorkspaceOverview() {
  const { ui, formatDate, formatNumber } = useWorkspaceLocale();
  const { accessToken } = useAuth();
  const workspace = useWorkspace();
  const [counts, setCounts] = useState<{ members?: number; projects?: number }>({});

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    Promise.allSettled([
      getWorkspaceMembers(accessToken, workspace.slug),
      getProjects(accessToken, workspace.slug),
    ]).then(([members, projects]) => {
      if (!cancelled) setCounts({
        members: members.status === "fulfilled" ? members.value.count : undefined,
        projects: projects.status === "fulfilled" ? projects.value.count : undefined,
      });
    });
    return () => { cancelled = true; };
  }, [accessToken, workspace.slug]);

  return (
    <section className={styles.infoCard} aria-label={ui("Workspace overview")}>
      <Avatar className={styles.orgIcon} size={62} src={workspace.avatar} fallback={workspace.name.charAt(0).toUpperCase()} />
      <div>
        <h2><bdi>{workspace.name}</bdi></h2>
        {workspace.role && <span data-role-tone={workspace.role}>{ui(workspace.role)}</span>}
      </div>
      <dl className={styles.details}>
        {counts.members !== undefined && <div><dt>{ui("Members")}</dt><dd>{formatNumber(counts.members)}</dd></div>}
        {counts.projects !== undefined && <div><dt>{ui("Projects")}</dt><dd>{formatNumber(counts.projects)}</dd></div>}
        <div>
          <dt>{ui("Created")}</dt>
          <dd>{formatDate(workspace.created_at, { month: "short", day: "numeric", year: "numeric" })}</dd>
        </div>
      </dl>
    </section>
  );
}
