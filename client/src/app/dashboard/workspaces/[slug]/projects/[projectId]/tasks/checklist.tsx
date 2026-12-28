import { useId, useRef, useState } from "react";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import type { ChecklistItem } from "@/lib/api";
import styles from "./tasks.module.css";

type Change = (id: string | null, changes: Partial<Pick<ChecklistItem, "title" | "completed">> | null) => Promise<boolean>;

export default function Checklist({ items, change, busy }: {
  items: ChecklistItem[];
  change: Change;
  busy: boolean;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  const id = useId();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const done = items.filter(item => item.completed).length;
  const percent = items.length ? Math.round(done * 100 / items.length) : 0;
  async function add() {
    if (!draft.trim() || busy) return;
    if (await change(null, { title: draft.trim() })) setDraft("");
    input.current?.focus();
  }
  async function save(item: ChecklistItem) {
    if (!title.trim() || busy) return;
    if (title.trim() === item.title || await change(item.id, { title: title.trim() })) setEditing(null);
  }
  return (
    <section className={styles.checklist} aria-labelledby={id}>
      <div className={styles.checkProgress}>
        <h3 id={id}>{ui("Checklist")}</h3>
        {items.length > 0 && (
          <span aria-live="polite">{ui("{0} of {1} completed", formatNumber(done), formatNumber(items.length))} · {formatNumber(percent)}%</span>
        )}
      </div>
      {items.length > 0 && <progress aria-labelledby={id} value={done} max={items.length} />}
      <ul>
        {items.map(item => (
          <li key={item.id}>
            <input type="checkbox" className={styles.completion} checked={item.completed}
              aria-label={item.title} disabled={busy}
              onChange={() => void change(item.id, { completed: !item.completed })} />
            {editing === item.id ? (
              <input autoFocus value={title} aria-label={ui("Edit item")} maxLength={200}
                onChange={event => setTitle(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter") { event.preventDefault(); void save(item); }
                  if (event.key === "Escape") { event.preventDefault(); setEditing(null); }
                }} />
            ) : <span className={item.completed ? styles.completedTitle : undefined}>{item.title}</span>}
            <button type="button" className={styles.iconButton} disabled={busy}
              aria-label={ui(editing === item.id ? "Save item" : "Edit item") + " · " + item.title}
              onClick={() => {
                if (editing === item.id) void save(item);
                else { setEditing(item.id); setTitle(item.title); }
              }}>{editing === item.id ? "✓" : "✎"}</button>
            <button type="button" className={styles.iconButton} disabled={busy}
              aria-label={ui("Delete item") + " · " + item.title}
              onClick={() => void change(item.id, null)}>×</button>
          </li>
        ))}
      </ul>
      <div className={styles.checkAdd}>
        <input ref={input} aria-label={ui("Add an item")} placeholder={ui("Add an item")}
          value={draft} maxLength={200} disabled={items.length >= 100}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") { event.preventDefault(); void add(); }
          }} />
        <button type="button" disabled={!draft.trim() || busy || items.length >= 100}
          className={styles.primaryButton} onClick={() => void add()}>{ui("Add")}</button>
      </div>
    </section>
  );
}
