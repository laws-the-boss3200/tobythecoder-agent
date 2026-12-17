import { ImageResponse } from "next/og";

export const alt = "Toby the Coder — builds and fixes software from plain English. Nothing is called done until tests pass.";
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

/** The 1200×630 share image used by Open Graph and X/Twitter cards. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          background:
            "radial-gradient(circle at 18% 12%, rgba(106,63,160,0.55), transparent 52%), radial-gradient(circle at 86% 88%, rgba(207,181,59,0.22), transparent 46%), #07040c",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          justifyContent: "space-between",
          padding: "72px 80px",
          width: "100%",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ background: "#cfb53b", borderRadius: 999, height: 14, width: 14 }} />
          <div
            style={{
              fontSize: 24,
              fontWeight: 600,
              letterSpacing: "0.28em",
              textTransform: "uppercase",
            }}
          >
            AI coding agent
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 88, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1 }}>
            Toby the Coder
          </div>
          <div style={{ fontSize: 40, fontWeight: 500, marginTop: 28, opacity: 0.96 }}>
            Builds and fixes software from plain English.
          </div>
          <div style={{ display: "flex", gap: 16, marginTop: 34, fontSize: 24 }}>
            {["Understand", "Plan", "Build", "Run", "Test", "Fix", "Deliver"].map((step) => (
              <div
                key={step}
                style={{
                  border: "1px solid rgba(255,255,255,0.22)",
                  borderRadius: 999,
                  padding: "10px 20px",
                }}
              >
                {step}
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 26, justifyContent: "space-between", opacity: 0.92 }}>
          <div>New apps or existing GitHub repos · Repo mode never pushes to main</div>
          <div style={{ color: "#cfb53b", fontWeight: 600 }}>tobythecoder.space</div>
        </div>
      </div>
    ),
    size,
  );
}
