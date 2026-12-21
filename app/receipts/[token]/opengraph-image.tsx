import { ImageResponse } from "next/og";
import { getReceiptByToken, isDatabaseEnabled } from "@/lib/db";

export const alt = "Proof receipt from Toby the Coder with its Verified badge and test counts";
export const size = { height: 630, width: 1200 };
export const contentType = "image/png";

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/** The 1200×630 share image for one receipt. Badge and counts come from the stored run only. */
export default async function ReceiptOpenGraphImage({
  params,
}: {
  readonly params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let receipt = null;
  if (isDatabaseEnabled()) {
    try {
      receipt = await getReceiptByToken(token);
    } catch {
      receipt = null;
    }
  }

  if (!receipt) {
    return new ImageResponse(
      (
        <div
          style={{
            background: "#07040c",
            color: "#ffffff",
            display: "flex",
            flexDirection: "column",
            height: "100%",
            justifyContent: "center",
            padding: "72px 80px",
            width: "100%",
          }}
        >
          <div style={{ fontSize: 24, letterSpacing: "0.28em", textTransform: "uppercase" }}>
            Proof receipt
          </div>
          <div style={{ fontSize: 72, fontWeight: 700, marginTop: 24 }}>Toby the Coder</div>
          <div style={{ fontSize: 32, marginTop: 20, opacity: 0.92 }}>
            No receipt on record for this link.
          </div>
        </div>
      ),
      size,
    );
  }

  const verified = receipt.verified && receipt.failed === 0 && receipt.passed > 0;
  const badge = verified ? "Verified" : "Needs Attention";
  const badgeColor = verified ? "#6ee7b7" : "#fcd34d";
  const stats = [
    { label: "Tests passed", value: String(receipt.passed) },
    { label: "Tests failed", value: String(receipt.failed) },
    { label: "Fix loops", value: String(receipt.retryCount + 1) },
  ];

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
          padding: "64px 80px",
          width: "100%",
        }}
      >
        <div style={{ alignItems: "center", display: "flex", gap: 20 }}>
          <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: "0.28em", textTransform: "uppercase" }}>
            Proof receipt
          </div>
          <div
            style={{
              border: `2px solid ${badgeColor}`,
              borderRadius: 999,
              color: badgeColor,
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: "0.18em",
              padding: "8px 22px",
              textTransform: "uppercase",
            }}
          >
            {badge}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 26, opacity: 0.85, textTransform: "uppercase", letterSpacing: "0.2em" }}>
            Task
          </div>
          <div style={{ fontSize: 52, fontWeight: 700, lineHeight: 1.15, marginTop: 12 }}>
            {clip(receipt.prompt, 110)}
          </div>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {stats.map((stat) => (
            <div
              key={stat.label}
              style={{
                border: "1px solid rgba(255,255,255,0.22)",
                borderRadius: 20,
                display: "flex",
                flexDirection: "column",
                padding: "18px 28px",
              }}
            >
              <div style={{ fontSize: 20, letterSpacing: "0.18em", opacity: 0.85, textTransform: "uppercase" }}>
                {stat.label}
              </div>
              <div style={{ fontSize: 52, fontWeight: 700 }}>{stat.value}</div>
            </div>
          ))}
          <div style={{ alignItems: "flex-end", display: "flex", flexGrow: 1, justifyContent: "flex-end" }}>
            <div style={{ color: "#cfb53b", fontSize: 26, fontWeight: 600 }}>tobythecoder.space</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
