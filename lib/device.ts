import { localBuild, verify } from "./files";
import type { Sheet } from "./analytics";
import { cloudBuild } from "./deployment";

export type Link = {
  kind: "tally" | "marg";
  params: Record<string, string | number>;
};
export function parseKey(key: string) {
  const m = /^(\d{4,5})-([A-Za-z0-9_-]{24})$/.exec(key.trim());
  if (!m || +m[1] < 1024 || +m[1] > 65535)
    throw Error(
      "Enter the full code printed by the Windows launcher, including the port and dash.",
    );
  return { url: "http://127.0.0.1:" + m[1], secret: m[2] };
}
export async function device(
  key: string,
  action: "tally" | "marg" | "models" | "chat" | "ping",
  params: object = {},
  signal?: AbortSignal,
) {
  if (cloudBuild) throw Error("Live software connections are available in the Windows edition. Upload a register export here.");
  const address = localBuild ? { url: "", secret: "" } : parseKey(key);
  const ctrl = new AbortController();
  if (signal?.aborted) throw Error("Cancelled");
  const stop = () => ctrl.abort();
  signal?.addEventListener("abort", stop, { once: true });
  const timer = window.setTimeout(
    stop,
    action === "ping" ? 12000 : action === "chat" ? 170000 : 105000,
  );
  try {
    const response = await fetch(address.url + "/api/device/" + action, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
        "X-Bizintel": "1",
        ...(address.secret ? { "X-Device-Key": address.secret } : {}),
      },
      body: JSON.stringify(params),
      signal: ctrl.signal,
    });
    const obj: any = await response.json().catch(() => null);
    if (!response.ok || !obj)
      throw Error(
        obj?.error || "Check the BIZINTEL AI launcher and pairing code.",
      );
    return obj;
  } catch (e) {
    if (ctrl.signal.aborted)
      throw Error(
        signal?.aborted
          ? "Cancelled"
          : "This request took too long. Check the service or use a smaller dataset.",
      );
    if (e instanceof TypeError)
      throw Error(
        "Cannot reach the Windows app. Start it on this computer and allow local network access, or use the local dashboard directly.",
      );
    throw e;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
export async function readLink(
  key: string,
  link: Link,
  signal?: AbortSignal,
): Promise<Sheet[]> {
  const result = await device(key, link.kind, link.params, signal);
  const tables: Sheet[] =
    link.kind === "tally" ? [result.sheet] : result.sheets;
  if (!tables?.length) throw Error("No matching registers.");
  return tables.map(verify);
}
