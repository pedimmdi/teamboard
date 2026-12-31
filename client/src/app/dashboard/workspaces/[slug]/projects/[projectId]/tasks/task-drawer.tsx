"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ApiError,
  getTask,
  changeChecklist,
  followTask,
  updateTask,
  type BoardList,
  type ProjectMember,
  type Task,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import Checklist from "./checklist";
import TaskAttachments from "./task-attachments";
import TaskReminders from "./task-reminders";
import TaskComments from "./task-comments";
import TaskDialog from "./task-dialog";
import TaskForm from "./task-form";
import { taskChanges, taskInput, taskStatuses } from "./task-utils";
import commentStyles from "./task-comments.module.css";
import styles from "./tasks.module.css";

const desktop = "(min-width: 900px)";

function subscribeLayout(change: () => void) {
  const media = window.matchMedia?.(desktop);
  media?.addEventListener("change", change);
  return () => media?.removeEventListener("change", change);
}

export default function TaskDrawer({
  token,
  slug,
  projectId,
  taskId,
  lists,
  canDelete,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  onClose,
  onSaved,
  onDelete,
  onMissing,
  onCommentCountChange,
}: {
  token: string;
  slug: string;
  projectId: string;
  taskId: string;
  lists: BoardList[];
  canDelete: boolean;
  members: ProjectMember[];
  membersLoading: boolean;
  membersError: string;
  onRetryMembers: () => void;
  onClose: () => void;
  onSaved: () => void;
  onDelete: (task: Task) => void;
  onMissing: () => void;
  onCommentCountChange: (id: string, count: number) => void;
}) {
  const { ui, formatDate, formatNumber } = useWorkspaceLocale();
  const { user } = useAuth();
  const wide = useSyncExternalStore(subscribeLayout, () => Boolean(window.matchMedia?.(desktop).matches), () => false);
  const [task, setTask] = useState<Task | null>(null);
  const [section, setSection] = useState<"checklist" | "comments" | "reminders" | "details">("comments");
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const updateCommentCount = useCallback((count: number) => {
    setCommentCount(count);
    onCommentCountChange(taskId, count);
  }, [onCommentCountChange, taskId]);
  const [commentBusy, setCommentBusy] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [changeError, setChangeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const missing = useRef(onMissing);
  useEffect(() => {
    missing.current = onMissing;
  }, [onMissing]);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await getTask(token, slug, projectId, taskId);
        if (!cancelled) setTask(data);
      } catch (err) {
        if (!cancelled) {
          if (err instanceof ApiError && err.status === 404) missing.current();
          else
            setError(
              err instanceof Error ? err.message : "Unable to load task.",
            );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, slug, projectId, taskId, reload]);
  const following = Boolean(user && task?.followers.includes(user.id));
  const canFollow = user && task && task.assignee !== user.id && !task.collaborators.includes(user.id);

  async function mutate(request: () => Promise<Task | null>, optimistic?: Task) {
    if (!task || busy) return false;
    setBusy(true);
    setChangeError("");
    if (optimistic) setTask(optimistic);
    try {
      const updated = await request();
      setTask(updated ?? { ...task, followers: task.followers.filter(id => id !== user?.id) });
      onSaved();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) missing.current();
      setTask(task);
      setChangeError(ui("Unable to save task."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const deletion =
    task && canDelete ? (
      <button
        type="button"
        className={styles.dangerOutline}
        disabled={busy || commentBusy || reminderBusy || fileBusy}
        onClick={() => onDelete(task)}
      >{ui("Delete task")}</button>
    ) : (
      <p className={styles.hint}>{ui("Only project managers and workspace admins can delete tasks.")}</p>
    );
  return (
    <TaskDialog
      title={ui("Task")}
      drawer
      headerAction={canFollow && <button type="button" className={styles.iconButton}
        aria-label={ui(following ? "Unfollow task" : "Follow task")} aria-pressed={following}
        disabled={busy} onClick={() => void mutate(() => followTask(token, slug, projectId, taskId, !following))}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill={following ? "currentColor" : "none"}
          stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4" />
        </svg>
      </button>}
      onClose={onClose}
      busy={busy || commentBusy || reminderBusy || fileBusy}
    >
      {loading ? (
        <p role="status" className={styles.muted}>{ui("Loading task…")}</p>
      ) : error ? (
        <>
          <p className={styles.alert} role="alert">
            {ui(error)}
          </p>
          <button
            className={styles.secondaryButton}
            onClick={() => setReload((value) => value + 1)}
          >{ui("Try again")}</button>
        </>
      ) : (
        task && (
          <>
            <div className={commentStyles.taskHeading}>
              <h3>{task.title}</h3>
              <div className={commentStyles.taskLabels}>
                <span className={`${styles.badge} ${styles[task.status]}`}>
                  {ui(taskStatuses.find((status) => status.value === task.status)?.label ?? "")}
                </span>
                <span className={`${styles.priority} ${styles[task.priority]}`}>
                  {ui(task.priority.charAt(0).toUpperCase() + task.priority.slice(1))}
                </span>
                {task.due_date && <span className={commentStyles.dueLabel}>
                  {ui("Due date")} {formatDate(task.due_date, { month: "long", day: "numeric", year: "numeric" })}
                </span>}
              </div>
            </div>
            <div className={commentStyles.tabs} role="group" aria-label={ui("Task sections")}>
              <button type="button" aria-pressed={section === "details"} disabled={busy || commentBusy || reminderBusy} onClick={() => setSection("details")}>{ui("Details")}</button>
              <button type="button" aria-pressed={section === "checklist"} disabled={busy || commentBusy || reminderBusy} onClick={() => setSection("checklist")}>{ui("Checklist")}</button>
              <button type="button" aria-pressed={section === "comments"} disabled={busy || commentBusy || reminderBusy} onClick={() => setSection("comments")}>
                {ui("Comments")}{commentCount !== null && <>{" "}<span dir="ltr">({formatNumber(commentCount)})</span></>}
              </button>
              <button type="button" aria-pressed={section === "reminders"} disabled={busy || commentBusy || reminderBusy} onClick={() => setSection("reminders")}>{ui("Reminders")}</button>
            </div>
            <div className={styles.sidePanel} hidden={!wide && section !== "details" && section !== "reminders"}>
              <div className={styles.detailPane} hidden={!wide && section !== "details"} inert={reminderBusy || commentBusy}>
                <h3>{ui("Details")}</h3>
                <TaskForm
                  scope={{ token, slug, projectId, taskId }}
                  lists={lists}
                  key={revision}
                  followers={task.followers}
                  initial={taskInput(task)}
                  editing
                  members={members}
                  membersLoading={membersLoading}
                  membersError={membersError}
                  onRetryMembers={onRetryMembers}
                  onCancel={onClose}
                  onBusyChange={setBusy}
                  deleteAction={deletion}
                  fileBusy={fileBusy}
                  attachments={
                    <TaskAttachments token={token} slug={slug} projectId={projectId} taskId={task.id}
                      disabled={busy} onBusyChange={setFileBusy} />
                  }
                  metadata={
                    <p className={styles.metadata}>
                      {ui("Created by")} <bdi>{task.created_by_email || ui("a former member")}</bdi> ·{" "}
                      {formatDate(task.created_at, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                      <br />
                      {ui("Updated")}{" "}
                      {formatDate(task.updated_at, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  }
                  onSubmit={async (input) => {
                    try {
                      const saved = await updateTask(
                        token,
                        slug,
                        projectId,
                        task.id,
                        taskChanges(taskInput(task), input),
                      );
                      setTask(saved);
                      setRevision(value => value + 1);
                      onSaved();
                    } catch (err) {
                      if (err instanceof ApiError && err.status === 404)
                        missing.current();
                      throw err;
                    }
                  }}
                />
              </div>
              <div hidden={!wide && section !== "reminders"} inert={busy || commentBusy}>
                <TaskReminders key={task.updated_at} token={token} slug={slug} projectId={projectId} task={task} onBusyChange={setReminderBusy} />
              </div>
            </div>
            <div className={styles.taskActivity} hidden={!wide && section !== "comments" && section !== "checklist"}>
              {changeError && <p role="alert" className={styles.alert}>{changeError}</p>}
              <div hidden={!wide && section !== "checklist"}>
                <Checklist items={task.checklist} busy={busy} change={(id, changes) =>
                  mutate(() => changeChecklist(token, slug, projectId, task.id, id, changes),
                    changes?.completed === undefined ? undefined : {
                      ...task, checklist: task.checklist.map(item => item.id === id ? { ...item, ...changes } : item),
                    })} />
              </div>
            {user && (
              <TaskComments
                token={token}
                slug={slug}
                projectId={projectId}
                taskId={task.id}
                user={user}
                members={members}
                canModerate={canDelete}
                active={wide || section === "comments"}
                onCountChange={updateCommentCount}
                onBusyChange={setCommentBusy}
              />
            )}
            </div>
          </>
        )
      )}
    </TaskDialog>
  );
}
