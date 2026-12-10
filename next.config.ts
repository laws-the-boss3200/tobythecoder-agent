import type { NextConfig } from "next";
import { withEve } from "eve/next";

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
  // Baseline response hardening. No framing rule and no content security policy:
  // the app is shown inside the hosted preview iframe, and a policy strict enough
  // to matter here needs its own round of testing against the chat UI first.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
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
