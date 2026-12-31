import { getTasks, moveTask, type TaskCard, type TaskQuery } from "@/lib/api";

export type Column = { results: TaskCard[]; count: number; page: number; hasMore: boolean };
type Columns = Partial<Record<string, Column>>;
export const columnPageSize = 4;

export async function readBoardColumn(
  token: string, slug: string, projectId: string, query: TaskQuery, id: string, pages: number,
): Promise<Column> {
  const results: TaskCard[] = [];
  for (let page = 1; ; page++) {
    const data = await getTasks(token, slug, projectId, {
      ordering: "position", ...query, board_list: id, page, page_size: columnPageSize,
    });
    results.push(...data.results);
    if (!data.next || page >= pages) return { count: data.count, hasMore: Boolean(data.next), page, results };
  }
}

export function applyBoardMove(
  columns: Columns,
  sourceId: string,
  moved: TaskCard,
  beforeId: string | null,
  first: boolean,
) {
  const source = columns[sourceId];
  const destination = columns[moved.board_list];
  if (!source || !destination || !source.results.some(task => task.id === moved.id)) return columns;
  const same = sourceId === moved.board_list;
  const remaining = source.results.filter(task => task.id !== moved.id);
  const results = same ? remaining : destination.results.filter(task => task.id !== moved.id);
  const anchor = results.findIndex(task => task.id === beforeId);
  const index = first ? 0 : anchor < 0 ? results.length : anchor;
  results.splice(index, 0, moved);
  const updated = { ...columns };
  if (!same) {
    updated[sourceId] = { ...source, results: remaining, count: source.count - 1 };
  }
  updated[moved.board_list] = {
    ...destination,
    count: destination.count + (same ? 0 : 1),
    results: results.slice(0, destination.page * columnPageSize),
  };
  return updated;
}

export async function moveTaskToPosition(
  token: string,
  slug: string,
  projectId: string,
  taskId: string,
  destination: { board_list: string },
  beforeId: string | null = null,
  first = false,
) {
  const target = beforeId
    ? { before_task: beforeId }
    : { placement: first ? ("first" as const) : ("last" as const) };
  return moveTask(token, slug, projectId, taskId, destination, target);
}
