import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  // Allow the hosted preview origin to load dev assets and HMR from this VM.
  allowedDevOrigins: [
    "pv-4443ab363305-agent37-2cf6d7ce-275d-4471-b578-c8b058ea1ecc.freebuff.site",
  ],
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
