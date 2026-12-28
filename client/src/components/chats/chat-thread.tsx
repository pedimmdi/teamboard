"use client";

import { useWorkspaceLocale } from "@/lib/workspace-locale";
import { downloadFile } from "@/lib/download-file";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ApiError, chatWebSocketUrl, deleteChatMessage, downloadChatAttachment, editChatMessage,
  getChatMessage, getChatMessages, sendChatMessage, type ChatMessage, type WorkspaceMember,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useChatUnread } from "./chat-unread";
import Avatar from "@/components/ui/Avatar";
import EmojiField from "@/components/ui/EmojiField";
import ProjectDialog from "@/app/dashboard/workspaces/[slug]/projects/project-dialog";
import { mergeChatMessages, validateChatFiles } from "./chat-utils";
import ChatIcon from "./chat-icon";
import styles from "./chats.module.css";

const chatFileExtensions = ["pdf", "csv", "txt", "png", "jpg", "jpeg"];
const acceptedFiles = chatFileExtensions.map((ext) => "." + ext).join(",");
const compactFormats = chatFileExtensions.filter((ext) => ext !== "jpg").join(" ").toUpperCase();

function messageError(error: unknown) {
  return (error instanceof ApiError && error.errors ? Object.values(error.errors).flat().join(" ") : "")
    || (error instanceof Error ? error.message : "Unable to complete this action.");
}

export default function ChatThread({ slug, conversation, title, subtitle, avatar, members }: {
  slug: string; conversation: string; title: string; subtitle: string; avatar?: string | null; members: WorkspaceMember[];
}) {
  const { ui, locale, formatDate, formatNumber } = useWorkspaceLocale();
  const { accessToken, user } = useAuth();
  const {markRead, refresh: refreshUnread} = useChatUnread();
  const [jumpTarget, setJumpTarget] = useState<string | null>(null);
  const [readRevision, setReadRevision] = useState(0);
  const [readError, setReadError] = useState(false);
  const lastAcknowledged = useRef<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [next, setNext] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");
  const [olderError, setOlderError] = useState("");
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  const [connection, setConnection] = useState("Connecting…");
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const scrollToLatest = useRef(true);
  const changes = useRef(new Map<string, ChatMessage>());
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const controller = new AbortController();

    async function synchronize(initial: boolean) {
      try {
        const page = await getChatMessages(accessToken!, slug, conversation, 1, controller.signal);
        if (cancelled) return;
        setMessages((current) => mergeChatMessages(initial ? [] : current,
          page.results.map((message) => changes.current.get(message.id) ?? message)));
        if (initial) {
          setNext(2);
          setHasMore(Boolean(page.next));
          setError("");
        }
      } catch (error) {
        if (!cancelled && (initial || (error instanceof ApiError && [401, 403, 404].includes(error.status)))) {
          setError(messageError(error));
          if (error instanceof ApiError && [401, 403, 404].includes(error.status)) setMessages([]);
        }
      } finally {
        if (!cancelled && initial) setLoading(false);
      }
    }

    function connect() {
      if (cancelled) return;
      socket = new WebSocket(chatWebSocketUrl(slug, conversation), ["jwt", accessToken!]);
      socket.onopen = () => {
        attempts = 0;
        setConnection("Live");
        void synchronize(false);
      };
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (!["message.created", "message.updated", "message.deleted"].includes(payload.type)) return;
          const message = payload.message as ChatMessage;
          if (message.conversation !== conversation || typeof message.id !== "string") return;
          if (payload.type !== "message.updated") refreshUnread();
          changes.current.set(message.id, message);
          setMessages((current) => mergeChatMessages(current, [message]));
        } catch {}
      };
      socket.onclose = (event) => {
        if (cancelled) return;
        setConnection("Reconnecting…");
        if ([4401, 4403, 4404].includes(event.code)) {
          setConnection("Live connection unavailable. Refresh to reconnect.");
          if ([4403, 4404].includes(event.code)) {
            setMessages([]);
            setError("This conversation is no longer available.");
          }
          return;
        }
        retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempts++, 5)));
      };
      socket.onerror = () => socket?.close();
    }

    void synchronize(true);
    connect();
    const poll = window.setInterval(() => {
      if (!document.hidden) void synchronize(false);
    }, 30000);
    const focus = () => { void synchronize(false); };
    window.addEventListener("focus", focus);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(poll);
      window.removeEventListener("focus", focus);
      clearTimeout(retry);
      socket?.close();
    };
  }, [accessToken, slug, conversation, revision, refreshUnread]);

  useEffect(() => {
    if (scrollToLatest.current) bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  async function older() {
    if (!accessToken || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError("");
    try {
      const page = await getChatMessages(accessToken, slug, conversation, next);
      setMessages((current) => mergeChatMessages(current,
        page.results.map((message) => changes.current.get(message.id) ?? message)));
      setNext(next + 1);
      setHasMore(Boolean(page.next));
    } catch (error) { setOlderError(messageError(error)); }
    finally { setLoadingOlder(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || busy || (!content.trim() && !files.length)) return;
    const validation = validateChatFiles(files);
    if (validation) { setActionError(validation); return; }
    setBusy(true); setActionError("");
    try {
      const message = await sendChatMessage(accessToken, slug, conversation, content, reply?.id ?? null, files);
      changes.current.set(message.id, message);
      scrollToLatest.current = true;
      setMessages((current) => mergeChatMessages(current, [message]));
      setContent(""); setFiles([]); setReply(null);
    } catch (error) { setActionError(messageError(error)); }
    finally { setBusy(false); }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !editing || busy) return;
    setBusy(true); setActionError("");
    try {
      const message = await editChatMessage(accessToken, slug, conversation, editing.id, editText);
      changes.current.set(message.id, message);
      setMessages((current) => mergeChatMessages(current, [message]));
      setEditing(null);
    } catch (error) { setActionError(messageError(error)); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!accessToken || !deleting || busy) return;
    setBusy(true); setActionError("");
    try {
      await deleteChatMessage(accessToken, slug, conversation, deleting.id);
      const message = { ...deleting, content: "", deleted_at: new Date().toISOString(), attachments: [] };
      changes.current.set(message.id, message);
      setMessages((current) => mergeChatMessages(current, [message]));
      setDeleting(null);
    } catch (error) { setActionError(messageError(error)); }
    finally { setBusy(false); }
  }

  async function download(message: ChatMessage, attachment: ChatMessage["attachments"][number]) {
    if (!accessToken) return;
    setActionError("");
    try {
      const blob = await downloadChatAttachment(accessToken, slug, conversation, message.id, attachment.id);
      downloadFile(blob, attachment.filename);
    } catch (error) { setActionError(messageError(error)); }
  }

  async function jumpTo(id: string) {
    scrollToLatest.current = false;
    setActionError("");
    try {
      if (!messages.some((message) => message.id === id)) {
        if (!accessToken) return;
        const message = await getChatMessage(accessToken, slug, conversation, id);
        setMessages((current) => mergeChatMessages(current, [changes.current.get(id) ?? message]));
      }
      setJumpTarget(id);
    } catch (error) { setActionError(messageError(error)); }
  }

  useEffect(() => {
    if (!jumpTarget) return;
    const target = document.getElementById("chat-" + jumpTarget);
    if (!target) return;
    target.scrollIntoView({block: "center", behavior: "smooth"});
    target.animate([{background: "#e0e7ff"}, {background: "transparent"}], {duration: 1000});
    const frame = requestAnimationFrame(() => setJumpTarget(null));
    return () => cancelAnimationFrame(frame);
  }, [jumpTarget, messages]);

  useEffect(() => {
    const visible = () => {if (!document.hidden) setReadRevision((value) => value + 1);};
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {window.removeEventListener("focus", visible); document.removeEventListener("visibilitychange", visible);};
  }, []);

  useEffect(() => {
    const latest = messages.at(-1);
    if (!latest || document.hidden || !scrollToLatest.current || latest.id === lastAcknowledged.current) return;
    const timer = window.setTimeout(() => {
      void markRead(conversation, latest.id).then(() => {lastAcknowledged.current = latest.id; setReadError(false);})
        .catch(() => setReadError(true));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [messages, conversation, markRead, readRevision]);

  const timestamps = useMemo(() => messages.map(({ created_at }) => ({
    date: formatDate(created_at, { dateStyle: "long" }),
    time: formatDate(created_at, { timeStyle: "short" }),
  })), [messages, formatDate]);

  return (
    <section className={styles.thread} aria-label={title}>
      <header className={styles.threadHeader}>
        <Avatar src={avatar} fallback={(title === ui("Project chat") && subtitle ? subtitle : title).charAt(0).toUpperCase()}
          className={styles.threadAvatar} size={38} />
        <div className={styles.label}><h3><bdi>{title}</bdi></h3><small><bdi>{subtitle}</bdi></small></div>
        <span className={styles.connection} data-connected={connection === "Live"}>{ui(connection)}</span>
        {connection !== "Live" && <button onClick={() => setRevision((value) => value + 1)}>{ui("Reconnect")}</button>}
      </header>
      {readError && <p className={styles.error} role="alert">{ui("Unable to mark messages as read.")} <button onClick={() => setReadRevision((value) => value + 1)}>{ui("Retry read status")}</button></p>}
      <div className={styles.messages} role="log" aria-label={ui("Messages")} aria-live="polite" onScroll={(event) => {
        const element = event.currentTarget;
        const atBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
        if (atBottom && !scrollToLatest.current) setReadRevision((value) => value + 1);
        scrollToLatest.current = atBottom;
      }}>
        {loading ? <p role="status">{ui("Loading messages…")}</p> : error ? <div role="alert"><p>{ui(error)}</p>
          <button onClick={() => setRevision((value) => value + 1)}>{ui("Try again")}</button></div> : <>
          {hasMore && <button className={styles.older} disabled={loadingOlder} onClick={() => void older()}>{loadingOlder ? ui("Loading…") : ui("Load earlier messages")}</button>}
          {olderError && <p role="alert">{ui(olderError)}</p>}
          {!messages.length && <div className={styles.empty}><h3>{ui("Start the conversation")}</h3><p>{ui("Share an update or ask your team a question.")}</p></div>}
          {messages.map((message, index) => {
            const member = members.find((member) => member.user_id === message.sender_id);
            const parent = messages.find((parent) => parent.id === message.reply_to);
            const own = message.sender_id === user?.id;
            const { date, time } = timestamps[index];
            return <Fragment key={message.id}>
              {date !== timestamps[index - 1]?.date && <span className={styles.day}>{date}</span>}
              <article id={"chat-" + message.id} className={styles.message} data-own={own} dir="ltr">
                <Avatar className={styles.avatar} src={member?.avatar ?? null} fallback={(member?.user_email ?? "?").charAt(0).toUpperCase()} size={30} />
                <div className={styles.messageBody} dir={locale === "fa" ? "rtl" : "ltr"}>
                  <header><strong><bdi>{own ? ui("You") : member?.user_email ?? (message.sender_id === null ? ui("Deleted user") : ui("Former member"))}</bdi></strong>
                    <time dateTime={message.created_at} title={date}>{time}</time>
                    {message.edited_at && !message.deleted_at && <span>{ui("Edited")}</span>}
                  </header>
                  {message.reply_to && <button className={styles.replyPreview} onClick={() => void jumpTo(message.reply_to!)}>
                    {ui("Reply to")} {parent?.deleted_at ? ui("deleted message") : parent?.content || ui("earlier message")}
                  </button>}
                  <p dir="auto">{message.deleted_at ? ui("Message deleted") : message.content}</p>
                  {message.attachments.map((attachment) => <button key={attachment.id} className={styles.attachment}
                    onClick={() => void download(message, attachment)}>
                    <ChatIcon name="file" size={18} />
                    <span><bdi>{attachment.filename}</bdi><small>{formatNumber(Math.ceil(attachment.size / 1024))} {ui("KB")}</small></span>
                    <ChatIcon name="download" size={16} />
                  </button>)}
                  {!message.deleted_at && <div className={styles.messageActions}>
                    <button onClick={() => setReply(message)}>{ui("Reply")}</button>
                    {message.sender_id === user?.id && <>
                      <button onClick={() => { setActionError(""); setEditing(message); setEditText(message.content); }}>{ui("Edit")}</button>
                      <button onClick={() => { setActionError(""); setDeleting(message); }}>{ui("Delete")}</button>
                    </>}
                  </div>}
                </div>
              </article>
            </Fragment>;
          })}
        </>}
        <div ref={bottom} />
      </div>
      <form className={styles.composer} onSubmit={submit}>
        {reply && <div className={styles.replying}>{ui("Replying to")} {reply.content.slice(0, 100) || ui("attachment")}
          <button type="button" onClick={() => setReply(null)}>{ui("Cancel reply")}</button></div>}
        {actionError && !editing && !deleting && <p role="alert" className={styles.error}>{ui(actionError)}</p>}
        <label className={styles.srOnly} htmlFor={"message-" + conversation}>{ui("Write a message")}</label>
        <EmojiField onValueChange={setContent}>
          <textarea id={"message-" + conversation} dir={content ? "auto" : undefined} placeholder={ui("Write a message…")} maxLength={5000} rows={2}
            value={content} disabled={busy || loading || Boolean(error)} onChange={(event) => setContent(event.target.value)} />
        </EmojiField>
        {files.map((file, index) => <div className={styles.file} key={index}>{file.name}
          <button type="button" disabled={busy} aria-label={ui("Remove {0}", file.name)} onClick={() => setFiles((current) => current.filter((_, position) => position !== index))}>×</button></div>)}
        <div className={styles.composerActions}>
          <input ref={fileInput} aria-label={ui("Attach chat files")} type="file" multiple accept={acceptedFiles} hidden onChange={(event) => {
            const selected = [...files, ...Array.from(event.target.files ?? [])];
            event.target.value = "";
            const validation = validateChatFiles(selected);
            setActionError(validation);
            if (!validation) setFiles(selected);
          }} />
          <button className={styles.attach} type="button" disabled={busy} aria-label={ui("Attach files")} aria-describedby={"chat-files-" + conversation}
            title={ui("Attach files")} onClick={() => fileInput.current?.click()}>
            <ChatIcon name="clip" size={18} />
          </button>
          <small>
            <span id={"chat-files-" + conversation} className={styles.fileHelp}>
              <bdi dir="ltr">{ui("PDF, CSV, TXT, PNG, JPEG")}</bdi> · {locale === "fa" ? "حداکثر ۵ فایل" : "max 5 files"}
            </span>
            <bdi className={styles.mobileFormats} dir="ltr" aria-hidden="true">{compactFormats}</bdi>
            <bdi dir="ltr">{formatNumber(content.length)} / {formatNumber(5000)}</bdi>
          </small>
          <button className={styles.primary} disabled={busy || loading || Boolean(error) || (!content.trim() && !files.length)}
            aria-label={busy ? ui("Sending…") : ui("Send message")}>
            <span>{busy ? ui("Sending…") : ui("Send message")}</span><ChatIcon name="send" size={16} />
          </button>
        </div>
      </form>
      {editing && <ProjectDialog title={ui("Edit message")} onClose={() => setEditing(null)} busy={busy}>
        <form className={styles.dialogForm} onSubmit={saveEdit}>
          {actionError && <p role="alert">{ui(actionError)}</p>}
          <label htmlFor="edit-message">{ui("Message")}</label>
          <EmojiField onValueChange={setEditText}>
            <textarea id="edit-message" dir={editText ? "auto" : undefined} required={!editing.attachments.length}
              disabled={busy} maxLength={5000} rows={4} value={editText} onChange={event => setEditText(event.target.value)} />
          </EmojiField>
          <button disabled={busy} className={styles.primary}>{ui("Save message")}</button>
        </form>
      </ProjectDialog>}
      {deleting && <ProjectDialog title={ui("Delete message?")} onClose={() => setDeleting(null)} busy={busy}>
        <p>{ui("The message and its attachments will be removed.")}</p>
        {actionError && <p role="alert">{ui(actionError)}</p>}
        <button disabled={busy} onClick={() => void remove()}>{ui("Delete message")}</button>
      </ProjectDialog>}
    </section>
  );
}
