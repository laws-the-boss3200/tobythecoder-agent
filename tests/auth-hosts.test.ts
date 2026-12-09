import assert from "node:assert/strict";
import { test } from "node:test";

import {
  developmentAllowedHosts,
  isDevelopmentHostAllowed,
} from "../lib/auth-hosts.ts";

test("accepts localhost and loopback on the dev ports with no extras", () => {
  for (const host of ["localhost:3000", "localhost:3001", "127.0.0.1:3000", "127.0.0.1:3001"]) {
    assert.equal(isDevelopmentHostAllowed(host, ""), true, host);
  }
});

test("accepts an exact DEV_ALLOWED_HOSTS entry", () => {
  assert.equal(isDevelopmentHostAllowed("10.90.0.9:3001", "10.90.0.9:3001"), true);
  // Case and surrounding spaces in the env value do not matter.
  assert.equal(isDevelopmentHostAllowed("10.90.0.9:3001", " 10.90.0.9:3001 "), true);
  assert.equal(isDevelopmentHostAllowed("PROXY.internal:8080", "proxy.internal:8080"), true);
});

test("accepts every entry in a comma-separated DEV_ALLOWED_HOSTS value", () => {
  const extras = "10.90.0.9:3001, 10.90.0.9:3002, proxy.internal:443";
  assert.equal(isDevelopmentHostAllowed("10.90.0.9:3001", extras), true);
  assert.equal(isDevelopmentHostAllowed("10.90.0.9:3002", extras), true);
  assert.equal(isDevelopmentHostAllowed("proxy.internal:443", extras), true);
});

test("rejects private-range hosts that are not listed exactly", () => {
  for (const host of [
    "192.168.1.50:3001",
    "172.20.0.5:3001",
    "10.99.99.99:3001",
    "10.90.0.9:3002",
    "169.254.1.1:3001",
  ]) {
    assert.equal(isDevelopmentHostAllowed(host), false, host);
  }
});

test("rejects loopback on a port that is not listed", () => {
  for (const host of ["localhost:3002", "127.0.0.1:8080", "localhost", "127.0.0.1"]) {
    assert.equal(isDevelopmentHostAllowed(host), false, host);
  }
});

test("rejects empty, blank and malformed entries instead of allowing everything", () => {
  assert.equal(isDevelopmentHostAllowed(""), false);
  assert.equal(isDevelopmentHostAllowed("localhost:3001 "), true, "trailing space in host is trimmed");
  assert.equal(isDevelopmentHostAllowed("localhost:3001", " , ,"), true, "blank extras add nothing");

  const hosts = developmentAllowedHosts(" , ,");
  assert.deepEqual(hosts, ["localhost:3000", "localhost:3001", "127.0.0.1:3000", "127.0.0.1:3001"]);
  assert.equal(hosts.some((host) => host === "*" || host.includes("*")), false);
});
