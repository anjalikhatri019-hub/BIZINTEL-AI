import type { Sheet, Row } from "./analytics";
export type ScanOptions = {
  lang?: "eng" | "eng+hin" | "hin";
  force?: boolean;
  signal?: AbortSignal;
  progress?: (s: string) => void;
  selection?: { name: string; header: number }[];
  warnings?: (messages: string[]) => void;
};
type Item = { str: string; transform: number[] };
type Engine = {
  recognize: (
    img: HTMLCanvasElement,
  ) => Promise<{ data: { text: string; confidence: number } }>;
  terminate: () => Promise<unknown>;
};
const assets = new Map<string, Promise<void>>();
async function script(path: string, module = false) {
  if (!assets.has(path))
    assets.set(
      path,
      new Promise((ok, fail) => {
        const tag = document.createElement("script");
        if (module) tag.type = "module";
        tag.src = path;
        tag.onload = () => ok();
        tag.onerror = () => {
          assets.delete(path);
          fail(
            Error("Could not load the document reader. Refresh and try again."),
          );
        };
        document.head.appendChild(tag);
      }),
    );
  return assets.get(path);
}
function check(signal?: AbortSignal) {
  if (signal?.aborted) throw Error("Import cancelled.");
}
function canvas(w: number, h: number) {
  if (!w || !h || !isFinite(w * h))
    throw Error("Image has no valid dimensions.");
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d", { alpha: false })!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}
function nativeLines(parts: Item[]) {
  const lines = new Map<number, Item[]>();
  for (const part of parts) {
    if (!part.str?.trim()) continue;
    const key = Math.round(part.transform[5] / 3);
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key)!.push(part);
  }
  return [...lines]
    .sort((a, b) => b[0] - a[0])
    .map(([, line]) =>
      line
        .sort((a, b) => a.transform[4] - b.transform[4])
        .map((i) => i.str.trim())
        .join(" "),
    );
}
export async function readDocument(
  f: File,
  isPDF: boolean,
  options: ScanOptions,
): Promise<Sheet> {
  const host = window as Window & { Tesseract?: any; pdfjsLib?: any };
  const { signal, progress, lang = "eng" } = options;
  let engine: Engine | undefined,
    caption = "",
    scanned = 0,
    empty = 0,
    characters = 0,
    doc: any;
  const rows: Row[] = [],
    scores: number[] = [];
  function add(page: number, lines: string[], kind: string) {
    if (!lines.length) empty++;
    for (const text of lines) {
      characters += text.length;
      if (characters > 5000000 || rows.length >= 100000)
        throw Error("This document is too large. Split it into smaller files.");
      rows.push([page, text, kind]);
    }
  }
  async function scan(img: HTMLCanvasElement, i: number) {
    check(signal);
    if (++scanned > 30)
      throw Error("Split this PDF into batches of up to 30 scanned pages.");
    if (!engine) {
      progress?.(caption + " · Loading OCR");
      await script("/ocr/tesseract.min.js");
      check(signal);
      engine = (await host.Tesseract.createWorker(lang, 1, {
        workerPath: "/ocr/worker.min.js",
        workerBlobURL: false,
        corePath: "/ocr",
        langPath: "/ocr",
        gzip: true,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === "recognizing text")
            progress?.(
              caption + " · OCR " + Math.round(m.progress * 100) + "%",
            );
        },
        errorHandler: () => {},
      })) as Engine;
    }
    check(signal);
    const result = await engine.recognize(img);
    scores.push(Math.round(result.data.confidence));
    add(
      i,
      result.data.text
        .split(/\r?\n/)
        .map((l: string) => l.trim())
        .filter(Boolean),
      "OCR",
    );
  }
  let abort!: () => void,
    timeout = 0;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(Error("Import cancelled."));
    signal?.addEventListener("abort", abort, { once: true });
  });
  async function detect(c: HTMLCanvasElement, i: number) {
    try {
      await Promise.race([
        scan(c, i),
        cancelled,
        new Promise<never>((_, reject) => {
          timeout = window.setTimeout(
            () => reject(Error("OCR timed out. Try a smaller scan.")),
            150000,
          );
        }),
      ]);
    } finally {
      window.clearTimeout(timeout);
      c.width = 1;
      c.height = 1;
    }
  }
  try {
    check(signal);
    if (!isPDF) {
      caption = f.name;
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(f, { imageOrientation: "from-image" });
      } catch {
        throw Error("Please select a readable PNG, JPEG or WebP image.");
      }
      const { width: w, height: h } = bitmap;
      const scale = Math.min(
        2.5,
        3000 / Math.max(w, h),
        Math.sqrt(7100000 / (w * h)),
      );
      const { c, ctx } = canvas(w * scale, h * scale);
      ctx.drawImage(bitmap, 0, 0, c.width, c.height);
      bitmap.close();
      await detect(c, 1);
    } else {
      await script("/common/pdf.min.mjs", true);
      const pdf = host.pdfjsLib;
      if (!pdf)
        throw Error("Use a recent version of Chrome or Edge to read PDFs.");
      pdf.GlobalWorkerOptions.workerSrc = "/common/pdf.worker.min.mjs";
      doc = await pdf.getDocument({
        data: new Uint8Array(await f.arrayBuffer()),
        isEvalSupported: false,
        useSystemFonts: true,
      }).promise;
      if (doc.numPages > 150)
        throw Error("Split this PDF into files of up to 150 pages.");
      for (let i = 1; i <= doc.numPages; i++) {
        check(signal);
        caption = "Page " + i + " of " + doc.numPages;
        progress?.(caption);
        const page = await doc.getPage(i);
        try {
          const lines = options.force
            ? []
            : nativeLines((await page.getTextContent()).items);
          if (lines.length) add(i, lines, "PDF text");
          else {
            const base = page.getViewport({ scale: 1 });
            const scale = Math.min(
              3,
              3200 / Math.max(base.width, base.height),
              Math.sqrt(7100000 / (base.width * base.height)),
            );
            const viewport = page.getViewport({ scale });
            const { c, ctx } = canvas(viewport.width, viewport.height);
            await page.render({ canvasContext: ctx, canvas: c, viewport })
              .promise;
            await detect(c, i);
          }
        } finally {
          page.cleanup();
        }
      }
    }
    check(signal);
    if (!rows.length)
      throw Error(
        "No text found. Check the language, rotate the page upright or use a sharper scan.",
      );
    const note = scanned
      ? "OCR read " +
        scanned +
        " page" +
        (scanned === 1 ? "" : "s") +
        " · Average recognition confidence " +
        Math.round(scores.reduce((n, x) => n + x, 0) / scores.length) +
        "%. Check invoice numbers, dates and amounts against the original."
      : "Read selectable PDF text by line. Use “Scan every page” for documents with partial text.";
    return {
      name: f.name,
      headers: ["Page", "Text", "Method"],
      rows,
      note: note + (empty ? " Pages with no text skipped: " + empty + "." : ""),
    };
  } finally {
    signal?.removeEventListener("abort", abort);
    await engine?.terminate();
    await doc?.destroy();
  }
}
export function invoiceFields(s: Sheet) {
  const lines = s.rows.map((r) => String(r[1]));
  const grab = (exp: RegExp) =>
    lines.map((t) => exp.exec(t)?.[1]?.trim()).find(Boolean) || "";
  const id = grab(
    /(?:invoice|bill|receipt)(?:\s+(?:number|id|no\.?))?\s*[:#-]?\s*([a-z0-9\-\/]*\d[a-z0-9\-\/]*)/i,
  );
  const date = grab(/\bdate\s*[:#-]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})/i);
  const amount = grab(
    /^(?:grand total|invoice total|total payable|net amount|amount due|total amount|total|कुल राशि|कुल)\s*[:=-]?\s*(?:INR|Rs\.?|₹|\$|£|€)?\s*([\d,]+(?:\.\d{1,2})?)\s*$/i,
  );
  return { id, date, amount };
}
