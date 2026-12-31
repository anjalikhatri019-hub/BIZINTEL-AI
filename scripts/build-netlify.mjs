import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { backendOrigin, redirects } from "./netlify-routing.mjs";

// Fail before publishing a frontend with broken login/upload endpoints.
const origin = backendOrigin(process.env.BIZINTEL_API_ORIGIN, process.env.URL);
const build = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_BIZINTEL_MODE: "cloud", NEXT_TELEMETRY_DISABLED: "1" },
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
writeFileSync("out/_redirects", redirects(origin));
console.log("Netlify static export and backend proxy routes are ready.");
