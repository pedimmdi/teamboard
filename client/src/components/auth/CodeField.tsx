"use client";

import { useId } from "react";
import styles from "./account-code.module.css";

export default function CodeField({ label, value, onChange, autoFocus }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  return <div className={styles.codeField}>
    <label htmlFor={id}>{label}</label>
    <div className={styles.codeControl} dir="ltr">
      <input id={id} autoComplete="one-time-code" inputMode="numeric" autoFocus={autoFocus} value={value}
        onChange={(event) => onChange(event.target.value.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15)).replace(/[^0-9]/g, "").slice(0, 5))} required />
      <div className={styles.cells} aria-hidden="true">{Array.from({ length: 5 }, (_, index) => (
        <span key={index} data-current={index === Math.min(4, value.length)} data-filled={index < value.length}>{value[index] ?? ""}</span>
      ))}</div>
    </div>
  </div>;
}
