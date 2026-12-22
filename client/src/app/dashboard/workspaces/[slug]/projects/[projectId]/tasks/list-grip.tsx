"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import styles from "./tasks.module.css";

type Drag = {
  pointer: number;
  x: number;
  y: number;
  container: HTMLElement;
  frame?: number;
};

export default function ListGrip({ name, busy, onPreview, onMove, onChoose }: {
  name: string;
  busy: boolean;
  onPreview: (target: string | null) => void;
  onMove: (target: string) => void;
  onChoose: () => void;
}) {
  const { ui } = useWorkspaceLocale();
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (drag.current?.frame !== undefined) cancelAnimationFrame(drag.current.frame);
    };
  }, []);

  function targetAt(x: number, y: number) {
    const item = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-board-list]");
    return item?.parentElement === drag.current?.container ? item?.dataset.boardList : undefined;
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || busy) return;
    const container = event.currentTarget.closest("[data-board-list]")?.parentElement;
    if (!container) return;
    moved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, container };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!moved.current && Math.hypot(x - current.x, y - current.y) < 5) return;
    moved.current = true;
    setCursor({ x, y });
    if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    // Keep off-screen columns and rows reachable without scrolling the whole page.
    function update() {
      if (!current || drag.current !== current) return;
      const el = current.container;
      const rect = el.getBoundingClientRect();
      const dx = x < rect.left + 20 ? -9 : x > rect.right - 20 ? 9 : 0;
      const dy = y < rect.top + 16 ? -6 : y > rect.bottom - 16 ? 6 : 0;
      const { scrollLeft, scrollTop } = el;
      el.scrollBy(dx, dy);
      onPreview(targetAt(x, y) ?? null);
      if (scrollLeft !== el.scrollLeft || scrollTop !== el.scrollTop)
        current.frame = requestAnimationFrame(update);
    }
    update();
  }

  function end() {
    if (!drag.current) return;
    if (drag.current.frame !== undefined) cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    setCursor(null);
    onPreview(null);
  }

  return (
    <>
      <button
        type="button"
        className={styles.listGrip}
        aria-label={ui("Reorder list {0}", name)}
        title={ui("Drag to reorder or select a position")}
        aria-disabled={busy}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={(event) => {
          if (drag.current?.pointer !== event.pointerId) return;
          const target = targetAt(event.clientX, event.clientY);
          end();
          if (moved.current && target && !busy) onMove(target);
        }}
        onLostPointerCapture={end}
        onPointerCancel={end}
        onKeyDown={(event) => { if (event.key === "Escape") end(); }}
        onClick={(event) => {
          if (!busy && (event.detail === 0 || !moved.current)) onChoose();
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 16 20" width="16" height="20" fill="currentColor">
          {[4, 10, 16].map(y => (
            <g key={y}><circle cx="5" cy={y} r="1.5" /><circle cx="11" cy={y} r="1.5" /></g>
          ))}
        </svg>
      </button>
      {cursor && (
        <span className={styles.dragLabel} aria-hidden="true" style={{ left: cursor.x, top: cursor.y }}>
          {name}
        </span>
      )}
    </>
  );
}
