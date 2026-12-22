"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import AccountDateInput from "@/components/ui/AccountDateInput";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, type BoardList, type ProjectMember, type TaskInput } from "@/lib/api";
import AssigneePicker from "./assignee-picker";
import { boardListName, taskPriorities, overdueDays } from "./task-utils";
import styles from "./tasks.module.css";

export default function TaskForm({
  initial,
  lists,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  onSubmit,
  onCancel,
  onBusyChange,
  editing = false,
  metadata,
  deleteAction,
}: {
  initial: TaskInput;
  lists: BoardList[];
  members: ProjectMember[];
  membersLoading: boolean;
  membersError: string;
  onRetryMembers: () => void;
  onSubmit: (input: TaskInput) => Promise<void>;
  onCancel: () => void;
  onBusyChange: (busy: boolean) => void;
  editing?: boolean;
  metadata?: ReactNode;
  deleteAction?: ReactNode;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  const [input, setInput] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const id = useId();
  const days = overdueDays(input.due_date, input.status);
  const changed =
    JSON.stringify({ ...input, title: input.title.trim() }) !==
    JSON.stringify(initial);
  function update<K extends keyof TaskInput>(key: K, value: TaskInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
    setFields((current) => ({ ...current, [key]: "" }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!input.title.trim()) {
      setFields({ title: "Task title cannot be empty." });
      return;
    }
    if (!input.assignee) {
      setFields({ assignee: "Select a project member. Assignee is required." });
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setError("");
    setFields({});
    try {
      await onSubmit({ ...input, title: input.title.trim() });
    } catch (err) {
      const next: Record<string, string> = {};
      if (err instanceof ApiError && err.errors)
        for (const key of Object.keys(input)) {
          const message = err.errors[key];
          if (message)
            next[key] = Array.isArray(message) ? message.join(" ") : message;
        }
      setFields(next);
      if (!Object.keys(next).length)
        setError(err instanceof Error ? err.message : "Unable to save task.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  const fieldError = (key: keyof TaskInput) =>
    fields[key] ? (
      <p id={`${id}-${key}-error`} className={styles.error} role="alert">
        {ui(fields[key] ?? "")}
      </p>
    ) : null;
  const title = (
    <div className={styles.field}>
      <label htmlFor={`${id}-title`}>{ui("Title")}</label>
      <input
        id={`${id}-title`}
        value={input.title}
        maxLength={200}
        placeholder={ui("What needs to be done?")}
        disabled={busy}
        onChange={(event) => update("title", event.target.value)}
        aria-invalid={Boolean(fields.title)}
        aria-describedby={fields.title ? `${id}-title-error` : undefined}
      />
      {fieldError("title")}
    </div>
  );
  const description = (
    <div className={styles.field}>
      <label htmlFor={`${id}-description`}>
        {ui("Description")}{!editing && " " + ui("(optional)")}
      </label>
      <textarea
        id={`${id}-description`}
        value={input.description}
        maxLength={10000}
        disabled={busy}
        placeholder={ui("Add more details…")}
        onChange={(event) => update("description", event.target.value)}
        aria-invalid={Boolean(fields.description)}
        aria-describedby={`${id}-count${fields.description ? ` ${id}-description-error` : ""}`}
      />
      <span className={styles.counter} id={`${id}-count`}>
        {formatNumber(input.description.length)} / {formatNumber(10000)}
      </span>
      {fieldError("description")}
    </div>
  );
  return (
    <form className={styles.form} onSubmit={submit}>
      {error && (
        <p className={styles.alert} role="alert">
          {ui(error)}
        </p>
      )}
      {title}
      {!editing && description}
      <div className={styles.formGrid}>
        <div className={styles.field}>
          <label htmlFor={`${id}-list`}>{ui("Board list")}</label>
          <select
            id={`${id}-list`}
            value={input.board_list}
            disabled={busy}
            required
            onChange={(event) => {
              const list = lists.find((item) => item.id === event.target.value);
              if (!list) return;
              update("board_list", list.id);
              update("status", list.status);
            }}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {boardListName(list, ui)}
              </option>
            ))}
          </select>
          {fieldError("board_list")}
          {fieldError("status")}
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-priority`}>{ui("Priority")}</label>
          <select
            id={`${id}-priority`}
            value={input.priority}
            disabled={busy}
            onChange={(event) =>
              update("priority", event.target.value as TaskInput["priority"])
            }
          >
            {taskPriorities.map((priority) => (
              <option key={priority} value={priority}>
                {ui(priority.charAt(0).toUpperCase() + priority.slice(1))}
              </option>
            ))}
          </select>
          {fieldError("priority")}
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{ui("Assignee (required)")}</span>
          <AssigneePicker
            members={members}
            value={input.assignee === null ? "" : String(input.assignee)}
            onChange={(value) =>
              update("assignee", value ? Number(value) : null)
            }
            disabled={busy}
            loading={membersLoading}
            error={membersError}
            onRetry={onRetryMembers}
          />
          {fieldError("assignee")}
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-due`}>{ui("Due date")}</label>
          <AccountDateInput
            id={`${id}-due`}
            value={input.due_date || ""}
            disabled={busy}
            onValueChange={(value) => update("due_date", value || null)}
            className={days ? styles.overdue : undefined}
            aria-invalid={Boolean(fields.due_date)}
            aria-describedby={days ? `${id}-overdue` : undefined}
          />
          {fieldError("due_date")}
        </div>
      </div>
      {days > 0 && (
        <p className={styles.overdue} id={`${id}-overdue`}>
          {ui("Overdue by")} {formatNumber(days)} {ui(days === 1 ? "day" : "days")}
        </p>
      )}
      {editing && description}
      {metadata}
      <div className={styles.formFooter}>
        {deleteAction}
        <div className={styles.actions}>
          <button
            className={styles.secondaryButton}
            type="button"
            disabled={busy}
            onClick={onCancel}
          >{ui("Cancel")}</button>
          <button
            className={styles.primaryButton}
            disabled={busy || (editing && !changed)}
          >
            {busy ? ui("Saving…") : editing ? ui("Save changes") : ui("Create task")}
          </button>
        </div>
      </div>
    </form>
  );
}
