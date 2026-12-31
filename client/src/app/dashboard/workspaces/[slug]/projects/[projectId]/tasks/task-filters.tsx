"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import AccountDateInput from "@/components/ui/AccountDateInput";
import { useState } from "react";
import type { ProjectMember } from "@/lib/api";
import AssigneePicker from "./assignee-picker";
import TaskDialog from "./task-dialog";
import {
  emptyTaskFilters,
  taskOrderings,
  taskPriorities,
  taskStatuses,
  type TaskFilters,
} from "./task-utils";
import styles from "./tasks.module.css";

const orderingLabels: Record<TaskFilters["ordering"], string> = {
  position: "Manual order",
  due_date: "Due date — soonest first",
  "-due_date": "Due date — latest first",
  title: "Title — A to Z",
  "-title": "Title — Z to A",
  priority: "Priority — low to urgent",
  "-priority": "Priority — urgent to low",
  status: "Status — Open to Completed",
  "-status": "Status — Completed to Open",
};

export function TaskOrderingSelect({ id, value, onChange }: {
  id?: string;
  value: TaskFilters["ordering"];
  onChange: (ordering: TaskFilters["ordering"]) => void;
}) {
  const { ui } = useWorkspaceLocale();
  return (
    <select id={id} aria-label={ui("Sort by")} className={styles.ordering}
      value={value} onChange={event => onChange(event.target.value as TaskFilters["ordering"])}>
      {taskOrderings.map(ordering => (
        <option key={ordering} value={ordering}>{ui(orderingLabels[ordering])}</option>
      ))}
    </select>
  );
}

export default function TaskFiltersDialog({
  filters,
  view,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  onApply,
  onClose,
}: {
  filters: TaskFilters;
  view: "board" | "list";
  members: ProjectMember[];
  membersLoading: boolean;
  membersError: string;
  onRetryMembers: () => void;
  onApply: (filters: TaskFilters, view: "board" | "list") => void;
  onClose: () => void;
}) {
  const { ui } = useWorkspaceLocale();
  const [draft, setDraft] = useState(filters);
  const [mode, setMode] = useState(view);
  return (
    <TaskDialog title={ui("Filters")} onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          onApply(draft, mode);
        }}
      >
        <fieldset className={styles.filterGroup}>
          <legend>{ui("View")}</legend>
          <div className={styles.pills}>
            {(["board", "list"] as const).map((value) => (
              <button
                type="button"
                key={value}
                className={mode === value ? styles.selectedPill : styles.pill}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {value === "board" ? ui("Board") : ui("List")}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.filterGroup}>
          <legend>{ui("Status")}</legend>
          <div className={styles.pills}>
            {taskStatuses.map((status) => (
              <button
                type="button"
                key={status.value}
                className={
                  draft.statuses.includes(status.value)
                    ? styles.selectedPill
                    : styles.pill
                }
                aria-pressed={draft.statuses.includes(status.value)}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    statuses: current.statuses.includes(status.value)
                      ? current.statuses.filter(
                          (value) => value !== status.value,
                        )
                      : [...current.statuses, status.value],
                  }))
                }
              >
                {ui(status.label)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={styles.filterGroup}>
          <legend>{ui("Priority")}</legend>
          <div className={styles.pills}>
            {taskPriorities.map((priority) => (
              <button
                type="button"
                key={priority}
                className={
                  draft.priority === priority
                    ? styles.selectedPill
                    : styles.pill
                }
                aria-pressed={draft.priority === priority}
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    priority: current.priority === priority ? "" : priority,
                  }))
                }
              >
                {ui(priority.charAt(0).toUpperCase() + priority.slice(1))}
              </button>
            ))}
          </div>
        </fieldset>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{ui("Assignee")}</span>
          <AssigneePicker
            filter
            members={members}
            value={draft.assignee}
            onChange={(assignee) =>
              setDraft((current) => ({ ...current, assignee }))
            }
            loading={membersLoading}
            error={membersError}
            onRetry={onRetryMembers}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="task-due-before">{ui("Due before")}</label>
          <AccountDateInput
            id="task-due-before"
            value={draft.dueBefore}
            onValueChange={(value) =>
              setDraft((current) => ({
                ...current,
                dueBefore: value,
              }))
            }
          />
        </div>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={draft.overdue}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                overdue: event.target.checked,
              }))
            }
          />
          {ui("Only overdue tasks")}
        </label>
        <div className={styles.field}>
          <label htmlFor="task-ordering">{ui("Sort by")}</label>
          <TaskOrderingSelect id="task-ordering" value={draft.ordering}
            onChange={ordering => setDraft(current => ({ ...current, ordering }))} />
          {mode === "board" && draft.ordering !== "position" && (
            <p className={styles.hint}>{ui("Choose Manual order to drag cards.")}</p>
          )}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() =>
              setDraft({ ...emptyTaskFilters, search: draft.search })
            }
          >{ui("Clear all")}</button>
          <button className={styles.primaryButton}>{ui("Apply filters")}</button>
        </div>
      </form>
    </TaskDialog>
  );
}
