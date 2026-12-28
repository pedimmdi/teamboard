import { adjacentMonth, monthStart, shiftDay, weekStart } from "@/components/calendar/calendar-dates";
import type { GanttTask } from "@/lib/api";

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
