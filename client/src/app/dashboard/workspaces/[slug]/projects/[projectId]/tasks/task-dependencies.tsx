import { useEffect, useId, useState } from "react";
import { getTasks, type DependencyKind, type PaginatedTasks, type TaskDependency } from "@/lib/api";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import styles from "./tasks.module.css";

export type TaskScope = { token: string; slug: string; projectId: string; taskId?: string };
type Direction = TaskDependency["direction"];
const directions = { blocked_by: "Blocked by", blocking: "Blocking" } as const;
const kinds = {
  FS: "Finish-to-Start",
  SS: "Start-to-Start",
  FF: "Finish-to-Finish",
  SF: "Start-to-Finish",
} as const;

export default function TaskDependencies({
  scope: { token, slug, projectId, taskId }, value, onChange, disabled,
}: {
  scope: TaskScope;
  value: TaskDependency[];
  onChange: (links: TaskDependency[]) => void;
  disabled: boolean;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  const group = useId();
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<Direction>("blocked_by");
  const [kind, setKind] = useState<DependencyKind>("FS");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PaginatedTasks>();
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getTasks(token, slug, projectId, { search: search.trim(), ordering: "title", page, page_size: 25 }, controller.signal)
        .then(data => {
          if (!controller.signal.aborted) setResult(data);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    }, search ? 250 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, token, slug, projectId, search, page]);

  function changePage(next: number) {
    setPage(next);
    setSelected("");
    setResult(undefined);
    setFailed(false);
  }

  const linked = new Set(value.map(link => link.task_id));
  const options = result?.results.filter(task => task.id !== taskId && !linked.has(task.id)) ?? [];
  const candidate = search.trim() && options.length === 1 ? options[0] : options.find(task => task.id === selected);
  const kindOptions = Object.entries(kinds).map(([code, label]) => (
    <option key={code} value={code}>{ui(label)} · {code}</option>
  ));

  return (
    <details className={styles.dependencies} onToggle={event => {
      setOpen(event.currentTarget.open);
      if (!event.currentTarget.open) changePage(1);
    }}>
      <summary>{ui("Dependencies")} · {formatNumber(value.length)}</summary>
      {open && <div className={styles.dependencyBody}>
        {(Object.keys(directions) as Direction[]).map(side => (
          <section key={side}>
            <h4>{ui(directions[side])}</h4>
            {value.filter(link => link.direction === side).map(link => (
              <div className={styles.dependencyRow} key={link.task_id}>
                <bdi>{link.title}</bdi>
                <select aria-label={ui("Dependency type") + " · " + link.title} value={link.kind} disabled={disabled}
                  onChange={event => {
                    const next = event.target.value as DependencyKind;
                    onChange(value.map(item => item === link ? { ...link, kind: next } : item));
                  }}>
                  {kindOptions}
                </select>
                <button type="button" className={styles.iconButton} aria-label={ui("Remove dependency {0}", link.title)}
                  disabled={disabled} onClick={() => onChange(value.filter(item => item !== link))}>×</button>
              </div>
            ))}
          </section>
        ))}
        <div className={styles.dependencyPicker}>
          <select aria-label={ui("Dependency direction")} value={direction} disabled={disabled}
            onChange={event => setDirection(event.target.value as Direction)}>
            <option value="blocked_by">{ui("Blocked by")}</option>
            <option value="blocking">{ui("Blocking")}</option>
          </select>
          <select aria-label={ui("Dependency type")} value={kind} disabled={disabled}
            onChange={event => setKind(event.target.value as DependencyKind)}>
            {kindOptions}
          </select>
          <input type="search" aria-label={ui("Search tasks")} placeholder={ui("Search tasks…")} maxLength={200}
            value={search} disabled={disabled} onChange={event => {
              setSearch(event.target.value);
              changePage(1);
            }} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
          {options.length ? (
            <div className={styles.dependencyResults} role="radiogroup" aria-label={ui("Select task")}>
              {options.map(task => (
                <label key={task.id}>
                  <input type="radio" name={group} checked={task.id === candidate?.id} disabled={disabled}
                    onChange={() => setSelected(task.id)} />
                  <bdi>{task.title}</bdi>
                </label>
              ))}
            </div>
          ) : (
            <p className={styles.hint} role="status">
              {ui(failed ? "Could not load tasks" : !result ? "Loading tasks…" : "No matching tasks")}
            </p>
          )}
          {(result?.previous || result?.next) && <div className={styles.actions}>
            <button type="button" className={styles.secondaryButton} disabled={!result.previous}
              onClick={() => changePage(page - 1)}>{ui("Previous page")}</button>
            <button type="button" className={styles.secondaryButton} disabled={!result.next}
              onClick={() => changePage(page + 1)}>{ui("Next page")}</button>
          </div>}
          <button type="button" className={styles.secondaryButton} disabled={disabled || !candidate}
            onClick={() => {
              if (!candidate) return;
              onChange([...value, { task_id: candidate.id, title: candidate.title, kind, direction }]);
              setSearch("");
              changePage(1);
              setKind("FS");
            }}>{ui("Add dependency")}</button>
        </div>
      </div>}
    </details>
  );
}
