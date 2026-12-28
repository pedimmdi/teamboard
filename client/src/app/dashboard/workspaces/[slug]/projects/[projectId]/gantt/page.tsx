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
import { barPosition, period } from "./gantt-dates";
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
  const [page, setPage] = useState(1);
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: GanttResult; error?: boolean }>();
  const scroll = useRef<HTMLDivElement>(null);
  const range = useMemo(() => period(new Date(selected ?? currentISO), view, calendar), [selected, currentISO, view, calendar]);
  const { first, next, length, days } = range;
  const query = new URLSearchParams({ start: days[0], end: days[length - 1], page: String(page) }).toString();
  const key = JSON.stringify([slug, project.id, query, revision]);
  const data = result?.key === key ? result.data : undefined;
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
    const daysHeader = currentDay?.parentElement;
    if (!container || !currentDay || !daysHeader) return;
    const align = () => {
      const bounds = container.getBoundingClientRect();
      const header = daysHeader.getBoundingClientRect();
      const day = currentDay.getBoundingClientRect();
      const rtl = getComputedStyle(container).direction === "rtl";
      const visibleWidth = bounds.width - (container.scrollWidth - header.width);
      const center = rtl ? bounds.left + visibleWidth / 2 : bounds.right - visibleWidth / 2;
      container.scrollLeft += day.left + day.width / 2 - center;
    };
    const observer = new ResizeObserver(align);
    observer.observe(container);
    return () => observer.disconnect();
  }, [data, currentISO]);

  function changePeriod(day: Date) {
    setPage(1);
    setSelected(day.toISOString().slice(0, 10));
  }

  function taskRow(task: GanttTask) {
    const bar = barPosition(task, first, length);
    const start = task.start_date && formatDate(task.start_date, { dateStyle: "medium" });
    const end = task.due_date && formatDate(task.due_date, { dateStyle: "medium" });
    const label = [start && `${ui("Start date")} ${start}`, end && `${ui("Due date")} ${end}`].filter(Boolean).join(" · ");
    const state = ui(task.status === "done" ? "Completed" : "Open");
    return (
      <div key={task.id} className={styles.row} data-state={task.status}>
        <div className={styles.task}>
          <Link href={taskUrl + task.id} title={task.title}><bdi>{task.title}</bdi></Link>
          <small><bdi>{task.is_default ? ui(task.list_name) : task.list_name}</bdi> · <bdi>{task.assignee_email}</bdi></small>
        </div>
        {bar ? (
          <div className={styles.track}>
            <Link href={taskUrl + task.id} className={styles.bar}
              data-milestone={bar.milestone} data-clipped-start={bar.clippedStart} data-clipped-end={bar.clippedEnd}
              style={{ insetInlineStart: `${bar.offset}%`, width: `${bar.width}%` }}
              title={`${task.title} · ${label} · ${state}`} aria-label={`${task.title} · ${label} · ${state}`}>
              {bar.milestone ? <span className={styles.diamond} /> : <span>{task.status === "done" && "✓ "}{task.title}</span>}
            </Link>
          </div>
        ) : null}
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
      {error ? <div role="alert" className={styles.empty}>
        {ui("Unable to load the schedule.")}
        <button type="button" onClick={() => retry(n => n + 1)}>{ui("Try again")}</button>
      </div> : !data ? <p className={styles.empty} role="status">{ui("Loading schedule…")}</p> :
      !data.results.length ? <p className={styles.empty}>{ui("No tasks in this period.")}</p> : (
        <div ref={scroll} className={styles.scroll} role="region" aria-label={ui("Gantt chart")} tabIndex={0}>
          <div className={styles.chart} data-view={view}
            data-current={days.includes(currentISO)}
            style={{ "--days": length, "--today": days.indexOf(currentISO) } as React.CSSProperties}>
            <div className={styles.row}>
              <strong className={styles.task}>{ui("Tasks")}</strong>
              <div className={styles.days}>
                {days.map(day => <time key={day} dateTime={day} aria-current={day === currentISO ? "date" : undefined}
                  title={formatDate(day, { dateStyle: "full" })}>
                  {formatDate(day, { weekday: "narrow" })}<strong>{formatDate(day, { day: "numeric" })}</strong>
                </time>)}
              </div>
            </div>
            {data.results.map(taskRow)}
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
