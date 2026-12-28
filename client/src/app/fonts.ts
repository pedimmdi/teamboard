import localFont from "next/font/local";

export const inter = localFont({
  src: "../../public/fonts/open/inter-latin-wght-normal.woff2",
  weight: "100 900",
  preload: false,
  display: "swap",
  variable: "--font-inter",
  // An automatic Arial fallback would take precedence over IranSansX for Persian text.
  adjustFontFallback: false,
});
