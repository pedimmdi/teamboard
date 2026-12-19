import { NextResponse, userAgent, type NextRequest } from "next/server";
import { LOCALE_COOKIE, LOCALE_HEADER, parseLocale, publicLocale } from "@/lib/locale";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-nonce");
  headers.delete("content-security-policy");
  headers.delete(LOCALE_HEADER);
  const locale = publicLocale(request.nextUrl.pathname);
  // Keep the unprefixed English alternates in the sitemap reachable for indexing.
  if (locale === "en" && parseLocale(request.cookies.get(LOCALE_COOKIE)?.value) === "fa" && !userAgent(request).isBot) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/fa" + (destination.pathname === "/" ? "" : destination.pathname);
    const redirect = NextResponse.redirect(destination);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  if (locale) headers.set(LOCALE_HEADER, locale);
  if (process.env.TEAMBOARD_STRICT_CSP === "1") {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const api = new URL(process.env.NEXT_PUBLIC_API_URL!);
    const socket = `${api.protocol === "https:" ? "wss:" : "ws:"}//${api.host}`;
    const policy = [
      "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
      `style-src 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'",
      `img-src 'self' data: blob: ${api.origin}`, "font-src 'self'",
      `connect-src 'self' ${api.origin} ${socket}`, "frame-ancestors 'none'",
      "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    ].join("; ");
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", policy);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Content-Security-Policy", policy);
    return response;
  }
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/|fonts/|icons/|.*\\.[^/]+$|opengraph-image).*)"],
};
