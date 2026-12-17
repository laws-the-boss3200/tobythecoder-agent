/**
 * Limits applied to every agent sandbox.
 *
 * Vercel Sandbox allocates 2048 MB of memory per vCPU, so SANDBOX_VCPUS = 2
 * gives 4 GB RAM. The timeout is one uninterrupted session; the agent's bash
 * calls also run under the tool's own command wait cap. Network egress is
 * denied by default and only the package registries and GitHub hosts needed to
 * clone a repo and install dependencies are allowed.
 */
import type { SandboxNetworkPolicy, SandboxNetworkRule } from "eve/sandbox";

export const SANDBOX_TIMEOUT_MS = 30 * 60 * 1000;
export const SANDBOX_VCPUS = 2;
/** Vercel Sandbox gives 2 GB per vCPU. */
export const SANDBOX_MEMORY_MB = SANDBOX_VCPUS * 2048;

/** Hosts the sandbox may reach. Everything else is denied by the firewall. */
export const SANDBOX_ALLOWED_DOMAINS: readonly string[] = [
  // Node package registries
  "registry.npmjs.org",
  "*.npmjs.org",
  "registry.yarnpkg.com",
  "*.yarnpkg.com",
  // GitHub clone, fetch, push and release downloads
  "github.com",
  "*.github.com",
  "api.github.com",
  "uploads.github.com",
  "codeload.github.com",
  "raw.githubusercontent.com",
  "objects.githubusercontent.com",
  "*.githubusercontent.com",
  // Python, Go, Rust and Ruby package sources
  "pypi.org",
  "files.pythonhosted.org",
  "*.pythonhosted.org",
  "proxy.golang.org",
  "sum.golang.org",
  "crates.io",
  "static.crates.io",
  "index.crates.io",
  "rubygems.org",
  "*.rubygems.org",
  // JS runtimes and common CDNs
  "nodejs.org",
  "*.nodejs.org",
  "bun.sh",
  "*.bun.sh",
  "deno.land",
  "*.deno.land",
  "esm.sh",
  "unpkg.com",
  "cdn.jsdelivr.net",
  // Fonts fetched by web builds
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

export type SandboxAllowMap = Readonly<Record<string, readonly SandboxNetworkRule[]>>;

/** The allow-list form used by both initial sandbox creation and GitHub leases. */
export function sandboxAllowMap(): SandboxAllowMap {
  return Object.fromEntries(SANDBOX_ALLOWED_DOMAINS.map((domain) => [domain, [] as const]));
}

/** A fresh network policy object with no shared mutable arrays. */
export function sandboxNetworkPolicy(): SandboxNetworkPolicy {
  return { allow: sandboxAllowMap() };
}
