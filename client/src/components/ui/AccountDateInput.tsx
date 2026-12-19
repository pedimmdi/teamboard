"use client";

import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { formatPersianInput, parsePersianInput } from "@/lib/account-dates";
import { iranCivilDay, IRAN_TIME_ZONE } from "@/lib/iran-time";
import { useLocale } from "@/lib/preferences";
import { adjacentMonth, dayOfMonth, monthDays, monthStart, shiftDay } from "@/components/calendar/calendar-dates";
import CalendarIcon from "@/components/calendar/calendar-icon";
import styles from "./AccountDateInput.module.css";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & {
  value?: string;
  defaultValue?: string;
  timed?: boolean;
  timeOnly?: boolean;
  onValueChange?: (value: string) => void;
};

function isoDay(day: Date) {
  return day.toISOString().slice(0, 10);
}

function Picker({ id, value, timed, timeOnly, clearable, onChange, onClose }: {
  id: string;
  value: string;
  timed: boolean;
  timeOnly: boolean;
  clearable: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const { calendar, timeZone, locale, formatDate, formatNumber, t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const today = timeZone === IRAN_TIME_ZONE ? iranCivilDay(new Date()) : new Date(isoDay(new Date()));
  const [day, setDay] = useState(() => value && !timeOnly ? new Date(value.slice(0, 10)) : today);
  const [hour, setHour] = useState((timeOnly ? value : value.slice(11)).slice(0, 2) || "09");
  const [minute, setMinute] = useState((timeOnly ? value : value.slice(11)).slice(3, 5) || "00");
  const persian = calendar === "persian";
  const [year, month] = (persian ? formatPersianInput(isoDay(day)) : isoDay(day)).split(/[-/]/).map(Number);
  const days = monthDays(day, calendar, persian ? 6 : 1);
  const first = monthStart(day, calendar);
  const end = adjacentMonth(day, 1, calendar);
  const title = timeOnly ? t("Choose time", "انتخاب ساعت") : timed
    ? t("Choose date and time", "انتخاب تاریخ و ساعت") : t("Choose date", "انتخاب تاریخ");
  const time = hour + ":" + minute;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    selected.current?.focus();
    return () => element.close();
  }, []);

  function startOfMonth(y: number, m: number) {
    return persian
      ? new Date(parsePersianInput(String(y).padStart(4, "0") + "/" + m + "/01")!)
      : new Date(Date.UTC(y, m - 1, 1));
  }

  function move(event: KeyboardEvent) {
    const right = locale === "fa" ? -1 : 1;
    const steps: Record<string, number> = { ArrowRight: right, ArrowLeft: -right, ArrowUp: -7, ArrowDown: 7 };
    if (!steps[event.key]) return;
    event.preventDefault();
    setDay(shiftDay(day, steps[event.key]));
    requestAnimationFrame(() => selected.current?.focus());
  }

  function closePicker() {
    dialog.current?.close();
    onClose();
  }

  function choose(next: string) {
    onChange(next);
    closePicker();
  }

  function options(count: number) {
    return Array.from({ length: count }, (_, n) =>
      <option key={n} value={String(n).padStart(2, "0")}>{formatNumber(n, { minimumIntegerDigits: 2 })}</option>);
  }

  return (
    <dialog ref={dialog} className={styles.picker} id={id} aria-label={title}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={closePicker}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) closePicker();
      }}>
      <div className={styles.content}>
        <header>
          <strong>{title}</strong>
          <button type="button" aria-label={t("Close", "بستن")} onClick={closePicker}>×</button>
        </header>
        {!timeOnly && <>
          <div className={styles.month}>
            <button type="button" aria-label={t("Previous month", "ماه قبل")}
              onClick={() => setDay(adjacentMonth(day, -1, calendar))}>‹</button>
            <select aria-label={t("Month", "ماه")} value={month}
              onChange={(event) => setDay(startOfMonth(year, Number(event.target.value)))}>
              {Array.from({ length: 12 }, (_, i) =>
                <option key={i} value={i + 1}>{formatDate(startOfMonth(year, i + 1), { month: "long", timeZone: "UTC" })}</option>)}
            </select>
            <select aria-label={t("Year", "سال")} value={year}
              onChange={(event) => setDay(startOfMonth(Number(event.target.value), month))}>
              {Array.from({ length: 201 }, (_, i) => year + i - 100).map((y) =>
                <option key={y} value={y}>{formatNumber(y, { useGrouping: false })}</option>)}
            </select>
            <button type="button" aria-label={t("Next month", "ماه بعد")}
              onClick={() => setDay(adjacentMonth(day, 1, calendar))}>›</button>
          </div>
          <div className={styles.days} onKeyDown={move}>
            {days.slice(0, 7).map((d) => <span key={isoDay(d)}>{formatDate(d, { weekday: locale === "fa" ? "narrow" : "short", timeZone: "UTC" })}</span>)}
            {days.map((d) => {
              const active = +day === +d;
              return <button type="button" key={isoDay(d)} ref={active ? selected : undefined}
                data-outside={d < first || d >= end}
                data-date={isoDay(d)} tabIndex={active ? 0 : -1} aria-pressed={active}
                aria-current={+d === +today ? "date" : undefined}
                aria-label={formatDate(d, { dateStyle: "full", timeZone: "UTC" })}
                onClick={() => setDay(d)}>{formatNumber(dayOfMonth(d, calendar))}</button>;
            })}
          </div>
        </>}
        {(timeOnly || timed) && <div className={styles.time} dir="ltr">
          <select aria-label={t("Hour", "ساعت")} value={hour} onChange={(event) => setHour(event.target.value)}>{options(24)}</select>
          <span>:</span>
          <select aria-label={t("Minute", "دقیقه")} value={minute} onChange={(event) => setMinute(event.target.value)}>{options(60)}</select>
        </div>}
        <footer>
          {!timeOnly && <button type="button" onClick={() => setDay(today)}>{t("Today", "امروز")}</button>}
          {clearable && <button type="button" onClick={() => choose("")}>{t("Clear", "پاک کردن")}</button>}
          <button type="button" className={styles.apply} onClick={() => choose(timeOnly ? time : isoDay(day) + (timed ? "T" + time : ""))}>
            {t("Apply", "تأیید")}
          </button>
        </footer>
      </div>
    </dialog>
  );
}

export default function AccountDateInput({
  value, defaultValue = "", timed = false, timeOnly = false, onValueChange, name, ...props
}: Props) {
  const { calendar, t } = useLocale();
  const [localValue, setLocalValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const id = useId();
  const canonical = value ?? localValue;
  const display = !timeOnly && calendar === "persian" ? formatPersianInput(canonical) : canonical.replace("T", " ");

  return (
    <span className={styles.field}>
      <input {...props} type="text" readOnly dir="ltr" role="combobox" autoComplete="off"
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        value={display} placeholder={timeOnly ? t("Choose time", "انتخاب ساعت") : t("Choose date", "انتخاب تاریخ")}
        onClick={() => setOpen(true)} onKeyDown={(event) => {
          if (["Enter", " ", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
          }
        }} />
      {timeOnly ?
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" />
        </svg> : <CalendarIcon />}
      {name && <input type="hidden" name={name} value={canonical} disabled={props.disabled} />}
      {open && createPortal(
        <Picker id={id} value={canonical} timed={timed} timeOnly={timeOnly}
          clearable={Boolean(canonical && !props.required)} onClose={() => setOpen(false)}
          onChange={(next) => {
            if (value === undefined) setLocalValue(next);
            onValueChange?.(next);
          }} />, document.body)}
    </span>
  );
}
