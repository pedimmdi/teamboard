// Restrict login redirects to the discussion of a single article, including Unicode slugs.
export function getArticleReturn(value: string | null) {
  const match = value?.match(/^(\/(?:fa\/)?blog\/)([^/]+)#comments$/);
  if (!match) return null;
  try {
    const slug = decodeURIComponent(match[2]);
    return /^[\p{L}\p{N}_-]{1,180}$/u.test(slug)
      ? `${match[1]}${encodeURIComponent(slug)}#comments`
      : null;
  } catch {
    return null;
  }
}

export function articleAuthUrl(route: "/login" | "/register", value: string | null) {
  const next = getArticleReturn(value);
  return next ? `${route}?${new URLSearchParams({ next })}` : route;
}
