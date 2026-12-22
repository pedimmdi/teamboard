"use client";

import { useState, type FormEvent } from "react";
import {
  ApiError,
  createBoardList,
  deleteBoardList,
  renameBoardList,
  type BoardList,
  type TaskStatus,
} from "@/lib/api";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import TaskDialog from "./task-dialog";
import { boardListName, taskStatuses } from "./task-utils";
import styles from "./tasks.module.css";

export default function BoardListDialog({
  token, slug, projectId, list, onClose, onSaved,
}: {
  token: string;
  slug: string;
  projectId: string;
  list: BoardList | null;
  onClose: () => void;
  onSaved: (list: BoardList | null) => void;
}) {
  const { ui } = useWorkspaceLocale();
  const original = list ? boardListName(list, ui) : "";
  const [name, setName] = useState(original);
  const [status, setStatus] = useState<TaskStatus>(list?.status ?? "todo");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || (!confirming && !name.trim())) return;
    setError("");
    setBusy(true);
    try {
      if (confirming && list) {
        await deleteBoardList(token, slug, projectId, list.id);
        onSaved(null);
      } else if (list) {
        onSaved(await renameBoardList(token, slug, projectId, list.id, name.trim()));
      } else {
        onSaved(await createBoardList(token, slug, projectId, { name: name.trim(), status }));
      }
    } catch (err) {
      const field = err instanceof ApiError && err.errors ? Object.values(err.errors).flat()[0] : "";
      setError(confirming && err instanceof ApiError && [400, 409].includes(err.status)
        ? "Move all tasks out of this list before deleting it"
        : field || (err instanceof Error ? err.message : "Unable to update the board"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <TaskDialog
      title={confirming ? ui("Delete this list?") : list ? ui("Edit list") : ui("Add list")}
      description={confirming ? original : undefined}
      busy={busy}
      onClose={onClose}
    >
      <form className={styles.form} onSubmit={submit}>
        {error && <p className={styles.alert} role="alert">{ui(error)}</p>}
        {!confirming && (
          <>
            <div className={styles.field}>
              <label htmlFor="board-list-name">{ui("List name")}</label>
              <input
                id="board-list-name"
                value={name}
                maxLength={100}
                required
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            {!list && (
              <>
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>{ui("Suggested names")}</span>
                  <div className={styles.chips}>
                    {taskStatuses.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        className={styles.chip}
                        disabled={busy}
                        onClick={() => {
                          setName(ui(item.label));
                          setStatus(item.value);
                        }}
                      >
                        <span className={`${styles.dot} ${styles[item.value]}`} />
                        {ui(item.label)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.field}>
                  <label htmlFor="board-list-status">{ui("Task status")}</label>
                  <select
                    id="board-list-status"
                    disabled={busy}
                    value={status}
                    aria-describedby="board-status-hint"
                    onChange={(event) => setStatus(event.target.value as TaskStatus)}
                  >
                    {taskStatuses.map((item) => (
                      <option key={item.value} value={item.value}>{ui(item.label)}</option>
                    ))}
                  </select>
                  <small id="board-status-hint" className={styles.hint}>
                    {ui("Tasks in this list use this status in filters and reports")}
                  </small>
                </div>
              </>
            )}
          </>
        )}
        <div className={styles.actions}>
          {list && !confirming && (
            <button type="button" className={styles.removeAction} disabled={busy}
              onClick={() => { setError(""); setConfirming(true); }}>
              {ui("Delete list")}
            </button>
          )}
          <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={busy}>
            {ui("Cancel")}
          </button>
          <button type="submit"
            className={confirming ? styles.dangerButton : styles.primaryButton}
            disabled={busy || (!confirming && (!name.trim() || name.trim() === original))}
          >
            {confirming ? ui("Delete list") : list ? ui("Save changes") : ui("Create list")}
          </button>
        </div>
      </form>
    </TaskDialog>
  );
}
