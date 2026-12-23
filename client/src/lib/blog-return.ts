// Restrict login redirects to the discussion of a single article, including Unicode slugs.
export function getArticleReturn(value: string | null) {
  const match = value?.match(/^\/(fa\/)?blog\/([^/]+)#comments$/);
  if (!match) return null;
  try {
    const slug = decodeURIComponent(match[2]);
    if (!/^[\p{L}\p{N}_-]{1,180}$/u.test(slug)) return null;
    // Choose the route in code. Only an encoded slug comes from the caller.
    return match[1] ? `/fa/blog/${encodeURIComponent(slug)}#comments` : `/blog/${encodeURIComponent(slug)}#comments`;
  } catch {
    return null;
  }
}

export function articleAuthUrl(route: "/login" | "/register", value: string | null) {
  const next = getArticleReturn(value);
  return next ? `${route}?${new URLSearchParams({ next })}` : route;
}
