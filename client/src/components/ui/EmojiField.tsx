"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { useLocale } from "@/lib/preferences";
import styles from "./EmojiField.module.css";

const emoji = [
  "😀", "😄", "😂", "😊", "😍", "🤔", "😎", "🥳",
  "😉", "😅", "🤩", "😇", "😮", "😢", "😬", "😴",
  "👍", "👎", "👏", "🙌", "🤝", "🙏", "💪", "👋",
  "❤️", "💚", "💙", "💛", "💯", "🔥", "✨", "🎉",
  "✅", "❌", "⚠️", "📌", "📅", "📝", "📎", "🔗",
  "🚀", "💡", "🎯", "🏆", "⏰", "👀", "🌱", "☕",
];

export default function EmojiField({ children, onValueChange }: {
  children: ReactElement;
  onValueChange?: (value: string) => void;
}) {
  const { t, locale } = useLocale();
  const field = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(false);
  const id = useId();
  const label = t("Add emoji", "افزودن ایموجی");

  function show() {
    const editor = field.current?.querySelector("textarea");
    if (!editor || editor.disabled || editor.readOnly) return;
    selection.current = { start: editor.selectionStart, end: editor.selectionEnd };
    setLimit(false);
    setOpen(true);
    panel.current?.showModal();
  }

  function insert(value: string) {
    const editor = field.current?.querySelector("textarea");
    if (!editor || editor.disabled || editor.readOnly) return;
    const { start, end } = selection.current;
    const { maxLength } = editor;
    const next = editor.value.slice(0, start) + value + editor.value.slice(end);
    if (maxLength >= 0 && next.length > maxLength) {
      setLimit(true);
      return;
    }
    const caret = start + value.length;
    selection.current = { start: caret, end: caret };
    setLimit(false);
    if (onValueChange) onValueChange(next);
    else {
      editor.setRangeText(value, start, end, "end");
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function close() {
    setOpen(false);
    const editor = field.current?.querySelector("textarea");
    if (!editor || editor.disabled || editor.readOnly) return;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(selection.current.start, selection.current.end);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const right = locale === "fa" ? -1 : 1;
    const step: Record<string, number> = { ArrowRight: right, ArrowLeft: -right, ArrowUp: -8, ArrowDown: 8 };
    const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
    const index = buttons.findIndex(button => button === event.target);
    if (index < 0 || !step[event.key]) return;
    event.preventDefault();
    buttons[(index + step[event.key] + buttons.length) % buttons.length]?.focus();
  }

  return (
    <div className={styles.field} ref={field}>
      {children}
      <button type="button" className={styles.trigger} aria-label={label} title={label}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={show}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 14a4 4 0 0 0 7 0M9 9.5v.5M15 9.5v.5" />
        </svg>
      </button>
      <dialog ref={panel} id={id} className={styles.panel} aria-label={label} onClose={close}
        onClick={event => { if (event.target === event.currentTarget) panel.current?.close(); }}>
        <div className={styles.body}>
          <div className={styles.heading}>
            <strong>{label}</strong>
            <button type="button" aria-label={t("Close", "بستن")} onClick={() => panel.current?.close()}>×</button>
          </div>
          <div className={styles.grid} onKeyDown={move}>
            {emoji.map(value => (
              <button key={value} type="button" onClick={() => insert(value)}>{value}</button>
            ))}
          </div>
          {limit && <p role="alert">{t("The text is too long.", "متن بیش از حد طولانی است.")}</p>}
        </div>
      </dialog>
    </div>
  );
}
