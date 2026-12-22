import { apiFetch } from "@/lib/api";

type ArticleLikes = { like_count: number; liked: boolean };
type ArticleComment = {
  id: string;
  author_name: string;
  content: string;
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

export function postComment(slug: string, content: string, token: string, authorId: number) {
  return apiFetch<ArticleComment>(`${articlePath(slug)}/comments/`, {
    method: "POST", token, body: JSON.stringify({ content, expected_author: authorId }), timeoutMs: 10000,
  });
}

export function deleteComment(slug: string, id: string, token: string) {
  return apiFetch<void>(`${articlePath(slug)}/comments/${encodeURIComponent(id)}/`, {
    method: "DELETE", token, timeoutMs: 10000,
  });
}
