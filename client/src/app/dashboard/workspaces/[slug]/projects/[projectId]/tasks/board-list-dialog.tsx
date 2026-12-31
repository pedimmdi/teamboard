"use client";

import { useState, type FormEvent } from "react";
import {
  ApiError,
  createBoardList,
  createBoardLists,
  deleteBoardList,
  moveBoardList,
  renameBoardList,
  type BoardList,
} from "@/lib/api";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import TaskDialog from "./task-dialog";
import { boardListName, listMoveTarget } from "./task-utils";
import styles from "./tasks.module.css";

const positions = ["First list", "Second list", "Third list", "Fourth list", "Fifth list", "Sixth list", "Seventh list"];
const groups: Record<string, string[]> = {
  Custom: [],
  Workflow: ["To Do", "In Progress", "In Review", "Done"],
  "Days of the week": ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  "Project phases": ["Planning", "Design", "Development", "Testing", "Release"],
};

export default function BoardListDialog({
  token, slug, projectId, list, lists, onClose, onSaved,
}: {
  token: string;
  slug: string;
  projectId: string;
  list: BoardList | null;
  lists: BoardList[];
  onClose: () => void;
  onSaved: (list: BoardList | null) => void;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  const original = list ? boardListName(list, ui) : "";
  const [name, setName] = useState(original);
  const [target, setTarget] = useState(list?.id ?? "");
  const [group, setGroup] = useState("Custom");
  const names = groups[group].map(label => ui(label));
  const before = list ? listMoveTarget(lists, list.id, target) : undefined;
  const renamed = name.trim() !== original;
  const valid = names.length > 0 || (name.trim() !== "" && (renamed || before !== undefined));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || (!confirming && !valid)) return;
    setError("");
    setBusy(true);
    try {
      if (confirming && list) {
        await deleteBoardList(token, slug, projectId, list.id);
        onSaved(null);
      } else if (list && before !== undefined) {
        const ordered = await moveBoardList(token, slug, projectId, list.id, before, renamed ? name.trim() : undefined);
        onSaved(ordered.find(item => item.id === list.id) ?? null);
      } else if (list) {
        onSaved(await renameBoardList(token, slug, projectId, list.id, name.trim()));
      } else if (names.length) {
        const created = await createBoardLists(token, slug, projectId, names);
        onSaved(created[0]);
      } else {
        onSaved(await createBoardList(token, slug, projectId, { name: name.trim() }));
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
            {!list && (
              <fieldset className={styles.listGroups} disabled={busy}>
                <legend>{ui("List group")}</legend>
                {Object.entries(groups).map(([key, labels]) => (
                  <label key={key}>
                    <input type="radio" name="list-group" value={key} checked={group === key}
                      aria-label={ui(key)} onChange={() => setGroup(key)} />
                    <span>{ui(key)}</span>
                    <small>{labels.length ? ui("{0} lists", formatNumber(labels.length)) : ui("One list")}</small>
                  </label>
                ))}
              </fieldset>
            )}
            {names.length ? (
              <ol className={styles.groupPreview} aria-label={ui(group)}>
                {names.map(label => <li key={label}>{label}</li>)}
              </ol>
            ) : (
              <div className={styles.listFields}>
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
                {list && <div className={styles.field}>
                  <label htmlFor="list-position">{ui("List position")}</label>
                  <select id="list-position" value={target} disabled={busy || lists.length < 2}
                    onChange={event => setTarget(event.target.value)}>
                    {lists.map((item, index) => (
                      <option value={item.id} key={item.id}>{ui(positions[index] ?? "List {0}", index + 1)}</option>
                    ))}
                  </select>
                </div>}
              </div>
            )}
          </>
        )}
        <div className={list && !confirming ? styles.listActions : styles.actions}>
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
            disabled={busy || (!confirming && !valid)}
          >
            {confirming ? ui("Delete list") : list ? ui("Save changes") :
              names.length ? ui("Create {0} lists", formatNumber(names.length)) : ui("Create list")}
          </button>
        </div>
      </form>
    </TaskDialog>
  );
}
