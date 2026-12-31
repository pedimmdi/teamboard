import { useEffect, useId, useRef, useState } from "react";
import type { GanttResult } from "@/lib/api";
import { dependencyPath, type Bar } from "./gantt-dates";
import styles from "./gantt.module.css";

export default function DependencyArrows({ rows, dependencies, rtl }: {
  rows: { task: GanttResult["results"][number]; bar: Bar }[];
  dependencies: GanttResult["dependencies"];
  rtl: boolean;
}) {
  const marker = useId();
  const overlay = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const svg = overlay.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const byId = new Map(rows.map(({ task, bar }, index) => [task.id, { task, bar, index }]));
  return (
    <svg ref={overlay} className={styles.arrows} role="group">
      <defs>
        <marker id={marker} orient="auto" markerWidth="7" markerHeight="7" refX="7" refY="3.5"
          markerUnits="userSpaceOnUse">
          <path d="M0 0 L7 3.5 L0 7 Z" fill="currentColor" />
        </marker>
      </defs>
      {width > 0 && dependencies.map(({ predecessor, successor, kind }) => {
        const source = byId.get(predecessor);
        const target = byId.get(successor);
        if (!source || !target) return null;
        const label = `${source.task.title} → ${target.task.title} · ${kind}`;
        return (
          <path key={predecessor + successor} role="img" aria-label={label} data-kind={kind}
            d={dependencyPath(source, target, kind, width, rtl)} markerEnd={`url(#${marker})`}
            fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <title>{label}</title>
          </path>
        );
      })}
    </svg>
  );
}
