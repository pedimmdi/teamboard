"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useTransientMessage } from "@/hooks/use-transient-message";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ApiError,
  createTask,
  updateTask,
  deleteTask,
  getProjectMembers,
  getTasks,
  type PaginatedTasks,
  type ProjectMember,
  type TaskCard,
  type TaskQuery,
  type BoardList,
  getBoardLists,
  getBoardSnapshot,
  moveBoardList,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import Avatar from "@/components/ui/Avatar";
import { today } from "@/components/calendar/calendar-dates";
import { IRAN_TIME_ZONE } from "@/lib/iran-time";
import { useWorkspace } from "../../../workspace-context";
import { useProjectContext } from "../project-context";
import { projectPermissions } from "../../project-utils";
import ListGrip from "./list-grip";
import BoardListDialog from "./board-list-dialog";
import AssigneePicker from "./assignee-picker";
import TaskActions from "./task-actions";
import TaskDialog from "./task-dialog";
import TaskForm from "./task-form";
import TaskFiltersDialog, { TaskOrderingSelect } from "./task-filters";
import TaskIcon from "./task-icons";
import {
  boardListName,
  listMoveTarget,
  emptyTaskFilters,
  hasTaskFilters,
  overdueDays,
  readTaskFilters,
  taskFilterQuery,
  taskInput,
  taskPriorities,
  taskStatuses,
  writeTaskFilters,
  type TaskFilters,
} from "./task-utils";
import styles from "./tasks.module.css";
import { applyBoardMove, columnPageSize, moveTaskToPosition, readBoardColumn, type Column } from "./task-moves";

function TaskDrawerLoading() {
  const { ui } = useWorkspaceLocale();
  return <span className={styles.srOnly} role="status">{ui("Loading task…")}</span>;
}

const TaskDrawer = dynamic(() => import("./task-drawer"), {
  ssr: false,
  loading: TaskDrawerLoading,
});

type Move = { task: TaskCard; listId: string; first: boolean };

export default function TasksPage() {
  const { ui, formatDate, formatNumber, timeZone } = useWorkspaceLocale();
  const currentDay = today(timeZone === IRAN_TIME_ZONE);
  const taskDate = (date: string, withYear = false) => formatDate(date, {
    month: "short", day: "2-digit", year: withYear ? "numeric" : undefined,
  });
  const { project, setTeam, initialBoard } = useProjectContext();
  const workspace = useWorkspace();
  const { accessToken } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const paramsString = params.toString();
  const filters = useMemo(
    () => readTaskFilters(new URLSearchParams(paramsString)),
    [paramsString],
  );
  const view = params.get("view") === "list" ? "list" : "board";
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
  const taskId = params.get("task");
  const canDelete = projectPermissions(workspace.role, project.role).canManage;
  const queryKey = JSON.stringify(taskFilterQuery(filters));
  const [searchState, setSearchState] = useState({
    source: filters.search,
    value: filters.search,
  });
  if (searchState.source !== filters.search)
    setSearchState({ source: filters.search, value: filters.search });
  const search =
    searchState.source === filters.search ? searchState.value : filters.search;
  const collectionKey = `${project.id}|${queryKey}|${view}|${page}`;
  const currentCollection = useRef(collectionKey);
  useEffect(() => {
    currentCollection.current = collectionKey;
  }, [collectionKey]);
  const [list, setList] = useState<PaginatedTasks | null>(null);
  const [lists, setLists] = useState<BoardList[]>([]);
  const [insertion, setInsertion] = useState<{ id: string; side: "before" | "after" } | null>(null);
  const [listEditor, setListEditor] = useState<BoardList | "new" | null>(null);
  const [columns, setColumns] = useState<Partial<Record<string, Column>>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState("");
  const [memberReload, setMemberReload] = useState(0);
  const [filtering, setFiltering] = useState(false);
  const [creating, setCreating] = useState<BoardList | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<TaskCard | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [actionError, setActionError] = useState("");
  const [mutationBusy, setMutationBusy] = useState(false);
  const [moving, setMoving] = useState<Move | null>(null);
  const draggedSincePointerDown = useRef(false);
  const [dragged, setDragged] = useState<TaskCard | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [loadingColumn, setLoadingColumn] = useState<string | null>(null);
  const [columnErrors, setColumnErrors] = useState<
    Partial<Record<string, string>>
  >({});
  const [activeList, setActiveList] = useState("");
  const [missingId, setMissingId] = useState<string | null>(null);
  const [notice, setNotice] = useTransientMessage<string>("");
  const updateCommentCount = useCallback((id: string, count: number) => {
    const update = <T extends TaskCard,>(task: T) => task.id === id ? { ...task, comment_count: count } : task;
    setList((current) => current && { ...current, results: current.results.map(update) });
    setColumns((current) => {
      const updated = { ...current };
      for (const id of Object.keys(current)) {
        const column = current[id];
        if (column) updated[id] = { ...column, results: column.results.map(update) };
      }
      return updated;
    });
  }, []);

  function commentCount(task: TaskCard) {
    return (
      <span className={styles.commentCount} aria-label={ui("{0} comments", task.comment_count)}>
        <TaskIcon name="comment" />
        {formatNumber(task.comment_count)}
      </span>
    );
  }
  const visibleLists = lists;
  const mobileList = visibleLists.find((list) => list.id === activeList) ?? visibleLists[0];
  const initialList = lists[0];
  function listName(id: string) {
    const list = lists.find((item) => item.id === id);
    return list ? boardListName(list, ui) : "";
  }
  async function reorderList(id: string, target: string) {
    const before = listMoveTarget(lists, id, target);
    if (!accessToken || !canDelete || mutationBusy || before === undefined) return;
    setMutationBusy(true);
    setActionError("");
    setNotice("");
    try {
      const ordered = await moveBoardList(accessToken, workspace.slug, project.id, id, before);
      if (currentCollection.current !== collectionKey) {
        setReload((value) => value + 1);
        return;
      }
      setLists(ordered);
      setActiveList(id);
      setNotice(ui("List order saved"));
      const previousIds = new Set(lists.map((item) => item.id));
      if (ordered.length !== previousIds.size || ordered.some((item) => !previousIds.has(item.id))) {
        setReload((value) => value + 1);
      }
    } catch {
      if (currentCollection.current === collectionKey) {
        setActionError("Could not save the list order. Try again");
        setReload((value) => value + 1);
      }
    } finally {
      setMutationBusy(false);
    }
  }

  function listGrip(id: string, index: number, mobile = false) {
    if (!canDelete || (!mobile && visibleLists.length < 2)) return null;
    return (
      <ListGrip
        name={listName(id)}
        busy={mutationBusy || !!dragged}
        onChoose={() => setListEditor(visibleLists[index])}
        onMove={(target) => void reorderList(id, target)}
        onPreview={(target) => {
          const to = visibleLists.findIndex((item) => item.id === target);
          if (!target || to === index || to < 0) return setInsertion(null);
          const side = to < index ? "before" : "after";
          setInsertion((last) => last?.id === target && last.side === side ? last : { id: target, side });
        }}
      />
    );
  }

  function navigate(next: URLSearchParams, push = false) {
    const url = `${pathname}${next.size ? `?${next}` : ""}`;
    if (push) router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  }
  function applyFilters(next: TaskFilters, mode = view) {
    setNotice("");
    const query = writeTaskFilters(next, new URLSearchParams(paramsString));
    query.set("view", mode);
    navigate(query);
  }
  function openTask(id: string | null) {
    setNotice("");
    const query = new URLSearchParams(paramsString);
    if (id) query.set("task", id);
    else query.delete("task");
    navigate(query, Boolean(id));
  }
  function changePage(next: number) {
    const query = new URLSearchParams(paramsString);
    query.set("page", String(next));
    navigate(query);
  }
  useEffect(() => {
    if (search === filters.search) return;
    const timer = setTimeout(() => {
      const current = readTaskFilters(new URLSearchParams(paramsString));
      const query = writeTaskFilters(
        { ...current, search },
        new URLSearchParams(paramsString),
      );
      router.replace(`${pathname}?${query}`, { scroll: false });
    }, 350);
    return () => clearTimeout(timer);
  }, [search, filters.search, paramsString, router, pathname]);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      setColumnErrors({});
      const query = JSON.parse(queryKey) as TaskQuery;
      const prefetched = initialBoard.current;
      initialBoard.current = null;
      try {
        if (view === "list") {
          const [boardLists, data] = await Promise.all([
            getBoardLists(accessToken!, workspace.slug, project.id),
            getTasks(accessToken!, workspace.slug, project.id, { ...query, page, page_size: 20 }, controller.signal),
          ]);
          if (cancelled) return;
          setLists(boardLists);
          setList(data);
        } else {
          const columns = await (prefetched?.key === queryKey ? prefetched.data :
            getBoardSnapshot(accessToken!, workspace.slug, project.id, query, controller.signal));
          if (cancelled) return;
          setLists(columns.map(column => column.board_list));
          setColumns(Object.fromEntries(columns.map(({ board_list, count, results }) => [
            board_list.id, { count, results, page: 1, hasMore: count > results.length },
          ])));
        }
      } catch (err) {
        if (!cancelled) {
          if (
            view === "list" &&
            page > 1 &&
            err instanceof ApiError &&
            err.status === 404 &&
            /invalid page/i.test(err.message)
          ) {
            const query = new URLSearchParams(window.location.search);
            query.set("page", String(page - 1));
            router.replace(`${pathname}?${query}`, { scroll: false });
          } else
            setError(
              err instanceof Error ? err.message : "Unable to load tasks.",
            );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    accessToken,
    workspace.slug,
    project.id,
    queryKey,
    initialBoard,
    view,
    page,
    reload,
    router,
    pathname,
  ]);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    async function loadMembers() {
      setMembersLoading(true);
      setMembersError("");
      try {
        const all: ProjectMember[] = [];
        for (let page = 1; ; page++) {
          const data = await getProjectMembers(
            accessToken!,
            workspace.slug,
            project.id,
            page,
          );
          if (cancelled) return;
          if (page === 1) setTeam(data);
          all.push(...data.results);
          if (!data.next) break;
        }
        setMembers(all);
      } catch (err) {
        if (!cancelled)
          setMembersError(
            err instanceof Error
              ? err.message
              : "Unable to load project members.",
          );
      } finally {
        if (!cancelled) setMembersLoading(false);
      }
    }
    void loadMembers();
    return () => {
      cancelled = true;
    };
  }, [accessToken, workspace.slug, project.id, memberReload, setTeam]);
  const memberProps = {
    members,
    membersLoading,
    membersError,
    onRetryMembers: () => setMemberReload((value) => value + 1),
  };
  async function showMore(listId: string) {
    const current = columns[listId];
    if (!accessToken || !current?.hasMore || loadingColumn) return;
    const requestCollection = collectionKey;
    setLoadingColumn(listId);
    setColumnErrors((previous) => ({ ...previous, [listId]: "" }));
    try {
      const data = await getTasks(accessToken, workspace.slug, project.id, {
        ...taskFilterQuery(filters),
        board_list: listId,
        page: current.page + 1,
        page_size: columnPageSize,
      });
      if (currentCollection.current !== requestCollection) return;
      setColumns((previous) => ({
        ...previous,
        [listId]: {
          count: data.count,
          hasMore: Boolean(data.next),
          page: current.page + 1,
          results: [
            ...new Map(
              [...current.results, ...data.results].map((task) => [
                task.id,
                task,
              ]),
            ).values(),
          ],
        },
      }));
    } catch (err) {
      if (currentCollection.current === requestCollection) {
        setColumnErrors((previous) => ({
          ...previous,
          [listId]: err instanceof Error ? err.message : "Unable to load more tasks.",
        }));
      }
    } finally {
      setLoadingColumn(null);
    }
  }
  function requestDelete(task: TaskCard) {
    setDeleting(task);
    setActionError("");
    setBlocked(false);
  }
  function closeAction() {
    setDeleting(null);
    setMoving(null);
    setActionError("");
    setBlocked(false);
  }
  async function confirmDelete() {
    if (!accessToken || !deleting || mutationBusy) return;
    setMutationBusy(true);
    setActionError("");
    try {
      await deleteTask(accessToken, workspace.slug, project.id, deleting.id);
      setDeleting(null);
      if (taskId === deleting.id) openTask(null);
      setReload((value) => value + 1);
      setNotice("Task deleted.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDeleting(null);
        if (taskId) setMissingId(taskId);
        setReload((value) => value + 1);
      } else {
        setActionError(
          err instanceof Error ? err.message : "Unable to delete task.",
        );
        setBlocked(err instanceof ApiError && err.status === 403);
      }
    } finally {
      setMutationBusy(false);
    }
  }
  function applyCompletion(task: TaskCard, status: TaskCard["status"], remove = false) {
    function update<T extends TaskCard>(data: { results: T[]; count: number }) {
      const results = data.results.map(row => row.id === task.id ? { ...row, status } : row);
      return remove
        ? { results: results.filter(row => row.id !== task.id), count: data.count - 1 }
        : { results, count: data.count };
    }
    if (view === "list") {
      setList(current => current && { ...current, ...update(current) });
    } else {
      setColumns(current => {
        const column = current[task.board_list];
        if (!column) return current;
        return { ...current, [task.board_list]: { ...column, ...update(column) } };
      });
    }
  }

  async function toggleCompletion(task: TaskCard) {
    if (!accessToken || mutationBusy || loadingColumn) return;
    setMutationBusy(true);
    setNotice("");
    const status = task.status === "done" ? "todo" : "done";
    applyCompletion(task, status);
    let saved = false;
    try {
      const updated = await updateTask(accessToken, workspace.slug, project.id, task.id, { status });
      if (currentCollection.current !== collectionKey) return;
      saved = true;
      const removed = (filters.statuses.length > 0 && !filters.statuses.includes(updated.status))
        || (filters.overdue && updated.status === "done");
      applyCompletion(task, updated.status, removed);

      // Only a changed filter or sort order can affect neighbouring rows.
      const query = taskFilterQuery(filters);
      const reordered = filters.ordering === "status" || filters.ordering === "-status";
      if (view === "list" && (removed || reordered)) {
        if (removed && page > 1 && list?.results.length === 1) {
          const next = new URLSearchParams(paramsString);
          next.set("page", String(page - 1));
          navigate(next);
          return;
        }
        const data = await getTasks(accessToken, workspace.slug, project.id, { ...query, page, page_size: 20 });
        if (currentCollection.current === collectionKey) setList(data);
      } else if (view === "board" && (reordered || (removed && columns[task.board_list]?.hasMore))) {
        const column = await readBoardColumn(accessToken, workspace.slug, project.id, query, task.board_list, columns[task.board_list]!.page);
        if (currentCollection.current === collectionKey) setColumns(current => ({ ...current, [task.board_list]: column }));
      }
    } catch (error) {
      if (currentCollection.current !== collectionKey) return;
      if (!saved) applyCompletion(task, task.status);
      setNotice(error instanceof Error ? error.message : "Unable to save task.");
    } finally {
      setMutationBusy(false);
    }
  }

  function completion(task: TaskCard) {
    return <input type="checkbox" className={styles.completion} checked={task.status === "done"}
      aria-label={ui("Complete task {0}", task.title)} disabled={mutationBusy || Boolean(loadingColumn)}
      onChange={() => void toggleCompletion(task)} />;
  }

  async function performMove(
    task: TaskCard,
    listId: string,
    before: TaskCard | null = null,
    first = false,
  ) {
    if (!accessToken || mutationBusy || loadingColumn) return;
    setMutationBusy(true);
    setActionError("");
    setError("");
    setNotice("");
    let moved = false;
    try {
      const saved = await moveTaskToPosition(
        accessToken,
        workspace.slug,
        project.id,
        task.id,
        { board_list: listId },
        before?.id ?? null,
        first,
      );
      if (currentCollection.current !== collectionKey) return;
      moved = true;
      setMoving(null);
      setActiveList(listId);
      if (view === "board") {
        setColumns(current => applyBoardMove(current, task.board_list, saved, before?.id ?? null, first));
      } else {
        setList(current => current && {
          ...current, results: current.results.map(row => row.id === saved.id ? saved : row),
        });
      }
      setNotice(
        ui("Moved {0} to {1}.", task.title, listName(listId)),
      );
      // Reconcile only the affected pages. Keep the board mounted and its scroll position intact.
      const query = JSON.parse(queryKey) as TaskQuery;
      if (view === "list") {
        const data = await getTasks(accessToken, workspace.slug, project.id, { ...query, page, page_size: 20 });
        if (currentCollection.current === collectionKey) setList(data);
      } else {
        const affected = [...new Set([task.board_list, listId])];
        const refreshed = await Promise.all(affected.map(id =>
          readBoardColumn(accessToken, workspace.slug, project.id, query, id, columns[id]?.page ?? 1),
        ));
        if (currentCollection.current === collectionKey) {
          setColumns(current => ({ ...current, ...Object.fromEntries(affected.map((id, index) => [id, refreshed[index]])) }));
        }
      }
    } catch (err) {
      if (currentCollection.current !== collectionKey) return;
      if (moved) {
        setActionError("Task moved, but the latest board could not be loaded.");
        return;
      }
      const fields = err instanceof ApiError ? err.errors : null;
      const message = fields ? Object.values(fields).flat().join(" ") : "";
      const text =
        message ||
        (err instanceof Error ? err.message : "Unable to move task.");
      setActionError(text);
    } finally {
      setMutationBusy(false);
      setDragged(null);
      setDropTarget(null);
    }
  }
  function drop(
    event: DragEvent,
    listId: string,
    before: TaskCard | null = null,
  ) {
    event.preventDefault();
    event.stopPropagation();
    if (dragged && !mutationBusy && before?.id !== dragged.id)
      void performMove(dragged, listId, before);
    setDragged(null);
    setDropTarget(null);
  }
  const priority = (task: TaskCard) => (
    <span className={`${styles.priority} ${styles[task.priority]}`}>
      {ui(task.priority.charAt(0).toUpperCase() + task.priority.slice(1))}
    </span>
  );
  const due = (task: TaskCard, year = false) =>
    task.due_date ? (
      <span
        className={`${styles.due} ${overdueDays(task.due_date, task.status, currentDay) ? styles.overdue : ""}`}
      >
        <TaskIcon name="calendar" />
        <time dateTime={task.due_date}>{taskDate(task.due_date, year)}</time>
      </span>
    ) : (
      <span className={styles.hint}>{year ? ui("No due date") : ""}</span>
    );
  const assignee = (task: TaskCard, email = false) => (
    <span
      className={styles.assignee}
      title={task.assignee_email || ui("Project member")}
    >
      {task.assignee !== null ? (
        <>
          <Avatar
            src={task.assignee_avatar}
            fallback={(task.assignee_email || "U").charAt(0).toUpperCase()}
            size={24}
            className={styles.avatar}
          />
          {email && <span>{task.assignee_email}</span>}
        </>
      ) : email ? (
        <span className={styles.hint}>{ui("Project member")}</span>
      ) : null}
    </span>
  );
  const actions = (task: TaskCard) => (
    <TaskActions
      task={task}
      canDelete={canDelete}
      disabled={mutationBusy || loading || Boolean(loadingColumn)}
      onOpen={() => openTask(task.id)}
      onMove={() => {
        setMoving({ task, listId: task.board_list, first: false });
        setActionError("");
      }}
      onDelete={() => requestDelete(task)}
    />
  );
  const total =
    view === "list"
      ? list?.count || 0
      : Object.values(columns).reduce(
          (sum, column) => sum + (column?.count || 0),
          0,
        );
  const filtered = hasTaskFilters(filters);
  const chips: { label: string; clear: () => void }[] = [
    ...filters.statuses.map((status) => ({
      label: ui("Status: {0}", ui(taskStatuses.find((item) => item.value === status)?.label ?? "")),
      clear: () =>
        applyFilters({
          ...filters,
          statuses: filters.statuses.filter((value) => value !== status),
        }),
    })),
    ...(filters.assignee
      ? [
          {
            label: ui("Assignee: {0}", filters.assignee === "me" ? ui("Me") : members.find((member) => String(member.user_id) === filters.assignee)?.user_email || ui("Member")),
            clear: () => applyFilters({ ...filters, assignee: "" }),
          },
        ]
      : []),
    ...(filters.priority
      ? [
          {
            label: ui("Priority: {0}", ui(filters.priority.charAt(0).toUpperCase() + filters.priority.slice(1))),
            clear: () => applyFilters({ ...filters, priority: "" }),
          },
        ]
      : []),
    ...(filters.overdue
      ? [
          {
            label: "Overdue",
            clear: () => applyFilters({ ...filters, overdue: false }),
          },
        ]
      : []),
    ...(filters.dueBefore
      ? [
          {
            label: ui("Due before {0}", taskDate(filters.dueBefore)),
            clear: () => applyFilters({ ...filters, dueBefore: "" }),
          },
        ]
      : []),
  ];
  const empty = (missing = false) => (
    <section className={styles.empty}>
      <span className={styles.emptyIcon}>
        <TaskIcon name={filtered || missing ? "search" : "tasks"} />
      </span>
      <h2>
        {missing
          ? ui("This task no longer exists")
          : filtered
            ? ui("No tasks match your filters")
            : ui("No tasks yet")}
      </h2>
      <p className={styles.muted}>
        {missing
          ? ui("It may have been deleted by someone else, or you may no longer have access.")
          : filtered
            ? ui("Try removing a filter or searching for something else.")
            : ui("Create the first task for {0} and assign it to a teammate.", project.name)}
      </p>
      <button
        className={
          filtered || missing ? styles.secondaryButton : styles.primaryButton
        }
        onClick={() =>
          missing
            ? openTask(null)
            : filtered
              ? applyFilters(emptyTaskFilters)
              : setCreating(initialList)
        }
      >
        {missing ? ui("Back to tasks") : filtered ? ui("Clear filters") : ui("New task")}
      </button>
    </section>
  );
  if (taskId && missingId === taskId) return empty(true);
  return (
    <div className={styles.root}>
      {notice && (
        <p className={styles.notice} role="status" aria-live="polite">
          {ui(notice)}
        </p>
      )}
      {lists.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.toolbarFilters}>
            <label className={styles.search}>
              <span className={styles.srOnly}>{ui("Search tasks")}</span>
              <TaskIcon name="search" />
              <input
                placeholder={ui("Search tasks…")}
                value={search}
                maxLength={200}
                onChange={(event) =>
                  setSearchState({
                    source: filters.search,
                    value: event.target.value,
                  })
                }
              />
            </label>
            <div className={styles.desktopFilters}>
              <AssigneePicker
                filter
                members={members}
                value={filters.assignee}
                onChange={(assignee) => applyFilters({ ...filters, assignee })}
                loading={membersLoading}
                error={membersError}
                onRetry={memberProps.onRetryMembers}
              />
            </div>
            <select
              aria-label={ui("Filter by priority")}
              className={`${styles.filterSelect} ${styles.desktopFilters} ${filters.priority ? styles.activeFilter : ""}`}
              value={filters.priority}
              onChange={(event) =>
                applyFilters({
                  ...filters,
                  priority: event.target.value as TaskFilters["priority"],
                })
              }
            >
              <option value="">{ui("Priority")}</option>
              {taskPriorities.map((value) => (
                <option key={value} value={value}>
                  {ui(value.charAt(0).toUpperCase() + value.slice(1))}
                </option>
              ))}
            </select>
            <TaskOrderingSelect value={filters.ordering}
              onChange={ordering => applyFilters({ ...filters, ordering })} />
            <button
              type="button"
              className={`${styles.iconButton} ${styles.desktopFilters}`}
              aria-label={ui("All task filters")}
              onClick={() => setFiltering(true)}
            >
              <TaskIcon name="filter" />{ui("Filters")}
            </button>
            <button
              type="button"
              className={`${styles.iconButton} ${styles.mobileFilter}`}
              aria-label={ui("Task filters and view")}
              onClick={() => setFiltering(true)}
            >
              <TaskIcon name="filter" />{ui("Filters")}
            </button>
            {canDelete && view === "board" && (
              <button type="button" className={`${styles.secondaryButton} ${styles.mobileAddList}`}
                onClick={() => setListEditor("new")}>
                <span aria-hidden="true">+</span>{ui("Add list")}
              </button>
            )}
          </div>
          <div className={styles.viewActions}>
            <div className={styles.toggle} aria-label={ui("Task view")}>
              {(["board", "list"] as const).map((mode) => (
                <button
                  key={mode}
                  className={view === mode ? styles.activeView : ""}
                  aria-pressed={view === mode}
                  onClick={() => applyFilters(filters, mode)}
                >
                  <TaskIcon name={mode} />
                  {mode === "board" ? ui("Board") : ui("List")}
                </button>
              ))}
            </div>
            <button
              className={styles.primaryButton}
              disabled={loading}
              onClick={() => setCreating(initialList)}
            ><span aria-hidden="true">+</span>{ui("New task")}</button>
          </div>
        </div>
      )}
      {filtered && (
        <div className={styles.chips}>
          {chips.map((chip) => (
            <button
              key={chip.label}
              className={styles.chip}
              onClick={chip.clear}
              aria-label={ui("Remove {0}", chip.label)}
            >
              {ui(chip.label)}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button
            className={styles.clearButton}
            onClick={() => applyFilters(emptyTaskFilters)}
          >{ui("Clear all")}</button>
        </div>
      )}
      {error && (
        <div className={styles.alert} role="alert">
          {ui(error)}{" "}
          <button
            className={styles.clearButton}
            onClick={() => setReload((value) => value + 1)}
          >{ui("Try again")}</button>
        </div>
      )}
      {actionError && !moving && !deleting && (
        <div className={styles.alert} role="alert">
          {ui(actionError)}{" "}
          <button
            className={styles.clearButton}
            onClick={() => setActionError("")}
          >{ui("Dismiss")}</button>
        </div>
      )}
      {loading ? (
        <div className={styles.status} role="status">{ui("Loading tasks…")}</div>
      ) : error ? null : !lists.length ? (
        <section className={styles.empty}>
          <span className={styles.emptyIcon}><TaskIcon name="board" /></span>
          <h2>{canDelete ? ui("Create your first list") : ui("No lists yet")}</h2>
          <p className={styles.muted}>
            {canDelete
              ? ui("Choose a suggested name or enter your own to start adding tasks")
              : ui("A project manager can create the first list")}
          </p>
          {canDelete && (
            <button className={styles.primaryButton} onClick={() => setListEditor("new")}>
              {ui("Add list")}
            </button>
          )}
        </section>
      ) : !total && (filtered || view === "list") ? (
        empty()
      ) : view === "board" ? (
        <>
          {canDelete && (
            <div className={styles.listControls}>
              <button className={styles.secondaryButton} onClick={() => setListEditor("new")}>
                <span aria-hidden="true">+</span>{ui("Add list")}
              </button>
            </div>
          )}
          <div
            className={styles.mobileStatusTabs}
            aria-label={ui("Board lists")}
          >
            <div className={styles.mobileSlots}>
              {visibleLists.map(({ id }, index) => (
                <div key={id} className={styles.mobileSlot} data-board-list={id}
                  data-insert={insertion?.id === id ? insertion.side : undefined}>
                  {listGrip(id, index, true)}
                  <button
                    className={mobileList?.id === id ? styles.selectedPill : styles.pill}
                    aria-pressed={mobileList?.id === id}
                    onClick={() => setActiveList(id)}
                  >
                    {listName(id)} ·{" "}
                    {formatNumber(columns[id]?.count || 0)}
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className={styles.board} aria-busy={mutationBusy}>
            {visibleLists.map((item, index) => (
              <section
                key={item.id}
                data-board-list={item.id}
                data-insert={insertion?.id === item.id ? insertion.side : undefined}
                className={`${styles.column} ${mobileList?.id !== item.id ? styles.hiddenColumn : ""} ${dropTarget === item.id ? styles.dropColumn : ""}`}
                aria-label={ui("{0} column", boardListName(item, ui))}
                onDragOver={(event) => {
                  if (dragged && !mutationBusy) {
                    event.preventDefault();
                    setDropTarget(item.id);
                  }
                }}
                onDrop={(event) => drop(event, item.id)}
              >
                <header className={styles.columnHeader}>
                  {listGrip(item.id, index)}

                  {canDelete ? (
                    <button className={styles.listName} onClick={() => setListEditor(item)}
                      aria-label={ui("Edit list {0}", boardListName(item, ui))}>
                      {boardListName(item, ui)}
                    </button>
                  ) : <span className={styles.listName}>{boardListName(item, ui)}</span>}
                  <small>{formatNumber(columns[item.id]?.count || 0)}</small>
                  <button
                    aria-label={ui("New task in {0}", boardListName(item, ui))}
                    onClick={() => setCreating(item)}
                  >
                    +
                  </button>
                </header>
                {columns[item.id]?.results.map((task) => (
                  <article
                    key={task.id}
                    data-task-id={task.id}
                    className={`${styles.taskCard} ${dragged?.id === task.id ? styles.dragging : ""} ${dropTarget === task.id ? styles.dropBefore : ""}`}
                    draggable={filters.ordering === "position" && !mutationBusy && !loadingColumn}
                    onPointerDown={() => { draggedSincePointerDown.current = false; }}
                    onClick={(event) => {
                      if (!draggedSincePointerDown.current &&
                          !(event.target as Element).closest("button, a, input, select, textarea, [data-task-actions]")) {
                        openTask(task.id);
                      }
                    }}
                    onDragStart={(event) => {
                      draggedSincePointerDown.current = true;
                      setDragged(task);
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", task.id);
                    }}
                    onDragEnd={() => {
                      setDragged(null);
                      setDropTarget(null);
                    }}
                    onDragOver={(event) => {
                      if (dragged && !mutationBusy) {
                        event.preventDefault();
                        event.stopPropagation();
                        setDropTarget(task.id);
                      }
                    }}
                    onDrop={(event) => drop(event, item.id, task)}
                  >
                    <div className={styles.cardTitle}>
                      {priority(task)}
                      {completion(task)}
                    </div>
                    <button
                        className={styles.titleButton}
                        onClick={() => openTask(task.id)}
                      >
                        <span className={task.status === "done" ? styles.completedTitle : undefined}>{task.title}</span>
                    </button>
                    <div className={styles.cardFooter}>
                      {assignee(task)}
                      {due(task)}
                      {commentCount(task)}
                      {actions(task)}
                    </div>
                  </article>
                ))}
                {!columns[item.id]?.count && (
                  <p className={styles.columnEmpty}>{ui("No tasks in this column.")}</p>
                )}
                {columnErrors[item.id] && (
                  <p className={styles.alert} role="alert">
                    {ui(columnErrors[item.id] ?? "")}
                  </p>
                )}
                {columns[item.id]?.hasMore && (
                  <button
                    className={styles.showMore}
                    aria-label={
                      columnErrors[item.id]
                        ? ui("Retry loading more {0} tasks", boardListName(item, ui))
                        : undefined
                    }
                    disabled={Boolean(loadingColumn) || mutationBusy}
                    onClick={() => void showMore(item.id)}
                  >
                    {loadingColumn === item.id
                      ? ui("Loading…")
                      : columnErrors[item.id]
                        ? ui("Retry")
                        : ui("Show {0} more", (columns[item.id]?.count || 0) - (columns[item.id]?.results.length || 0))}
                  </button>
                )}
              </section>
            ))}
          </div>
        </>
      ) : (
        list && (
          <div className={styles.tableCard}>
            <div className={styles.desktopTable}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    {[
                      { name: ui("TASK"), ordering: "title" },
                      { name: ui("STATUS"), ordering: "status" },
                      { name: ui("PRIORITY"), ordering: "priority" },
                      { name: ui("ASSIGNEE"), ordering: null },
                      { name: ui("DUE"), ordering: "due_date" },
                    ].map((column) => (
                      <th
                        key={column.name}
                        aria-sort={
                          column.ordering &&
                          filters.ordering.replace("-", "") === column.ordering
                            ? filters.ordering.startsWith("-")
                              ? "descending"
                              : "ascending"
                            : undefined
                        }
                      >
                        {column.ordering ? (
                          <button
                            className={styles.sortButton}
                            onClick={() =>
                              applyFilters({
                                ...filters,
                                ordering: (filters.ordering === column.ordering
                                  ? `-${column.ordering}`
                                  : column.ordering) as TaskFilters["ordering"],
                              })
                            }
                          >
                            {column.name}
                            {filters.ordering.replace("-", "") ===
                              column.ordering && (
                              <span>
                                {filters.ordering.startsWith("-") ? "↓" : "↑"}
                              </span>
                            )}
                          </button>
                        ) : (
                          column.name
                        )}
                      </th>
                    ))}
                    <th aria-label={ui("Task actions")} />
                  </tr>
                </thead>
                <tbody>
                  {list.results.map((task) => (
                    <tr key={task.id}>
                      <td>
                        <button
                          className={styles.titleButton}
                          onClick={() => openTask(task.id)}
                        >
                          <span className={task.status === "done" ? styles.completedTitle : undefined}>{task.title}</span>
                        </button>
                      </td>
                      <td>{completion(task)}</td>
                      <td>{priority(task)}</td>
                      <td>{assignee(task, true)}</td>
                      <td>{due(task, true)}</td>
                      <td>{actions(task)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={styles.mobileList}>
              {list.results.map((task) => (
                <article className={styles.taskCard} key={task.id} onClick={(event) => {
                  if (!(event.target as Element).closest("button, a, input, select, textarea, [data-task-actions]"))
                    openTask(task.id);
                }}>
                  <div className={styles.cardTitle}>
                    {priority(task)}
                    {completion(task)}
                  </div>
                  <button className={styles.titleButton} onClick={() => openTask(task.id)}>
                    <span className={task.status === "done" ? styles.completedTitle : undefined}>{task.title}</span>
                  </button>
                  <div className={styles.mobileTaskFooter}>
                    {assignee(task)}
                    {due(task)}
                    {commentCount(task)}
                    {actions(task)}
                  </div>
                </article>
              ))}
            </div>
            <div className={styles.pagination}>
              <span>
                {ui("Showing")} {formatNumber(list.results.length ? (page - 1) * 20 + 1 : 0)}–
                {formatNumber(list.results.length
                  ? (page - 1) * 20 + list.results.length
                  : 0)}{" "}
                {ui("of")} {formatNumber(list.count)}
              </span>
              <div className={styles.actions}>
                <button
                  className={styles.secondaryButton}
                  disabled={!list.previous}
                  onClick={() => changePage(page - 1)}
                >{ui("Previous")}</button>
                <button
                  className={styles.secondaryButton}
                  disabled={!list.next}
                  onClick={() => changePage(page + 1)}
                >{ui("Next")}</button>
              </div>
            </div>
          </div>
        )
      )}
      {lists.length > 0 && !loading && (total > 0 || filtered || view === "board") && (
        <button
          className={styles.mobileNew}
          aria-label={ui("New task")}
          onClick={() => setCreating(view === "board" && mobileList ? mobileList : initialList)}
        >
          <span aria-hidden="true">+</span>{ui("New task")}
        </button>
      )}
      {filtering && (
        <TaskFiltersDialog
          filters={filters}
          view={view}
          {...memberProps}
          onClose={() => setFiltering(false)}
          onApply={(next, mode) => {
            setFiltering(false);
            applyFilters(next, mode);
          }}
        />
      )}
      {listEditor && accessToken && canDelete && (
        <BoardListDialog
          token={accessToken}
          slug={workspace.slug}
          projectId={project.id}
          list={listEditor === "new" ? null : listEditor}
          lists={visibleLists}
          onClose={() => setListEditor(null)}
          onSaved={(saved) => {
            setListEditor(null);
            if (saved) setActiveList(saved.id);
            if (filtered && listEditor === "new") applyFilters(emptyTaskFilters);
            setReload((value) => value + 1);
          }}
        />
      )}
      {creating && accessToken && (
        <TaskDialog
          title={ui("New task")}
          description={ui("Add a task to {0}.", project.name)}
          onClose={() => setCreating(null)}
          busy={saving}
        >
          <TaskForm
            scope={{ token: accessToken, slug: workspace.slug, projectId: project.id }}
            lists={lists}
            initial={{ ...taskInput(undefined, "todo", creating.id), start_date: currentDay.toISOString().slice(0, 10) }}
            {...memberProps}
            onBusyChange={setSaving}
            onCancel={() => setCreating(null)}
            onSubmit={async (input) => {
              await createTask(accessToken, workspace.slug, project.id, input);
              setCreating(null);
              setReload((value) => value + 1);
              setNotice("Task created.");
            }}
          />
        </TaskDialog>
      )}
      {taskId && accessToken && !deleting && (
        <TaskDrawer
          key={taskId}
          lists={lists}
          token={accessToken}
          slug={workspace.slug}
          projectId={project.id}
          taskId={taskId}
          canDelete={canDelete}
          {...memberProps}
          onClose={() => openTask(null)}
          onSaved={() => {
            setReload((value) => value + 1);
            setNotice("Task saved.");
          }}
          onDelete={requestDelete}
          onMissing={() => setMissingId(taskId)}
          onCommentCountChange={updateCommentCount}
        />
      )}
      {deleting && (
        <TaskDialog
          title={blocked ? ui("Can’t delete this task") : ui("Delete this task?")}
          description={
            blocked
              ? deleting.title
              : ui("“{0}” will be permanently deleted. This can’t be undone.", deleting.title)
          }
          onClose={closeAction}
          busy={mutationBusy}
        >
          {actionError && (
            <p className={styles.alert} role="alert">
              {ui(actionError)}
            </p>
          )}
          <div className={styles.actions}>
            <button
              className={styles.secondaryButton}
              disabled={mutationBusy}
              onClick={closeAction}
            >
              {blocked ? ui("Close") : ui("Cancel")}
            </button>
            {!blocked && (
              <button
                className={styles.dangerButton}
                disabled={mutationBusy}
                onClick={() => void confirmDelete()}
              >
                {mutationBusy ? ui("Deleting…") : ui("Delete task")}
              </button>
            )}
          </div>
        </TaskDialog>
      )}
      {moving && (
        <TaskDialog
          title={ui("Move task")}
          description={`“${moving.task.title}”`}
          onClose={closeAction}
          busy={mutationBusy}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void performMove(moving.task, moving.listId, null, moving.first);
            }}
          >
            <fieldset className={styles.filterGroup}>
              <legend>{ui("Board list")}</legend>
              {lists.map((item) => (
                <label className={styles.radioOption} key={item.id}>
                  <input
                    type="radio"
                    name="move-task-list"
                    value={item.id}
                    checked={moving.listId === item.id}
                    disabled={mutationBusy}
                    onChange={() =>
                      setMoving(
                        (current) =>
                          current && { ...current, listId: item.id },
                      )
                    }
                  />
                  <span>
                    <strong>{boardListName(item, ui)}</strong>

                  </span>
                </label>
              ))}
            </fieldset>
            <div className={styles.field}>
              <label htmlFor="move-task-position">{ui("Position")}</label>
              <select
                id="move-task-position"
                value={moving.first ? "first" : "last"}
                disabled={mutationBusy}
                onChange={(event) =>
                  setMoving(
                    (current) =>
                      current && {
                        ...current,
                        first: event.target.value === "first",
                      },
                  )
                }
              >
                <option value="last">{ui("At the end of the column")}</option>
                <option value="first">{ui("At the beginning of the column")}</option>
              </select>
            </div>
            {actionError && (
              <p className={styles.alert} role="alert">
                {ui(actionError)}
              </p>
            )}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={mutationBusy}
                onClick={closeAction}
              >{ui("Cancel")}</button>
              <button className={styles.primaryButton} disabled={mutationBusy}>
                {mutationBusy ? ui("Moving…") : ui("Move task")}
              </button>
            </div>
          </form>
        </TaskDialog>
      )}
    </div>
  );
}
