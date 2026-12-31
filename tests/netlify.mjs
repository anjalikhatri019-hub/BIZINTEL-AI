import assert from "node:assert/strict";
import { backendOrigin, redirects } from "../scripts/netlify-routing.mjs";

assert.equal(backendOrigin("https://example-api.onrender.com/"), "https://example-api.onrender.com");
for (const value of [undefined, "", "http://example-api.onrender.com", "https://user:secret@example-api.onrender.com", "https://example-api.onrender.com/api", "https://example-api.onrender.com?secret=x", "https://example.netlify.app", "https://example-api.onrender.com/#x", "https://example-api.onrender.com.evil.invalid"]) {
  assert.throws(() => backendOrigin(value));
}
assert.throws(() => backendOrigin("https://example-api.onrender.com", "https://example-api.onrender.com"));
const rules = redirects("https://example-api.onrender.com");
assert.ok(rules.includes("/api/* https://example-api.onrender.com/api/:splat 200!"));
assert.ok(rules.includes("/health https://example-api.onrender.com/health 200!"));
assert.ok(!rules.includes("/index.html"), "Page routes must not be rewritten to the homepage");

process.env.NEXT_PUBLIC_BIZINTEL_MODE = "cloud";
const originalFetch = globalThis.fetch, originalTimer = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => originalTimer(fn, ms === 2000 ? 0 : ms, ...args);
const healthy = () => Response.json({ application: "BIZINTEL AI", status: "healthy", version: "test" });
try {
  const { serviceFetch, serviceHealth } = await import("../lib/service.ts");
  const calls = [];
  globalThis.fetch = async (path) => {
    calls.push(path);
    if (path === "/health") return calls.length === 1 ? new Response("Sleeping", { status: 504 }) : healthy();
    return Response.json({ ok: true });
  };
  await serviceFetch("/api/vault", { method: "POST", body: "{}" });
  assert.deepEqual(calls, ["/health", "/health", "/api/vault"]);
  calls.length = 0;
  globalThis.fetch = async path => { calls.push(path); return new Response("Gateway timeout", { status: 504 }); };
  await assert.rejects(serviceFetch("/api/vault", { method: "POST" }), /Check saved reports/);
  assert.deepEqual(calls, ["/api/vault"], "A timed-out write must never be repeated automatically");
  calls.length = 0;
  await assert.rejects(serviceHealth(), /still waking up/);
  assert.deepEqual(calls, ["/health", "/health", "/health"], "Readiness retries are bounded");
  calls.length = 0;
  const ctrl = new AbortController(); ctrl.abort();
  await assert.rejects(serviceFetch("/upload/inspect", { method: "POST", signal: ctrl.signal }));
  assert.equal(calls.length, 0, "Cancelled imports must not wake or upload");
} finally { globalThis.fetch = originalFetch; globalThis.setTimeout = originalTimer; }
console.log("Netlify routing, wake-up, cancellation and single-submit checks passed.");
