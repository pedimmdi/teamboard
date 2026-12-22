import { apiFetch } from "@/lib/api";

type ArticleLikes = { like_count: number; liked: boolean };
export type CommentReference = {
  id: string;
  author_name: string;
  content: string;
};
type ArticleComment = CommentReference & {
  author_avatar: string | null;
  reply_to: CommentReference | null;
  created_at: string;
  is_own: boolean;
};

export type Discussion = ArticleLikes & {
  count: number;
  next: string | null;
  previous: string | null;
  results: ArticleComment[];
};

function articlePath(slug: string) {
  return `/api/v1/website/blog/${encodeURIComponent(slug)}`;
}

export function readDiscussion(slug: string, page: number, token: string | null, signal: AbortSignal) {
  return apiFetch<Discussion>(`${articlePath(slug)}/comments/?page=${page}`, {
    token: token ?? undefined, cache: "no-store", timeoutMs: 10000, signal,
  });
}

export function setArticleLike(slug: string, liked: boolean, token: string) {
  return apiFetch<ArticleLikes>(`${articlePath(slug)}/like/`, {
    method: liked ? "PUT" : "DELETE", token, timeoutMs: 10000,
  });
}

export function postComment(slug: string, content: string, token: string, authorId: number, replyTo?: string) {
  return apiFetch<ArticleComment>(`${articlePath(slug)}/comments/`, {
    method: "POST", token, timeoutMs: 10000,
    body: JSON.stringify({ content, expected_author: authorId, reply_to: replyTo }),
  });
}

export function deleteComment(slug: string, id: string, token: string) {
  return apiFetch<void>(`${articlePath(slug)}/comments/${encodeURIComponent(id)}/`, {
    method: "DELETE", token, timeoutMs: 10000,
  });
}
