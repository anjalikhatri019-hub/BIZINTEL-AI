"use client";
import { useEffect, useRef, useState } from "react";
import { initial, profile, type Snapshot } from "../lib/analytics";
import { parseFile, validate } from "../lib/files";
import { serviceFetch } from "../lib/service";
import { Mapping } from "./panels";
type Preview = { name: string; header: number; empty: boolean; preview: (string | null)[][]; selected?: boolean };
type Item = { file: File; sheets: Preview[]; error?: string };
export function ImportFlow({ files, ready }: { files: File[]; ready: (items: Snapshot[]) => void }) {
  const [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState("Inspecting files"),
    [issues, setIssues] = useState<string[]>([]), [results, setResults] = useState<Snapshot[]>([]),
    [review, setReview] = useState(0), [language, setLanguage] = useState("eng"), [force, setForce] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const [prepared, setPrepared] = useState(false);
  const stage = prepared ? 3 : results.length ? 2 : busy && !items.length ? 0 : 1;
  useEffect(() => {
    const ctrl = new AbortController(); operation.current = ctrl;
    void (async () => {
      const next: Item[] = [];
      for (const file of files.slice(0, 8)) {
        if (ctrl.signal.aborted) return;
        try {
          const ext = validate(file); let sheets: Preview[] = [];
          if (["xlsx", "xls", "csv"].includes(ext)) {
            const form = new FormData(); form.set("file", file);
            const response = await serviceFetch("/upload/inspect", { method: "POST", headers: { "X-Bizintel": "1" }, body: form, signal: ctrl.signal }, setBusy);
            const data = await response.json();
            if (!response.ok) throw Error(data.error || data.detail || "Could not inspect file");
            sheets = data.sheets.map((s: Preview) => ({ ...s, selected: !s.empty }));
          }
          next.push({ file, sheets });
        } catch (e) { if (ctrl.signal.aborted) return; next.push({ file, sheets: [], error: (e as Error).message }); }
      }
      setItems(next); setBusy("");
      if (files.length > 8) setIssues(["Only the first eight files are selected. Import the remainder in another batch."]);
    })();
    return () => ctrl.abort();
  }, [files]);
  function edit(i: number, j: number, change: Partial<Preview>) {
    setItems(items.map((item, n) => n === i ? { ...item, sheets: item.sheets.map((s, k) => k === j ? { ...s, ...change } : s) } : item));
  }
  async function parse() {
    const ctrl = new AbortController(); operation.current = ctrl;
    const accepted: Snapshot[] = [], errors: string[] = [];
    for (const item of items) {
      if (ctrl.signal.aborted) break;
      if (item.error) { errors.push(item.file.name + ": " + item.error); continue; }
      if (item.sheets.length && !item.sheets.some(s => s.selected)) continue;
      setBusy("Reading " + item.file.name);
      try {
        const sheets = await parseFile(item.file, { signal: ctrl.signal, lang: language as "eng", force,
          selection: item.sheets.length ? item.sheets.filter(s => s.selected).map(({ name, header }) => ({ name, header })) : undefined,
          progress: setBusy, warnings: messages => errors.push(...messages) });
        ctrl.signal.throwIfAborted();
        accepted.push(...sheets.map(sheet => ({ sheet, config: initial(sheet) })));
      } catch (e) { if (!ctrl.signal.aborted) errors.push(item.file.name + ": " + (e as Error).message); }
    }
    if (ctrl.signal.aborted) errors.push("Import cancelled. Completed tables are available below; remaining files were not imported.");
    if (!accepted.length && !errors.length) errors.push("Select at least one worksheet containing records.");
    setResults(accepted); setIssues(errors); setBusy(""); setReview(0);
  }
  return <div className="flow importflow">
    <ol className="import-progress" aria-label="Import progress">{["Upload", "Review", "Prepare", "Ready"].map((name, index) => <li key={name} aria-current={stage === index ? "step" : undefined} className={index < stage ? "complete" : ""}><span>{name}</span></li>)}</ol>
    {busy && <div role="status" className="callout">{busy}… <button className="btn" onClick={() => { operation.current?.abort(); setBusy(""); }}>Cancel import</button></div>}
    {issues.length > 0 && <div className="warning" role="alert">{issues.map((x, i) => <p key={i}>{x}</p>)}</div>}
    {!results.length ? <>
      {items.map((item, i) => <section className="importfile" key={i}><h3>{item.file.name}</h3>
        {item.error && <p className="warning">{item.error}</p>}
        {item.sheets.map((sheet, j) => <div className="sheetchoice" key={sheet.name}>
          <div className="between wrap"><label><input type="checkbox" checked={!!sheet.selected} disabled={!!busy} onChange={e => edit(i, j, { selected: e.target.checked })} /> {sheet.name}{sheet.empty ? " · no data in preview" : ""}</label>
            <label>Header row <input aria-label={item.file.name + " / " + sheet.name + " header row"} type="number" min="1" max="100" value={sheet.header} disabled={!!busy} onChange={e => edit(i, j, { header: Math.max(1, Math.min(100, +e.target.value)) })} /></label></div>
          <details><summary>Preview first {sheet.preview.length} rows</summary><div className="gridtable"><table><tbody>{sheet.preview.map((row, r) => <tr key={r} className={r + 1 === sheet.header ? "headerpreview" : ""}><th>{r + 1}</th>{row.slice(0, 10).map((v, c) => <td key={c}>{v ?? "—"}</td>)}</tr>)}</tbody></table></div></details>
        </div>)}
        {!item.error && !item.sheets.length && <p className="sub">Document or structured file · columns are reviewed after parsing.</p>}
      </section>)}
      {files.some(f => /\.(pdf|png|jpe?g|webp)$/i.test(f.name)) && <div className="fieldgrid"><label>OCR language<select value={language} onChange={e => setLanguage(e.target.value)}><option value="eng">English</option><option value="hin">Hindi</option><option value="eng+hin">English + Hindi</option></select></label><label><input type="checkbox" checked={force} onChange={e => setForce(e.target.checked)} /> Scan all PDF pages</label></div>}
      <button className="btn primary" disabled={!!busy || !items.some(i => !i.error)} onClick={parse}>Read selected tables</button>
    </> : prepared ? <section className="studio-import-ready"><h3>Your data is ready</h3><p>{results.length} dataset{results.length === 1 ? "" : "s"} prepared for Data Studio.</p>{results.map((r, i) => <p className="sub" key={i}>{r.sheet.name} · {r.sheet.rows.length.toLocaleString()} rows · {r.sheet.headers.length} columns</p>)}<div className="actions wrap"><button className="btn" onClick={() => setPrepared(false)}>Back to preparation</button><button className="btn primary" onClick={() => ready(results)}>Open Data Studio</button></div></section> : <>
      <label>Review dataset<select value={review} onChange={e => setReview(+e.target.value)}>{results.map((x, i) => <option key={i} value={i}>{x.sheet.name} · {x.sheet.rows.length} rows</option>)}</select></label>
      <div className="gridtable"><table><thead><tr>{results[review].sheet.headers.slice(0, 10).map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{results[review].sheet.rows.slice(0, 3).map((row, i) => <tr key={i}>{row.slice(0, 10).map((v, j) => <td key={j}>{String(v ?? "—")}</td>)}</tr>)}</tbody></table></div>
      <Mapping key={review} c={results[review].config} p={profile(results[review].sheet)} onChange={config => setResults(results.map((r, i) => i === review ? { ...r, config } : r))} apply={config => { setResults(results.map((r, i) => i === review ? { ...r, config } : r)); setIssues(["Column choices saved for " + results[review].sheet.name]); }} />
      <button className="btn primary" onClick={() => setPrepared(true)}>Finish preparation</button>
      <p className="sub">Column choices are retained as you prepare each dataset. Original files remain unchanged.</p>
    </>}
  </div>;
}
