"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getCalendarTimeline, type CalendarTimelineItem } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { adjacentMonth, dayOfMonth, itemsForDay, monthDays, monthStart, shiftDay, timelineBounds, weekStart } from "./calendar-dates";
import { iranCivilDay, IRAN_TIME_ZONE } from "@/lib/iran-time";
import { useLocale } from "@/lib/preferences";
import EventDialog from "./event-dialog";
import IranClock from "./iran-clock";
import styles from "./calendar.module.css";

function today(iranTime: boolean) {
  const today = new Date();
  if (iranTime) return iranCivilDay(today);
  today.setUTCHours(0, 0, 0, 0);
  return today;
}

export default function CalendarView({ slug, projectId, canCreateEvent = false, canEditEvent = false, canDeleteEvent = false }: {
  slug: string;
  projectId?: string;
  canCreateEvent?: boolean;
  canEditEvent?: boolean;
  canDeleteEvent?: boolean;
}) {
  const { ui, calendar, timeZone, formatDate, formatNumber } = useWorkspaceLocale();
  const { t, locale } = useLocale();
  const { accessToken } = useAuth();
  const iranTime = timeZone === IRAN_TIME_ZONE;
  const [view, setView] = useState<"month" | "week" | "day">("month");
  const [selectedDate, setSelected] = useState<Date | null>(null);
  const currentDay = today(iranTime);
  const selected = selectedDate ?? currentDay;
  const [filter, setFilter] = useState<"all" | "event" | "task" | "meeting" | "deadline">("all");
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState<CalendarTimelineItem | "new" | null>(null);
  const [result, setResult] = useState<{ key: string; items?: CalendarTimelineItem[]; error?: string }>();
  const firstWeekday = calendar === "persian" ? 6 : 1;
  const firstOfMonth = monthStart(selected, calendar);
  const lastOfMonth = adjacentMonth(selected, 1, calendar);
  const firstOfWeek = weekStart(selected, firstWeekday);
  const days = view === "month" ? monthDays(selected, calendar, firstWeekday) : view === "week"
    ? Array.from({ length: 7 }, (_, index) => shiftDay(firstOfWeek, index))
    : [selected];
  const dayLabel = (day: Date) => formatDate(day, { dateStyle: "full", timeZone: "UTC" });
  const monthLabel = formatDate(selected, { month: "long", year: "numeric", timeZone: "UTC" });
  const [start, end] = timelineBounds(days[0], shiftDay(days[days.length - 1], 1), iranTime);
  const key = JSON.stringify([slug, projectId, start, end, revision]);
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    getCalendarTimeline(accessToken, slug, start, end, projectId, controller.signal)
      .then(({ results }) => {
        if (!controller.signal.aborted) setResult({ key, items: results });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const rangeError = error instanceof ApiError ? error.errors?.date_range : undefined;
          setResult({
            key,
            error: (Array.isArray(rangeError) ? rangeError[0] : rangeError)
              || (error instanceof Error ? error.message : "Unable to load the calendar."),
          });
        }
      });
    return () => controller.abort();
  }, [accessToken, slug, projectId, start, end, key]);

  const items = (current?.items ?? []).filter((item) => filter === "all" || item.item_type === filter || item.event_type === filter);
  const workspacePath = `/dashboard/workspaces/${encodeURIComponent(slug)}`;
  function changePeriod(offset: number) {
    if (view !== "month") {
      setSelected(shiftDay(selected, offset * (view === "week" ? 7 : 1)));
      return;
    }
    setSelected(adjacentMonth(selected, offset, calendar));
  }
  function refresh() {
    setRevision((value) => value + 1);
  }

  return (
    <section className={styles.calendar} aria-label={ui("Calendar")}>
      <header className={styles.header}>
        <h2>{ui("Calendar")}</h2>
        <p>{projectId
          ? t("Project events and task due dates", "رویدادها و سررسید کارهای پروژه")
          : t("Workspace events and task due dates", "رویدادها و سررسید کارهای فضای کاری")}</p>
      </header>
      {canCreateEvent && <button className={styles.create} onClick={() => setDialog("new")}>
        <span aria-hidden="true">+</span>{ui("New event")}
      </button>}
      <div className={styles.panel}>
        <div className={styles.toolbar}>
          <h3 aria-live="polite">{view === "day" ? dayLabel(selected) : monthLabel}</h3>
          {iranTime ? <IranClock /> : <span className={styles.clock}>UTC</span>}
          <div className={styles.controls}>
            <button aria-label={ui("Previous {0}", ui(view))} onClick={() => changePeriod(-1)}><span aria-hidden="true">‹</span></button>
            <button onClick={() => setSelected(null)}>{ui("Today")}</button>
            <button aria-label={ui("Next {0}", ui(view))} onClick={() => changePeriod(1)}><span aria-hidden="true">›</span></button>
          </div>
        </div>
        <div className={styles.filters}>
          <select aria-label={ui("View")} value={view} onChange={(event) => setView(event.target.value as typeof view)}>
            <option value="month">{ui("Month")}</option>
            <option value="week">{ui("Week")}</option>
            <option value="day">{ui("Day")}</option>
          </select>
          <select aria-label={ui("Show")} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
            <option value="all">{ui("All items")}</option>
            <option value="event">{ui("Events")}</option>
            <option value="meeting">{ui("Meetings")}</option>
            <option value="deadline">{ui("Deadlines")}</option>
            <option value="task">{ui("Task due dates")}</option>
          </select>
        </div>
        {!current && <p className={styles.notice} role="status">{ui("Loading calendar…")}</p>}
        {current?.error && <div className={styles.notice} role="alert">
          <p>{ui(current.error)}</p><button onClick={refresh}>{ui("Try again")}</button>
        </div>}
        {view !== "day" && <div className={styles.grid} aria-label={view === "month" ? ui("Month days") : ui("Week days")}>
          {days.slice(0, 7).map((day) => <span key={day.toISOString()} className={styles.weekday}>{formatDate(day, { weekday: locale === "fa" ? "narrow" : "short", timeZone: "UTC" })}</span>)}
          {days.map((day) => {
            const dayItems = itemsForDay(items, day, iranTime);
            return <button key={day.toISOString()} className={styles.day}
              aria-label={ui("{0}, {1} items", dayLabel(day), dayItems.length)}
              aria-pressed={+selected === +day}
              aria-current={+currentDay === +day ? "date" : undefined}
              data-outside={view === "month" && (day < firstOfMonth || day >= lastOfMonth)}
              onClick={() => setSelected(day)}>
              <span className={styles.number}>{formatNumber(dayOfMonth(day, calendar))}</span>
              <span className={styles.preview} aria-hidden="true">{dayItems.slice(0, 2).map((item) =>
                <span key={`${item.item_type}-${item.id}`} data-kind={item.event_type ?? item.item_type}>{item.title}</span>,
              )}</span>
              {dayItems.length > 2 && <span className={styles.more} aria-hidden="true">+{formatNumber(dayItems.length - 2)} {ui("more")}</span>}
            </button>;
          })}
        </div>}
      </div>
      <section className={styles.agenda} aria-label={ui("Day agenda")}>
        <h3>{ui("Day agenda")}</h3>
        <p>{formatDate(selected, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
        {current?.items && (() => {
          const dayItems = itemsForDay(items, selected, iranTime);
          return dayItems.length ? <ul>{dayItems.map((item) => (
            <li key={`${item.item_type}-${item.id}`}>
              <span className={styles.kind} data-kind={item.event_type ?? item.item_type}>
                {item.item_type === "task" ? ui("Task due") : ui(item.event_type ?? "event")}
              </span>
              {item.item_type === "task" ? (
                <Link href={`${workspacePath}/projects/${item.project}/tasks?task=${item.id}`}>{item.title}</Link>
              ) : (
                <button onClick={() => setDialog(item)}>{item.title}</button>
              )}
              <time dateTime={item.starts_at}>{item.all_day || item.item_type === "task" ? ui("All day") : formatDate(item.starts_at, { timeStyle: "short", hourCycle: "h23" })}</time>
            </li>
          ))}</ul> : <p>{ui("No items for this day.")}</p>;
        })()}
      </section>
      {dialog && accessToken && (
        <EventDialog token={accessToken} slug={slug} projectId={dialog === "new" ? projectId : dialog.project}
          item={dialog === "new" ? null : dialog} day={selected} iranTime={iranTime} canEditEvent={canEditEvent} canDeleteEvent={canDeleteEvent}
          onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh(); }} />
      )}
    </section>
  );
}
