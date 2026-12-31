"use client";
import { useEffect, useMemo, useState, useImperativeHandle, useRef, type Ref } from "react";
import { FolderOpen, Upload, Plug, WandSparkles, SlidersHorizontal, ScanSearch, ShieldCheck, FileSpreadsheet, History, Table2, Columns3, Sparkles, Undo2, Download } from "lucide-react";
import { fmt, profile, type Sheet, type Snapshot, type ColumnFormat, type Config } from "../lib/analytics";
import { prepareColumns, displayCell, cleaningPreview, compareChanges, type CleanOptions } from "../lib/studio";
import { ChangePreview, CombineData, DatasetNotes, Readiness, SaveSteps, SavedSteps, UnusualValues, useRecipes, type RecipeStore } from "./studio-tools";
import { exportCSV } from "../lib/files";
import { cloudBuild } from "../lib/deployment";
import { Dialog, Records, Selector, type P } from "./panels";

export type StudioTool = "clean" | "prepare" | "inspect";
export type StudioHandle = { openTool: (tool: StudioTool) => void };
export function StudioGuide({ openTool }: { openTool: (tool: StudioTool) => void }) {
  return <section className="studio-guide" aria-labelledby="studio-guide-title">
    <h2 id="studio-guide-title">Turn raw data into analysis-ready data</h2>
    <p className="sub">Clean, prepare, and inspect your dataset before exploring insights.</p>
    <div className="studio-guide-grid">
      <section><span className="studio-symbol"><WandSparkles /></span><h3><button onClick={() => openTool("clean")}>Cleaning the data</button></h3><p>Find missing values and duplicate records. Review fixes before applying changes to a copy.</p><small>Missing values · Duplicates · Undo changes</small><button className="btn" onClick={() => openTool("clean")}>Open cleaning tools</button></section>
      <section><span className="studio-symbol"><SlidersHorizontal /></span><h3><button onClick={() => openTool("prepare")}>Preparing the data</button></h3><p>Rename columns and choose formats for dates, numbers, currencies, and text.</p><small>Column names · Data types · Formats</small><button className="btn" onClick={() => openTool("prepare")}>Open preparation tools</button></section>
      <section><span className="studio-symbol"><ScanSearch /></span><h3><button onClick={() => openTool("inspect")}>Inspecting the data</button></h3><p>Browse records and column summaries. Check data quality before opening your dashboard.</p><small>Record preview · Column summaries · Quality checks</small><button className="btn" onClick={() => openTool("inspect")}>Open inspection tools</button></section>
    </div>
  </section>;
}

export function EmptyStudio({ upload, connect, sample }: { upload: () => void; connect: () => void; sample: () => void }) {
  return <section className="studio-empty" aria-label="Empty workspace">
    <span className="studio-empty-symbol"><FolderOpen /></span>
    <h2>Add your first dataset</h2>
    <p>{cloudBuild ? "Sign in and upload a spreadsheet or a business software export. Your data will appear here." : "Bring in a spreadsheet or connect your business software. Your data will appear here."}</p>
    <div className="actions wrap"><button className="btn primary" onClick={upload}><Upload /> Import data</button><button className="btn" onClick={connect}><Plug /> Connect a source</button></div>
    <button className="textlink studio-sample" onClick={sample}>Just exploring? Try sample data</button>
    <small>Excel · CSV · PDF · Images · More formats</small>
  </section>;
}

export function Studio({ s, p, history, change, restore, undo, next, controlRef, config, owner, datasets, create, upload, configure }: {
  s: Sheet; p: P; history: Snapshot[]; change: (sheet: Sheet, label: string) => void;
  restore: (index: number) => void; undo: () => void; next: (view: "dashboard" | "forecast" | "report") => void;
  controlRef: Ref<StudioHandle>; config: Config; owner: string | null; datasets: { id: number; sheet: Sheet }[]; create: (s: Sheet) => void; upload: () => void; configure: () => void;
}) {
  const [tab, setTab] = useState("Records"), [cleaning, setCleaning] = useState(false), [answer, setAnswer] = useState("");
  useEffect(() => setAnswer(""), [s]);
  const store = useRecipes(owner), tools = useRef<HTMLDivElement>(null);
  const [combining, setCombining] = useState(false);
  useImperativeHandle(controlRef, () => ({ openTool(tool) { if (tool === "clean") setCleaning(true); else { setTab(tool === "prepare" ? "Columns" : "Quality"); tools.current?.scrollIntoView({ block: "start", behavior: "instant" }); } } }));
  const [trim, setTrim] = useState(true), [dedupe, setDedupe] = useState(true), [fill, setFill] = useState<CleanOptions["fill"]>("keep");
  const preview = useMemo(() => cleaning ? cleaningPreview(s, { trim, dedupe, fill }) : null, [s, trim, dedupe, fill, cleaning]);
  const copy = preview?.sheet || s;
  const changes = useMemo(() => preview ? compareChanges(s, copy, preview.indices, preview.removed) : null, [s, copy, preview]);
  const result = useMemo(() => cleaning ? profile(copy) : p, [copy, p, cleaning]);
  const changed = copy.rows.length !== s.rows.length || copy.rows.some((r, i) => r.some((v, j) => v !== s.rows[i]?.[j]));
  function ask(kind: "quality" | "summary") {
    if (kind === "summary") setAnswer(`${s.name} contains ${fmt(s.rows.length)} records and ${s.headers.length} columns: ${s.headers.slice(0, 8).join(", ")}${s.headers.length > 8 ? ", …" : ""}. ${p.fields.filter(f => f.type === "Number").length} numeric columns and ${p.fields.filter(f => f.type === "Date").length} date columns are available. This summary uses the full dataset.`);
    else {
      const missing = p.fields.filter(f => f.blanks).map(f => `${f.name}: ${fmt(f.blanks)} missing`).join("; ");
      setAnswer(`${missing || "No missing cells found."} ${fmt(p.dupes.size)} exact duplicate rows. ${p.fields.filter(f => f.type === "Mixed").map(f => f.name + " contains mixed values.").join(" ")} These checks cover the full dataset; use Quality to preview fixes.`);
    }
  }
  return <div className="studio-data">
    <div className="studio-dataset between wrap"><div className="studio-dataset-name"><FileSpreadsheet /><div><h2>{s.name}</h2><p className="sub">{fmt(s.rows.length)} rows · {s.headers.length} columns {s.source === "Sample data" && <span className="chip">Sample data</span>}</p></div></div><span className="studio-quality-label"><ShieldCheck /> {p.missing + p.dupes.size ? `${fmt(p.missing)} missing cells · ${fmt(p.dupes.size)} duplicates` : "No missing cells or duplicates"}</span></div>
    <div className="studio-tabs" aria-label="Dataset views" ref={tools}>
      {[["Records", Table2], ["Columns", Columns3], ["Quality", ShieldCheck], ["History", History]].map(([name, Icon]) => {
        const LabelIcon = Icon as typeof Table2;
        return <button key={String(name)} aria-pressed={tab === name} onClick={() => setTab(String(name))}><LabelIcon />{String(name)}{name === "History" && history.length > 0 && <small>{history.length}</small>}</button>;
      })}
    </div>
    {tab === "Records" && <><div className="studio-table-actions"><button className="btn" onClick={() => setCleaning(true)}><WandSparkles /> Clean data</button><button className="btn" onClick={() => exportCSV(s)}><Download /> Export CSV</button></div><Records s={s} p={p} rows={s.rows} /></>}
    {tab === "Columns" && <><div className="studio-table-actions"><button className="btn" onClick={() => setCombining(true)}>Combine datasets</button></div><ColumnSettings key={JSON.stringify([s.headers, s.formats])} s={s} p={p} store={store} apply={sheet => change(sheet, "column settings")} /><SavedSteps s={s} store={store} change={change} /></>}
    {tab === "Quality" && <section className="panel block studio-quality"><h3>Data quality summary</h3><p className="sub">Checks cover all records, including those outside dashboard filters.</p><div className="studio-quality-grid"><div><b>{fmt(p.missing)}</b><span>Missing cells</span></div><div><b>{fmt(p.dupes.size)}</b><span>Exact duplicate rows</span></div><div><b>{p.fields.filter(f => f.type === "Mixed").length}</b><span>Columns with mixed values</span></div></div>{p.fields.some(f => f.blanks) && <p className="sub">Missing values: {p.fields.filter(f => f.blanks).map(f => `${f.name} (${fmt(f.blanks)})`).join(", ")}</p>}<div className="actions wrap"><button className="btn primary" onClick={() => setCleaning(true)}><WandSparkles /> Preview cleaning</button><button className="btn" onClick={() => setTab("Records")}>Inspect records</button></div></section>}
    {tab === "History" && <section className="panel block"><div className="between wrap"><h3>Dataset history</h3><button className="btn" disabled={!history.length} onClick={undo}><Undo2 /> Undo latest change</button></div><p className="sub">The last 10 versions are available. Restoring a version also keeps a copy of your current data.</p><div className="studio-history-current"><ShieldCheck /> Current version · {fmt(s.rows.length)} rows · {s.headers.length} columns</div>{!history.length && <p className="studio-history-empty">Changes to this dataset will appear here.</p>}{history.map((entry, index) => <div className="studio-history-item" key={index}><div><b>Before {entry.label || "dataset changes"}</b><small>{entry.at ? new Date(entry.at).toLocaleString() : "Earlier version"} · {fmt(entry.sheet.rows.length)} rows · {entry.sheet.headers.length} columns</small></div><button className="btn" onClick={() => restore(index)}>Restore version</button></div>).reverse()}</section>}
    {tab === "Quality" && <UnusualValues s={s} />}
    <DatasetNotes s={s} change={change} />
    <Readiness s={s} config={config} configure={configure} />
    <section className="studio-questions"><h3><Sparkles /> Ask about your data</h3><div className="suggestions"><button onClick={() => ask("quality")}>Which columns need cleaning?</button><button onClick={() => ask("summary")}>What does this dataset contain?</button></div>{answer && <p className="studio-answer" role="status">{answer}</p>}</section>
    <section className="studio-next between wrap"><div><h3>Ready for the next step?</h3><p className="sub">Explore insights using this dataset.</p></div><div className="actions wrap"><button className="btn primary" onClick={() => next("dashboard")}>Open Dashboard</button><button className="btn" onClick={() => next("forecast")}>Create Forecast</button><button className="btn" onClick={() => next("report")}>Build Report</button></div></section>
    {cleaning && <Dialog title="Preview cleaning" close={() => setCleaning(false)}><div className="flow"><p>Apply changes to a working copy. Your original file stays unchanged.</p><label><input type="checkbox" checked={trim} onChange={e => setTrim(e.target.checked)} /> Trim extra spaces</label><label><input type="checkbox" checked={dedupe} onChange={e => setDedupe(e.target.checked)} /> Remove exact duplicates</label><Selector label="Missing values" value={fill} set={v => setFill(v as CleanOptions["fill"])} choices={[["keep", "Keep blanks"], ["drop", "Remove incomplete rows"], ["median", "Median for numbers"], ["fill", "Median or Unknown"]]} /><p className="callout" role="status">{fmt(s.rows.length)} → {fmt(copy.rows.length)} rows · {fmt(p.missing)} → {fmt(result.missing)} missing cells · {fmt(p.dupes.size)} → {fmt(result.dupes.size)} duplicates</p><p className="sub">Numeric medians exclude blanks. Date and identifier blanks remain unchanged. “Unknown” fills other nonnumeric blanks.</p><details><summary>Preview first five resulting records</summary><div className="gridtable"><table><thead><tr>{copy.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{copy.rows.slice(0, 5).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{displayCell(v, s.formats?.[j]) || "Missing"}</td>)}</tr>)}</tbody></table></div></details>{changes && <ChangePreview changes={changes} />}<SaveSteps store={store} value={{ cleaning: { trim, dedupe, fill } }} />{!copy.rows.length && <p className="warning">These choices remove all records. Keep or fill blanks instead.</p>}<div className="actions wrap"><button className="btn" onClick={() => setCleaning(false)}>Cancel</button><button className="btn primary" disabled={!changed || !copy.rows.length} onClick={() => { change({ ...copy, name: s.name }, "cleaning"); setCleaning(false); setAnswer(""); }}>Apply to copy</button></div></div></Dialog>}
    {combining && <CombineData s={s} datasets={datasets} create={create} close={() => setCombining(false)} upload={() => { setCombining(false); upload(); }} />}
  </div>;
}

function ColumnSettings({ s, p, apply, store }: { s: Sheet; p: P; apply: (sheet: Sheet) => void; store: RecipeStore }) {
  const [headers, setHeaders] = useState(s.headers.slice());
  const [formats, setFormats] = useState<ColumnFormat[]>(s.headers.map((_, i) => s.formats?.[i] || { type: "auto" }));
  const [error, setError] = useState(""), [review, setReview] = useState<Sheet | null>(null);
  const changed = headers.some((h, i) => h !== s.headers[i]) || JSON.stringify(formats) !== JSON.stringify(s.headers.map((_, i) => s.formats?.[i] || { type: "auto" }));
  const setFormat = (index: number, field: Partial<ColumnFormat>) => { setFormats(formats.map((f, i) => i === index ? { ...f, ...field } : f)); setReview(null); setError(""); };
  return <section className="panel block studio-columns"><h3>Column settings</h3><p className="sub">Names and formats apply to your working copy. Invalid conversions are flagged before changes are applied.</p><div className="gridtable"><table><thead><tr><th>Column name</th><th>Format</th><th>Missing</th><th>Distinct</th><th>Example</th></tr></thead><tbody>{p.fields.map((field, i) => <tr key={i}><td><input aria-label={`Name for column ${i + 1}`} value={headers[i]} maxLength={100} onChange={e => { setHeaders(headers.map((h, j) => j === i ? e.target.value : h)); setReview(null); setError(""); }} /></td><td><select aria-label={`Format for column ${i + 1}`} value={formats[i].type} onChange={e => setFormat(i, { type: e.target.value as ColumnFormat["type"] })}><option value="auto">Auto ({field.type})</option><option value="text">Text</option><option value="number">Number</option><option value="currency">Currency</option><option value="date">Date</option></select>{formats[i].type === "currency" && <select aria-label={`Currency for column ${i + 1}`} value={formats[i].currency || "INR"} onChange={e => setFormat(i, { currency: e.target.value })}>{["INR", "USD", "EUR", "GBP"].map(x => <option key={x}>{x}</option>)}</select>}</td><td>{fmt(field.blanks)}</td><td>{fmt(field.unique)}</td><td>{displayCell(s.rows.find(r => r[i] != null)?.[i] ?? null, formats[i]) || "—"}</td></tr>)}</tbody></table></div><p className="sub">Dates use YYYY-MM-DD or DD-MM-YYYY. Currency changes display only; values are not converted between currencies. Text preserves identifiers such as leading-zero codes.</p>{error && <p className="warning" role="alert">{error}</p>}{review && <ChangePreview changes={compareChanges(s, review)} />}{review && <p className="callout" role="status">Ready to update {headers.filter((h, i) => h !== s.headers[i]).length} column names and apply the chosen formats to {fmt(review.rows.length)} records.</p>}<div className="actions wrap"><button className="btn" disabled={!changed} onClick={() => { try { setReview(prepareColumns(s, headers, formats)); setError(""); } catch (e) { setReview(null); setError((e as Error).message); } }}>Preview column changes</button><button className="btn primary" disabled={!review} onClick={() => { if (review) { apply(review); setReview(null); } }}>Apply column changes</button></div><SaveSteps store={store} value={{ columns: s.headers.map((from, i) => ({ from, to: headers[i].trim(), format: formats[i] })).filter((step, i) => step.from !== step.to || JSON.stringify(step.format) !== JSON.stringify(s.formats?.[i] || { type: "auto" })) }} /></section>;
}
