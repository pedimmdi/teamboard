import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  reactProductionProfiling: process.env.NEXT_PUBLIC_TEAMBOARD_PROFILE_UI === "1",
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    const privateRoutes = [
      "/ai/:path*",
      "/dashboard/:path*",
      "/:flow(login|register|forgot-password|reset-password|resend-verification|verify-email|accept-invitation)",
    ].map((source) => ({
      source,
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }));
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, {
      source: "/fonts/open/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }],
    }, {
      source: "/:path(icons|email|brand)/:asset*",
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
    }, ...privateRoutes];
  },
};

export default nextConfig;
