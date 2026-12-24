import type { NextConfig } from "next";
import { withEve } from "eve/next";

// The app uses Better Auth (same-origin /api/auth), local fonts and no
// third-party browser analytics. Groq, ElevenLabs and Resend are called from
// server routes, so the browser needs only same-origin plus Google avatars.
// Next.js streams inline bootstrap scripts and React sets inline styles, so
// 'unsafe-inline' stays for those two; no 'unsafe-eval' is needed in production.
const isDev = process.env.NODE_ENV === "development";
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://*.googleusercontent.com https://avatars.githubusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' https://api.groq.com https://api.elevenlabs.io https://api.resend.com https://accounts.google.com https://oauth2.googleapis.com",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  // unauthorized() in a page answers 401 with its own screen. The connections
  // page uses it, so a signed-out request is refused instead of redirected.
  experimental: {
    authInterrupts: true,
  },
  // Allow the hosted preview origin to load dev assets and HMR from this VM.
  allowedDevOrigins: [
    "pv-4443ab363305-agent37-2cf6d7ce-275d-4471-b578-c8b058ea1ecc.freebuff.site",
    "pv-c88f89623bf4-agent37-37774f4f-d1dc-4926-837c-9608e30a2f45.freebuff.site",
    // A preview session gets a new hostname each time, so allow the preview domains
    // themselves instead of one old host.
    "*.freebuff.site",
    "*.agent37.app",
  ],
  // Response hardening for every route, including API responses.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // The optional Postgres history route pulls in `pg`, whose Cloudflare socket
  // package ships conditional exports. Node's file tracing follows the default
  // condition and copies only `dist/empty.js`, so the Workers bundle cannot
  // resolve `dist/index.js`. Trace the real entries for that route.
  outputFileTracingIncludes: {
    "/api/chat-sessions": [
      "./node_modules/.pnpm/pg@*/node_modules/pg-cloudflare/dist/index.js",
      "./node_modules/.pnpm/pg@*/node_modules/pg-cloudflare/esm/index.mjs",
    ],
  },
};

export default withEve(nextConfig);
