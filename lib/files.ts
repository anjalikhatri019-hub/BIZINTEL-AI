import { readDocument, type ScanOptions } from "./scan";
import { type Sheet, type Row, type Cell, toCSV } from "./analytics";
import { uploadMB, maxRows, maxCells } from "./deployment";
export const localBuild = true;
export const extensions = [
  "csv",
  "tsv",
  "xlsx",
  "xls",
  "json",
  "xml",
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "sqlite",
  "sqlite3",
  "db",
];
export const accept = extensions.map((v) => "." + v).join(",");
export function validate(f: File) {
  const ext = f.name.split(".").pop()?.toLowerCase() || "";
  if (!f.name.includes(".") || !extensions.includes(ext))
    throw Error("Unsupported file. Try CSV, Excel, PDF, JSON, XML or SQLite.");
  if (!f.size) throw Error("The file is empty.");
  if (f.size > uploadMB * 1024 * 1024) throw Error(`Choose a file under ${uploadMB} MB.`);
  return ext;
}

export function verify(data: Sheet) {
  if (
    !data ||
    !Array.isArray(data.headers) ||
    !data.headers.length ||
    !data.headers.every((h) => typeof h === "string" && h.length > 0) ||
    !Array.isArray(data.rows) ||
    !data.rows.length
  )
    throw Error("No readable records found.");
  if (
    data.headers.length > 200 ||
    data.rows.length > maxRows ||
    data.rows.length * data.headers.length > maxCells
  )
    throw Error(
      `Split the data into smaller files. The limit is ${maxRows.toLocaleString()} records, 200 columns and ${maxCells.toLocaleString()} cells.`,
    );
  if (
    !data.rows.every(
      (r) =>
        Array.isArray(r) &&
        r.length === data.headers.length &&
        r.every(
          (v: Cell) =>
            v == null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)),
        ),
    )
  )
    throw Error("Check your table structure.");
  const formats = Array.isArray(data.formats) ? data.headers.map((_, i) => {
    const f = data.formats?.[i];
    return f && ["auto", "text", "number", "currency", "date"].includes(f.type)
      ? { type: f.type, currency: ["INR", "USD", "EUR", "GBP"].includes(f.currency || "") ? f.currency : "INR" }
      : { type: "auto" as const };
  }) : undefined;
  const details = data.details && typeof data.details === "object" ? {
    description: typeof data.details.description === "string" ? data.details.description.slice(0, 2000) : "",
    source: typeof data.details.source === "string" ? data.details.source.slice(0, 200) : "",
    from: typeof data.details.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.details.from) ? data.details.from : "",
    to: typeof data.details.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.details.to) ? data.details.to : "",
  } : undefined;
  return { ...data, formats, details, name: typeof data.name === "string" ? data.name.slice(0, 250) : "Imported dataset", source: typeof data.source === "string" ? data.source : "Imported" };
}
function xmlTable(input: string): Sheet {
  if (/<!DOCTYPE|<!ENTITY/i.test(input))
    throw Error("XML with DTDs is unsupported. Export just the records.");
  const doc = new DOMParser().parseFromString(input, "application/xml");
  if (doc.querySelector("parsererror"))
    throw Error("This XML cannot be read. Try a fresh export.");
  const candidates = new Map<string, Element[]>();
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    if (!el.children.length && !el.attributes.length) continue;
    const key = el.tagName;
    if (!candidates.has(key)) candidates.set(key, []);
    candidates.get(key)!.push(el);
  }
  const choices = Array.from(candidates.entries()).sort(
    (a, b) => b[1].length - a[1].length,
  );
  const choice =
    choices.find(([k]) => k.toLowerCase() === "voucher") ??
    choices.find(([, elements]) => elements.length > 1) ??
    choices[0];
  if (!choice) throw Error("No business records found in this XML.");
  const [kind, els] = choice;
  const keys = new Set<string>();
  const records = els.map((el) => {
    const values = new Map<string, string>();
    for (const att of Array.from(el.attributes))
      values.set("@" + att.name, att.value);
    for (const sub of Array.from(el.children)) {
      if (sub.children.length) continue;
      const v = sub.textContent?.trim() || "";
      values.set(
        sub.tagName,
        sub.tagName === "DATE" && /^\d{8}$/.test(v)
          ? v.slice(0, 4) + "-" + v.slice(4, 6) + "-" + v.slice(6)
          : v,
      );
    }
    if (!el.children.length) values.set("Text", el.textContent || "");
    if (kind.toLowerCase() === "voucher" && !values.has("AMOUNT")) {
      const ledger = Array.from(el.querySelectorAll("AMOUNT")).find(
        (n) =>
          n.parentElement
            ?.querySelector("ISPARTYLEDGER")
            ?.textContent?.toLowerCase() === "yes",
      );
      if (ledger) values.set("Party amount", ledger.textContent || "");
    }
    values.forEach((_, k) => keys.add(k));
    return values;
  });
  const headers = [...keys];
  if (headers.length > 200 || headers.length * els.length > 2e6)
    throw Error("Too many XML fields. Try a smaller export.");
  return {
    name: "XML",
    headers,
    rows: records.map((o) => headers.map((h) => o.get(h) || null)),
    note:
      "Imported direct fields from " +
      kind +
      " records. Check amounts against the original export.",
  };
}
export async function parseFile(
  file: File,
  opts: ScanOptions = {},
): Promise<Sheet[]> {
  const ext = validate(file);
  opts.signal?.throwIfAborted();
  const wrap = (data: Sheet, tab = "") =>
    verify({
      ...data,
      name: file.name + (tab ? " / " + tab : ""),
      source: ext.toUpperCase(),
    });
  if (["pdf", "jpg", "jpeg", "png", "webp"].includes(ext))
    return [wrap(await readDocument(file, ext === "pdf", opts))];
  if (ext === "xml") {
    const buf = await file.arrayBuffer(),
      v = new Uint8Array(buf);
    const raw = new TextDecoder(
      v[0] === 255 && v[1] === 254
        ? "utf-16le"
        : v[0] === 254 && v[1] === 255
          ? "utf-16be"
          : "utf-8",
    ).decode(buf);
    return [wrap(xmlTable(raw.replace(/&#(?:0*4|x0*4);/gi, "")))];
  }
  if (localBuild && ["xlsx", "xls", "csv"].includes(ext)) {
    const form = new FormData();
    form.set("file", file);
    if (opts.selection) form.set("selection", JSON.stringify(opts.selection));
    const r = await fetch("/upload/process", {
      method: "POST",
      headers: { "X-Bizintel": "1" },
      body: form,
      signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
    });
    const data: any = await r.json();
    if (!r.ok) throw Error(data.error || data.detail || "The import service is unavailable. Please retry shortly.");
    if (data.warnings?.length) opts.warnings?.(data.warnings);
    if (data.tables?.length)
      return data.tables.map((v: Sheet & { tab: string }) => wrap(v, v.tab));
  }
  const bytes = await file.arrayBuffer();
  opts.signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker("/common/reader.js");
    const close = () => {
      worker.terminate();
      window.clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
    };
    const timer = window.setTimeout(() => {
      close();
      reject(Error("Processing timed out. Try a smaller export."));
    }, 45000);
    const abort = () => { close(); reject(new DOMException("Import cancelled", "AbortError")); };
    opts.signal?.addEventListener("abort", abort, { once: true });
    if (opts.signal?.aborted) { abort(); return; }
    worker.onerror = () => {
      close();
      reject(Error("Could not open the reader. Try refreshing the page."));
    };
    worker.onmessage = ({ data }) => {
      close();
      if (data.error) reject(Error(data.error));
      else
        try {
          resolve(
            data.output.map((x: Sheet & { tab: string }) => wrap(x, x.tab)),
          );
        } catch (e) {
          reject(e);
        }
    };
    worker.postMessage({ bytes, ext }, [bytes]);
  });
}
export function exportCSV(s: Sheet, rows = s.rows) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([toCSV(s, rows)], { type: "text/csv;charset=utf-8" }),
  );
  link.download =
    s.name.replace(/[^\w .-]/g, "_").replace(/\.(csv|xlsx|xls)$/i, "") +
    "-export.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
export async function api(path: string, opts: RequestInit = {}) {
  const r = await fetch(path, {
    ...opts,
    cache: "no-store",
    headers: { "X-Bizintel": "1", ...opts.headers },
  });
  const data: any = await r.json().catch(() => null);
  if (!r.ok || !data)
    throw Error(
      data?.error ||
        "Workspace unavailable. Check your connection and try again.",
    );
  return data;
}
