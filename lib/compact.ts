export const modelURL =
  "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf";
const expected =
  "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db";
const cacheName = "bizintel-weights-v1";
export type Compact = {
  ask: (
    question: string,
    signal: AbortSignal,
    partial: (t: string) => void,
    progress: (t: string) => void,
  ) => Promise<string>;
  close: () => void;
};
export async function modelSaved() {
  try {
    return !!(await (await caches.open(cacheName)).match(modelURL));
  } catch {
    return false;
  }
}
export async function loadCompact(
  signal: AbortSignal,
  set: (s: string) => void,
  file?: File,
) {
  const win = window as Window & {
    bizintelEngine?: (data: Blob, signal: AbortSignal) => Promise<Compact>;
  };
  if (!win.bizintelEngine)
    await new Promise<void>((resolve, reject) => {
      const tag = document.createElement("script");
      tag.type = "module";
      tag.src = "/model/engine.mjs";
      tag.onload = () => resolve();
      tag.onerror = () =>
        reject(
          Error(
            "The AI runtime could not load. Refresh the page or choose Ollama.",
          ),
        );
      document.head.appendChild(tag);
    });
  if (!win.bizintelEngine)
    throw Error("Browser model is unavailable. Try Ollama.");
  let cache: Cache | undefined;
  try {
    cache = await caches.open(cacheName);
  } catch {}
  const existing = await cache?.match(modelURL);
  let data: Blob;
  if (file) data = file;
  else if (existing) data = await existing.blob();
  else {
    set("Connecting to Hugging Face");
    try {
      const r = await fetch(modelURL, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!r.ok || !r.body) throw Error("Network error");
      let bytes = 0;
      const stream = r.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, ctrl) {
            bytes += chunk.byteLength;
            if (bytes > 500000000) throw Error("File exceeds expected size");
            set("Downloading model · " + Math.round(bytes / 1e6) + " / 491 MB");
            ctrl.enqueue(chunk);
          },
        }),
      );
      data = await new Response(stream).blob();
    } catch {
      throw Error(
        "Download did not finish. Use the direct file link below, select the downloaded GGUF file, or switch to Ollama.",
      );
    }
  }
  signal.throwIfAborted();
  set("Checking the model file");
  if (data.size < 490000000 || data.size > 492000000)
    throw Error("Select the complete 491 MB Qwen file linked below.");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await data.arrayBuffer(),
  );
  if (
    Array.from(new Uint8Array(digest), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("") !== expected
  ) {
    if (!file) await cache?.delete(modelURL);
    throw Error(
      "The file does not match the expected Qwen model. Download a fresh copy.",
    );
  }
  signal.throwIfAborted();
  if (!existing && cache)
    await cache.put(modelURL, new Response(data)).catch(() => {});
  set("Loading Qwen on this device");
  return win.bizintelEngine(data, signal);
}
