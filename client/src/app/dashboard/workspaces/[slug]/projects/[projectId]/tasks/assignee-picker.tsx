"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { useEffect, useId, useRef, useState } from "react";
import type { ProjectMember } from "@/lib/api";
import Avatar from "@/components/ui/Avatar";
import DesignIcon from "@/components/ui/DesignIcon";
import styles from "./tasks.module.css";

export default function AssigneePicker({
  members,
  value,
  onChange,
  filter = false,
  disabled = false,
  loading = false,
  error,
  onRetry,
}: {
  members: ProjectMember[];
  value: string;
  onChange: (value: string) => void;
  filter?: boolean;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const { ui } = useWorkspaceLocale();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const me = members.find((member) => member.is_current_user);
  const options = [
    ...(filter
      ? [
          { value: "", label: "Anyone", avatar: null },
          { value: "me", label: "Me", avatar: me?.avatar },
        ]
      : []),
    ...(!filter && me
      ? [
          {
            value: String(me.user_id),
            label: "Assign to me",
            avatar: me.avatar,
          },
        ]
      : []),
    ...members
      .filter((member) => !member.is_current_user)
      .map((member) => ({
        value: String(member.user_id),
        label: member.user_email,
        avatar: member.avatar,
      })),
  ];
  const selected = options.find((option) => option.value === value);
  const label = ui(selected?.label ??
    (value ? "Current assignee" : filter ? "Anyone" : "Select a member"));
  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const previousOverflow = document.body.style.overflow;
    const popup = panel.current!;
    if (window.matchMedia("(max-width: 767px)").matches) {
      document.body.style.overflow = "hidden";
      popup.focus({ preventScroll: true });
    } else {
      const container = popup.closest<HTMLElement>(`.${styles.sidePanel}, .${styles.dialog}`);
      if (container) {
        const bounds = container.getBoundingClientRect();
        const rect = popup.getBoundingClientRect();
        const bottom = Math.min(bounds.bottom, window.innerHeight) - 12;
        const offset = Math.min(rect.bottom - bottom, rect.top - bounds.top - 8);
        if (offset > 0) container.scrollTop += offset;
      }
      popup.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }
    function pointer(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        button?.focus();
        return;
      }
      const items = Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          "input, button:not(:disabled)",
        ) ?? [],
      ).filter((item) => item.getClientRects().length);
      if (!items.length) return;
      const index = items.findIndex((item) => item === document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = event.key === "ArrowDown" ? index + 1 : index <= 0 ? items.length - 1 : index - 1;
        items[next % items.length]?.focus();
      }
      if (
        event.key === "Tab" &&
        ((event.shiftKey && index <= 0) ||
          (!event.shiftKey && index === items.length - 1))
      ) {
        event.preventDefault();
        items[event.shiftKey ? items.length - 1 : 0]?.focus();
      }
    }
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", keydown, true);
    };
  }, [open]);
  return (
    <div className={styles.picker} ref={ref}>
      <button
        className={`${styles.selectButton} ${filter && value ? styles.activeFilter : ""}`}
        type="button"
        ref={trigger}
        disabled={disabled}
        aria-label={
          filter ? ui("Filter by assignee: {0}", label) : ui("Assignee: {0}", label)
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setSearch("");
          setOpen((current) => !current);
        }}
      >
        <span>
          {filter ? (value ? ui("Assignee · {0}", label) : ui("Assignee")) : label}
        </span>
        <DesignIcon name="chevron-down" />
      </button>
      {open && (
        <>
          <div
            className={styles.pickerBackdrop}
            onClick={() => {
              setOpen(false);
              trigger.current?.focus();
            }}
          />
          <div
            className={styles.pickerPanel}
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={ui("Assignee")}
            id={id}
          >
            <h3>{ui("Assignee")}</h3>
            <p className={styles.hint}>
              {filter
                ? ui("Filter by who is assigned.")
                : ui("Only project members can be assigned.")}
            </p>
            <input
              aria-label={ui("Search members")}
              placeholder={ui("Search members…")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {loading && (
              <p className={styles.hint} role="status">{ui("Loading project members…")}</p>
            )}
            {error && (
              <>
                <p className={styles.error} role="alert">
                  {ui(error)}
                </p>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={onRetry}
                >{ui("Retry members")}</button>
              </>
            )}
            <div className={styles.pickerOptions}>
              {options
                .filter((option) =>
                  ui(option.label).toLowerCase().includes(search.toLowerCase()),
                )
                .map((option) => (
                  <button
                    key={option.value || "any"}
                    type="button"
                    aria-label={ui(option.label)}
                    aria-pressed={value === option.value}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                      trigger.current?.focus();
                    }}
                  >
                    <Avatar
                      src={option.avatar}
                      fallback={ui(option.label).charAt(0).toUpperCase()}
                      className={styles.avatar}
                      size={24}
                    />
                    <span>{ui(option.label)}</span>
                    {value === option.value && (
                      <span aria-hidden="true">✓</span>
                    )}
                  </button>
                ))}
            </div>
            {!options.some((option) =>
              ui(option.label).toLowerCase().includes(search.toLowerCase()),
            ) && <p className={styles.hint}>{ui("No members match your search.")}</p>}
            <button
              className={`${styles.secondaryButton} ${styles.pickerClose}`}
              type="button"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >{ui("Close")}</button>
          </div>
        </>
      )}
    </div>
  );
}
