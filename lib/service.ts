import { cloudBuild } from "./deployment.ts";

type Health = { application: string; status: string; version?: string };
let recent: { health: Health; until: number } | undefined;

function pause(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal?.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, 2000);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}

export async function serviceHealth(signal?: AbortSignal, progress?: (message: string) => void): Promise<Health> {
  signal?.throwIfAborted();
  if (cloudBuild && recent && recent.until > Date.now()) return recent.health;
  const attempts = cloudBuild ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    signal?.throwIfAborted();
    progress?.(cloudBuild ? "Starting the data service · this can take about a minute" : "Connecting to the local server");
    try {
      const timeout = AbortSignal.timeout(cloudBuild ? 24000 : 5000);
      const response = await fetch("/health", { cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      const health = await response.json();
      if (response.ok && health.application === "BIZINTEL AI" && health.status === "healthy") {
        recent = { health, until: Date.now() + 15000 };
        return health;
      }
    } catch { signal?.throwIfAborted(); }
    if (attempt + 1 < attempts) await pause(signal);
  }
  throw Error(cloudBuild ? "The data service is still waking up or unavailable. Wait a moment, then retry." : "Server offline. Run Start-BIZINTEL.cmd, then retry.");
}

// Only readiness GETs are retried. Uploads, account changes and saves run once.
export async function serviceFetch(path: string, options: RequestInit = {}, progress?: (message: string) => void, timeoutMs = 60000) {
  if (cloudBuild) await serviceHealth(options.signal ?? undefined, progress);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(path, { ...options, signal, cache: "no-store" });
  if (cloudBuild && [502, 503, 504].includes(response.status)) {
    recent = undefined;
    throw Error("The data service did not finish this request. Check saved reports before repeating a save; for imports, try a smaller file.");
  }
  return response;
}
