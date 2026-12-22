"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deleteComment, postComment, readDiscussion, setArticleLike, type Discussion } from "@/lib/blog";
import { articleAuthUrl } from "@/lib/blog-return";
import { websitePath, type WebsiteLocale } from "@/lib/website";
import { websiteCopy } from "@/lib/website-copy";
import ArticleDate from "./article-date";
import { AuthEntry } from "./public-auth";
import { WebsiteIcon } from "./website-icons";
import styles from "./article-discussion.module.css";

type Props = { slug: string; locale: WebsiteLocale };
const maxLength = 2000;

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
  const t = (en: string, fa: string) => locale === "fa" ? fa : en;
  const copy = websiteCopy[locale];
  const numbers = new Intl.NumberFormat(locale);
  const returnPath = websitePath(`/blog/${encodeURIComponent(slug)}#comments`, locale);
  const [query, setQuery] = useState({ page: 1 });
  const [data, setData] = useState<Discussion | null>(null);
  const [reading, setReading] = useState(true);
  const [action, setAction] = useState<"like" | "post" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [content, setContent] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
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

  function load(page: number) {
    setError("");
    setConfirmId(null);
    setReading(true);
    setQuery({ page });
  }

  function changePage(page: number) {
    list.current?.scrollIntoView({ block: "start" });
    load(page);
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
      await postComment(slug, text, auth, authorId);
      setContent("");
      load(1);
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
          <p>{t("Sign in or create an account to like this article or leave a comment",
            "برای پسندیدن مقاله یا نوشتن دیدگاه، وارد حساب خود شوید یا ثبت‌نام کنید")}</p>
          <div className={styles.actions}>
            <AuthEntry locale={locale} className={styles.primary} href={articleAuthUrl("/login", returnPath)}>{copy.login}</AuthEntry>
            <AuthEntry locale={locale} href={articleAuthUrl("/register", returnPath)}>{t("Sign up", "ثبت‌نام")}</AuthEntry>
          </div>
        </div>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="article-comment">{t("Your comment", "دیدگاه شما")}</label>
          <small id="comment-visibility">{t("Your comment and profile name will be public", "دیدگاهتان همراه با نام نمایه برای همه نمایش داده می‌شود")}</small>
          <textarea id="article-comment" aria-describedby="comment-visibility" rows={4} maxLength={maxLength} dir="auto" required
            placeholder={t("Share your thoughts about this article", "نظر یا تجربه‌تان را درباره این مقاله بنویسید")}
            value={content} onChange={(event) => setContent(event.target.value)} readOnly={action === "post"} />
          <div className={styles.toolbar}>
            <span dir="ltr">{numbers.format(content.length)} / {numbers.format(maxLength)}</span>
            <button type="submit" className={styles.primary} disabled={busy || !content.trim()}>
              {action === "post" ? t("Posting…", "در حال ارسال…") : t("Post comment", "ارسال دیدگاه")}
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
            <li key={comment.id}>
              <div className={styles.byline}>
                <strong><bdi>{comment.author_name || (comment.is_own ? t("You", "شما") : t("Reader", "یکی از خوانندگان"))}</bdi></strong>
                <ArticleDate value={comment.created_at} language={locale} />
              </div>
              <p dir="auto">{comment.content}</p>
              {token && comment.is_own && (
                <div className={styles.actions}>
                  {confirmId === comment.id ? (
                    <>
                      <span>{t("Delete this comment?", "این دیدگاه حذف شود؟")}</span>
                      <button type="button" disabled={busy} onClick={() => setConfirmId(null)}>{t("Cancel", "انصراف")}</button>
                      <button type="button" className={styles.remove} disabled={busy} onClick={() => save("delete", async (auth) => {
                        await deleteComment(slug, comment.id, auth);
                        load(data.results.length === 1 ? Math.max(1, query.page - 1) : query.page);
                      })}>{t("Confirm deletion", "تأیید حذف")}</button>
                    </>
                  ) : (
                    <button type="button" className={styles.remove} disabled={busy} onClick={() => setConfirmId(comment.id)}>
                      {t("Delete comment", "حذف دیدگاه")}
                    </button>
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
