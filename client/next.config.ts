import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  reactProductionProfiling: process.env.NEXT_PUBLIC_TEAMBOARD_PROFILE_UI === "1",
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    const privateRoutes = [
      "/dashboard/:path*",
      "/:flow(login|register|forgot-password|reset-password|resend-verification|verify-email|accept-invitation)",
    ].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, ...privateRoutes];
  },
};

export default nextConfig;
