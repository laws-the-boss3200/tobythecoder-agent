import { installCodeTooling } from "eve/extensions/code/sandbox";
import { defineSandbox } from "eve/sandbox";
import { VercelSandbox } from "eve/sandbox/vercel";

import {
  SANDBOX_TIMEOUT_MS,
  SANDBOX_VCPUS,
  sandboxNetworkPolicy,
} from "./lib/sandbox-limits.ts";

// Vercel Sandbox provides the mutable network policy that keeps GitHub
// credentials at the firewall instead of inside the sandbox. Each session has
// its own sandbox with a 30 minute lifetime, 2 vCPUs (4 GB RAM) and an
// allow-listed egress firewall.
export const environment = VercelSandbox.environment({
  prepare: (sandbox) => installCodeTooling(sandbox),
});

export default defineSandbox(() =>
  environment.open({
    networkPolicy: sandboxNetworkPolicy(),
    resources: { vcpus: SANDBOX_VCPUS },
    timeout: SANDBOX_TIMEOUT_MS,
  }),
);
