import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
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
