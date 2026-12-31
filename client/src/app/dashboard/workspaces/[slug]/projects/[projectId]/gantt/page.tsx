"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { shiftDay, today } from "@/components/calendar/calendar-dates";
import { getGantt, type GanttResult, type GanttTask } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { IRAN_TIME_ZONE } from "@/lib/iran-time";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useWorkspace } from "../../../workspace-context";
import { useProjectContext } from "../project-context";
import { barPosition, period, rowHeight, type Bar } from "./gantt-dates";
import DependencyArrows from "./dependency-arrows";
import styles from "./gantt.module.css";

const pageSize = 50;

export default function GanttPage() {
  const { slug } = useWorkspace();
  const { project } = useProjectContext();
  const { accessToken } = useAuth();
  const { ui, locale, calendar, timeZone, formatNumber, formatDate } = useWorkspaceLocale();
  const current = today(timeZone === IRAN_TIME_ZONE);
  const currentISO = current.toISOString().slice(0, 10);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"month" | "week">("month");
  const [showTasks, setShowTasks] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: GanttResult; error?: boolean }>();
  const scroll = useRef<HTMLDivElement>(null);
  const range = useMemo(() => period(new Date(selected ?? currentISO), view, calendar), [selected, currentISO, view, calendar]);
  const { first, next, length, days } = range;
  const query = new URLSearchParams({ start: days[0], end: days[length - 1], page: String(page) }).toString();
  const key = JSON.stringify([slug, project.id, query, revision]);
  const data = result?.key === key ? result.data : undefined;
  const rows = data?.results.flatMap(task => {
    const bar = barPosition(task, first, length);
    return bar ? [{ task, bar: { ...bar, milestone: bar.milestone && !task.checklist_count } }] : [];
  }) ?? [];
  const error = result?.key === key && result.error;
  const totals = data ?? result?.data;
  const progress = totals?.total ? Math.round(totals.completed / totals.total * 100) : 0;
  const taskUrl = `/dashboard/workspaces/${encodeURIComponent(slug)}/projects/${project.id}/tasks?task=`;

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    getGantt(accessToken, slug, project.id, new URLSearchParams(query), controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: true });
    });
    return () => controller.abort();
  }, [accessToken, slug, project.id, query, key]);

  useEffect(() => {
    const container = scroll.current;
    const currentDay = container?.querySelector('time[aria-current="date"]');
    if (!container || !currentDay) return;
    const align = () => {
      const bounds = container.getBoundingClientRect();
      const day = currentDay.getBoundingClientRect();
      const sidebar = container.querySelector("header")?.getBoundingClientRect().width ?? 0;
      const center = bounds.left + (bounds.width + (locale === "fa" ? -sidebar : sidebar)) / 2;
      container.scrollLeft += day.left + day.width / 2 - center;
    };
    const observer = new ResizeObserver(align);
    observer.observe(container);
    return () => observer.disconnect();
  }, [data, currentISO, showTasks, locale]);

  function changePeriod(day: Date) {
    setPage(1);
    setSelected(day.toISOString().slice(0, 10));
  }

  function taskRow({ task, bar }: { task: GanttTask; bar: Bar }) {
    const completion = task.checklist_count ? Math.round(100 * task.checklist_completed / task.checklist_count) : null;
    const percent = completion === null ? "" : `${formatNumber(completion)}%`;
    const start = task.start_date && formatDate(task.start_date, { dateStyle: "medium" });
    const end = task.due_date && formatDate(task.due_date, { dateStyle: "medium" });
    const label = [start && `${ui("Start date")} ${start}`, end && `${ui("Due date")} ${end}`].filter(Boolean).join(" · ");
    const state = ui(task.status === "done" ? "Completed" : "Open");
    const description = [task.title, label, state, percent].filter(Boolean).join(" · ");
    return (
      <div key={task.id} className={styles.row} data-state={task.status}>
        {showTasks && <Link className={styles.taskName} href={taskUrl + task.id} title={description}>
          <bdi>{task.title}</bdi>
          <small>{task.is_default ? ui(task.list_name) : task.list_name}</small>
        </Link>}
        <div className={styles.track}>
          <Link href={taskUrl + task.id} className={styles.bar}
            data-milestone={bar.milestone} data-clipped-start={bar.clippedStart} data-clipped-end={bar.clippedEnd}
            data-label-before={bar.offset + bar.width / 2 >= 50}
            data-checklist={completion !== null}
            style={{ insetInlineStart: `${bar.offset}%`, width: `${bar.width}%`, "--completion": `${completion ?? 0}%` } as React.CSSProperties}
            title={description} aria-label={description}>
            {bar.milestone && <span className={styles.diamond} />}
            {percent && <span className={styles.percent} dir="ltr">{percent}</span>}
            <bdi>{task.status === "done" && "✓ "}{task.title}</bdi>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <section className={styles.gantt} aria-labelledby="gantt-heading">
      <header className={styles.header}>
        <h2 id="gantt-heading">{ui("Gantt chart")}</h2>
        {totals && <div className={styles.progress}>
          <span>{ui("Project progress")}</span>
          <bdi dir="ltr">{formatNumber(totals.completed)}/{formatNumber(totals.total)}</bdi>
          <progress aria-label={ui("Project progress")} max={100} value={progress} />
          <bdi>{formatNumber(progress)}%</bdi>
        </div>}
      </header>
      <div className={styles.controls}>
        <div className={styles.group}>
          {(["week", "month"] as const).map(mode => (
            <button type="button" key={mode} aria-pressed={view === mode} onClick={() => {
              setView(mode);
              setPage(1);
            }}>{ui(mode === "week" ? "Week" : "Month")}</button>
          ))}
        </div>
        <div className={styles.period}>
          <button type="button" dir="ltr" aria-label={ui("Previous period")} onClick={() => changePeriod(shiftDay(first, -1))}>
            {locale === "fa" ? "›" : "‹"}
          </button>
          <h3 aria-live="polite">{view === "month"
            ? formatDate(days[0], { month: "long", year: "numeric" })
            : `${formatDate(days[0], { month: "short", day: "numeric" })} – ${formatDate(days[length - 1], { dateStyle: "medium" })}`}</h3>
          <button type="button" dir="ltr" aria-label={ui("Next period")} onClick={() => changePeriod(next)}>
            {locale === "fa" ? "‹" : "›"}
          </button>
          {!days.includes(currentISO) && <button type="button" onClick={() => changePeriod(current)}>{ui("Today")}</button>}
        </div>
      </div>
      {data && rows.length > 0 && <div className={styles.key}>
        <button type="button" aria-pressed={showTasks} onClick={() => setShowTasks(v => !v)}>
          {ui("Task list")}
        </button>
        <ul className={styles.legend}>
          <li><span className={styles.open} />{ui("Open")}</li>
          <li><span className={styles.done} />{ui("Completed")}</li>
          <li><span className={styles.diamond} />{ui("Single date")}</li>
          {days.includes(currentISO) && <li><span className={styles.today} />{ui("Today")}</li>}
        </ul>
      </div>}
      {error ? <div role="alert" className={styles.empty}>
        {ui("Unable to load the schedule.")}
        <button type="button" onClick={() => retry(n => n + 1)}>{ui("Try again")}</button>
      </div> : !data ? <p className={styles.empty} role="status">{ui("Loading schedule…")}</p> :
      !data.results.length ? <p className={styles.empty}>{ui("No tasks in this period.")}</p> : (
        <div ref={scroll} className={styles.scroll} role="region" aria-label={ui("Gantt chart")} tabIndex={0}>
          <div className={styles.chart} data-view={view} data-list={showTasks}
            data-current={days.includes(currentISO)}
            style={{ "--days": length, "--today": days.indexOf(currentISO), "--row-height": `${rowHeight}px` } as React.CSSProperties}>
            <div className={styles.row}>
              {showTasks && <header className={styles.taskName}>{ui("Task list")}</header>}
              <div className={styles.days}>
                {days.map(day => <time key={day} dateTime={day} aria-current={day === currentISO ? "date" : undefined}
                  title={formatDate(day, { dateStyle: "full" })}>
                  {formatDate(day, { weekday: "narrow" })}<strong>{formatDate(day, { day: "numeric" })}</strong>
                </time>)}
              </div>
            </div>
            {rows.map(taskRow)}
            {data.dependencies.length > 0 && <DependencyArrows rows={rows} dependencies={data.dependencies} rtl={locale === "fa"} />}
          </div>
        </div>
      )}
      {data && data.count > pageSize && <div className={styles.pagination}>
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>{ui("Previous")}</button>
        <bdi dir="ltr">{formatNumber(page)}/{formatNumber(Math.ceil(data.count / pageSize))}</bdi>
        <button type="button" disabled={page * pageSize >= data.count} onClick={() => setPage(page + 1)}>{ui("Next")}</button>
      </div>}
    </section>
  );
}
