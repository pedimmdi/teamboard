"use client";

import { useEffect, useId, useRef, useState } from "react";
import ChatIcon from "@/components/chats/chat-icon";
import { validateChatFiles } from "@/components/chats/chat-utils";
import {
  ApiError, deleteTaskAttachment, downloadTaskAttachment, getTaskAttachments,
  uploadTaskAttachments, type TaskAttachment,
} from "@/lib/api";
import { downloadFile } from "@/lib/download-file";
import { useWorkspaceLocale } from "@/lib/workspace-locale";
import styles from "./tasks.module.css";

export default function TaskAttachments({ token, slug, projectId, taskId, disabled, onBusyChange }: {
  token: string;
  slug: string;
  projectId: string;
  taskId: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const { ui, formatNumber } = useWorkspaceLocale();
  const field = useRef<HTMLInputElement>(null);
  const heading = useId();
  const [items, setItems] = useState<TaskAttachment[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const scope = [token, slug, projectId, taskId] as const;
  useEffect(() => {
    const controller = new AbortController();
    getTaskAttachments(token, slug, projectId, taskId, controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Unable to load attachments.");
    });
    return () => controller.abort();
  }, [token, slug, projectId, taskId, revision]);

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    onBusyChange(true);
    try {
      await action();
    } catch (error) {
      const field = error instanceof ApiError && error.errors ? Object.values(error.errors).flat()[0] : "";
      setError(field || (error instanceof Error ? error.message : "Unable to update attachments."));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  function upload(files: File[]) {
    if (!files.length || !items) return;
    const validation = validateChatFiles(files);
    if (validation || files.length + items.length > 20) {
      setError(validation || "A task can have at most 20 files.");
      return;
    }
    void run(async () => {
      const added = await uploadTaskAttachments(...scope, files);
      setItems(current => [...(current ?? []), ...added]);
    });
  }

  return (
    <section className={styles.attachments} aria-labelledby={heading} aria-busy={busy}>
      <div className={styles.attachmentHeader}>
        <h4 id={heading}>{ui("Attachments")}{items && ` · ${formatNumber(items.length)}`}</h4>
        <input ref={field} hidden multiple type="file" aria-label={ui("Task files")}
          accept=".pdf,.csv,.txt,.png,.jpg,.jpeg" disabled={disabled || busy || !items}
          onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            upload(files);
          }} />
        <button type="button" className={styles.attachmentAction} disabled={disabled || busy || !items || items.length >= 20}
          onClick={() => field.current?.click()}>
          <ChatIcon name="clip" size={16} />{ui("Attach files")}
        </button>
      </div>
      {error && <p role="alert" className={styles.alert}>{ui(error)}</p>}
      {!items && error && <button type="button" className={styles.secondaryButton} onClick={() => {
        setError("");
        setRevision(value => value + 1);
      }}>{ui("Try again")}</button>}
      {busy && <p role="status" className={styles.hint}>{ui("Processing files…")}</p>}
      {items && items.length > 0 && <ul>
        {items.map(item => (
          <li key={item.id}>
            <button type="button" className={styles.fileDownload} disabled={disabled || busy}
              aria-label={ui("Download {0}", item.filename)}
              onClick={() => void run(async () => downloadFile(await downloadTaskAttachment(...scope, item.id), item.filename))}>
              <ChatIcon name="file" size={18} />
              <span><bdi>{item.filename}</bdi><small>{formatNumber(item.size / 1024, { maximumFractionDigits: 1 })} {ui("KB")}</small></span>
              <ChatIcon name="download" size={16} />
            </button>
            {item.can_delete && <button type="button" className={styles.iconButton} aria-label={ui("Remove {0}", item.filename)}
              disabled={disabled || busy} onClick={() => setConfirming(item.id)}>×</button>}
            {confirming === item.id && <div className={styles.fileConfirm}>
              <span>{ui("Remove {0}?", item.filename)}</span>
              <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setConfirming(null)}>{ui("Cancel")}</button>
              <button type="button" className={styles.dangerOutline} disabled={busy || disabled} onClick={() => void run(async () => {
                await deleteTaskAttachment(...scope, item.id);
                setItems(current => current?.filter(file => file.id !== item.id) ?? []);
                setConfirming(null);
              })}>{ui("Remove")}</button>
            </div>}
          </li>
        ))}
      </ul>}
      <small className={styles.hint}>{ui("PDF, CSV, TXT, PNG, JPEG")} · {ui("Up to 5 MB per file")}</small>
    </section>
  );
}
