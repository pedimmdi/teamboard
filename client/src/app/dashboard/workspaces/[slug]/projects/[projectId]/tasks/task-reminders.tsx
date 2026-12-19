"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import {useEffect, useId, useRef, useState, type FormEvent} from "react";
import {getTaskReminders, saveTaskReminder, cancelTaskReminder, ApiError, type TaskReminder, type Task, type ReminderInput} from "@/lib/api";
import {useTransientMessage} from "@/hooks/use-transient-message";
import AccountDateInput from "@/components/ui/AccountDateInput";
import { useLocale } from "@/lib/preferences";
import {reminderLocalInput, futureReminderTime} from "./reminder-utils";
import styles from "./reminders.module.css";

function errorText(error: unknown) {
  return error instanceof ApiError && error.errors ? Object.values(error.errors).flat().join(" ") : error instanceof Error ? error.message : "Unable to manage reminders.";
}
export default function TaskReminders({token, slug, projectId, task, onBusyChange}: {
  token: string; slug: string; projectId: string; task: Task; onBusyChange: (busy: boolean) => void;
}) {
  const { ui, timeZone, formatDate, formatNumber } = useWorkspaceLocale();
  const { t } = useLocale();
  const [rows, setRows] = useState<TaskReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useTransientMessage<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<TaskReminder | null>(null);
  const [form, setForm] = useState(false);
  const [kind, setKind] = useState<"absolute" | "relative">("absolute");
  const zone = kind === "relative" && editing?.kind === "relative" ? editing.timezone : timeZone;
  const [date, setDate] = useState("");
  const [days, setDays] = useState(0);
  const [clock, setClock] = useState("09:00");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const id = useId();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const result = await getTaskReminders(token, slug, projectId, task.id, page, controller.signal);
        if (!controller.signal.aborted) {setRows((current) => page === 1 ? result.results : [...new Map([...current, ...result.results].map((row) => [row.id, row])).values()]); setHasMore(Boolean(result.next)); setError("");}
      } catch (error) {if (!controller.signal.aborted) setError(errorText(error));}
      finally {if (!controller.signal.aborted) setLoading(false);}
    }
    void load();
    return () => controller.abort();
  }, [token, slug, projectId, task.id, task.updated_at, task.due_date, page, revision]);
  const active = rows.filter((row) => ["pending", "disabled", "invalid", "failed"].includes(row.status)).length;
  function open(row?: TaskReminder) {
    setEditing(row ?? null); setForm(true); setError("");
    setKind(row?.kind ?? "absolute");
    setDate(row?.run_at ? reminderLocalInput(row.run_at, timeZone) : "");
    setDays(row?.days_before ?? 0); setClock(row?.local_time?.slice(0, 5) ?? "09:00");
  }
  async function action(work: () => Promise<unknown>, message: string) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); onBusyChange(true); setError(""); setSuccess(null);
    try {await work(); setSuccess(message); setForm(false); setPage(1); setRevision((value) => value + 1);}
    catch (error) {setError(errorText(error));}
    finally {busyRef.current = false; setBusy(false); onBusyChange(false);}
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    let input: ReminderInput;
    if (kind === "absolute") {
      try {
        const iso = futureReminderTime(date, zone);
        input = {kind, timezone: zone, run_at: iso};
      } catch (error) {setError(errorText(error)); return;}
    } else input = {kind, timezone: zone, days_before: days, local_time: clock};
    await action(() => saveTaskReminder(token, slug, projectId, task.id, input, editing?.id), editing ? "Reminder updated." : "Reminder created.");
  }
  function time(row: TaskReminder) {
    if (!row.run_at) return ui("Waiting for a due date");
    return formatDate(row.run_at, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
  }
  return <section className={styles.section} aria-label={ui("Reminders")}>
    <header>
      <h3>{ui("Reminders")}</h3>
      {!form && <button type="button" className={styles.newReminder} aria-label={ui("New reminder")}
        disabled={busy || loading || active >= 3 || task.status === "done"} onClick={() => open()}>
        <span aria-hidden="true">+</span>{t("New", "جدید")}
      </button>}
      <span>{ui("Private to you · up to 3 active")}</span>
    </header>
    {loading && <p role="status">{ui("Loading reminders…")}</p>}
    {error && <div role="alert">
      <p>{ui(error)}</p>
      <button type="button" disabled={busy} onClick={() => setRevision((value) => value + 1)}>{ui("Retry reminders")}</button>
    </div>}
    {success && <p role="status">{ui(success)}</p>}
    {!loading && !rows.length && !form && <p>{ui("No reminders yet. Schedule a private notification for this task.")}</p>}
    <ul>{rows.map((row) => <li key={row.id}>
      <strong title={timeZone}>{time(row)}</strong>
      <span className={styles.status} data-status={row.status}>{ui(row.status.charAt(0).toUpperCase() + row.status.slice(1))}</span>
      <small>{row.kind === "relative"
        ? ui("{0} day(s) before due date at {1}", row.days_before, row.local_time?.slice(0,5))
        : ui("Fixed time")} · <bdi>{row.kind === "relative" ? row.timezone : timeZone}</bdi></small>
      {row.status === "invalid" && <p>{ui("Choose another time. The due date changed or the local time is invalid.")}</p>}
      {row.status === "failed" && <p>{ui("Delivery will retry automatically. You can also reschedule.")}</p>}
      {["pending", "disabled", "invalid", "failed"].includes(row.status) && <div className={styles.actions}>
        <button type="button" aria-label={ui("Edit reminder")} disabled={busy} onClick={() => open(row)}>{t("Edit", "ویرایش")}</button>
        <span aria-hidden="true">·</span>
        <button type="button" aria-label={ui("Cancel reminder")} disabled={busy}
          onClick={() => void action(() => cancelTaskReminder(token, slug, projectId, task.id, row.id), "Reminder cancelled.")}>
          {t("Cancel", "لغو")}
        </button>
      </div>}
    </li>)}</ul>
    {hasMore && <button type="button" disabled={busy} onClick={() => setPage((value) => value + 1)}>{ui("Load more reminders")}</button>}
    {task.status === "done" && <p>{ui("Reopen this task to schedule a new reminder.")}</p>}
    {form && <form onSubmit={submit} className={styles.form}>
      <h4>{editing ? ui("Edit reminder") : ui("New reminder")}</h4>
      <label htmlFor={id+"kind"}>{ui("Reminder type")}</label>
      <select id={id+"kind"} disabled={busy} value={kind} onChange={(event) => setKind(event.target.value as "absolute" | "relative")}>
        <option value="absolute">{ui("Fixed date and time")}</option>
        <option value="relative" disabled={!task.due_date}>{ui("Relative to due date")}</option>
      </select>
      <small>{t("Schedule time zone", "منطقهٔ زمانی یادآور")} <bdi>{zone}</bdi></small>
      {kind === "absolute" ? <>
        <label htmlFor={id+"date"}>{ui("Reminder date and time")}</label>
        <AccountDateInput id={id+"date"} timed required disabled={busy} value={date} onValueChange={setDate}/>
      </> : <>
        <div className={styles.times}>
          <div>
            <label htmlFor={id+"preset"}>{ui("Due date preset")}</label>
            <select id={id+"preset"} value={days} disabled={busy} onChange={(event) => setDays(Number(event.target.value))}>
              {Array.from({ length: 366 }, (_, n) =>
                <option key={n} value={n}>{n === 0 ? ui("On the due date") : n === 1 ? ui("One day before")
                  : n === 3 ? ui("Three days before") : n === 7 ? ui("One week before")
                  : formatNumber(n) + " " + ui("days before")}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={id+"clock"}>{ui("Local reminder time")}</label>
            <AccountDateInput id={id+"clock"} timeOnly required disabled={busy} value={clock} onValueChange={setClock}/>
          </div>
        </div>
        <small>{ui("Due dates have no deadline hour. Default: 09:00 in the selected timezone. Invalid or ambiguous DST times must be changed.")}</small>
      </>}
      <footer>
        <button type="button" aria-label={ui("Close reminder form")} disabled={busy} onClick={() => setForm(false)}>{ui("Cancel")}</button>
        <button disabled={busy}>{busy ? ui("Saving…") : editing ? ui("Save reminder") : ui("Create reminder")}</button>
      </footer>
    </form>}
  </section>;
}
