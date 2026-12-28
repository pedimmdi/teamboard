"use client";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import {
  getWorkspaceDashboard,
  type WorkspaceDashboard,
  type DashboardItem,
} from "@/lib/workspace-dashboard";
import styles from "./overview.module.css";
const sections = [
  ["my_tasks", "My Tasks", "Tasks assigned to you or shared with you"],
  ["follow_up", "Follow Up", "Tasks you follow or created for teammates"],
] as const;
export default function WorkspaceDashboardPage() {
  const { ui, t, formatNumber } = useWorkspaceLocale();
  const { slug } = useParams<{
    slug: string;
  }>();
  const { accessToken, user } = useAuth();
  const [result, setResult] = useState<{
    slug: string;
    data: WorkspaceDashboard;
  } | null>(null);
  const [failure, setFailure] = useState<{
    slug: string;
    message: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getWorkspaceDashboard(accessToken, slug)
      .then((data) => {
        if (!cancelled) {
          setResult({ slug, data });
          setFailure(null);
        }
      })
      .catch(() => {
        if (!cancelled)
          setFailure({
            slug,
            message: "Unable to load this workspace’s dashboard.",
          });
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, slug, retry]);
  const data = result?.slug === slug ? result.data : null;
  const error = failure?.slug === slug ? failure.message : null;
  const base = `/dashboard/workspaces/${encodeURIComponent(slug)}`;
  return (
    <section className={styles.page} aria-label={ui("Workspace dashboard")}>
      <h1>{user?.first_name ? <>{t("Hello, ", "سلام ")}<bdi>{user.first_name}</bdi></> : t("Hello", "سلام")}</h1>
      {error ? (
        <div role="alert" className={styles.card}>
          <p>{ui(error)}</p>
          <button
            onClick={() => {
              setFailure(null);
              setRetry((v) => v + 1);
            }}
          >{ui("Try again")}</button>
        </div>
      ) : !data ? (
        <p role="status" className={styles.card}>{ui("Loading your dashboard…")}</p>
      ) : (
        <>
          <div className={styles.metrics} aria-label={ui("Task summary")}>
            {([
              ["My tasks today", data.today_tasks_count],
              ["Overdue", data.overdue_tasks.count],
              ["Follow up", data.follow_up.count],
              ["Due in 7 days", data.due_soon_tasks.count],
            ] as const).map(([label, count]) => (
              <div className={styles.metric} key={label}>
                <span className={styles.metricIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d={metricPaths[label]} />
                  </svg>
                </span>
                <span>{ui(label)}</span>
                <strong>{formatNumber(count)}</strong>
              </div>
            ))}
          </div>
          <div className={styles.grid}>
            {sections.map(([key, title, description]) => {
              const section = data[key];
              return (
                <article className={styles.card} key={key} aria-label={ui(title)}>
                  <header>
                    <h2>{ui(title)}</h2>
                    <strong className={styles.count}>
                      {formatNumber(section.count)}
                    </strong>
                  </header>
                  <p className={styles.note}>{ui(description)}</p>
                  {section.items.length ? (
                    <ul>
                      {section.items.slice(0, 5).map((item) => (
                        <li key={item.id}>
                          <TaskRow item={item} base={base} followUp={key === "follow_up"} today={data.as_of} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.empty}>{ui("Nothing here right now.")}</p>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

const metricPaths = {
  "My tasks today": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M8 12l3 3 5-6",
  "Overdue": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2",
  "Follow up": "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
  "Due in 7 days": "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4M16 3v4",
};
const priorities = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

function TaskRow({ item, base, followUp, today }: {
  item: DashboardItem;
  base: string;
  followUp: boolean;
  today: string;
}) {
  const { ui, formatDate } = useWorkspaceLocale();
  const late = !!item.due_date && item.due_date < today.slice(0, 10);
  return (
    <Link className={styles.row} data-late={late} href={`${base}/projects/${item.project}/tasks?task=${encodeURIComponent(item.id)}`}>
      {followUp ? (
        <span className={styles.avatar} title={item.assignee_email ?? undefined}>
          {item.assignee_email?.charAt(0).toUpperCase() ?? "–"}
        </span>
      ) : <span className={styles.indicator} />}
      <span className={styles.details}>
        <bdi>{item.title}</bdi>
        <small>
          {!followUp && item.priority && <span data-priority={item.priority}>{ui(priorities[item.priority])}</span>}
          <bdi>{item.project_name}</bdi>
        </small>
      </span>
      {item.due_date && (
        <time dateTime={item.due_date} title={ui("Due {0}", formatDate(item.due_date, { dateStyle: "long" }))}>
          {formatDate(item.due_date, { day: "numeric", month: "short" })}
        </time>
      )}
    </Link>
  );
}
