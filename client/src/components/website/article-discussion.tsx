"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deleteComment, postComment, readDiscussion, setArticleLike, type CommentReference, type Discussion } from "@/lib/blog";
import { articleAuthUrl } from "@/lib/blog-return";
import { useLocale } from "@/lib/preferences";
import { websitePath, type WebsiteLocale } from "@/lib/website";
import { websiteCopy } from "@/lib/website-copy";
import Avatar from "@/components/ui/Avatar";
import EmojiField from "@/components/ui/EmojiField";
import { AuthEntry } from "./public-auth";
import { WebsiteIcon } from "./website-icons";
import styles from "./article-discussion.module.css";

type Props = { slug: string; locale: WebsiteLocale };
const maxLength = 2000;

function focusComment(id: string) {
  const target = document.getElementById(`blog-comment-${id}`);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "center" });
}

function ReplyPreview({ comment, onCancel, disabled }: {
  comment: CommentReference;
  onCancel?: () => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const quote = (
    <blockquote id={onCancel ? "reply-preview" : undefined}>
      <strong>{t("In reply to", "در پاسخ به")} <bdi>{comment.author_name || t("Reader", "یکی از خوانندگان")}</bdi></strong>
      <span dir="auto">{comment.content}</span>
    </blockquote>
  );
  if (!onCancel) {
    return (
      <a className={styles.preview} href={`#blog-comment-${comment.id}`}
        title={t("Go to original comment", "رفتن به دیدگاه اصلی")}
        onClick={(event) => {
          event.preventDefault();
          focusComment(comment.id);
        }}>
        {quote}
      </a>
    );
  }
  return (
    <div className={styles.preview}>
      {quote}
      <button type="button" onClick={onCancel} disabled={disabled}>{t("Cancel reply", "لغو پاسخ")}</button>
    </div>
  );
}

export default function ArticleDiscussion({ slug, locale }: Props) {
  const { isLoading, user, accessToken, sessionUnavailable, retrySession } = useAuth();
  return (
    <section className={styles.discussion} id="comments" aria-label={locale === "fa" ? "دیدگاه‌ها" : "Comments"}>
      {isLoading ? <p role="status">{websiteCopy[locale].checking}</p> : (
        <DiscussionPanel key={`${slug}:${user?.id ?? "guest"}`} slug={slug} locale={locale}
          authorId={user?.id} token={user ? accessToken : null} retrySession={sessionUnavailable ? retrySession : null} />
      )}
    </section>
  );
}

function DiscussionPanel({ slug, locale, token, authorId, retrySession }: Props & {
  authorId?: number;
  token: string | null;
  retrySession: (() => void) | null;
}) {
  const { t, formatDate } = useLocale();
  const copy = websiteCopy[locale];
  const numbers = new Intl.NumberFormat(locale);
  const returnPath = websitePath(`/blog/${encodeURIComponent(slug)}#comments`, locale);
  const [query, setQuery] = useState<{ page: number; focusId?: string }>({ page: 1 });
  const [data, setData] = useState<Discussion | null>(null);
  const [reading, setReading] = useState(true);
  const [action, setAction] = useState<"like" | "post" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<(CommentReference & { page: number }) | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const busy = reading || action !== null;

  // Session refresh replaces the token while a write may be in flight.
  // Reread only for a new page, article or account.
  const currentToken = useEffectEvent(() => token);
  useEffect(() => {
    const request = new AbortController();
    readDiscussion(slug, query.page, currentToken(), request.signal).then((result) => {
      if (!request.signal.aborted) setData(result);
    }).catch(() => {
      if (!request.signal.aborted) setData(null);
    }).finally(() => {
      if (!request.signal.aborted) setReading(false);
    });
    return () => request.abort();
  }, [slug, query]);

  useEffect(() => {
    if (!reading && query.focusId) focusComment(query.focusId);
  }, [reading, query]);

  function load(page: number, focusId?: string) {
    setError("");
    setConfirmId(null);
    setReading(true);
    setQuery({ page, focusId });
  }

  function changePage(page: number) {
    list.current?.scrollIntoView({ block: "start" });
    load(page);
  }

  function chooseReply(target: CommentReference | null) {
    setReplyTo(target ? { ...target, page: query.page } : null);
    setConfirmId(null);
    setError("");
    editor.current?.focus({ preventScroll: true });
    editor.current?.scrollIntoView({ block: "center" });
  }

  async function save(kind: NonNullable<typeof action>, update: (auth: string) => Promise<void>) {
    if (!token || busy) return;
    setAction(kind);
    setError("");
    try {
      await update(token);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setError(t("Your account changed. Copy your draft and reload the page", "حساب شما تغییر کرده است، متن دیدگاه را کپی کنید و صفحه را دوباره باز کنید"));
        return;
      }
      if (kind === "post" && reason instanceof ApiError && reason.errors?.reply_to) {
        setError(t("This comment is no longer available. Cancel your reply to post a separate comment",
          "دیدگاه اصلی دیگر در دسترس نیست، برای ارسال دیدگاه جداگانه «لغو پاسخ» را بزنید"));
        return;
      }
      const failures = {
        like: t("Couldn’t update your like, please try again", "پسند شما ثبت نشد، دوباره تلاش کنید"),
        post: t("Couldn’t post your comment, please try again", "دیدگاه شما ارسال نشد، دوباره تلاش کنید"),
        delete: t("Couldn’t delete your comment, please try again", "دیدگاه شما حذف نشد، دوباره تلاش کنید"),
      };
      setError(reason instanceof ApiError && reason.status === 429
        ? t("Please wait a moment before trying again", "کمی صبر کنید و دوباره تلاش کنید")
        : failures[kind]);
    } finally {
      setAction(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = content.trim();
    if (!text || !authorId) return;
    void save("post", async (auth) => {
      const saved = await postComment(slug, text, auth, authorId, replyTo?.id);
      setContent("");
      setReplyTo(null);
      load(replyTo?.page ?? 1, replyTo ? saved.id : undefined);
    });
  }

  const likeLabel = t("Like this article", "پسندیدن مقاله");
  return (
    <>
      <div className={styles.heading}>
        <h2>
          {t("Comments", "دیدگاه‌ها")}
          {data && <span className={styles.count} aria-live="polite">{numbers.format(data.count)}</span>}
        </h2>
        {data && (token ? (
          <button type="button" className={styles.like} aria-pressed={data.liked}
            aria-label={likeLabel} aria-describedby="article-likes" disabled={busy}
            onClick={() => save("like", async (auth) => {
              const likes = await setArticleLike(slug, !data.liked, auth);
              setData({ ...data, ...likes });
            })}>
            <WebsiteIcon name="heart" fill={data.liked ? "currentColor" : "none"} />
            {data.liked ? t("Liked", "پسندیدید") : t("Like", "پسندیدن")}
            <span id="article-likes">{numbers.format(data.like_count)}</span>
          </button>
        ) : (
          <span className={styles.likes}>
            <WebsiteIcon name="heart" />
            {numbers.format(data.like_count)} {t(data.like_count === 1 ? "like" : "likes", "پسند")}
          </span>
        ))}
      </div>
      {retrySession ? (
        <div className={styles.prompt}>
          <p>{t("Couldn’t verify your sign-in", "وضعیت ورود شما مشخص نیست")}</p>
          <button type="button" onClick={retrySession}>{copy.retry}</button>
        </div>
      ) : !token ? (
        <div className={styles.prompt}>
          <p>{t("Sign in or create an account to like, comment or reply",
            "برای پسندیدن مقاله، نوشتن دیدگاه یا پاسخ به دیگران، وارد شوید یا ثبت‌نام کنید")}</p>
          <div className={styles.actions}>
            <AuthEntry locale={locale} className={styles.primary} href={articleAuthUrl("/login", returnPath)}>{copy.login}</AuthEntry>
            <AuthEntry locale={locale} href={articleAuthUrl("/register", returnPath)}>{t("Sign up", "ثبت‌نام")}</AuthEntry>
          </div>
        </div>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="article-comment">{replyTo ? t("Your reply", "پاسخ شما") : t("Your comment", "دیدگاه شما")}</label>
          <small id="comment-visibility">{t("Your comment, profile name and photo will be public",
            "دیدگاه شما همراه با نام و عکس نمایه‌تان منتشر می‌شود")}</small>
          {replyTo && <ReplyPreview comment={replyTo} disabled={action === "post"} onCancel={() => chooseReply(null)} />}
          <EmojiField onValueChange={setContent}>
          <textarea ref={editor} id="article-comment" rows={4} maxLength={maxLength} required
            dir={content ? "auto" : locale === "fa" ? "rtl" : "ltr"}
            aria-describedby={replyTo ? "reply-preview comment-visibility" : "comment-visibility"}
            placeholder={replyTo ? t("Write a reply", "پاسختان را بنویسید") : t("Share your thoughts about this article", "نظر یا تجربه‌تان را درباره این مقاله بنویسید")}
            value={content} onChange={(event) => setContent(event.target.value)} readOnly={action === "post"} />
          </EmojiField>
          <div className={styles.toolbar}>
            <span dir="ltr">{numbers.format(content.length)} / {numbers.format(maxLength)}</span>
            <button type="submit" className={styles.primary} disabled={busy || !content.trim()}>
              {action === "post" ? t("Posting…", "در حال ارسال…") : replyTo ? t("Post reply", "ارسال پاسخ") : t("Post comment", "ارسال دیدگاه")}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {reading && <p role="status">{t("Loading comments…", "در حال دریافت دیدگاه‌ها…")}</p>}
      {!data && !reading && (
        <div className={styles.prompt} role="alert">
          <p>{t("Couldn’t load comments", "دریافت دیدگاه‌ها ممکن نشد")}</p>
          <button type="button" onClick={() => load(1)}>{copy.retry}</button>
        </div>
      )}
      {data && data.count === 0 && <p>{t("No comments yet", "هنوز دیدگاهی ثبت نشده است")}</p>}
      {data && data.count > 0 && (
        <ol ref={list} className={styles.list} aria-busy={reading}>
          {data.results.map((comment) => (
            <li key={comment.id} id={`blog-comment-${comment.id}`} tabIndex={-1}
              className={styles.comment} data-reply={comment.reply_to ? "" : undefined}>
              <Avatar className={styles.avatar} size={42} src={comment.author_avatar}
                fallback={Array.from(comment.author_name)[0]?.toUpperCase() || t("R", "خ")} />
              <div className={styles.byline}>
                <strong><bdi>{comment.author_name || (comment.is_own ? t("You", "شما") : t("Reader", "یکی از خوانندگان"))}</bdi></strong>
                {comment.is_own && comment.author_name && <span className={styles.owner}>{t("You", "شما")}</span>}
                <time dateTime={comment.created_at}>{formatDate(comment.created_at, { dateStyle: "medium", timeStyle: "short" })}</time>
              </div>
              {comment.reply_to && <ReplyPreview comment={comment.reply_to} />}
              <p dir="auto">{comment.content}</p>
              {token && (
                <div className={styles.actions}>
                  {comment.is_own && confirmId === comment.id ? (
                    <>
                      <span>{t("Delete this comment?", "این دیدگاه حذف شود؟")}</span>
                      <button type="button" disabled={busy} onClick={() => setConfirmId(null)}>{t("Cancel", "انصراف")}</button>
                      <button type="button" className={styles.remove} disabled={busy} onClick={() => save("delete", async (auth) => {
                        await deleteComment(slug, comment.id, auth);
                        if (replyTo?.id === comment.id) setReplyTo(null);
                        load(data.results.length === 1 ? Math.max(1, query.page - 1) : query.page);
                      })}>{t("Confirm deletion", "تأیید حذف")}</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={styles.reply} aria-controls="article-comment"
                        disabled={busy} onClick={() => chooseReply(comment)}>
                        <WebsiteIcon name="chat" width="16" height="16" />
                        {t("Reply", "پاسخ")}
                      </button>
                      {comment.is_own && (
                        <button type="button" className={styles.remove} disabled={busy} onClick={() => setConfirmId(comment.id)}>
                          {t("Delete comment", "حذف دیدگاه")}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {data && (data.previous || data.next) && (
        <nav className={styles.toolbar} aria-label={t("Comment pages", "صفحه‌های دیدگاه‌ها")}>
          <button type="button" disabled={busy || !data.previous} onClick={() => changePage(query.page - 1)}>{copy.previous}</button>
          <span>{numbers.format(query.page)}</span>
          <button type="button" disabled={busy || !data.next} onClick={() => changePage(query.page + 1)}>{copy.next}</button>
        </nav>
      )}
    </>
  );
}
