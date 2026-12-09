"use client";

import { useState, type InputHTMLAttributes } from "react";
import { formatPersianInput, parsePersianInput } from "@/lib/account-dates";
import { useLocale } from "@/lib/preferences";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & {
  value?: string;
  defaultValue?: string;
  timed?: boolean;
  onValueChange?: (value: string) => void;
};

export default function AccountDateInput({ value, defaultValue = "", timed = false, onValueChange, name, ...props }: Props) {
  const { calendar, t } = useLocale();
  const [localValue, setLocalValue] = useState(defaultValue);
  const [edit, setEdit] = useState<{ raw: string; canonical: string; invalid: boolean }>();
  const canonical = value ?? localValue;
  const currentEdit = edit?.canonical === canonical ? edit : undefined;

  function update(next: string) {
    if (value === undefined) setLocalValue(next);
    onValueChange?.(next);
  }

  if (calendar !== "persian") return <input {...props} name={name} type={timed ? "datetime-local" : "date"}
    value={canonical} onChange={(event) => update(event.target.value)} />;

  return <>
    <input {...props} type="text" dir="ltr" autoComplete="off"
      placeholder={timed ? "1405/09/18 09:00" : "1405/09/18"}
      title={timed ? t("Solar Hijri date and time", "تاریخ و ساعت شمسی") : t("Solar Hijri date", "تاریخ شمسی")}
      value={currentEdit?.raw ?? formatPersianInput(canonical)}
      aria-invalid={currentEdit?.invalid || props["aria-invalid"]}
      ref={(input) => input?.setCustomValidity(currentEdit?.invalid
        ? t("Enter a valid Solar Hijri date.", "تاریخ شمسی معتبر وارد کنید.")
        : "")}
      onChange={(event) => {
        const raw = event.target.value;
        const parsed = parsePersianInput(raw, timed);
        setEdit({ raw, canonical: parsed ?? canonical, invalid: parsed === null });
        if (parsed !== null) update(parsed);
      }} />
    {name && <input type="hidden" name={name} value={canonical} disabled={props.disabled} />}
  </>;
}
