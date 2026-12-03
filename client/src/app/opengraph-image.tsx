import { ImageResponse } from "next/og";

export const alt = "TeamBoard — Plan work. Ship together.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", padding: 82, color: "#effbf6", background: "#153631" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 30, marginBottom: 44 }}>
          teamb
          <div style={{ display: "flex", padding: 4, margin: "0 2px", borderRadius: 7, background: "#9ee5c8" }}>
            <svg width="20" height="20" viewBox="0 0 22 22">
              <path d="m5 11 4 4 8-8" fill="none" stroke="#153631" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          ard
        </div>
        <div style={{ fontSize: 98, fontWeight: 700, lineHeight: 1.05, letterSpacing: -6 }}>Plan work.</div>
        <div style={{ fontSize: 98, fontWeight: 700, lineHeight: 1.05, letterSpacing: -6, color: "#9ee5c8" }}>Ship together.</div>
        <div style={{ fontSize: 30, color: "#c9e0d7", marginTop: 36 }}>Projects, tasks and conversations in one workspace.</div>
        <div style={{ position: "absolute", bottom: 0, right: 0, width: 260, height: 14, background: "#ffce8c" }} />
      </div>
    ),
    size,
  );
}
