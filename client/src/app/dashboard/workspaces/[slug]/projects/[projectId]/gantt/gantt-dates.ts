import { adjacentMonth, monthStart, shiftDay, weekStart } from "@/components/calendar/calendar-dates";
import type { DependencyKind, GanttTask } from "@/lib/api";

const dayMs = 86_400_000;

export function period(anchor: Date, view: "week" | "month", calendar: "persian" | "gregory") {
  const first = view === "week" ? weekStart(anchor, calendar === "persian" ? 6 : 1) : monthStart(anchor, calendar);
  const next = view === "week" ? shiftDay(first, 7) : adjacentMonth(first, 1, calendar);
  const length = (+next - +first) / dayMs;
  return {
    first, next, length,
    days: Array.from({ length }, (_, index) => shiftDay(first, index).toISOString().slice(0, 10)),
  };
}

export function barPosition(task: Pick<GanttTask, "start_date" | "due_date">, first: Date, length: number) {
  const start = task.start_date ?? task.due_date;
  const end = task.due_date ?? task.start_date;
  if (!start || !end) return null;
  const from = (Date.parse(start) - +first) / dayMs;
  const to = (Date.parse(end) - +first) / dayMs;
  if (to < 0 || from >= length) return null;
  const left = Math.max(0, from);
  const right = Math.min(length, to + 1);
  return {
    offset: left / length * 100,
    width: (right - left) / length * 100,
    milestone: start === end,
    clippedStart: from < 0,
    clippedEnd: to >= length,
  };
}

export const rowHeight = 44;
export type Bar = NonNullable<ReturnType<typeof barPosition>>;

export function dependencyPath(
  source: { bar: Bar; index: number }, target: { bar: Bar; index: number },
  kind: DependencyKind, width: number, rtl: boolean,
) {
  function anchor({ bar, index }: typeof source, edge: string) {
    const finish = edge === "F";
    const side = (finish ? 1 : -1) * (rtl ? -1 : 1);
    const center = (bar.offset + bar.width / 2) * width / 100;
    const radius = bar.milestone ? 10 : bar.width * width / 200;
    const x = (rtl ? width - center : center) + side * radius;
    return { x, y: (index + .5) * rowHeight, side };
  }
  const from = anchor(source, kind[0]);
  const to = anchor(target, kind[1]);
  const vertical = Math.sign(to.y - from.y);
  const gap = from.y + vertical * rowHeight / 2;
  // Route along the row boundary, leaving the arrowhead outside the destination bar.
  const start = from.x + from.side * 9;
  const end = to.x + to.side * 9;
  // At the timeline boundary there is no room for a horizontal arrowhead.
  const startAtEdge = start < 0 || start > width;
  const endAtEdge = end < 0 || end > width;
  const startX = startAtEdge ? from.x - from.side * 5 : start;
  const endX = endAtEdge ? to.x - to.side * 5 : end;
  const origin = startAtEdge
    ? `M${startX} ${from.y + vertical * 14}`
    : `M${from.x} ${from.y} H${startX}`;
  const destination = endAtEdge
    ? `V${to.y - vertical * 14}`
    : `V${to.y} H${to.x}`;
  return `${origin} V${gap} H${endX} ${destination}`;
}
